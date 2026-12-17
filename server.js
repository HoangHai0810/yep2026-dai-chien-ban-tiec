'use strict';
/*
 * Dai Chien Ban Tiec — ban thoi gian thuc (phat trien tu ban AI Studio cua Hai Anh).
 * Moi ban tiec la mot quoc gia. Keo tu thanh/thap cua minh sang thap ke ben
 * de xuat quan theo ty le 25/50/75/100%. Quan chay theo duong, den noi danh
 * theo cong thuc xac dinh, khong xuc xac. Moi nguoi chon 1 trong 4 vai:
 * luong thuc / tuyen quan / hanh quan / phong thu — ca ban phan bo luc luong.
 * Ha thu do dich thi nuoc do bi xoa so. Ban tru lai cuoi cung thang;
 * het gio thi xep hang theo so thap + quan con lai.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || 3000);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const DEMO_TABLES = Number(process.env.DEMO_TABLES || 0);
const BOTS_PER_TABLE = Number(process.env.BOTS_PER_TABLE || 8);
const MATCH_SEC = Number(process.env.MATCH_SEC || 480);
const GAME_SPEED = Number(process.env.GAME_SPEED || 1); // chi dung mo phong can bang
const MAP_W = 16, MAP_H = 11;
const ROLES = ['food', 'recruit', 'march', 'defend'];

function hash2(x, y, seed = 2026) {
  let h = seed ^ (x * 374761393) ^ (y * 668265263);
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
const nodes = [];
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
  const r = hash2(x, y);
  nodes.push({
    id: y * MAP_W + x, gx: x, gy: y,
    x: (x + 0.5 + (hash2(x, y, 11) - 0.5) * 0.42) / MAP_W,
    y: (y + 0.5 + (hash2(x, y, 23) - 0.5) * 0.42) / MAP_H,
    terrain: r < 0.55 ? 'plain' : r < 0.73 ? 'forest' : r < 0.85 ? 'river' : 'mountain',
    owner: 0, capitalOf: 0, troops: 12 + Math.floor(hash2(x, y, 37) * 16),
  });
}
const edges = [];
const edgeSet = new Set();
function addEdge(a, b) {
  const k = a < b ? a + '-' + b : b + '-' + a;
  if (edgeSet.has(k)) return;
  edgeSet.add(k); edges.push([a, b]);
}
for (const n of nodes) {
  if (n.gx < MAP_W - 1) addEdge(n.id, n.id + 1);
  if (n.gy < MAP_H - 1) addEdge(n.id, n.id + MAP_W);
  if (n.gx < MAP_W - 1 && n.gy < MAP_H - 1 && hash2(n.gx, n.gy, 51) > 0.55) addEdge(n.id, n.id + MAP_W + 1);
  if (n.gx > 0 && n.gy < MAP_H - 1 && hash2(n.gx, n.gy, 67) > 0.72) addEdge(n.id, n.id + MAP_W - 1);
}
const neighbors = nodes.map(() => []);
for (const [a, b] of edges) { neighbors[a].push(b); neighbors[b].push(a); }
const capitalSpots = (() => {
  const sorted = [...nodes].sort((a, b) => hash2(a.gx, a.gy, 777) - hash2(b.gx, b.gy, 777));
  const picked = [];
  for (const minDist of [4, 3, 2, 1]) {
    for (const c of sorted) {
      if (picked.length >= 140) break;
      if (picked.includes(c)) continue;
      if (picked.every(p => Math.abs(p.gx - c.gx) + Math.abs(p.gy - c.gy) >= minDist)) picked.push(c);
    }
  }
  return picked;
})();

const NATION_COLORS = ['#E8772E', '#BFD93C', '#62C23A', '#2BAA5E', '#22A6E6', '#3C66E0', '#7D5CE0', '#B25AD6', '#DE40B5', '#EB4C88'];
const NATION_SYMBOLS = ['dragon', 'tiger', 'eagle', 'lion', 'wolf', 'tower', 'sun', 'moon', 'crown', 'star'];
const identity = table => ({
  color: NATION_COLORS[(table - 1) % 10],
  symbol: NATION_SYMBOLS[Math.floor((table - 1) / 10) % 10],
});

let phase = process.env.EVENT_LOBBY === '1' ? 'lobby' : 'playing';
let matchEndsAt = Date.now() + MATCH_SEC * 1000 / GAME_SPEED;
let winner = null;
const players = new Map();
const byToken = new Map();
const nations = new Map();
const spectators = new Set();
let armies = [];
let events = [];
let armySeq = 0;
let playerSeq = 0;

function ensureNation(table) {
  if (nations.has(table)) return nations.get(table);
  const spot = capitalSpots[(table - 1) % capitalSpots.length];
  const n = {
    table, ...identity(table), alive: true, capital: spot.id,
    food: 60, score: 0, bot: false, lastBotAt: 0,
  };
  nations.set(table, n);
  spot.owner = table; spot.capitalOf = table; spot.troops = Math.max(spot.troops, 42);
  return n;
}
function roleCounts(table) {
  const c = { food: 0, recruit: 0, march: 0, defend: 0 };
  for (const p of players.values()) if (p.table === table && c[p.role] !== undefined) c[p.role]++;
  return c;
}
function nationStats(table) {
  let towers = 0, troops = 0;
  for (const nd of nodes) if (nd.owner === table) { towers++; troops += nd.troops; }
  for (const a of armies) if (a.owner === table) troops += a.troops;
  return { towers, troops: Math.floor(troops) };
}
function ranking() {
  return [...nations.values()].map(n => {
    const s = nationStats(n.table);
    return {
      table: n.table, color: n.color, symbol: n.symbol, alive: n.alive,
      towers: s.towers, troops: s.troops,
      score: Math.floor(n.score + s.towers * 150 + s.troops),
    };
  }).sort((a, b) => (b.alive - a.alive) || b.score - a.score);
}

function stormFactor() {
  const leftMs = matchEndsAt - Date.now();
  return leftMs < 120000 / GAME_SPEED ? 1.5 : 1;
}
function dispatch(table, fromId, toId, pct) {
  const nation = nations.get(table);
  if (!nation || !nation.alive || phase !== 'playing') return false;
  const from = nodes[fromId], to = nodes[toId];
  if (!from || !to || from.owner !== table) return false;
  if (!neighbors[fromId].includes(toId)) return false;
  const send = Math.floor(from.troops * Math.min(1, Math.max(0.1, pct)));
  if (send < 2) return false;
  from.troops -= send;
  const roles = roleCounts(table);
  const dist = Math.hypot(from.x - to.x, from.y - to.y);
  const speed = 0.045 * (1 + Math.min(roles.march, 8) * 0.04);
  armies.push({
    id: ++armySeq, owner: table, from: fromId, to: toId, troops: send,
    startAt: Date.now(), durMs: Math.max(700 / GAME_SPEED, dist / speed * 1000 / GAME_SPEED),
    atkBonus: (1 + Math.min(roles.march, 8) * 0.025) * stormFactor(),
  });
  return true;
}

function resolveArrival(a) {
  const to = nodes[a.to];
  const atk = a.troops * a.atkBonus;
  if (to.owner === a.owner) { to.troops = Math.min(160, to.troops + a.troops); return; }
  const defRoles = to.owner ? roleCounts(to.owner) : { defend: 0 };
  const terrainDef = to.terrain === 'mountain' ? 1.3 : to.terrain === 'forest' ? 1.15 : to.terrain === 'river' ? 1.1 : 1;
  const defFactor = terrainDef * (1 + Math.min(defRoles.defend, 8) * 0.03);
  const def = to.troops * defFactor;
  const attacker = nations.get(a.owner);
  if (atk > def) {
    const wasCapital = to.capitalOf;
    const prevOwner = to.owner;
    to.owner = a.owner;
    to.troops = Math.max(3, Math.floor(a.troops - def / a.atkBonus));
    if (attacker) attacker.score += wasCapital ? 800 : 25;
    events.push({ node: to.id, kind: 'capture', table: a.owner, at: Date.now() });
    if (wasCapital && prevOwner && prevOwner !== a.owner) {
      const fallen = nations.get(prevOwner);
      if (fallen) {
        fallen.alive = false;
        for (const nd of nodes) if (nd.owner === prevOwner) { nd.owner = 0; nd.troops = Math.max(4, Math.floor(nd.troops / 2)); }
        armies = armies.filter(x => x.owner !== prevOwner);
        events.push({ node: to.id, kind: 'fallen', table: prevOwner, at: Date.now() });
      }
      to.capitalOf = 0;
    }
  } else {
    to.troops = Math.max(1, Math.floor(to.troops - atk / defFactor));
    events.push({ node: to.id, kind: 'repel', table: to.owner, at: Date.now() });
  }
}

function tick() {
  if (phase !== 'playing') return;
  const now = Date.now();
  const dt = 0.2 * GAME_SPEED;
  for (const n of nations.values()) {
    if (!n.alive) continue;
    const roles = roleCounts(n.table);
    const stats = nationStats(n.table);
    n.food += dt * (0.45 + roles.food * 0.32 + stats.towers * 0.05 - stats.troops / 85 * stormFactor());
    const cap = nodes[n.capital];
    if (cap.owner === n.table) {
      cap.troops = Math.min(110 + roles.defend * 6, cap.troops + dt * (0.42 + roles.recruit * 0.26));
    }
    if (n.food < 0) {
      n.food = 0;
      for (const nd of nodes) if (nd.owner === n.table) nd.troops = Math.max(1, nd.troops - dt * 1.2);
    }
  }
  for (const nd of nodes) {
    if (nd.owner && nd.capitalOf !== nd.owner && stormFactor() === 1) nd.troops = Math.min(80, nd.troops + dt * 0.09);
  }
  const arrived = armies.filter(a => now - a.startAt >= a.durMs);
  armies = armies.filter(a => now - a.startAt < a.durMs);
  for (const a of arrived) resolveArrival(a);
  events = events.filter(e => now - e.at < 2600);
  for (const n of nations.values()) {
    if (!n.bot || !n.alive || now - n.lastBotAt < (2600 + (n.table % 7) * 420) / GAME_SPEED) continue;
    n.lastBotAt = now;
    let best = null;
    for (const nd of nodes) {
      if (nd.owner !== n.table || nd.troops < 16) continue;
      for (const nbId of neighbors[nd.id]) {
        const nb = nodes[nbId];
        if (nb.owner === n.table) continue;
        const ratio = nd.troops / Math.max(1, nb.troops);
        if (!best || ratio > best.ratio) best = { from: nd.id, to: nbId, ratio };
      }
    }
    const need = stormFactor() > 1 ? 0.85 : 1.2;
    if (best && best.ratio > need) dispatch(n.table, best.from, best.to, best.ratio > 2.4 ? 0.5 : 0.75);
  }
  const alive = [...nations.values()].filter(n => n.alive);
  if ((alive.length === 1 && nations.size > 1) || now >= matchEndsAt) finishMatch();
}
function resetMatch() {
  for (const nd of nodes) {
    nd.owner = 0; nd.capitalOf = 0;
    nd.troops = 12 + Math.floor(hash2(nd.gx, nd.gy, 37) * 16);
  }
  nations.clear();
  armies = []; events = []; winner = null;
  for (let t = 1; t <= DEMO_TABLES; t++) { const n = ensureNation(t); n.bot = true; }
  for (const pl of players.values()) { pl.score = 0; if (pl.table) ensureNation(pl.table); }
  phase = 'playing';
  matchEndsAt = Date.now() + MATCH_SEC * 1000 / GAME_SPEED;
}
function finishMatch() {
  if (phase === 'finished') return;
  phase = 'finished';
  setTimeout(() => { if (phase === 'finished') resetMatch(); }, 25000 / GAME_SPEED);
  const rank = ranking();
  winner = rank[0] || null;
  const payload = { t: 'finished', winner, ranking: rank.slice(0, 10), topPlayers: topPlayers() };
  for (const p of players.values()) send(p.ws, payload);
  for (const ws of spectators) send(ws, payload);
}
function topPlayers() {
  return [...players.values()].filter(p => !p.isBot)
    .sort((a, b) => b.score - a.score).slice(0, 8)
    .map(p => ({ name: p.name, dept: p.dept, table: p.table, score: Math.floor(p.score) }));
}
setInterval(tick, 200);

function mapPayload() {
  return {
    mapW: MAP_W, mapH: MAP_H,
    nodes: nodes.map(n => [Math.round(n.x * 1000), Math.round(n.y * 1000), n.terrain[0]]),
    edges,
  };
}
function statePayload(forTable) {
  const now = Date.now();
  const base = {
    t: 'state', phase, serverNow: now, matchEndsAt,
    nodes: nodes.map(n => [n.owner, Math.floor(n.troops), n.capitalOf]),
    armies: armies.map(a => [a.owner, a.from, a.to, a.troops, a.startAt, a.durMs]),
    events: events.map(e => [e.node, e.kind, e.table, e.at]),
    ranking: ranking().slice(0, 8),
    aliveCount: [...nations.values()].filter(n => n.alive).length, storm: stormFactor() > 1,
  };
  if (forTable) {
    const n = nations.get(forTable);
    const stats = nationStats(forTable);
    base.you = {
      table: forTable, color: n.color, symbol: n.symbol, alive: n.alive,
      capital: n.capital, food: Math.floor(n.food),
      towers: stats.towers, troops: stats.troops,
      roles: roleCounts(forTable),
      rank: ranking().findIndex(r => r.table === forTable) + 1,
    };
  }
  return base;
}
function send(ws, obj) {
  if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(obj)); } catch { /* ignore */ } }
}
setInterval(() => {
  if (phase === 'finished') return;
  for (const p of players.values()) if (p.ws) send(p.ws, statePayload(p.table));
  const spec = statePayload(0);
  for (const ws of spectators) send(ws, spec);
}, 500);

