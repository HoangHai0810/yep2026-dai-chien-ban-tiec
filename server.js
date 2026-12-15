'use strict';
/*
 * Nguoi Khong Lo — server authoritative.
 * Y tuong goc cho YEP 500-1000 nguoi, choi ngay tai ban tiec, khong di lai:
 *  Ca hoi truong cung dieu khien MOT nguoi khong lo tren man hinh LED.
 *  Moi nguoi duoc gan mot "co bap": tay trai, tay phai, chan trai, chan phai,
 *  dau hoac hong. San khau ra lenh nhay ("GIO TAY PHAI!", "LAC HONG!",
 *  "DUNG YEN!"...), dung nhom co bap do phai giu nut GONG CO that nhanh,
 *  nhom khac ma bam nham thi nguoi khong lo giat giat va tru diem.
 *  Cang nhieu nguoi dung nhip, nguoi khong lo nhay cang dep.
 *  Ai phan xa + giu nhip tot nhat thang, phong ban dong deu nhat cung co giai.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || 3000);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const DEMO_BOTS = Number(process.env.DEMO_BOTS || 0);
const GAME_SEC = Number(process.env.GAME_SEC || 300); // 5 phut nhay

const LIMBS = [
  { id: 'leftArm', name: 'Tay trái', icon: '💪', color: '#38bdf8', verb: 'GIƠ TAY TRÁI' },
  { id: 'rightArm', name: 'Tay phải', icon: '🦾', color: '#f472b6', verb: 'GIƠ TAY PHẢI' },
  { id: 'leftLeg', name: 'Chân trái', icon: '🦵', color: '#22c55e', verb: 'ĐÁ CHÂN TRÁI' },
  { id: 'rightLeg', name: 'Chân phải', icon: '🦿', color: '#facc15', verb: 'ĐÁ CHÂN PHẢI' },
  { id: 'head', name: 'Đầu', icon: '🤖', color: '#a855f7', verb: 'GẬT ĐẦU' },
  { id: 'hips', name: 'Hông', icon: '🕺', color: '#f97316', verb: 'LẮC HÔNG' },
];
const LIMB_BY_ID = Object.fromEntries(LIMBS.map(l => [l.id, l]));

let phase = process.env.EVENT_LOBBY === '1' ? 'lobby' : 'playing';
let startedAt = Date.now();
const players = new Map();
const byToken = new Map();
let playerSeq = 0, commandSeq = 0;
const spectators = new Set();
let command = null;
let nextCommandAt = Date.now() + 800;
let meter = 30; // thanh "do sung" cua nguoi khong lo 0-100
let lastQuality = 0;

function cleanText(s, max) {
  return String(s || '').replace(/[<>&"']/g, '').trim().slice(0, max);
}
function leastPopulatedLimb() {
  const counts = Object.fromEntries(LIMBS.map(l => [l.id, 0]));
  for (const p of players.values()) counts[p.limb]++;
  const min = Math.min(...Object.values(counts));
  const candidates = LIMBS.filter(l => counts[l.id] === min);
  // Ngau nhien trong nhom it nguoi nhat de phong ban vao theo dot khong bi
  // don vao cung mot co bap (lech diem phong ban).
  return candidates[Math.floor(Math.random() * candidates.length)].id;
}
function makePlayer(name, dept, isBot = false) {
  const id = ++playerSeq;
  const player = {
    id,
    name: cleanText(name, 24) || `Người chơi ${id}`,
    dept: cleanText(dept, 32) || 'Khách mời',
    limb: leastPopulatedLimb(),
    score: 0, streak: 0, bestStreak: 0, correctCmds: 0, wrongPresses: 0,
    holding: false, firstPressAt: 0, heldMs: 0, lastTickAt: 0,
    ws: null, isBot, botPressAt: 0, botReleaseAt: 0, msgWindow: [],
    token: crypto.randomBytes(18).toString('hex'),
    joinedAt: Date.now(),
  };
  players.set(id, player);
  byToken.set(player.token, id);
  return player;
}
const BOT_NAMES = ['An', 'Bình', 'Chi', 'Dũng', 'Hà', 'Khanh', 'Linh', 'Minh', 'Ngọc', 'Phúc', 'Quân', 'Trang', 'Tuấn', 'Vy', 'Huy', 'Mai', 'Sơn', 'Thảo', 'Đạt', 'Yến', 'Khoa', 'Lan', 'Nam', 'Oanh'];
for (let i = 0; i < DEMO_BOTS; i++) {
  makePlayer(`${BOT_NAMES[i % BOT_NAMES.length]} (bot)`, ['Kinh doanh', 'Marketing', 'Vận hành', 'CNTT'][i % 4], true);
}

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function limbView(id) {
  const l = LIMB_BY_ID[id];
  return { id: l.id, name: l.name, icon: l.icon, color: l.color };
}
function commandView() {
  if (!command) return null;
  return {
    id: command.id, kind: command.kind, targets: command.targets,
    label: command.label, phaseName: command.phaseName,
    startedAt: command.startedAt, endsAt: command.endsAt, serverNow: Date.now(),
  };
}
function leaderboard(limit = 10) {
  return [...players.values()]
    .sort((a, b) => b.score - a.score || b.bestStreak - a.bestStreak || a.joinedAt - b.joinedAt)
    .slice(0, limit)
    .map(p => ({ id: p.id, name: p.name, dept: p.dept, limb: p.limb, score: p.score, streak: p.streak }));
}
function deptLeaderboard(limit = 6) {
  const m = new Map();
  for (const p of players.values()) {
    const d = m.get(p.dept) || { dept: p.dept, score: 0, players: 0 };
    d.score += p.score; d.players++;
    m.set(p.dept, d);
  }
  return [...m.values()]
    .map(d => ({ ...d, avg: d.players ? Math.round(d.score / d.players) : 0 }))
    .sort((a, b) => b.avg - a.avg).slice(0, limit);
}
function activation() {
  const total = {}, holding = {};
  for (const l of LIMBS) { total[l.id] = 0; holding[l.id] = 0; }
  for (const p of players.values()) {
    if (!p.ws && !p.isBot) continue;
    total[p.limb]++;
    if (p.holding) holding[p.limb]++;
  }
  const out = {};
  for (const l of LIMBS) out[l.id] = total[l.id] ? +(holding[l.id] / total[l.id]).toFixed(3) : 0;
  return out;
}
function summary(full = false) {
  const elapsed = phase === 'playing' ? (Date.now() - startedAt) / 1000 : 0;
  const base = {
    t: 'summary', phase,
    remainSec: Math.max(0, Math.ceil(GAME_SEC - elapsed)),
    playersOnline: [...players.values()].filter(p => p.ws || p.isBot).length,
    meter: Math.round(meter),
    command: commandView(),
  };
  if (!full) return base;
  return {
    ...base,
    limbs: LIMBS.map(l => limbView(l.id)),
    activation: activation(),
    top: leaderboard(10), depts: deptLeaderboard(6),
  };
}
function broadcastSummary() {
  const light = summary(false);
  const ranks = new Map([...players.values()]
    .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt)
    .map((p, i) => [p.id, i + 1]));
  for (const p of players.values()) {
    send(p.ws, light);
    send(p.ws, {
      t: 'state', score: p.score, streak: p.streak, rank: ranks.get(p.id) || null,
      correctCmds: p.correctCmds, wrongPresses: p.wrongPresses,
    });
  }
  const full = summary(true);
  for (const ws of spectators) send(ws, full);
}
function broadcastPose() {
  if (!spectators.size) return;
  const pose = {
    t: 'pose', activation: activation(), meter: Math.round(meter),
    quality: +lastQuality.toFixed(2), command: commandView(), phase,
  };
  for (const ws of spectators) send(ws, pose);
}

// ---------- Lenh nhay ----------
function phaseInfo() {
  const frac = Math.min(1, Math.max(0, (Date.now() - startedAt) / 1000 / GAME_SEC));
  if (frac < 0.2) return { name: 'Khởi động', durMs: 3600, gapMs: 700, combo: 0, freeze: 0, all: 0 };
  if (frac < 0.5) return { name: 'Vào nhạc', durMs: 3000, gapMs: 600, combo: 0.15, freeze: 0.08, all: 0.05 };
  if (frac < 0.8) return { name: 'Tăng tốc', durMs: 2400, gapMs: 500, combo: 0.3, freeze: 0.12, all: 0.08 };
  return { name: 'Bão cơ bắp', durMs: 1900, gapMs: 450, combo: 0.45, freeze: 0.15, all: 0.1 };
}
function startCommand() {
  const info = phaseInfo();
  const roll = Math.random();
  let kind = 'single', targets = [], label = '';
  if (roll < info.freeze) {
    kind = 'freeze'; targets = []; label = 'ĐỨNG YÊN! 🧊';
  } else if (roll < info.freeze + info.all) {
    kind = 'all'; targets = LIMBS.map(l => l.id); label = 'TẤT CẢ NHẢY! 🎉';
  } else if (roll < info.freeze + info.all + info.combo) {
    kind = 'combo';
    const shuffled = [...LIMBS].sort(() => Math.random() - 0.5);
    targets = [shuffled[0].id, shuffled[1].id];
    label = targets.map(id => LIMB_BY_ID[id].verb).join(' + ') + '!';
  } else {
    const limb = LIMBS[Math.floor(Math.random() * LIMBS.length)];
    targets = [limb.id];
    label = limb.verb + '! ' + limb.icon;
  }
  const now = Date.now();
  command = {
    id: ++commandSeq, kind, targets, label, phaseName: info.name,
    startedAt: now, endsAt: now + info.durMs, gapMs: info.gapMs,
  };
  for (const p of players.values()) {
    p.firstPressAt = 0;
    p.heldMs = 0;
    p.lastTickAt = now;
    if (p.isBot) {
      const isTarget = targets.includes(p.limb);
      const willPress = kind === 'freeze' ? Math.random() < 0.05
        : isTarget ? Math.random() < 0.93 : Math.random() < 0.045;
      p.botPressAt = willPress ? now + 280 + Math.random() * 1150 : 0;
      p.botReleaseAt = willPress ? command.endsAt - Math.random() * 250 : now;
      if (!willPress) p.holding = false;
    }
  }
  const view = { t: 'command', ...commandView() };
  for (const p of players.values()) send(p.ws, view);
  for (const ws of spectators) send(ws, view);
}
function endCommand() {
  if (!command) return;
  const dur = command.endsAt - command.startedAt;
  for (const p of players.values()) {
    if (!p.ws && !p.isBot) continue;
    const isTarget = command.targets.includes(p.limb);
    if (command.kind === 'freeze') {
      if (!p.firstPressAt) { p.score += 8; p.streak++; }
      else p.streak = 0;
    } else if (isTarget) {
      const heldFrac = p.heldMs / dur;
      if (heldFrac >= 0.55) {
        p.correctCmds++;
        p.streak++;
        const reaction = p.firstPressAt ? p.firstPressAt - command.startedAt : 9999;
        p.score += reaction <= 700 ? 15 : reaction <= 1300 ? 8 : 3;
        p.score += Math.min(20, p.streak * 2);
      } else {
        p.streak = 0;
      }
    } else if (p.firstPressAt) {
      p.streak = 0;
    }
    p.bestStreak = Math.max(p.bestStreak, p.streak);
    p.holding = false;
  }
  nextCommandAt = Date.now() + command.gapMs;
  command = null;
  const view = { t: 'command', id: commandSeq, kind: 'rest', targets: [], label: 'Chuẩn bị…', phaseName: '', startedAt: Date.now(), endsAt: nextCommandAt, serverNow: Date.now() };
  for (const p of players.values()) send(p.ws, view);
  for (const ws of spectators) send(ws, view);
}
function scoreTick() {
  const now = Date.now();
  // Bot bam/tha theo ke hoach
  for (const p of players.values()) {
    if (!p.isBot || !command) continue;
    if (p.botPressAt && now >= p.botPressAt && !p.holding) {
      p.holding = true;
      if (!p.firstPressAt) p.firstPressAt = now;
    }
    if (p.holding && p.botReleaseAt && now >= p.botReleaseAt) p.holding = false;
  }
  if (!command || phase !== 'playing') { lastQuality = 0; return; }
  const act = activation();
  let quality;
  if (command.kind === 'freeze') {
    const avg = LIMBS.reduce((s, l) => s + act[l.id], 0) / LIMBS.length;
    quality = 1 - avg * 2;
  } else {
    const targetAvg = command.targets.reduce((s, id) => s + act[id], 0) / command.targets.length;
    const wrong = LIMBS.filter(l => !command.targets.includes(l.id));
    const wrongAvg = wrong.length ? wrong.reduce((s, l) => s + act[l.id], 0) / wrong.length : 0;
    quality = targetAvg - wrongAvg * 1.4;
  }
  lastQuality = quality;
  meter = Math.max(0, Math.min(100, meter + (quality - 0.45) * 1.15 - (meter - 50) * 0.004));

  for (const p of players.values()) {
    if (!p.ws && !p.isBot) continue;
    const dt = now - (p.lastTickAt || now);
    p.lastTickAt = now;
    if (p.holding) p.heldMs += dt;
    if (now - command.startedAt < 200) continue; // an han phan xa
    const isTarget = command.targets.includes(p.limb);
    if (command.kind === 'freeze') {
      if (p.holding) p.score = Math.max(0, p.score - 3);
    } else if (isTarget && p.holding) {
      p.score += 2;
    } else if (!isTarget && p.holding) {
      p.score = Math.max(0, p.score - 3);
    }
  }
}
function finishGame() {
  if (command) endCommand();
  phase = 'finished';
  const payload = { t: 'finished', top: leaderboard(10), depts: deptLeaderboard(6), meter: Math.round(meter) };
  for (const p of players.values()) send(p.ws, payload);
  for (const ws of spectators) send(ws, payload);
}
function resetGame() {
  for (const p of players.values()) {
    p.score = 0; p.streak = 0; p.bestStreak = 0; p.correctCmds = 0; p.wrongPresses = 0;
    p.holding = false;
  }
  command = null;
  meter = 30;
  phase = 'playing';
  startedAt = Date.now();
  nextCommandAt = Date.now() + 800;
  broadcastSummary();
}

// ---------- Vong lap game ----------
setInterval(() => {
  if (phase !== 'playing') return;
  const now = Date.now();
  if ((now - startedAt) / 1000 >= GAME_SEC) { finishGame(); return; }
  if (command && now >= command.endsAt) endCommand();
  if (!command && now >= nextCommandAt) startCommand();
}, 100);
setInterval(scoreTick, 200);
setInterval(broadcastPose, 100);
setInterval(broadcastSummary, 1000);

// ---------- HTTP + WebSocket ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, phase, players: players.size, command: command ? command.label : null, meter: Math.round(meter) }));
  }
  if (url.pathname === '/api/summary') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(summary(true)));
  }
  if (url.pathname.startsWith('/admin/')) {
    if (!ADMIN_TOKEN || req.headers['x-admin-token'] !== ADMIN_TOKEN) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'ADMIN_TOKEN chua dat hoac sai' }));
    }
    const action = url.pathname.split('/')[2];
    if (action === 'start') { phase = 'playing'; startedAt = Date.now(); nextCommandAt = Date.now() + 800; }
    else if (action === 'pause') phase = 'paused';
    else if (action === 'reset') resetGame();
    else if (action === 'finish') finishGame();
    else if (action === 'export') {
      const rows = [['name', 'dept', 'limb', 'score', 'bestStreak', 'correctCmds', 'wrongPresses'],
        ...[...players.values()].sort((a, b) => b.score - a.score)
          .map(p => [p.name, p.dept, LIMB_BY_ID[p.limb].name, p.score, p.bestStreak, p.correctCmds, p.wrongPresses])];
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="nguoi-khong-lo-results.csv"' });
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
      send(ws, summary(true));
      if (command) send(ws, { t: 'command', ...commandView() });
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
      player.holding = false;
      send(ws, {
        t: 'joined', id: player.id, token: player.token, name: player.name, dept: player.dept,
        limb: limbView(player.limb), score: player.score, streak: player.streak,
        phase, gameSec: GAME_SEC, command: commandView(),
      });
      send(ws, summary(false));
      return;
    }
    if (!player) return;
    player.msgWindow = player.msgWindow.filter(ts => now - ts < 1000);
    if (player.msgWindow.length >= 30) return;
    player.msgWindow.push(now);

    if (msg.t === 'press') {
      const down = !!msg.down;
      if (down && !player.holding) {
        player.holding = true;
        if (command && phase === 'playing') {
          if (!player.firstPressAt) player.firstPressAt = now;
          if (command.kind === 'freeze' || !command.targets.includes(player.limb)) player.wrongPresses++;
        }
      } else if (!down) {
        player.holding = false;
      }
    }
    else if (msg.t === 'ping') send(ws, { t: 'pong', ts: msg.ts });
  });

  ws.on('close', () => {
    if (spectating) spectators.delete(ws);
    if (player && player.ws === ws) { player.ws = null; player.holding = false; }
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
  console.log(`Nguoi Khong Lo: http://localhost:${PORT} (stage: /stage.html, bots=${DEMO_BOTS})`);
});
