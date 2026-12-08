// The game's rules and state, with no drawing and no browser in it: two 4v4 teams, the ball,
// possession, tackling, shooting, passing, goals, kickoffs and the 2-minute clock. step()
// advances one fixed step and returns what happened as bit flags, so the caller can react
// without the world knowing about screens or sound. Nothing here allocates after createWorld
// returns. All randomness comes from the seeded generator, so a seed replays the same game.
import {
  AI_ATTACK, BALL, FORMATION_AWAY, FORMATION_HOME, GK_FACTOR, GOAL, GOAL_BANNER_SECONDS, MATCH_SECONDS,
  PASS_AHEAD, PITCH, PLAYER, PLAYER_RADIUS, TEAM_AWAY, TEAM_HOME,
} from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_OVER = 2;

const TAU = Math.PI * 2;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function dist(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

export function goalCenterY() {
  return PITCH.y + PITCH.h / 2;
}

export function goalMouthTop() {
  return goalCenterY() - GOAL.mouth / 2;
}

export function goalMouthBottom() {
  return goalCenterY() + GOAL.mouth / 2;
}

export function createWorld(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    const formation = team === TEAM_HOME ? FORMATION_HOME : FORMATION_AWAY;
    for (let index = 0; index < 4; index += 1) {
      players.push({
        team, role: formation[index].role,
        x: formation[index].x, y: formation[index].y,
        vx: 0, vy: 0,
        hx: formation[index].x, hy: formation[index].y,
        tackleTimer: 0, blockTimer: 0, holdTimer: 0,
        faceX: team === TEAM_HOME ? 1 : -1, faceY: 0,
      });
    }
  }
  const ball = { x: 0, y: 0, vx: 0, vy: 0 };
  const state = {
    players, ball,
    scoreHome: 0, scoreAway: 0,
    timeLeft: MATCH_SECONDS,
    phase: 'play', // 'play' | 'goal' | 'over'
    goalTimer: 0, goalTeam: TEAM_HOME,
    owner: null, // the player holding the ball, or null while it is loose
    ownerSince: 0, // elapsed time the current owner gained the ball (tackle immunity window)
    shotError: 0, // the keeper's misread of the current shot, rolled once per kick
    noTouch: null, noTouchTimer: 0, // player who just kicked, briefly cannot retake it
    lastKickTeam: TEAM_HOME, // whose shot/pass the loose ball is, for block filtering
    graceTimer: 0, // after a keeper's clearance, nobody can block the ball in flight
    controlled: 1, // index into players: the home player the human steers
    kickoffTeam: TEAM_HOME,
    elapsed: 0,
  };

  function formationOf(team) {
    return team === TEAM_HOME ? FORMATION_HOME : FORMATION_AWAY;
  }

  function resetPositions(kickoffTeam) {
    for (let index = 0; index < players.length; index += 1) {
      const player = players[index];
      const spot = formationOf(player.team)[index % 4];
      player.x = spot.x;
      player.y = spot.y;
      player.vx = 0;
      player.vy = 0;
      player.tackleTimer = 0;
      player.blockTimer = 0;
      player.holdTimer = 0;
      player.faceX = player.team === TEAM_HOME ? 1 : -1;
      player.faceY = 0;
    }
    // Kicking team's forward starts on the ball.
    const fw = players[kickoffTeam * 4 + 3];
    fw.x = PITCH.x + PITCH.w / 2 + (kickoffTeam === TEAM_HOME ? -26 : 26);
    fw.y = goalCenterY();
    ball.x = PITCH.x + PITCH.w / 2;
    ball.y = goalCenterY();
    ball.vx = 0;
    ball.vy = 0;
    state.owner = fw;
    state.ownerSince = state.elapsed;
    state.noTouch = null;
    state.noTouchTimer = 0;
    state.controlled = kickoffTeam === TEAM_HOME ? kickoffTeam * 4 + 3 : nearestHomeToBall();
  }

  function reset() {
    state.scoreHome = 0;
    state.scoreAway = 0;
    state.timeLeft = MATCH_SECONDS;
    state.phase = 'play';
    state.goalTimer = 0;
    state.goalTeam = TEAM_HOME;
    state.kickoffTeam = TEAM_HOME;
    state.elapsed = 0;
    resetPositions(TEAM_HOME);
  }

  function nearestHomeToBall() {
    let best = 0;
    let bestDist = Infinity;
    for (let index = 0; index < 4; index += 1) {
      const d = dist(players[index].x, players[index].y, ball.x, ball.y);
      if (d < bestDist) { bestDist = d; best = index; }
    }
    return best;
  }

  function nearestToBall(team, exclude) {
    let best = null;
    let bestDist = Infinity;
    for (let index = 0; index < players.length; index += 1) {
      const player = players[index];
      if (player.team !== team || player === exclude) continue;
      const d = dist(player.x, player.y, ball.x, ball.y);
      if (d < bestDist) { bestDist = d; best = player; }
    }
    return best;
  }

  function attackGoalX(team) {
    return team === TEAM_HOME ? PITCH.x + PITCH.w : PITCH.x;
  }

  function ownGoalX(team) {
    return team === TEAM_HOME ? PITCH.x : PITCH.x + PITCH.w;
  }

  function moveToward(player, tx, ty, speed, dt) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 4) { player.vx = 0; player.vy = 0; return; }
    player.vx = (dx / d) * speed;
    player.vy = (dy / d) * speed;
    player.faceX = dx / d;
    player.faceY = dy / d;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
  }

  function clampToPitch(player) {
    player.x = clamp(player.x, PITCH.x + PLAYER_RADIUS, PITCH.x + PITCH.w - PLAYER_RADIUS);
    player.y = clamp(player.y, PITCH.y + PLAYER_RADIUS, PITCH.y + PITCH.h - PLAYER_RADIUS);
  }

  function kickBall(player, tx, ty, power) {
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    ball.vx = (dx / d) * power;
    ball.vy = (dy / d) * power;
    state.owner = null;
    state.noTouch = player;
    state.noTouchTimer = 0.45;
    state.lastKickTeam = player.team;
    // The keeper's misread of this kick, rolled once: shots at the home goal
    // are misread more (the home keeper commits to the wrong spot more
    // often), so the away side's rare chances are worth more than a routine save.
    const errorRange = player.team === TEAM_HOME ? 110 : 340;
    state.shotError = (random() - 0.5) * errorRange;
    player.holdTimer = 0;
  }

  function shoot(player) {
    const gx = attackGoalX(player.team);
    const dGoal = dist(player.x, player.y, gx, goalCenterY());
    // Shots stay on target: the keeper has to save them, the frame does not.
    const spread = dGoal > 200 ? GOAL.mouth - 50 : GOAL.mouth - 30;
    const gy = goalCenterY() + (random() - 0.5) * spread;
    kickBall(player, gx, gy, PLAYER.shootPower);
  }

  function pass(player) {
    // Pass to the teammate with the most space: open mates ahead of the ball,
    // weighted by how far their nearest marker is.
    const dir = player.team === TEAM_HOME ? 1 : -1;
    let best = null;
    let bestScore = -Infinity;
    for (const mate of players) {
      if (mate.team !== player.team || mate === player) continue;
      let nearestOpp = Infinity;
      for (const opp of players) {
        if (opp.team === player.team) continue;
        nearestOpp = Math.min(nearestOpp, dist(opp.x, opp.y, mate.x, mate.y));
      }
      const ahead = (mate.x - player.x) * dir;
      const d = dist(player.x, player.y, mate.x, mate.y);
      const score = nearestOpp * 1.2 + ahead * PASS_AHEAD[player.team] - d * 0.3;
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    if (best) {
      // Lead the pass slightly along the teammate's motion.
      kickBall(player, best.x + best.vx * 0.25, best.y + best.vy * 0.25, PLAYER.passPower);
    }
  }

  /** The simple brain for one AI player. `control` is the human input for the controlled one. */
  function aiMove(player, dt) {
    const ballLoose = state.owner === null;
    const myBall = state.owner === player;
    const teamBall = state.owner !== null && state.owner.team === player.team;
    const gx = attackGoalX(player.team);
    const ox = ownGoalX(player.team);

    if (player.role === 'GK') {
      // Per-team keeper pace: the home keeper is a touch slower, the away
      // keeper a touch quicker.
      const gkSpeed = PLAYER.gkSpeed * GK_FACTOR[player.team];
      const guardX = ox + (player.team === TEAM_HOME ? 34 : -34);
      if (myBall) {
        player.holdTimer += dt;
        if (player.holdTimer > 0.7) {
          // Clear up the wing, hard, so it flies past the attackers camped in
          // front of the goal instead of straight into them.
          const wingY = random() < 0.5 ? PITCH.y + 70 : PITCH.y + PITCH.h - 70;
          kickBall(player, PITCH.x + PITCH.w / 2 + (player.team === TEAM_HOME ? 200 : -200), wingY, 680);
          state.graceTimer = 0.55; // the clearance cannot be blocked in flight
        }
        return;
      }
      // Rush a slow loose ball near our goal. A fast ball flying at the goal is
      // NOT rushed: the keeper holds the line and cuts across to its crossing
      // point instead (below), or the goal is left wide open.
      const ballSpeed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
      if (ballLoose && ballSpeed < 300 && Math.abs(ball.x - ox) < 190 && dist(player.x, player.y, ball.x, ball.y) < 210) {
        moveToward(player, ball.x, ball.y, gkSpeed * 1.25, dt);
        clampToPitch(player);
        return;
      }
      // A shot is already flying at our goal: cut across to where it will cross
      // the goal line. The misread is rolled once per shot, so the keeper
      // commits to a spot and corners can still beat him.
      const towardUs = player.team === TEAM_HOME ? ball.vx < -250 : ball.vx > 250;
      if (ballLoose && towardUs && Math.abs(ball.x - ox) < 430) {
        const timeToLine = (ox - ball.x) / ball.vx;
        const crossY = clamp(
          ball.y + ball.vy * timeToLine + state.shotError,
          goalMouthTop() - 10,
          goalMouthBottom() + 10,
        );
        moveToward(player, guardX, crossY, gkSpeed * 1.0, dt);
        clampToPitch(player);
        return;
      }
      // Stand on the line between the ball and the middle of our goal: that is
      // where a shot comes through, so the keeper is already in its path. The
      // spot is the ball-to-goal-centre line evaluated at the keeper's depth.
      const goalX = ox;
      const factor = clamp((guardX - ball.x) / (goalX - ball.x || 1), 0, 1);
      const guardY = clamp(
        ball.y + (goalCenterY() - ball.y) * factor,
        goalMouthTop() - 10,
        goalMouthBottom() + 10,
      );
      moveToward(player, guardX, guardY, gkSpeed * 1.05, dt);
      clampToPitch(player);
      return;
    }

    if (myBall) {
      // In shooting range, shoot first: a striker with a defender on his back
      // finishes instead of passing, or the chance is gone before the pass
      // leaves his foot. Only outside range does pressure force a pass.
      const attack = AI_ATTACK;
      const dGoal = dist(player.x, player.y, gx, goalCenterY());
      if (dGoal < attack.shootRange[player.team]) { shoot(player); return; }
      // Pressured by an opponent right on top of us: pass instead of dribbling
      // into the tackle. Pressure is measured to the BALL, not to us: a
      // defender closing head-on reaches the ball (which rides 30px ahead of
      // us) well before it reaches us, so measuring to us passes too late.
      let nearestOpp = Infinity;
      let nearestOppPlayer = null;
      for (const opp of players) {
        if (opp.team === player.team) continue;
        const d = dist(opp.x, opp.y, ball.x, ball.y);
        if (d < nearestOpp) { nearestOpp = d; nearestOppPlayer = opp; }
      }
      if (nearestOpp < attack.passPressure[player.team]) { pass(player); return; }
      // Dribble at the goal; under pressure, cut toward the nearer wing to
      // wrong-foot the chaser instead of running straight into the tackle.
      let ty = goalCenterY() + (player.y - goalCenterY()) * 0.35;
      if (nearestOpp < attack.wingCut[player.team]) {
        const side = player.y < goalCenterY() ? -1 : 1;
        ty = clamp(player.y + side * 150, PITCH.y + 50, PITCH.y + PITCH.h - 50);
      }
      moveToward(player, gx, ty, PLAYER.outfieldSpeed * attack.dribble[player.team], dt);
      clampToPitch(player);
      return;
    }
    if (teamBall) {
      // Support: run into space ahead of the ball, so the carrier always has
      // a forward pass. Forwards push past the ball toward the goal (a
      // through-ball can find them in the box), midfielders edge ahead of it,
      // defenders stay behind it as cover.
      const dir = player.team === TEAM_HOME ? 1 : -1;
      const push = player.role === 'FW' ? 150 : player.role === 'MF' ? 40 : -120;
      const tx = clamp(ball.x + dir * push, PITCH.x + 40, PITCH.x + PITCH.w - 40);
      const ty = clamp(player.hy + (ball.y - goalCenterY()) * 0.45, PITCH.y + 40, PITCH.y + PITCH.h - 40);
      moveToward(player, tx, ty, PLAYER.outfieldSpeed * 0.7, dt);
      clampToPitch(player);
      return;
    }
    // Opponent has the ball, or it is loose: the two nearest chase, the rest hold shape.
    let closer = 0;
    for (const mate of players) {
      if (mate.team !== player.team || mate === player || mate.role === 'GK') continue;
      if (dist(mate.x, mate.y, ball.x, ball.y) < dist(player.x, player.y, ball.x, ball.y)) closer += 1;
    }
    if (closer < 2) {
      const target = state.owner !== null ? state.owner : ball;
      moveToward(player, target.x, target.y, PLAYER.outfieldSpeed, dt);
    } else {
      const tx = clamp(player.hx + (ball.x - (PITCH.x + PITCH.w / 2)) * 0.35, PITCH.x + 40, PITCH.x + PITCH.w - 40);
      const ty = clamp(player.hy + (ball.y - goalCenterY()) * 0.35, PITCH.y + 40, PITCH.y + PITCH.h - 40);
      moveToward(player, tx, ty, PLAYER.outfieldSpeed * 0.62, dt);
    }
    clampToPitch(player);
  }

  function stealCheck(dt) {
    if (state.owner === null) return;
    // A keeper holding the ball cannot be tackled, and a player who just
    // received the ball gets a first-touch window before anyone can take it.
    if (state.owner.role === 'GK') return;
    if (state.elapsed - state.ownerSince < 0.6) return;
    const owner = state.owner;
    for (const player of players) {
      if (player.team === owner.team || player.tackleTimer > 0) continue;
      if (dist(player.x, player.y, ball.x, ball.y) < PLAYER.tackleRadius) {
        // Tackle: the ball comes loose toward the tackler's team, briefly free.
        state.owner = null;
        state.noTouch = owner;
        state.noTouchTimer = 0.25;
        ball.vx = (player.x - owner.x) * 4 + (random() - 0.5) * 120;
        ball.vy = (player.y - owner.y) * 4 + (random() - 0.5) * 120;
        player.tackleTimer = PLAYER.tackleCooldown;
        owner.tackleTimer = PLAYER.tackleCooldown * 0.5;
        break;
      }
    }
    if (state.owner !== null) {
      for (const player of players) player.tackleTimer = Math.max(0, player.tackleTimer - dt);
    }
  }

  function pickupCheck() {
    if (state.owner !== null) return;
    const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    if (speed > 320) return; // too hot to control
    // Keepers get first shout on a loose ball near their goal, with longer arms.
    for (const player of players) {
      if (player.role !== 'GK' || player === state.noTouch) continue;
      if (dist(player.x, player.y, ball.x, ball.y) < PLAYER.pickupRadius + 18) {
        state.owner = player;
        state.ownerSince = state.elapsed;
        ball.vx = 0;
        ball.vy = 0;
        return;
      }
    }
    let best = null;
    let bestDist = Infinity;
    for (const player of players) {
      if (player === state.noTouch) continue;
      const d = dist(player.x, player.y, ball.x, ball.y);
      if (d < bestDist) { bestDist = d; best = player; }
    }
    if (best !== null && bestDist < PLAYER.pickupRadius) {
      state.owner = best;
      state.ownerSince = state.elapsed;
      ball.vx = 0;
      ball.vy = 0;
    }
  }

  function blockCheck() {
    if (state.owner !== null || state.graceTimer > 0) return;
    const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    if (speed < 100) return;
    for (const player of players) {
      if (player.blockTimer > 0 || player === state.noTouch) continue;
      // A fast ball is its kicker's shot or pass: teammates let it through,
      // only opponents can block it. Slow loose balls anyone can challenge.
      if (speed > 250 && player.team === state.lastKickTeam) continue;
      const d = dist(player.x, player.y, ball.x, ball.y);
      // Keepers reach further than outfield players.
      const reach = PLAYER_RADIUS + BALL.radius + (player.role === 'GK' ? 12 : 8);
      if (d < reach) {
        if (player.role === 'GK') {
          // The keeper catches the ball instead of parrying it back to the
          // attackers: no rebound, and the keeper clears it upfield.
          state.owner = player;
          state.ownerSince = state.elapsed;
          ball.vx = 0;
          ball.vy = 0;
          player.holdTimer = 0;
          player.blockTimer = PLAYER.blockCooldown;
          break;
        }
        // Deflect the shot away from the player's body.
        const nx = (ball.x - player.x) / (d || 1);
        const ny = (ball.y - player.y) / (d || 1);
        const dot = ball.vx * nx + ball.vy * ny;
        ball.vx = (ball.vx - 2 * dot * nx) * 0.45;
        ball.vy = (ball.vy - 2 * dot * ny) * 0.45;
        player.blockTimer = PLAYER.blockCooldown;
        break;
      }
    }
  }

  function moveBall(dt) {
    if (state.owner !== null) {
      const owner = state.owner;
      ball.x = owner.x + owner.faceX * (PLAYER_RADIUS + BALL.radius + 2);
      ball.y = owner.y + owner.faceY * (PLAYER_RADIUS + BALL.radius + 2);
      ball.vx = 0;
      ball.vy = 0;
      return;
    }
    ball.vx *= Math.max(0, 1 - BALL.friction * dt);
    ball.vy *= Math.max(0, 1 - BALL.friction * dt);
    if (Math.abs(ball.vx) < 4) ball.vx = 0;
    if (Math.abs(ball.vy) < 4) ball.vy = 0;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    // Top and bottom boards always bounce.
    if (ball.y - BALL.radius < PITCH.y) { ball.y = PITCH.y + BALL.radius; ball.vy = Math.abs(ball.vy) * 0.6; }
    if (ball.y + BALL.radius > PITCH.y + PITCH.h) { ball.y = PITCH.y + PITCH.h - BALL.radius; ball.vy = -Math.abs(ball.vy) * 0.6; }
    // Goal mouths: let the ball in; the walls beside them bounce.
    const inMouth = ball.y > goalMouthTop() && ball.y < goalMouthBottom();
    if (!inMouth) {
      if (ball.x - BALL.radius < PITCH.x) { ball.x = PITCH.x + BALL.radius; ball.vx = Math.abs(ball.vx) * 0.6; }
      if (ball.x + BALL.radius > PITCH.x + PITCH.w) { ball.x = PITCH.x + PITCH.w - BALL.radius; ball.vx = -Math.abs(ball.vx) * 0.6; }
    } else {
      // Inside the goal box the net stops the ball.
      if (ball.x < PITCH.x - GOAL.depth) { ball.x = PITCH.x - GOAL.depth; ball.vx = 0; }
      if (ball.x > PITCH.x + PITCH.w + GOAL.depth) { ball.x = PITCH.x + PITCH.w + GOAL.depth; ball.vx = 0; }
    }
  }

  function checkGoal() {
    if (state.owner !== null) return -1;
    const inMouth = ball.y > goalMouthTop() && ball.y < goalMouthBottom();
    if (!inMouth) return -1;
    if (ball.x - BALL.radius <= PITCH.x - 2) return TEAM_AWAY; // into the home goal
    if (ball.x + BALL.radius >= PITCH.x + PITCH.w + 2) return TEAM_HOME; // into the away goal
    return -1;
  }

  /**
   * One fixed step. `input` is {x, y} (-1..1) for the controlled player; `actions` is a bit
   * mask: ACTION_SHOOT / ACTION_PASS from input.js. Returns EVENT_GOAL | EVENT_OVER flags.
   */
  function step(dt, input, actions) {
    let events = 0;
    state.elapsed += dt;
    if (state.noTouchTimer > 0) state.noTouchTimer -= dt;
    if (state.graceTimer > 0) state.graceTimer -= dt;
    for (const player of players) {
      if (player.blockTimer > 0) player.blockTimer -= dt;
    }

    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      if (state.goalTimer <= 0) {
        state.kickoffTeam = state.goalTeam === TEAM_HOME ? TEAM_AWAY : TEAM_HOME;
        resetPositions(state.kickoffTeam);
        state.phase = 'play';
      }
      return events;
    }
    if (state.phase === 'over') return events;

    // The clock runs only while the ball is live.
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.phase = 'over';
      state.owner = null;
      return EVENT_OVER;
    }

    // Control follows the home player nearest the ball (keeps the human in the action).
    if (state.owner === null || state.owner.team === TEAM_HOME) {
      state.controlled = nearestHomeToBall();
    }

    for (let index = 0; index < players.length; index += 1) {
      const player = players[index];
      if (index === state.controlled) {
        // Human player. Carrying the ball slows the player down, like the AI dribble.
        const speed = state.owner === player
          ? PLAYER.controlledSpeed * PLAYER.dribbleFactor
          : PLAYER.controlledSpeed;
        const mx = input.x || 0;
        const my = input.y || 0;
        const len = Math.sqrt(mx * mx + my * my);
        if (len > 0.01) {
          player.vx = (mx / Math.max(1, len)) * speed;
          player.vy = (my / Math.max(1, len)) * speed;
          player.faceX = mx / Math.max(1, len);
          player.faceY = my / Math.max(1, len);
          player.x += player.vx * dt;
          player.y += player.vy * dt;
        } else {
          player.vx = 0;
          player.vy = 0;
        }
        clampToPitch(player);
        if (state.owner === player) {
          if (actions & 1) shoot(player);
          else if (actions & 2) pass(player);
        }
      } else {
        aiMove(player, dt);
      }
    }

    stealCheck(dt);
    // Keep players from standing on top of each other (two chasers on a loose
    // ball would otherwise render as one blob). Runs after the tackle check
    // so it can never push a tackler out of range.
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        const a = players[i];
        const b = players[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        const min = PLAYER_RADIUS * 2;
        if (d < min) {
          const nx = d > 0.01 ? dx / d : 1;
          const ny = d > 0.01 ? dy / d : 0;
          const push = (min - d) / 2;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          clampToPitch(a);
          clampToPitch(b);
        }
      }
    }
    moveBall(dt);
    blockCheck();
    pickupCheck();

    const scorer = checkGoal();
    if (scorer >= 0) {
      if (scorer === TEAM_HOME) state.scoreHome += 1;
      else state.scoreAway += 1;
      state.goalTeam = scorer;
      state.phase = 'goal';
      state.goalTimer = GOAL_BANNER_SECONDS;
      state.owner = null;
      events |= EVENT_GOAL;
    }
    return events;
  }

  reset();
  return { state, reset, step };
}
