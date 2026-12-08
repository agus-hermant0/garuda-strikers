// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Match length in seconds: a short 2-minute cup game. */
export const MATCH_SECONDS = 120;

/** The pitch rectangle, inside the stands. */
export const PITCH = { x: 70, y: 96, w: 1140, h: 540 };
export const GOAL = { mouth: 150, depth: 26 };

export const TEAM_HOME = 0;
export const TEAM_AWAY = 1;

export const TEAM_NAMES = ['GARUDA MERAH', 'KOMODO BIRU'];
export const TEAM_SHORT = ['GARUDA', 'KOMODO'];

export const BALL = { radius: 11, friction: 1.15, maxSpeed: 900 };
export const PLAYER_RADIUS = 17;
export const PLAYER = {
  outfieldSpeed: 258,
  gkSpeed: 250,
  controlledSpeed: 262,
  dribbleFactor: 0.78, // carrying the ball slows a player down, so defenders can catch up
  shootPower: 600,
  passPower: 430,
  pickupRadius: 27,
  tackleRadius: 38,
  tackleCooldown: 0.9,
  blockCooldown: 0.5,
};

/** Attacking brain, per team [home, away]: the away side shoots earlier and
 *  holds the ball a little longer under pressure, so it actually gets shots
 *  away against the fast home controlled player instead of being tackled in
 *  midfield every attack. */
export const AI_ATTACK = {
  shootRange: [270, 300],
  passPressure: [60, 60],
  wingCut: [110, 0],
  // Carrying the ball: the away side dribbles faster so its carriers can
  // outrun the press and reach shooting range instead of being tackled
  // in midfield on every attack.
  dribble: [0.78, 1.0],
};

/** Pass targeting: how much a pass values a mate ahead of the ball. Kept the
 *  same for both teams: a pressured carrier must recycle to the most open
 *  mate — even backwards — instead of forcing it forward into the press,
 *  where the pass just ping-pongs between marked players and feeds counters. */
export const PASS_AHEAD = [0.8, 0.8];

/** Keeper speed factor per team [home, away]: the home keeper is a touch
 *  slower and the away keeper a touch quicker, so both ends concede a fair
 *  share of the shots they face. */
export const GK_FACTOR = [0.85, 1.25];

/** 4v4 formations: GK, DF, MF, FW. Home attacks right, away attacks left. */
export const FORMATION_HOME = [
  { role: 'GK', x: 150, y: 366 },
  { role: 'DF', x: 330, y: 250 },
  { role: 'MF', x: 430, y: 482 },
  { role: 'FW', x: 545, y: 366 },
];
export const FORMATION_AWAY = [
  { role: 'GK', x: 1130, y: 366 },
  { role: 'DF', x: 950, y: 482 },
  { role: 'MF', x: 850, y: 250 },
  { role: 'FW', x: 735, y: 366 },
];

export const GOAL_BANNER_SECONDS = 2.2;

export const PALETTE = {
  backdrop: '#0a2e1a', // stands base
  standDark: '#0c3520',
  standLight: '#0e3d24',
  pitchA: '#3fae3f', // vivid mowing stripes
  pitchB: '#37a137',
  line: '#f4fff4',
  goalNet: 'rgba(255,255,255,0.85)',
  home: '#ff2e26', // Garuda red — vivid, pops off the green pitch
  homeDark: '#a80f08', // deep red outline for the heroes' kit
  homeCape: '#e01408', // bright red cape on the celebration heroes
  homeTrim: '#ffffff',
  away: '#2563eb', // Komodo blue
  awayDark: '#173f9e',
  awayTrim: '#ffffff',
  ball: '#ffffff',
  ballMark: '#1c1c1c',
  shadow: 'rgba(0,0,0,0.30)',
  hudPanel: 'rgba(6, 24, 14, 0.88)',
  hudText: '#ffffff',
  hudClock: '#ffd94d',
  panel: 'rgba(6, 26, 15, 0.92)',
  panelLine: 'rgba(255, 255, 255, 0.25)',
  text: '#f2fff2',
  muted: '#c4e6c4',
  accent: '#ffd94d',
  banner: '#ffd94d',
  controlRing: '#ffd94d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'garuda-strikers.best';
