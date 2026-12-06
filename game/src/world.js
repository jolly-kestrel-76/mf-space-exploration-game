// The star chart and the mission's rules, with no drawing and no browser in it: the sites
// worth reaching, scanning and salvaging them, the storms that punish a bad route, the fuel
// and the clock that make a route a decision, and the log of everything found. step() takes
// one fixed step and the player's command, and returns what happened as bit flags.

import { CHART, LOG_MAX, MISSION, RINGS, SALVAGE, SCAN, SHIP, STORM, BANNER_SECONDS } from './config.js';
import { applyThrust, createShip, integrateShip, shipSpeed } from './ship.js';
import { pick, rollInt } from './random.js';

export const KIND_DERELICT = 'derelict';
export const KIND_CACHE = 'cache';
export const KIND_BEACON = 'beacon';
export const KIND_DEPOT = 'depot';
export const KIND_VAULT = 'vault';
export const KIND_STORMSITE = 'stormsite';

export const EVENT_SCANNED = 1;
export const EVENT_SALVAGED = 2;
export const EVENT_DISCOVERY = 4;
export const EVENT_DOCKED = 8;
export const EVENT_STORM = 16;
export const EVENT_WON = 32;
export const EVENT_LOST = 64;

// Names of the chart's places: each site hangs off a planet, so a site reads as a place.
const PLANET_NAMES = [
  'Vela-3', 'Cygnus-2', 'Lyra-9', 'Draco-1', 'Orion-4', 'Perseus-6', 'Andromeda-2',
  'Cassiopeia-5', 'Aquila-7', 'Phoenix-3', 'Hydra-8', 'Corvus-1',
];
const PLANET_COLORS = ['#c96a3b', '#7fb069', '#5b8dd9', '#d9a05b', '#8e6cc8', '#4db6ac', '#e07856'];
const SITE_KIND_LABEL = {
  [KIND_DERELICT]: 'derelict freighter',
  [KIND_CACHE]: 'supply cache',
  [KIND_BEACON]: 'ancient beacon',
  [KIND_DEPOT]: 'fuel depot',
  [KIND_VAULT]: 'the Vault of Aurel',
  [KIND_STORMSITE]: 'storm-wreck',
};

// What a salvage can turn up besides salvage: a twist that changes the next move.
const SALVAGE_TWISTS = [
  { text: 'Found a sealed fuel cell in the wreck: +12 fuel.', fuel: 12, salvage: 0 },
  { text: 'Hull breach while cutting in — vented 6 fuel clearing it.', fuel: -6, salvage: 0 },
  { text: 'Exposed solar panels still good: +10 salvage.', fuel: 0, salvage: 10 },
  { text: 'A survivor’s log points spinward — a rich site lies further out.', fuel: 0, salvage: 0 },
  { text: 'Clean cut, no surprises. The hold is yours.', fuel: 0, salvage: 0 },
];

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** A site's salvage value grows with how far it sits from home: the map rewards going further. */
function siteValue(kind, distFromHome, random) {
  const reach = 1 + distFromHome / 1400;
  const base = {
    [KIND_DERELICT]: rollInt(random, 24, 40),
    [KIND_CACHE]: rollInt(random, 14, 26),
    [KIND_BEACON]: rollInt(random, 8, 14),
    [KIND_DEPOT]: 5,
    [KIND_VAULT]: rollInt(random, 60, 80),
    [KIND_STORMSITE]: rollInt(random, 42, 62),
  }[kind];
  return Math.round(base * reach);
}

function makeSite(random, id, name, kind, x, y, distFromHome) {
  return {
    id,
    name,
    kind,
    x,
    y,
    radius: kind === KIND_VAULT ? 34 : 26,
    planetRadius: 34 + random() * 42,
    planetColor: pick(random, PLANET_COLORS),
    ringed: random() < 0.3,
    value: siteValue(kind, distFromHome, random),
    scanned: false,
    depleted: false,
    hidden: kind === KIND_VAULT,
    angle: random() * Math.PI * 2,
  };
}

