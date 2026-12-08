// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. Bright stadium: vivid striped pitch, white lines, crowd dots in the stands,
// coloured kits, a big ball with a shadow, and a clear scoreboard HUD.
import { FIELD, FONT, GOAL, PALETTE, PITCH, PLAYER_RADIUS, TEAM_NAMES, TEAM_SHORT } from './config.js';
import { goalCenterY, goalMouthBottom, goalMouthTop } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_CELEBRATE = 'celebrate';

const TAU = Math.PI * 2;
const PANEL = { width: 640, top: 150, line: 32, bottom: 76 };

/** Deterministic crowd dots, so every render of the same build looks the same. */
function mulberry32(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CROWD_COLORS = ['#ff5d5d', '#ffd94d', '#ffffff', '#7ec8ff', '#ff9ecf', '#9dff8a', '#ffb347', '#c9a7ff'];

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  // Crowd: dots packed into the stands around the pitch (top, bottom, left, right margins).
  const crowd = [];
  const rnd = mulberry32(20261208);
  function crowdIn(x0, y0, x1, y1, step) {
    for (let y = y0 + 6; y < y1 - 4; y += step) {
      for (let x = x0 + 6; x < x1 - 4; x += step) {
        crowd.push({
          x: x + (rnd() - 0.5) * 6,
          y: y + (rnd() - 0.5) * 5,
          r: 2.2 + rnd() * 2.2,
          color: CROWD_COLORS[Math.floor(rnd() * CROWD_COLORS.length)],
        });
      }
    }
  }
  crowdIn(0, 0, FIELD.width, PITCH.y - 6, 11);
  crowdIn(0, PITCH.y + PITCH.h + 6, FIELD.width, FIELD.height, 11);
  crowdIn(0, PITCH.y, PITCH.x - 6, PITCH.y + PITCH.h, 11);
  crowdIn(PITCH.x + PITCH.w + 6, PITCH.y, FIELD.width, PITCH.y + PITCH.h, 11);

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, bold) {
    const key = size + (bold ? 'b' : '');
    if (!fonts.has(key)) fonts.set(key, `${bold ? '700 ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawStands() {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Floodlight glow in the corners.
    for (const [gx, gy] of [[40, 40], [1240, 40], [40, 680], [1240, 680]]) {
      const glow = context.createRadialGradient(gx, gy, 0, gx, gy, 260);
      glow.addColorStop(0, 'rgba(255, 244, 200, 0.20)');
      glow.addColorStop(1, 'rgba(255, 244, 200, 0)');
      context.fillStyle = glow;
      context.fillRect(gx - 260, gy - 260, 520, 520);
    }
    for (const dot of crowd) {
      context.fillStyle = dot.color;
      context.beginPath();
      context.arc(dot.x, dot.y, dot.r, 0, TAU);
      context.fill();
    }
  }

  function drawPitch() {
    // Mowing stripes.
    const stripes = 12;
    const sw = PITCH.w / stripes;
    for (let index = 0; index < stripes; index += 1) {
      context.fillStyle = index % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
      context.fillRect(PITCH.x + index * sw, PITCH.y, sw + 1, PITCH.h);
    }
    // Lines.
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 4;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
    const cx = PITCH.x + PITCH.w / 2;
    const cy = goalCenterY();
    context.beginPath();
    context.moveTo(cx, PITCH.y);
    context.lineTo(cx, PITCH.y + PITCH.h);
    context.stroke();
    context.beginPath();
    context.arc(cx, cy, 82, 0, TAU);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(cx, cy, 6, 0, TAU);
    context.fill();
    // Penalty boxes and goal areas, both ends.
    for (const side of [0, 1]) {
      const boxW = 150;
      const boxH = 300;
      const areaW = 68;
      const areaH = 190;
      const bx = side === 0 ? PITCH.x : PITCH.x + PITCH.w - boxW;
      const ax = side === 0 ? PITCH.x : PITCH.x + PITCH.w - areaW;
      context.strokeRect(bx, cy - boxH / 2, boxW, boxH);
      context.strokeRect(ax, cy - areaH / 2, areaW, areaH);
      const spotX = side === 0 ? PITCH.x + 105 : PITCH.x + PITCH.w - 105;
      context.beginPath();
      context.arc(spotX, cy, 5, 0, TAU);
      context.fill();
    }
    // Corner arcs.
    for (const [ax, ay, a0, a1] of [
      [PITCH.x, PITCH.y, 0, Math.PI / 2],
      [PITCH.x + PITCH.w, PITCH.y, Math.PI / 2, Math.PI],
      [PITCH.x + PITCH.w, PITCH.y + PITCH.h, Math.PI, Math.PI * 1.5],
      [PITCH.x, PITCH.y + PITCH.h, Math.PI * 1.5, TAU],
    ]) {
      context.beginPath();
      context.arc(ax, ay, 18, a0, a1);
      context.stroke();
    }
  }

  function drawGoals() {
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.x - GOAL.depth : PITCH.x + PITCH.w;
      const top = goalMouthTop();
      const bottom = goalMouthBottom();
      // Net: light fill with a mesh.
      context.fillStyle = 'rgba(255,255,255,0.20)';
      context.fillRect(gx, top, GOAL.depth, bottom - top);
      context.strokeStyle = 'rgba(255,255,255,0.55)';
      context.lineWidth = 1;
      for (let y = top + 10; y < bottom; y += 12) {
        context.beginPath();
        context.moveTo(gx, y);
        context.lineTo(gx + GOAL.depth, y);
        context.stroke();
      }
      for (let x = gx + 8; x < gx + GOAL.depth; x += 9) {
        context.beginPath();
        context.moveTo(x, top);
        context.lineTo(x, bottom);
        context.stroke();
      }
      // Posts and crossbar.
      context.strokeStyle = PALETTE.goalNet;
      context.lineWidth = 6;
      context.beginPath();
      context.moveTo(gx, top);
      context.lineTo(gx, bottom);
      context.moveTo(gx + GOAL.depth, top);
      context.lineTo(gx + GOAL.depth, bottom);
      context.moveTo(gx, top);
      context.lineTo(gx + GOAL.depth, top);
      context.moveTo(gx, bottom);
      context.lineTo(gx + GOAL.depth, bottom);
      context.stroke();
      context.fillStyle = PALETTE.goalNet;
      context.beginPath();
      context.arc(gx, top, 5, 0, TAU);
      context.arc(gx, bottom, 5, 0, TAU);
      context.fill();
    }
  }

  function drawBall(ball) {
    // Shadow, then the ball with its dark patches.
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(ball.x + 3, ball.y + 9, 12, 5, 0, 0, TAU);
    context.fill();
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, ball.y, 11, 0, TAU);
    context.fill();
    context.fillStyle = PALETTE.ballMark;
    context.beginPath();
    context.arc(ball.x - 3, ball.y - 2, 3.4, 0, TAU);
    context.arc(ball.x + 5, ball.y + 4, 2.4, 0, TAU);
    context.arc(ball.x + 3, ball.y - 6, 2, 0, TAU);
    context.fill();
    context.strokeStyle = 'rgba(0,0,0,0.35)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(ball.x, ball.y, 11, 0, TAU);
    context.stroke();
  }

  function drawPlayer(player, index, controlledIndex) {
    const home = player.team === 0;
    const shirt = home ? PALETTE.home : PALETTE.away;
    const dark = home ? PALETTE.homeDark : PALETTE.awayDark;
    // Shadow.
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(player.x + 2, player.y + PLAYER_RADIUS - 2, PLAYER_RADIUS, 7, 0, 0, TAU);
    context.fill();
    // Controlled player: gold ring and marker.
    if (index === controlledIndex) {
      context.strokeStyle = PALETTE.controlRing;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(player.x, player.y, PLAYER_RADIUS + 6, 0, TAU);
      context.stroke();
      context.fillStyle = PALETTE.controlRing;
      context.beginPath();
      context.moveTo(player.x, player.y - PLAYER_RADIUS - 18);
      context.lineTo(player.x - 8, player.y - PLAYER_RADIUS - 8);
      context.lineTo(player.x + 8, player.y - PLAYER_RADIUS - 8);
      context.closePath();
      context.fill();
    }
    // Body.
    context.fillStyle = shirt;
    context.beginPath();
    context.arc(player.x, player.y, PLAYER_RADIUS, 0, TAU);
    context.fill();
    // Garuda gets a crisp white outline so the red pops off the green;
    // Komodo keeps its dark outline.
    context.strokeStyle = home ? '#ffffff' : dark;
    context.lineWidth = home ? 3.5 : 3;
    context.beginPath();
    context.arc(player.x, player.y, PLAYER_RADIUS, 0, TAU);
    context.stroke();
    // Shirt number and facing tick.
    context.textBaseline = 'middle';
    text(String((index % 4) + 1), player.x, player.y + 1, 17, '#ffffff', 'center', true);
    context.strokeStyle = 'rgba(255,255,255,0.85)';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(player.x + player.faceX * (PLAYER_RADIUS - 2), player.y + player.faceY * (PLAYER_RADIUS - 2));
    context.lineTo(player.x + player.faceX * (PLAYER_RADIUS + 7), player.y + player.faceY * (PLAYER_RADIUS + 7));
    context.stroke();
  }

  function clockText(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    return `${minutes}:${secs < 10 ? '0' : ''}${secs}`;
  }

  function drawHud(state) {
    const x = 400;
    const y = 8;
    const w = 480;
    const h = 78;
    context.fillStyle = PALETTE.hudPanel;
    roundRect(x, y, w, h, 12);
    context.fill();
    context.strokeStyle = PALETTE.panelLine;
    context.lineWidth = 2;
    roundRect(x, y, w, h, 12);
    context.stroke();
    context.textBaseline = 'middle';
    // Home chip + name.
    context.fillStyle = PALETTE.home;
    roundRect(x + 16, y + 14, 26, 26, 6);
    context.fill();
    text(TEAM_SHORT[0], x + 52, y + 28, 22, PALETTE.hudText, 'left', true);
    // Away chip + name.
    context.fillStyle = PALETTE.away;
    roundRect(x + w - 42, y + 14, 26, 26, 6);
    context.fill();
    text(TEAM_SHORT[1], x + w - 52, y + 28, 22, PALETTE.hudText, 'right', true);
    // Score.
    text(`${state.scoreHome}  -  ${state.scoreAway}`, x + w / 2, y + 28, 30, PALETTE.hudText, 'center', true);
    // Clock.
    text(`⏱ ${clockText(state.timeLeft)}`, x + w / 2, y + 62, 20, PALETTE.hudClock, 'center', true);
  }

  function drawGoalBanner(state) {
    context.fillStyle = 'rgba(6, 26, 15, 0.45)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.textBaseline = 'middle';
    text('GOOOL!', FIELD.width / 2, FIELD.height / 2 - 30, 96, PALETTE.banner, 'center', true);
    text(`${TEAM_NAMES[state.goalTeam]} mencetak gol!`, FIELD.width / 2, FIELD.height / 2 + 46, 30, PALETTE.text, 'center', true);
    text(`${state.scoreHome} - ${state.scoreAway}`, FIELD.width / 2, FIELD.height / 2 + 92, 40, PALETTE.hudText, 'center', true);
  }

  function drawButton(x, y, w, h, label) {
    // Red-tinted drop shadow, bright gold face, dark outline, dark bold text.
    context.fillStyle = 'rgba(200, 16, 8, 0.55)';
    roundRect(x + 3, y + 5, w, h, 14);
    context.fill();
    context.fillStyle = PALETTE.accent;
    roundRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = '#a8841a';
    context.lineWidth = 3;
    roundRect(x, y, w, h, 14);
    context.stroke();
    context.textBaseline = 'middle';
    text(label, x + w / 2, y + h / 2 + 1, 26, '#0a2e1a', 'center', true);
  }

  function drawMiniMap(state) {
    // Live map of the pitch in the bottom-right corner: red Garuda dots,
    // blue Komodo dots, a bigger gold dot for the ball.
    const mx = FIELD.width - 216;
    const my = FIELD.height - 136;
    const mw = 200;
    const mh = 120;
    context.fillStyle = 'rgba(6, 24, 14, 0.88)';
    roundRect(mx, my, mw, mh, 10);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.35)';
    context.lineWidth = 2;
    roundRect(mx, my, mw, mh, 10);
    context.stroke();
    const px = mx + 8;
    const py = my + 8;
    const pw = mw - 16;
    const ph = mh - 16;
    context.strokeStyle = 'rgba(255,255,255,0.75)';
    context.lineWidth = 1.5;
    context.strokeRect(px, py, pw, ph);
    context.beginPath();
    context.moveTo(px + pw / 2, py);
    context.lineTo(px + pw / 2, py + ph);
    context.stroke();
    context.beginPath();
    context.arc(px + pw / 2, py + ph / 2, 10, 0, TAU);
    context.stroke();
    context.strokeRect(px, py + ph / 2 - 18, 16, 36);
    context.strokeRect(px + pw - 16, py + ph / 2 - 18, 16, 36);
    const dot = (x, y, r, color) => {
      const sx = px + ((x - PITCH.x) / PITCH.w) * pw;
      const sy = py + ((y - PITCH.y) / PITCH.h) * ph;
      context.fillStyle = color;
      context.beginPath();
      context.arc(sx, sy, r, 0, TAU);
      context.fill();
    };
    for (const player of state.players) {
      dot(player.x, player.y, 4, player.team === 0 ? PALETTE.home : PALETTE.away);
    }
    const bx = px + ((state.ball.x - PITCH.x) / PITCH.w) * pw;
    const by = py + ((state.ball.y - PITCH.y) / PITCH.h) * ph;
    context.fillStyle = PALETTE.accent;
    context.beginPath();
    context.arc(bx, by, 5.5, 0, TAU);
    context.fill();
    context.strokeStyle = 'rgba(0,0,0,0.6)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(bx, by, 5.5, 0, TAU);
    context.stroke();
  }

  // Deterministic confetti for the celebration, so every render looks the same.
  const confetti = [];
  {
    const rnd = mulberry32(777);
    for (let index = 0; index < 90; index += 1) {
      confetti.push({
        x: rnd() * FIELD.width,
        y: rnd() * FIELD.height,
        w: 7 + rnd() * 7,
        h: 5 + rnd() * 6,
        rot: rnd() * TAU,
        color: CROWD_COLORS[Math.floor(rnd() * CROWD_COLORS.length)],
      });
    }
  }

  /** One blocky celebration hero, drawn from rectangles only: helmet with a
   *  red plume, cape, red kit with a number, raised arms, jumping. (cx, baseY)
   *  is the ground under its feet; jump lifts it off the ground. */
  function drawBlockyHero(cx, baseY, number, jump) {
    const gy = baseY - jump;
    // Gold glow behind the hero.
    const glow = context.createRadialGradient(cx, gy - 90, 10, cx, gy - 90, 130);
    glow.addColorStop(0, 'rgba(255, 217, 77, 0.38)');
    glow.addColorStop(1, 'rgba(255, 217, 77, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(cx, gy - 90, 130, 0, TAU);
    context.fill();
    // Shadow on the ground (smaller while jumping).
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(cx, baseY + 6, 34 - jump * 0.5, 7, 0, 0, TAU);
    context.fill();
    // Cape, flowing behind the body.
    context.fillStyle = PALETTE.homeCape;
    context.beginPath();
    context.moveTo(cx - 30, gy - 102);
    context.lineTo(cx + 30, gy - 102);
    context.lineTo(cx + 46, gy - 8);
    context.lineTo(cx - 46, gy - 8);
    context.closePath();
    context.fill();
    // Legs and boots.
    context.fillStyle = '#1c2a4a';
    context.fillRect(cx - 20, gy - 36, 17, 36);
    context.fillRect(cx + 3, gy - 36, 17, 36);
    context.fillStyle = '#111111';
    context.fillRect(cx - 22, gy - 9, 21, 9);
    context.fillRect(cx + 1, gy - 9, 21, 9);
    // Body: red kit with a gold belt and a white number.
    context.fillStyle = PALETTE.home;
    context.fillRect(cx - 32, gy - 106, 64, 70);
    context.strokeStyle = PALETTE.homeDark;
    context.lineWidth = 3;
    context.strokeRect(cx - 32, gy - 106, 64, 70);
    context.fillStyle = PALETTE.accent;
    context.fillRect(cx - 32, gy - 44, 64, 8);
    context.textBaseline = 'middle';
    text(String(number), cx, gy - 72, 26, '#ffffff', 'center', true);
    // Raised arms, angled up and out, with square hands.
    for (const side of [-1, 1]) {
      context.save();
      context.translate(cx + side * 32, gy - 96);
      context.rotate(side * 0.9);
      context.fillStyle = PALETTE.home;
      context.fillRect(-8, -52, 16, 52);
      context.fillStyle = '#f2c184';
      context.fillRect(-9, -66, 18, 16);
      context.restore();
    }
    // Head: skin square with eyes and a smile.
    context.fillStyle = '#f2c184';
    context.fillRect(cx - 22, gy - 150, 44, 44);
    context.fillStyle = '#1c1c1c';
    context.fillRect(cx - 13, gy - 134, 6, 9);
    context.fillRect(cx + 7, gy - 134, 6, 9);
    context.strokeStyle = '#1c1c1c';
    context.lineWidth = 3;
    context.beginPath();
    context.arc(cx, gy - 124, 8, Math.PI * 0.15, Math.PI * 0.85);
    context.stroke();
    // Helmet: silver cap over the top of the head, red plume on top.
    context.fillStyle = '#c7ccd4';
    roundRect(cx - 24, gy - 158, 48, 34, 8);
    context.fill();
    context.strokeStyle = '#8a939e';
    context.lineWidth = 2;
    roundRect(cx - 24, gy - 158, 48, 34, 8);
    context.stroke();
    context.fillStyle = PALETTE.home;
    context.beginPath();
    context.moveTo(cx - 12, gy - 156);
    context.lineTo(cx + 12, gy - 156);
    context.lineTo(cx, gy - 182);
    context.closePath();
    context.fill();
  }

  function drawTrophy(cx, topY) {
    const glow = context.createRadialGradient(cx, topY + 50, 10, cx, topY + 50, 120);
    glow.addColorStop(0, 'rgba(255, 217, 77, 0.45)');
    glow.addColorStop(1, 'rgba(255, 217, 77, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(cx, topY + 50, 120, 0, TAU);
    context.fill();
    // Cup.
    context.fillStyle = PALETTE.accent;
    context.beginPath();
    context.moveTo(cx - 34, topY);
    context.lineTo(cx + 34, topY);
    context.lineTo(cx + 22, topY + 52);
    context.lineTo(cx - 22, topY + 52);
    context.closePath();
    context.fill();
    context.strokeStyle = '#a8841a';
    context.lineWidth = 3;
    context.beginPath();
    context.arc(cx - 34, topY + 22, 13, Math.PI * 0.5, Math.PI * 1.5);
    context.stroke();
    context.beginPath();
    context.arc(cx + 34, topY + 22, 13, Math.PI * 1.5, Math.PI * 0.5);
    context.stroke();
    context.fillStyle = '#ffffff';
    context.fillRect(cx - 24, topY + 8, 8, 26);
    // Stem and base.
    context.fillStyle = PALETTE.accent;
    context.fillRect(cx - 8, topY + 52, 16, 22);
    context.fillStyle = '#a8841a';
    context.fillRect(cx - 26, topY + 74, 52, 12);
    context.fillRect(cx - 34, topY + 86, 68, 10);
  }

  function drawLightning(points) {
    context.strokeStyle = 'rgba(255, 243, 176, 0.4)';
    context.lineWidth = 10;
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    for (let index = 1; index < points.length; index += 1) context.lineTo(points[index][0], points[index][1]);
    context.stroke();
    context.strokeStyle = '#fffbe8';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    for (let index = 1; index < points.length; index += 1) context.lineTo(points[index][0], points[index][1]);
    context.stroke();
  }

  function drawFlame(x, baseY, h) {
    // Layered flame tongues: orange outside, yellow inside, pale core.
    const layers = [
      ['#ff7a1a', 1.0],
      ['#ffb347', 0.68],
      ['#fff3c4', 0.38],
    ];
    for (const [color, scale] of layers) {
      const w = 34 * scale;
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(x - w, baseY);
      context.quadraticCurveTo(x - w * 0.7, baseY - h * scale * 0.55, x, baseY - h * scale);
      context.quadraticCurveTo(x + w * 0.7, baseY - h * scale * 0.55, x + w, baseY);
      context.closePath();
      context.fill();
    }
  }

  /** Victory party: blocky Garuda heroes, a trophy, lightning, flames and
   *  confetti over the stadium, with the final score. Bright by design. */
  function drawCelebration(state) {
    context.fillStyle = 'rgba(4, 18, 10, 0.35)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    drawLightning([[170, 40], [205, 105], [180, 130], [225, 200]]);
    drawLightning([[1110, 30], [1075, 100], [1105, 125], [1065, 195]]);
    for (const piece of confetti) {
      context.save();
      context.translate(piece.x, piece.y);
      context.rotate(piece.rot);
      context.fillStyle = piece.color;
      context.fillRect(-piece.w / 2, -piece.h / 2, piece.w, piece.h);
      context.restore();
    }
    drawFlame(90, FIELD.height, 110);
    drawFlame(160, FIELD.height, 80);
    drawFlame(1190, FIELD.height, 110);
    drawFlame(1120, FIELD.height, 80);
    drawTrophy(FIELD.width / 2, 218);
    // Soft red wash behind the hero row so the Garuda red dominates.
    const redWash = context.createRadialGradient(FIELD.width / 2, 520, 40, FIELD.width / 2, 520, 560);
    redWash.addColorStop(0, 'rgba(255, 46, 38, 0.20)');
    redWash.addColorStop(1, 'rgba(255, 46, 38, 0)');
    context.fillStyle = redWash;
    context.fillRect(0, 200, FIELD.width, FIELD.height - 200);
    context.textBaseline = 'middle';
    context.fillStyle = '#0a2e1a';
    text('GARUDA JUARA!', FIELD.width / 2 + 4, 134, 76, '#0a2e1a', 'center', true);
    text('GARUDA JUARA!', FIELD.width / 2, 130, 76, PALETTE.banner, 'center', true);
    text(`Skor akhir: ${state.scoreHome} - ${state.scoreAway}`, FIELD.width / 2, 182, 30, PALETTE.text, 'center', true);
    const heroes = [
      { x: 330, number: 2, jump: 0 },
      { x: 530, number: 3, jump: 18 },
      { x: 750, number: 4, jump: 8 },
      { x: 950, number: 1, jump: 14 },
    ];
    for (const hero of heroes) {
      drawBlockyHero(hero.x, 640, hero.number, hero.jump);
    }
  }

  function drawPanel(title, lines, prompt, buttonLabel) {
    const buttonH = buttonLabel ? 76 : 0;
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom + buttonH;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(4, 18, 10, 0.55)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, PANEL.width, height, 16);
    context.fill();
    context.strokeStyle = PALETTE.panelLine;
    context.lineWidth = 2;
    roundRect(x, y, PANEL.width, height, 16);
    context.stroke();
    // Garuda red accent stripe across the top of the panel.
    context.fillStyle = PALETTE.home;
    roundRect(x + 18, y + 12, PANEL.width - 36, 6, 3);
    context.fill();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 76, 46, PALETTE.text, 'center', true);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    if (buttonLabel) {
      const bw = 300;
      const bh = 56;
      const bx = (FIELD.width - bw) / 2;
      const by = y + PANEL.top + lines.length * PANEL.line + 8;
      drawButton(bx, by, bw, bh, buttonLabel);
      currentButton = { x: bx, y: by, w: bw, h: bh, label: buttonLabel };
    }
    text(prompt, FIELD.width / 2, y + height - 30, 23, PALETTE.accent, 'center', true);
  }

  const TITLE_LINES = [
    'Nusantara Cup  •  4 lawan 4  •  2 menit',
    'Garuda Merah vs Komodo Biru',
    'Gerak: WASD / panah  •  Spasi: tendang  •  X: oper',
    'P: jeda  •  R: main lagi',
    '',
  ];
  const PAUSED_LINES = ['Istirahat sebentar. Bolanya menunggu.'];

  /** Paint one frame: the stadium, then the HUD or a panel for the screen the game is on. */
  let currentButton = null;

  function draw(state, screen, best) {
    currentButton = null;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands();
    drawPitch();
    drawGoals();
    // The celebration screen has its own blocky heroes: the regular round
    // players stay off it so the two casts never overlap.
    if (screen !== SCREEN_CELEBRATE) {
      for (let index = 0; index < state.players.length; index += 1) {
        drawPlayer(state.players[index], index, screen === SCREEN_PLAY ? state.controlled : -1);
      }
      drawBall(state.ball);
    }
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[4] = best > 0 ? `Gol terbanyak Garuda: ${best}` : 'Cetak gol sebanyak-banyaknya!';
      drawPanel('GARUDA STRIKERS', TITLE_LINES, 'Tekan Enter untuk mulai', '▶ MULAI');
      return;
    }
    drawHud(state);
    if (state.phase === 'goal') drawGoalBanner(state);
    if (screen === SCREEN_PLAY) {
      drawMiniMap(state);
    } else if (screen === SCREEN_CELEBRATE) {
      drawCelebration(state);
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Jeda', PAUSED_LINES, 'Tekan P untuk lanjut', 'LANJUT');
    } else if (screen === SCREEN_OVER) {
      const result = state.scoreHome > state.scoreAway
        ? 'GARUDA MENANG!'
        : state.scoreHome < state.scoreAway ? 'KOMODO MENANG!' : 'SERI!';
      const lines = [
        result,
        `Skor akhir: ${state.scoreHome} - ${state.scoreAway}`,
        best > 0 ? `Gol terbanyak Garuda: ${best}` : '',
      ];
      drawPanel('Full Time', lines, 'Tekan R untuk main lagi', 'MAIN LAGI');
    }
  }

  /** The button drawn on the current screen, in logical 1280x720 coords, or null. */
  function buttonRect() {
    return currentButton;
  }

  /** Convert a pointer event's client coords to logical playfield coords. */
  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const px = (clientX - rect.left) * ratio;
    const py = (clientY - rect.top) * ratio;
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, buttonRect, toLogical };
}