for (let t = 1; t <= DEMO_TABLES; t++) {
  const n = ensureNation(t);
  n.bot = true;
  for (let i = 0; i < BOTS_PER_TABLE; i++) {
    const id = 'bot-' + t + '-' + i;
    players.set(id, {
      id, name: 'Bot ' + t + '.' + (i + 1), dept: 'Bot', table: t,
      role: ROLES[i % ROLES.length], score: 0, ws: null, isBot: true, lastMsg: 0,
    });
  }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: true, phase, nations: nations.size, players: players.size })); }
  if (url.pathname.startsWith('/admin/')) {
    if (!ADMIN_TOKEN || req.headers['x-admin-token'] !== ADMIN_TOKEN) { res.writeHead(403); return res.end('forbidden'); }
    if (url.pathname === '/admin/start') { phase = 'playing'; matchEndsAt = Date.now() + MATCH_SEC * 1000 / GAME_SPEED; }
    if (url.pathname === '/admin/finish') finishMatch();
    if (url.pathname === '/admin/export') {
      const rows = [['table', 'towers', 'troops', 'score', 'alive']];
      for (const r of ranking()) rows.push([r.table, r.towers, r.troops, r.score, r.alive]);
      res.writeHead(200, { 'content-type': 'text/csv' });
      return res.end(rows.map(r => r.join(',')).join('\n'));
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, phase }));
  }
  const file = url.pathname === '/' ? '/index.html' : url.pathname;
  const full = path.join(__dirname, 'public', path.normalize(file));
  if (!full.startsWith(path.join(__dirname, 'public'))) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });
