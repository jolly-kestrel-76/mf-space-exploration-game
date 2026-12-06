// The survey ship Kestrel: thrust, drift and fuel. No drawing and no browser in here —
// the ship is a point with a velocity, and burning fuel is what turns thrust into motion.

import { SHIP } from './config.js';

export function createShip(x, y) {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    fuel: SHIP.fuelMax,
    thrusting: false,
    thrustX: 0,
    thrustY: 0,
  };
}

/** How fast the ship is moving, in metres per second. */
export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

/**
 * One fixed step of thrust. `tx` and `ty` are the wanted thrust direction (-1..1 each);
 * a zero vector coasts. Burning costs fuel, and an empty tank means no thrust at all.
 * Returns true while the engines are actually firing.
 */
export function applyThrust(ship, tx, ty, dt) {
  const want = Math.hypot(tx, ty);
  ship.thrusting = false;
  ship.thrustX = 0;
  ship.thrustY = 0;
  if (want < 0.05 || ship.fuel <= 0) return false;
  const nx = tx / want;
  const ny = ty / want;
  ship.vx += nx * SHIP.accel * dt;
  ship.vy += ny * SHIP.accel * dt;
  const speed = shipSpeed(ship);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }
  ship.fuel = Math.max(0, ship.fuel - SHIP.burnPerSecond * dt);
  ship.angle = Math.atan2(ny, nx);
  ship.thrusting = true;
  ship.thrustX = nx;
  ship.thrustY = ny;
  return true;
}

/** Coast: drag bleeds speed slowly, and the ship keeps whatever velocity it has. */
export function integrateShip(ship, dt) {
  const drag = Math.max(0, 1 - SHIP.drag * dt);
  ship.vx *= drag;
  ship.vy *= drag;
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
}
