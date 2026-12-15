'use strict';
/*
 * Mot Nghin Ngon Lua (Thousand Flames) — server authoritative.
 * Y tuong goc cho YEP 500-1000 nguoi:
 *  Moi nguoi giu mot ngon lua tren dien thoai. Lua tat dan theo thoi gian,
 *  gio thoi tung dot, tia lua roi xuong can hung, dong doi sap tat can cuu.
 *  Tren man hinh san khau, ngon lua cua tat ca moi nguoi xep thanh hinh
 *  chim phuong hoang dang bay len — cang nhieu nguoi giu lua sang,
 *  phuong hoang cang ruc ro. Ai tich nhieu diem tia lua nhat thang,
 *  phong ban giu lua tot nhat cung co giai.
 *
 * Scale: trang thai moi nguoi rat nhe. Server chi gui:
 *  - cho nguoi choi: trang thai ngon lua cua chinh ho (2Hz) + su kien rieng
 *  - cho san khau: 1 byte do sang/nguoi (2Hz) + tom tat xep hang (1Hz)
 * 1000 nguoi = vai chuc KB/giay tong cong, nhe hon game di chuyen rat nhieu.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || 3000);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const DEMO_BOTS = Number(process.env.DEMO_BOTS || 0);
const GAME_SEC = Number(process.env.GAME_SEC || 480); // van 8 phut
const STOKE_PERIOD_MS = 2200;   // kim dong ho quet qua vung vang moi 1,6 giay
const STOKE_COOLDOWN_MS = 650;
const RESCUE_COOLDOWN_MS = 12000;
const EMBER_WINDOW_MS = 2600;

let phase = process.env.EVENT_LOBBY === '1' ? 'lobby' : 'playing';
let startedAt = Date.now();
let wind = { active: false, dir: 1, until: 0, nextAt: Date.now() + 18000 };
const players = new Map();
const byToken = new Map();
let playerSeq = 0;
const spectators = new Set();

// ---------- Doi hinh phuong hoang ----------
// Sinh ~1400 diem toa do (0..1) theo duong cong canh/than/duoi/dau,
// tron thu tu de nguoi vao truoc rai deu khap hinh, phuong hoang hien dan.
function buildFormation() {
  const pts = [];
  // bucket mau: 0=canh cam-do, 1=than vang, 2=duoi hong-tim, 3=dau trang-vang
  const push = (x, y, c) => pts.push([+x.toFixed(4), +y.toFixed(4), c]);
  for (const side of [-1, 1]) {
    // Canh chinh: to day be mat giua duong cong tren va duoi
    for (let i = 0; i < 520; i++) {
      const t = Math.pow(Math.random(), 0.82);
      const x = 0.5 + side * (0.045 + 0.445 * t);
      const yTop = 0.50 - 0.40 * Math.sin(t * Math.PI * 0.60);
      const thick = 0.17 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)) * (1 - t * 0.42);
      push(x, yTop + Math.random() * thick, 0);
    }
    // Lop long canh duoi, cong xuong nhu song
    for (let i = 0; i < 200; i++) {
      const t = Math.random();
      const x = 0.5 + side * (0.04 + 0.34 * t);
      const yTop = 0.60 - 0.13 * Math.sin(t * Math.PI * 0.72);
      push(x, yTop + Math.random() * 0.075 * (1 - t * 0.4), 0);
    }
  }
  // Than: giot nuoc day dan
  for (let i = 0; i < 340; i++) {
    const t = Math.random();
    const w = 0.062 * Math.sin(Math.PI * (0.08 + t * 0.84));
    push(0.5 + (Math.random() - 0.5) * 2 * w, 0.27 + 0.40 * t, 1);
  }
  // Dau + mao + mo
  for (let i = 0; i < 110; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.038;
    push(0.5 + Math.cos(a) * r, 0.225 + Math.sin(a) * r * 1.2, 3);
  }
  for (let i = 0; i < 70; i++) {
    const t = Math.random(), side = Math.random() < 0.5 ? -1 : 1;
    push(0.5 + side * 0.045 * t, 0.20 - 0.075 * Math.sin(t * Math.PI * 0.62), 3);
  }
  for (let i = 0; i < 36; i++) {
    const t = Math.random();
    push(0.5 + 0.035 + 0.045 * t, 0.235 + (Math.random() - 0.5) * 0.018 * (1 - t), 3);
  }
  // Duoi: 5 dai lua xoe ra, uon song
  for (const off of [-0.20, -0.10, 0, 0.10, 0.20]) {
    for (let i = 0; i < 150; i++) {
      const t = Math.pow(Math.random(), 0.9);
      const x = 0.5 + off * t + Math.sin(t * 4.6 + off * 14) * 0.020;
      const w = 0.020 * (1 - t * 0.55);
      push(x + (Math.random() - 0.5) * 2 * w, 0.64 + 0.33 * t, 2);
    }
  }
  let seed = 20261215;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = pts.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pts[i], pts[j]] = [pts[j], pts[i]];
  }
  return pts;
}
const FORMATION = buildFormation();

function cleanText(s, max) {
  return String(s || '').replace(/[<>&"']/g, '').trim().slice(0, max);
}
function gamePhaseInfo(now = Date.now()) {
  if (phase !== 'playing') return { name: phase, label: phase === 'lobby' ? 'Đang chờ MC thắp lửa' : phase === 'paused' ? 'Tạm dừng' : 'Kết thúc', decay: 0, scoreMul: 1, elapsed: 0, remain: GAME_SEC };
  const elapsed = (now - startedAt) / 1000;
  const remain = Math.max(0, GAME_SEC - elapsed);
  const frac = elapsed / GAME_SEC;
  if (frac < 0.18) return { name: 'kindling', label: '🔥 Nhóm lửa', decay: 1.6, scoreMul: 1, elapsed, remain };
  if (frac < 0.45) return { name: 'wind', label: '🌬 Gió nổi lên', decay: 2.4, scoreMul: 1, elapsed, remain };
  if (frac < 0.75) return { name: 'ember', label: '✨ Mưa tia lửa', decay: 3.0, scoreMul: 1, elapsed, remain };
  return { name: 'phoenix', label: '🦅 Phượng hoàng trỗi dậy — điểm ×2', decay: 3.8, scoreMul: 2, elapsed, remain };
}
function makePlayer(name, dept, isBot = false) {
  const id = ++playerSeq;
  const player = {
    id,
    name: cleanText(name, 24) || `Người chơi ${id}`,
    dept: cleanText(dept, 32) || 'Khách mời',
    flame: 62 + Math.random() * 18,
    score: 0, perfects: 0, embers: 0, rescues: 0, revived: 0,
    shielding: false, emberUntil: 0, emberId: 0,
    lastStokeAt: 0, lastRescueAt: 0, lastSurvivalAt: Date.now(),
    formIdx: (id - 1) % FORMATION.length,
    ws: null, isBot, msgWindow: [],
    token: crypto.randomBytes(18).toString('hex'),
    joinedAt: Date.now(),
  };
  players.set(id, player);
  byToken.set(player.token, id);
  return player;
}
const BOT_NAMES = ['An', 'Bình', 'Chi', 'Dũng', 'Hà', 'Khanh', 'Linh', 'Minh', 'Ngọc', 'Phúc', 'Quân', 'Trang', 'Tuấn', 'Vy', 'Huy', 'Mai', 'Sơn', 'Thảo', 'Đạt', 'Yến'];
for (let i = 0; i < DEMO_BOTS; i++) {
  makePlayer(`${BOT_NAMES[i % BOT_NAMES.length]} (bot)`, ['Kinh doanh', 'Marketing', 'Vận hành', 'CNTT'][i % 4], true);
}

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function leaderboard(limit = 10) {
  return [...players.values()]
    .sort((a, b) => b.score - a.score || b.flame - a.flame || a.joinedAt - b.joinedAt)
    .slice(0, limit)
    .map(p => ({ id: p.id, name: p.name, dept: p.dept, score: p.score, flame: Math.round(p.flame) }));
}
function deptLeaderboard(limit = 6) {
  const m = new Map();
  for (const p of players.values()) {
    const d = m.get(p.dept) || { dept: p.dept, score: 0, players: 0, flameSum: 0 };
    d.score += p.score; d.players++; d.flameSum += p.flame;
    m.set(p.dept, d);
  }
  return [...m.values()]
    .map(d => ({ dept: d.dept, score: d.score, players: d.players, avgFlame: Math.round(d.flameSum / Math.max(1, d.players)) }))
    .sort((a, b) => b.score - a.score).slice(0, limit);
}
function summary() {
  const info = gamePhaseInfo();
  const all = [...players.values()];
  const avgFlame = all.length ? all.reduce((s, p) => s + p.flame, 0) / all.length : 0;
  return {
    t: 'summary', phase, stage: info.name, stageLabel: info.label, startedAt, serverNow: Date.now(), stokePeriodMs: STOKE_PERIOD_MS,
    remainSec: Math.ceil(info.remain), elapsedSec: Math.floor(info.elapsed),
    playersOnline: all.filter(p => p.ws || p.isBot).length,
    playersTotal: all.length,
    avgFlame: Math.round(avgFlame),
    litCount: all.filter(p => (p.ws || p.isBot) && p.flame > 12).length,
    wind: wind.active ? { dir: wind.dir, remainMs: Math.max(0, wind.until - Date.now()) } : null,
    top: leaderboard(10), depts: deptLeaderboard(6),
  };
}
function personalState(p) {
  return {
    t: 'state', flame: Math.round(p.flame), score: p.score,
    shielding: p.shielding,
    rescueReadyInMs: Math.max(0, RESCUE_COOLDOWN_MS - (Date.now() - p.lastRescueAt)),
    canRescue: p.flame >= 55 && Date.now() - p.lastRescueAt >= RESCUE_COOLDOWN_MS,
  };
}

function stoke(p) {
  const now = Date.now();
  if (phase !== 'playing' || p.shielding) return;
  if (now - p.lastStokeAt < STOKE_COOLDOWN_MS) return;
  p.lastStokeAt = now;
  const pos = ((now - startedAt) % STOKE_PERIOD_MS) / STOKE_PERIOD_MS;
  const dist = Math.abs(pos - 0.5);
  const info = gamePhaseInfo(now);
  let grade, flameGain, scoreGain;
  if (dist <= 0.055) { grade = 'perfect'; flameGain = 10; scoreGain = 3; p.perfects++; }
  else if (dist <= 0.14) { grade = 'good'; flameGain = 6; scoreGain = 1; }
  else if (dist <= 0.26) { grade = 'weak'; flameGain = 3; scoreGain = 0; }
  else { grade = 'miss'; flameGain = -2; scoreGain = 0; }
  if (p.flame <= 0 && grade !== 'perfect') flameGain = Math.min(flameGain, 1);
  if (p.flame <= 0 && grade === 'perfect') p.revived++;
  p.flame = Math.max(0, Math.min(100, p.flame + flameGain));
  p.score += scoreGain * info.scoreMul;
  send(p.ws, { t: 'stokeResult', grade, flame: Math.round(p.flame), score: p.score });
}
function catchEmber(p, emberId) {
  const now = Date.now();
  if (phase !== 'playing' || !p.emberUntil || emberId !== p.emberId) return;
  if (now > p.emberUntil) { p.emberUntil = 0; return; }
  p.emberUntil = 0;
  p.embers++;
  p.flame = Math.min(100, p.flame + 16);
  p.score += 5 * gamePhaseInfo(now).scoreMul;
  send(p.ws, { t: 'emberCaught', flame: Math.round(p.flame), score: p.score });
}
function rescue(p) {
  const now = Date.now();
  if (phase !== 'playing') return;
  if (p.flame < 55 || now - p.lastRescueAt < RESCUE_COOLDOWN_MS) {
    send(p.ws, { t: 'rescueResult', ok: false, reason: p.flame < 55 ? 'Lửa chưa đủ mạnh để truyền (cần ≥55)' : 'Đang hồi chiêu truyền lửa' });
    return;
  }
  const candidates = [...players.values()].filter(o => o.id !== p.id && o.flame < 45 && (o.ws || o.isBot));
  const sameDept = candidates.filter(o => o.dept === p.dept);
  const pool = (sameDept.length ? sameDept : candidates).sort((a, b) => a.flame - b.flame);
  if (!pool.length) {
    send(p.ws, { t: 'rescueResult', ok: false, reason: 'Chưa có ai cần cứu lúc này' });
    return;
  }
  const target = pool[0];
  p.lastRescueAt = now;
  p.flame -= 14;
  p.rescues++;
  p.score += 8 * gamePhaseInfo(now).scoreMul;
  target.flame = Math.min(100, target.flame + 26);
  send(p.ws, { t: 'rescueResult', ok: true, targetName: target.name, targetDept: target.dept, flame: Math.round(p.flame), score: p.score });
  send(target.ws, { t: 'rescued', fromName: p.name, flame: Math.round(target.flame) });
}
function finishGame() {
  phase = 'finished';
  const payload = { t: 'finished', top: leaderboard(10), depts: deptLeaderboard(6), avgFlame: summary().avgFlame };
  for (const p of players.values()) send(p.ws, payload);
  for (const ws of spectators) send(ws, payload);
}
function resetGame() {
  for (const p of players.values()) {
    p.flame = 62 + Math.random() * 18;
    p.score = 0; p.perfects = 0; p.embers = 0; p.rescues = 0; p.revived = 0;
    p.shielding = false; p.emberUntil = 0; p.lastStokeAt = 0; p.lastRescueAt = 0;
  }
  wind = { active: false, dir: 1, until: 0, nextAt: Date.now() + 18000 };
  phase = 'playing';
  startedAt = Date.now();
  broadcastSummary();
}

let lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.25, (now - lastTick) / 1000);
  lastTick = now;
  if (phase !== 'playing') return;
  const info = gamePhaseInfo(now);
  if (info.remain <= 0) { finishGame(); return; }

  if (!wind.active && now >= wind.nextAt && info.name !== 'kindling') {
    wind = { active: true, dir: Math.random() < 0.5 ? -1 : 1, until: now + 5000 + Math.random() * 3000, nextAt: 0 };
    for (const p of players.values()) send(p.ws, { t: 'wind', dir: wind.dir, durationMs: wind.until - now });
    for (const ws of spectators) send(ws, { t: 'wind', dir: wind.dir, durationMs: wind.until - now });
  } else if (wind.active && now >= wind.until) {
    wind = { active: false, dir: wind.dir, until: 0, nextAt: now + 16000 + Math.random() * 12000 };
  }

  for (const p of players.values()) {
    if (!p.ws && !p.isBot) continue;
    let decay = info.decay;
    if (wind.active) decay += p.shielding ? 0.7 : 5.2;
    if (p.shielding && !wind.active) decay += 0.4;
    p.flame = Math.max(0, p.flame - decay * dt);
    if (p.flame > 50 && now - p.lastSurvivalAt >= 10000) {
      p.lastSurvivalAt = now;
      p.score += 1 * info.scoreMul;
    }
    if (p.isBot) {
      p.shielding = wind.active && Math.random() < 0.92;
      const pos = ((now - startedAt) % STOKE_PERIOD_MS) / STOKE_PERIOD_MS;
      if (!p.shielding && Math.abs(pos - 0.5) < 0.05 && Math.random() < 0.42) stoke(p);
      if (p.emberUntil && now < p.emberUntil - 900 && Math.random() < 0.7) catchEmber(p, p.emberId);
      if (p.flame > 78 && Math.random() < 0.01) rescue(p);
    }
  }

  const emberRate = info.name === 'ember' || info.name === 'phoenix' ? 0.09 : 0.035; // tia lua/giay/nguoi
  for (const p of players.values()) {
    if ((!p.ws && !p.isBot) || p.emberUntil) continue;
    if (Math.random() < emberRate * dt) {
      p.emberId = Math.floor(Math.random() * 1e9);
      p.emberUntil = now + EMBER_WINDOW_MS;
      send(p.ws, {
        t: 'ember', id: p.emberId, windowMs: EMBER_WINDOW_MS,
        x: 0.12 + Math.random() * 0.76, y: 0.14 + Math.random() * 0.55,
      });
    }
  }
}, 100);

setInterval(() => {
  if (phase === 'lobby') return;
  for (const p of players.values()) if (p.ws) send(p.ws, personalState(p));
}, 500);

setInterval(() => {
  if (!spectators.size) return;
  const all = [...players.values()].sort((a, b) => a.formIdx - b.formIdx);
  const buf = Buffer.allocUnsafe(3 + all.length * 3);
  buf[0] = 1;
  buf.writeUInt16LE(Math.min(65535, all.length), 1);
  let o = 3;
  for (const p of all) {
    buf.writeUInt16LE(p.formIdx % 65536, o); o += 2;
    buf[o++] = Math.round(Math.max(0, Math.min(100, p.flame)) * 2.55);
  }
  for (const ws of spectators) if (ws.readyState === 1) ws.send(buf);
}, 500);

function broadcastSummary() {
  const s = summary();
  for (const p of players.values()) send(p.ws, s);
  for (const ws of spectators) send(ws, s);
}
setInterval(broadcastSummary, 1000);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, phase, players: players.size, avgFlame: summary().avgFlame }));
  }
  if (url.pathname === '/api/summary') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(summary()));
  }
  if (url.pathname.startsWith('/admin/')) {
    if (!ADMIN_TOKEN || req.headers['x-admin-token'] !== ADMIN_TOKEN) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'ADMIN_TOKEN chua dat hoac sai' }));
    }
    const action = url.pathname.split('/')[2];
    if (action === 'start') { phase = 'playing'; startedAt = Date.now(); }
    else if (action === 'pause') phase = 'paused';
    else if (action === 'reset') resetGame();
    else if (action === 'finish') finishGame();
    else if (action === 'export') {
      const rows = [['name', 'dept', 'score', 'flame', 'perfects', 'embers', 'rescues', 'revived'],
        ...[...players.values()].sort((a, b) => b.score - a.score)
          .map(p => [p.name, p.dept, p.score, Math.round(p.flame), p.perfects, p.embers, p.rescues, p.revived])];
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="thousand-flames-results.csv"' });
      return res.end('\ufeff' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'));
    } else { res.writeHead(404); return res.end('{}'); }
    broadcastSummary();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, phase }));
  }
  const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\//, '');
  const file = path.join(__dirname, 'public', rel);
  if (!file.startsWith(path.join(__dirname, 'public')) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Không tìm thấy trang');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ server, maxPayload: 4096 });
wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  let player = null;
  let spectating = false;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const now = Date.now();

    if (msg.t === 'spectate') {
      spectating = true;
      spectators.add(ws);
      send(ws, { ...summary(), formation: FORMATION });
      return;
    }
    if (msg.t === 'join') {
      const existingId = msg.token && byToken.get(msg.token);
      if (existingId && players.has(existingId)) {
        player = players.get(existingId);
        if (player.ws && player.ws !== ws) try { player.ws.close(); } catch {}
        player.ws = ws;
      } else {
        player = makePlayer(msg.name, msg.dept);
        player.ws = ws;
      }
      send(ws, {
        t: 'joined', id: player.id, token: player.token, name: player.name, dept: player.dept,
        flame: Math.round(player.flame), score: player.score, phase,
        serverNow: now, startedAt, stokePeriodMs: STOKE_PERIOD_MS, gameSec: GAME_SEC,
        formPos: FORMATION[player.formIdx],
      });
      send(ws, summary());
      return;
    }
    if (!player) return;
    player.msgWindow = player.msgWindow.filter(ts => now - ts < 1000);
    if (player.msgWindow.length >= 30) return;
    player.msgWindow.push(now);

    if (msg.t === 'stoke') stoke(player);
    else if (msg.t === 'shield') player.shielding = !!msg.on;
    else if (msg.t === 'catchEmber') catchEmber(player, Number(msg.id));
    else if (msg.t === 'rescue') rescue(player);
    else if (msg.t === 'ping') send(ws, { t: 'pong', ts: msg.ts, serverNow: now });
  });

  ws.on('close', () => {
    if (spectating) spectators.delete(ws);
    if (player && player.ws === ws) {
      player.ws = null;
      player.shielding = false;
    }
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

server.listen(PORT, () => {
  console.log(`Thousand Flames: http://localhost:${PORT} (stage: /stage.html, bots=${DEMO_BOTS}, formation=${FORMATION.length} points)`);
});