wss.on('connection', ws => {
  let player = null;
  let spectating = false;
  ws.on('message', raw => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const now = Date.now();
    if (msg.t === 'spectate') {
      spectating = true; spectators.add(ws);
      send(ws, { t: 'map', ...mapPayload() });
      send(ws, statePayload(0));
      return;
    }
    if (msg.t === 'join') {
      const existing = msg.token && byToken.get(msg.token);
      if (existing && players.has(existing)) {
        player = players.get(existing);
        player.ws = ws;
      } else {
        const table = Math.max(1, Math.min(140, Number(msg.table) || 1));
        ensureNation(table);
        const id = 'p' + (++playerSeq);
        player = {
          id, name: String(msg.name || 'Người chơi').slice(0, 24),
          dept: String(msg.dept || '').slice(0, 40), table,
          role: 'recruit', score: 0, ws, isBot: false, lastMsg: 0,
          token: crypto.randomBytes(12).toString('hex'),
        };
        players.set(id, player);
        byToken.set(player.token, id);
      }
      send(ws, { t: 'joined', id: player.id, token: player.token, table: player.table, role: player.role });
      send(ws, { t: 'map', ...mapPayload() });
      send(ws, statePayload(player.table));
      return;
    }
    if (!player) return;
    if (now - player.lastMsg < 90) return;
    player.lastMsg = now;
    if (msg.t === 'role' && ROLES.includes(msg.role)) {
      player.role = msg.role;
      send(ws, statePayload(player.table));
    } else if (msg.t === 'dispatch') {
      const ok = dispatch(player.table, Number(msg.from), Number(msg.to), Number(msg.pct) || 0.5);
      if (ok) player.score += 2;
      send(ws, statePayload(player.table));
    }
  });
  ws.on('close', () => {
    if (spectating) spectators.delete(ws);
    if (player && player.ws === ws) player.ws = null;
  });
});

server.listen(PORT, () => {
  console.log(`Dai Chien Ban Tiec RTS: http://localhost:${PORT} (stage: /stage.html, demoTables=${DEMO_TABLES})`);
});
