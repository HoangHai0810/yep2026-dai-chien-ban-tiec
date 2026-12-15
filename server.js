'use strict';
/*
 * Dai Chien Ban Tiec — server authoritative.
 * Moi ban tiec la mot QUOC GIA tren ban do chien tranh tren man hinh LED.
 * Chien tranh theo luot dong thoi, cong thuc minh bach, KHONG co xuc xac:
 *  - San xuat luong/vang, tuyen quan, xay thanh, trinh sat, ngoai giao,
 *    ra tran, thu thanh: moi nguoi mot nhiem vu, ca ban phai phan bo luc luong.
 *  - Danh ra ngoai thi thanh trong, o nha thu thi khong mo rong duoc.
 *  - Dia hinh, luong thuc, tinh than, thanh tri, lien minh va thong tin
 *    trinh sat quyet dinh thang thua bang suy luan, khong bang may rui.
 *  - Thu do that thu thi quoc gia bi xoa so. Ban tru lai cuoi cung thang;
 *    het so vong thi xep hang theo lanh tho + suc manh con lai.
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
const PLAN_SEC = Number(process.env.PLAN_SEC || 35);
const REPORT_SEC = Number(process.env.REPORT_SEC || 8);
const MAX_ROUNDS = Number(process.env.MAX_ROUNDS || 10);
const MAP_W = 16, MAP_H = 11;

const TERRAIN = {
  plain: { name: 'Đồng bằng', icon: '🌾', defense: 0, food: 5, gold: 4, attackFactor: 1 },
  forest: { name: 'Rừng', icon: '🌲', defense: 14, food: 4, gold: 5, attackFactor: 0.92 },
  river: { name: 'Sông', icon: '🌊', defense: 20, food: 7, gold: 5, attackFactor: 0.88 },
  mountain: { name: 'Núi', icon: '⛰', defense: 32, food: 3, gold: 7, attackFactor: 0.82 },
};
const MISSIONS = ['produce', 'recruit', 'attack', 'defend', 'build', 'scout', 'diplomacy'];

function hash2(x, y, seed = 2026) {
  let h = seed ^ (x * 374761393) ^ (y * 668265263);
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
const cells = [];
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
  const r = hash2(x, y);
  const terrain = r < 0.55 ? 'plain' : r < 0.73 ? 'forest' : r < 0.85 ? 'river' : 'mountain';
  cells.push({ id: y * MAP_W + x, x, y, terrain, owner: null, capitalOf: null });
}
function neighborsOf(cell) {
  const out = [];
  if (cell.x > 0) out.push(cells[cell.id - 1]);
  if (cell.x < MAP_W - 1) out.push(cells[cell.id + 1]);
  if (cell.y > 0) out.push(cells[cell.id - MAP_W]);
  if (cell.y < MAP_H - 1) out.push(cells[cell.id + MAP_W]);
  return out;
}
// Vi tri thu do: rai deu, co dinh theo seed (khong ngau nhien moi lan chay).
const capitalSpots = (() => {
  const sorted = [...cells].sort((a, b) => hash2(a.x, a.y, 777) - hash2(b.x, b.y, 777));
  const picked = [];
  for (const minDist of [4, 3, 2, 1]) {
    for (const c of sorted) {
      if (picked.length >= 140) break;
      if (picked.includes(c)) continue;
      if (picked.every(p => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) >= minDist)) picked.push(c);
    }
  }
  return picked;
})();

let phase = process.env.EVENT_LOBBY === '1' ? 'lobby' : 'planning';
let round = 1;
let phaseEndsAt = Date.now() + PLAN_SEC * 1000;
const players = new Map();
const byToken = new Map();
const nations = new Map(); // table -> nation
let playerSeq = 0;
const spectators = new Set();
let lastReport = [];
let lastBattles = [];

function cleanText(s, max) {
  return String(s || '').replace(/[<>&"']/g, '').trim().slice(0, max);
}
// Danh tinh quoc gia theo spec UI v1.0: 10 mau x 10 bieu tuong,
// cam dai mau vang/do/ngoc (mau ngu nghia) lam mau nuoc.
const NATION_COLORS = ['#E8772E','#BFD93C','#62C23A','#2BAA5E','#22A6E6',
  '#3C66E0','#7D5CE0','#B25AD6','#DE40B5','#EB4C88'];
const NATION_SYMBOLS = ['dragon','tiger','eagle','lion','wolf',
  'tower','sun','moon','crown','star'];
function nationColor(table) {
  return NATION_COLORS[(table - 1) % 10];
}
function nationSymbol(table) {
  return NATION_SYMBOLS[Math.floor((table - 1) / 10) % 10];
}
function getNation(table) {
  table = Math.max(1, Math.min(140, Math.floor(Number(table) || 1)));
  if (nations.has(table)) return nations.get(table);
  const capital = capitalSpots[(table - 1) % capitalSpots.length];
  // Neu thu do da co chu (ban vao muon trung vi tri), tim o trong gan nhat.
  let spot = capital;
  if (spot.owner !== null) {
    spot = cells.filter(c => c.owner === null)
      .sort((a, b) => (Math.abs(a.x - capital.x) + Math.abs(a.y - capital.y)) -
                      (Math.abs(b.x - capital.x) + Math.abs(b.y - capital.y)))[0] || capital;
  }
  const nation = {
    table, name: `Bàn ${table}`, color: nationColor(table), symbol: nationSymbol(table),
    capitalCell: spot.id, alive: true,
    troops: 130, food: 75, gold: 70, fort: 16, morale: 100,
    allies: new Map(), intel: new Map(), scoutedThisRound: new Set(),
    wins: 0, captures: 0,
  };
  spot.owner = table;
  spot.capitalOf = table;
  nations.set(table, nation);
  return nation;
}
function territoryOf(table) {
  return cells.filter(c => c.owner === table);
}
function nationPlayers(table) {
  return [...players.values()].filter(p => p.table === table && (p.ws || p.isBot));
}
function makePlayer(name, dept, table, isBot = false) {
  const nation = getNation(table);
  const id = ++playerSeq;
  const player = {
    id, name: cleanText(name, 24) || `Người chơi ${id}`,
    dept: cleanText(dept, 32) || 'Khách mời',
    table: nation.table, mission: 'produce', targetCell: null, allyTable: null,
    score: 0, ws: null, isBot, msgWindow: [],
    token: crypto.randomBytes(18).toString('hex'), joinedAt: Date.now(),
  };
  players.set(id, player);
  byToken.set(player.token, id);
  return player;
}
const BOT_NAMES = ['An', 'Bình', 'Chi', 'Dũng', 'Hà', 'Khanh', 'Linh', 'Minh', 'Ngọc', 'Phúc', 'Quân', 'Trang', 'Tuấn', 'Vy', 'Huy', 'Mai', 'Sơn', 'Thảo', 'Đạt', 'Yến'];
for (let t = 1; t <= DEMO_TABLES; t++) {
  for (let i = 0; i < BOTS_PER_TABLE; i++) {
    makePlayer(`${BOT_NAMES[(t + i) % BOT_NAMES.length]} (bot)`,
      ['Kinh doanh', 'Marketing', 'Vận hành', 'CNTT'][(t + i) % 4], t, true);
  }
}

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function adjacentTargets(nation) {
  const seen = new Map();
  for (const cell of territoryOf(nation.table)) {
    for (const nb of neighborsOf(cell)) {
      if (nb.owner !== nation.table && !seen.has(nb.id)) seen.set(nb.id, nb);
    }
  }
  return [...seen.values()];
}
function estimateStrength(nation, viewer) {
  // Khong trinh sat thi chi thay khoang uoc luong; trinh sat roi thay so that.
  const intel = viewer.intel.get(nation.table);
  if (intel && round - intel.round <= 2) return { exact: true, ...intel };
  const base = nation.troops + nation.fort * 2 + territoryOf(nation.table).length * 18;
  const label = base < 170 ? 'Yếu' : base < 260 ? 'Trung bình' : base < 380 ? 'Mạnh' : 'Rất mạnh';
  return { exact: false, label };
}
function defensePower(nation, cell, defenderCount = 0, scale = 1) {
  const remaining = nation._remainingTroops ?? nation.troops;
  const isCapital = cell.capitalOf === nation.table;
  const garrison = remaining * (isCapital ? 0.85 : 0.45);
  return garrison * (1 + nation.fort / 140) * (nation.morale / 100)
    + TERRAIN[cell.terrain].defense + (isCapital ? 22 : 0) + defenderCount * 13 * scale;
}
function missionCounts(nation) {
  const counts = Object.fromEntries(MISSIONS.map(m => [m, 0]));
  const targetVotes = {};
  for (const p of nationPlayers(nation.table)) {
    counts[p.mission] = (counts[p.mission] || 0) + 1;
    if (p.mission === 'attack' && p.targetCell !== null) {
      targetVotes[p.targetCell] = (targetVotes[p.targetCell] || 0) + 1;
    }
  }
  return { counts, targetVotes };
}
function forecast(nation) {
  const members = nationPlayers(nation.table);
  const { counts, targetVotes } = missionCounts(nation);
  const attackers = counts.attack || 0;
  const committed = members.length ? Math.round(nation.troops * (attackers / members.length) * 0.95) : 0;
  const supply = nation.food > 0 ? 1 : 0.72;
  const attack = Math.round(committed * 1.25 * (nation.morale / 100) * supply);
  const topTarget = Object.entries(targetVotes).sort((a, b) => b[1] - a[1])[0];
  return {
    attackers, committed, attackPower: attack,
    homeDefense: Math.round(defensePower({ ...nation, _remainingTroops: nation.troops - committed },
      cells[nation.capitalCell], counts.defend || 0, scaleFor(nation))),
    topTargetCell: topTarget ? Number(topTarget[0]) : null,
    topTargetVotes: topTarget ? topTarget[1] : 0,
  };
}
function scaleFor(nation) {
  const n = Math.max(1, nationPlayers(nation.table).length);
  return Math.max(0.65, Math.min(1.5, 10 / n));
}
function nationView(nation, viewerNation) {
  const terr = territoryOf(nation.table).length;
  const view = {
    table: nation.table, name: nation.name, color: nation.color, symbol: nation.symbol, alive: nation.alive,
    territory: terr, capitalCell: nation.capitalCell,
    players: nationPlayers(nation.table).length,
    ally: viewerNation ? (viewerNation.allies.get(nation.table) || 0) >= round : false,
  };
  if (viewerNation && viewerNation.table === nation.table) {
    Object.assign(view, {
      troops: Math.round(nation.troops), food: Math.round(nation.food),
      gold: Math.round(nation.gold), fort: Math.round(nation.fort),
      morale: Math.round(nation.morale),
    });
  } else if (viewerNation) {
    view.strength = estimateStrength(nation, viewerNation);
  }
  return view;
}
function personalState(player, includeMap = true) {
  const nation = nations.get(player.table);
  const targets = adjacentTargets(nation).map(cell => {
    const owner = cell.owner !== null ? nations.get(cell.owner) : null;
    return {
      cellId: cell.id, x: cell.x, y: cell.y, terrain: cell.terrain,
      terrainName: TERRAIN[cell.terrain].name, terrainIcon: TERRAIN[cell.terrain].icon,
      terrainDefense: TERRAIN[cell.terrain].defense,
      ownerTable: cell.owner, ownerName: owner ? owner.name : 'Đất trống',
      ownerColor: owner ? owner.color : null,
      isCapital: cell.capitalOf !== null,
      ally: owner ? (nation.allies.get(owner.table) || 0) >= round : false,
      strength: owner ? estimateStrength(owner, nation) : { exact: true, defense: 20 + TERRAIN[cell.terrain].defense },
      defense: (() => {
        if (!owner) return 20 + TERRAIN[cell.terrain].defense;
        const intel = nation.intel.get(owner.table);
        if (intel && round - intel.round <= 2) return Math.round(defensePower(owner, cell));
        return null; // chua trinh sat: thanh luc bi suong, chi hien khien uoc luong
      })(),
    };
  });
  const { counts, targetVotes } = missionCounts(nation);
  return {
    t: 'state', phase, round, maxRounds: MAX_ROUNDS,
    phaseEndsAt, serverNow: Date.now(),
    you: {
      id: player.id, name: player.name, dept: player.dept, table: player.table,
      mission: player.mission, targetCell: player.targetCell, allyTable: player.allyTable,
      score: player.score,
    },
    nation: nationView(nation, nation),
    targets, missionCounts: counts, targetVotes,
    forecast: forecast(nation),
    allies: [...nation.allies.entries()].filter(([, until]) => until >= round)
      .map(([table, until]) => ({ table, name: `Bàn ${table}`, untilRound: until })),
    report: lastReport.slice(0, 8),
    ...(includeMap ? {
      mapW: MAP_W, mapH: MAP_H,
      // Ban do nen gon: chu dia hinh + mang chu so huu/thu do de tiet kiem bang thong
      terrainStr: cells.map(c => c.terrain[0]).join(''),
      owners: cells.map(c => c.owner || 0),
      capitals: cells.map(c => c.capitalOf || 0),
      nations: [...nations.values()].map(n => [n.table, n.color, n.symbol, n.alive ? 1 : 0]),
    } : {}),
    aliveNations: [...nations.values()].filter(n => n.alive).length,
    totalNations: nations.size,
  };
}
function nationRanking(limit = 10) {
  return [...nations.values()]
    .map(n => ({
      table: n.table, name: n.name, color: n.color, symbol: n.symbol, alive: n.alive,
      territory: territoryOf(n.table).length,
      troops: Math.round(n.troops), fort: Math.round(n.fort),
      score: Math.round(territoryOf(n.table).length * 60 + n.troops + n.fort * 2 + Math.min(n.gold, 150) + Math.min(n.food, 150) + (n.alive ? 150 : 0)),
      players: nationPlayers(n.table).length,
    }))
    .sort((a, b) => b.score - a.score).slice(0, limit);
}
function summary(full = false) {
  const base = {
    t: 'summary', phase, round, maxRounds: MAX_ROUNDS,
    phaseEndsAt, serverNow: Date.now(),
    playersOnline: [...players.values()].filter(p => p.ws || p.isBot).length,
    aliveNations: [...nations.values()].filter(n => n.alive).length,
    totalNations: nations.size,
  };
  if (!full) return base;
  return {
    ...base, mapW: MAP_W, mapH: MAP_H,
    cells: cells.map(c => ({ id: c.id, x: c.x, y: c.y, terrain: c.terrain, owner: c.owner, capitalOf: c.capitalOf })),
    nations: [...nations.values()].map(n => nationView(n, null)),
    ranking: nationRanking(10),
    report: lastReport.slice(0, 8),
    battles: lastBattles,
    topPlayers: [...players.values()].sort((a, b) => b.score - a.score).slice(0, 8)
      .map(p => ({ name: p.name, dept: p.dept, table: p.table, score: p.score })),
  };
}
function broadcastAll() {
  const light = summary(false);
  for (const p of players.values()) send(p.ws, light);
  const full = summary(true);
  for (const ws of spectators) send(ws, full);
}
const tableStateTimers = new Map();
function sendTableState(table) {
  // Gom nhieu lenh lien tiep thanh mot lan gui de 1000 may khong nghen mang.
  if (tableStateTimers.has(table)) return;
  tableStateTimers.set(table, setTimeout(() => {
    tableStateTimers.delete(table);
    for (const p of nationPlayers(table)) if (!p.isBot) send(p.ws, personalState(p, false));
  }, 1200));
}
function sendAllStates() {
  for (const p of players.values()) if (!p.isBot && p.ws) send(p.ws, personalState(p));
}

// ---------- Bot chien thuat (quyet dinh theo tinh hinh, khong xuc xac chien dau) ----------
function botDecide(nation) {
  const members = nationPlayers(nation.table).filter(p => p.isBot);
  if (!members.length || !nation.alive) return;
  const targets = adjacentTargets(nation)
    .filter(c => !(c.owner !== null && (nation.allies.get(c.owner) || 0) >= round));
  const scored = targets.map(cell => {
    const owner = cell.owner !== null ? nations.get(cell.owner) : null;
    const def = owner ? defensePower(owner, cell) : 20 + TERRAIN[cell.terrain].defense;
    const value = (cell.capitalOf ? 170 : 0) + TERRAIN[cell.terrain].food * 4 + TERRAIN[cell.terrain].gold * 4;
    return { cell, def, score: value - def * 0.35 };
  }).sort((a, b) => b.score - a.score);
  const best = scored[0];
  const neighborThreat = Math.max(0, ...targets
    .filter(c => c.owner !== null)
    .map(c => nations.get(c.owner).troops));
  const hungry = nation.food < nation.troops * 0.55;
  const weak = nation.troops < 85;
  const canAttack = best && nation.troops * 0.78 > best.def && !hungry;
  members.forEach((p, i) => {
    const slot = i / members.length;
    p.targetCell = best ? best.cell.id : null;
    p.allyTable = null;
    if (hungry && slot < 0.38) p.mission = 'produce';
    else if (weak && nation.gold >= 35 && slot < 0.3) p.mission = 'recruit';
    else if (canAttack && slot < 0.52) p.mission = 'attack';
    else if (neighborThreat > nation.troops * 1.15 && slot < 0.72) p.mission = 'defend';
    else if (nation.fort < 34 && slot < 0.82) p.mission = 'build';
    else if (slot < 0.9) p.mission = 'scout';
    else if (neighborThreat > nation.troops) {
      p.mission = 'diplomacy';
      const strong = targets.find(c => c.owner !== null && nations.get(c.owner).troops === neighborThreat);
      p.allyTable = strong ? strong.owner : null;
    } else p.mission = 'produce';
  });
}

// ---------- Giai quyet mot vong chien tranh ----------
function resolveRound() {
  const events = [];
  const battles = [];
  const alive = [...nations.values()].filter(n => n.alive);

  // 1) San xuat, tuyen quan, xay thanh, ngoai giao, an uong.
  for (const nation of alive) {
    const members = nationPlayers(nation.table);
    const scale = scaleFor(nation);
    const { counts } = missionCounts(nation);
    const terrCells = territoryOf(nation.table);
    const yieldFactor = terrCells.length <= 5 ? 1 : 5 / terrCells.length + 0.35;
    let foodGain = terrCells.reduce((s, c) => s + TERRAIN[c.terrain].food, 0) * yieldFactor;
    let goldGain = terrCells.reduce((s, c) => s + TERRAIN[c.terrain].gold, 0) * yieldFactor;
    if (round >= MAX_ROUNDS - 2) nation.fort = Math.max(0, nation.fort - 6); // bao cuoi tran hao thanh
    foodGain += (counts.produce || 0) * 5 * scale;
    nation.food += foodGain;
    nation.gold += goldGain;
    const recruits = Math.min(counts.recruit || 0, Math.floor(nation.gold / (6 * scale)) || 0);
    if (recruits > 0) {
      nation.troops += recruits * 9 * scale;
      nation.gold -= recruits * 6 * scale;
      nation.food -= recruits * 3 * scale;
    }
    const builders = Math.min(counts.build || 0, Math.floor(nation.gold / (5 * scale)) || 0);
    if (builders > 0) {
      nation.fort = Math.min(90, nation.fort + builders * 3.2 * scale);
      nation.gold -= builders * 5 * scale;
    }
    nation.morale = Math.min(112, nation.morale + (counts.diplomacy || 0) * 1.6 * scale);
    for (const [ally, until] of nation.allies) {
      if (until >= round) { nation.food += 4; nation.gold += 4; }
    }
    const upkeep = Math.ceil(nation.troops / 12) * (round >= MAX_ROUNDS - 1 ? 2 : 1);
    nation.food -= upkeep;
    if (nation.food < 0) {
      const desert = Math.round(nation.troops * 0.07);
      nation.troops = Math.max(12, nation.troops - desert);
      nation.morale = Math.max(45, nation.morale - 12);
      nation.food = 0;
      events.push(`🍞 ${nation.name} thiếu lương, ${desert} quân đào ngũ, tinh thần sụt giảm.`);
    } else if (nation.food > 40) {
      nation.morale = Math.min(112, nation.morale + 2);
    }
    nation._counts = counts;
    nation._scale = scale;
    nation._members = members;
  }

  // 2) Lien minh: hai ben cung bau nhau thi ky uoc 3 vong.
  const allyVotes = new Map();
  for (const nation of alive) {
    const votes = {};
    for (const p of nation._members) {
      if (p.mission === 'diplomacy' && p.allyTable && p.allyTable !== nation.table) {
        votes[p.allyTable] = (votes[p.allyTable] || 0) + 1;
      }
    }
    const top = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
    if (top) allyVotes.set(nation.table, Number(top[0]));
  }
  for (const [a, b] of allyVotes) {
    if (allyVotes.get(b) === a && nations.get(a).alive && nations.get(b).alive) {
      if ((nations.get(a).allies.get(b) || 0) < round) {
        events.push(`🤝 Bàn ${a} và Bàn ${b} ký liên minh 3 vòng.`);
      }
      nations.get(a).allies.set(b, round + 2);
      nations.get(b).allies.set(a, round + 2);
    }
  }

  // 3) Ke hoach tan cong cua tung quoc gia (dua tren trang thai dau vong).
  const attacks = [];
  for (const nation of alive) {
    const counts = nation._counts;
    const attackers = nation._members.filter(p => p.mission === 'attack' && p.targetCell !== null);
    nation._committed = 0;
    if (!attackers.length || !nation._members.length) continue;
    const votes = {};
    for (const p of attackers) votes[p.targetCell] = (votes[p.targetCell] || 0) + 1;
    const targetCellId = Number(Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0]);
    const cell = cells[targetCellId];
    if (!cell || cell.owner === nation.table) continue;
    if (cell.owner !== null && (nation.allies.get(cell.owner) || 0) >= round) {
      events.push(`🕊 ${nation.name} hủy lệnh đánh đồng minh Bàn ${cell.owner}.`);
      continue;
    }
    const committed = Math.round(nation.troops * (attackers.length / nation._members.length) * 0.95);
    nation._committed = committed;
    const supply = nation.food > 0 ? 1 : 0.72;
    const suddenDeath = round >= MAX_ROUNDS - 2 ? 1.38 : 1;
    const power = committed * 1.25 * (nation.morale / 100) * supply * TERRAIN[cell.terrain].attackFactor * suddenDeath;
    attacks.push({ nation, cell, committed, power, attackers });
  }
  for (const nation of alive) nation._remainingTroops = nation.troops - (nation._committed || 0);

  // 4) Giao tranh dong thoi, manh nhat chiem truoc khi trung muc tieu.
  attacks.sort((a, b) => b.power - a.power);
  const losses = new Map();
  const addLoss = (table, amount) => losses.set(table, (losses.get(table) || 0) + amount);
  for (const atk of attacks) {
    const { nation, cell } = atk;
    if (!nation.alive) continue;
    if (cell.owner === nation.table) continue;
    const defender = cell.owner !== null ? nations.get(cell.owner) : null;
    const defPower = defender
      ? defensePower(defender, cell, defender._counts.defend || 0, defender._scale)
      : 20 + TERRAIN[cell.terrain].defense;
    const isCapital = defender && cell.capitalOf === defender.table;
    const threshold = defPower * (isCapital ? 1.15 : 1.0);
    // Hai vong dau la thoi binh mo rong: thu do chua the that thu.
    const success = atk.power > threshold && !(isCapital && round <= 2);
    battles.push({
      fromTable: nation.table, fromCell: nation.capitalCell, toCell: cell.id,
      success, attack: Math.round(atk.power), defense: Math.round(defPower),
    });
    addLoss(nation.table, Math.min(atk.committed * 0.62, defPower * 0.36));
    if (defender) addLoss(defender.table, Math.min(defender.troops * 0.52, atk.power * 0.42));
    for (const p of atk.attackers) p.score += success ? 26 : 8;

    if (success) {
      nation.captures++;
      nation.morale = Math.min(115, nation.morale + 5);
      if (isCapital && defender.alive) {
        defender.alive = false;
        const lootFood = Math.min(60, Math.round(defender.food / 2)), lootGold = Math.min(60, Math.round(defender.gold / 2));
        nation.food += lootFood; nation.gold += lootGold;
        for (const c of territoryOf(defender.table)) {
          if (c.id !== cell.id) { c.owner = null; c.capitalOf = null; }
        }
        cell.owner = nation.table;
        cell.capitalOf = null;
        events.push(`💥 ${nation.name} hạ thủ đô ${defender.name} (công ${Math.round(atk.power)} > thủ ${Math.round(defPower)}) — ${defender.name} bị xóa sổ, thu ${lootGold} vàng, ${lootFood} lương!`);
        for (const p of atk.attackers) p.score += 60;
      } else {
        const prevOwner = defender ? defender.name : 'đất trống';
        cell.owner = nation.table;
        if (defender) defender.morale = Math.max(45, defender.morale - 6);
        events.push(`⚔️ ${nation.name} chiếm ${TERRAIN[cell.terrain].icon} ${TERRAIN[cell.terrain].name} của ${prevOwner} (công ${Math.round(atk.power)} > thủ ${Math.round(defPower)}).`);
      }
    } else {
      nation.morale = Math.max(45, nation.morale - 4);
      if (defender) {
        defender.morale = Math.min(115, defender.morale + 4);
        if (isCapital) defender.fort = Math.max(0, defender.fort - Math.max(0, atk.power - defPower) * 0.05);
        for (const p of defender._members.filter(m => m.mission === 'defend')) p.score += 24;
      }
      events.push(`🛡 ${defender ? defender.name : 'Đất trống'} đẩy lui ${nation.name} tại ${TERRAIN[cell.terrain].icon} ${TERRAIN[cell.terrain].name} (công ${Math.round(atk.power)} ≤ thủ ${Math.round(defPower)}).`);
    }
  }
  for (const [table, amount] of losses) {
    const n = nations.get(table);
    if (n) n.troops = Math.max(8, n.troops - amount);
  }

  // 5) Diem dong gop ca nhan cho cac nhiem vu hau can.
  for (const nation of alive) {
    if (!nation.alive) continue;
    for (const p of nation._members) {
      if (p.mission === 'produce' || p.mission === 'recruit' || p.mission === 'build') p.score += 12;
      else if (p.mission === 'scout') p.score += 16;
      else if (p.mission === 'diplomacy') p.score += 12;
      else if (p.mission === 'defend') p.score += 10;
    }
    nation.scoutedThisRound.clear();
  }

  lastReport = events.length ? events : ['🕊 Một vòng yên tĩnh — các quốc gia tích lương, tuyển quân và dò xét nhau.'];
  lastBattles = battles;
}

function finishGame() {
  phase = 'finished';
  const ranking = nationRanking(10);
  const payload = {
    t: 'finished', ranking,
    winner: ranking.find(n => n.alive) || ranking[0] || null,
    topPlayers: [...players.values()].sort((a, b) => b.score - a.score).slice(0, 8)
      .map(p => ({ name: p.name, dept: p.dept, table: p.table, score: p.score })),
  };
  for (const p of players.values()) send(p.ws, payload);
  for (const ws of spectators) send(ws, payload);
  broadcastAll();
}
function startPlanning() {
  phase = 'planning';
  phaseEndsAt = Date.now() + PLAN_SEC * 1000;
  for (const nation of nations.values()) if (nation.alive) botDecide(nation);
  broadcastAll();
  sendAllStates();
}
function resetGame() {
  for (const cell of cells) { cell.owner = null; cell.capitalOf = null; }
  const tables = [...nations.keys()];
  nations.clear();
  for (const table of tables) getNation(table);
  for (const p of players.values()) {
    p.score = 0; p.mission = 'produce'; p.targetCell = null; p.allyTable = null;
  }
  round = 1;
  lastReport = []; lastBattles = [];
  startPlanning();
}

setInterval(() => {
  const now = Date.now();
  if (phase === 'planning' && now >= phaseEndsAt) {
    resolveRound();
    phase = 'report';
    phaseEndsAt = now + REPORT_SEC * 1000;
    broadcastAll();
    sendAllStates();
    for (const ws of spectators) send(ws, { t: 'report', report: lastReport, battles: lastBattles });
  } else if (phase === 'report' && now >= phaseEndsAt) {
    const aliveCount = [...nations.values()].filter(n => n.alive).length;
    if (aliveCount <= 1 || round >= MAX_ROUNDS) finishGame();
    else { round++; startPlanning(); }
  }
}, 250);
setInterval(broadcastAll, 1000);

// ---------- HTTP + WebSocket ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      ok: true, phase, round, players: players.size,
      nations: nations.size, aliveNations: [...nations.values()].filter(n => n.alive).length,
    }));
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
    if (action === 'start') { round = 1; startPlanning(); }
    else if (action === 'pause') phase = 'paused';
    else if (action === 'reset') resetGame();
    else if (action === 'finish') finishGame();
    else if (action === 'export') {
      const rows = [['table', 'nation', 'alive', 'territory', 'troops', 'fort', 'score'],
        ...nationRanking(200).map(n => [n.table, n.name, n.alive, n.territory, n.troops, n.fort, n.score])];
      const playerRows = [[], ['name', 'dept', 'table', 'score'],
        ...[...players.values()].sort((a, b) => b.score - a.score).map(p => [p.name, p.dept, p.table, p.score])];
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="dai-chien-ban-tiec-results.csv"' });
      return res.end('\ufeff' + [...rows, ...playerRows]
        .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'));
    } else { res.writeHead(404); return res.end('{}'); }
    broadcastAll();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, phase, round }));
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
      return;
    }
    if (msg.t === 'join') {
      const existingId = msg.token && byToken.get(msg.token);
      if (existingId && players.has(existingId)) {
        player = players.get(existingId);
        if (player.ws && player.ws !== ws) try { player.ws.close(); } catch {}
        player.ws = ws;
      } else {
        player = makePlayer(msg.name, msg.dept, msg.table);
        player.ws = ws;
        const nation = nations.get(player.table);
        if (phase === 'planning') botDecide(nation);
      }
      send(ws, {
        t: 'joined', id: player.id, token: player.token, name: player.name,
        dept: player.dept, table: player.table, phase, round,
      });
      send(ws, personalState(player));
      return;
    }
    if (!player) return;
    player.msgWindow = player.msgWindow.filter(ts => now - ts < 1000);
    if (player.msgWindow.length >= 30) return;
    player.msgWindow.push(now);

    if (msg.t === 'order' && phase === 'planning') {
      const nation = nations.get(player.table);
      if (!nation.alive) return;
      if (MISSIONS.includes(msg.mission)) player.mission = msg.mission;
      if (msg.targetCell !== undefined) {
        const cell = cells[Number(msg.targetCell)];
        const valid = cell && adjacentTargets(nation).some(c => c.id === cell.id);
        player.targetCell = valid ? cell.id : null;
      }
      if (msg.allyTable !== undefined) {
        const ally = Number(msg.allyTable);
        player.allyTable = nations.has(ally) && ally !== player.table ? ally : null;
      }
      // Trinh sat: chot so lieu that cua muc tieu cho ca ban xem trong vong nay.
      if (player.mission === 'scout' && player.targetCell !== null) {
        const cell = cells[player.targetCell];
        if (cell.owner !== null && !nation.scoutedThisRound.has(cell.owner)) {
          const target = nations.get(cell.owner);
          nation.scoutedThisRound.add(cell.owner);
          nation.intel.set(cell.owner, {
            round, troops: Math.round(target.troops), fort: Math.round(target.fort),
            food: Math.round(target.food), gold: Math.round(target.gold),
            morale: Math.round(target.morale), territory: territoryOf(target.table).length,
          });
        }
      }
      sendTableState(player.table);
    }
    else if (msg.t === 'ping') send(ws, { t: 'pong', ts: msg.ts });
  });

  ws.on('close', () => {
    if (spectating) spectators.delete(ws);
    if (player && player.ws === ws) player.ws = null;
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

if (phase === 'planning') {
  for (const nation of nations.values()) botDecide(nation);
}
server.listen(PORT, () => {
  console.log(`Dai Chien Ban Tiec: http://localhost:${PORT} (stage: /stage.html, demoTables=${DEMO_TABLES})`);
});
