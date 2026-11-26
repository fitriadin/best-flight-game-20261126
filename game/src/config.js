// Skylark Courier — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size. Distances are in
// metres, speeds in knots, altitudes in feet on the HUD (metres inside).

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

/** The mission: fly the ring course, then land on the runway. */
export const MISSION = {
  rings: 8,
  /** Seconds on the clock when the flight starts. */
  timeLimit: 240,
  /** Points per ring, plus a time bonus on landing. */
  ringPoints: 100,
  landingPoints: 250,
  /** A ring counts when the plane passes within this many metres of its centre. */
  ringRadius: 26,
  /** Crashing costs a life and returns the plane to the last ring passed. */
  lives: 3,
};

/** The little prop plane the player flies. */
export const PLANE = {
  /** Cruise speed the throttle aims for, in knots. */
  cruiseKnots: 118,
  minKnots: 42,
  maxKnots: 168,
  /** Knots per second the engine adds or sheds. */
  accel: 26,
  /** Degrees per second of roll at full stick. */
  rollRate: 120,
  /** Degrees per second of pitch at full stick. */
  pitchRate: 42,
  /** The plane banks into a turn this hard (roll degrees -> turn degrees/s). */
  turnFactor: 1.05,
  /** Below this speed the nose drops on its own. */
  stallKnots: 48,
  /** How fast fuel burns at full throttle, per second. */
  fuelBurn: 0.35,
  fuel: 100,
};

/** The Marisol Islands: where the land rises out of the sea. */
export const WORLD = {
  /** Sea level is y = 0; the islands rise above it. */
  seaLevel: 0,
  /** The island chain runs roughly north-south along x = 0. */
  islandCount: 5,
  /** How far ahead of the camera the terrain mesh reaches, in metres. */
  viewDistance: 1500,
  /** Grid cells across the terrain mesh. */
  meshAcross: 36,
  meshDeep: 24,
};

/** The runway at Marisol Field, on the biggest island. */
export const RUNWAY = {
  x: 0,
  z: -420,
  /** Degrees true the runway points (landing heading). */
  heading: 180,
  length: 260,
  width: 22,
};

export const PALETTE = {
  backdrop: '#0b1220',
  skyTop: '#2f6fb4',
  skyMid: '#7fb2e0',
  skyLow: '#cfe6f5',
  sun: '#fff3c4',
  sea: '#1e6f9e',
  seaDeep: '#155a82',
  sand: '#e8d29a',
  grass: '#5da24a',
  grassDark: '#3f7d36',
  rock: '#8a7f74',
  snow: '#eef2f5',
  field: '#c9a86a',
  runway: '#3a3f46',
  runwayMark: '#f5f2e8',
  ring: '#ffd34d',
  ringNext: '#ffb400',
  ringDone: '#7fe0a8',
  plane: '#e8542f',
  planeDark: '#b93a1c',
  planeTrim: '#f5f2e8',
  panel: '#1c2433',
  panelEdge: '#39445a',
  gaugeFace: '#10151f',
  gaugeLit: '#8fe3ff',
  gaugeAmber: '#ffb400',
  text: '#eef1f5',
  muted: '#9aa7b8',
  danger: '#ff5a4d',
  gold: '#ffd34d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'skylark-courier.best';
