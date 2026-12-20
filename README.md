# Box, Box, Freeze!

Real-time 6-car 3D **Winter Hot Pursuit** circuit racer built with Three.js, React, Node.js WebSockets, and AWS (`CloudFront`, `S3 OAC`, `ALB`, `ECS Fargate`, `ECR`, `DynamoDB`, `CodeBuild`, and `CloudWatch`).

Built for **Winter Hacks** (WeMakeDevs x AWS Builder Center).

**Live AWS Deployment**: https://dvjf3yk1a2w0o.cloudfront.net

---

## Features & Engineering Highlights

- **Service Bay 07 Garage**: Interactive 3D vehicle turntable (`KartShowcase3D`), procedural 114–128 BPM soundtrack & RPM/skid Web Audio synthesis (`soundFX.js`), 3 chassis classes (**Interceptor**, **Apex Drift**, **Enforcer**), class perks, and unlockable liveries/exhaust trails.
- **4 Circuits with Shortcuts & Dynamic Weather**:
  - **Alpine Pass**: Banked slopes, Frozen Lake low-µ ice zone, Snow-Shed Gallery, Cliff Ridge shortcut, and dynamic Blizzard Squalls (`AVALANCHE` drops).
  - **Alpine Reverse**: Inverted elevation profile with canyon plunges and summit climbs.
  - **Midnight Ice Cave**: Night-lit cavern corridors, dual ice mirrors, and `ICICLE_DROP` hazards.
  - **Caldera & Glacier**: Obsidian climb overlooking a molten lava rift with `MAGMA_BOMB` hazards.
- **6 Game Modes**: `Hot Pursuit` (Top-3 podium), `Elimination` (lap-by-lap knockout), `Takedown Hunt` (first to 5 KOs), `Time Trial` (persistent best-lap holographic ghost), `Daily Seed` (UTC deterministic daily leaderboard), and `3v3 Team Clash`.
- **AAA Vehicle Physics (`60–120+ FPS` Client Prediction + `30 Hz` Authority)**: Shared deterministic integrator ([server/vehiclePhysics.js](server/vehiclePhysics.js) & [client/src/engine/vehiclePhysics.js](client/src/engine/vehiclePhysics.js)) featuring 2D lateral tire slip, 6-speed gearbox/RPM curves, spring suspension, guardrail glance deflection, and smooth sequence-acked reconciliation.
- **Pursuit Combat & Defense**: Cryo Cannon, Cryo-EMP Lock, Avalanche Strike (cracks the Frozen Lake into slush), Frost Jammer, Yeti Turbo Ram, Ice Spike Strips, **Cryo-Flare Shield**, and **Cryo-Shatter 2X** combos with position-weighted crates.

---

## AWS Deployment Architecture

```mermaid
flowchart LR
  User["Browser (WebGL + WSS)"] -->|HTTPS / WSS| CF["Amazon CloudFront CDN"]
  CF -->|"/* Static SPA (OAC)"| S3["Amazon S3 (client/dist)"]
  CF -->|"/api/* , /ws , /health"| ALB["Application Load Balancer (HTTP->8080, 300s idle timeout)"]
  ALB --> ECS["Amazon ECS Fargate (desiredCount=1, server/Dockerfile)"]
  CB["AWS CodeBuild"] -->|Push Immutable Tag| ECR["Amazon ECR"]
  ECR --> ECS
  ECS -->|IAM Task Role| DDB["Amazon DynamoDB (Single-Table pk/sk)"]
  ECS --> CW["Amazon CloudWatch Logs"]
```

### Single-Table DynamoDB Design (`BoxBoxFreezeTable`)

| Record Type | Partition Key (`pk`) | Sort Key (`sk`) | Usage |
| :--- | :--- | :--- | :--- |
| Global Leaderboard | `ARENA_LEADERBOARD` | `SCORE#<invScore>#<room>#<ts>` | Top-10 timing sheet (`All-Time` tab) |
| Daily Challenge | `DAILY#<YYYY-MM-DD>` | `SCORE#<invScore>#<room>` | Daily deterministic seed rankings |
| Player Career Profile | `PLAYER#<CALLSIGN>` | `PROFILE` | Wins, podiums, KOs, perks, unlockables, achievements |
| Time Trial Ghost | `GHOST#<trackId>` | `PLAYER#<CALLSIGN>` | Compressed best-lap telemetry (`[tMs, x, y, z, heading]`) |
| Match Room Record | `ROOM#<CODE>` | `MATCH#<ts>` | Post-race 3D Podium Scorecard lookup |

---

## Local Development

Start the authoritative 30Hz WebSocket server (falls back to `server/.local-leaderboard.json` and `server/.local-profiles.json` when `DYNAMODB_TABLE` is unset):
```bash
cd server
npm install
npm run dev
```

In a second terminal, start the React + Vite + Three.js client:
```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`.

---

## Deploying to AWS (`CloudFormation` + `CodeBuild`)

Requires AWS CLI v2 (`aws login --region ap-southeast-2`), Node.js 20+, and PowerShell 5.1+ (no local Docker daemon required — `infra/deploy.ps1` builds the container image in AWS CodeBuild):

```powershell
# Deploy full stack (CloudFront + S3 + ALB + ECR + CodeBuild + ECS Fargate + DynamoDB)
.\infra\deploy.ps1 -Region ap-southeast-2
```

When finished with judging, tear down cleanly (empty the stack's S3 buckets first, then delete the CloudFormation stack):
```powershell
aws cloudformation delete-stack --stack-name box-box-freeze --region ap-southeast-2
```

---

## Contributors

- **S-Venky-06** — https://github.com/S-Venky-06
- **Akhila500** — https://github.com/Akhila500
- **Bhongir Hasini** — https://github.com/BhongirHasini
