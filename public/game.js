'use strict';
/* Renderer dung chung dien thoai + LED: ban do huu co, khong o vuong, khong emoji. */
const IMG = {};
for (const n of ['ground', 'castle', 'soldier', 'explosion', 'trees', 'mountain', 'tower', 'tent']) {
  IMG[n] = new Image();
  IMG[n].src = 'assets/' + n + (n === 'ground' ? '.jpg' : '.png');
}
const NATION_COLORS = ['#E8772E', '#BFD93C', '#62C23A', '#2BAA5E', '#22A6E6', '#3C66E0', '#7D5CE0', '#B25AD6', '#DE40B5', '#EB4C88'];
const colorOf = table => table ? NATION_COLORS[(table - 1) % 10] : '#8a8378';
function hueOf(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx === mn) return 0;
  const d = mx - mn; let h;
  if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
  return Math.round(h * 60);
}
const _tintCache = {};
function tinted(ctx, img, x, y, w, h, color, baseHue) {
  if (!img.complete || !img.naturalWidth) return;
  const rot = ((hueOf(color) - baseHue) % 360 + 360) % 360;
  if (rot <= 12 || rot >= 348) { ctx.drawImage(img, x, y, w, h); return; }
  const key = img.src + '|' + color;
  let c = _tintCache[key];
  if (!c) {
    c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.filter = `hue-rotate(${rot}deg) saturate(1.15)`;
    g.drawImage(img, 0, 0);
    _tintCache[key] = c;
  }
  ctx.drawImage(c, x, y, w, h);
}
function seeded(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

/* view: {cx, cy, scale} tam ban do (0..1) va ty le phong; myTable de lam noi bat */
function drawWorld(ctx, W, H, map, state, view, myTable, drag, now) {
  ctx.clearRect(0, 0, W, H);
  const worldW = Math.max(W, H / 0.72) * view.scale, worldH = worldW * 0.72;
  const ox = W / 2 - view.cx * worldW, oy = H / 2 - view.cy * worldH;
  const px = nx => ox + nx * worldW, py = ny => oy + ny * worldH;
  const cell = worldW / 16;
  if (IMG.ground.complete && IMG.ground.naturalWidth) {
    const s = Math.max(worldW / IMG.ground.naturalWidth, worldH / IMG.ground.naturalHeight) * 1.05;
    ctx.drawImage(IMG.ground, ox + (worldW - IMG.ground.naturalWidth * s) / 2,
      oy + (worldH - IMG.ground.naturalHeight * s) / 2,
      IMG.ground.naturalWidth * s, IMG.ground.naturalHeight * s);
  } else { ctx.fillStyle = '#8a6f4d'; ctx.fillRect(0, 0, W, H); }
  if (!map || !state) return { px, py, cell };
  const nodePos = i => [px(map.nodes[i][0] / 1000), py(map.nodes[i][1] / 1000)];
  // duong noi thap
  ctx.lineCap = 'round';
  for (const [a, b] of map.edges) {
    const [x1, y1] = nodePos(a), [x2, y2] = nodePos(b);
    ctx.strokeStyle = 'rgba(226,204,160,.5)'; ctx.lineWidth = Math.max(3, cell * 0.09);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,96,64,.55)'; ctx.lineWidth = Math.max(1.2, cell * 0.028);
    ctx.setLineDash([cell * 0.14, cell * 0.12]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.setLineDash([]);
  }
  // vet lanh tho mem
  for (let i = 0; i < map.nodes.length; i++) {
    const [owner, , capitalOf] = state.nodes[i];
    if (!owner) continue;
    const [x, y] = nodePos(i);
    const r = cell * (capitalOf ? 0.95 : 0.68);
    const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
    g.addColorStop(0, colorOf(owner) + '55'); g.addColorStop(1, colorOf(owner) + '00');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.72, 0, 0, Math.PI * 2); ctx.fill();
  }
  // dia hinh
  for (let i = 0; i < map.nodes.length; i++) {
    const terrain = map.nodes[i][2];
    const [x, y] = nodePos(i);
    if (x < -cell || x > W + cell || y < -cell || y > H + cell) continue;
    const jx = (seeded(i * 3 + 1) - 0.5) * cell * 0.5, jy = (seeded(i * 3 + 2) - 0.5) * cell * 0.34;
    if (terrain === 'f') {
      const w = cell * 0.72;
      if (IMG.trees.complete) ctx.drawImage(IMG.trees, x - w / 2 + jx, y - w * 0.82 + jy, w, w * 1.16);
    } else if (terrain === 'm') {
      const w = cell * 0.8;
      if (IMG.mountain.complete) ctx.drawImage(IMG.mountain, x - w / 2 + jx, y - w * 0.5 + jy, w, w * 0.72);
    } else if (terrain === 'r') {
      ctx.fillStyle = 'rgba(64,140,190,.5)';
      ctx.beginPath(); ctx.ellipse(x + jx, y + jy, cell * 0.34, cell * 0.16, 0.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  // thap + thanh
  for (let i = 0; i < map.nodes.length; i++) {
    const [owner, troops, capitalOf] = state.nodes[i];
    const [x, y] = nodePos(i);
    if (x < -cell * 1.4 || x > W + cell * 1.4 || y < -cell * 1.4 || y > H + cell * 1.4) continue;
    const col = colorOf(owner);
    ctx.fillStyle = 'rgba(0,0,0,.32)';
    ctx.beginPath(); ctx.ellipse(x, y + cell * 0.3, cell * (capitalOf ? 0.55 : 0.3), cell * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    if (capitalOf) {
      const w = cell * 1.42;
      if (IMG.castle.complete && IMG.castle.naturalWidth) {
        const h = w * IMG.castle.naturalHeight / IMG.castle.naturalWidth;
        tinted(ctx, IMG.castle, x - w / 2, y - h * 0.72, w, h, col, 212);
      }
      if (owner === myTable) {
        ctx.strokeStyle = 'rgba(255,200,61,' + (0.65 + Math.sin(now / 240) * 0.3) + ')';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(x, y + cell * 0.18, cell * 0.62, cell * 0.34, 0, 0, Math.PI * 2); ctx.stroke();
      }
      const garrison = Math.max(6, Math.min(18, Math.round(troops / 5)));
      for (let sIdx = 0; sIdx < garrison; sIdx++) {
        const row = Math.floor(sIdx / 6), cIdx = sIdx % 6, sw = cell * 0.17;
        tinted(ctx, IMG.soldier, x + (cIdx - 2.5) * cell * 0.155 - sw / 2,
          y + cell * (0.3 + row * 0.16) + Math.sin(now / 160 + sIdx * 1.5 + i) * 2 - sw * 1.32,
          sw, sw * 1.32, col, 212);
      }
    } else {
      const img = owner ? IMG.tower : IMG.tent;
      const w = cell * 0.58;
      if (img.complete && img.naturalWidth) {
        const h = w * img.naturalHeight / img.naturalWidth;
        if (owner) tinted(ctx, img, x - w / 2, y - h * 0.78, w, h, col, 0);
        else { ctx.save(); ctx.filter = 'grayscale(.55) brightness(.92)'; ctx.drawImage(img, x - w / 2, y - h * 0.78, w, h); ctx.restore(); }
      }
      if (owner) {
        const guards = Math.max(3, Math.min(8, Math.round(troops / 7)));
        for (let sIdx = 0; sIdx < guards; sIdx++) {
          const sw = cell * 0.15;
          tinted(ctx, IMG.soldier, x + (sIdx - (guards - 1) / 2) * cell * 0.15 - sw / 2,
            y + cell * 0.22 + Math.sin(now / 170 + sIdx * 1.7 + i) * 2 - sw * 1.32,
            sw, sw * 1.32, col, 212);
        }
      }
    }
    // the so quan
    const label = String(troops);
    ctx.font = `900 ${Math.max(12, cell * 0.21)}px system-ui`;
    const tw = ctx.measureText(label).width + 13;
    const tx = x - tw / 2, ty = y - cell * (capitalOf ? 0.78 : 0.62);
    ctx.fillStyle = owner ? '#f3e5c3' : 'rgba(30,26,22,.82)';
    ctx.strokeStyle = owner ? col : 'rgba(255,255,255,.35)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(tx, ty, tw, cell * 0.3, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = owner ? '#2a1d10' : '#e8e2d4';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x, ty + cell * 0.155);
    if (capitalOf) {
      ctx.font = `900 ${Math.max(11, cell * 0.18)}px system-ui`;
      const bl = 'B' + capitalOf;
      const bw = ctx.measureText(bl).width + 11;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.roundRect(x + cell * 0.3, ty, bw, cell * 0.28, 6); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(bl, x + cell * 0.3 + bw / 2, ty + cell * 0.145);
    }
  }
  // quan dang hanh quan
  for (const [owner, from, to, troops, startAt, durMs] of state.armies) {
    const t = Math.min(1, Math.max(0, (now - startAt) / durMs));
    const [x1, y1] = nodePos(from), [x2, y2] = nodePos(to);
    const cxp = x1 + (x2 - x1) * t, cyp = y1 + (y2 - y1) * t;
    const count = Math.max(4, Math.min(16, Math.round(troops / 3)));
    for (let sIdx = 0; sIdx < count; sIdx++) {
      const back = sIdx * 0.028;
      const tt = Math.max(0, t - back);
      const sx = x1 + (x2 - x1) * tt + Math.sin(sIdx * 2.4) * cell * 0.07;
      const sy = y1 + (y2 - y1) * tt + Math.cos(sIdx * 2.1) * cell * 0.05 + Math.sin(now / 120 + sIdx) * 2;
      const sw = cell * 0.18;
      tinted(ctx, IMG.soldier, sx - sw / 2, sy - sw * 1.32, sw, sw * 1.32, colorOf(owner), 212);
    }
    ctx.font = `900 ${Math.max(11, cell * 0.19)}px system-ui`;
    const label = String(troops);
    const tw = ctx.measureText(label).width + 11;
    ctx.fillStyle = colorOf(owner);
    ctx.beginPath(); ctx.roundRect(cxp - tw / 2, cyp - cell * 0.52, tw, cell * 0.27, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, cxp, cyp - cell * 0.385);
  }
  // su kien chiem / day lui / xoa so
  for (const [node, kind, table, at] of state.events) {
    const age = (now - at) / 2600;
    if (age < 0 || age > 1) continue;
    const [x, y] = nodePos(node);
    if (kind === 'capture' || kind === 'fallen') {
      const ew = cell * (kind === 'fallen' ? 1.7 : 1.05) * (0.7 + age * 0.6);
      ctx.save(); ctx.globalAlpha = 1 - age * 0.75;
      if (IMG.explosion.complete) ctx.drawImage(IMG.explosion, x - ew / 2, y - ew / 2, ew, ew * 0.93);
      ctx.restore();
    }
    const text = kind === 'capture' ? 'CHIẾM!' : kind === 'fallen' ? 'B' + table + ' BỊ XÓA SỔ' : 'ĐẨY LUI';
    ctx.font = `900 ${Math.max(15, cell * 0.3)}px system-ui`;
    ctx.save();
    ctx.globalAlpha = 1 - age;
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,12,4,.9)';
    const ty = y - cell * (0.95 + age * 0.55);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeText(text, x, ty);
    ctx.fillStyle = kind === 'repel' ? '#9fd8ff' : '#ffc83d';
    ctx.fillText(text, x, ty);
    ctx.restore();
  }
  if (state.storm) {
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.72);
    vg.addColorStop(0, 'rgba(120,10,10,0)');
    vg.addColorStop(1, 'rgba(120,10,10,' + (0.34 + Math.sin(now / 300) * 0.08) + ')');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }
  // duong keo xuat quan
  if (drag && drag.from !== null && drag.x !== undefined) {
    const [x1, y1] = nodePos(drag.from);
    ctx.strokeStyle = 'rgba(255,200,61,.95)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(drag.x, drag.y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffc83d';
    ctx.beginPath(); ctx.arc(drag.x, drag.y, 11, 0, Math.PI * 2); ctx.fill();
  }
  return { px, py, cell, nodePos };
}
