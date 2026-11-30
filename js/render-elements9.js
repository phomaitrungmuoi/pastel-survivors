/* render-elements9.js — Model B (v22c): hoạt ảnh làm lại cho Vũ trụ (cosmos), Dung nham (lava, kể cả Eruption) và Thiên nhiên (nature).
 * Cùng kiểu render-elements3..8: init(kit), drawGround/drawMid/drawTop. Chỉ ĐỌC Game.state (tên state: comment đầu el-cosmos/el-lava/el-nature.js).
 * Không cấp phát mỗi frame: hạt môi trường tính theo hàm băm (hash) của chỉ số + thời gian; hạt nổ đi qua K.burst/K.addFx (vòng đệm của render.js).
 * Game.lowFx (điện thoại) → giảm số hạt/bọt/lá còn khoảng một nửa. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';
  if (Game.RenderElements9) return;

  var TAU = Math.PI * 2, PI = Math.PI;
  var K, ctx, P, offs = [];
  var LAVA = '#F29B6B', LAVA_HOT = '#F6C76B', LAVA_RED = '#D9533E', LAVA_DARK = '#4A3F55', ROCK = '#8C6F66';
  var LEAF = '#8FCB7A', LEAF_L = '#B8E0A0', ROOT = '#8A6A48', ROOT_D = '#5E4630', WATER = '#7FD6C2', WATER_L = '#D6F5EC';
  var PLANET = {                                   // kiểu hành tinh → [màu chính, màu phụ/vằn, vòng?]
    mercury: ['#B9B2AA', '#8E8780', 0], venus: ['#F0D08A', '#E0A95E', 0], earth: ['#7FC4F0', '#8FCB7A', 0], mars: ['#E8805F', '#B85A40', 0],
    jupiter: ['#E8C08C', '#C98F5E', 0], saturn: ['#F2DFA8', '#D9BE7A', 1], uranus: ['#9FE3E8', '#6BC4CC', 2], leap: ['#8E8BE0', '#C9C6FF', 0]
  };

  function frac(v) { return v - Math.floor(v); }
  function hash(a, b) { return frac(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453); }
  function clamp01(u) { return u < 0 ? 0 : (u > 1 ? 1 : u); }
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function onScreen(x, y, m) { return x > K.camX - K.VIEW.w / 2 - m && x < K.camX + K.VIEW.w / 2 + m && y > K.camY - K.VIEW.h / 2 - m && y < K.camY + K.VIEW.h / 2 + m; }
  function ringInk(x, y, r, col, a, w) {
    ctx.globalAlpha = a; ctx.lineCap = 'round'; circle(x, y, r); ctx.strokeStyle = P.ink; ctx.lineWidth = w + 2.5; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); ctx.globalAlpha = 1;
  }
  function disc(x, y, r, fill, a) { ctx.globalAlpha = a === undefined ? 1 : a; ctx.fillStyle = fill; ctx.strokeStyle = P.ink; ctx.lineWidth = 2; circle(x, y, r); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1; }
  function nHalf(n) { return Game.lowFx ? Math.max(2, (n / 2) | 0) : n; }
  function lifeFade(o) { var m = o.maxLife || 0; return m > 0 ? clamp01(Math.min(o.life / 0.5, (m - o.life) / 0.25 + 0.3)) : 1; }

  // =====================================================================  DUNG NHAM
  function bubble(x, y, r, t, seed, f) {                  // bọt dung nham nổi lên rồi vỡ
    var s = frac(t * 0.6 + seed);
    ctx.globalAlpha = f * (s < 0.85 ? 0.95 : (1 - s) / 0.15);
    ctx.fillStyle = s > 0.5 ? LAVA_HOT : LAVA; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2;
    circle(x, y - s * 6, r * (0.4 + 0.6 * Math.min(1, s * 1.6))); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  function drawPool(o, i, t) {
    var f = lifeFade(o), r = o.r, k, nb = nHalf(6), a, w;
    ctx.globalAlpha = 0.95 * f; ctx.fillStyle = LAVA_DARK; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.4;
    ctx.beginPath();                                       // vỏ nguội sẫm viền lượn
    for (k = 0; k <= 16; k++) { a = k / 16 * TAU; w = r * (1 + 0.06 * Math.sin(a * 5 + t * 1.5 + i)); ctx.lineTo(o.x + Math.cos(a) * w, o.y + Math.sin(a) * w * 0.92); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = LAVA_RED; circle(o.x, o.y, r * 0.86); ctx.fill();
    ctx.fillStyle = LAVA; circle(o.x, o.y, r * (0.68 + 0.03 * Math.sin(t * 3 + i))); ctx.fill();
    ctx.fillStyle = LAVA_HOT; circle(o.x, o.y, r * (0.38 + 0.04 * Math.sin(t * 4 + i * 2))); ctx.fill(); ctx.globalAlpha = 1;
    for (k = 0; k < nb; k++) { a = hash(i, k) * TAU; bubble(o.x + Math.cos(a) * r * 0.6 * hash(k, i), o.y + Math.sin(a) * r * 0.5 * hash(k, i), 2.5 + hash(i + 1, k) * 3.5, t, hash(k, i + 3), f); }
  }
  function drawVents(state, t) {                           // ổ dung nham: vết nứt toả sáng rồi nổ
    var l = state.lavaVents, n = l ? l.length : 0, i, o, f, k, a, len;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o || !onScreen(o.x, o.y, o.r + 30)) continue;
      f = o.delay > 0 ? clamp01(o.t / o.delay) : 1;
      ctx.globalAlpha = 0.28 + 0.3 * f; ctx.fillStyle = LAVA; circle(o.x, o.y, o.r * (0.4 + 0.6 * f)); ctx.fill(); ctx.globalAlpha = 1;
      ctx.lineCap = 'round';
      for (k = 0; k < 7; k++) {                            // vết nứt toả ra, dài dần
        a = k / 7 * TAU + hash(i, k) * 0.6; len = o.r * (0.45 + 0.5 * f) * (0.7 + 0.3 * hash(k, i));
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x + Math.cos(a) * len * 0.55 + Math.sin(a * 3) * 4, o.y + Math.sin(a) * len * 0.55); ctx.lineTo(o.x + Math.cos(a) * len, o.y + Math.sin(a) * len);
        ctx.strokeStyle = P.ink; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = f > 0.6 ? LAVA_HOT : LAVA; ctx.lineWidth = 2.4; ctx.stroke();
      }
      ringInk(o.x, o.y, o.r, LAVA, 0.35 + 0.5 * f, 2.2);
      if (f > 0.7 && ((t * 12) | 0) % 2) { ctx.fillStyle = LAVA_HOT; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.4; circle(o.x + (hash(i, (t * 10) | 0) - 0.5) * 12, o.y - 6 - f * 6, 3); ctx.fill(); ctx.stroke(); }
    }
  }
  function lobPos(o, u) { return o.sx + (o.tx - o.sx) * u; }
  function drawLobs(state, t) {                            // cầu dung nham/đá bay parabol: cảnh báo + bóng dưới đất, vệt lửa phía sau
    var l = state.lavaLobs, n = l ? l.length : 0, i, o, u, x, y, gy, h, r, k, tu, tx, ty;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o) continue; u = o.flight > 0 ? clamp01(o.t / o.flight) : 1; r = o.r || 12;
      if (!onScreen(o.tx, o.ty, 80) && !onScreen(o.sx, o.sy, 80)) continue;
      ctx.lineCap = 'round';
      if (o.kind !== 'bomb' || u > 0.2) {                  // cảnh báo chỗ rơi: vòng đứt khép lại + bóng đen
        ctx.setLineDash([5, 6]); ringInk(o.tx, o.ty, r * (1.3 - 0.3 * u), LAVA_RED, 0.35 + 0.45 * u, 2); ctx.setLineDash([]);
        ctx.globalAlpha = 0.25 + 0.3 * u; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.ellipse(o.tx, o.ty, r * 0.7 * u + 3, r * 0.35 * u + 2, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      }
      h = Math.sin(u * PI) * (o.kind === 'rock' ? 130 : 100); gy = o.sy + (o.ty - o.sy) * u; x = lobPos(o, u); y = gy - h;
      for (k = 4; k >= 1; k--) {                           // vệt lửa: các chấm nhỏ dần phía sau
        tu = clamp01(u - k * 0.05); tx = lobPos(o, tu); ty = o.sy + (o.ty - o.sy) * tu - Math.sin(tu * PI) * (o.kind === 'rock' ? 130 : 100);
        ctx.globalAlpha = 0.5 - k * 0.1; ctx.fillStyle = k > 2 ? LAVA_RED : LAVA; circle(tx, ty, r * (0.75 - k * 0.1)); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (o.kind === 'rock') {                             // đá nóng: sẫm, nứt đỏ
        ctx.fillStyle = ROCK; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.4; ctx.lineJoin = 'round'; ctx.beginPath();
        for (k = 0; k < 7; k++) ctx.lineTo(x + Math.cos(k / 7 * TAU + t * 5 + i) * r * (k & 1 ? 0.8 : 1.1), y + Math.sin(k / 7 * TAU + t * 5 + i) * r * (k & 1 ? 0.8 : 1.1));
        ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.strokeStyle = LAVA; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x - r * 0.4, y - r * 0.2); ctx.lineTo(x + r * 0.1, y + r * 0.1); ctx.lineTo(x + r * 0.4, y - r * 0.1); ctx.stroke();
      } else {                                             // cầu dung nham: cam, lõi vàng, bóng sáng
        disc(x, y, r, LAVA); ctx.fillStyle = LAVA_HOT; circle(x + 1, y + 1, r * 0.5); ctx.fill(); ctx.fillStyle = '#FFF3C4'; circle(x - r * 0.3, y - r * 0.35, r * 0.2); ctx.fill();
      }
    }
  }
  function drawEruptionGround(v, t) {                      // vết nứt đất toả ra từ chân núi + vầng sáng
    var u = clamp01(v.t / (v.riseTime || 2)), k, a, len, R = (v.radius || 400) * 0.55, kk = Game.lowFx ? 9 : 14;
    ctx.globalAlpha = 0.25 + 0.15 * Math.sin(t * 6); ctx.fillStyle = LAVA; circle(v.x, v.y, R * 0.55 * (0.5 + 0.5 * u)); ctx.fill(); ctx.globalAlpha = 1;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (k = 0; k < kk; k++) {
      a = k / kk * TAU + hash(k, 2) * 0.4; len = R * (0.45 + 0.55 * hash(k, 5)) * Math.min(1, u * 1.6);
      ctx.beginPath(); ctx.moveTo(v.x, v.y); ctx.lineTo(v.x + Math.cos(a + 0.12) * len * 0.5, v.y + Math.sin(a + 0.12) * len * 0.5 * 0.8); ctx.lineTo(v.x + Math.cos(a) * len, v.y + Math.sin(a) * len * 0.8);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 7; ctx.stroke(); ctx.strokeStyle = LAVA_DARK; ctx.lineWidth = 4.5; ctx.stroke(); ctx.strokeStyle = (k & 1) ? LAVA : LAVA_HOT; ctx.lineWidth = 2; ctx.stroke();
    }
  }
  function mountain(v, t) {                                // núi lửa khổng lồ
    var rise = v.phase === 'rise' ? clamp01(v.t / (v.riseTime || 2)) : 1, e = 1 - (1 - rise) * (1 - rise);
    var bw = Math.min((v.radius || 420) * 0.5, 230) * (0.4 + 0.6 * e), H = bw * 1.35 * e, top = bw * 0.28, y0 = v.y + 20, yt = y0 - H, k, s, gl;
    var shakeX = rise < 1 ? Math.sin(t * 60) * 3 * (1 - rise) : 0, a, nj, ns;
    ctx.save(); ctx.translate(shakeX, 0);
    ctx.globalAlpha = 0.3; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.ellipse(v.x + 10, y0 + 6, bw * 1.1, bw * 0.22, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    ctx.lineJoin = 'round'; ctx.strokeStyle = P.ink; ctx.lineWidth = 4;
    ctx.fillStyle = '#7A5A52'; ctx.beginPath(); ctx.moveTo(v.x - bw, y0); ctx.lineTo(v.x - top, yt); ctx.lineTo(v.x + top, yt); ctx.lineTo(v.x + bw, y0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5E433F'; ctx.beginPath(); ctx.moveTo(v.x - bw, y0); ctx.lineTo(v.x - top, yt); ctx.lineTo(v.x - top * 0.1, yt); ctx.lineTo(v.x - bw * 0.15, y0); ctx.closePath(); ctx.fill();   // mảng tối bên trái
    ctx.strokeStyle = LAVA_DARK; ctx.lineWidth = 2;
    for (k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(v.x + (k - 1.5) * bw * 0.35, y0 - H * 0.1); ctx.lineTo(v.x + (k - 1.5) * top * 0.9, yt + H * 0.1); ctx.stroke(); }
    if (v.phase !== 'rise') {                              // dòng dung nham chảy xuống sườn
      for (k = 0; k < 3; k++) { s = (k - 1) * top * 0.9; ctx.strokeStyle = LAVA; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(v.x + s, yt + 4); ctx.lineTo(v.x + s * (1.6 + 0.4 * k), yt + H * (0.35 + 0.15 * Math.sin(t * 2 + k))); ctx.stroke(); }
    }
    gl = v.phase === 'rise' ? rise : 1;
    ctx.fillStyle = ROOT_D; ctx.strokeStyle = P.ink; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(v.x, yt, top, top * 0.38, 0, 0, TAU); ctx.fill(); ctx.stroke();   // miệng
    ctx.globalAlpha = 0.6 + 0.4 * gl; ctx.fillStyle = LAVA; ctx.beginPath(); ctx.ellipse(v.x, yt + 1, top * 0.8, top * 0.28, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = LAVA_HOT; ctx.beginPath(); ctx.ellipse(v.x, yt + 2, top * 0.5 + Math.sin(t * 9) * 2, top * 0.16, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    ctx.restore();
    if (v.phase === 'spit') {                              // tia dung nham bắn lên
      nj = nHalf(10);
      for (k = 0; k < nj; k++) {
        s = frac(t * 1.7 + hash(k, 1)); a = -PI / 2 + (hash(k, 4) - 0.5) * 1.2;
        ctx.globalAlpha = 1 - s * 0.7; ctx.fillStyle = k & 1 ? LAVA_HOT : LAVA; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.4;
        circle(v.x + Math.cos(a) * 150 * s * (0.6 + hash(k, 7)), yt + Math.sin(a) * 190 * s + 140 * s * s, 5 * (1 - s * 0.5)); ctx.fill(); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (v.phase !== 'rise') {                              // cột khói tro bay lên
      ns = nHalf(7);
      for (k = 0; k < ns; k++) { s = frac(t * 0.35 + k / ns); ctx.globalAlpha = 0.5 * (1 - s); ctx.fillStyle = '#9A8F9C'; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.6; circle(v.x + Math.sin(t + k * 2) * 18 * s, yt - 20 - s * 150, 14 + s * 22); ctx.fill(); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
  }

  // =====================================================================  THIÊN NHIÊN
  var rootPts = new Float32Array(13 * 3);
  function leafAt(x, y, a, r) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = LEAF; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(r * 0.6, -r * 0.55, r * 1.4, 0); ctx.quadraticCurveTo(r * 0.6, r * 0.55, 0, 0); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#5E8F55'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 1.1, 0); ctx.stroke(); ctx.restore();
  }
  function rootShape(x0, y0, ang, len, w, ext, t, seed, spiky) {   // rễ có đốt, gai, lá, cong vút; ext 0..1 = mức vươn ra
    var N = 12, k, u, px, py, nx, ny, ca = Math.cos(ang), sa = Math.sin(ang), off, ww, pass, pts = rootPts;
    for (k = 0; k <= N; k++) {
      u = k / N * ext; off = Math.sin(u * 3.2 + seed + t * 1.2) * len * 0.09 + u * u * len * 0.12 * (seed & 1 ? 1 : -1);
      pts[k * 3] = x0 + ca * len * u - sa * off; pts[k * 3 + 1] = y0 + sa * len * u + ca * off; pts[k * 3 + 2] = w * (1 - 0.7 * k / N);
    }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (pass = 0; pass < 2; pass++) {                    // mực dày bên dưới, nâu bên trên: từng đoạn để rễ thon dần
      for (k = 0; k < N; k++) {
        ctx.beginPath(); ctx.moveTo(pts[k * 3], pts[k * 3 + 1]); ctx.lineTo(pts[k * 3 + 3], pts[k * 3 + 4]);
        ctx.lineWidth = pass ? pts[k * 3 + 2] : pts[k * 3 + 2] + 3; ctx.strokeStyle = pass ? (k & 1 ? ROOT : '#9C7A55') : P.ink; ctx.stroke();
      }
    }
    for (k = 2; k < N; k += 2) {                          // đốt + gai/lá
      if (k > ext * N) break;
      px = pts[k * 3]; py = pts[k * 3 + 1]; ww = pts[k * 3 + 2];
      nx = -sa; ny = ca; if (k & 2) { nx = -nx; ny = -ny; }
      ctx.strokeStyle = ROOT_D; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(px + nx * ww * 0.5, py + ny * ww * 0.5); ctx.lineTo(px - nx * ww * 0.5, py - ny * ww * 0.5); ctx.stroke();
      if (spiky) { ctx.fillStyle = ROOT_D; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(px + nx * ww * 0.5 - ca * 3, py + ny * ww * 0.5 - sa * 3); ctx.lineTo(px + nx * (ww * 0.5 + 7) + ca * 2, py + ny * (ww * 0.5 + 7) + sa * 2); ctx.lineTo(px + nx * ww * 0.5 + ca * 3, py + ny * ww * 0.5 + sa * 3); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else leafAt(px + nx * ww * 0.5, py + ny * ww * 0.5, Math.atan2(ny, nx) + Math.sin(t * 3 + k) * 0.15, 8 + ww * 0.3);
    }
    k = Math.max(1, Math.round(ext * N));
    leafAt(pts[k * 3], pts[k * 3 + 1], ang + Math.sin(t * 4 + seed) * 0.3, 10);   // lá búp ở ngọn
  }
  function drawRootsWeapon(state, t) {
    var l = state.roots, n = l ? l.length : 0, i, o, f, ext;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o || !onScreen(o.x, o.y, o.len + 40)) continue;
      f = o.life > 0 ? clamp01(o.t / o.life) : 1; ext = f < 0.35 ? f / 0.35 : (f > 0.7 ? clamp01((1 - f) / 0.3) : 1);
      rootShape(o.x, o.y, o.angle, o.len, o.w || 14, ext, t, i, false);
      if (f < 0.45) ringInk(o.x + Math.cos(o.angle) * o.len * ext, o.y + Math.sin(o.angle) * o.len * ext, 10 + 30 * f, LEAF_L, 0.5 * (1 - f / 0.45), 2);
    }
  }
  function dustPuff(x, y, f, n) {                         // bụi đất toả ra khi rễ quật (f 0..1 theo thời gian)
    var k, a;
    for (k = 0; k < n; k++) { a = k / n * TAU + hash(k, 9); ctx.globalAlpha = 0.6 * (1 - f); ctx.fillStyle = '#C9B79A'; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2; circle(x + Math.cos(a) * (14 + 50 * f), y + Math.sin(a) * (8 + 28 * f) - f * 10, 5 + 6 * f); ctx.fill(); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  function drawRootField(state, t) {                      // R: rễ khổng lồ trồi lên, quật xuống có bụi, rút về
    var l = state.rootField, n = l ? l.length : 0, i, o, u, k, a, sl, q;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o || !onScreen(o.x, o.y, 160)) continue;
      u = o.t < o.rise ? clamp01(o.t / o.rise) : (o.t > o.life - 0.5 ? clamp01((o.life - o.t) / 0.5) : 1);
      ctx.fillStyle = '#7A5A3E'; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.ellipse(o.x, o.y + 6, 30 * u, 11 * u, 0, 0, TAU); ctx.fill(); ctx.stroke();   // đất nhô quanh gốc
      if (u < 1) dustPuff(o.x, o.y + 4, 1 - u, 5);
      sl = o.slam;
      for (k = 0; k < 3; k++) {
        a = sl ? Math.atan2(sl.y - o.y, sl.x - o.x) + (k - 1) * 0.12 : -PI / 2 + (k - 1) * 0.6 + Math.sin(t * 1.4 + i + k) * 0.1;
        rootShape(o.x + (k - 1) * 8, o.y, a, (sl ? Math.hypot(sl.x - o.x, sl.y - o.y) + 20 : 150) * (k === 1 ? 1 : 0.8), 22 - k * 3, u, t, i * 3 + k, true);
      }
      if (sl) { q = clamp01(sl.t / 0.45); ringInk(sl.x, sl.y, 20 + 80 * q, LEAF, 0.7 * (1 - q), 3); dustPuff(sl.x, sl.y, q, Game.lowFx ? 5 : 8); }
    }
  }
  function drawSpores(state, t) {                         // Q Bào tử: cục xanh nước, bóng parabol, giọt nước theo sau
    var l = state.spores, n = l ? l.length : 0, i, o, u, x, y, gy, h, r, k, tu;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o) continue; u = o.flight > 0 ? clamp01(o.t / o.flight) : 1; r = o.r || 9;
      gy = o.sy + (o.ty - o.sy) * u; x = o.sx + (o.tx - o.sx) * u; h = o.stage ? Math.sin(u * PI) * 70 : 0; y = gy - h;
      if (!onScreen(x, y, 40)) continue;
      if (o.stage) { ctx.globalAlpha = 0.25; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.ellipse(x, gy + 2, r * (1 - h / 140), r * 0.4, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; ringInk(o.tx, o.ty, r * 1.6 * (1 - u * 0.4), WATER, 0.3 + 0.4 * u, 1.8); }
      for (k = 1; k <= 3; k++) { tu = clamp01(u - k * 0.06); ctx.globalAlpha = 0.45 - k * 0.1; ctx.fillStyle = WATER; circle(o.sx + (o.tx - o.sx) * tu, o.sy + (o.ty - o.sy) * tu - (o.stage ? Math.sin(tu * PI) * 70 : 0), r * (0.8 - k * 0.15)); ctx.fill(); }
      ctx.globalAlpha = 1; disc(x, y, r * (1 + 0.08 * Math.sin(t * 14 + i)), WATER); ctx.fillStyle = WATER_L; circle(x - r * 0.3, y - r * 0.3, r * 0.3); ctx.fill();
    }
  }
  function drawStorms(state, t) {                         // E Bão lá: lốc lá hình nón cuốn xoáy
    var l = state.leafStorms, n = l ? l.length : 0, i, o, k, s, th, rad, ax, ay, ca, sa, nl = Game.lowFx ? 16 : 30, half, fade;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o || !onScreen(o.x, o.y, o.len + 40)) continue;
      ca = Math.cos(o.dir); sa = Math.sin(o.dir); half = (o.angle || 1.2) / 2; fade = clamp01(Math.min(o.t / 0.2, (o.life - o.t) / 0.4));
      ctx.globalAlpha = 0.16 * fade; ctx.fillStyle = LEAF_L; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.arc(o.x, o.y, o.len, o.dir - half, o.dir + half); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 0.6 * fade; ctx.setLineDash([8, 10]); ctx.lineDashOffset = -t * 40; ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.arc(o.x, o.y, o.len, o.dir - half, o.dir + half); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
      for (k = 0; k < nl; k++) {                          // lá xoáy quanh trục: s = vị trí dọc nón, th = góc xoáy
        s = frac(k / nl + t * 0.5 + hash(k, i) * 0.2); th = t * 7 + k * 2.4; rad = Math.sin(th) * s * Math.tan(half) * o.len * 0.85;
        ax = o.x + ca * s * o.len; ay = o.y + sa * s * o.len;
        ctx.globalAlpha = fade * (0.95 - 0.4 * s);
        leafAt(ax - sa * rad, ay + ca * rad, th + (k & 1 ? 0 : PI), 8 + 6 * s);
      }
    }
    ctx.globalAlpha = 1;
  }

  // =====================================================================  VŨ TRỤ
  function ringArc(rot, rx, ry, a0, a1, x, y) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.strokeStyle = P.ink; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, a0, a1); ctx.stroke();
    ctx.strokeStyle = '#E8C98A'; ctx.lineWidth = 3.4; ctx.stroke(); ctx.restore();
  }
  function planetBody(x, y, r, type) {
    var p = PLANET[type] || PLANET.earth, k;
    if (p[2] === 1) ringArc(-0.35, r * 1.9, r * 0.55, PI, TAU, x, y);   // nửa vành sau
    disc(x, y, r, p[0]);
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r - 1, 0, TAU); ctx.clip();
    ctx.fillStyle = p[1]; ctx.globalAlpha = 0.85;
    if (type === 'jupiter' || type === 'saturn' || type === 'venus') { for (k = -2; k <= 2; k += 2) ctx.fillRect(x - r, y + k * r * 0.28 - r * 0.1, r * 2, r * 0.22); }
    else if (type === 'earth') { circle(x - r * 0.25, y - r * 0.2, r * 0.45); ctx.fill(); circle(x + r * 0.4, y + r * 0.35, r * 0.3); ctx.fill(); }
    else if (type === 'mars' || type === 'mercury') { circle(x - r * 0.3, y - r * 0.25, r * 0.22); ctx.fill(); circle(x + r * 0.35, y + r * 0.25, r * 0.16); ctx.fill(); }
    else { ctx.fillRect(x - r, y - r * 0.1, r * 2, r * 0.2); }
    ctx.restore(); ctx.globalAlpha = 1;
    if (p[2] === 1) ringArc(-0.35, r * 1.9, r * 0.55, 0, PI, x, y);      // nửa vành trước
    else if (p[2] === 2) { ctx.save(); ctx.translate(x, y); ctx.rotate(1.2); ctx.strokeStyle = P.ink; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.5, r * 0.4, 0, 0, TAU); ctx.stroke(); ctx.strokeStyle = '#CFF6F8'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore(); }
    ctx.fillStyle = '#FFFFFF'; ctx.globalAlpha = 0.5; circle(x - r * 0.35, y - r * 0.4, r * 0.18); ctx.fill(); ctx.globalAlpha = 1;
  }
  function drawCosmosShots(state, alpha, t) {
    var l = state.cosmosShots, n = l ? l.length : 0, i, o, x, y, dx, dy, d, k, tl, ca, sa, p, r, s, w;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o) continue; x = o.prevX + (o.x - o.prevX) * alpha; y = o.prevY + (o.y - o.prevY) * alpha;
      if (!onScreen(x, y, 90)) continue;
      dx = o.dx || (o.x - o.prevX); dy = o.dy || (o.y - o.prevY); d = Math.hypot(dx, dy) || 1; ca = dx / d; sa = dy / d; p = PLANET[o.type] || PLANET.earth; r = o.r || 12;
      tl = r * 4.2;
      for (k = 0; k < 3; k++) {                           // vệt sao chổi: 3 dải thon chồng nhau
        w = r * (0.9 - k * 0.2); ctx.globalAlpha = 0.5 - k * 0.14; ctx.fillStyle = k ? p[1] : p[0]; ctx.beginPath();
        ctx.moveTo(x - sa * w, y + ca * w); ctx.lineTo(x - ca * tl * (1 - k * 0.2), y - sa * tl * (1 - k * 0.2)); ctx.lineTo(x + sa * w, y - ca * w); ctx.closePath(); ctx.fill();
      }
      for (k = 0; k < 3; k++) {                           // sao nhỏ lấp lánh dọc vệt
        s = frac(t * 1.5 + k / 3 + i * 0.3); ctx.globalAlpha = 1 - s; ctx.fillStyle = '#FFFFFF';
        ctx.beginPath(); ctx.moveTo(x - ca * tl * s - sa * 5, y - sa * tl * s + ca * 5); ctx.lineTo(x - ca * tl * s + 2, y - sa * tl * s); ctx.lineTo(x - ca * tl * s + sa * 5, y - sa * tl * s - ca * 5); ctx.lineTo(x - ca * tl * s - 2, y - sa * tl * s); ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 1; planetBody(x, y, r, o.type);
    }
  }
  function drawMeteorHoles(state, t) {                     // hố cảnh báo → thiên thạch lửa rơi chéo
    var l = state.cosmosHoles, n = l ? l.length : 0, i, o, f, fall, mx, my, k, r;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o || !onScreen(o.x, o.y, o.r + 200)) continue; r = o.r; f = o.delay > 0 ? clamp01(o.t / o.delay) : 1;
      ctx.globalAlpha = 0.28 + 0.3 * f; ctx.fillStyle = LAVA_DARK; ctx.beginPath(); ctx.ellipse(o.x, o.y, r, r * 0.7, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;   // hố sẫm
      ctx.setLineDash([6, 7]); ctx.lineDashOffset = -t * 20; ctx.strokeStyle = P.ink; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.ellipse(o.x, o.y, r, r * 0.7, 0, 0, TAU); ctx.stroke(); ctx.strokeStyle = LAVA; ctx.lineWidth = 2.4; ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = 0.5 * f; ctx.fillStyle = LAVA; ctx.beginPath(); ctx.ellipse(o.x, o.y, r * f, r * 0.7 * f, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      fall = o.delay > 0 ? clamp01((o.t - (o.delay - 0.45)) / 0.45) : 0;           // 0.45s cuối: thiên thạch lao xuống theo đường chéo
      if (fall > 0 && fall < 1) {
        mx = o.x - (1 - fall) * 260; my = o.y - (1 - fall) * 420;
        for (k = 4; k >= 1; k--) { ctx.globalAlpha = 0.5 - k * 0.1; ctx.fillStyle = k > 2 ? LAVA_RED : LAVA; circle(mx - k * 10, my - k * 16, r * 0.38 * (1 - k * 0.15)); ctx.fill(); }
        ctx.globalAlpha = 1; ctx.fillStyle = ROCK; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.4; ctx.beginPath();
        for (k = 0; k < 7; k++) ctx.lineTo(mx + Math.cos(k / 7 * TAU + t * 6) * r * 0.4 * (k & 1 ? 0.8 : 1.1), my + Math.sin(k / 7 * TAU + t * 6) * r * 0.4 * (k & 1 ? 0.8 : 1.1));
        ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = LAVA_HOT; circle(mx, my, r * 0.14); ctx.fill();
      }
    }
  }
  function drawNova(state, t) {                            // siêu tân tinh: vòng hút xoáy + lõi sao quay nhanh sáng dần
    var N = state.cosmosNova, u, k, a, s, R, arms = 4, steps = Game.lowFx ? 10 : 18, x, y, spin, cr, j;
    if (!N || !onScreen(N.x, N.y, N.r + 40)) return;
    u = N.fuse > 0 ? clamp01(N.t / N.fuse) : 1; R = N.r; spin = t * (2 + 10 * u * u);
    ctx.globalAlpha = 0.2 + 0.2 * u; ctx.fillStyle = '#2E2A55'; circle(N.x, N.y, R); ctx.fill(); ctx.globalAlpha = 1;
    ctx.setLineDash([12, 10]); ctx.lineDashOffset = t * 24; ringInk(N.x, N.y, R, '#8E8BE0', 0.9, 3.5); ctx.setLineDash([]);
    ctx.lineCap = 'round';
    for (k = 0; k < arms; k++) {                           // tay xoắn ốc thu vào lõi
      ctx.beginPath();
      for (j = 0; j <= steps; j++) { s = j / steps; a = k / arms * TAU + spin + (1 - s) * 5; x = N.x + Math.cos(a) * R * s; y = N.y + Math.sin(a) * R * s; if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.strokeStyle = P.ink; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = k & 1 ? '#C9C6FF' : '#8E8BE0'; ctx.lineWidth = 3; ctx.stroke();
    }
    cr = 22 + 34 * u;                                       // lõi sao: 8 cánh quay, đổi dần vàng → trắng
    ctx.save(); ctx.translate(N.x, N.y); ctx.rotate(spin * 1.6);
    ctx.globalAlpha = 0.35 + 0.4 * u; ctx.fillStyle = u > 0.7 ? '#FFFFFF' : '#F6E08A'; circle(0, 0, cr * 1.5); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = u > 0.6 ? '#FFFFFF' : '#F6C76B'; ctx.strokeStyle = P.ink; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.beginPath();
    for (k = 0; k < 16; k++) { a = k / 16 * TAU; s = k & 1 ? cr * 0.45 : cr * 1.25; ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s); }
    ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }

  // =====================================================================  HIỆU ỨNG NỔ (skillExplosion) + dịch chuyển Q
  function onExplosion(e) {
    if (!e) return; var r = e.radius || 80, c, k;
    switch (e.kind) {
      case 'cosmicBoom':
        c = (PLANET[e.planet] || PLANET.leap)[0]; K.addFx(5, e.x, e.y, 0, 0, 0.5, r, c); K.addFx(2, e.x, e.y, 0, 0, 0.6, r * 1.1, P.ink); K.addFx(3, e.x, e.y, 0, 0, 0.2, r * 0.35, '#FFFFFF');
        K.burst(e.x, e.y, c, nHalf(20), 280, r * 0.3, '#FFFFFF'); break;
      case 'meteorHole':
        K.addFx(5, e.x, e.y, 0, 0, 0.5, r, LAVA); K.addFx(2, e.x, e.y, 0, 0, 0.6, r * 1.15, P.ink); K.burst(e.x, e.y, LAVA, nHalf(18), 300, r * 0.4, ROCK); K.burst(e.x, e.y, '#C9B79A', nHalf(8), 120, r * 0.5, P.ink); break;
      case 'supernova':
        K.addFx(3, e.x, e.y, 0, 0, 0.35, r * 0.7, '#FFFFFF'); K.addFx(5, e.x, e.y, 0, 0, 0.8, r, '#C9C6FF');
        for (k = 0; k < 3; k++) K.addFx(2, e.x, e.y, 0, 0, 0.6 + k * 0.25, r * (1.1 + k * 0.35), k ? '#8E8BE0' : P.ink);
        K.burst(e.x, e.y, '#FFFFFF', nHalf(40), 520, r * 0.2, '#8E8BE0'); break;
      case 'lavaBurst':
        K.addFx(5, e.x, e.y, 0, 0, 0.5, r, LAVA); K.addFx(2, e.x, e.y, 0, 0, 0.55, r * 1.1, P.ink); K.burst(e.x, e.y, LAVA, nHalf(16), 260, r * 0.3, LAVA_HOT); break;
      case 'volcanoRise':
        K.addFx(2, e.x, e.y, 0, 0, 0.8, r * 0.9, P.ink); K.addFx(5, e.x, e.y, 0, 0, 0.8, r * 0.8, LAVA); K.burst(e.x, e.y, '#C9B79A', nHalf(30), 360, r * 0.4, ROCK); break;
      case 'volcanoBlast':
        K.addFx(3, e.x, e.y, 0, 0, 0.4, r * 0.5, '#FFFFFF'); K.addFx(5, e.x, e.y, 0, 0, 0.7, r, LAVA); K.addFx(2, e.x, e.y, 0, 0, 0.7, r * 1.15, P.ink); K.burst(e.x, e.y, LAVA, nHalf(40), 520, r * 0.3, ROCK); break;
      case 'volcanoEnd':
        K.burst(e.x, e.y, '#C9B79A', nHalf(24), 240, 120, ROCK); K.addFx(2, e.x, e.y, 0, 0, 0.7, 150, P.ink); break;
      case 'sporeBurst':
        K.addFx(5, e.x, e.y, 0, 0, 0.4, r, WATER); K.addFx(2, e.x, e.y, 0, 0, 0.45, r * 1.1, P.ink); K.burst(e.x, e.y, WATER, nHalf(10 + (e.stage || 0) * 4), 240, r * 0.3, WATER_L); break;
      case 'rootSlam':
        K.addFx(2, e.x, e.y, 0, 0, 0.5, r, P.ink); K.addFx(5, e.x, e.y, 0, 0, 0.45, r * 0.8, LEAF); K.burst(e.x, e.y, '#C9B79A', nHalf(14), 200, r * 0.4, ROOT); break;
      default: break;
    }
  }
  function onWarp(e) {                                     // Q Nhảy đối xứng: vệt dịch chuyển từ điểm đi tới điểm đến (chỉ khi đang giữ Vũ trụ)
    var st = Game.state, p = st && st.player, q = p && p.skills && p.skills.Q, d = q && Game.CONFIG.skills[q.id], k, u;
    if (!e || !(d && d.element === 'cosmos')) return;
    K.addFx(2, e.fromX, e.fromY, 0, 0, 0.5, 60, '#8E8BE0'); K.addFx(2, e.x, e.y, 0, 0, 0.5, 70, '#8E8BE0');
    for (k = 0; k < nHalf(14); k++) { u = k / 14; K.addFx(k & 1 ? 1 : 0, e.fromX + (e.x - e.fromX) * u, e.fromY + (e.y - e.fromY) * u, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, 0.5 + u * 0.3, 3 + Math.random() * 3, k % 3 ? '#C9C6FF' : '#FFFFFF'); }
  }
  function bind() {
    var E = Game.Events; if (!E) return;
    offs.forEach(function (off) { off(); }); offs.length = 0;
    offs.push(E.on('skillExplosion', onExplosion));
    offs.push(E.on('playerWarp', onWarp));
  }

  // =====================================================================  điểm vào
  function drawGround(state, alpha, t) {
    var l = state.lavaPools, n = l ? l.length : 0, i, v = state.volcano;
    ctx = K.ctx;
    for (i = 0; i < n; i++) if (l[i] && onScreen(l[i].x, l[i].y, l[i].r + 30)) drawPool(l[i], i, t);
    drawVents(state, t);
    if (v) drawEruptionGround(v, t);
    drawMeteorHoles(state, t);
    drawRootField(state, t);
    drawNova(state, t);
  }
  function drawMid(state, alpha, t) {
    ctx = K.ctx;
    if (state.volcano && onScreen(state.volcano.x, state.volcano.y, 320)) mountain(state.volcano, t);
    drawRootsWeapon(state, t); drawSpores(state, t); drawStorms(state, t);
    drawCosmosShots(state, alpha, t);
  }
  function drawTop(state, alpha, t) { ctx = K.ctx; drawLobs(state, t); }
  function init(kit) { K = kit; ctx = K.ctx; P = K.P; bind(); }

  Game.RenderElements9 = { init: init, drawGround: drawGround, drawMid: drawMid, drawTop: drawTop };
})(window.Game);
