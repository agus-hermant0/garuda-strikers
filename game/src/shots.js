// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules forward
// from a fresh world for a fixed number of steps, steered by a simple autopilot for the
// controlled Garuda player (chase the ball, dribble at the goal, shoot in range), so the frame
// is what a short game really looks like and the same seed always gives the same frame.
import { PITCH, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_CELEBRATE, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 3;
const PLAY_SECONDS = 22;
const END_LIMIT_SECONDS = 400;

/** Autopilot for the human-controlled Garuda player: {x, y} steering plus world action bits. */
function autopilot(state) {
  const player = state.players[state.controlled];
  const ball = state.ball;
  const attackX = PITCH.x + PITCH.w;
  const goalY = PITCH.y + PITCH.h / 2;
  let tx;
  let ty;
  let actions = 0;
  if (state.owner === player) {
    const dx = attackX - player.x;
    const dy = goalY - player.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 250) {
      actions = 1; // shoot (world bit 1)
      tx = attackX;
      ty = goalY;
    } else {
      tx = attackX;
      ty = goalY + (player.y - goalY) * 0.35;
    }
  } else {
    tx = ball.x;
    ty = ball.y;
  }
  const mx = tx - player.x;
  const my = ty - player.y;
  const len = Math.sqrt(mx * mx + my * my) || 1;
  return { input: { x: mx / len, y: my / len }, actions };
}

/**
 * Set `world` to the named scene (start, play, end or celebrate; any other name
 * is start) and return the screen to draw over it and the best score to show.
 * The celebrate scene plays a full match, then stages the victory party:
 * the blocky Garuda heroes celebrating on the pitch.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end' && name !== 'celebrate') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      const auto = autopilot(world.state);
      world.step(STEP, auto.input, auto.actions);
    }
    world.reset();
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'play' ? PLAY_SECONDS : END_LIMIT_SECONDS;
  for (let index = 0; index < limit / STEP; index += 1) {
    const auto = autopilot(world.state);
    const events = world.step(STEP, auto.input, auto.actions);
    if (events & EVENT_OVER) break;
    if (name === 'play' && world.state.phase === 'goal') break; // catch a goal celebration if one happens
  }
  const over = world.state.phase === 'over';
  if (name === 'celebrate') {
    return { screen: SCREEN_CELEBRATE, best: world.state.scoreHome };
  }
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.scoreHome };
}
