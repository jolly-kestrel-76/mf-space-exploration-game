// The screenshot scenes behind ?shot=launch|chart|discovery|quota. Each one plays the real
// rules forward from a fresh world, steered by a simple autopilot (fly to the nearest site
// worth salvaging, scan on approach, brake to a stop and salvage, head home when the tank
// runs low), so the frame is what a real game looks like and the same seed always gives the
// same frame. The quota scene plays until the quota is met, so it ends on the win panel.

import { CHART, MISSION, SALVAGE, SCAN, SHIP, STEP } from './config.js';
import { EVENT_DISCOVERY, EVENT_LOST, EVENT_SALVAGED, EVENT_WON } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const CHART_SECONDS = 30;
const DISCOVERY_LIMIT_SECONDS = 180;
const QUOTA_LIMIT_SECONDS = 600;

/** Thrust that steers the ship toward `tx, ty` and brakes to arrive slow enough to salvage. */
function steerTo(state, tx, ty) {
  const ship = state.ship;
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { x: 0, y: 0 };
  const want = Math.min(240, dist * 0.55);
  const dvx = (dx / dist) * want - ship.vx;
  const dvy = (dy / dist) * want - ship.vy;
  const mag = Math.hypot(dvx, dvy);
  if (mag < 20) return { x: 0, y: 0 };
  return { x: dvx / mag, y: dvy / mag };
}

/** Braking thrust: kill the velocity so a salvage channel can run. */
function brake(state) {
  const ship = state.ship;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed < 10) return { x: 0, y: 0 };
  return { x: -ship.vx / speed, y: -ship.vy / speed };
}

/**
 * The autopilot's command for one step: where to fly, and whether to press E. It heads home
 * to refuel below 35 fuel, salvages the nearest site it can reach, and otherwise chases the
 * richest near site — the same decisions a player makes, just slower.
 */
function autopilot(state) {
  const ship = state.ship;
  const home = state.home;
  const homeDist = Math.hypot(ship.x - home.x, ship.y - home.y);
  // A salvage channel needs the ship slow and close: hold still while one runs.
  if (state.salvaging) return { ...brake(state), salvageKey: false };
  if (ship.fuel < 35 && homeDist > SHIP.dockRadius - 20) {
    state.selectedId = null;
    return { ...steerTo(state, home.x, home.y), salvageKey: false };
  }
  let target = null;
  let targetDist = Infinity;
  for (const site of state.sites) {
    if (site.hidden || site.depleted) continue;
    const d = Math.hypot(ship.x - site.x, ship.y - site.y);
    if (d < targetDist) {
      targetDist = d;
      target = site;
    }
  }
  if (target === null) {
    state.selectedId = null;
    return { x: 0, y: 0, salvageKey: false };
  }
  // The autopilot selects its target the way a click would: without a selection the
  // world has nothing to scan or salvage, and the pilot would orbit forever.
  state.selectedId = target.id;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (targetDist <= SALVAGE.range && target.scanned) {
    if (speed > 70) return { ...brake(state), salvageKey: false };
    return { x: 0, y: 0, salvageKey: true };
  }
  return { ...steerTo(state, target.x, target.y), salvageKey: false };
}

/**
 * Set `world` to the named scene (launch, chart, discovery or quota; any other name is
 * launch) and return the screen to draw over it and the best salvage to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'chart' && name !== 'discovery' && name !== 'quota') {
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'quota' ? QUOTA_LIMIT_SECONDS : name === 'discovery' ? DISCOVERY_LIMIT_SECONDS : CHART_SECONDS;
  let won = false;
  for (let index = 0; index < limit / STEP; index += 1) {
    const cmd = autopilot(world.state);
    const events = world.step(STEP, { tx: cmd.x, ty: cmd.y, click: null, salvageKey: cmd.salvageKey });
    if (events & EVENT_WON) {
      won = true;
      break;
    }
    if (events & EVENT_LOST) break;
    // The discovery scene stops the moment a salvage lands, while its banner is still up.
    if (name === 'discovery' && (events & EVENT_SALVAGED) && world.state.banner) break;
  }
  if (name === 'quota' && won) return { screen: SCREEN_OVER, best: world.state.salvage };
  if (world.state.status !== 'playing') return { screen: SCREEN_OVER, best: world.state.salvage };
  return { screen: SCREEN_PLAY, best: 0 };
}
