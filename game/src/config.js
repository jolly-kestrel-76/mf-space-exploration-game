// Starlight Salvage: every tuning number, colour and piece of fiction in one place.
// The chart is a fixed 3600x2400 logical area; the renderer follows the ship with a camera,
// so no rule below depends on the screen size. Distances read as metres in the fiction.

export const CHART = { width: 3600, height: 2400 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The survey ship Kestrel. Thrust is an acceleration; drift is the point. */
export const SHIP = {
  radius: 14,
  accel: 300,
  maxSpeed: 340,
  drag: 0.12,
  burnPerSecond: 3.0,
  fuelMax: 100,
  dockRadius: 150,
  dockRefuelPerSecond: 45,
};

/** The mission: reach the salvage quota before the clock runs out. */
export const MISSION = {
  quota: 150,
  timeSeconds: 300,
  sol: 1,
  homeName: 'Meridian Station',
};

/** How far a scan reaches, how close salvage needs, and how long each channel takes. */
export const SCAN = {
  range: 850,
  channelSeconds: 0.8,
  fuelCost: 1,
  autoRevealRange: 320,
};

export const SALVAGE = {
  range: 120,
  channelSeconds: 2.5,
};

/** A storm cloud drains fuel while the ship is inside it. */
export const STORM = {
  count: 2,
  radiusMin: 190,
  radiusMax: 260,
  driftSpeed: 12,
  drainPerSecond: 5,
};

/** Site rings: near sites are safe and thin, far sites are rich and risky. */
export const RINGS = [
  { min: 360, max: 720, count: 3 },
  { min: 780, max: 1280, count: 5 },
  { min: 1340, max: 2050, count: 5 },
];

/** The log panel keeps this many entries; older ones scroll away. */
export const LOG_MAX = 6;

/** How long a discovery banner stays on screen, in seconds. */
export const BANNER_SECONDS = 4.5;

export const PALETTE = {
  backdrop: '#04060f',
  spaceTop: '#070d24',
  spaceBottom: '#02030a',
  nebulaA: '#1c2a5e',
  nebulaB: '#3d1f4d',
  nebulaC: '#0e3a44',
  star: '#dfe9ff',
  text: '#e8f0ff',
  muted: '#93a3c4',
  dim: '#5c6b8c',
  panel: 'rgba(8, 14, 32, 0.82)',
  panelEdge: '#2a3a63',
  accent: '#6ee7ff',
  salvage: '#ffc857',
  fuel: '#7dff9e',
  fuelLow: '#ff6b5e',
  danger: '#ff5e7a',
  home: '#7dff9e',
  siteRing: '#3d5a8f',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_MONO = '"SF Mono", "Cascadia Code", ui-monospace, Menlo, Consolas, monospace';

/** Where the best salvage is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-salvage.best';
