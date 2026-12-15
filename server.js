'use strict';
/*
 * Cho Phien Khong Tien — server authoritative.
 * Y tuong goc cho YEP 500-1000 nguoi:
 *  Game khong nam tren man hinh dien thoai, game nam trong hoi truong.
 *  Moi nguoi nhan 4 the hang + 1 danh sach mua sam bi mat (combo 3 mon).
 *  Muon du combo thi phai dung day, di tim nguoi that, mac ca va trao doi
 *  bang ma 4 so tren dien thoai cua nhau. Du combo thi "chot don" lay diem.
 *  Bang gia tren san khau nhay theo thi truong: nganh hang nong gia tang,
 *  khach vang bi an minh giua dam dong, tin don lam gia bien dong.
 *  Ai nhieu diem nhat thang, phong ban giao dich tot nhat cung co giai.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || 3000);
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const DEMO_BOTS = Number(process.env.DEMO_BOTS || 0);
const GAME_SEC = Number(process.env.GAME_SEC || 600); // phien cho 10 phut
const HAND_SIZE = 4;
const OFFER_TTL_MS = 30000;

const CATEGORIES = {
  'Công nghệ': { color: '#38bdf8', icon: '📱' },
  'Điện máy': { color: '#f97316', icon: '🧺' },
  'Gia dụng': { color: '#22c55e', icon: '🏠' },
  'Làm đẹp': { color: '#f472b6', icon: '💄' },
};
// value = gia co ban (diem), weight = do hiem (thap = hiem)
const ITEMS = [
  { id: 'phone', name: 'Điện thoại', icon: '📱', cat: 'Công nghệ', value: 60, weight: 5 },
  { id: 'earbuds', name: 'Tai nghe', icon: '🎧', cat: 'Công nghệ', value: 35, weight: 9 },
  { id: 'watch', name: 'Đồng hồ thông minh', icon: '⌚', cat: 'Công nghệ', value: 45, weight: 7 },
  { id: 'speaker', name: 'Loa bluetooth', icon: '🔊', cat: 'Công nghệ', value: 30, weight: 9 },
  { id: 'laptop', name: 'Laptop', icon: '💻', cat: 'Công nghệ', value: 90, weight: 3 },
  { id: 'fridge', name: 'Tủ lạnh mini', icon: '🧊', cat: 'Điện máy', value: 70, weight: 4 },
  { id: 'aircon', name: 'Điều hoà', icon: '❄️', cat: 'Điện máy', value: 85, weight: 3 },
  { id: 'washer', name: 'Máy giặt', icon: '🧺', cat: 'Điện máy', value: 75, weight: 4 },
  { id: 'airfryer', name: 'Nồi chiên', icon: '🍟', cat: 'Điện máy', value: 40, weight: 8 },
  { id: 'purifier', name: 'Máy lọc không khí', icon: '🌬', cat: 'Điện máy', value: 50, weight: 6 },
  { id: 'blender', name: 'Máy xay', icon: '🥤', cat: 'Gia dụng', value: 28, weight: 10 },
  { id: 'kettle', name: 'Ấm siêu tốc', icon: '🫖', cat: 'Gia dụng', value: 22, weight: 11 },
  { id: 'lamp', name: 'Đèn bàn', icon: '💡', cat: 'Gia dụng', value: 20, weight: 11 },
  { id: 'vacuum', name: 'Robot hút bụi', icon: '🤖', cat: 'Gia dụng', value: 65, weight: 4 },
  { id: 'massage', name: 'Ghế massage mini', icon: '💺', cat: 'Gia dụng', value: 80, weight: 3 },
  { id: 'dryer', name: 'Máy sấy tóc', icon: '💨', cat: 'Làm đẹp', value: 26, weight: 10 },
  { id: 'skincare', name: 'Bộ chăm sóc da', icon: '🧴', cat: 'Làm đẹp', value: 38, weight: 8 },
  { id: 'perfume', name: 'Nước hoa', icon: '🌸', cat: 'Làm đẹp', value: 55, weight: 5 },
  { id: 'lipstick', name: 'Son môi', icon: '💄', cat: 'Làm đẹp', value: 24, weight: 10 },
  { id: 'mirror', name: 'Gương trang điểm LED', icon: '🪞', cat: 'Làm đẹp', value: 42, weight: 7 },
];
const ITEM_BY_ID = Object.fromEntries(ITEMS.map(i => [i.id, i]));
const COMBOS = [
  { name: 'Combo Công Nghệ', items: ['phone', 'earbuds', 'watch'] },
  { name: 'Combo Văn Phòng', items: ['laptop', 'speaker', 'lamp'] },
  { name: 'Combo Bếp Nhà', items: ['airfryer', 'blender', 'kettle'] },
  { name: 'Combo Mát Lạnh', items: ['fridge', 'aircon', 'purifier'] },
  { name: 'Combo Giặt Giũ', items: ['washer', 'dryer', 'vacuum'] },
  { name: 'Combo Làm Đẹp', items: ['skincare', 'perfume', 'lipstick'] },
  { name: 'Combo Thư Giãn', items: ['massage', 'speaker', 'mirror'] },
  { name: 'Combo Tân Gia', items: ['fridge', 'washer', 'lamp'] },
  { name: 'Combo Sống Ảo', items: ['phone', 'mirror', 'perfume'] },
  { name: 'Combo Khởi Nghiệp', items: ['laptop', 'phone', 'kettle'] },
];

let phase = process.env.EVENT_LOBBY === '1' ? 'lobby' : 'playing';
let startedAt = Date.now();
const players = new Map();
const byToken = new Map();
const byCode = new Map();
const offers = new Map();
let playerSeq = 0, cardSeq = 0, offerSeq = 0;
const spectators = new Set();
let recentTrades = [];
let recentCombos = [];

// Thi truong: he so gia tung nganh, bien dong theo su kien + giao dich that.
const market = {};
for (const cat of Object.keys(CATEGORIES)) market[cat] = 1;
let hotCat = null, hotUntil = 0, nextEventAt = Date.now() + 60000;
let goldenId = null, goldenUntil = 0, nextGoldenAt = Date.now() + 90000;
let lastEvent = '';

function cleanText(s, max) {
  return String(s || '').replace(/[<>&"']/g, '').trim().slice(0, max);
}
function drawItem() {
  const total = ITEMS.reduce((s, i) => s + i.weight, 0);
  let r = Math.random() * total;
  for (const item of ITEMS) { r -= item.weight; if (r <= 0) return item; }
  return ITEMS[0];
}
function drawCard() {
  const item = drawItem();
  return { cardId: ++cardSeq, itemId: item.id };
}
function pickCombo(hand) {
  // Uu tien combo da co san dung 1 mon: nguoi choi thay tien do ngay,
  // con 2 mon phai di doi. Khong co thi chap nhan 0 mon, khong bao gio 2+.
  const owned = new Set(hand.map(c => c.itemId));
  let fallback = null;
  for (let tries = 0; tries < 30; tries++) {
    const combo = COMBOS[Math.floor(Math.random() * COMBOS.length)];
    const have = combo.items.filter(id => owned.has(id)).length;
    if (have === 1) return combo;
    if (have === 0 && !fallback) fallback = combo;
  }
  return fallback || COMBOS[Math.floor(Math.random() * COMBOS.length)];
}
function makeCode() {
  for (let i = 0; i < 200; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!byCode.has(code)) return code;
  }
  return String(10000 + playerSeq);
}
function makePlayer(name, dept, isBot = false) {
  const id = ++playerSeq;
  const hand = Array.from({ length: HAND_SIZE }, drawCard);
  const player = {
    id,
    name: cleanText(name, 24) || `Người chơi ${id}`,
    dept: cleanText(dept, 32) || 'Khách mời',
    code: makeCode(),
    hand, combo: pickCombo(hand),
    score: 0, trades: 0, combosDone: 0,
    ws: null, isBot, msgWindow: [],
    token: crypto.randomBytes(18).toString('hex'),
    joinedAt: Date.now(),
  };
  players.set(id, player);
  byToken.set(player.token, id);
  byCode.set(player.code, id);
  return player;
}
const BOT_NAMES = ['An', 'Bình', 'Chi', 'Dũng', 'Hà', 'Khanh', 'Linh', 'Minh', 'Ngọc', 'Phúc', 'Quân', 'Trang', 'Tuấn', 'Vy', 'Huy', 'Mai', 'Sơn', 'Thảo', 'Đạt', 'Yến', 'Khoa', 'Lan', 'Nam', 'Oanh'];
for (let i = 0; i < DEMO_BOTS; i++) {
  makePlayer(`${BOT_NAMES[i % BOT_NAMES.length]} (bot)`, ['Kinh doanh', 'Marketing', 'Vận hành', 'CNTT'][i % 4], true);
}

function send(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function cardView(card) {
  const item = ITEM_BY_ID[card.itemId];
  return {
    cardId: card.cardId, itemId: item.id, name: item.name, icon: item.icon, cat: item.cat,
    price: Math.round(item.value * market[item.cat]), value: item.value,
  };
}
function comboView(p) {
  const owned = new Set(p.hand.map(c => c.itemId));
  return {
    name: p.combo.name,
    items: p.combo.items.map(id => {
      const item = ITEM_BY_ID[id];
      return { itemId: id, name: item.name, icon: item.icon, cat: item.cat, have: owned.has(id) };
    }),
    ready: p.combo.items.every(id => owned.has(id)),
    reward: comboReward(p.combo),
  };
}
function comboReward(combo) {
  const base = combo.items.reduce((s, id) => s + ITEM_BY_ID[id].value, 0);
  const hotBonus = combo.items.some(id => ITEM_BY_ID[id].cat === hotCat) ? 1.5 : 1;
  return Math.round(base * 1.6 * hotBonus);
}
function personalState(p) {
  // Khong chua truong `t`: cac payload joined/tradeResult/comboResult spread
  // object nay vao, neu co `t: 'state'` se ghi de loai tin nhan cua chung.
  return {
    code: p.code, score: p.score, trades: p.trades, combosDone: p.combosDone,
    hand: p.hand.map(cardView), combo: comboView(p),
    isGolden: goldenId === p.id && Date.now() < goldenUntil,
  };
}
function leaderboard(limit = 10) {
  return [...players.values()]
    .sort((a, b) => b.score - a.score || b.combosDone - a.combosDone || a.joinedAt - b.joinedAt)
    .slice(0, limit)
    .map(p => ({ id: p.id, name: p.name, dept: p.dept, score: p.score, combosDone: p.combosDone, trades: p.trades }));
}
function deptLeaderboard(limit = 6) {
  const m = new Map();
  for (const p of players.values()) {
    const d = m.get(p.dept) || { dept: p.dept, score: 0, players: 0, combos: 0 };
    d.score += p.score; d.players++; d.combos += p.combosDone;
    m.set(p.dept, d);
  }
  return [...m.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}
function summary() {
  const elapsed = phase === 'playing' ? (Date.now() - startedAt) / 1000 : 0;
  const golden = goldenId && Date.now() < goldenUntil ? players.get(goldenId) : null;
  return {
    t: 'summary', phase,
    remainSec: Math.max(0, Math.ceil(GAME_SEC - elapsed)),
    playersOnline: [...players.values()].filter(p => p.ws || p.isBot).length,
    market: Object.entries(market).map(([cat, mul]) => ({ cat, icon: CATEGORIES[cat].icon, color: CATEGORIES[cat].color, mul: +mul.toFixed(2), hot: cat === hotCat && Date.now() < hotUntil })),
    prices: ITEMS.map(i => ({ itemId: i.id, name: i.name, icon: i.icon, cat: i.cat, price: Math.round(i.value * market[i.cat]) }))
      .sort((a, b) => b.price - a.price),
    hotCat: Date.now() < hotUntil ? hotCat : null,
    goldenHint: golden ? golden.dept : null,
    lastEvent,
    recentTrades: recentTrades.slice(0, 6),
    recentCombos: recentCombos.slice(0, 4),
    top: leaderboard(10), depts: deptLeaderboard(6),
  };
}
function broadcastSummary() {
  // Dien thoai chi can dong ho + he so gia (~200 byte/giay); bang gia day du
  // chi gui cho man hinh san khau. Gui ban day du cho 1000 dien thoai moi giay
  // la tu ban vao chan mang hoi truong.
  const full = summary();
  const light = {
    t: 'summary', phase: full.phase, remainSec: full.remainSec,
    playersOnline: full.playersOnline, hotCat: full.hotCat,
    goldenHint: full.goldenHint,
    market: full.market.map(c => ({ cat: c.cat, mul: c.mul, hot: c.hot })),
  };
  for (const p of players.values()) send(p.ws, light);
  for (const ws of spectators) send(ws, full);
}
function broadcastEvent(text) {
  lastEvent = text;
  for (const p of players.values()) send(p.ws, { t: 'marketEvent', text });
  for (const ws of spectators) send(ws, { t: 'marketEvent', text });
  broadcastSummary();
}

// ---------- Giao dich ----------
function lookupTrader(p, code) {
  const targetId = byCode.get(String(code || '').trim());
  const target = targetId && players.get(targetId);
  if (!target || target.id === p.id) {
    send(p.ws, { t: 'trader', ok: false, reason: 'Không tìm thấy mã này — kiểm tra lại số trên điện thoại của bạn kia nhé' });
    return;
  }
  send(p.ws, {
    t: 'trader', ok: true, code: target.code, name: target.name, dept: target.dept,
    hand: target.hand.map(cardView),
    isGolden: goldenId === target.id && Date.now() < goldenUntil,
  });
}
function makeOffer(p, code, giveCardId, wantCardId) {
  if (phase !== 'playing') { send(p.ws, { t: 'offerResult', ok: false, reason: 'Phiên chợ chưa mở' }); return; }
  const targetId = byCode.get(String(code || '').trim());
  const target = targetId && players.get(targetId);
  if (!target || target.id === p.id) { send(p.ws, { t: 'offerResult', ok: false, reason: 'Không tìm thấy người này' }); return; }
  const give = p.hand.find(c => c.cardId === giveCardId);
  const want = target.hand.find(c => c.cardId === wantCardId);
  if (!give || !want) { send(p.ws, { t: 'offerResult', ok: false, reason: 'Thẻ đã đổi chủ, hãy xem lại gian hàng' }); return; }
  const offer = {
    id: ++offerSeq, fromId: p.id, toId: target.id,
    giveCardId, wantCardId, expiresAt: Date.now() + OFFER_TTL_MS,
  };
  offers.set(offer.id, offer);
  send(p.ws, { t: 'offerResult', ok: true, offerId: offer.id, targetName: target.name });
  const payload = {
    t: 'offerReceived', offerId: offer.id, fromName: p.name, fromDept: p.dept,
    give: cardView(give), want: cardView(want), expiresInMs: OFFER_TTL_MS,
  };
  send(target.ws, payload);
  if (target.isBot) {
    // Bot mac ca: doi neu mon nhan duoc thuoc combo cua bot, hoac gia tri khong lo qua.
    setTimeout(() => {
      const gain = ITEM_BY_ID[give.itemId].value - ITEM_BY_ID[want.itemId].value;
      const needsIt = target.combo.items.includes(give.itemId);
      respondOffer(target, offer.id, needsIt || gain >= -12);
    }, 700 + Math.random() * 1300);
  }
}
function respondOffer(p, offerId, accept) {
  const offer = offers.get(offerId);
  if (!offer || offer.toId !== p.id) return;
  offers.delete(offerId);
  const from = players.get(offer.fromId);
  if (!from) return;
  if (!accept || Date.now() > offer.expiresAt || phase !== 'playing') {
    send(from.ws, { t: 'tradeResult', ok: false, reason: `${p.name} đã từ chối hoặc lời mời hết hạn` });
    send(p.ws, { t: 'tradeResult', ok: false, reason: 'Đã từ chối giao dịch' });
    return;
  }
  const giveIdx = from.hand.findIndex(c => c.cardId === offer.giveCardId);
  const wantIdx = p.hand.findIndex(c => c.cardId === offer.wantCardId);
  if (giveIdx < 0 || wantIdx < 0) {
    send(from.ws, { t: 'tradeResult', ok: false, reason: 'Thẻ đã đổi chủ trước khi chốt' });
    send(p.ws, { t: 'tradeResult', ok: false, reason: 'Thẻ đã đổi chủ trước khi chốt' });
    return;
  }
  const giveCard = from.hand[giveIdx];
  const wantCard = p.hand[wantIdx];
  from.hand[giveIdx] = wantCard;
  p.hand[wantIdx] = giveCard;
  from.trades++; p.trades++;
  // Giao dich that lam gia nganh hang nhich nhe.
  for (const card of [giveCard, wantCard]) {
    const cat = ITEM_BY_ID[card.itemId].cat;
    market[cat] = Math.max(0.6, Math.min(2.6, market[cat] * 1.0002));
  }
  // Khach vang: giao dich voi nguoi dang la khach vang thi ca hai duoc thuong.
  let bonus = 0;
  if ((goldenId === from.id || goldenId === p.id) && Date.now() < goldenUntil) {
    bonus = 25;
    from.score += bonus; p.score += bonus;
  }
  const trade = {
    a: from.name, b: p.name,
    give: ITEM_BY_ID[giveCard.itemId].icon + ' ' + ITEM_BY_ID[giveCard.itemId].name,
    want: ITEM_BY_ID[wantCard.itemId].icon + ' ' + ITEM_BY_ID[wantCard.itemId].name,
    at: Date.now(),
  };
  recentTrades.unshift(trade);
  recentTrades = recentTrades.slice(0, 12);
  send(from.ws, { t: 'tradeResult', ok: true, withName: p.name, bonus, ...personalState(from) });
  send(p.ws, { t: 'tradeResult', ok: true, withName: from.name, bonus, ...personalState(p) });
}
function cashCombo(p) {
  if (phase !== 'playing') return;
  const owned = new Map(p.hand.map(c => [c.itemId, c]));
  if (!p.combo.items.every(id => owned.has(id))) {
    send(p.ws, { t: 'comboResult', ok: false, reason: 'Chưa đủ combo đâu, đi chợ tiếp nhé' });
    return;
  }
  const reward = comboReward(p.combo);
  const comboName = p.combo.name;
  const usedIds = new Set(p.combo.items.map(id => owned.get(id).cardId));
  p.hand = p.hand.filter(c => !usedIds.has(c.cardId));
  while (p.hand.length < HAND_SIZE) p.hand.push(drawCard());
  p.score += reward;
  p.combosDone++;
  p.combo = pickCombo(p.hand);
  recentCombos.unshift({ name: p.name, dept: p.dept, combo: comboName, reward, at: Date.now() });
  recentCombos = recentCombos.slice(0, 8);
  send(p.ws, { t: 'comboResult', ok: true, combo: comboName, reward, ...personalState(p) });
  // Khong broadcast toan san o day: summary 1Hz se cap nhat san khau trong 1 giay.
}
function finishGame() {
  phase = 'finished';
  const payload = { t: 'finished', top: leaderboard(10), depts: deptLeaderboard(6) };
  for (const p of players.values()) send(p.ws, payload);
  for (const ws of spectators) send(ws, payload);
}
function resetGame() {
  for (const p of players.values()) {
    p.hand = Array.from({ length: HAND_SIZE }, drawCard);
    p.combo = pickCombo(p.hand);
    p.score = 0; p.trades = 0; p.combosDone = 0;
    send(p.ws, { t: 'state', ...personalState(p) });
  }
  offers.clear();
  recentTrades = []; recentCombos = [];
  for (const cat of Object.keys(market)) market[cat] = 1;
  hotCat = null; goldenId = null; lastEvent = '';
  nextEventAt = Date.now() + 60000;
  nextGoldenAt = Date.now() + 90000;
  phase = 'playing';
  startedAt = Date.now();
  broadcastSummary();
}

// ---------- Su kien thi truong + bot ----------
setInterval(() => {
  const now = Date.now();
  if (phase !== 'playing') return;
  if ((now - startedAt) / 1000 >= GAME_SEC) { finishGame(); return; }

  if (now >= nextEventAt) {
    nextEventAt = now + 70000 + Math.random() * 40000;
    const cats = Object.keys(CATEGORIES);
    hotCat = cats[Math.floor(Math.random() * cats.length)];
    hotUntil = now + 60000;
    market[hotCat] = Math.min(2.6, market[hotCat] * (1.35 + Math.random() * 0.4));
    // Cac nganh khac ha nhiet dan ve 1.
    for (const cat of cats) if (cat !== hotCat) market[cat] += (1 - market[cat]) * 0.35;
    broadcastEvent(`🔥 ${CATEGORIES[hotCat].icon} Ngành ${hotCat} đang NÓNG — combo chứa hàng ${hotCat} thưởng ×1,5 trong 60 giây!`);
  }
  if (now >= nextGoldenAt) {
    nextGoldenAt = now + 110000 + Math.random() * 50000;
    const online = [...players.values()].filter(p => p.ws || p.isBot);
    if (online.length) {
      const golden = online[Math.floor(Math.random() * online.length)];
      goldenId = golden.id;
      goldenUntil = now + 60000;
      send(golden.ws, { t: 'golden', text: '🌟 Bạn đang là KHÁCH VÀNG trong 60 giây — ai giao dịch với bạn, cả hai đều được +25 điểm!' });
      broadcastEvent(`🌟 Một KHÁCH VÀNG bí ẩn đang ở phòng ${golden.dept} — giao dịch với họ, cả hai cùng được +25 điểm!`);
    }
  }
  // Gia ha nhiet dan ve muc co ban de thi truong khong leo thang vo han.
  for (const cat of Object.keys(market)) market[cat] += (1 - market[cat]) * 0.001;
  // Don loi moi het han
  for (const [id, offer] of offers) if (now > offer.expiresAt) offers.delete(id);

  // Bot di cho: tim nguoi co mon minh can, gui loi moi trao doi.
  for (const p of players.values()) {
    if (!p.isBot || Math.random() > 0.06) continue;
    const need = p.combo.items.filter(id => !p.hand.some(c => c.itemId === id));
    if (!need.length) { cashCombo(p); continue; }
    const targets = [...players.values()].filter(o => o.id !== p.id && (o.ws || o.isBot) &&
      o.hand.some(c => need.includes(c.itemId)));
    if (!targets.length) continue;
    const target = targets[Math.floor(Math.random() * targets.length)];
    const want = target.hand.find(c => need.includes(c.itemId));
    const givePool = p.hand.filter(c => !p.combo.items.includes(c.itemId));
    const give = (givePool.length ? givePool : p.hand)[Math.floor(Math.random() * (givePool.length || p.hand.length))];
    if (give && want) makeOffer(p, target.code, give.cardId, want.cardId);
  }
}, 1000);
setInterval(broadcastSummary, 1000);

// ---------- HTTP + WebSocket ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, phase, players: players.size, trades: recentTrades.length }));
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
      const rows = [['name', 'dept', 'score', 'combosDone', 'trades'],
        ...[...players.values()].sort((a, b) => b.score - a.score)
          .map(p => [p.name, p.dept, p.score, p.combosDone, p.trades])];
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="cho-phien-results.csv"' });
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
      send(ws, summary());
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
        phase, gameSec: GAME_SEC, ...personalState(player),
      });
      send(ws, summary());
      return;
    }
    if (!player) return;
    player.msgWindow = player.msgWindow.filter(ts => now - ts < 1000);
    if (player.msgWindow.length >= 30) return;
    player.msgWindow.push(now);

    if (msg.t === 'lookup') lookupTrader(player, msg.code);
    else if (msg.t === 'offer') makeOffer(player, msg.code, Number(msg.giveCardId), Number(msg.wantCardId));
    else if (msg.t === 'respondOffer') respondOffer(player, Number(msg.offerId), !!msg.accept);
    else if (msg.t === 'cashCombo') cashCombo(player);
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

server.listen(PORT, () => {
  console.log(`Cho Phien Khong Tien: http://localhost:${PORT} (stage: /stage.html, bots=${DEMO_BOTS})`);
});
