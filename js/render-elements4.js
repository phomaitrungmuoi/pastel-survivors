/* render-elements4.js — Model B: Long hồn (dragonSpirit) + hệ Thời gian — SPEC §22.2–22.3.
 * Cùng kiểu render-elements3.js: init(kit), drawGround/drawMid/drawTop, drawBullets (kim đồng hồ), drawZombie (ngưng đọng).
 * Tên state dự kiến theo SPEC: state.dragonSpirits[], state.hourglasses[], state.timeStop, player.rewind, bullets kind 'needle',
 * zombie.stopTime. Dev đổi tên thì sửa các hằng ở đầu từng hàm. Chỉ ĐỌC Game.state; không cấp phát mỗi frame. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';
  if (Game.RenderElements4) return;

  var TAU = Math.PI * 2, PI = Math.PI;
  var K, ctx, P, CFG;
  var offs = [];
  var SEGS = 10;                                   // số đốt thân rồng
  var ORANGE = '#F6B26B';

  function clamp01(u) { return u < 0 ? 0 : (u > 1 ? 1 : u); }
  function frac(v) { return v - Math.floor(v); }
  function pal(el) { return P.pal[el] || P.pal.fire; }
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function onScreen(x, y, m) {
    return x > K.camX - K.VIEW.w / 2 - m && x < K.camX + K.VIEW.w / 2 + m && y > K.camY - K.VIEW.h / 2 - m && y < K.camY + K.VIEW.h / 2 + m;
  }
  function ring2(x, y, r, col, a, w) {
    ctx.globalAlpha = a; ctx.lineCap = 'round'; circle(x, y, r); ctx.strokeStyle = P.ink; ctx.lineWidth = w + 2.5; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); ctx.globalAlpha = 1;
  }

  // ---------------- Long hồn ----------------
  // vị trí đốt theo đường uốn lượn: u ∈ [0,1] dọc đoạn s→t, lệch ngang amp·sin(2π·waves·u)
  var PX = 0, PY = 0;
  function spiritAt(o, u) {
    var dx = o.tx - o.sx, dy = o.ty - o.sy, L = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / L, ny = dx / L, off = (o.amp || 60) * Math.sin(TAU * (o.waves || 1.5) * u);
    PX = o.sx + dx * u + nx * off; PY = o.sy + dy * u + ny * off;
  }

  function segAt(o, i) {                                              // vị trí đốt i khi đang bay: theo trail[] (trail[0] = đầu), cách 2 bước; thiếu trail thì suy ra từ đường sin
    var tr = o.trail, k = i * 2;
    if (tr && tr.length) { var q = tr[k < tr.length ? k : tr.length - 1]; if (q && typeof q.x === 'number') { PX = q.x; PY = q.y; return; } }
    spiritAt(o, Math.max(0, clamp01(o.t / (o.flyTime || 0.7)) - i * 0.035));
  }

  function drawSpiritBody(o, t) {
    var dp = pal('dragon'), coil = o.coilT >= 0, i, px = 0, py = 0, r, a = 0, hx = 0, hy = 0, hdir = 0, cR = o.coilR || 150, f, rad, cx = o.x, cy = o.y;
    for (i = SEGS - 1; i >= 0; i--) {                                 // vẽ từ đuôi tới đầu để đầu nằm trên
      if (coil) {                                                      // cuộn: các đốt xoay vòng quanh tâm, thu bán kính dần về đuôi
        a = t * 4.5 - i * 0.55; r = cR * (0.88 - i * 0.065);
        px = cx + Math.cos(a) * r; py = cy + Math.sin(a) * r;
      } else { segAt(o, i); px = PX; py = PY; }
      rad = 11 - i * 0.65;
      ctx.fillStyle = i & 1 ? dp.core : dp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.3;
      circle(px, py, Math.max(3.5, rad)); ctx.fill(); ctx.stroke();
      if (!(i & 1) && i > 0) { ctx.fillStyle = ORANGE; circle(px, py - 1, Math.max(1.5, rad * 0.35)); ctx.fill(); }   // đốm lửa trên lưng
      if (i === 0) {
        hdir = coil ? a + PI / 2 : (o.dir || 0);
        hx = px; hy = py;
      }
    }
    var ch = Math.cos(hdir), sh = Math.sin(hdir), sg;                  // đầu: sừng, râu, mắt
    ctx.lineJoin = 'round';
    for (sg = -1; sg <= 1; sg += 2) {
      ctx.fillStyle = dp.core; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.2;
      ctx.beginPath(); ctx.moveTo(hx - ch * 4 - sh * sg * 6, hy - sh * 4 + ch * sg * 6);
      ctx.lineTo(hx - ch * 14 - sh * sg * 12, hy - sh * 14 + ch * sg * 12); ctx.lineTo(hx - ch * 1 - sh * sg * 9, hy - sh * 1 + ch * sg * 9); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(hx + ch * 9 - sh * sg * 3, hy + sh * 9 + ch * sg * 3);
      ctx.quadraticCurveTo(hx + ch * 20 - sh * sg * 10, hy + sh * 20 + ch * sg * 10 + Math.sin(t * 8) * 3, hx + ch * 26 - sh * sg * 8, hy + sh * 26 + ch * sg * 8);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = ORANGE; ctx.lineWidth = 1.4; ctx.stroke();
    }
    ctx.fillStyle = P.ink;
    circle(hx + ch * 5 - sh * 4.5, hy + sh * 5 + ch * 4.5, 2); ctx.fill(); circle(hx + ch * 5 + sh * 4.5, hy + sh * 5 - ch * 4.5, 2); ctx.fill();
    ctx.fillStyle = ORANGE;                                            // lửa bốc từ thân
    for (i = 0; i < 5; i++) {
      f = frac(t * 2 + i * 0.2);
      if (coil) { a = t * 4.5 - i * 1.1; r = cR * (0.88 - (i * 2) * 0.065); px = cx + Math.cos(a) * r; py = cy + Math.sin(a) * r; }
      else { segAt(o, i * 2); px = PX; py = PY; }
      ctx.globalAlpha = 0.85 * (1 - f); circle(px, py - 6 - f * 16, 4 * (1 - f) + 1); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSpiritsGround(state, t) {
    var ss = state.dragonSpirits, n = ss ? ss.length : 0, i, o, dp = pal('dragon'), f, k, cr;
    for (i = 0; i < n; i++) {
      o = ss[i];
      if (!o) continue;
      cr = o.coilR || 150;
      if (!(o.coilT >= 0)) { K.dotRing(o.tx, o.ty, cr, 0.3, 2, -t * 8); continue; }       // đang bay: vòng đích mờ
      if (!onScreen(o.x, o.y, cr + 30)) continue;
      f = o.coilTime > 0 ? clamp01(1 - o.coilT / o.coilTime) : 1;
      ctx.globalAlpha = 0.14 * (0.4 + 0.6 * f); ctx.fillStyle = dp.main; circle(o.x, o.y, cr); ctx.fill();
      ctx.globalAlpha = 1; K.dotRing(o.x, o.y, cr, 0.8, 2.4, t * 12);
      for (k = 0; k < 3; k++) K.dotRing(o.x, o.y, cr * (1 - frac(t * 0.8 + k / 3)), 0.5 * (1 - frac(t * 0.8 + k / 3)), 2, 0);    // vòng thu vào = hút
    }
    ctx.globalAlpha = 1;
  }

  // ---------------- Thời gian ----------------
  function clockFace(x, y, r, min, hr) {                        // mặt đồng hồ nhỏ: viền mực, vạch 12/3/6/9, 2 kim
    var tp = pal('time'), k, ta;
    ctx.fillStyle = tp.core; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.2; circle(x, y, r); ctx.fill(); ctx.stroke();
    ctx.lineCap = 'round'; ctx.strokeStyle = P.ink; ctx.lineWidth = Math.max(1, r * 0.1); ctx.beginPath();
    for (k = 0; k < 4; k++) { ta = k * PI / 2; ctx.moveTo(x + Math.cos(ta) * r * 0.78, y + Math.sin(ta) * r * 0.78); ctx.lineTo(x + Math.cos(ta) * r * 0.92, y + Math.sin(ta) * r * 0.92); }
    ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(hr - PI / 2) * r * 0.5, y + Math.sin(hr - PI / 2) * r * 0.5);
    ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(min - PI / 2) * r * 0.75, y + Math.sin(min - PI / 2) * r * 0.75);
    ctx.stroke();
  }

  function hourglassGlyph(x, y, s, t, a) {                     // đồng hồ cát với cát chảy
    var tp = pal('time'), fl = frac(t * 0.5);
    ctx.globalAlpha = a; ctx.lineJoin = 'round';
    ctx.fillStyle = tp.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - s, y - s * 1.5); ctx.lineTo(x + s, y - s * 1.5); ctx.quadraticCurveTo(x + s * 0.2, y - s * 0.2, x + s * 0.2, y);
    ctx.quadraticCurveTo(x + s * 0.2, y + s * 0.2, x + s, y + s * 1.5); ctx.lineTo(x - s, y + s * 1.5); ctx.quadraticCurveTo(x - s * 0.2, y + s * 0.2, x - s * 0.2, y);
    ctx.quadraticCurveTo(x - s * 0.2, y - s * 0.2, x - s, y - s * 1.5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = P.timeAccent;
    ctx.beginPath(); ctx.moveTo(x - s * 0.6 * (1 - fl), y - s * 0.4); ctx.lineTo(x + s * 0.6 * (1 - fl), y - s * 0.4); ctx.lineTo(x, y - s * 0.05); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - s * 0.8 * fl, y + s * 1.35); ctx.lineTo(x + s * 0.8 * fl, y + s * 1.35); ctx.lineTo(x, y + s * (1.35 - 0.9 * fl)); ctx.closePath(); ctx.fill();
    ctx.fillRect(x - 0.7, y, 1.4, s * 1.3);
    ctx.globalAlpha = 1;
  }

  function drawHourglasses(state, t) {
    var hs = state.hourglasses, n = hs ? hs.length : 0, i, o, f, tp = pal('time'), k, a, r1;
    for (i = 0; i < n; i++) {
      o = hs[i];
      if (!o || !onScreen(o.x, o.y, o.r + 30)) continue;
      f = clamp01(Math.min(o.life / 0.5, (o.maxLife - o.life) / 0.25 + 0.2));
      ctx.globalAlpha = 0.12 * f; ctx.fillStyle = tp.main; circle(o.x, o.y, o.r); ctx.fill();
      ctx.globalAlpha = 1; ring2(o.x, o.y, o.r, tp.main, 0.85 * f, 2.4);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.globalAlpha = 0.8 * f; ctx.beginPath();        // 12 vạch giờ quanh rìa
      for (k = 0; k < 12; k++) { a = k * TAU / 12; r1 = o.r * (k % 3 ? 0.93 : 0.86); ctx.moveTo(o.x + Math.cos(a) * r1, o.y + Math.sin(a) * r1); ctx.lineTo(o.x + Math.cos(a) * o.r * 0.99, o.y + Math.sin(a) * o.r * 0.99); }
      ctx.stroke();
      a = -t * 0.6 + i; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x + Math.cos(a) * o.r * 0.7, o.y + Math.sin(a) * o.r * 0.7);     // kim quay ngược chậm
      ctx.strokeStyle = P.timeAccent; ctx.lineWidth = 3; ctx.stroke();
      hourglassGlyph(o.x, o.y, 14, t, f);
    }
    ctx.globalAlpha = 1;
  }

  function drawRewind(state, alpha, t) {                       // tua ngược: mũi tên vòng ngược chiều kim đồng hồ + bóng người chơi dọc đường cũ
    var p = state.player, rw = p.rewind;
    if (!rw) return;
    var tp = pal('time'), x = p.prevX + (p.x - p.prevX) * alpha, y = p.prevY + (p.y - p.prevY) * alpha, path = rw.path, i, g, a, ex, ey, ta, hh, step;
    if (Array.isArray(path) && path.length) {
      var pn = rw.n > 0 && rw.n <= path.length ? rw.n : path.length;                 // path[0] = điểm rời đi … path[n-1] = vị trí 2s trước
      hh = p.size / 2; step = Math.max(1, (pn / 12) | 0);
      for (i = 0; i < pn; i += step) {
        g = path[i]; if (!g || typeof g.x !== 'number') continue;
        ctx.globalAlpha = 0.28; ctx.fillStyle = tp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.3;
        ctx.beginPath(); K.rrect(g.x - hh, g.y - hh, p.size, p.size, 3); ctx.fill(); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'round';
    a = -t * 9;                                                  // cung ngược chiều + đầu mũi tên
    ctx.beginPath(); ctx.arc(x, y, 34, a, a - 4.2, true); ctx.strokeStyle = P.ink; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = tp.main; ctx.lineWidth = 3; ctx.stroke();
    ex = x + Math.cos(a - 4.2) * 34; ey = y + Math.sin(a - 4.2) * 34; ta = a - 4.2 - PI / 2;
    ctx.beginPath(); ctx.moveTo(ex + Math.cos(ta) * 9, ey + Math.sin(ta) * 9); ctx.lineTo(ex + Math.cos(ta + 2.5) * 7, ey + Math.sin(ta + 2.5) * 7); ctx.lineTo(ex + Math.cos(ta - 2.5) * 7, ey + Math.sin(ta - 2.5) * 7); ctx.closePath();
    ctx.fillStyle = P.timeAccent; ctx.lineWidth = 1.3; ctx.fill(); ctx.stroke();
  }

  function drawTimeStop(state, t) {                            // ngưng đọng: phủ xám-xanh nhạt toàn màn + đồng hồ lớn, kim quay chậm
    var ts = state.timeStop;
    if (!ts) return;
    var f = clamp01(Math.min(ts.t / 0.3, (ts.max - ts.t) / 0.4 + 0.15)), cx = K.camX, cy = K.camY, tp = pal('time'), k, a, R = 210, r1;
    ctx.globalAlpha = 0.2 * f; ctx.fillStyle = '#8FB5B0'; ctx.fillRect(cx - K.VIEW.w / 2 - 20, cy - K.VIEW.h / 2 - 20, K.VIEW.w + 40, K.VIEW.h + 40);
    ring2(cx, cy, R, tp.main, 0.5 * f, 4); ring2(cx, cy, R * 0.82, tp.edge, 0.35 * f, 2);
    ctx.globalAlpha = 0.6 * f; ctx.lineCap = 'round'; ctx.strokeStyle = P.ink; ctx.lineWidth = 4; ctx.beginPath();
    for (k = 0; k < 12; k++) { a = k * TAU / 12; r1 = R * (k % 3 ? 0.9 : 0.8); ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.lineTo(cx + Math.cos(a) * R * 0.97, cy + Math.sin(a) * R * 0.97); }
    ctx.stroke();
    a = t * 0.5; ctx.strokeStyle = P.ink; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R * 0.78, cy + Math.sin(a) * R * 0.78); ctx.stroke();
    ctx.strokeStyle = P.timeAccent; ctx.lineWidth = 4; ctx.stroke();
    a = t * 0.04; ctx.strokeStyle = P.ink; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R * 0.5, cy + Math.sin(a) * R * 0.5); ctx.stroke();
    ctx.strokeStyle = tp.core; ctx.lineWidth = 5; ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawGround(state, alpha, t) {
    ctx = K.ctx;
    drawSpiritsGround(state, t);
    drawHourglasses(state, t);
  }

  function drawMid(state, alpha, t) {
    ctx = K.ctx;
    var ss = state.dragonSpirits, n = ss ? ss.length : 0, i, o;
    for (i = 0; i < n; i++) { o = ss[i]; if (o && onScreen(o.x, o.y, (o.coilR || 150) + 120)) drawSpiritBody(o, t); }
    drawRewind(state, alpha, t);
  }

  function drawTop(state, alpha, t) {
    ctx = K.ctx;
    drawTimeStop(state, t);
  }

  // ---------------- đạn: kim đồng hồ (mảnh, vòng nhỏ ở đuôi) ----------------
  function drawBullets(state, alpha, wp) {
    if (wp !== P.pal.time) return false;
    var bs = state.bullets, n = bs.length, i, b, x, y, a, ux, uy, r;
    var cl = K.camX - K.VIEW.w / 2 - 40, cr = K.camX + K.VIEW.w / 2 + 40, ct = K.camY - K.VIEW.h / 2 - 40, cb = K.camY + K.VIEW.h / 2 + 40;
    ctx = K.ctx; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.kind === 'leaf' || b.style === 'feather') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (x < cl || x > cr || y < ct || y > cb) continue;
      r = b.r || 4; a = Math.atan2(b.vy, b.vx); ux = Math.cos(a); uy = Math.sin(a);
      ctx.beginPath(); ctx.moveTo(x - ux * r * 3.2, y - uy * r * 3.2); ctx.lineTo(x + ux * r * 3.6, y + uy * r * 3.6);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 3.6; ctx.stroke(); ctx.strokeStyle = P.timeAccent; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = wp.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2; circle(x - ux * r * 3.2, y - uy * r * 3.2, r * 0.9); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return true;
  }

  // ---------------- zombie ngưng đọng: xám nhạt + mặt đồng hồ trên đầu ----------------
  function drawZombie(z, x, y, rx, ry, t) {
    ctx = K.ctx;
    ctx.globalAlpha = 0.55; ctx.fillStyle = '#D5D9DC'; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    clockFace(x, z.type === 'boss' ? y - ry * 1.75 - 10 : y - ry - 9, Math.max(5, Math.min(10, z.r * 0.4)), t * 0.3 + (z.id | 0), t * 0.03);
  }

  // ---------------- sự kiện ----------------
  function bind() {
    var E = Game.Events;
    if (!E) return;
    offs.forEach(function (off) { off(); });
    offs.length = 0;
    offs.push(E.on('skillExplosion', function (e) {
      if (!e) return;
      var tp = P.pal.time, dp = P.pal.dragon, r = e.radius || 120, i, cx, cy;
      if (e.kind === 'spirit') {                                 // rồng bắt đầu cuộn: vòng lửa + hạt cam
        K.addFx(5, e.x, e.y, 0, 0, 0.5, r, dp.main); K.addFx(2, e.x, e.y, 0, 0, 0.6, r * 1.15, P.ink); K.burst(e.x, e.y, ORANGE, 22, 280, r * 0.4, dp.edge);
      } else if (e.kind === 'rewind') {                          // tua ngược: nổ đồng hồ tại điểm rời đi
        K.addFx(5, e.x, e.y, 0, 0, 0.5, r, tp.main); K.addFx(2, e.x, e.y, 0, 0, 0.6, r * 1.1, P.ink); K.addFx(2, e.x, e.y, 0, 0, 0.9, r * 0.6, P.ink); K.burst(e.x, e.y, P.timeAccent, 16, 240, r * 0.3, tp.edge);
      } else if (e.kind === 'chime') {                           // sóng chuông lan toàn màn
        cx = e.x !== undefined ? e.x : K.camX; cy = e.y !== undefined ? e.y : K.camY;
        for (i = 0; i < 3; i++) K.addFx(2, cx, cy, 0, 0, 0.7 + i * 0.25, 500 + i * 220, P.ink);
        K.addFx(5, cx, cy, 0, 0, 0.8, 620, tp.main); K.addFx(3, cx, cy, 0, 0, 0.25, 120, P.timeAccent);
      }
    }));
  }

  function init(kit) {
    K = kit; ctx = K.ctx; P = K.P; CFG = K.CFG;
    bind();
  }

  Game.RenderElements4 = { init: init, drawGround: drawGround, drawMid: drawMid, drawTop: drawTop, drawBullets: drawBullets, drawZombie: drawZombie };
})(window.Game);
