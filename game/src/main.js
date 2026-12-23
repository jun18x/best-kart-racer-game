// TURBO TIDE GP — a seaside kart grand prix.
// Pseudo-3D segment road, 8-kart grid, item boxes, drift boost, 3 laps.
// Vanilla canvas, fully offline. Original art/names drawn in code.

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 1280, H = 720;

// ---------- helpers ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeIn = (a, b, t) => a + (b - a) * t * t;
const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
const overlap = (x1, w1, x2, w2, pct = 1) => {
  const h1 = w1 * pct / 2, h2 = w2 * pct / 2;
  return !(x1 + h1 < x2 - h2 || x1 - h1 > x2 + h2);
};
let seed = 1234567;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

// ---------- track ----------
const SEG = 200, RUMBLE = 3, ROAD_W = 2100, LANES = 3;
const CAM_H = 1150, CAM_D = 0.84, PLAYER_Z = CAM_H * CAM_D;
const DRAW = 150, FOG = 4.6;
const MAX_SPEED = 12500, ACCEL = MAX_SPEED / 4.2, BRAKE = -MAX_SPEED / 1.1;
const DECEL = -MAX_SPEED / 6, OFFROAD_DECEL = -MAX_SPEED / 1.4, OFFROAD_LIMIT = MAX_SPEED / 3.4;
const CENTRIFUGAL = 0.31;
const TOTAL_LAPS = 3;

const segments = [];
let trackLength = 0;
function lastY() { return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y; }
function addSegment(curve, y) {
  const n = segments.length;
  segments.push({
    index: n, curve,
    p1: { world: { y: lastY(), z: n * SEG }, camera: {}, screen: {} },
    p2: { world: { y, z: (n + 1) * SEG }, camera: {}, screen: {} },
    sprites: [], boxes: [], slicks: [],
    color: Math.floor(n / RUMBLE) % 2,
  });
}
function addRoad(enter, hold, leave, curve, dy) {
  const startY = lastY(), endY = startY + dy * SEG, total = enter + hold + leave;
  for (let n = 0; n < enter; n++) addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
  for (let n = 0; n < hold; n++) addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
  for (let n = 0; n < leave; n++) addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
}
function addSprite(segIdx, kind, offset, scale = 1) {
  segments[segIdx % segments.length].sprites.push({ kind, offset, scale });
}
function buildTrack() {
  segments.length = 0;
  addRoad(25, 25, 25, 0, 0);          // start straight
  addRoad(30, 30, 30, 2, 6);          // gentle right climb
  addRoad(30, 30, 30, -3, -4);        // left sweeper
  addRoad(20, 20, 20, 0, 10);         // hill crest
  addRoad(35, 35, 35, 4, -8);         // hairpin-ish right
  addRoad(25, 25, 25, -2, 0);
  addRoad(25, 25, 25, 3, 12);         // climb to lighthouse
  addRoad(30, 30, 30, -4, -14);       // downhill left
  addRoad(20, 20, 20, 0, 0);
  addRoad(30, 30, 30, 2, 4);
  addRoad(30, 30, 30, -2, -4);
  addRoad(25, 25, 25, 0, 0);          // home straight
  // close the loop smoothly in height
  const dy = segments[0].p1.world.y - lastY();
  const n = segments.length;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    segments[i].p1.world.y += dy * t;
    segments[i].p2.world.y += dy * ((i + 1) / n);
  }
  trackLength = segments.length * SEG;
  // scenery
  seed = 987654;
  for (let i = 10; i < segments.length; i += 2) {
    if (rnd() < 0.75) addSprite(i, pick(['palm', 'palm', 'pine', 'rock', 'sign']), -(2.2 + rnd() * 2.6), 0.8 + rnd() * 0.7);
    if (rnd() < 0.75) addSprite(i + 1, pick(['palm', 'pine', 'pine', 'rock', 'lamp']), 2.2 + rnd() * 2.6, 0.8 + rnd() * 0.7);
  }
  addSprite(6, 'gantry', 0, 1);
  for (let i = 0; i < segments.length; i += 55) addSprite(i + 20, 'billboard', -3.4, 1);
  // item boxes: rows of three across the road
  for (let i = 40; i < segments.length; i += 46) {
    for (const off of [-0.55, 0, 0.55]) segments[i].boxes.push({ offset: off, taken: 0 });
  }
}
buildTrack();
function findSegment(z) {
  const n = segments.length;
  return segments[((Math.floor(z / SEG) % n) + n) % n];
}
// minimap outline: integrate heading from curve
const mapPts = (() => {
  let x = 0, y = 0, ang = -Math.PI / 2; const pts = [];
  for (const s of segments) {
    ang += s.curve * 0.0105;
    x += Math.cos(ang) * 2.2; y += Math.sin(ang) * 2.2;
    pts.push([x, y]);
  }
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const sc = 150 / Math.max(maxX - minX, maxY - minY);
  return pts.map(p => [(p[0] - minX) * sc, (p[1] - minY) * sc]);
})();

// ---------- racers ----------
const RIVALS = [
  { name: 'MIO', color: '#ff5d8f', helmet: '#ffd166' },
  { name: 'KAI', color: '#2ec4b6', helmet: '#ffffff' },
  { name: 'REX', color: '#4361ee', helmet: '#ff8fa3' },
  { name: 'PIP', color: '#ffb703', helmet: '#3a86ff' },
  { name: 'ZOE', color: '#8338ec', helmet: '#06d6a0' },
  { name: 'GUS', color: '#06d6a0', helmet: '#ef476f' },
  { name: 'IVY', color: '#ef476f', helmet: '#118ab2' },
];
const PLAYER = { name: 'YOU', color: '#ff7b00', helmet: '#ffffff' };
let racers = [];
function resetRace() {
  racers = [];
  // grid: two columns behind the line, player starts 8th
  const grid = [...RIVALS.map(r => ({ ...r, isPlayer: false })), { ...PLAYER, isPlayer: true }];
  grid.forEach((g, i) => {
    const row = Math.floor(i / 2), col = i % 2;
    racers.push({
      ...g,
      dist: -row * SEG * 3.4 - SEG * 2.5,
      offset: col === 0 ? -0.42 : 0.42,
      speed: 0,
      skill: g.isPlayer ? 1 : 0.865 + rnd() * 0.095,
      wander: rnd() * 10, spin: 0, finishTime: null, wobble: rnd() * 6.28,
    });
  });
  for (const s of segments) { s.slicks.length = 0; for (const b of s.boxes) b.taken = 0; }
}
const me = () => racers.find(r => r.isPlayer);

