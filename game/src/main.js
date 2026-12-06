// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the chart. ?shot=launch|chart|discovery|quota (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_DISCOVERY, EVENT_LOST, EVENT_SALVAGED, EVENT_SCANNED, EVENT_STORM, EVENT_WON } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_SALVAGE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best salvage then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  renderer.snapCamera(world.state.ship);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  // An E press is queued here when handleActions takes it, so step() still sees it:
  // handleActions runs once a frame, step() may run several times, and neither may eat it.
  let salvageQueued = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each find.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    input.takeClick();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Reach 150 salvage before the survey window closes.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.salvage > best) {
      best = world.state.salvage;
      saveBest(best);
    }
    announce(world.state.status === 'won'
      ? `Quota reached. ${world.state.salvage} salvage. Best ${best}.`
      : `${world.state.endReason} Salvage ${world.state.salvage}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_SALVAGE) salvageQueued = true;
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      audio.unlock();
      startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    const click = input.takeClick();
    const thrust = input.thrust();
    const worldClick = click === null ? null : renderer.screenToWorld(click.x, click.y);
    const salvageKey = salvageQueued;
    salvageQueued = false;
    const events = world.step(STEP, {
      tx: thrust.x,
      ty: thrust.y,
      click: worldClick,
      salvageKey,
    });
    if (events & EVENT_SCANNED) audio.scan();
    if (events & EVENT_SALVAGED) audio.salvage();
    if (events & EVENT_DISCOVERY) audio.discovery();
    if (events & EVENT_STORM) audio.warning();
    if (events & EVENT_SCANNED) announce(world.state.log[world.state.log.length - 1]?.text ?? '');
    if (events & (EVENT_WON | EVENT_LOST)) endGame();
    renderer.followCamera(world.state.ship);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  renderer.snapCamera(world.state.ship);
  announce('Starlight Salvage. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
