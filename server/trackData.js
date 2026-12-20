import {
  KART_PALETTE,
  KART_RADIUS,
  ROAD_HALF_WIDTH,
  SHORTCUT_HALF_WIDTH,
  TOTAL_LAPS,
  WALL_HALF_WIDTH,
  getTrack,
} from './tracks.js';

export {
  KART_PALETTE,
  KART_RADIUS,
  ROAD_HALF_WIDTH,
  SHORTCUT_HALF_WIDTH,
  TOTAL_LAPS,
  WALL_HALF_WIDTH,
  getTrack,
};

const defaultTrack = getTrack('alpine_pass');

export const TRACK_POINTS = defaultTrack.trackPoints;
export const TRACK_LENGTH = defaultTrack.trackLength;
export const SHORTCUT_POINTS = defaultTrack.shortcutPoints;
export const JUMP_PADS = defaultTrack.jumpPads;
export const START_GRID = defaultTrack.startGrid;
export const CRATE_SPAWNS = defaultTrack.crateSpawns;

export const wrapS = defaultTrack.wrapS;
export const sampleTrackAtS = defaultTrack.sampleTrackAtS;
export const projectToTrack = defaultTrack.projectToTrack;
export const resolveTrackBoundary = defaultTrack.resolveTrackBoundary;
export const pointHitsTrackWall = defaultTrack.pointHitsTrackWall;