// ---------- state ----------
const S = {
  mode: 'title',           // title | countdown | race | results
  time: 0, raceTime: 0, countdown: 0,
  position: 8, speed: 0, playerX: 0.42,
  item: null, roulette: 0, boost: 0, star: 0, shield: false,
  drift: 0, driftDir: 0, banner: '', bannerT: 0, shake: 0,
  skyOff: 0, hillOff: 0, finished: false, finalPos: 0, shot: null,
};
const keys = {};
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'Enter' || e.code === 'Space') {
    if (S.mode === 'title') startCountdown();
    else if (S.mode === 'results' && !S.shot) { S.mode = 'title'; }
  }
  if ((e.code === 'Space' || e.code === 'KeyE') && S.mode === 'race') useItem();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
cv.addEventListener('pointerdown', () => {
  if (S.mode === 'title') startCountdown();
  else if (S.mode === 'results' && !S.shot) S.mode = 'title';
  else if (S.mode === 'race') useItem();
});
function startCountdown() {
  resetRace();
  S.mode = 'countdown'; S.countdown = 3.6; S.raceTime = 0;
  S.speed = 0; S.playerX = me().offset; S.item = null; S.boost = 0; S.star = 0;
  S.shield = false; S.drift = 0; S.finished = false; S.banner = ''; S.position = 8;
}
const ITEMS = ['TURBO', 'STAR', 'OIL', 'SHIELD'];
function useItem() {
  if (!S.item || S.roulette > 0) return;
  const it = S.item; S.item = null;
  if (it === 'TURBO') { S.boost = Math.max(S.boost, 1.7); sfx('boost'); }
  if (it === 'STAR') { S.star = 3.2; S.boost = Math.max(S.boost, 3.2); sfx('star'); }
  if (it === 'SHIELD') { S.shield = true; sfx('shield'); }
  if (it === 'OIL') {
    const seg = findSegment(me().dist - SEG * 3);
    seg.slicks.push({ offset: S.playerX, dist: me().dist - SEG * 3 });
    sfx('oil');
  }
}

// ---------- audio (tiny synth) ----------
let AC = null;
function sfx(kind) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
    o.connect(g); g.connect(AC.destination);
    const f = { boost: [300, 900], star: [660, 1320], shield: [520, 780], oil: [400, 160],
      pickup: [880, 1320], bump: [140, 70], beep: [440, 440], go: [880, 880], fanfare: [523, 1046] }[kind] || [440, 440];
    o.type = kind === 'bump' ? 'square' : 'triangle';
    o.frequency.setValueAtTime(f[0], t);
    o.frequency.exponentialRampToValueAtTime(Math.max(f[1], 1), t + 0.22);
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.start(t); o.stop(t + 0.3);
  } catch (e) { /* audio optional */ }
}

// ---------- update ----------
function lapOf(r) { return Math.floor(r.dist / trackLength) + 1; }
function update(dt) {
  S.time += dt;
  if (S.bannerT > 0) S.bannerT -= dt;
  if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 3);
  if (S.mode === 'title') { // attract: slow cruise
    S.speed = MAX_SPEED * 0.45;
    const p = me() || (resetRace(), me());
    p.dist += S.speed * dt;
    S.playerX = Math.sin(S.time * 0.4) * 0.3;
    for (const r of racers) if (!r.isPlayer) r.dist = p.dist + Math.sin(S.time + r.wobble) * SEG * 6 + (r.offset) * SEG * 4;
    return;
  }
  if (S.mode === 'countdown') {
    const before = Math.ceil(S.countdown);
    S.countdown -= dt;
    if (Math.ceil(S.countdown) !== before && S.countdown > 0.6) sfx('beep');
    if (S.countdown <= 0.6 && S.mode === 'countdown') { S.mode = 'race'; S.banner = 'GO!'; S.bannerT = 0.9; sfx('go'); }
    return;
  }
  if (S.mode !== 'race') return;
  S.raceTime += dt;
  const p = me();
  const playerSeg = findSegment(p.dist);
  const speedPct = S.speed / MAX_SPEED;
  const dx = dt * 2.1 * speedPct;
  const startX = S.playerX;
  const steerL = keys.ArrowLeft || keys.KeyA, steerR = keys.ArrowRight || keys.KeyD;
  const driftKey = keys.ShiftLeft || keys.ShiftRight || keys.KeyC;
  // drift
  if (driftKey && (steerL || steerR) && speedPct > 0.45 && S.drift === 0) {
    S.drift = 0.0001; S.driftDir = steerL ? -1 : 1;
  }
  if (S.drift > 0) {
    if (!driftKey) {
      if (S.drift > 0.55) { S.boost = Math.max(S.boost, 0.7 + Math.min(S.drift, 1.6) * 0.55); sfx('boost'); }
      S.drift = 0;
    } else {
      S.drift += dt;
      S.playerX += S.driftDir * dx * 1.25;
      if (steerL && S.driftDir > 0) S.playerX -= dx * 0.5;
      if (steerR && S.driftDir < 0) S.playerX += dx * 0.5;
    }
  } else {
    if (steerL) S.playerX -= dx;
    if (steerR) S.playerX += dx;
  }
  S.playerX -= dx * speedPct * playerSeg.curve * CENTRIFUGAL;
  // throttle
  const maxNow = MAX_SPEED * (S.boost > 0 ? 1.32 : 1);
  if (S.boost > 0) S.boost -= dt;
  if (S.star > 0) S.star -= dt;
  if (keys.ArrowUp || keys.KeyW || S.boost > 0) S.speed += ACCEL * (S.boost > 0 ? 1.7 : 1) * dt;
  else if (keys.ArrowDown || keys.KeyS) S.speed += BRAKE * dt;
  else S.speed += DECEL * dt;
  if (Math.abs(S.playerX) > 1 && S.speed > OFFROAD_LIMIT) S.speed += OFFROAD_DECEL * dt;
  S.speed = clamp(S.speed, 0, maxNow);
  S.playerX = clamp(S.playerX, -2.4, 2.4);
  const prevDist = p.dist;
  p.dist += S.speed * dt;
  p.offset = S.playerX;
  // item boxes
  const segNow = findSegment(p.dist);
  for (const b of segNow.boxes) {
    if (b.taken <= 0 && overlap(S.playerX, 0.5, b.offset, 0.42, 1)) {
      b.taken = 6;
      if (!S.item && S.roulette <= 0) { S.roulette = 0.85; sfx('pickup'); }
    }
  }
  for (const s of segments) for (const b of s.boxes) if (b.taken > 0) b.taken -= dt;
  if (S.roulette > 0) {
    S.roulette -= dt;
    if (S.roulette <= 0) S.item = pick(ITEMS);
  }
  // own oil slicks don't hurt; rival slicks none. Check slicks under player from... only player's exist; skip.
  // rivals
  for (const r of racers) {
    if (r.isPlayer) continue;
    if (r.spin > 0) { r.spin -= dt; r.speed = Math.max(0, r.speed - MAX_SPEED * dt); }
    else {
      const gap = p.dist - r.dist;
      const rubber = clamp(gap / (SEG * 90), -0.045, 0.055);
      const target = MAX_SPEED * (r.skill + rubber) * (r.finishTime ? 0.6 : 1);
      r.speed += clamp(target - r.speed, -ACCEL * dt, ACCEL * 0.8 * dt);
      r.wander += dt;
      const seg = findSegment(r.dist);
      const want = clamp(Math.sin(r.wander * 0.55) * 0.62 - seg.curve * 0.09, -0.8, 0.8);
      r.offset += clamp(want - r.offset, -dt * 0.55, dt * 0.55);
    }
    r.dist += r.speed * dt;
    // oil slicks
    const seg = findSegment(r.dist);
    for (const sl of seg.slicks) {
      if (Math.abs(r.dist - sl.dist) < SEG * 0.7 && overlap(r.offset, 0.45, sl.offset, 0.5, 1) && r.spin <= 0) {
        r.spin = 1.6; sl.dist = -1e9;
      }
    }
    if (!r.finishTime && r.dist >= TOTAL_LAPS * trackLength) r.finishTime = S.raceTime;
    // collision with player
    if (Math.abs(r.dist - p.dist) < SEG * 0.85 && overlap(S.playerX, 0.52, r.offset, 0.52, 0.85)) {
      if (S.star > 0) { r.spin = 1.8; }
      else if (S.shield) { S.shield = false; r.spin = 1.2; sfx('bump'); }
      else if (S.speed > r.speed) { S.speed = r.speed * 0.82; S.shake = 0.7; sfx('bump'); S.playerX += (S.playerX < r.offset ? -0.14 : 0.14); }
    }
  }
  // position & laps
  const sorted = [...racers].sort((a, b) => b.dist - a.dist);
  S.position = sorted.indexOf(p) + 1;
  const prevLap = Math.floor(prevDist / trackLength), nowLap = Math.floor(p.dist / trackLength);
  if (nowLap > prevLap && nowLap < TOTAL_LAPS) {
    S.banner = nowLap === TOTAL_LAPS - 1 ? 'FINAL LAP!' : `LAP ${nowLap + 1}`;
    S.bannerT = 1.6; sfx('fanfare');
  }
  if (!S.finished && p.dist >= TOTAL_LAPS * trackLength) {
    S.finished = true; S.finalPos = S.position;
    p.finishTime = S.raceTime;
    S.banner = 'FINISH!'; S.bannerT = 2;
    sfx('fanfare');
    setTimeout(() => { if (S.mode === 'race') S.mode = 'results'; }, 1600);
  }
  S.skyOff += playerSeg.curve * speedPct * dt * 14;
  S.hillOff += playerSeg.curve * speedPct * dt * 30;
}

