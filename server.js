'use strict';
/*
 * Mosaic Rush — server authoritative.
 * Nguyen tac scale 500-1000 nguoi:
 *  - Client chi gui huong lai (input), server tinh vi tri / cham manh / cham diem.
 *  - Snapshot 10Hz chi gui thuc the trong ban kinh quan tam (interest management),
 *    khong broadcast toan bo 1000 xe cho tung nguoi.
 *  - Bang xep hang + tien do tranh gui 1Hz dang tom tat.
 *  - Dap an dung khong bao gio gui xuong client truoc khi tra loi.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || 3000);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
let COLS = Number(process.env.MOSAIC_COLS || 40);
let ROWS = Number(process.env.MOSAIC_ROWS || 25);
let TOTAL_TILES = COLS * ROWS;
// Tranh tu co gian theo so nguoi: ~10 manh/nguoi de van keo dai 10-14 phut
// du 500 hay 1000 nguoi cung choi (1000 nguoi tra loi dung rat nhanh,
// tranh co dinh 1000 manh se xong trong chua day 1 phut).
const TILES_PER_PLAYER = Number(process.env.TILES_PER_PLAYER || 10);
const DEMO_BOTS = Number(process.env.DEMO_BOTS || 0);

const WORLD = { w: 2400, h: 1600 }; // tu mo rong theo so nguoi khi MC bat dau
const SPEED = 280;                 // px/giay
const TICK_MS = 50;                // 20Hz physics
const SNAPSHOT_MS = 125;           // 8Hz gui vi tri (client noi suy cho muot)
const SUMMARY_MS = 1000;           // 1Hz bang xep hang / tranh
const INTEREST_RADIUS = 780;      // chi thay xe/manh gan minh
const PICK_RADIUS = 52;
const QUESTION_MS = 20000;
const WRONG_COOLDOWN_MS = 3000;

const QUESTIONS = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'questions.json'), 'utf8'));
const CATEGORIES = {
  'Bán lẻ': { color: '#ff7a1a', icon: '🛍' },
  'Đồng đội': { color: '#22c55e', icon: '🤝' },
  'Logic': { color: '#38bdf8', icon: '🧩' },
  'YEP': { color: '#facc15', icon: '🎉' },
};
const CATEGORY_LIST = Object.keys(CATEGORIES);
const CAR_COLORS = ['#ff5a5a', '#ffb020', '#22c55e', '#38bdf8', '#a78bfa', '#f472b6', '#2dd4bf', '#facc15'];

// ---------- Trang thai game ----------
let phase = process.env.EVENT_LOBBY === '1' ? 'lobby' : 'playing'; // lobby | playing | paused | finished
let startedAt = Date.now();
const players = new Map();   // id -> player
const byToken = new Map();   // token -> id
const pieces = new Map();    // id -> piece
let pieceSeq = 0;
let playerSeq = 0;

// Tranh chung: moi o co mau dich (hinh binh minh san), thu tu mo ngau nhien.
function tileColor(col, row) {
  const x = col / COLS, y = row / ROWS;
  const sun = Math.hypot((x - 0.5) * 1.35, y - 0.64);
  if (sun < 0.13) return '#ffe45e';
  if (sun < 0.19) return '#ffb020';
  if (sun < 0.26) return '#ff7a1a';
  if (y > 0.82) return (col + row) % 2 ? '#14532d' : '#15803d';
  if (y > 0.72) return '#0d9488';
  // Bau troi binh minh: xanh dam tren cao -> tim -> cam gan chan troi
  const stops = [[0, [30, 58, 138]], [0.35, [109, 40, 217]], [0.55, [219, 39, 119]], [0.72, [249, 115, 22]]];
  for (let i = 1; i < stops.length; i++) {
    if (y <= stops[i][0]) {
      const [y0, c0] = stops[i - 1], [y1, c1] = stops[i];
      const t = (y - y0) / (y1 - y0);
      const c = c0.map((v, k) => Math.round(v + (c1[k] - v) * t));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  return '#f97316';
}
let tiles = [];
let tileOrder = [];
let filledCount = 0;
let recentTiles = []; // {i,color,name} de client/stage cap nhat delta

function resetMural() {
  tiles = [];
  for (let row = 0; row < ROWS; row++)
    for (let col = 0; col < COLS; col++)
      tiles.push({ i: row * COLS + col, color: tileColor(col, row), filled: false, by: null });
  tileOrder = tiles.map(t => t.i);
  for (let i = tileOrder.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tileOrder[i], tileOrder[j]] = [tileOrder[j], tileOrder[i]];
  }
  filledCount = 0;
  recentTiles = [];
}
resetMural();

function randPos(margin = 90) {
  return {
    x: margin + Math.random() * (WORLD.w - margin * 2),
    y: margin + Math.random() * (WORLD.h - margin * 2),
  };
}
function targetPieces() {
  const humans = [...players.values()].filter(p => !p.isBot).length;
  // Du manh de 1000 nguoi khong tranh nhau 1 cho, nhung khong spam ban do.
  return Math.min(260, Math.max(90, Math.round(humans * 0.45) + 40));
}
function spawnPiece() {
  const q = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
  const pos = randPos(70);
  const id = ++pieceSeq;
  pieces.set(id, { id, x: pos.x, y: pos.y, category: q.category, state: 'free', reservedBy: null });
}
function maintainPieces() {
  let free = 0;
  for (const p of pieces.values()) if (p.state === 'free') free++;
  const target = targetPieces();
  while (free < target) { spawnPiece(); free++; }
}
maintainPieces();

function cleanText(s, max) {
  return String(s || '').replace(/[<>&"']/g, '').trim().slice(0, max);
}
function makePlayer(name, dept, color, isBot = false) {
  const id = ++playerSeq;
  const pos = randPos(160);
  const player = {
    id, name: cleanText(name, 24) || `Người chơi ${id}`,
    dept: cleanText(dept, 32) || 'Khách mời',
    color: CAR_COLORS.includes(color) ? color : CAR_COLORS[id % CAR_COLORS.length],
    x: pos.x, y: pos.y, angle: -Math.PI / 2, input: { x: 0, y: 0 },
    score: 0, correct: 0, wrong: 0, streak: 0, bestStreak: 0,
    busyPieceId: null, question: null, cooldownUntil: 0,
    ws: null, isBot, knownMeta: new Set(), botAnswerAt: 0, lastMsgAt: 0, msgWindow: [],
    token: crypto.randomBytes(18).toString('hex'),
    joinedAt: Date.now(),
  };
  players.set(id, player);
  byToken.set(player.token, id);
  return player;
}

// Bot demo (chi khi DEMO_BOTS>0): lai toi manh gan nhat, tra loi sau 1-2.5s.
const BOT_NAMES = ['An', 'Bình', 'Chi', 'Dũng', 'Hà', 'Khanh', 'Linh', 'Minh', 'Ngọc', 'Phúc', 'Quân', 'Trang', 'Tuấn', 'Vy', 'Huy', 'Mai'];
for (let i = 0; i < DEMO_BOTS; i++) {
  makePlayer(`${BOT_NAMES[i % BOT_NAMES.length]} (bot)`, ['Kinh doanh', 'Marketing', 'Vận hành', 'CNTT'][i % 4], null, true);
}

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function leaderboard(limit = 10) {
  return [...players.values()]
    .sort((a, b) => b.score - a.score || b.correct - a.correct || a.joinedAt - b.joinedAt)
    .slice(0, limit)
    .map(p => ({ id: p.id, name: p.name, dept: p.dept, color: p.color, score: p.score, streak: p.streak }));
}
function deptLeaderboard(limit = 6) {
  const m = new Map();
  for (const p of players.values()) {
    const d = m.get(p.dept) || { dept: p.dept, score: 0, players: 0 };
    d.score += p.score; d.players++;
    m.set(p.dept, d);
  }
  return [...m.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}
function summary(consumeRecent = false) {
  return {
    t: 'summary', phase,
    playersOnline: [...players.values()].filter(p => p.ws || p.isBot).length,
    playersTotal: players.size,
    filled: filledCount, totalTiles: TOTAL_TILES, cols: COLS, rows: ROWS,
    top: leaderboard(10), depts: deptLeaderboard(6),
    recentTiles: consumeRecent ? recentTiles.splice(0, recentTiles.length) : [...recentTiles],
    elapsedSec: Math.floor((Date.now() - startedAt) / 1000), world: WORLD,
  };
}

function assignQuestion(player, piece) {
  // Chon cau hoi dung loai cua manh, tranh lap cau vua tra loi.
  const pool = QUESTIONS.filter(q => q.category === piece.category && q.q !== player.lastQuestion);
  const q = (pool.length ? pool : QUESTIONS)[Math.floor(Math.random() * (pool.length || QUESTIONS.length))];
  // Tron thu tu dap an o server, chi gui noi dung.
  const order = q.choices.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  player.busyPieceId = piece.id;
  player.question = {
    pieceId: piece.id, text: q.q, category: q.category,
    choices: order.map(i => q.choices[i]),
    correctChoice: order.indexOf(q.answer),
    deadline: Date.now() + QUESTION_MS,
  };
  player.lastQuestion = q.q;
  piece.state = 'reserved';
  piece.reservedBy = player.id;
  player.input = { x: 0, y: 0 };
  if (player.isBot) player.botAnswerAt = Date.now() + 1000 + Math.random() * 1500;
  send(player.ws, {
    t: 'question', category: q.category, q: q.q,
    choices: player.question.choices, deadlineMs: QUESTION_MS,
    color: (CATEGORIES[q.category] || {}).color,
  });
}
function releasePiece(player) {
  const piece = pieces.get(player.busyPieceId);
  if (piece && piece.reservedBy === player.id) { piece.state = 'free'; piece.reservedBy = null; }
  player.busyPieceId = null;
  player.question = null;
}
function answerQuestion(player, choice) {
  if (!player.question || phase !== 'playing') return;
  const piece = pieces.get(player.busyPieceId);
  const ok = choice === player.question.correctChoice;
  const category = player.question.category;
  if (ok) {
    player.score++; player.correct++; player.streak++;
    player.bestStreak = Math.max(player.bestStreak, player.streak);
    if (piece) pieces.delete(piece.id);
    let tile = null;
    if (filledCount < TOTAL_TILES) {
      tile = tiles[tileOrder[filledCount]];
      tile.filled = true; tile.by = player.name;
      filledCount++;
      recentTiles.push({ i: tile.i, color: tile.color, name: player.name, dept: player.dept });
    }
    send(player.ws, { t: 'answerResult', ok: true, score: player.score, streak: player.streak, tile: tile ? { i: tile.i, color: tile.color } : null, category });
    if (filledCount >= TOTAL_TILES) finishGame();
  } else {
    player.wrong++; player.streak = 0;
    player.cooldownUntil = Date.now() + WRONG_COOLDOWN_MS;
    send(player.ws, { t: 'answerResult', ok: false, score: player.score, cooldownMs: WRONG_COOLDOWN_MS, category });
  }
  player.busyPieceId = null;
  player.question = null;
  maintainPieces();
}
function finishGame() {
  phase = 'finished';
  const top = leaderboard(10);
  for (const p of players.values()) send(p.ws, { t: 'finished', top, depts: deptLeaderboard(6) });
  for (const ws of spectators) send(ws, { t: 'finished', top, depts: deptLeaderboard(6) });
}
function filledTiles() {
  const out = [];
  for (const t of tiles) if (t.filled) out.push({ i: t.i, color: t.color });
  return out;
}
function maybeResizeMuralForCrowd() {
  if (filledCount > 0) return false;
  const humans = [...players.values()].filter(p => !p.isBot && p.ws).length;
  if (humans < 50) return false;
  const target = Math.min(12000, Math.max(1000, humans * TILES_PER_PLAYER));
  COLS = Math.round(Math.sqrt(target * 1.6));
  ROWS = Math.ceil(target / COLS);
  TOTAL_TILES = COLS * ROWS;
  resetMural();
  // Ban do cung mo rong theo mat do: 1000 xe trong ban do nho se thanh
  // bai do xe + snapshot phinh to. Giu mat do tuong duong ~250 xe/ban do goc.
  const scale = Math.min(2.2, Math.max(1, Math.sqrt(humans / 250)));
  WORLD.w = Math.round(2400 * scale);
  WORLD.h = Math.round(1600 * scale);
  for (const pl of players.values()) { const pos = randPos(160); pl.x = pos.x; pl.y = pos.y; }
  pieces.clear();
  maintainPieces();
  return true;
}
function resetGame() {
  for (const p of players.values()) {
    p.score = 0; p.correct = 0; p.wrong = 0; p.streak = 0; p.bestStreak = 0;
    p.busyPieceId = null; p.question = null; p.cooldownUntil = 0;
    const pos = randPos(160); p.x = pos.x; p.y = pos.y;
  }
  pieces.clear();
  maybeResizeMuralForCrowd();
  resetMural();
  maintainPieces();
  phase = 'playing';
  startedAt = Date.now();
  broadcastSummary(true);
}

// ---------- Vong lap game ----------
let lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - lastTick) / 1000);
  lastTick = now;
  if (phase !== 'playing') return;

  for (const p of players.values()) {
    // Bot: lai toi manh tu do gan nhat.
    if (p.isBot && !p.question) {
      let best = null, bd = Infinity;
      for (const piece of pieces.values()) {
        if (piece.state !== 'free') continue;
        const d = (piece.x - p.x) ** 2 + (piece.y - p.y) ** 2;
        if (d < bd) { bd = d; best = piece; }
      }
      if (best) {
        const dx = best.x - p.x, dy = best.y - p.y, len = Math.hypot(dx, dy) || 1;
        p.input = { x: dx / len, y: dy / len };
      }
    }
    if (p.isBot && p.question && now >= p.botAnswerAt) {
      const correct = Math.random() < 0.78;
      answerQuestion(p, correct ? p.question.correctChoice : (p.question.correctChoice + 1) % 4);
      continue;
    }
    // Het gio cau hoi -> tha manh.
    if (p.question && now > p.question.deadline) {
      send(p.ws, { t: 'answerResult', ok: false, timeout: true, score: p.score, cooldownMs: 1000 });
      p.cooldownUntil = now + 1000; p.streak = 0;
      releasePiece(p);
    }
    if (p.question) continue; // dang tra loi thi xe dung
    const mag = Math.hypot(p.input.x, p.input.y);
    if (mag > 0.05) {
      const nx = p.input.x / Math.max(1, mag), ny = p.input.y / Math.max(1, mag);
      p.x = Math.max(36, Math.min(WORLD.w - 36, p.x + nx * SPEED * dt));
      p.y = Math.max(36, Math.min(WORLD.h - 36, p.y + ny * SPEED * dt));
      p.angle = Math.atan2(ny, nx);
    }
    // Cham manh?
    if (now >= p.cooldownUntil && (p.ws || p.isBot)) {
      for (const piece of pieces.values()) {
        if (piece.state !== 'free') continue;
        const dx = piece.x - p.x, dy = piece.y - p.y;
        if (dx * dx + dy * dy <= PICK_RADIUS * PICK_RADIUS) {
          assignQuestion(p, piece);
          break;
        }
      }
    }
  }
  maintainPieces();
}, TICK_MS);

// Snapshot theo ban kinh quan tam, dinh dang gon (mang so thay vi object)
// + luoi khong gian de khong phai quet O(n^2) khi co 1000 xe.
setInterval(() => {
  const CELL = 400;
  const grid = new Map();
  const key = (x, y) => Math.floor(x / CELL) + ':' + Math.floor(y / CELL);
  for (const p of players.values()) {
    const k = key(p.x, p.y);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(p);
  }
  const freePieces = [...pieces.values()].filter(pc => pc.state === 'free');
  const R2 = INTEREST_RADIUS * INTEREST_RADIUS;
  for (const p of players.values()) {
    if (!p.ws || p.ws.readyState !== 1) continue;
    const nearPlayers = [];
    const meta = [];
    const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL);
    const span = Math.ceil(INTEREST_RADIUS / CELL);
    for (let gx = cx - span; gx <= cx + span; gx++) {
      for (let gy = cy - span; gy <= cy + span; gy++) {
        const cell = grid.get(gx + ':' + gy);
        if (!cell) continue;
        for (const o of cell) {
          const dx = o.x - p.x, dy = o.y - p.y;
          if (dx * dx + dy * dy > R2) continue;
          nearPlayers.push([o.id, Math.round(o.x), Math.round(o.y), Math.round(o.angle * 100), o.score, o.question ? 1 : 0]);
          if (!p.knownMeta.has(o.id)) { p.knownMeta.add(o.id); meta.push([o.id, o.name, o.color]); }
        }
      }
    }
    const nearPieces = [];
    for (const piece of freePieces) {
      const dx = piece.x - p.x, dy = piece.y - p.y;
      if (dx * dx + dy * dy <= R2) {
        nearPieces.push([piece.id, Math.round(piece.x), Math.round(piece.y), CATEGORY_LIST.indexOf(piece.category)]);
      }
    }
    if (meta.length) send(p.ws, { t: 'meta', meta });
    // Snapshot nhi phan: ~10 byte/xe thay vi ~22 byte JSON.
    // [1][phase][meX u16][meY u16][meScore u16][streak u8]
    // [nPlayers u16] moi xe: id u16, x u16, y u16, goc u8, diem u16, busy u8
    // [nPieces u16] moi manh: id u16, x u16, y u16, loai u8
    const buf = Buffer.allocUnsafe(11 + nearPlayers.length * 10 + 2 + nearPieces.length * 7);
    let o = 0;
    buf[o++] = 1;
    buf[o++] = phase === 'playing' ? 1 : phase === 'paused' ? 2 : phase === 'finished' ? 3 : 0;
    buf.writeUInt16LE(Math.round(p.x), o); o += 2;
    buf.writeUInt16LE(Math.round(p.y), o); o += 2;
    buf.writeUInt16LE(Math.min(65535, p.score), o); o += 2;
    buf[o++] = Math.min(255, p.streak);
    buf.writeUInt16LE(nearPlayers.length, o); o += 2;
    for (const [id, x, y, a100, score, busy] of nearPlayers) {
      buf.writeUInt16LE(id % 65536, o); o += 2;
      buf.writeUInt16LE(x, o); o += 2;
      buf.writeUInt16LE(y, o); o += 2;
      buf[o++] = Math.round(((a100 / 100) + Math.PI) / (2 * Math.PI) * 255) & 255;
      buf.writeUInt16LE(Math.min(65535, score), o); o += 2;
      buf[o++] = busy;
    }
    buf.writeUInt16LE(nearPieces.length, o); o += 2;
    for (const [id, x, y, ci] of nearPieces) {
      buf.writeUInt16LE(id % 65536, o); o += 2;
      buf.writeUInt16LE(x, o); o += 2;
      buf.writeUInt16LE(y, o); o += 2;
      buf[o++] = ci;
    }
    if (p.ws.readyState === 1) p.ws.send(buf);
  }
}, SNAPSHOT_MS);

const spectators = new Set();
function broadcastSummary(withMural = false) {
  const s = summary(true);
  const mural = withMural ? filledTiles() : undefined;
  for (const p of players.values()) send(p.ws, mural ? { ...s, mural } : s);
  for (const ws of spectators) send(ws, mural ? { ...s, mural } : s);
}
setInterval(() => broadcastSummary(false), SUMMARY_MS);

// ---------- HTTP + WebSocket ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, phase, players: players.size, filled: filledCount, totalTiles: TOTAL_TILES }));
  }
  if (url.pathname === '/api/summary') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ...summary(), mural: filledTiles() }));
  }
  if (url.pathname.startsWith('/admin/')) {
    if (!ADMIN_TOKEN || req.headers['x-admin-token'] !== ADMIN_TOKEN) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'ADMIN_TOKEN chua dat hoac sai' }));
    }
    const action = url.pathname.split('/')[2];
    if (action === 'start') { const resized = maybeResizeMuralForCrowd(); phase = 'playing'; startedAt = Date.now(); broadcastSummary(resized); }
    else if (action === 'pause') phase = 'paused';
    else if (action === 'reset') resetGame();
    else if (action === 'export') {
      const rows = [['name', 'dept', 'score', 'correct', 'wrong', 'bestStreak'],
        ...[...players.values()].sort((a, b) => b.score - a.score).map(p => [p.name, p.dept, p.score, p.correct, p.wrong, p.bestStreak])];
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="mosaic-rush-results.csv"' });
      return res.end('\ufeff' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'));
    } else { res.writeHead(404); return res.end('{}'); }
    broadcastSummary(action === 'reset');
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
      send(ws, { ...summary(), mural: filledTiles() });
      return;
    }
    if (msg.t === 'join') {
      const existingId = msg.token && byToken.get(msg.token);
      if (existingId && players.has(existingId)) {
        player = players.get(existingId);
        if (player.ws && player.ws !== ws) try { player.ws.close(); } catch {}
        player.ws = ws;
      } else {
        player = makePlayer(msg.name, msg.dept, msg.color);
        player.ws = ws;
      }
      player.knownMeta.clear();
      send(ws, {
        t: 'joined', id: player.id, token: player.token, name: player.name, dept: player.dept,
        color: player.color, score: player.score, world: WORLD, phase,
        cols: COLS, rows: ROWS, filled: filledCount, totalTiles: TOTAL_TILES,
        mural: filledTiles(), categories: CATEGORY_LIST.map(name => ({ name, ...CATEGORIES[name] })),
      });
      send(ws, summary());
      return;
    }
    if (!player) return;
    // Chong spam: toi da 40 msg/giay/nguoi.
    player.msgWindow = player.msgWindow.filter(ts => now - ts < 1000);
    if (player.msgWindow.length >= 40) return;
    player.msgWindow.push(now);

    if (msg.t === 'input') {
      const x = Number(msg.x) || 0, y = Number(msg.y) || 0;
      const mag = Math.hypot(x, y);
      player.input = mag > 1 ? { x: x / mag, y: y / mag } : { x, y };
    } else if (msg.t === 'answer') {
      answerQuestion(player, Number(msg.choice));
    } else if (msg.t === 'ping') {
      send(ws, { t: 'pong', ts: msg.ts });
    }
  });

  ws.on('close', () => {
    if (spectating) spectators.delete(ws);
    if (player && player.ws === ws) {
      player.ws = null;
      player.input = { x: 0, y: 0 };
      if (player.question) releasePiece(player); // rot mang thi tha manh, giu diem de vao lai
    }
  });
});

// Don ket noi chet.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

server.listen(PORT, () => {
  console.log(`Mosaic Rush: http://localhost:${PORT}  (stage: /stage.html, bots=${DEMO_BOTS}, tiles=${TOTAL_TILES})`);
});
