/* render-elements3.js — Model B: hình vẽ 5 hệ Ánh sáng, Bóng tối, Phượng hoàng, Rồng, Thiên thần — SPEC §20.6.
 * Phần mở rộng của render.js (cùng kiểu render-elements2.js): init(kit), drawGround/drawMid/drawTop, drawBullets, owns(kind).
 * Hình dạng tức thời (skillShape cone/rect/hex/square/semicircle/ring) do render-elements2.js vẽ theo màu hệ; file này lo
 * vùng tồn tại (danh sách trong ZONES), đạn kỹ năng (SHOTS), đạn vũ khí, lông vũ tự tìm, laser/lửa rồng khi channel, và hiệu ứng nổ.
 * Tên state/kind do Dev đặt: sửa bảng ZONES / SHOTS / KIND_EL bên dưới là đủ. Chỉ ĐỌC Game.state; không cấp phát mỗi frame. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';
  if (Game.RenderElements3) return;

  var TAU = Math.PI * 2, PI = Math.PI;
  var K, ctx, P, CFG;
  var offs = [];
  var DASH = [2, 7], NONE = [];
  var NEW_ELS = ['light', 'dark', 'phoenix', 'dragon', 'angel'];

  // vùng tồn tại (state.<tên>[] { x, y, r | half, shape?, life, maxLife }) → hệ + hình mặc định
  var ZONES = {
    lightZones: { el: 'light', shape: 'circle' },
    darkFires: { el: 'dark', shape: 'circle' },
    blueFlames: { el: 'phoenix', shape: 'circle' }          // mỗi phần tử có shape riêng: 'square' (half) | 'circle' (r)
  };
  var ZONE_KEYS = Object.keys(ZONES);
  // đạn kỹ năng (state.skillShots[].kind) → hệ; 'orb' = cầu + vệt, 'streak' = mũi nhọn theo hướng bay
  var SHOTS = { darkOrb: { el: 'dark', form: 'orb' }, holyArrow: { el: 'angel', form: 'streak' } };
  var KIND_EL = {                                          // skillExplosion.kind → hệ
    lightSword: 'light', prism: 'light', sun: 'light', spark: 'light',
    knives: 'dark', darkOrb: 'dark',
    flame: 'phoenix', phoenix: 'phoenix',
    tail: 'dragon',
    arrowRain: 'angel', holyBoom: 'angel', holy: 'angel', salvation: 'angel'
  };

  function clamp01(u) { return u < 0 ? 0 : (u > 1 ? 1 : u); }
  function frac(v) { return v - Math.floor(v); }
  function pal(el) { return P.pal[el] || P.pal.fire; }
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function onScreen(x, y, m) {
    return x > K.camX - K.VIEW.w / 2 - m && x < K.camX + K.VIEW.w / 2 + m && y > K.camY - K.VIEW.h / 2 - m && y < K.camY + K.VIEW.h / 2 + m;
  }
  function lerpPos(o, alpha, key) {
    var lk = key.toLowerCase();
    return o['prev' + key] !== undefined ? o['prev' + key] + (o[lk] - o['prev' + key]) * alpha : o[lk];
  }
  function ring2(x, y, r, col, a, w) {                 // vòng đôi: nét mực dày + nét màu
    ctx.globalAlpha = a; ctx.lineCap = 'round'; circle(x, y, r); ctx.strokeStyle = P.ink; ctx.lineWidth = w + 2.5; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); ctx.globalAlpha = 1;
  }
  function dashOn(on) { ctx.setLineDash(on ? DASH : NONE); }

  // ---------------- tầng dưới: vùng tồn tại ----------------
  function drawFlameRim(o, i, half, sq, p, f, t) {      // Lam hoả: lưỡi lửa nhỏ nhấp nhô dọc mép + tàn lửa + nền gợn sóng
    var n = Math.max(10, Math.min(30, (half / 7) | 0)), k, a, bx, by, nx, ny, hgt, per = half * 8, d, side, tt;
    ctx.fillStyle = p.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.1; ctx.lineJoin = 'round'; ctx.globalAlpha = 0.95 * f;
    ctx.beginPath();
    for (k = 0; k < n; k++) {
      hgt = 9 + 7 * Math.sin(t * 9 + k * 1.9 + i);
      if (sq) {
        d = (k + 0.5) / n * 4; side = d | 0; tt = (d - side) * 2 - 1;
        if (side === 0) { bx = o.x + tt * half; by = o.y - half; nx = 0; ny = -1; }
        else if (side === 1) { bx = o.x + half; by = o.y + tt * half; nx = 1; ny = 0; }
        else if (side === 2) { bx = o.x - tt * half; by = o.y + half; nx = 0; ny = 1; }
        else { bx = o.x - half; by = o.y - tt * half; nx = -1; ny = 0; }
      } else { a = k / n * TAU; nx = Math.cos(a); ny = Math.sin(a); bx = o.x + nx * half; by = o.y + ny * half; }
      ctx.moveTo(bx - ny * 4, by + nx * 4); ctx.lineTo(bx + nx * hgt - ny * Math.sin(t * 7 + k), by + ny * hgt + nx * Math.sin(t * 7 + k)); ctx.lineTo(bx + ny * 4, by - nx * 4); ctx.closePath();
    }
    ctx.fill(); ctx.stroke();
    ctx.globalAlpha = (0.25 + 0.15 * Math.sin(t * 3 + i)) * f; ctx.strokeStyle = p.edge; ctx.lineWidth = 2;    // gợn sóng nền: viền thu nhỏ dần rồi lặp
    var w = 0.55 + 0.4 * frac(t * 0.5 + i * 0.3);
    ctx.beginPath(); if (sq) ctx.rect(o.x - half * w, o.y - half * w, half * 2 * w, half * 2 * w); else ctx.arc(o.x, o.y, half * w, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawZones(state, t) {
    var ki, list, n, i, o, def, p, f, half, k, s, px, py, sq;
    for (ki = 0; ki < ZONE_KEYS.length; ki++) {
      list = state[ZONE_KEYS[ki]]; n = list ? list.length : 0;
      if (!n) continue;
      def = ZONES[ZONE_KEYS[ki]]; p = pal(def.el);
      for (i = 0; i < n; i++) {
        o = list[i];
        if (!o) continue;
        sq = (o.shape || def.shape) === 'square'; half = sq ? (o.half || o.r || 100) : (o.r || o.half || 100);
        if (!onScreen(o.x, o.y, half * 1.4)) continue;
        f = clamp01(Math.min(o.life / 0.5, (o.maxLife > 0 ? o.life / o.maxLife : 1) * 2 + 0.2));
        ctx.globalAlpha = (0.13 + 0.04 * Math.sin(t * 8 + i)) * f; ctx.fillStyle = p.main;
        ctx.beginPath();
        if (sq) ctx.rect(o.x - half, o.y - half, half * 2, half * 2); else ctx.arc(o.x, o.y, half, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 0.85 * f; ctx.strokeStyle = P.inkSoft; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
        dashOn(true); ctx.lineDashOffset = -t * 12;
        ctx.beginPath();
        if (sq) ctx.rect(o.x - half, o.y - half, half * 2, half * 2); else ctx.arc(o.x, o.y, half, 0, TAU);
        ctx.stroke(); dashOn(false);
        for (k = 0; k < 7; k++) {                  // đốm bốc lên: sáng / lửa tối / lửa lam
          s = frac(t * 0.9 + k * 0.37 + i * 0.13);
          px = o.x + (frac(k * 0.618 + i * 0.31) * 2 - 1) * half * 0.8; py = o.y + half * 0.5 - s * half * 0.9;
          ctx.globalAlpha = 0.8 * f * (1 - s); ctx.fillStyle = k & 1 ? p.edge : p.core;
          circle(px, py, 2.5 + (1 - s) * 2.5); ctx.fill();
        }
        if (def.el === 'phoenix') drawFlameRim(o, i, half, sq, p, f, t);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------------- tầng dưới: vùng, vòng đích, kênh ----------------
  function ringTarget(x, y, r, a, t) {                 // vòng đích chấm nhạt
    K.dotRing(x, y, r, a, 2.2, -t * 10);
    ctx.globalAlpha = 1;
  }

  function drawGroundExtras(state, alpha, t) {
    var i, n, o, u, list, p = state.player, ch = p.channel, lp = pal('light'), x, y, rr, dp;
    list = state.lightSwords; n = list ? list.length : 0;                 // kiếm thánh: vòng đích + bóng khi sắp rơi
    for (i = 0; i < n; i++) { o = list[i]; if (!onScreen(o.x, o.y, o.r + 40)) continue;
      u = clamp01((o.t - o.delay) / (o.fall || 0.3)); ringTarget(o.x, o.y, o.r, 0.25 + 0.5 * u, t); }
    list = state.suns; n = list ? list.length : 0;                        // Thái dương: bóng to dần + vòng nổ
    for (i = 0; i < n; i++) { o = list[i]; if (!onScreen(o.x, o.y, o.r + 40)) continue;
      u = clamp01(o.t / (o.fall || 1));
      ctx.globalAlpha = 0.08 + 0.22 * u; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.ellipse(o.x, o.y + 6, o.r * 0.5 * (0.2 + 0.8 * u), o.r * 0.2 * (0.2 + 0.8 * u), 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1; ringTarget(o.x, o.y, o.r, 0.25 + 0.6 * u, t); }
    list = state.phoenixDives; n = list ? list.length : 0;
    for (i = 0; i < n; i++) { o = list[i]; if (!onScreen(o.x, o.y, o.r + 40)) continue;
      u = clamp01(o.t / (o.dive || 0.8));
      ctx.globalAlpha = 0.08 + 0.18 * u; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.ellipse(o.x, o.y + 6, o.r * 0.4 * (0.2 + 0.8 * u), o.r * 0.16 * (0.2 + 0.8 * u), 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1; ringTarget(o.x, o.y, o.r, 0.25 + 0.6 * u, t); }
    list = state.arrowRain; n = list ? list.length : 0;
    for (i = 0; i < n; i++) { o = list[i]; if (onScreen(o.x, o.y, 40)) ringTarget(o.x, o.y, o.r, 0.5, t); }
    list = state.holyBlasts; n = list ? list.length : 0;                   // vòng cảnh báo nổ sau lưng lượt lướt: thu nhỏ theo t/delay
    for (i = 0; i < n; i++) { o = list[i]; if (!onScreen(o.x, o.y, o.r + 20)) continue;
      u = clamp01(o.t / (o.delay || 0.12)); ctx.globalAlpha = 0.12 + 0.2 * u; ctx.fillStyle = pal('angel').main; circle(o.x, o.y, o.r * (0.5 + 0.5 * u)); ctx.fill();
      ctx.globalAlpha = 1; ringTarget(o.x, o.y, o.r, 0.4 + 0.5 * u, t); ring2(o.x, o.y, o.r * (1.15 - 0.15 * u), pal('angel').main, 0.5 + 0.5 * u, 2); }
    list = state.salvationRays; n = list ? list.length : 0;
    for (i = 0; i < n; i++) { o = list[i]; if (!onScreen(o.x, o.y, o.r + 40)) continue;
      u = clamp01(o.t / (o.fall || 0.35)); ringTarget(o.x, o.y, o.r * (0.6 + 0.4 * u), 0.3 + 0.6 * u, t); }
    list = state.knifeCircles; n = list ? list.length : 0;                // vòng dao: vòng + nền tím
    for (i = 0; i < n; i++) { o = list[i]; if (!onScreen(o.x, o.y, o.r + 20)) continue;
      dp = pal('dark'); ctx.globalAlpha = 0.1; ctx.fillStyle = dp.main; circle(o.x, o.y, o.r); ctx.fill();
      ctx.globalAlpha = 1; ringTarget(o.x, o.y, o.r, 0.8, t); }
    list = state.prisms; n = list ? list.length : 0;
    for (i = 0; i < n; i++) { o = list[i]; if (!onScreen(o.tx, o.ty, o.r + 40)) continue;
      u = clamp01(o.t / (o.dur || 0.35)); ringTarget(o.tx, o.ty, o.r * (0.4 + 0.6 * u), 0.3 + 0.6 * u, t); }
    var rd = state.rider;                                                  // cưỡi rồng: rồng to (đầu, sừng, cánh vỗ, đuôi) dưới người chơi
    if (rd) {
      var dc = pal('dragon'), dx = Math.cos(rd.dir), dy = Math.sin(rd.dir), fl = Math.sin(t * 9), px2 = -dy, py2 = dx;
      x = lerpPos(p, alpha, 'X'); y = lerpPos(p, alpha, 'Y');
      ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.5;
      ctx.globalAlpha = 0.18; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.ellipse(x, y + 34, 44, 11, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = dc.edge;                                              // hai cánh vỗ phía sau
      for (var sg = -1; sg <= 1; sg += 2) {
        var wx = x - dx * 6 + px2 * sg * 20, wy = y + 4 - dy * 6 + py2 * sg * 20, flap = 24 + 14 * fl;
        ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + px2 * sg * flap - dx * 26, wy + py2 * sg * flap - dy * 26);
        ctx.lineTo(wx + px2 * sg * flap * 0.55 - dx * 48, wy + py2 * sg * flap * 0.55 - dy * 48); ctx.lineTo(wx - dx * 30, wy - dy * 30); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = dc.main; ctx.beginPath(); ctx.ellipse(x - dx * 8, y + 6 - dy * 8, 42, 26, rd.dir, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = dc.core; ctx.beginPath(); ctx.ellipse(x - dx * 4, y + 12 - dy * 4, 26, 12, rd.dir, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - dx * 44, y + 6 - dy * 44);                // đuôi uốn
      ctx.quadraticCurveTo(x - dx * 70 + px2 * 16 * fl, y + 6 - dy * 70 + py2 * 16 * fl, x - dx * 92 + px2 * 6 * fl, y + 6 - dy * 92 + py2 * 6 * fl);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 8; ctx.stroke(); ctx.strokeStyle = dc.main; ctx.lineWidth = 4.6; ctx.stroke();
      ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.5; ctx.fillStyle = dc.main;
      var hx = x + dx * 40, hy = y + 6 + dy * 40;                            // đầu + sừng + mắt
      ctx.beginPath(); ctx.ellipse(hx, hy, 17, 14, rd.dir, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = dc.core; ctx.beginPath(); ctx.moveTo(hx - dx * 6 + px2 * 8, hy - dy * 6 + py2 * 8); ctx.lineTo(hx - dx * 20 + px2 * 15, hy - dy * 20 + py2 * 15); ctx.lineTo(hx - dx * 2 + px2 * 12, hy - dy * 2 + py2 * 12);
      ctx.moveTo(hx - dx * 6 - px2 * 8, hy - dy * 6 - py2 * 8); ctx.lineTo(hx - dx * 20 - px2 * 15, hy - dy * 20 - py2 * 15); ctx.lineTo(hx - dx * 2 - px2 * 12, hy - dy * 2 - py2 * 12);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = P.ink; circle(hx + dx * 4 + px2 * 5, hy + dy * 4 + py2 * 5, 2.2); ctx.fill(); circle(hx + dx * 4 - px2 * 5, hy + dy * 4 - py2 * 5, 2.2); ctx.fill();
    }
    if (ch && (ch.id === 'dragonTail') && ch.radius > 0 && ch.max > 0) {   // đuôi rồng vận sức: vòng quét + cung xoay
      dp = pal('dragon'); u = clamp01(1 - ch.time / ch.max); x = lerpPos(p, alpha, 'X'); y = lerpPos(p, alpha, 'Y');
      ctx.globalAlpha = 0.08 + 0.12 * u; ctx.fillStyle = dp.main; circle(x, y, ch.radius); ctx.fill();
      ringTarget(x, y, ch.radius, 0.7, t);
      ctx.lineCap = 'round'; ctx.globalAlpha = 0.9; ctx.strokeStyle = P.ink; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(x, y, ch.radius * (0.4 + 0.6 * u), t * 8, t * 8 + 1.6); ctx.stroke();
      ctx.strokeStyle = dp.main; ctx.lineWidth = 2.6; ctx.stroke(); ctx.globalAlpha = 1;
    }
    list = state.flameLine; n = list ? list.length : 0;                    // liệt hoả tuyến: quả cầu lửa lam chờ nổ
    for (i = 0; i < n; i++) { o = list[i]; if (!onScreen(o.x, o.y, o.r + 20)) continue;
      ringTarget(o.x, o.y, o.r, 0.3 + 0.5 * clamp01(o.t / (o.delay + 0.05)), t); }
  }

  function drawGround(state, alpha, t) {
    ctx = K.ctx;
    drawZones(state, t);
    drawGroundExtras(state, alpha, t);
  }

  // ---------------- tầng giữa: đạn kỹ năng, lông vũ tự tìm ----------------
  function drawShots(state, alpha, t) {
    var ss = state.skillShots, n = ss ? ss.length : 0, i, s, d, p, x, y, r, sp, ux, uy, k;
    for (i = 0; i < n; i++) {
      s = ss[i]; d = SHOTS[s.kind];
      if (!d) continue;
      x = s.prevX + (s.x - s.prevX) * alpha; y = s.prevY + (s.y - s.prevY) * alpha; r = s.r || 12;
      if (s.scale > 0) r *= 1 + s.scale * 0.8;                 // mũi tên thánh gồng đầy to hơn
      if (!onScreen(x, y, 80)) continue;
      p = pal(d.el); sp = Math.sqrt(s.vx * s.vx + s.vy * s.vy) || 1; ux = s.vx / sp; uy = s.vy / sp;
      if (d.form === 'streak') {                   // mũi nhọn: vệt dài sau đầu, thân thoi theo hướng bay
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(x - ux * r * 5, y - uy * r * 5); ctx.lineTo(x, y);
        ctx.globalAlpha = 0.5; ctx.strokeStyle = p.main; ctx.lineWidth = r * 0.9; ctx.stroke();
        ctx.globalAlpha = 1; ctx.fillStyle = p.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x + ux * r * 1.8, y + uy * r * 1.8); ctx.lineTo(x - uy * r * 0.7, y + ux * r * 0.7);
        ctx.lineTo(x - ux * r * 1.2, y - uy * r * 1.2); ctx.lineTo(x + uy * r * 0.7, y - ux * r * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else {                                     // cầu + vệt giảm dần
        ctx.fillStyle = p.main;
        for (k = 1; k <= 3; k++) { ctx.globalAlpha = 0.5 - 0.13 * k; circle(x - ux * r * 1.2 * k, y - uy * r * 1.2 * k, r * (1 - 0.2 * k)); ctx.fill(); }
        ctx.globalAlpha = 0.3; ctx.fillStyle = p.edge; circle(x, y, r * 1.6); ctx.fill();
        ctx.globalAlpha = 1; ctx.fillStyle = p.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; circle(x, y, r * 1.1); ctx.fill(); ctx.stroke();
        ctx.fillStyle = p.core; circle(x - r * 0.25, y - r * 0.25, r * 0.5); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawFeathers(state, alpha) {              // lông vũ tự tìm (bullets style 'feather'): thoi mảnh trắng ngà viền mực
    var bs = state.bullets, n = bs ? bs.length : 0, i, b, x, y, a, ap = pal('angel');
    ctx.lineJoin = 'round'; ctx.fillStyle = ap.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.style !== 'feather') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (!onScreen(x, y, 20)) continue;
      a = Math.atan2(b.vy, b.vx);
      ctx.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9);
      ctx.lineTo(x + Math.cos(a + 1.7) * 3.4, y + Math.sin(a + 1.7) * 3.4);
      ctx.lineTo(x - Math.cos(a) * 7, y - Math.sin(a) * 7);
      ctx.lineTo(x + Math.cos(a - 1.7) * 3.4, y + Math.sin(a - 1.7) * 3.4); ctx.closePath();
    }
    ctx.fill(); ctx.stroke();
  }

  function flameBall(x, y, r, p, t, k) {              // quả cầu lửa lam: giọt lửa nhấp nhô
    var w = 1 + 0.12 * Math.sin(t * 14 + k);
    ctx.fillStyle = p.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.3; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x, y - r * 1.9 * w); ctx.quadraticCurveTo(x + r * 1.1, y - r * 0.4, x + r * 0.9, y + r * 0.3);
    ctx.arc(x, y + r * 0.3, r * 0.9, 0, PI); ctx.quadraticCurveTo(x - r * 1.1, y - r * 0.4, x, y - r * 1.9 * w); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = p.core; circle(x, y + r * 0.2, r * 0.45); ctx.fill();
  }

  function featherAt(x, y, ang, sz, p) {                // cọng lông vũ: phiến hai bên, thân cong, gốc quay về phía sau
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(sz, sz);
    ctx.fillStyle = p.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.1; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-14, 0.5); ctx.quadraticCurveTo(-2, -9, 14, -1.5); ctx.quadraticCurveTo(0, 7, -14, 0.5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = p.edge; ctx.lineWidth = 0.9; ctx.beginPath();
    for (var bk = -2; bk <= 2; bk++) { ctx.moveTo(bk * 4, 0); ctx.lineTo(bk * 4 + 4, -5 + Math.abs(bk)); ctx.moveTo(bk * 4, 0); ctx.lineTo(bk * 4 + 3, 4 - Math.abs(bk) * 0.6); }
    ctx.stroke();
    ctx.strokeStyle = P.ink; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-17, 1.2); ctx.quadraticCurveTo(-2, 1.5, 15, -1.6); ctx.stroke();
    ctx.strokeStyle = p.main; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore();
  }

  var wingT = 0, WING_DUR = 0.3;
  function drawWingGhost(state, alpha, t) {                 // cánh ảo mờ sau lưng người chơi lúc tung Cánh vũ: xoè ra một nhịp vỗ rồi tan
    var pl = state.player, x = lerpPos(pl, alpha, 'X'), y = lerpPos(pl, alpha, 'Y'), u = clamp01(1 - wingT / WING_DUR), flap = Math.sin(u * PI), back = (pl.aimAngle || 0) + PI, sd, j, a, ap = pal('angel');
    for (sd = -1; sd <= 1; sd += 2) {
      for (j = 0; j < 6; j++) {
        a = back + sd * (0.35 + j * 0.2) * (0.5 + 0.5 * flap);
        ctx.globalAlpha = 0.5 * (1 - u) * (1 - j * 0.08);
        featherAt(x + Math.cos(a) * (20 + j * 6 + flap * 10), y + Math.sin(a) * (20 + j * 6 + flap * 10), a + PI, 1.5 - j * 0.07, ap);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawMidExtras(state, alpha, t) {
    var i, n, o, u, list, p, f;
    list = state.sparks; n = list ? list.length : 0;                     // hạt sáng trôi: nhấp nháy nhanh dần trước khi nổ
    p = pal('light');
    for (i = 0; i < n; i++) { o = list[i];
      var sx = o.prevX + (o.x - o.prevX) * alpha, sy = o.prevY + (o.y - o.prevY) * alpha;
      if (!onScreen(sx, sy, 30)) continue;
      u = clamp01(o.t / (o.fuse || 1));
      ctx.globalAlpha = 0.25 + 0.4 * u; K.dotRing(sx, sy, o.r, 0.25 + 0.5 * u, 1.8, 0);
      ctx.globalAlpha = 1; ctx.fillStyle = Math.sin(t * (10 + 40 * u)) > 0 ? p.core : p.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.4;
      circle(sx, sy + Math.sin(t * 3 + i) * 2, 5 + 3 * u); ctx.fill(); ctx.stroke(); }
    list = state.flameLine; n = list ? list.length : 0; p = pal('phoenix');
    for (i = 0; i < n; i++) { o = list[i]; if (onScreen(o.x, o.y, 40)) flameBall(o.x, o.y, 9, p, t, i); }
    list = state.claws; n = list ? list.length : 0; p = pal('dragon');   // vuốt rồng: 3 vệt cào hình thấu kính quét từ trái sang phải
    for (i = 0; i < n; i++) { o = list[i]; if (!onScreen(o.x, o.y, o.len)) continue;
      u = clamp01(o.t / 0.12); f = 1 - clamp01((o.t - 0.12) / Math.max(0.05, o.life - 0.12));
      ctx.globalAlpha = f; ctx.lineJoin = 'round'; ctx.fillStyle = p.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.3;
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.angle || 0);         // trục vệt = hướng nhắm xoay ±35° (angle do Core cấp)
      for (var j = -1; j <= 1; j++) {
        var x0 = -o.len / 2, y0 = j * o.gap, x1 = x0 + o.len * u, hw = o.width * 0.45;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, y0 - hw * 2, x1, y0); ctx.quadraticCurveTo((x0 + x1) / 2, y0 + hw * 0.4, x0, y0); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1; }
    list = state.wingFeathers; n = list ? list.length : 0; p = pal('angel');   // lông vũ cánh: kích thước ngẫu nhiên, lắc nhẹ, mờ dần khi rơi, vệt nét đứt ngắn
    for (i = 0; i < n; i++) { o = list[i];
      if (o.delay > 0 || !onScreen(o.x, o.y, 40)) continue;
      var hs = frac(Math.sin((o.sx || 0) * 12.9898 + (o.sy || 0) * 78.233 + i * 3.7) * 43758.5453), sz = o.size > 0 ? o.size : 0.85 + 0.3 * hs;
      var ang = o.dir !== undefined ? o.dir + Math.sin(t * 11 + hs * 20) * 0.04 : Math.atan2(o.y - o.prevY, o.x - o.prevX) + Math.sin(t * 11 + hs * 20) * 0.22;   // dir của Core đã gồm sway: chỉ thêm rung rất nhẹ
      var fa = o.alpha !== undefined ? o.alpha : (o.u > 0.8 ? 1 - clamp01((o.u - 0.8) / 0.2) * 0.75 : 1);                              // mờ dần khi rơi
      ctx.strokeStyle = p.edge; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.5 * fa; dashOn(true);
      ctx.beginPath(); ctx.moveTo(o.x - Math.cos(ang) * 14 * sz, o.y - Math.sin(ang) * 14 * sz); ctx.lineTo(o.x - Math.cos(ang) * 40 * sz, o.y - Math.sin(ang) * 40 * sz); ctx.stroke(); dashOn(false);
      ctx.globalAlpha = fa; featherAt(o.x, o.y, ang, sz, p); }
    ctx.globalAlpha = 1;
    if (wingT > 0) drawWingGhost(state, alpha, t);
  }

  function drawMid(state, alpha, t) {
    ctx = K.ctx;
    if (wingT > 0) wingT -= K.fxDt;
    drawShots(state, alpha, t);
    drawFeathers(state, alpha);
    drawMidExtras(state, alpha, t);
  }

  // ---------------- tầng trên: vật rơi từ trời, tia, laser ----------------
  function sword(x, y, h, p) {                          // gươm chúc xuống: lưỡi + chắn tay + chuôi
    ctx.lineJoin = 'round'; ctx.fillStyle = p.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - h * 0.09, y - h * 0.7); ctx.lineTo(x + h * 0.09, y - h * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = P.ink; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - h * 0.2, y - h * 0.7); ctx.lineTo(x + h * 0.2, y - h * 0.7); ctx.moveTo(x, y - h * 0.7); ctx.lineTo(x, y - h); ctx.stroke();
    ctx.strokeStyle = p.main; ctx.lineWidth = 3; ctx.stroke();
  }

  function drawSky(state, alpha, t) {
    var i, n, o, u, list, lp = pal('light'), ap = pal('angel'), fp = pal('phoenix'), dp = pal('dark'), x, y, k, a;
    list = state.lightSwords; n = list ? list.length : 0;
    for (i = 0; i < n; i++) { o = list[i];
      if (o.t < o.delay || !onScreen(o.x, o.y - 200, 300)) continue;
      u = clamp01((o.t - o.delay) / (o.fall || 0.3)); sword(o.x, o.y - (1 - u * u) * 520 + 6, 60, lp); }
    list = state.suns; n = list ? list.length : 0;                        // quả cầu mặt trời rơi
    for (i = 0; i < n; i++) { o = list[i];
      if (!onScreen(o.x, o.y - 300, 500)) continue;
      u = clamp01(o.t / (o.fall || 1)); x = o.x; y = o.y - (1 - u * u) * 640; var R = o.r * (0.18 + 0.14 * u);
      ctx.globalAlpha = 0.3; ctx.fillStyle = lp.edge; circle(x, y, R * 1.5); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = lp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.6; circle(x, y, R); ctx.fill(); ctx.stroke();
      ctx.fillStyle = lp.core; circle(x - R * 0.2, y - R * 0.2, R * 0.55); ctx.fill();
      ctx.lineCap = 'round'; ctx.strokeStyle = lp.edge; ctx.lineWidth = 3; ctx.beginPath();
      for (k = 0; k < 12; k++) { a = k * TAU / 12 + t * 2; ctx.moveTo(x + Math.cos(a) * R * 1.2, y + Math.sin(a) * R * 1.2); ctx.lineTo(x + Math.cos(a) * R * 1.55, y + Math.sin(a) * R * 1.55); }
      ctx.stroke(); }
    list = state.phoenixDives; n = list ? list.length : 0;                // phượng hoàng lao xuống: thân lửa lam + hai cánh
    for (i = 0; i < n; i++) { o = list[i];
      if (!onScreen(o.x, o.y - 300, 500)) continue;
      u = clamp01(o.t / (o.dive || 0.8)); x = o.x; y = o.y - (1 - u * u) * 560; var S = Math.max(36, o.r * 0.22), wv = Math.sin(t * 22) * 0.18;
      ctx.lineJoin = 'round'; ctx.fillStyle = fp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.5;
      ctx.beginPath(); ctx.moveTo(x, y + S * 1.2); ctx.lineTo(x - S * (1.7 + wv), y - S * 0.7); ctx.lineTo(x - S * 0.5, y - S * 0.2);
      ctx.lineTo(x, y - S * 1.3); ctx.lineTo(x + S * 0.5, y - S * 0.2); ctx.lineTo(x + S * (1.7 + wv), y - S * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = fp.core; ctx.beginPath(); ctx.moveTo(x, y + S * 0.8); ctx.lineTo(x - S * 0.45, y - S * 0.3); ctx.lineTo(x + S * 0.45, y - S * 0.3); ctx.closePath(); ctx.fill(); }
    list = state.arrowRain; n = list ? list.length : 0;                   // mưa tên: mũi tên rơi thẳng
    for (i = 0; i < n; i++) { o = list[i];
      if (o.t < o.delay) continue; u = clamp01((o.t - o.delay) / (o.fall || 0.25));
      if (!onScreen(o.x, o.y - 200, 300)) continue; y = o.y - (1 - u) * 300;
      ctx.lineCap = 'round'; ctx.strokeStyle = P.ink; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(o.x, y - 30); ctx.lineTo(o.x, y); ctx.stroke();
      ctx.strokeStyle = ap.core; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = ap.main; ctx.lineWidth = 1.3; ctx.strokeStyle = P.ink; ctx.beginPath(); ctx.moveTo(o.x, y + 8); ctx.lineTo(o.x - 5, y - 2); ctx.lineTo(o.x + 5, y - 2); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    list = state.salvationRays; n = list ? list.length : 0;               // tia cứu rỗi: cột sáng rơi xuống
    for (i = 0; i < n; i++) { o = list[i];
      if (!onScreen(o.x, o.y - 200, 400)) continue;
      u = clamp01(o.t / (o.fall || 0.35)); y = o.y - (1 - u) * 560;
      ctx.lineCap = 'round'; ctx.globalAlpha = 0.5; ctx.strokeStyle = ap.edge; ctx.lineWidth = 22; ctx.beginPath(); ctx.moveTo(o.x, y - 160); ctx.lineTo(o.x, y); ctx.stroke();
      ctx.globalAlpha = 1; ctx.strokeStyle = P.ink; ctx.lineWidth = 9; ctx.stroke(); ctx.strokeStyle = ap.core; ctx.lineWidth = 5; ctx.stroke(); }
    list = state.prisms; n = list ? list.length : 0;                      // hội tụ: 3 tia phụ cong + 1 tia chính thẳng
    for (i = 0; i < n; i++) { o = list[i];
      if (!onScreen(o.tx, o.ty, 700)) continue;
      u = clamp01(o.t / (o.dur || 0.35));
      var dx = o.tx - o.sx, dy = o.ty - o.sy, L = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / L, ny = dx / L, ss = (o.subs || 3);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (k = -1; k < ss - 1; k++) {                                     // k = -1: tia chính; còn lại: tia cong
        var side = k < 0 ? 0 : (k % 2 ? 1 : -1) * (0.3 + 0.12 * (k >> 1));
        var qx = (o.sx + o.tx) / 2 + nx * L * side, qy = (o.sy + o.ty) / 2 + ny * L * side, seg = 12, j;
        ctx.beginPath(); ctx.moveTo(o.sx, o.sy);
        for (j = 1; j <= seg; j++) {
          var f = u * j / seg, g = 1 - f;
          ctx.lineTo(g * g * o.sx + 2 * g * f * qx + f * f * o.tx, g * g * o.sy + 2 * g * f * qy + f * f * o.ty);
        }
        ctx.globalAlpha = 1 - 0.3 * u; ctx.strokeStyle = P.ink; ctx.lineWidth = k < 0 ? 9 : 6; ctx.stroke();
        ctx.strokeStyle = k < 0 ? lp.core : lp.main; ctx.lineWidth = k < 0 ? 5 : 3; ctx.stroke();
      }
      ctx.globalAlpha = 1; }
    list = state.knifeCircles; n = list ? list.length : 0;                // 14 dao bay từ rìa vào tâm
    ctx.lineJoin = 'round'; ctx.fillStyle = dp.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.5;
    for (i = 0; i < n; i++) { o = list[i];
      if (!onScreen(o.x, o.y, o.r + 30)) continue;
      u = clamp01(o.t / (o.fly || 0.5)); var cnt = o.knives || 14, rr = o.r * (1 - u * u);
      ctx.beginPath();
      for (k = 0; k < cnt; k++) {
        a = k * TAU / cnt; var kx = o.x + Math.cos(a) * rr, ky = o.y + Math.sin(a) * rr, ux = -Math.cos(a), uy = -Math.sin(a);
        ctx.moveTo(kx + ux * 13, ky + uy * 13); ctx.lineTo(kx - uy * 4, ky + ux * 4); ctx.lineTo(kx - ux * 9, ky - uy * 9); ctx.lineTo(kx + uy * 4, ky - ux * 4); ctx.closePath();
      }
      ctx.fill(); ctx.stroke(); }
    var L2 = state.voidLaser;                                             // tia hư không (state thật)
    if (L2 && L2.width > 0 && L2.length > 0) {
      var w = L2.width * (0.92 + 0.08 * Math.sin(t * 30)), fa = clamp01(Math.min(L2.t / 0.15, (L2.max - L2.t) / 0.25 + 0.3));
      ctx.save(); ctx.translate(L2.x, L2.y); ctx.rotate(L2.angle);
      ctx.globalAlpha = 0.55 * fa; ctx.fillStyle = dp.main; ctx.fillRect(0, -w / 2, L2.length, w);
      ctx.globalAlpha = fa; ctx.strokeStyle = P.ink; ctx.lineWidth = 3; ctx.strokeRect(0, -w / 2, L2.length, w);
      ctx.fillStyle = dp.core; ctx.fillRect(0, -w * 0.18, L2.length, w * 0.36);
      ctx.lineCap = 'round'; ctx.strokeStyle = dp.edge; ctx.lineWidth = 3; ctx.beginPath();
      for (k = 0; k < 14; k++) { var lx = frac(t * 2.2 + k * 0.071) * Math.min(1400, L2.length), ly = ((k * 0.43) % 1 - 0.5) * w * 0.8; ctx.moveTo(lx, ly); ctx.lineTo(lx + 60, ly); }
      ctx.stroke(); ctx.restore(); ctx.globalAlpha = 1; }
    var rd = state.rider;                                                 // khè lửa nhiều lớp: san hô → cam → vàng, khói pastel
    if (rd) {
      var dc = pal('dragon'), e = (rd.angle || 1.05) / 2, layers = [dc.main, '#F6B26B', P.bolt], widths = [1, 0.66, 0.36], lens = [1, 0.85, 0.65], L3;
      for (k = 0; k < 3; k++) {
        L3 = rd.range * lens[k]; var ee = e * widths[k];
        ctx.globalAlpha = 0.22 + 0.08 * k; ctx.fillStyle = layers[k]; ctx.beginPath(); ctx.moveTo(rd.x, rd.y); ctx.arc(rd.x, rd.y, L3, rd.dir - ee, rd.dir + ee); ctx.closePath(); ctx.fill();
      }
      ctx.lineCap = 'round';
      for (k = 0; k < 6; k++) {
        a = frac(t * 2.2 + k / 6); var li = k % 3;
        ctx.globalAlpha = (1 - a) * 0.95; ctx.strokeStyle = P.ink; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(rd.x, rd.y, rd.range * lens[li] * (0.15 + 0.85 * a), rd.dir - e * widths[li], rd.dir + e * widths[li]); ctx.stroke();
        ctx.strokeStyle = layers[li]; ctx.lineWidth = 3.4; ctx.stroke();
      }
      ctx.fillStyle = '#E6E0F0'; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2;     // khói: bóng tròn pastel trôi ra và to dần
      for (k = 0; k < 8; k++) {
        a = frac(t * 0.9 + k / 8); var ka = rd.dir + (((k * 0.37) % 1) - 0.5) * e * 1.6, kr = rd.range * (0.35 + 0.75 * a);
        ctx.globalAlpha = 0.7 * (1 - a); circle(rd.x + Math.cos(ka) * kr, rd.y + Math.sin(ka) * kr, 6 + 14 * a); ctx.fill(); ctx.stroke();
      }
      ctx.globalAlpha = 1; }
  }

  // Thánh kiếm: đường lướt có thể cong (lái theo con trỏ) → vệt vẽ theo các điểm người chơi đã đi qua (vòng đệm), độ dài vệt theo speedFrac;
  // pause > 0 (nghỉ 0.12s giữa 2 lượt): kiếm thu về + vòng sáng co lại (nhịp lấy đà).
  var TRAIL_N = 48, trX = new Float32Array(TRAIL_N), trY = new Float32Array(TRAIL_N), trHead = 0, trCount = 0, trLastCount = -1, trLastT = 1e9;
  function trailPush(x, y) { trX[trHead] = x; trY[trHead] = y; trHead = (trHead + 1) % TRAIL_N; if (trCount < TRAIL_N) trCount++; }
  function trailAt(k) { var i = (trHead - 1 - k + TRAIL_N * 2) % TRAIL_N; PX2 = trX[i]; PY2 = trY[i]; }    // k = 0 mới nhất
  var PX2 = 0, PY2 = 0;
  function drawHolyDash(state, alpha, t) {
    var h = state.holy, p = state.player, x = lerpPos(p, alpha, 'X'), y = lerpPos(p, alpha, 'Y');
    if (!h) { trCount = 0; trLastCount = -1; return; }
    if (h.count !== trLastCount || (h.t !== undefined && h.t < trLastT - 0.001)) { trCount = 0; trLastCount = h.count; }       // lượt lướt mới: bỏ vệt cũ
    trLastT = h.t !== undefined ? h.t : 0;
    if (trCount === 0) trailPush(h.sx, h.sy);
    trailAt(0); var ddx = x - PX2, ddy = y - PY2;
    if (ddx * ddx + ddy * ddy > 16) trailPush(x, y);
    var ap = pal('angel'), sf = h.speedFrac !== undefined ? clamp01(h.speedFrac) : 1, use = Math.max(2, Math.min(trCount, (6 + 40 * sf) | 0)), k, a, ca, sa, px, py, pause = h.pause > 0;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (use > 1) {                                                                    // vệt cong: nét đứt mực + lõi sáng, mờ dần về phía đuôi
      for (k = 0; k < 2; k++) {
        trailAt(0); ctx.beginPath(); ctx.moveTo(x, y);
        for (var j = 0; j < use; j++) { trailAt(j); ctx.lineTo(PX2, PY2); }
        dashOn(true); ctx.globalAlpha = 0.9; ctx.strokeStyle = k ? ap.core : P.ink; ctx.lineWidth = k ? 2.6 : 5; ctx.stroke(); dashOn(false);
      }
      var acc = 0, step = 60, lx = x, ly = y;                                         // mũi tên V dọc vệt, cách nhau ~60px theo độ dài cung
      for (k = 0; k < use; k++) {
        trailAt(k); var seg = Math.sqrt((PX2 - lx) * (PX2 - lx) + (PY2 - ly) * (PY2 - ly)); acc += seg;
        if (acc >= step) {
          acc = 0; px = PX2; py = PY2; trailAt(Math.min(k + 1, trCount - 1)); a = Math.atan2(py - PY2, px - PX2) + 0; ca = Math.cos(a); sa = Math.sin(a);
          ctx.globalAlpha = 0.9 * (1 - k / use); ctx.beginPath(); ctx.moveTo(px - ca * 6 - sa * 9, py - sa * 6 + ca * 9); ctx.lineTo(px + ca * 6, py + sa * 6); ctx.lineTo(px - ca * 6 + sa * 9, py - sa * 6 - ca * 9);
          ctx.strokeStyle = P.ink; ctx.lineWidth = 4.4; ctx.stroke(); ctx.strokeStyle = ap.main; ctx.lineWidth = 2.2; ctx.stroke();
        }
        lx = PX2; ly = PY2;
      }
    }
    trailAt(0); var tx0 = PX2, ty0 = PY2; if (trCount > 2) trailAt(2);
    a = (trCount > 2 && (x - PX2) * (x - PX2) + (y - PY2) * (y - PY2) > 1) ? Math.atan2(y - PY2, x - PX2) : (h.dir || 0);   // hướng hiện tại = hướng chuyển động
    var pull = pause ? 0.55 : 1, str = 22 * (0.8 + 0.5 * sf) * pull;                  // lướt nhanh → kiếm dài hơn; nghỉ → thu về
    ctx.globalAlpha = 1;                                                              // kiếm chéo + hai cánh nhỏ ở chắn tay
    var gx = x + 14 * Math.cos(a - 0.9) * pull, gy = y + 14 * Math.sin(a - 0.9) * pull, tx = gx + Math.cos(a - 0.9) * str, ty = gy + Math.sin(a - 0.9) * str;
    ctx.strokeStyle = P.ink; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(gx - Math.cos(a - 0.9) * 8, gy - Math.sin(a - 0.9) * 8); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.strokeStyle = ap.core; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = ap.main; ctx.lineWidth = 1.3; ctx.strokeStyle = P.ink;
    for (k = -1; k <= 1; k += 2) { var wa = a - 0.9 + k * 1.6; ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + Math.cos(wa) * 12, gy + Math.sin(wa) * 12); ctx.lineTo(gx + Math.cos(wa) * 8 + Math.cos(a - 0.9) * 7, gy + Math.sin(wa) * 8 + Math.sin(a - 0.9) * 7); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    if (pause) {                                                                      // nhịp lấy đà: vòng sáng co lại quanh người chơi
      var u = clamp01(h.pause / 0.12);
      ring2(x, y, 14 + 36 * u, ap.main, 0.5 + 0.4 * (1 - u), 2.4);
    }
  }

  function drawTop(state, alpha, t) {
    ctx = K.ctx;
    drawHolyDash(state, alpha, t);
    drawSky(state, alpha, t);
  }

  // ---------------- đạn vũ khí: gươm ánh sáng (lưỡi liềm), lửa phượng hoàng, cung thiên sứ ----------------
  function drawBullets(state, alpha, wp) {
    var isL = wp === P.pal.light, isP = wp === P.pal.phoenix, isA = wp === P.pal.angel;   // kind đạn: 'crescent' · 'flame' · 'arrow'
    if (!(isL || isP || isA)) return false;
    var bs = state.bullets, n = bs.length, i, b, x, y, r, a, ux, uy, L;
    ctx = K.ctx; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.kind === 'leaf' || b.style === 'feather') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (!onScreen(x, y, 60)) continue;
      r = b.r || 6; a = Math.atan2(b.vy, b.vx); ux = Math.cos(a); uy = Math.sin(a);
      if (isL) {                                     // lưỡi liềm bay theo hướng chém
        ctx.beginPath(); ctx.arc(x - ux * r * 1.5, y - uy * r * 1.5, r * 3.2, a - 0.95, a + 0.95);
        ctx.strokeStyle = P.ink; ctx.lineWidth = Math.max(2, r * 0.5) + 2.2; ctx.stroke();
        ctx.strokeStyle = wp.main; ctx.lineWidth = Math.max(2, r * 0.5); ctx.stroke();
        ctx.strokeStyle = wp.core; ctx.lineWidth = Math.max(0.8, r * 0.16); ctx.stroke();
      } else if (isP) {                              // luồng lửa lam: đầu tròn, đuôi nhọn dài
        L = r * 5;
        ctx.fillStyle = wp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline;
        ctx.beginPath(); ctx.moveTo(x - ux * L, y - uy * L); ctx.lineTo(x - uy * r * 1.3, y + ux * r * 1.3);
        ctx.arc(x, y, r * 1.3, a + PI / 2, a - PI / 2, true); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = wp.core; circle(x + ux * r * 0.2, y + uy * r * 0.2, r * 0.6); ctx.fill();
      } else {                                       // mũi tên thiên sứ: thân, đầu nhọn, lông đuôi
        L = r * 4.2;
        ctx.strokeStyle = P.ink; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x - ux * L, y - uy * L); ctx.lineTo(x + ux * r, y + uy * r); ctx.stroke();
        ctx.strokeStyle = wp.core; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = wp.main; ctx.lineWidth = 1.4; ctx.strokeStyle = P.ink;
        ctx.beginPath(); ctx.moveTo(x + ux * r * 2.6, y + uy * r * 2.6); ctx.lineTo(x - uy * r * 0.9, y + ux * r * 0.9); ctx.lineTo(x + uy * r * 0.9, y - ux * r * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = wp.core;
        ctx.beginPath(); ctx.moveTo(x - ux * L, y - uy * L); ctx.lineTo(x - ux * (L - r) - uy * r * 1.1, y - uy * (L - r) + ux * r * 1.1); ctx.lineTo(x - ux * (L - r * 1.8), y - uy * (L - r * 1.8));
        ctx.lineTo(x - ux * (L - r) + uy * r * 1.1, y - uy * (L - r) - ux * r * 1.1); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    return true;
  }

  // ---------------- vũ khí cầm tay (gốc toạ độ = tâm người chơi, trục x = hướng ngắm, đã rotate) ----------------
  var shootT = -9;
  function stick(x0, x1, w) {                           // cán: nét mực dày + nét màu
    ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x1, 0);
    ctx.strokeStyle = P.ink; ctx.lineWidth = w + 2.4; ctx.stroke(); ctx.strokeStyle = P.trunk || '#C9A98A'; ctx.lineWidth = w; ctx.stroke();
  }
  function blob(x, y, r, p) { ctx.fillStyle = p.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.4; circle(x, y, r); ctx.fill(); ctx.stroke(); ctx.fillStyle = p.core; circle(x - r * 0.25, y - r * 0.25, r * 0.45); ctx.fill(); }
  function poly(pts, fill, lw) {                         // đa giác viền mực: pts = [x, y, x, y, ...]
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
    for (var i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath(); ctx.fillStyle = fill; ctx.strokeStyle = P.ink; ctx.lineWidth = lw || 1.4; ctx.lineJoin = 'round'; ctx.fill(); ctx.stroke();
  }

  function drawWeapon(p, h, sq, t) {
    ctx = K.ctx;
    var wid = p.weaponId, wd = CFG.weapons && CFG.weapons[wid], el = (wd && wd.element) || 'fire', pp = pal(el === 'lightning' ? 'lightning' : el);
    var now = performance.now() / 1000, kick = Math.max(0, 1 - (now - shootT) / 0.16);
    var L = p.size * 0.9, x0 = h - 3 - kick * 5 - sq * 8, sw = Math.sin(kick * 3.1) * 0.1, k, a;
    ctx.save(); ctx.translate(x0, 0); ctx.rotate(-sw);
    switch (wid) {
      case 'fireball': case 'waterball': case 'magicBranch': case 'baton': case 'pinwheel': case 'lightningRod': {
        stick(0, L * (wid === 'baton' ? 0.95 : 0.7), wid === 'baton' ? 2.4 : 3.2);
        if (wid === 'fireball') { blob(L * 0.82, 0, 6.2, pp); }
        else if (wid === 'waterball') { poly([L * 0.7, 0, L * 0.78, -5, L * 1.02, 0, L * 0.78, 5], pp.main, 1.4); ctx.fillStyle = pp.core; circle(L * 0.82, -1, 2); ctx.fill(); }
        else if (wid === 'magicBranch') { for (k = -1; k <= 1; k += 2) poly([L * 0.45, 0, L * 0.68, k * 9, L * 0.82, k * 3], pp.main, 1.3); poly([L * 0.7, 0, L * 1.0, -4, L * 1.0, 4], pp.main, 1.3); }
        else if (wid === 'pinwheel') { for (k = 0; k < 4; k++) { a = t * 10 + k * PI / 2; poly([L * 0.75, 0, L * 0.75 + Math.cos(a) * 10, Math.sin(a) * 10, L * 0.75 + Math.cos(a + 0.9) * 8, Math.sin(a + 0.9) * 8], k & 1 ? pp.core : pp.main, 1.2); } }
        else if (wid === 'lightningRod') { poly([L * 0.62, -7, L * 0.9, -1, L * 0.78, -1, L * 1.0, 7, L * 0.7, 1, L * 0.82, 1], pp.main, 1.3); }
        else { ctx.fillStyle = pp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2; circle(0, 0, 3.4); ctx.fill(); ctx.stroke(); }
        break; }
      case 'brick': poly([L * 0.25, -6, L * 0.95, -6, L * 0.95, 6, L * 0.25, 6], pp.main, 1.5); ctx.strokeStyle = pp.edge; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(L * 0.6, -6); ctx.lineTo(L * 0.6, 0); ctx.moveTo(L * 0.25, 0); ctx.lineTo(L * 0.95, 0); ctx.stroke(); break;
      case 'snowball': blob(L * 0.55, 0, 8.5, pp); ctx.strokeStyle = pp.edge; ctx.lineWidth = 1; ctx.beginPath(); for (k = 0; k < 3; k++) { a = k * PI / 3; ctx.moveTo(L * 0.55 - Math.cos(a) * 5, -Math.sin(a) * 5); ctx.lineTo(L * 0.55 + Math.cos(a) * 5, Math.sin(a) * 5); } ctx.stroke(); break;
      case 'plasmaBolt': ctx.fillStyle = pp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.5; circle(L * 0.45, 0, 8); ctx.fill(); ctx.stroke(); ctx.fillStyle = pp.core; circle(L * 0.45, 0, 3.5); ctx.fill(); ctx.strokeStyle = pp.edge; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.ellipse(L * 0.45, 0, 11, 4, 0.5, 0, TAU); ctx.stroke(); poly([L * 0.7, -2.5, L * 1.0, -2.5, L * 1.0, 2.5, L * 0.7, 2.5], pp.edge, 1.2); break;
      case 'oddCrystal': poly([L * 0.2, 0, L * 0.55, -8, L * 1.05, 0, L * 0.55, 8], pp.main, 1.5); poly([L * 0.2, 0, L * 0.55, -8, L * 0.6, 0], pp.core, 1); break;
      case 'featherWhip': poly([0, 0, L * 0.45, -9, L * 1.0, -2, L * 0.55, 6], pp.main, 1.4); ctx.strokeStyle = pp.edge; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L * 0.95, -2); ctx.stroke(); break;
      case 'lightSword': poly([L * 0.3, -2.4, L * 1.12, -1.2, L * 1.2, 0, L * 1.12, 1.2, L * 0.3, 2.4], pp.core, 1.4); poly([L * 0.22, -6, L * 0.3, -6, L * 0.3, 6, L * 0.22, 6], pp.main, 1.2); stick(0, L * 0.22, 3); break;
      case 'shadowDagger': poly([L * 0.28, -2.6, L * 1.05, 0, L * 0.28, 2.6], pp.main, 1.4); poly([L * 0.2, -5, L * 0.28, -5, L * 0.28, 5, L * 0.2, 5], pp.edge, 1.2); stick(0, L * 0.2, 3.2); break;
      case 'phoenixFlame': poly([0, 0, L * 0.5, -9, L * 1.1, 0, L * 0.5, 9], pp.main, 1.4); poly([L * 0.2, 0, L * 0.55, -4, L * 0.85, 0, L * 0.55, 4], pp.core, 1); break;
      case 'dragonClaw': blob(L * 0.3, 0, 7.5, pp); ctx.lineCap = 'round'; for (k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(L * 0.45, k * 4.4); ctx.quadraticCurveTo(L * 0.8, k * 6.5, L * 1.05, k * 3); ctx.strokeStyle = P.ink; ctx.lineWidth = 4.6; ctx.stroke(); ctx.strokeStyle = pp.core; ctx.lineWidth = 2.2; ctx.stroke(); } break;
      case 'clockHand': {                                   // kim đồng hồ: mặt đồng hồ nhỏ + kim dài hướng ra trước
        blob(L * 0.3, 0, 7.5, pp); ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(L * 0.3, 0); ctx.lineTo(L * 0.3, -4.5); ctx.moveTo(L * 0.3, 0); ctx.lineTo(L * 0.3 + 3.5, 1.5); ctx.stroke();
        poly([L * 0.5, -1.4, L * 1.12, 0, L * 0.5, 1.4], P.timeAccent || '#E9C77B', 1.3); break; }
      case 'acidFlask': ctx.fillStyle = pp.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(L * 0.2, -3); ctx.lineTo(L * 0.55, -3); ctx.lineTo(L * 0.62, -8); ctx.lineTo(L * 1.0, -8); ctx.lineTo(L * 1.0, 8); ctx.lineTo(L * 0.62, 8); ctx.lineTo(L * 0.55, 3); ctx.lineTo(L * 0.2, 3); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = pp.main; ctx.beginPath(); ctx.rect(L * 0.66, -1, L * 0.34 - 1, 8); ctx.fill(); break;
      case 'chaosSketch': stick(0, L * 0.7, 2.6); poly([L * 0.7, -2.6, L * 1.0, 0, L * 0.7, 2.6], pp.main, 1.3); ctx.strokeStyle = pp.edge; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(L * 1.0, 0); ctx.bezierCurveTo(L * 1.15, -6, L * 1.2, 6, L * 1.35, 0); ctx.stroke(); break;
      case 'cardDeck': for (k = -1; k <= 1; k++) { ctx.save(); ctx.translate(L * 0.45, 0); ctx.rotate(k * 0.5); ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.3; ctx.beginPath(); K.rrect(-5, -10, 10, 14, 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = pp.main; ctx.beginPath(); ctx.arc(0, -4, 2.2, 0, TAU); ctx.fill(); ctx.restore(); } break;
      case 'loneScythe': stick(0, L * 0.95, 2.6); ctx.beginPath(); ctx.moveTo(L * 0.8, 0); ctx.quadraticCurveTo(L * 1.1, -12, L * 0.5, -14); ctx.quadraticCurveTo(L * 0.95, -6, L * 0.8, 0); ctx.closePath(); ctx.fillStyle = pp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.5; ctx.fill(); ctx.stroke(); break;
      case 'holySword': poly([L * 0.3, -2.8, L * 1.15, -1.4, L * 1.25, 0, L * 1.15, 1.4, L * 0.3, 2.8], pp.core, 1.4); ctx.strokeStyle = pp.edge; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L * 0.35, 0); ctx.lineTo(L * 1.1, 0); ctx.stroke(); poly([L * 0.22, -7, L * 0.3, -7, L * 0.3, 7, L * 0.22, 7], pp.main, 1.2); stick(0, L * 0.22, 3); break;
      case 'techGun': poly([L * 0.1, -6, L * 0.62, -6, L * 0.62, 6, L * 0.1, 6], pp.main, 1.5); poly([L * 0.62, -3, L * 1.05, -3, L * 1.05, 3, L * 0.62, 3], pp.edge, 1.3); ctx.fillStyle = pp.core; ctx.beginPath(); ctx.arc(L * 0.3, 0, 2.6, 0, TAU); ctx.fill(); break;
      case 'angelBow': {
        var wdb = wd || {}, ch1 = p.weaponMode === 1 && wdb.maxHold > 0 ? clamp01((p.weaponCharge || 0) / wdb.maxHold) : 0, bx = L * 0.55, bh = L * 0.62, pull = 9 * ch1;
        ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(L * 0.2, -bh); ctx.quadraticCurveTo(bx + L * 0.45, 0, L * 0.2, bh);             // thân cung cong ra trước
        ctx.strokeStyle = P.ink; ctx.lineWidth = 5.4; ctx.stroke(); ctx.strokeStyle = pp.main; ctx.lineWidth = 3; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(L * 0.2, -bh); ctx.lineTo(L * 0.2 - pull * 2.2, 0); ctx.lineTo(L * 0.2, bh);                           // dây: căng dần ở mode 1
        ctx.strokeStyle = P.ink; ctx.lineWidth = 1.8; ctx.stroke();
        if (ch1 > 0.02) { var ax = L * 0.2 - pull * 2.2; ctx.beginPath(); ctx.moveTo(ax, 0); ctx.lineTo(L * 1.05, 0); ctx.strokeStyle = P.ink; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = pp.core; ctx.lineWidth = 1.8; ctx.stroke();
          poly([L * 1.2, 0, L * 1.0, -4, L * 1.0, 4], pp.main, 1.2); }
        break; }
      default: ctx.fillStyle = pp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.5; ctx.beginPath(); K.rrect(0, -3.5, 14, 7, 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function owns(kind) { return !!SHOTS[kind]; }

  // ---------------- sự kiện: nổ theo hệ ----------------
  function bind() {
    var E = Game.Events;
    if (!E) return;
    offs.forEach(function (off) { off(); });
    offs.length = 0;
    offs.push(E.on('shoot', function () { shootT = performance.now() / 1000; }));
    offs.push(E.on('skillCast', function (e) { if (e && (e.id === 'featherWings' || (Game.state && Game.state.player.loadout && Game.state.player.loadout[e.key] === 'featherWings'))) wingT = WING_DUR; }));
    offs.push(E.on('skillExplosion', function (e) {
      if (!e) return;
      var el = (e.element && NEW_ELS.indexOf(e.element) >= 0) ? e.element : KIND_EL[e.kind];
      if (!el) return;
      var p = pal(el), r = e.radius || 100;
      K.addFx(5, e.x, e.y, 0, 0, 0.5, r, p.main); K.addFx(2, e.x, e.y, 0, 0, 0.6, r * 1.15, P.ink);
      if (el === 'light' || el === 'angel') K.addFx(3, e.x, e.y, 0, 0, 0.22, r * 0.5, p.core);
      K.burst(e.x, e.y, p.main, el === 'dark' ? 18 : 24, 300, r * 0.4, p.edge);
    }));
  }

  function init(kit) {
    K = kit; ctx = K.ctx; P = K.P; CFG = K.CFG;
    bind();
  }

  Game.RenderElements3 = { init: init, drawGround: drawGround, drawMid: drawMid, drawTop: drawTop, drawBullets: drawBullets, drawWeapon: drawWeapon, owns: owns };
})(window.Game);