// ---------- rendering ----------
function project(p, camX, camY, camZ) {
  p.camera.x = (p.world.x || 0) - camX;
  p.camera.y = p.world.y - camY;
  p.camera.z = p.world.z - camZ;
  p.screen.scale = CAM_D / Math.max(p.camera.z, 1);
  p.screen.x = Math.round(W / 2 + p.screen.scale * p.camera.x * W / 2);
  p.screen.y = Math.round(H / 2 - p.screen.scale * p.camera.y * H / 2);
  p.screen.w = Math.round(p.screen.scale * ROAD_W * W / 2);
}
function poly(x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}
function fogRect(y, h, fog) {
  if (fog <= 0.02) return;
  ctx.fillStyle = `rgba(168,216,240,${clamp(fog, 0, 0.92)})`;
  ctx.fillRect(0, y, W, h);
}
function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  g.addColorStop(0, '#2b7cd3'); g.addColorStop(0.55, '#7ec8f2'); g.addColorStop(1, '#cdeffd');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sun
  const sx = W * 0.8 - (S.skyOff % W) * 0.15, sy = 92;
  const sg = ctx.createRadialGradient(sx, sy, 8, sx, sy, 90);
  sg.addColorStop(0, 'rgba(255,244,190,1)'); sg.addColorStop(0.35, 'rgba(255,220,120,.85)');
  sg.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, 90, 0, 7); ctx.fill();
  // clouds
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 331 - S.skyOff * 6) % (W + 320) + W + 320) % (W + 320) - 160;
    const cy = 46 + (i * 53) % 130, s = 0.7 + (i % 3) * 0.35;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 62 * s, 20 * s, 0, 0, 7);
    ctx.ellipse(cx + 38 * s, cy + 6 * s, 44 * s, 16 * s, 0, 0, 7);
    ctx.ellipse(cx - 42 * s, cy + 8 * s, 40 * s, 14 * s, 0, 0, 7);
    ctx.fill();
  }
  // sea band + distant headland
  ctx.fillStyle = '#1d9db8'; ctx.fillRect(0, H * 0.47, W, H * 0.07);
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  for (let i = 0; i < 26; i++) {
    const x = ((i * 173 - S.hillOff * 2) % W + W) % W;
    ctx.fillRect(x, H * 0.485 + (i % 4) * 9, 34, 3);
  }
  ctx.fillStyle = '#3f7d5a';
  ctx.beginPath(); ctx.moveTo(0, H * 0.52);
  for (let x = 0; x <= W; x += 64) {
    const xx = x + ((S.hillOff * 3) % 64);
    ctx.lineTo(xx, H * 0.52 - 26 - 34 * Math.abs(Math.sin((x + S.hillOff * 3) * 0.006)));
  }
  ctx.lineTo(W, H * 0.54); ctx.lineTo(0, H * 0.54); ctx.closePath(); ctx.fill();
}
const COLORS = [
  { road: '#5b5f6b', grass: '#43b06a', rumble: '#e63946', lane: '#f8f9fa' },
  { road: '#545862', grass: '#3ba35f', rumble: '#f8f9fa', lane: null },
];
function renderRoad() {
  const p = me();
  const pos = ((p.dist % trackLength) + trackLength) % trackLength;
  const baseSeg = findSegment(pos);
  const basePct = (pos % SEG) / SEG;
  const playerSeg = findSegment(pos + PLAYER_Z);
  const playerPct = ((pos + PLAYER_Z) % SEG) / SEG;
  const playerY = lerp(playerSeg.p1.world.y, playerSeg.p2.world.y, playerPct);
  let maxY = H, x = 0, dx = -(baseSeg.curve * basePct);
  const shakeY = S.shake > 0 ? (rnd() - 0.5) * 10 * S.shake : 0;
  const drawn = [];
  for (let n = 0; n < DRAW; n++) {
    const seg = segments[(baseSeg.index + n) % segments.length];
    seg.looped = seg.index < baseSeg.index;
    seg.fog = Math.pow(n / DRAW, 2) * (FOG / 5);
    seg.clip = maxY;
    const camZ = pos - (seg.looped ? trackLength : 0);
    project(seg.p1, S.playerX * ROAD_W - x, playerY + CAM_H, camZ);
    project(seg.p2, S.playerX * ROAD_W - x - dx, playerY + CAM_H, camZ);
    x += dx; dx += seg.curve;
    seg.p1.screen.y += shakeY; seg.p2.screen.y += shakeY;
    if (seg.p1.camera.z <= CAM_D || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) continue;
    const c = COLORS[seg.color];
    const r1 = seg.p1.screen.w / 7, r2 = seg.p2.screen.w / 7;
    const l1 = seg.p1.screen.w * 2 / 46, l2 = seg.p2.screen.w * 2 / 46;
    ctx.fillStyle = c.grass;
    ctx.fillRect(0, seg.p2.screen.y, W, seg.p1.screen.y - seg.p2.screen.y);
    // sandy shoulder strip
    poly(seg.p1.screen.x - seg.p1.screen.w - r1 * 2.2, seg.p1.screen.y,
         seg.p1.screen.x + seg.p1.screen.w + r1 * 2.2, seg.p1.screen.y,
         seg.p2.screen.x + seg.p2.screen.w + r2 * 2.2, seg.p2.screen.y,
         seg.p2.screen.x - seg.p2.screen.w - r2 * 2.2, seg.p2.screen.y, '#ecd9a0');
    poly(seg.p1.screen.x - seg.p1.screen.w - r1, seg.p1.screen.y,
         seg.p1.screen.x + seg.p1.screen.w + r1, seg.p1.screen.y,
         seg.p2.screen.x + seg.p2.screen.w + r2, seg.p2.screen.y,
         seg.p2.screen.x - seg.p2.screen.w - r2, seg.p2.screen.y, c.rumble);
    // start/finish checker
    const isLine = seg.index < 3;
    poly(seg.p1.screen.x - seg.p1.screen.w, seg.p1.screen.y,
         seg.p1.screen.x + seg.p1.screen.w, seg.p1.screen.y,
         seg.p2.screen.x + seg.p2.screen.w, seg.p2.screen.y,
         seg.p2.screen.x - seg.p2.screen.w, seg.p2.screen.y, isLine ? '#e8e8e8' : c.road);
    if (isLine) {
      const cols = 8;
      for (let i = 0; i < cols; i++) {
        if ((i + seg.index) % 2) continue;
        const t1 = i / cols, t2 = (i + 1) / cols;
        poly(lerp(seg.p1.screen.x - seg.p1.screen.w, seg.p1.screen.x + seg.p1.screen.w, t1), seg.p1.screen.y,
             lerp(seg.p1.screen.x - seg.p1.screen.w, seg.p1.screen.x + seg.p1.screen.w, t2), seg.p1.screen.y,
             lerp(seg.p2.screen.x - seg.p2.screen.w, seg.p2.screen.x + seg.p2.screen.w, t2), seg.p2.screen.y,
             lerp(seg.p2.screen.x - seg.p2.screen.w, seg.p2.screen.x + seg.p2.screen.w, t1), seg.p2.screen.y, '#22242b');
      }
    } else if (c.lane) {
      let lx1 = seg.p1.screen.x - seg.p1.screen.w, lx2 = seg.p2.screen.x - seg.p2.screen.w;
      const lw1 = seg.p1.screen.w * 2 / LANES, lw2 = seg.p2.screen.w * 2 / LANES;
      for (let i = 1; i < LANES; i++) {
        poly(lx1 + lw1 * i - l1 / 2, seg.p1.screen.y, lx1 + lw1 * i + l1 / 2, seg.p1.screen.y,
             lx2 + lw2 * i + l2 / 2, seg.p2.screen.y, lx2 + lw2 * i - l2 / 2, seg.p2.screen.y, c.lane);
      }
    }
    fogRect(seg.p2.screen.y, seg.p1.screen.y - seg.p2.screen.y, seg.fog);
    maxY = seg.p1.screen.y;
    drawn.push(seg);
  }
  // sprites, boxes, slicks, rivals back-to-front
  for (let n = drawn.length - 1; n >= 0; n--) {
    const seg = drawn[n];
    for (const sp of seg.sprites) drawSprite(seg, sp);
    for (const b of seg.boxes) if (b.taken <= 0) drawItemBox(seg, b);
    for (const sl of seg.slicks) if (sl.dist > 0) drawSlick(seg, sl);
    for (const r of racers) {
      if (r.isPlayer) continue;
      const rSeg = findSegment(r.dist);
      if (rSeg === seg) drawRivalKart(seg, r);
    }
  }
}
function spriteXY(seg, offset) {
  const scale = seg.p1.screen.scale;
  const x = seg.p1.screen.x + scale * offset * ROAD_W * W / 2;
  return { x, y: seg.p1.screen.y, scale, clip: seg.clip };
}
function drawSprite(seg, sp) {
  const { x, y, scale, clip } = spriteXY(seg, sp.offset);
  const s = scale * W * 800 * sp.scale;
  if (s < 2 || y - s * 1.6 > clip + s) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, clip); ctx.clip();
  if (sp.kind === 'palm') {
    ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = Math.max(2, s * 0.045);
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + s * 0.06, y - s * 0.55, x + s * 0.16, y - s * 0.95); ctx.stroke();
    ctx.strokeStyle = '#1e9e57'; ctx.lineWidth = Math.max(2, s * 0.035);
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * (0.08 + i * 0.17);
      ctx.beginPath(); ctx.moveTo(x + s * 0.16, y - s * 0.95);
      ctx.quadraticCurveTo(x + s * 0.16 + Math.cos(a) * s * 0.34, y - s * 0.95 + Math.sin(a) * s * 0.3 - s * 0.08,
        x + s * 0.16 + Math.cos(a) * s * 0.52, y - s * 0.95 + Math.sin(a) * s * 0.42 + s * 0.16);
      ctx.stroke();
    }
  } else if (sp.kind === 'pine') {
    ctx.fillStyle = '#7a4a26'; ctx.fillRect(x - s * 0.03, y - s * 0.22, s * 0.06, s * 0.22);
    ctx.fillStyle = '#177245';
    for (let i = 0; i < 3; i++) {
      const wdt = s * (0.34 - i * 0.08), ty = y - s * (0.2 + i * 0.26);
      ctx.beginPath(); ctx.moveTo(x - wdt, ty); ctx.lineTo(x + wdt, ty); ctx.lineTo(x, ty - s * 0.34); ctx.closePath(); ctx.fill();
    }
  } else if (sp.kind === 'rock') {
    ctx.fillStyle = '#8d99ae';
    ctx.beginPath();
    ctx.moveTo(x - s * 0.22, y); ctx.lineTo(x - s * 0.12, y - s * 0.2); ctx.lineTo(x + s * 0.08, y - s * 0.27);
    ctx.lineTo(x + s * 0.24, y - s * 0.1); ctx.lineTo(x + s * 0.24, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    ctx.beginPath(); ctx.moveTo(x - s * 0.12, y - s * 0.2); ctx.lineTo(x + s * 0.08, y - s * 0.27);
    ctx.lineTo(x + s * 0.1, y - s * 0.08); ctx.lineTo(x - s * 0.04, y - s * 0.06); ctx.closePath(); ctx.fill();
  } else if (sp.kind === 'lamp') {
    ctx.strokeStyle = '#374151'; ctx.lineWidth = Math.max(2, s * 0.03);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - s * 0.85);
    ctx.lineTo(x + (sp.offset > 0 ? -1 : 1) * s * 0.22, y - s * 0.92); ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(x + (sp.offset > 0 ? -1 : 1) * s * 0.22, y - s * 0.9, Math.max(2, s * 0.05), 0, 7); ctx.fill();
  } else if (sp.kind === 'sign') {
    ctx.fillStyle = '#6b7280'; ctx.fillRect(x - s * 0.02, y - s * 0.5, s * 0.04, s * 0.5);
    ctx.fillStyle = '#e63946';
    ctx.beginPath(); ctx.moveTo(x - s * 0.2, y - s * 0.72); ctx.lineTo(x + s * 0.2, y - s * 0.72);
    ctx.lineTo(x + s * 0.2, y - s * 0.44); ctx.lineTo(x - s * 0.2, y - s * 0.44); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.max(6, s * 0.16)}px sans-serif`;
    ctx.textAlign = 'center'; ctx.fillText(seg.curve >= 0 ? '>>' : '<<', x, y - s * 0.52);
  } else if (sp.kind === 'billboard') {
    ctx.fillStyle = '#5b4a3f'; ctx.fillRect(x - s * 0.05, y - s * 0.55, s * 0.1, s * 0.55);
    ctx.fillStyle = '#ffcf3f'; roundRect(x - s * 0.55, y - s * 1.15, s * 1.1, s * 0.62, s * 0.06); ctx.fill();
    ctx.strokeStyle = '#e63946'; ctx.lineWidth = Math.max(2, s * 0.03);
    roundRect(x - s * 0.55, y - s * 1.15, s * 1.1, s * 0.62, s * 0.06); ctx.stroke();
    ctx.fillStyle = '#c1121f'; ctx.font = `900 ${Math.max(7, s * 0.21)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('TURBO', x, y - s * 0.88);
    ctx.fillText('TIDE GP', x, y - s * 0.64);
  } else if (sp.kind === 'gantry') {
    const wHalf = seg.p1.screen.w * 1.25, top = y - s * 1.05;
    ctx.fillStyle = '#334155';
    ctx.fillRect(x - wHalf - s * 0.05, top, s * 0.1, y - top);
    ctx.fillRect(x + wHalf - s * 0.05, top, s * 0.1, y - top);
    ctx.fillStyle = '#0f4c81'; ctx.fillRect(x - wHalf - s * 0.08, top - s * 0.3, wHalf * 2 + s * 0.16, s * 0.32);
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 ? '#111' : '#fff';
      ctx.fillRect(x - wHalf - s * 0.08 + i * (wHalf * 2 + s * 0.16) / 16, top + s * 0.02, (wHalf * 2 + s * 0.16) / 16, s * 0.09);
    }
    ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.max(8, s * 0.19)}px sans-serif`;
    ctx.textAlign = 'center'; ctx.fillText('TURBO TIDE GP', x, top - s * 0.07);
  }
  ctx.restore();
  fogRect(y - s * 1.3, s * 1.3, seg.fog * 0.8);
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function drawItemBox(seg, b) {
  const { x, y, scale, clip } = spriteXY(seg, b.offset);
  const s = scale * W * 240;
  if (s < 3) return;
  const bob = Math.sin(S.time * 3.4 + seg.index) * s * 0.14;
  const cy = y - s * 0.85 + bob;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, clip); ctx.clip();
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  ctx.beginPath(); ctx.ellipse(x, y - s * 0.04, s * 0.42, s * 0.1, 0, 0, 7); ctx.fill();
  const hue = (S.time * 140 + seg.index * 30) % 360;
  const g = ctx.createLinearGradient(x - s / 2, cy - s / 2, x + s / 2, cy + s / 2);
  g.addColorStop(0, `hsla(${hue},95%,72%,.92)`); g.addColorStop(1, `hsla(${(hue + 70) % 360},95%,55%,.92)`);
  ctx.fillStyle = g; roundRect(x - s / 2, cy - s / 2, s, s, s * 0.16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = Math.max(1.5, s * 0.045);
  roundRect(x - s / 2, cy - s / 2, s, s, s * 0.16); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = `900 ${s * 0.72}px sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('?', x, cy + s * 0.03);
  ctx.restore();
}
function drawSlick(seg, sl) {
  const { x, y, scale } = spriteXY(seg, sl.offset);
  const s = scale * W * 330;
  if (s < 3) return;
  ctx.fillStyle = 'rgba(18,18,28,.82)';
  ctx.beginPath(); ctx.ellipse(x, y - s * 0.05, s * 0.62, s * 0.16, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(140,180,255,.5)';
  ctx.beginPath(); ctx.ellipse(x - s * 0.18, y - s * 0.09, s * 0.2, s * 0.05, -0.2, 0, 7); ctx.fill();
}

// draw a kart from behind; w = overall width px, (x,y) = ground center
function drawKart(x, y, w, color, helmet, opts = {}) {
  const h = w * 0.78, tilt = opts.tilt || 0, spin = opts.spin || 0;
  ctx.save(); ctx.translate(x, y); ctx.rotate(tilt + spin);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,.3)';
  ctx.beginPath(); ctx.ellipse(0, -h * 0.02, w * 0.52, h * 0.09, 0, 0, 7); ctx.fill();
  // rear wheels
  for (const sgn of [-1, 1]) {
    ctx.fillStyle = '#191b20';
    roundRect(sgn * w * 0.5 - w * 0.13, -h * 0.34, w * 0.26, h * 0.34, w * 0.07); ctx.fill();
    ctx.fillStyle = '#3a3f4a';
    roundRect(sgn * w * 0.5 - w * 0.085, -h * 0.3, w * 0.17, h * 0.26, w * 0.05); ctx.fill();
    ctx.fillStyle = '#c9ced6';
    ctx.beginPath(); ctx.arc(sgn * w * 0.5, -h * 0.17, w * 0.055, 0, 7); ctx.fill();
    // front wheels peeking
    ctx.fillStyle = '#191b20';
    roundRect(sgn * w * 0.42 - w * 0.09, -h * 0.52, w * 0.18, h * 0.24, w * 0.05); ctx.fill();
  }
  // body
  const bg = ctx.createLinearGradient(0, -h * 0.72, 0, -h * 0.1);
  bg.addColorStop(0, color); bg.addColorStop(1, shade(color, -42));
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(-w * 0.44, -h * 0.12);
  ctx.quadraticCurveTo(-w * 0.46, -h * 0.52, -w * 0.3, -h * 0.6);
  ctx.lineTo(w * 0.3, -h * 0.6);
  ctx.quadraticCurveTo(w * 0.46, -h * 0.52, w * 0.44, -h * 0.12);
  ctx.quadraticCurveTo(0, -h * 0.02, -w * 0.44, -h * 0.12);
  ctx.fill();
  // rear bumper + exhausts
  ctx.fillStyle = '#22242b'; roundRect(-w * 0.4, -h * 0.2, w * 0.8, h * 0.1, w * 0.04); ctx.fill();
  for (const sgn of [-1, 1]) {
    ctx.fillStyle = '#9aa3af';
    ctx.beginPath(); ctx.ellipse(sgn * w * 0.2, -h * 0.15, w * 0.055, h * 0.045, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#333';
    ctx.beginPath(); ctx.ellipse(sgn * w * 0.2, -h * 0.15, w * 0.032, h * 0.026, 0, 0, 7); ctx.fill();
  }
  // boost flames
  if (opts.flame) {
    for (const sgn of [-1, 1]) {
      const fl = h * (0.34 + Math.random() * 0.22);
      const fg = ctx.createLinearGradient(0, -h * 0.15, 0, -h * 0.15 + fl);
      fg.addColorStop(0, 'rgba(255,255,255,.95)'); fg.addColorStop(0.3, 'rgba(255,190,60,.9)');
      fg.addColorStop(0.7, 'rgba(255,90,0,.75)'); fg.addColorStop(1, 'rgba(255,60,0,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(sgn * w * 0.2 - w * 0.05, -h * 0.13);
      ctx.lineTo(sgn * w * 0.2 + w * 0.05, -h * 0.13);
      ctx.lineTo(sgn * w * 0.2, -h * 0.13 + fl);
      ctx.closePath(); ctx.fill();
    }
  }
  // seat + driver torso
  ctx.fillStyle = '#2b2e36'; roundRect(-w * 0.24, -h * 0.78, w * 0.48, h * 0.34, w * 0.09); ctx.fill();
  ctx.fillStyle = '#1d3557'; roundRect(-w * 0.19, -h * 0.74, w * 0.38, h * 0.3, w * 0.08); ctx.fill();
  ctx.fillStyle = color; roundRect(-w * 0.19, -h * 0.74, w * 0.38, h * 0.09, w * 0.04); ctx.fill();
  // arms to wheel
  ctx.strokeStyle = shade(color, 10); ctx.lineWidth = w * 0.085; ctx.lineCap = 'round';
  for (const sgn of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(sgn * w * 0.17, -h * 0.66);
    ctx.quadraticCurveTo(sgn * w * 0.3, -h * 0.58, sgn * w * 0.16, -h * 0.5); ctx.stroke();
  }
  // helmet
  const hg = ctx.createRadialGradient(-w * 0.06, -h * 0.98, w * 0.04, 0, -h * 0.9, w * 0.24);
  hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.35, helmet); hg.addColorStop(1, shade(helmet, -36));
  ctx.fillStyle = hg;
  ctx.beginPath(); ctx.arc(0, -h * 0.88, w * 0.185, 0, 7); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(0, -h * 0.88, w * 0.185, Math.PI * 1.15, Math.PI * 1.85); ctx.lineTo(0, -h * 0.88); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.beginPath(); ctx.ellipse(-w * 0.07, -h * 0.97, w * 0.05, h * 0.035, -0.5, 0, 7); ctx.fill();
  // spoiler
  ctx.fillStyle = shade(color, -18);
  roundRect(-w * 0.42, -h * 0.7, w * 0.84, h * 0.09, w * 0.03); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.fillRect(-w * 0.3, -h * 0.62, w * 0.05, h * 0.14);
  ctx.fillRect(w * 0.25, -h * 0.62, w * 0.05, h * 0.14);
  if (opts.star) {
    ctx.strokeStyle = `hsla(${(S.time * 300) % 360},100%,65%,.95)`;
    ctx.lineWidth = Math.max(2, w * 0.03);
    ctx.beginPath(); ctx.ellipse(0, -h * 0.45, w * 0.62, h * 0.55, 0, 0, 7); ctx.stroke();
  }
  ctx.restore();
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp((n >> 8 & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}
function drawRivalKart(seg, r) {
  const pct = ((r.dist % SEG) + SEG) % SEG / SEG;
  const scale = lerp(seg.p1.screen.scale, seg.p2.screen.scale, pct);
  const x = lerp(seg.p1.screen.x, seg.p2.screen.x, pct) + scale * r.offset * ROAD_W * W / 2;
  const y = lerp(seg.p1.screen.y, seg.p2.screen.y, pct);
  const w = scale * W * 300;
  if (w < 4 || y - w > seg.clip + w) return;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, seg.clip); ctx.clip();
  const spinA = r.spin > 0 ? Math.sin(S.time * 22) * 0.5 : 0;
  drawKart(x, y, w, r.color, r.helmet, { tilt: Math.sin(S.time * 2 + r.wobble) * 0.02, spin: spinA });
  if (w > 46) {
    ctx.font = `800 ${Math.min(17, w * 0.16)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    const tw = ctx.measureText(r.name).width + 12;
    roundRect(x - tw / 2, y - w * 0.92 - 20, tw, 19, 9); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(r.name, x, y - w * 0.92 - 6);
  }
  ctx.restore();
}
function drawPlayer() {
  const speedPct = S.speed / MAX_SPEED;
  const bounce = Math.sin(S.time * 30) * 2.2 * speedPct + (Math.abs(S.playerX) > 1 ? Math.sin(S.time * 47) * 3.4 * speedPct : 0);
  const steer = (keys.ArrowLeft || keys.KeyA ? -1 : 0) + (keys.ArrowRight || keys.KeyD ? 1 : 0);
  const tilt = steer * 0.045 + (S.drift > 0 ? S.driftDir * 0.16 : 0);
  const x = W / 2 + steer * 14 + (S.drift > 0 ? S.driftDir * 26 : 0);
  const y = H - 26 + bounce;
  // drift sparks
  if (S.drift > 0.25) {
    const col = S.drift > 1.1 ? '#ff9f1c' : '#4cc9f0';
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = col;
      const sx = x + (Math.random() - 0.5) * 300, sy = y - 8 - Math.random() * 26;
      ctx.beginPath(); ctx.arc(sx, sy, 2.5 + Math.random() * 3.5, 0, 7); ctx.fill();
    }
  }
  drawKart(x, y, 288, PLAYER.color, PLAYER.helmet, {
    tilt, flame: S.boost > 0, star: S.star > 0,
  });
  if (S.shield) {
    ctx.strokeStyle = 'rgba(120,220,255,.85)'; ctx.lineWidth = 4;
    ctx.fillStyle = 'rgba(120,220,255,.13)';
    ctx.beginPath(); ctx.ellipse(x, y - 120, 205, 150, 0, 0, 7); ctx.fill(); ctx.stroke();
  }
  // speed lines
  if (S.boost > 0) {
    ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const lx = Math.random() * W, ly = Math.random() * H;
      ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly + 46 + Math.random() * 60); ctx.stroke();
    }
  }
}

// ---------- HUD & screens ----------
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
function fmtTime(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
function panel(x, y, w, h, fill = 'rgba(8,25,48,.62)') {
  ctx.fillStyle = fill; roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 2;
  roundRect(x, y, w, h, 14); ctx.stroke();
}
function drawHUD() {
  const p = me();
  // position
  panel(26, 22, 196, 104);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffd166';
  ctx.font = '900 62px sans-serif';
  ctx.fillText(ORD[S.position - 1], 44, 88);
  ctx.fillStyle = '#fff'; ctx.font = '700 24px sans-serif';
  ctx.fillText('/ 8', 44 + ctx.measureText(ORD[S.position - 1]).width + 74, 88);
  ctx.font = '800 21px sans-serif'; ctx.fillStyle = '#bfe7ff';
  ctx.fillText(`LAP ${clamp(lapOf(p), 1, TOTAL_LAPS)}/${TOTAL_LAPS}`, 46, 118);
  // timer
  panel(238, 22, 190, 56);
  ctx.fillStyle = '#fff'; ctx.font = '800 30px monospace';
  ctx.fillText(fmtTime(S.raceTime), 262, 60);
  // minimap
  const mx = W - 216, my = 22;
  panel(mx, my, 190, 190);
  ctx.save(); ctx.translate(mx + 20, my + 20);
  ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 7; ctx.lineJoin = 'round';
  ctx.beginPath();
  mapPts.forEach((pt, i) => i === 0 ? ctx.moveTo(pt[0], pt[1]) : ctx.lineTo(pt[0], pt[1]));
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = '#3d5a80'; ctx.lineWidth = 3; ctx.stroke();
  for (const r of racers) {
    const idx = ((Math.floor(r.dist / SEG) % segments.length) + segments.length) % segments.length;
    const pt = mapPts[idx];
    ctx.fillStyle = r.isPlayer ? '#ff7b00' : r.color;
    ctx.beginPath(); ctx.arc(pt[0], pt[1], r.isPlayer ? 7 : 5, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.restore();
  // item slot
  const ix = 26, iy = H - 138;
  panel(ix, iy, 112, 112, S.item || S.roulette > 0 ? 'rgba(120,60,0,.72)' : 'rgba(8,25,48,.5)');
  ctx.textAlign = 'center';
  if (S.roulette > 0) {
    ctx.font = '900 52px sans-serif'; ctx.fillStyle = '#fff';
    ctx.fillText(['★', '▲', '●', '◆'][Math.floor(S.time * 14) % 4], ix + 56, iy + 72);
  } else if (S.item) {
    const icon = { TURBO: '🚀', STAR: '★', OIL: '🛢', SHIELD: '🛡' }[S.item];
    ctx.font = '52px sans-serif'; ctx.fillStyle = '#ffd166';
    ctx.fillText(icon, ix + 56, iy + 64);
    ctx.font = '900 19px sans-serif'; ctx.fillStyle = '#fff';
    ctx.fillText(S.item, ix + 56, iy + 96);
  } else {
    ctx.font = '900 44px sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.4)';
    ctx.fillText('?', ix + 56, iy + 70);
    ctx.font = '700 15px sans-serif';
    ctx.fillText('ITEM', ix + 56, iy + 96);
  }
  // speedometer
  const kmh = Math.round(S.speed / MAX_SPEED * 118);
  const cx = W - 128, cy = H - 96;
  ctx.fillStyle = 'rgba(8,25,48,.62)';
  ctx.beginPath(); ctx.arc(cx, cy, 84, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 2; ctx.stroke();
  const frac = clamp(S.speed / (MAX_SPEED * 1.32), 0, 1);
  ctx.strokeStyle = S.boost > 0 ? '#ff9f1c' : '#4cc9f0'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, 66, Math.PI * 0.78, Math.PI * 0.78 + frac * Math.PI * 1.44); ctx.stroke();
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  ctx.font = '900 46px sans-serif'; ctx.fillText(String(kmh), cx, cy + 12);
  ctx.font = '700 16px sans-serif'; ctx.fillStyle = '#bfe7ff';
  ctx.fillText('km/h', cx, cy + 36);
  if (S.drift > 0.25) {
    ctx.font = '900 22px sans-serif';
    ctx.fillStyle = S.drift > 1.1 ? '#ff9f1c' : '#4cc9f0';
    ctx.fillText(S.drift > 1.1 ? 'DRIFT BOOST READY!' : 'DRIFTING…', W / 2, H - 24);
  }
  if (S.bannerT > 0 && S.banner) {
    ctx.font = '900 84px sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(10,40,80,.85)';
    ctx.strokeText(S.banner, W / 2, 210);
    ctx.fillStyle = '#ffd166'; ctx.fillText(S.banner, W / 2, 210);
  }
}
function drawCountdown() {
  const n = Math.ceil(S.countdown - 0.6);
  // start lights
  const lx = W / 2 - 90;
  panel(lx - 24, 96, 228, 84, 'rgba(10,14,24,.8)');
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = n <= 3 - i ? '#e63946' : '#3a3f4a';
    ctx.beginPath(); ctx.arc(lx + 30 + i * 60, 138, 24, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath(); ctx.arc(lx + 22 + i * 60, 130, 8, 0, 7); ctx.fill();
  }
  ctx.textAlign = 'center';
  ctx.font = '900 130px sans-serif';
  ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(10,40,80,.85)';
  const label = n >= 1 ? String(n) : 'GO!';
  ctx.strokeText(label, W / 2, 330);
  ctx.fillStyle = n >= 1 ? '#fff' : '#06d6a0';
  ctx.fillText(label, W / 2, 330);
  ctx.font = '800 26px sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText('8 karts on the grid — 3 laps — grab the ? boxes!', W / 2, 392);
}
function drawTitle() {
  ctx.fillStyle = 'rgba(6,20,44,.38)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 118px sans-serif';
  ctx.lineWidth = 20; ctx.strokeStyle = 'rgba(8,38,78,.92)';
  ctx.strokeText('TURBO TIDE', W / 2, 196);
  const g = ctx.createLinearGradient(0, 90, 0, 210);
  g.addColorStop(0, '#ffe66d'); g.addColorStop(0.55, '#ff9f1c'); g.addColorStop(1, '#ff5d3a');
  ctx.fillStyle = g; ctx.fillText('TURBO TIDE', W / 2, 196);
  ctx.font = '900 64px sans-serif';
  ctx.lineWidth = 13; ctx.strokeText('G R A N D   P R I X', W / 2, 272);
  ctx.fillStyle = '#bfe7ff'; ctx.fillText('G R A N D   P R I X', W / 2, 272);
  ctx.font = '700 27px sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText('Seaside circuit · 8 karts · 3 laps · items, drifts & boosts', W / 2, 330);
  const pulse = 1 + Math.sin(S.time * 4) * 0.03;
  ctx.save(); ctx.translate(W / 2, 428); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#e63946'; roundRect(-190, -38, 380, 76, 38); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; roundRect(-190, -38, 380, 76, 38); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = '900 36px sans-serif';
  ctx.fillText('▶  START RACE', 0, 13);
  ctx.restore();
  panel(W / 2 - 430, 500, 860, 132, 'rgba(8,25,48,.66)');
  ctx.fillStyle = '#fff'; ctx.font = '700 24px sans-serif';
  ctx.fillText('↑ / W accelerate    ↓ / S brake    ← → / A D steer', W / 2, 544);
  ctx.fillText('SHIFT drift (release for boost)    SPACE use item    Click = item', W / 2, 584);
  ctx.fillStyle = '#ffd166'; ctx.font = '700 21px sans-serif';
  ctx.fillText('? boxes give TURBO · STAR · OIL · SHIELD — cross the line first!', W / 2, 616);
}
function drawResults() {
  ctx.fillStyle = 'rgba(6,20,44,.55)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 76px sans-serif';
  ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(8,38,78,.92)';
  const title = S.finalPos === 1 ? '🏆 YOU WIN!' : `FINISHED ${ORD[S.finalPos - 1]}`;
  ctx.strokeText(title, W / 2, 118);
  ctx.fillStyle = '#ffd166'; ctx.fillText(title, W / 2, 118);
  const order = [...racers].sort((a, b) =>
    (a.finishTime ?? 1e9) - (b.finishTime ?? 1e9) || b.dist - a.dist);
  panel(W / 2 - 330, 152, 660, 440, 'rgba(8,25,48,.78)');
  order.forEach((r, i) => {
    const y = 208 + i * 48;
    if (r.isPlayer) { ctx.fillStyle = 'rgba(255,123,0,.32)'; roundRect(W / 2 - 312, y - 34, 624, 44, 10); ctx.fill(); }
    ctx.textAlign = 'left';
    ctx.font = '900 30px sans-serif';
    ctx.fillStyle = i === 0 ? '#ffd166' : '#fff';
    ctx.fillText(`${i + 1}.`, W / 2 - 288, y);
    ctx.fillStyle = r.color;
    ctx.beginPath(); ctx.arc(W / 2 - 218, y - 10, 13, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '800 30px sans-serif';
    ctx.fillText(r.name, W / 2 - 190, y);
    ctx.textAlign = 'right'; ctx.font = '700 27px monospace'; ctx.fillStyle = '#bfe7ff';
    ctx.fillText(r.finishTime ? fmtTime(r.finishTime) : '—', W / 2 + 288, y);
  });
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '800 26px sans-serif';
  ctx.fillText('Press ENTER or click for the title screen', W / 2, 652);
}
function render() {
  drawBackground();
  renderRoad();
  if (S.mode !== 'results') drawPlayer();
  if (S.mode === 'race' || S.mode === 'countdown') drawHUD();
  if (S.mode === 'countdown') drawCountdown();
  if (S.mode === 'title') drawTitle();
  if (S.mode === 'results') drawResults();
}

// ---------- shot scenes (for screenshots) ----------
function setupShot(name) {
  S.shot = name;
  resetRace();
  const p = me();
  if (name === 'title') { S.mode = 'title'; p.dist = SEG * 30; }
  if (name === 'grid') {
    S.mode = 'countdown'; S.countdown = 2.6;
    p.dist = -SEG * 12.7; S.playerX = p.offset; S.speed = 0;
    // shuffle rivals onto visible grid rows ahead
    let i = 0;
    for (const r of racers) {
      if (r.isPlayer) continue;
      r.dist = -SEG * (2.5 + Math.floor(i / 2) * 3.4); r.offset = i % 2 ? 0.42 : -0.42; i++;
    }
  }
  if (name === 'race') {
    S.mode = 'race'; S.raceTime = 47.32; S.position = 2;
    p.dist = trackLength + SEG * 150; // lap 2
    S.playerX = 0.18; S.speed = MAX_SPEED * 1.18; S.boost = 1.2; S.drift = 1.25; S.driftDir = 1;
    S.item = 'STAR';
    let i = 0;
    for (const r of racers) {
      if (r.isPlayer) continue;
      const ahead = [34, 18, 9, -8, -18, -32, 48][i];
      r.dist = p.dist + ahead * SEG;
      r.offset = [-0.45, 0.5, -0.15, 0.55, -0.6, 0.1, 0.2][i];
      i++;
    }
  }
  if (name === 'results') {
    S.mode = 'results'; S.finalPos = 1;
    racers.forEach((r, i) => { r.finishTime = 97.55 + i * 2.35; r.dist = TOTAL_LAPS * trackLength - i * SEG * 4; });
    p.finishTime = 96.4;
    racers.sort((a, b) => (a.isPlayer ? -1 : b.isPlayer ? 1 : 0));
    p.dist = TOTAL_LAPS * trackLength + SEG * 6;
  }
}
const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) setupShot(shotParam);
else resetRace();

// ---------- main loop ----------
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (!S.shot || S.shot === 'title') {
    acc += dt;
    const step = 1 / 60;
    while (acc >= step) { update(step); acc -= step; }
  } else {
    S.time += dt; // keep boxes bobbing / flames alive in shot scenes
  }
  render();
}
requestAnimationFrame(frame);
window.__game = { S, racers: () => racers, me, segments, trackLength, startCountdown, TOTAL_LAPS };
