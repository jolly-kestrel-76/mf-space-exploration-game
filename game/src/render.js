// Drawing only: the chart's state and the current screen in, pixels out. A 1280x720 logical
// view is scaled to fit the window, and a camera follows the Kestrel across the chart. Space,
// planets and the ship are drawn from the seeded chart, so the same seed always looks the same.

import { CHART, FONT, FONT_MONO, MISSION, PALETTE, SALVAGE, SCAN } from './config.js';
import { shipSpeed } from './ship.js';
import { KIND_BEACON, KIND_CACHE, KIND_DEPOT, KIND_DERELICT, KIND_STORMSITE, KIND_VAULT } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const VIEW = { width: 1280, height: 720 };
const LOG = { x: 24, width: 560, line: 21, bottom: 24 };
const MINIMAP = { x: VIEW.width - 254, y: 76, width: 230, height: 152 };

const SITE_COLOR = {
  [KIND_DERELICT]: '#ff9d6b',
  [KIND_CACHE]: '#ffc857',
  [KIND_BEACON]: '#b78cff',
  [KIND_DEPOT]: '#7dff9e',
  [KIND_VAULT]: '#ffe066',
  [KIND_STORMSITE]: '#ff5e7a',
};
const SITE_GLYPH = {
  [KIND_DERELICT]: '✦',
  [KIND_CACHE]: '▣',
  [KIND_BEACON]: '◆',
  [KIND_DEPOT]: '⬡',
  [KIND_VAULT]: '★',
  [KIND_STORMSITE]: '✖',
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatTime(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function formatClock(elapsed) {
  const total = Math.floor(elapsed);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: CHART.width / 2, y: CHART.height / 2 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  function font(size, mono) {
    const key = `${size}:${mono ? 'm' : 's'}`;
    if (!fonts.has(key)) fonts.set(key, `${mono ? '500 ' : ''}${size}px ${mono ? FONT_MONO : FONT}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, mono) {
    context.font = font(size, mono);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function panel(x, y, width, height) {
    context.fillStyle = PALETTE.panel;
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.beginPath();
    context.roundRect(x, y, width, height, 10);
    context.fill();
    context.stroke();
  }

  function bar(x, y, width, height, fraction, color, track) {
    context.fillStyle = track ?? 'rgba(255,255,255,0.12)';
    context.beginPath();
    context.roundRect(x, y, width, height, height / 2);
    context.fill();
    if (fraction > 0) {
      context.fillStyle = color;
      context.beginPath();
      context.roundRect(x, y, Math.max(height, width * clamp(fraction, 0, 1)), height, height / 2);
      context.fill();
    }
  }

  /** Point the camera at the ship at once (screenshot scenes), instead of gliding to it. */
  function snapCamera(ship) {
    camera.x = clamp(ship.x, VIEW.width / 2, CHART.width - VIEW.width / 2);
    camera.y = clamp(ship.y, VIEW.height / 2, CHART.height - VIEW.height / 2);
  }

  function followCamera(ship) {
    const tx = clamp(ship.x, VIEW.width / 2, CHART.width - VIEW.width / 2);
    const ty = clamp(ship.y, VIEW.height / 2, CHART.height - VIEW.height / 2);
    camera.x += (tx - camera.x) * 0.08;
    camera.y += (ty - camera.y) * 0.08;
  }

  /** A click in canvas CSS pixels, turned into chart coordinates. */
  function screenToWorld(px, py) {
    const rect = canvas.getBoundingClientRect();
    const factor = canvas.width / rect.width;
    const lx = (px * factor - view.x) / view.scale;
    const ly = (py * factor - view.y) / view.scale;
    return { x: lx - VIEW.width / 2 + camera.x, y: ly - VIEW.height / 2 + camera.y };
  }

  function drawBackdrop(state) {
    const gradient = context.createLinearGradient(0, 0, 0, VIEW.height);
    gradient.addColorStop(0, PALETTE.spaceTop);
    gradient.addColorStop(1, PALETTE.spaceBottom);
    context.fillStyle = gradient;
    context.fillRect(0, 0, VIEW.width, VIEW.height);
  }

  function drawNebulae(state) {
    for (const nebula of state.nebulae) {
      const nx = (nebula.x - camera.x * 0.12) % (CHART.width * 0.9);
      const ny = (nebula.y - camera.y * 0.12) % (CHART.height * 0.9);
      const sx = ((nx + CHART.width) % CHART.width) * (VIEW.width / CHART.width);
      const sy = ((ny + CHART.height) % CHART.height) * (VIEW.height / CHART.height);
      const radius = nebula.radius * (VIEW.width / CHART.width) * 1.6;
      const color = [PALETTE.nebulaA, PALETTE.nebulaB, PALETTE.nebulaC][nebula.hue];
      const glow = context.createRadialGradient(sx, sy, 0, sx, sy, radius);
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      context.globalAlpha = 0.5;
      context.fillStyle = glow;
      context.fillRect(sx - radius, sy - radius, radius * 2, radius * 2);
      context.globalAlpha = 1;
    }
  }

  function drawStars(state) {
    for (const star of state.stars) {
      const sx = star.x - camera.x * star.layer;
      const sy = star.y - camera.y * star.layer;
      const wx = ((sx % CHART.width) + CHART.width) % CHART.width;
      const wy = ((sy % CHART.height) + CHART.height) % CHART.height;
      const px = (wx / CHART.width) * VIEW.width;
      const py = (wy / CHART.height) * VIEW.height;
      const twinkle = 0.55 + 0.45 * Math.sin(state.elapsed * 1.7 + star.twinkle);
      context.globalAlpha = twinkle;
      context.fillStyle = PALETTE.star;
      context.fillRect(px, py, star.size, star.size);
    }
    context.globalAlpha = 1;
  }

  function drawPlanet(site, state) {
    const r = site.planetRadius;
    const glow = context.createRadialGradient(site.x, site.y, r * 0.4, site.x, site.y, r * 1.5);
    glow.addColorStop(0, site.planetColor);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    context.globalAlpha = 0.28;
    context.fillStyle = glow;
    context.fillRect(site.x - r * 1.5, site.y - r * 1.5, r * 3, r * 3);
    context.globalAlpha = 1;
    const body = context.createRadialGradient(site.x - r * 0.35, site.y - r * 0.4, r * 0.1, site.x, site.y, r);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.25, site.planetColor);
    body.addColorStop(1, '#0a0d1a');
    context.fillStyle = body;
    context.beginPath();
    context.arc(site.x, site.y, r, 0, Math.PI * 2);
    context.fill();
    // Bands across the planet's face, clipped to the disc.
    context.save();
    context.beginPath();
    context.arc(site.x, site.y, r, 0, Math.PI * 2);
    context.clip();
    context.globalAlpha = 0.22;
    context.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i += 1) {
      const by = site.y - r * 0.5 + i * r * 0.45 + Math.sin(site.angle + i) * 4;
      context.fillRect(site.x - r, by, r * 2, r * 0.16);
    }
    context.globalAlpha = 0.35;
    context.fillStyle = '#000000';
    context.fillRect(site.x - r, site.y + r * 0.45, r * 2, r * 0.2);
    context.restore();
    if (site.ringed) {
      context.strokeStyle = 'rgba(223,233,255,0.5)';
      context.lineWidth = 4;
      context.beginPath();
      context.ellipse(site.x, site.y, r * 1.7, r * 0.42, -0.35, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawSiteMarker(site, state) {
    const color = site.depleted ? PALETTE.dim : SITE_COLOR[site.kind];
    const selected = state.selectedId === site.id;
    const mx = site.x;
    const my = site.y - site.planetRadius - 26;
    if (selected) {
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 1.5;
      context.setLineDash([6, 5]);
      context.beginPath();
      context.arc(site.x, site.y, site.planetRadius + 18, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
    }
    context.font = font(20);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = color;
    context.fillText(site.depleted ? '✓' : SITE_GLYPH[site.kind], mx, my);
    const label = site.scanned ? `${site.name} · ${site.value}` : `${site.name} · ?`;
    const showLabel = selected || site.scanned || site.depleted
      || Math.hypot(state.ship.x - site.x, state.ship.y - site.y) < 420;
    if (showLabel) {
      text(label, mx, my - 22, 13, site.depleted ? PALETTE.dim : PALETTE.text, 'center', true);
    }
  }

  function drawHomeStation(state) {
    const { x, y } = state.home;
    const spin = state.elapsed * 0.25;
    context.strokeStyle = 'rgba(125,255,158,0.75)';
    context.lineWidth = 3;
    context.beginPath();
    context.arc(x, y, 52, 0, Math.PI * 2);
    context.stroke();
    context.save();
    context.translate(x, y);
    context.rotate(spin);
    context.fillStyle = PALETTE.home;
    for (let i = 0; i < 4; i += 1) {
      context.rotate(Math.PI / 2);
      context.fillRect(-4, -72, 8, 22);
    }
    context.restore();
    context.fillStyle = '#0e2a1a';
    context.beginPath();
    context.arc(x, y, 26, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = PALETTE.home;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(x, y, 26, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.home;
    context.beginPath();
    context.arc(x, y, 7, 0, Math.PI * 2);
    context.fill();
    text(MISSION.homeName.toUpperCase(), x, y - 92, 13, PALETTE.home, 'center', true);
    if (state.docked) text('DOCKED — REFUELLING', x, y + 96, 12, PALETTE.fuel, 'center', true);
  }

  function drawStorms(state) {
    for (const storm of state.storms) {
      const glow = context.createRadialGradient(storm.x, storm.y, 0, storm.x, storm.y, storm.radius);
      glow.addColorStop(0, 'rgba(183,140,255,0.28)');
      glow.addColorStop(0.7, 'rgba(120,70,200,0.16)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(storm.x, storm.y, storm.radius, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(183,140,255,0.55)';
      context.lineWidth = 2;
      for (let i = 0; i < 3; i += 1) {
        const a0 = storm.spin + (i * Math.PI * 2) / 3;
        context.beginPath();
        context.arc(storm.x, storm.y, storm.radius * (0.45 + i * 0.22), a0, a0 + Math.PI * 0.9);
        context.stroke();
      }
      text('ION STORM', storm.x, storm.y - storm.radius - 10, 12, '#b78cff', 'center', true);
    }
  }

  function drawShip(state) {
    const ship = state.ship;
    const flicker = 0.75 + 0.25 * Math.sin(state.elapsed * 47);
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle + Math.PI / 2);
    if (ship.thrusting) {
      const flame = 26 * flicker + 10;
      const flameGrad = context.createLinearGradient(0, 12, 0, 12 + flame);
      flameGrad.addColorStop(0, '#ffe066');
      flameGrad.addColorStop(0.5, '#ff9d3b');
      flameGrad.addColorStop(1, 'rgba(255,80,40,0)');
      context.fillStyle = flameGrad;
      context.beginPath();
      context.moveTo(-6, 12);
      context.lineTo(0, 12 + flame);
      context.lineTo(6, 12);
      context.closePath();
      context.fill();
    }
    // The Kestrel's silhouette: a swept dart with a bright cockpit.
    context.fillStyle = '#dfe9ff';
    context.beginPath();
    context.moveTo(0, -20);
    context.lineTo(6, 2);
    context.lineTo(16, 12);
    context.lineTo(7, 9);
    context.lineTo(4, 14);
    context.lineTo(-4, 14);
    context.lineTo(-7, 9);
    context.lineTo(-16, 12);
    context.lineTo(-6, 2);
    context.closePath();
    context.fill();
    context.fillStyle = '#1c2a5e';
    context.beginPath();
    context.moveTo(0, -14);
    context.lineTo(4, -2);
    context.lineTo(-4, -2);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.accent;
    context.beginPath();
    context.arc(0, -6, 3.2, 0, Math.PI * 2);
    context.fill();
    context.restore();
    // Salvage progress ring, and the scan's answering ring.
    if (state.salvaging) {
      context.strokeStyle = PALETTE.salvage;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(ship.x, ship.y, 34, -Math.PI / 2, -Math.PI / 2 + state.salvaging.progress * Math.PI * 2);
      context.stroke();
      text('SALVAGING…', ship.x, ship.y - 46, 13, PALETTE.salvage, 'center', true);
    }
    if (state.scanning) {
      const site = state.sites.find((s) => s.id === state.scanning.siteId);
      if (site) {
        context.strokeStyle = PALETTE.accent;
        context.lineWidth = 2;
        context.setLineDash([4, 6]);
        context.beginPath();
        context.moveTo(ship.x, ship.y);
        context.lineTo(site.x, site.y);
        context.stroke();
        context.setLineDash([]);
        const r = 14 + state.scanning.progress * 46;
        context.globalAlpha = 1 - state.scanning.progress;
        context.beginPath();
        context.arc(site.x, site.y, r, 0, Math.PI * 2);
        context.stroke();
        context.globalAlpha = 1;
      }
    }
    // A dashed line to the selected site, so the next move reads at a glance.
    const target = state.sites.find((s) => s.id === state.selectedId && !s.hidden);
    if (target && !state.scanning) {
      context.strokeStyle = 'rgba(110,231,255,0.35)';
      context.lineWidth = 1.5;
      context.setLineDash([8, 8]);
      context.beginPath();
      context.moveTo(ship.x, ship.y);
      context.lineTo(target.x, target.y);
      context.stroke();
      context.setLineDash([]);
    }
  }

  function drawHud(state, best) {
    panel(24, 16, 400, 108);
    text(`SALVAGE  ${state.salvage} / ${MISSION.quota}`, 40, 44, 20, PALETTE.salvage, 'left', true);
    bar(40, 54, 368, 10, state.salvage / MISSION.quota, PALETTE.salvage);
    const fuelLow = state.ship.fuel < 25;
    text(`FUEL  ${Math.round(state.ship.fuel)}`, 40, 88, 16, fuelLow ? PALETTE.fuelLow : PALETTE.fuel, 'left', true);
    bar(150, 76, 258, 10, state.ship.fuel / 100, fuelLow ? PALETTE.fuelLow : PALETTE.fuel);
    const timeLow = state.timeLeft < 60;
    text(`SOL ${state.sol}  ·  ${formatTime(state.timeLeft)}`, 40, 112, 16, timeLow ? PALETTE.danger : PALETTE.text, 'left', true);
    const speed = Math.round(shipSpeed(state.ship));
    text(`${speed} m/s`, 330, 112, 16, PALETTE.muted, 'left', true);

    // Target line: what the selected site is, and whether it can be scanned or salvaged.
    const target = state.sites.find((s) => s.id === state.selectedId && !s.hidden);
    if (target) {
      const d = Math.round(Math.hypot(state.ship.x - target.x, state.ship.y - target.y));
      const hint = target.depleted
        ? 'depleted'
        : target.scanned
          ? (d <= SALVAGE.range ? 'press E to salvage' : `${d}m — fly closer to salvage`)
          : (d <= SCAN.range ? 'scanning…' : `${d}m — out of scan range`);
      text(`▸ ${target.name} — ${target.scanned ? target.value + ' salvage' : 'unscanned'} · ${hint}`, 24, 148, 14, PALETTE.accent, 'left', true);
    }

    drawMinimap(state);
  }

  function drawMinimap(state) {
    panel(MINIMAP.x, MINIMAP.y, MINIMAP.width, MINIMAP.height);
    text('CHART', MINIMAP.x + 12, MINIMAP.y + 18, 11, PALETTE.muted, 'left', true);
    const sx = MINIMAP.width / CHART.width;
    const sy = MINIMAP.height / CHART.height;
    const ox = MINIMAP.x;
    const oy = MINIMAP.y;
    for (const storm of state.storms) {
      context.strokeStyle = 'rgba(183,140,255,0.5)';
      context.lineWidth = 1;
      context.beginPath();
      context.arc(ox + storm.x * sx, oy + storm.y * sy, Math.max(2, storm.radius * sx), 0, Math.PI * 2);
      context.stroke();
    }
    for (const site of state.sites) {
      if (site.hidden) continue;
      context.fillStyle = site.depleted ? PALETTE.dim : site.scanned ? SITE_COLOR[site.kind] : '#5c6b8c';
      context.beginPath();
      context.arc(ox + site.x * sx, oy + site.y * sy, site.id === state.selectedId ? 4.5 : 3, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = PALETTE.home;
    context.fillRect(ox + state.home.x * sx - 3, oy + state.home.y * sy - 3, 6, 6);
    // The ship, and the slice of chart the camera shows.
    context.strokeStyle = 'rgba(232,240,255,0.5)';
    context.lineWidth = 1;
    context.strokeRect(ox + (camera.x - VIEW.width / 2) * sx, oy + (camera.y - VIEW.height / 2) * sy, VIEW.width * sx, VIEW.height * sy);
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(ox + state.ship.x * sx, oy + state.ship.y * sy, 3.5, 0, Math.PI * 2);
    context.fill();
    text('HOME', ox + state.home.x * sx + 8, oy + state.home.y * sy + 4, 10, PALETTE.home, 'left', true);
  }

  function drawLog(state) {
    const lines = state.log.slice(-5);
    const height = 30 + lines.length * LOG.line;
    const y = VIEW.height - LOG.bottom - height;
    panel(LOG.x, y, LOG.width, height);
    text('SHIP LOG', LOG.x + 14, y + 20, 11, PALETTE.muted, 'left', true);
    for (let i = 0; i < lines.length; i += 1) {
      const entry = lines[i];
      const newest = i === lines.length - 1;
      text(`${formatClock(entry.at)}  ${entry.text}`, LOG.x + 14, y + 20 + (i + 1) * LOG.line, 14, newest ? PALETTE.text : PALETTE.muted, 'left', false);
    }
  }

  function drawBanner(state) {
    if (!state.banner) return;
    const alpha = clamp(state.banner.t / 1.2, 0, 1);
    context.globalAlpha = alpha;
    text(state.banner.title, VIEW.width / 2, 190, 34, PALETTE.salvage, 'center', true);
    text(state.banner.text, VIEW.width / 2, 222, 18, PALETTE.text, 'center', false);
    context.globalAlpha = 1;
  }

  function drawStormWarning(state) {
    if (!state.inStorm) return;
    const pulse = 0.1 + 0.06 * Math.sin(state.elapsed * 6);
    context.strokeStyle = `rgba(255,94,122,${pulse + 0.25})`;
    context.lineWidth = 10;
    context.strokeRect(5, 5, VIEW.width - 10, VIEW.height - 10);
    text('⚠ ION STORM — FUEL DRAINING', VIEW.width / 2, 172, 16, PALETTE.danger, 'center', true);
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 680;
    const height = 150 + lines.length * 32;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    panel(x, y, width, height);
    text(title, VIEW.width / 2, y + 72, 44, accent ?? PALETTE.text, 'center', true);
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], VIEW.width / 2, y + 122 + i * 32, 19, PALETTE.muted, 'center', false);
    }
    text(prompt, VIEW.width / 2, y + height - 36, 20, PALETTE.salvage, 'center', false);
  }

  /** Paint one frame: space, then the chart, then the HUD, log and panels for the screen. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawBackdrop(state);
    drawNebulae(state);
    drawStars(state);
    context.save();
    context.translate(VIEW.width / 2 - camera.x, VIEW.height / 2 - camera.y);
    drawStorms(state);
    for (const site of state.sites) {
      if (!site.hidden) drawPlanet(site, state);
    }
    drawHomeStation(state);
    for (const site of state.sites) {
      if (!site.hidden) drawSiteMarker(site, state);
    }
    drawShip(state);
    context.restore();

    if (screen === SCREEN_TITLE) {
      drawPanel(
        'STARLIGHT SALVAGE',
        [
          'Pilot the survey ship Kestrel across a seeded star chart.',
          'Scan sites, salvage wrecks, watch your fuel — reach 150 salvage',
          'before the survey window closes. Richer sites lie further from home.',
          'WASD / arrows to thrust · click a site to scan · E to salvage · P to pause',
          best > 0 ? `Best salvage: ${best}` : 'No flights logged yet.',
        ],
        'Press Space or click to launch',
        PALETTE.accent,
      );
      return;
    }
    drawHud(state, best);
    drawLog(state);
    drawBanner(state);
    drawStormWarning(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The chart waits. Your fuel does not burn while paused.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const won = state.status === 'won';
      drawPanel(
        won ? 'QUOTA REACHED' : state.endReason.startsWith('Stranded') ? 'STRANDED' : 'TIME UP',
        [
          won ? 'The Kestrel comes home rich. The survey is a triumph.' : state.endReason,
          `Salvage ${state.salvage} / ${MISSION.quota} · Sites salvaged ${state.stats.salvaged} · Scanned ${state.stats.scanned}`,
          `Distance flown ${Math.round(state.stats.distanceFlown)}m · Best salvage ${best}`,
        ],
        'Press Space or click to fly again',
        won ? PALETTE.salvage : PALETTE.danger,
      );
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, snapCamera, followCamera, screenToWorld };
}