export function createWorld(random) {
  const home = { x: CHART.width / 2, y: CHART.height / 2 };
  const state = {
    ship: createShip(home.x, home.y + 190),
    home,
    sites: [],
    storms: [],
    stars: [],
    nebulae: [],
    salvage: 0,
    timeLeft: MISSION.timeSeconds,
    elapsed: 0,
    sol: MISSION.sol,
    status: 'playing',
    selectedId: null,
    scanning: null,
    salvaging: null,
    banner: null,
    log: [],
    docked: false,
    inStorm: false,
    stats: { scanned: 0, salvaged: 0, distanceFlown: 0 },
    endReason: '',
  };

  function log(text) {
    state.log.push({ text, at: state.elapsed });
    if (state.log.length > LOG_MAX) state.log.shift();
  }

  function showBanner(title, text) {
    state.banner = { title, text, t: BANNER_SECONDS };
  }

  function buildChart() {
    state.sites = [];
    state.storms = [];
    state.stars = [];
    state.nebulae = [];
    // A deep starfield and a few nebulae, fixed by the seed so the chart always looks the same.
    for (let i = 0; i < 420; i += 1) {
      state.stars.push({
        x: random() * CHART.width,
        y: random() * CHART.height,
        size: 0.6 + random() * 1.8,
        twinkle: random() * Math.PI * 2,
        layer: random() < 0.5 ? 0.25 : 0.55,
      });
    }
    for (let i = 0; i < 9; i += 1) {
      state.nebulae.push({
        x: random() * CHART.width,
        y: random() * CHART.height,
        radius: 260 + random() * 420,
        hue: i % 3,
      });
    }
    // Sites in rings around home; each ring's kinds are dealt from a shuffled deck.
    const names = [...PLANET_NAMES];
    let id = 0;
    const decks = [
      [KIND_CACHE, KIND_DERELICT, KIND_DEPOT],
      [KIND_DERELICT, KIND_DERELICT, KIND_CACHE, KIND_BEACON, KIND_DEPOT],
      [KIND_DERELICT, KIND_CACHE, KIND_CACHE, KIND_BEACON, KIND_STORMSITE],
    ];
    for (let ring = 0; ring < RINGS.length; ring += 1) {
      const { min, max, count } = RINGS[ring];
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2 + random() * 0.9 + ring * 0.7;
        const dist = min + random() * (max - min);
        const x = home.x + Math.cos(angle) * dist;
        const y = home.y + Math.sin(angle) * dist * 0.82;
        const kind = decks[ring][i];
        const name = names.splice(Math.floor(random() * names.length), 1)[0];
        state.sites.push(makeSite(random, id, name, kind, x, y, dist));
        id += 1;
      }
    }
    // The Vault of Aurel starts hidden; only a beacon can decode its coordinates.
    state.sites.push(makeSite(random, id, 'Aurel-Prime', KIND_VAULT, home.x + 1750, home.y - 620, 1900));
    // Storm clouds drift across the outer chart, and one rich wreck hides inside the far one.
    for (let i = 0; i < STORM.count; i += 1) {
      const angle = random() * Math.PI * 2;
      const dist = 1250 + random() * 550;
      const storm = {
        x: home.x + Math.cos(angle) * dist,
        y: home.y + Math.sin(angle) * dist * 0.8,
        radius: STORM.radiusMin + random() * (STORM.radiusMax - STORM.radiusMin),
        vx: (random() - 0.5) * STORM.driftSpeed * 2,
        vy: (random() - 0.5) * STORM.driftSpeed * 2,
        spin: random() * Math.PI * 2,
      };
      state.storms.push(storm);
      if (i === 0) {
        const wreck = state.sites.find((s) => s.kind === KIND_STORMSITE);
        if (wreck) {
          wreck.x = storm.x;
          wreck.y = storm.y;
        }
      }
    }
  }

  function reset() {
    state.ship = createShip(home.x, home.y + 190);
    state.salvage = 0;
    state.timeLeft = MISSION.timeSeconds;
    state.elapsed = 0;
    state.status = 'playing';
    state.selectedId = null;
    state.scanning = null;
    state.salvaging = null;
    state.banner = null;
    state.log = [];
    state.docked = false;
    state.inStorm = false;
    state.stats = { scanned: 0, salvaged: 0, distanceFlown: 0 };
    state.endReason = '';
    buildChart();
    log(`Sol ${MISSION.sol} — Kestrel away from ${MISSION.homeName}. Quota: ${MISSION.quota} salvage.`);
    log('Click a site to scan it. Fly close and press E to salvage.');
  }

  function selectedSite() {
    return state.sites.find((s) => s.id === state.selectedId && !s.hidden) ?? null;
  }

  /** The player clicked the chart: pick the site nearest the click, if one is close enough. */
  function selectSiteAt(wx, wy) {
    let best = null;
    let bestDist = 70;
    for (const site of state.sites) {
      if (site.hidden || site.depleted) continue;
      const d = distance(wx, wy, site.x, site.y);
      if (d < bestDist) {
        bestDist = d;
        best = site;
      }
    }
    if (best) {
      state.selectedId = best.id;
      const d = Math.round(distance(state.ship.x, state.ship.y, best.x, best.y));
      if (best.scanned) log(`Target: ${best.name} — ${SITE_KIND_LABEL[best.kind]}, ${best.value} salvage, ${d}m.`);
      else log(`Target: ${best.name} — unscanned, ${d}m. Fly within ${SCAN.range}m to scan.`);
      return true;
    }
    state.selectedId = null;
    return false;
  }

  function beginScan(site) {
    if (state.scanning || site.scanned) return;
    state.scanning = { siteId: site.id, progress: 0 };
  }

  function finishScan(site) {
    site.scanned = true;
    state.stats.scanned += 1;
    state.ship.fuel = Math.max(0, state.ship.fuel - SCAN.fuelCost);
    log(`Scanned ${site.name}: ${SITE_KIND_LABEL[site.kind]} — est. ${site.value} salvage.`);
    return EVENT_SCANNED;
  }

  function beginSalvage(site) {
    if (state.salvaging || site.depleted) return;
    state.salvaging = { siteId: site.id, progress: 0 };
    log(`Cutting into ${site.name}… hold position.`);
  }

  function finishSalvage(site) {
    site.depleted = true;
    state.stats.salvaged += 1;
    let gained = site.value;
    let events = EVENT_SALVAGED;
    let bannerText = `+${gained} salvage`;
    if (site.kind === KIND_DEPOT) {
      state.ship.fuel = SHIP.fuelMax;
      log(`Docked at the ${site.name} fuel depot — tanks full. +${gained} salvage.`);
      showBanner('FUEL DEPOT', `Tanks refilled · +${gained} salvage`);
      state.salvage += gained;
      return events | EVENT_DISCOVERY;
    }
    if (site.kind === KIND_BEACON) {
      const vault = state.sites.find((s) => s.kind === KIND_VAULT);
      if (vault) vault.hidden = false;
      log(`Ancient beacon on ${site.name} decoded — the Vault of Aurel lies far spinward.`);
      showBanner('ANCIENT BEACON', 'Coordinates decoded: the Vault of Aurel');
      state.salvage += gained;
      return events | EVENT_DISCOVERY;
    }
    // Most wrecks hold one twist: a fuel cell, a breach, exposed panels, or a tip further out.
    const twist = pick(random, SALVAGE_TWISTS);
    if (twist.fuel !== 0) {
      state.ship.fuel = Math.max(0, Math.min(SHIP.fuelMax, state.ship.fuel + twist.fuel));
    }
    gained += twist.salvage;
    log(`Salvaged ${site.name}: +${site.value} salvage. ${twist.text}`);
    showBanner(`SALVAGED ${site.name.toUpperCase()}`, `${bannerText}${twist.salvage ? ` · +${twist.salvage} panels` : ''}`);
    state.salvage += gained;
    return events | EVENT_DISCOVERY;
  }

  function endMission(status, reason) {
    if (state.status !== 'playing') return status === 'won' ? EVENT_WON : EVENT_LOST;
    state.status = status;
    state.endReason = reason;
    if (status === 'won') {
      log(`Quota reached — ${state.salvage} salvage. Kestrel is coming home rich.`);
      return EVENT_WON;
    }
    log(reason);
    return EVENT_LOST;
  }

  /**
   * One fixed step. `cmd` is { tx, ty, click, salvageKey }: thrust direction, a chart click
   * in world coordinates (or null), and whether E was pressed this step. Returns event flags.
   */
  function step(dt, cmd) {
    let events = 0;
    if (state.status !== 'playing') return events;
    state.elapsed += dt;
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      return endMission('lost', 'Time up — the survey window closed with the quota unmet.');
    }

    const ship = state.ship;
    const beforeX = ship.x;
    const beforeY = ship.y;
    applyThrust(ship, cmd.tx, cmd.ty, dt);
    integrateShip(ship, dt);
    ship.x = Math.min(CHART.width - 40, Math.max(40, ship.x));
    ship.y = Math.min(CHART.height - 40, Math.max(40, ship.y));
    state.stats.distanceFlown += distance(beforeX, beforeY, ship.x, ship.y);

    if (cmd.click) selectSiteAt(cmd.click.x, cmd.click.y);

    // Storms drift, and one inside a storm drains fuel every second it stays there.
    let stormNow = false;
    for (const storm of state.storms) {
      storm.x += storm.vx * dt;
      storm.y += storm.vy * dt;
      storm.spin += dt * 0.4;
      if (storm.x < storm.radius || storm.x > CHART.width - storm.radius) storm.vx *= -1;
      if (storm.y < storm.radius || storm.y > CHART.height - storm.radius) storm.vy *= -1;
      if (distance(ship.x, ship.y, storm.x, storm.y) < storm.radius) {
        stormNow = true;
        ship.fuel = Math.max(0, ship.fuel - STORM.drainPerSecond * dt);
      }
    }
    if (stormNow && !state.inStorm) {
      log('Ion storm! Fuel is draining — get clear or push through fast.');
      events |= EVENT_STORM;
    }
    state.inStorm = stormNow;

    // Docking at home refuels; a depot does the same when its salvage runs.
    const homeDist = distance(ship.x, ship.y, home.x, home.y);
    if (homeDist < SHIP.dockRadius) {
      if (ship.fuel < SHIP.fuelMax) {
        ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + SHIP.dockRefuelPerSecond * dt);
        if (!state.docked) {
          log(`Docked at ${MISSION.homeName} — refuelling.`);
          events |= EVENT_DOCKED;
        }
      }
      state.docked = true;
    } else {
      state.docked = false;
    }

    // A site close by reveals itself without a scan; a selected one in range starts scanning.
    const target = selectedSite();
    for (const site of state.sites) {
      if (!site.hidden && !site.scanned && !site.depleted && distance(ship.x, ship.y, site.x, site.y) < SCAN.autoRevealRange) {
        events |= finishScan(site);
      }
    }
    if (target && !target.scanned && !state.scanning && distance(ship.x, ship.y, target.x, target.y) <= SCAN.range) {
      beginScan(target);
    }
    if (state.scanning) {
      const site = state.sites.find((s) => s.id === state.scanning.siteId);
      state.scanning.progress += dt / SCAN.channelSeconds;
      if (!site || site.scanned || distance(ship.x, ship.y, site.x, site.y) > SCAN.range + 120) {
        state.scanning = null;
      } else if (state.scanning.progress >= 1) {
        state.scanning = null;
        events |= finishScan(site);
      }
    }

    // Salvage needs the ship close and nearly still; E (or a click on a close site) starts it.
    if (cmd.salvageKey && target && !target.depleted && distance(ship.x, ship.y, target.x, target.y) <= SALVAGE.range) {
      beginSalvage(target);
    }
    if (cmd.click && target && !target.depleted && distance(ship.x, ship.y, target.x, target.y) <= SALVAGE.range) {
      beginSalvage(target);
    }
    if (state.salvaging) {
      const site = state.sites.find((s) => s.id === state.salvaging.siteId);
      const near = site && distance(ship.x, ship.y, site.x, site.y) <= SALVAGE.range + 60;
      const slow = shipSpeed(ship) < 90;
      if (!site || site.depleted || !near || !slow) {
        if (site && !site.depleted) log('Salvage interrupted — hold close and slow.');
        state.salvaging = null;
      } else {
        state.salvaging.progress += dt / SALVAGE.channelSeconds;
        if (state.salvaging.progress >= 1) {
          state.salvaging = null;
          events |= finishSalvage(site);
        }
      }
    }

    if (state.banner) {
      state.banner.t -= dt;
      if (state.banner.t <= 0) state.banner = null;
    }

    // Win the moment the quota is met; strand only when the tank is dry and the drift has died.
    if (state.salvage >= MISSION.quota) {
      return events | endMission('won', '');
    }
    if (ship.fuel <= 0 && shipSpeed(ship) < 15 && homeDist > SHIP.dockRadius + 40) {
      return events | endMission('lost', 'Stranded — out of fuel, drifting dark between the stars.');
    }
    return events;
  }

  reset();
  return { state, reset, step, selectSiteAt, selectedSite };
}
