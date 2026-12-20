param(
  [string]$StackName = 'box-box-freeze',
  [string]$Region = 'ap-southeast-2'
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$TemplatePath = Join-Path $PSScriptRoot 'template.yaml'

Write-Host "1/6 Validating CloudFormation template in $Region..." -ForegroundColor Cyan
aws cloudformation validate-template --template-body "file://$TemplatePath" --region $Region | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'CloudFormation template validation failed.' }

$VpcId = aws ec2 describe-vpcs --filters Name=is-default,Values=true --region $Region --query 'Vpcs[0].VpcId' --output text
if (-not $VpcId -or $VpcId -eq 'None') { throw "No default VPC found in $Region." }
$SubnetsRaw = aws ec2 describe-subnets --filters "Name=vpc-id,Values=$VpcId" --region $Region --query 'Subnets[?MapPublicIpOnLaunch==`true`].SubnetId' --output text
$SubnetList = ($SubnetsRaw -split '\s+' | Where-Object { $_ }) -join ','
if (-not $SubnetList) { throw "No public subnets found in $VpcId ($Region)." }
Write-Host "   Using VPC=$VpcId Subnets=$SubnetList"

$ImageTag = "v$(Get-Date -Format 'yyyyMMddHHmmss')"

# Preserve existing DesiredCount if stack is already running, otherwise start Pass 1 with 0
$InitialDesired = 0
$ExistingStack = aws cloudformation list-stacks --region $Region --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE UPDATE_ROLLBACK_COMPLETE --query "StackSummaries[?StackName=='$StackName'].StackName | [0]" --output text
if ($LASTEXITCODE -eq 0 -and $ExistingStack -eq $StackName) {
  $ExistingCount = aws cloudformation describe-stacks --stack-name $StackName --region $Region --query "Stacks[0].Parameters[?ParameterKey=='ServiceDesiredCount'].ParameterValue | [0]" --output text
  if ($LASTEXITCODE -eq 0 -and $ExistingCount -eq '1') {
    $InitialDesired = 1
  }
}

Write-Host "2/6 Deploying base stack infrastructure (ServiceDesiredCount=$InitialDesired)..." -ForegroundColor Cyan
aws cloudformation deploy `
  --stack-name $StackName `
  --template-file $TemplatePath `
  --region $Region `
  --capabilities CAPABILITY_IAM `
  --no-fail-on-empty-changeset `
  --parameter-overrides "VpcId=$VpcId" "SubnetIds=$SubnetList" "ServiceDesiredCount=$InitialDesired"
if ($LASTEXITCODE -ne 0) { throw 'Pass 1 CloudFormation deploy failed.' }

$OutputsJson = aws cloudformation describe-stacks --stack-name $StackName --region $Region --query 'Stacks[0].Outputs' --output json | ConvertFrom-Json
$OutMap = @{}
foreach ($o in $OutputsJson) { $OutMap[$o.OutputKey] = $o.OutputValue }

Write-Host "3/6 Packaging server/ (excluding node_modules and local json) & running AWS CodeBuild ($ImageTag)..." -ForegroundColor Cyan
$TempZip = Join-Path $env:TEMP "$StackName-server-src.zip"
if (Test-Path $TempZip) { Remove-Item $TempZip -Force }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$Zip = [System.IO.Compression.ZipFile]::Open($TempZip, 'Create')
$ServerDir = (Resolve-Path (Join-Path $RepoRoot 'server')).Path
Get-ChildItem $ServerDir -Recurse -File | Where-Object {
  $_.FullName -notmatch '\\node_modules\\' -and $_.Name -notmatch '^\.local-'
} | ForEach-Object {
  $rel = $_.FullName.Substring($ServerDir.Length).TrimStart('\') -replace '\\', '/'
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($Zip, $_.FullName, $rel) | Out-Null
}
$Zip.Dispose()

aws s3 cp $TempZip "s3://$($OutMap['BuildSourceBucketName'])/server-src.zip" --region $Region | Out-Null
Remove-Item $TempZip -Force -ErrorAction SilentlyContinue
if ($LASTEXITCODE -ne 0) { throw 'Failed to upload server-src.zip.' }

$BuildId = aws codebuild start-build `
  --project-name $OutMap['CodeBuildProjectName'] `
  --environment-variables-override "name=IMAGE_TAG,value=$ImageTag,type=PLAINTEXT" `
  --region $Region `
  --query 'build.id' `
  --output text
if ($LASTEXITCODE -ne 0 -or -not $BuildId) { throw 'Failed to start CodeBuild.' }
Write-Host "   CodeBuild started: $BuildId"

while ($true) {
  Start-Sleep -Seconds 8
  $BuildStatus = aws codebuild batch-get-builds --ids $BuildId --region $Region --query 'builds[0].buildStatus' --output text
  Write-Host "   CodeBuild status: $BuildStatus"
  if ($BuildStatus -eq 'SUCCEEDED') { break }
  if ($BuildStatus -in @('FAILED', 'FAULT', 'STOPPED', 'TIMED_OUT')) {
    throw "CodeBuild failed with status $BuildStatus"
  }
}

Write-Host "4/6 Building React/Three.js client & syncing to S3 + CloudFront..." -ForegroundColor Cyan
Push-Location (Join-Path $RepoRoot 'client')
try {
  npm run build
  if ($LASTEXITCODE -ne 0) { throw 'Vite production build failed.' }
} finally {
  Pop-Location
}

$DistDir = Join-Path $RepoRoot 'client\dist'
aws s3 sync $DistDir "s3://$($OutMap['FrontendBucketName'])/" --delete --region $Region
if ($LASTEXITCODE -ne 0) { throw 'S3 frontend upload failed.' }

aws cloudfront create-invalidation --distribution-id $OutMap['DistributionId'] --paths '/*' | Out-Null

Write-Host "5/6 Activating ECS Fargate service (ServiceDesiredCount=1, ImageTag=$ImageTag)..." -ForegroundColor Cyan
aws cloudformation deploy `
  --stack-name $StackName `
  --template-file $TemplatePath `
  --region $Region `
  --capabilities CAPABILITY_IAM `
  --no-fail-on-empty-changeset `
  --parameter-overrides "VpcId=$VpcId" "SubnetIds=$SubnetList" "ServiceDesiredCount=1" "ImageTag=$ImageTag"
if ($LASTEXITCODE -ne 0) { throw 'Pass 2 CloudFormation deploy failed.' }

Write-Host "6/6 Waiting for ECS service stability & verifying live HTTPS /health..." -ForegroundColor Cyan
aws ecs wait services-stable --cluster $OutMap['EcsClusterName'] --services $OutMap['EcsServiceName'] --region $Region
$GameUrl = $OutMap['GameUrl']

for ($i = 0; $i -lt 12; $i++) {
  try {
    $Health = Invoke-RestMethod -Uri "$GameUrl/health" -TimeoutSec 10
    if ($Health.ok -and $Health.dynamoEnabled) {
      Write-Host ""
      Write-Host "DEPLOY COMPLETE: $GameUrl" -ForegroundColor Green
      Write-Host "DynamoDB Table : $($OutMap['DynamoTableName']) (dynamoEnabled=$($Health.dynamoEnabled), region=$($Health.region))" -ForegroundColor Green
      exit 0
    }
  } catch {
    Start-Sleep -Seconds 5
  }
}

Write-Host "Deployed URL: $GameUrl (check /health manually if CloudFront edge propagation is still settling)" -ForegroundColor Yellow
