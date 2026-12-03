/* render-elements6.js — Model B: Ác quỷ, Kiếm, Công nghệ — SPEC §24.7. State do el-demon.js / el-sword.js / el-tech.js cấp (xem comment đầu các file đó).
 * Cùng kiểu render-elements5: init(kit), drawGround/drawMid/drawTop, drawBullets (sóng kiếm), owns(kind).
 * Hình tức thời (cone/rect qua ctx.emitShape, element 'demon' | 'tech') do render-elements2.js vẽ theo màu hệ. Chỉ ĐỌC Game.state; không cấp phát mỗi frame. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';
  if (Game.RenderElements6) return;

  var TAU = Math.PI * 2, PI = Math.PI;
  var K, ctx, P, CFG;
  var offs = [];
  var DASH = [2, 7], NONE = [];
  var DARK = '#4A3A5C', RED = '#E07A7A';
  var TRACER_MAX = 12, tracers = [], tracerHead = 0;       // tia đạn tháp pháo: từ tháp tới điểm nổ
  var STAR_POINTS = 5;
  var PX = 0, PY = 0;

  function clamp01(u) { return u < 0 ? 0 : (u > 1 ? 1 : u); }
  function frac(v) { return v - Math.floor(v); }
  function pal(el) { return P.pal[el] || P.pal.fire; }
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function onScreen(x, y, m) {
    return x > K.camX - K.VIEW.w / 2 - m && x < K.camX + K.VIEW.w / 2 + m && y > K.camY - K.VIEW.h / 2 - m && y < K.camY + K.VIEW.h / 2 + m;
  }
  function dashOn(on) { ctx.setLineDash(on ? DASH : NONE); }
  function lp(o, alpha, k) { var pk = 'prev' + k.toUpperCase(); return o[pk] !== undefined ? o[pk] + (o[k] - o[pk]) * alpha : o[k]; }
  function ring2(x, y, r, col, a, w) {
    ctx.globalAlpha = a; ctx.lineCap = 'round'; circle(x, y, r); ctx.strokeStyle = P.ink; ctx.lineWidth = w + 2.5; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); ctx.globalAlpha = 1;
  }
  function swordGlyph(x, y, ang, len, blade, edge) {          // kiếm: lưỡi nhọn + chắn tay + chuôi; mũi hướng theo ang
    var c = Math.cos(ang), s = Math.sin(ang), w = len * 0.09;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.fillStyle = blade; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(x + c * len, y + s * len); ctx.lineTo(x + c * len * 0.25 - s * w, y + s * len * 0.25 + c * w); ctx.lineTo(x + c * len * 0.25 + s * w, y + s * len * 0.25 - c * w); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + c * len * 0.25 - s * w * 2.4, y + s * len * 0.25 + c * w * 2.4); ctx.lineTo(x + c * len * 0.25 + s * w * 2.4, y + s * len * 0.25 - c * w * 2.4);
    ctx.strokeStyle = P.ink; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = edge; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + c * len * 0.25, y + s * len * 0.25); ctx.lineTo(x, y);
    ctx.strokeStyle = P.ink; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = edge; ctx.lineWidth = 2.6; ctx.stroke();
  }

  // =====================================================================  ÁC QUỶ
  function drawRifts(state, t) {                                // khe nứt địa ngục: đường nứt zích zắc phát sáng đỏ trên nền tím than
    var rs = state.hellRifts, n = rs ? rs.length : 0, i, o, dp = pal('demon'), f, k, j, segs, L, off, sp, px, py;
    for (i = 0; i < n; i++) {
      o = rs[i];
      if (!o || !onScreen(o.x + Math.cos(o.angle) * o.length / 2, o.y + Math.sin(o.angle) * o.length / 2, o.length / 2 + 60)) continue;
      f = clamp01(Math.min(o.t / 0.15, (o.life - o.t) / 0.6));
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.angle); L = o.length;
      ctx.globalAlpha = 0.16 * f; ctx.fillStyle = DARK; ctx.fillRect(0, -o.width / 2, L, o.width);
      dashOn(true); ctx.lineDashOffset = -t * 14; ctx.globalAlpha = 0.6 * f; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.8; ctx.strokeRect(0, -o.width / 2, L, o.width); dashOn(false);
      segs = Math.max(8, (L / 38) | 0);
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      for (k = 0; k < 3; k++) {                                 // 3 lớp: mực dày → đỏ → lõi sáng
        ctx.beginPath(); ctx.moveTo(0, 0);
        for (j = 1; j <= segs; j++) { off = (((j * 7919 + (i + 1) * 104729) % 100) / 100 - 0.5) * o.width * 0.55; ctx.lineTo(L * j / segs, j === segs ? 0 : off); }
        ctx.globalAlpha = f; ctx.strokeStyle = k === 0 ? P.ink : (k === 1 ? dp.main : '#FFD0C8'); ctx.lineWidth = k === 0 ? 11 : (k === 1 ? 6.5 : 2.2); ctx.stroke();
      }
      for (k = 0; k < 8; k++) {                                 // tàn lửa địa ngục bay lên
        sp = frac(t * 0.8 + k * 0.211 + i * 0.1); px = frac(k * 0.618 + i * 0.3) * L; py = (frac(k * 0.37) - 0.5) * o.width * 0.6 - sp * 22;
        ctx.globalAlpha = 0.9 * f * (1 - sp); ctx.fillStyle = k & 1 ? dp.main : dp.core; circle(px, py, 2.4 * (1 - sp) + 1); ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawXMarks(state, t) {                               // dấu X lưu 7s: mỗi phần tử là một vệt (2 vệt/dấu), mờ dần; viền nét đứt báo vùng gây sát thương
    var ms = state.xMarks, n = ms ? ms.length : 0, i, o, f, dp = pal('demon'), hw;
    for (i = 0; i < n; i++) {
      o = ms[i];
      if (!o || !onScreen(o.x, o.y, o.length * 0.6)) continue;
      f = o.maxLife > 0 ? clamp01(Math.min(o.life / 1.0, o.life / o.maxLife * 2)) : 1; hw = o.width / 2;
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.angle);
      ctx.globalAlpha = 0.22 * f; ctx.fillStyle = DARK; ctx.beginPath(); ctx.moveTo(-o.length / 2, 0); ctx.quadraticCurveTo(0, -hw * 1.2, o.length / 2, 0); ctx.quadraticCurveTo(0, hw * 1.2, -o.length / 2, 0); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 0.8 * f; ctx.lineCap = 'round'; ctx.strokeStyle = P.ink; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-o.length / 2, 0); ctx.lineTo(o.length / 2, 0); ctx.stroke();
      ctx.strokeStyle = dp.main; ctx.lineWidth = 2; ctx.stroke();
      dashOn(true); ctx.lineDashOffset = -t * 12; ctx.globalAlpha = 0.5 * f; ctx.strokeStyle = P.inkSoft; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-o.length / 2, -hw); ctx.lineTo(o.length / 2, -hw); ctx.moveTo(-o.length / 2, hw); ctx.lineTo(o.length / 2, hw); ctx.stroke(); dashOn(false);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawDemonX(state) {                                  // chữ X siêu lớn: nhát / rồi \, mỗi nhát lưỡi đen viền đỏ, mờ dần sau khi chém
    var d = state.demonX;
    if (!d || !(d.length > 0)) return;
    var dp = pal('demon'), n = d.n || 3, k, a, off, life, u;
    for (k = 0; k < Math.min(d.k, n); k++) {
      a = (k < n - 1) ? -PI / 4 : PI / 4;                       // 2 nhát '/' rồi '\'
      off = (k < n - 1) ? (k - (n - 2) / 2) * (d.gap || 20) : 0;
      u = clamp01((d.t - k * 0.15) / 0.5); life = 1 - u * u;
      ctx.save(); ctx.translate(d.x - Math.sin(a) * off, d.y + Math.cos(a) * off); ctx.rotate(a);
      ctx.globalAlpha = life; ctx.lineJoin = 'round';
      ctx.fillStyle = DARK; ctx.strokeStyle = P.ink; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-d.length / 2, 0); ctx.quadraticCurveTo(0, -d.width / 2, d.length / 2, 0); ctx.quadraticCurveTo(0, d.width * 0.12, -d.length / 2, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = dp.main; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-d.length / 2, 0); ctx.quadraticCurveTo(0, -d.width / 2, d.length / 2, 0); ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawBlackLightning(state) {                          // sét đen: tia zích zắc đen tím tới các điểm cụm đông; vòng nổ tại điểm
    var b = state.blackLightning;
    if (!b || !b.pts) return;
    var dp = pal('demon'), k, q, dx, dy, L, segs, nx, ny, j, off, u, f, n = Math.min(b.k, b.pts.length);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (k = 0; k < n; k++) {
      q = b.pts[k]; if (!q) continue;
      u = clamp01((b.t - k * (b.interval || 0.12)) / 0.45); f = 1 - u;
      if (f <= 0.02) continue;
      dx = q.x - b.x; dy = q.y - b.y; L = Math.sqrt(dx * dx + dy * dy) || 1; nx = -dy / L; ny = dx / L; segs = Math.max(4, Math.min(14, (L / 30) | 0));
      ctx.beginPath(); ctx.moveTo(b.x, b.y);
      for (j = 1; j < segs; j++) { off = (Math.random() * 2 - 1) * Math.min(16, L * 0.06 + 4); ctx.lineTo(b.x + dx * j / segs + nx * off, b.y + dy * j / segs + ny * off); }
      ctx.lineTo(q.x, q.y);
      ctx.globalAlpha = f; ctx.strokeStyle = P.ink; ctx.lineWidth = 8; ctx.stroke(); ctx.strokeStyle = DARK; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = '#B58FE0'; ctx.lineWidth = 1.8; ctx.stroke();
      ring2(q.x, q.y, (b.radius || 90) * (0.4 + 0.6 * u), dp.main, 0.8 * f, 2.4);
    }
    ctx.globalAlpha = 1;
  }

  function drawRebirth(state, alpha, t) {                       // Hồi sinh: lưỡi hái đỏ quét vòng quanh người chơi (freeze) rồi hào quang đỏ (buff)
    var r = state.rebirth, p = state.player;
    if (!r) return;
    var dp = pal('demon'), x = p.prevX + (p.x - p.prevX) * alpha, y = p.prevY + (p.y - p.prevY) * alpha, u, a, k, f, s;
    if (r.phase === 'freeze') {                                // Trùng sinh: 3 thanh kiếm từ 3 phía (cách 120°) lao vào người chơi trong lúc bất động
      u = clamp01(r.t / (r.freeze || 1)); var e = u * u * (3 - 2 * u), base = -PI / 2, R = 190 * (1 - e) + 12, sg;
      ctx.globalAlpha = 0.18 + 0.2 * u; ctx.fillStyle = DARK; circle(x, y, 46 + 14 * u); ctx.fill(); ctx.globalAlpha = 1;
      for (k = 0; k < 3; k++) {
        a = base + k * TAU / 3; sg = 70 + 18 * e;
        ctx.globalAlpha = 0.25; ctx.strokeStyle = dp.main; ctx.lineWidth = 4; ctx.lineCap = 'round'; dashOn(true); ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 200, y + Math.sin(a) * 200); ctx.lineTo(x, y); ctx.stroke(); dashOn(false); ctx.globalAlpha = 1;   // đường lao báo trước
        swordGlyph(x + Math.cos(a) * (R + sg * 0.55), y + Math.sin(a) * (R + sg * 0.55), a + PI, sg, '#F5B8B8', RED);                                    // mũi kiếm hướng vào tâm
      }
      if (u > 0.82) { f = (u - 0.82) / 0.18; ring2(x, y, 20 + 50 * f, dp.main, 1 - f * 0.5, 3); }
      for (k = 0; k < 8; k++) { f = frac(t * 1.4 + k / 8); ctx.globalAlpha = (1 - f) * 0.8; ctx.fillStyle = dp.main; circle(x + Math.cos(k * 0.9 + t) * (24 + f * 50), y + Math.sin(k * 0.9 + t) * (24 + f * 50) - f * 12, 2.6); ctx.fill(); }
    } else {
      f = Math.min(1, (r.buff > 0 ? clamp01(r.buff / 1.5) : 1) + 0.3);
      ring2(x, y, 40 + 3 * Math.sin(t * 6), dp.main, 0.55 * f, 2.6);
      ctx.fillStyle = dp.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 1;
      for (k = 0; k < 6; k++) { s = frac(t * 0.9 + k / 6); ctx.globalAlpha = 0.9 * f; circle(x + Math.cos(k * 1.047 + t) * 26, y + 16 - s * 46, 2.4 * (1 - s) + 1); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }

  // =====================================================================  KIẾM
  function drawSwordFalls(state, t) {                           // Kiếm giáng: kiếm lớn rơi → cắm lại với vùng buff xanh bạc
    var fs = state.swordFalls, n = fs ? fs.length : 0, i, o, u, sp = pal('sword'), y, f;
    for (i = 0; i < n; i++) {
      o = fs[i];
      if (!o || !onScreen(o.x, o.y - 200, o.r + 300)) continue;
      if (!o.landed) {
        u = clamp01(o.t / (o.fall || 0.4));
        ctx.globalAlpha = 0.08 + 0.2 * u; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.ellipse(o.x, o.y + 4, o.r * 0.4 * (0.3 + 0.7 * u), o.r * 0.14 * (0.3 + 0.7 * u), 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1; K.dotRing(o.x, o.y, o.r, 0.3 + 0.5 * u, 2.2, -t * 10); ctx.globalAlpha = 1;
        y = o.y - (1 - u * u) * 560; swordGlyph(o.x, y, PI / 2, Math.max(90, o.r * 0.8), sp.core, sp.main);       // kích thước kiếm theo r của vùng
      } else {
        f = clamp01(o.left / 0.6);
        ctx.globalAlpha = 0.12 * f; ctx.fillStyle = sp.main; circle(o.x, o.y, o.r); ctx.fill(); ctx.globalAlpha = 1;
        ring2(o.x, o.y, o.r, sp.edge, 0.7 * f, 2.2); K.dotRing(o.x, o.y, o.r * 0.82, 0.5 * f, 2, t * 8);
        ctx.globalAlpha = f; swordGlyph(o.x, o.y + 6, -PI / 2, Math.max(40, o.r * 0.35), sp.core, sp.main);              // thanh kiếm cắm thẳng, mũi chúc xuống
        if (o.inside) ring2(o.x, o.y, o.r * 0.5 + 4 * Math.sin(t * 5), '#FFFFFF', 0.4 * f, 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  function starVertex(S, k) { var a = -PI / 2 + k * TAU / STAR_POINTS; PX = S.cx + Math.cos(a) * S.radius; PY = S.cy + Math.sin(a) * S.radius; }
  function drawStarSlash(state, t) {                            // Tinh kiếm: đường bay nét đứt + ngôi sao 5 cánh vẽ dần bằng các nhát
    var S = state.starSlash;
    if (!S) return;
    var sp = pal('sword'), k, ax, ay, cuts = S.cuts || STAR_POINTS, part, seg;
    dashOn(true); ctx.lineDashOffset = -t * 20; ctx.globalAlpha = 0.6; ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(S.ox, S.oy); ctx.lineTo(S.cx, S.cy); ctx.stroke(); dashOn(false); ctx.globalAlpha = 1;
    if (S.t < S.fly) return;
    ctx.globalAlpha = 0.1; ctx.fillStyle = sp.main; circle(S.cx, S.cy, S.radius); ctx.fill(); ctx.globalAlpha = 1;
    K.dotRing(S.cx, S.cy, S.radius, 0.5, 2, t * 8);
    ctx.lineJoin = 'round'; seg = (S.slash || 0.5) / cuts;
    for (k = 0; k < Math.min(S.cutsDone + 1, cuts); k++) {          // nhát k: đỉnh k → đỉnh k+2; nhát đang chém vẽ dở
      starVertex(S, k); ax = PX; ay = PY; starVertex(S, (k + 2) % STAR_POINTS);
      part = k < S.cutsDone ? 1 : clamp01(((S.t - S.fly) - k * seg) / seg);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + (PX - ax) * part, ay + (PY - ay) * part);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 8; ctx.stroke(); ctx.strokeStyle = sp.core; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = sp.main; ctx.lineWidth = 1.4; ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawDance(state, alpha, t) {                         // Vũ điệu kiếm: 12 kiếm đỏ xoay vòng → tụ về con trỏ → rơi lần lượt
    var D = state.dance;
    if (!D) return;
    var i, sw, x, y, a, n = D.swords ? D.swords.length : 0;
    if (D.phase === 'spin') {
      ctx.globalAlpha = 0.07; ctx.fillStyle = RED; circle(D.cx, D.cy, D.effR || 320); ctx.fill(); ctx.globalAlpha = 1;      // xoay quanh con trỏ (cx, cy)
      K.dotRing(D.cx, D.cy, D.effR || 320, 0.5, 2.2, t * 12); K.dotRing(D.cx, D.cy, D.ringR || 260, 0.4, 2, -t * 8);
    } else if (D.phase === 'gather') {
      K.dotRing(D.gx !== undefined ? D.gx : D.cx, D.gy !== undefined ? D.gy : D.cy, 50, 0.6, 2.2, t * 20);              // điểm gộp ngẫu nhiên (gx, gy)
    } else {
      var inp = state.input, tx = inp && typeof inp.aimX === 'number' ? inp.aimX : D.cx, ty = inp && typeof inp.aimY === 'number' ? inp.aimY : D.cy;   // nơi kiếm sẽ rơi = con trỏ hiện tại
      K.dotRing(tx, ty, D.dropR || 120, 0.6, 2.4, -t * 10);
    }
    ctx.globalAlpha = 1;
    for (i = 0; i < n; i++) {
      sw = D.swords[i]; x = sw.prevX !== undefined ? sw.prevX + (sw.x - sw.prevX) * alpha : sw.x; y = sw.prevY !== undefined ? sw.prevY + (sw.y - sw.prevY) * alpha : sw.y;
      if (!onScreen(x, y, 60)) continue;
      a = (D.phase === 'drop' || sw.phase === 'drop') ? PI / 2 : (sw.ang !== undefined ? sw.ang + PI / 2 : PI / 2);   // xoay: mũi theo tiếp tuyến; rơi: mũi chúc xuống
      swordGlyph(x, y, a, 44, '#F5B8B8', RED);
    }
  }

  // =====================================================================  CÔNG NGHỆ
  function drawTech(state, alpha) {
    var tp = pal('tech'), bs = state.techBeams, n = bs ? bs.length : 0, i, o, f, w, rs, k, x, y, a, aa, t = state.time;
    for (i = 0; i < n; i++) {                                   // laze: dải mint + lõi trắng, nhấp nháy nhẹ
      o = bs[i];
      if (!o || !onScreen(o.x + Math.cos(o.angle) * o.length / 2, o.y + Math.sin(o.angle) * o.length / 2, o.length / 2 + 40)) continue;
      f = clamp01(Math.min(o.t / 0.06, (o.life - o.t) / 0.25)); w = o.width * (0.85 + 0.15 * Math.sin(t * 60));
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.angle);
      ctx.globalAlpha = 0.4 * f; ctx.fillStyle = tp.main; ctx.fillRect(0, -w * 0.8, o.length, w * 1.6);
      ctx.globalAlpha = f; ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.strokeRect(0, -w / 2, o.length, w);
      ctx.fillStyle = tp.main; ctx.fillRect(0, -w / 2, o.length, w); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, -w * 0.18, o.length, w * 0.36);
      ctx.restore();
    }
    rs = state.pushRings; n = rs ? rs.length : 0;               // sóng đẩy v25: lưỡi sóng hình liềm dày + 2 vệt dội phía sau + vạch tốc độ
    for (i = 0; i < n; i++) {
      o = rs[i]; if (!o) continue; x = lp(o, alpha, 'x'); y = lp(o, alpha, 'y');
      if (!onScreen(x, y, o.r + 60)) continue;
      f = clamp01(Math.min(o.t / 0.06, (o.life - o.t) / 0.3)); a = Math.atan2(o.vy, o.vx);
      var R = o.r * (1 + 0.06 * Math.sin(t * 34 + i)), pop = o.t < 0.15 ? 1 + 0.35 * (1 - o.t / 0.15) : 1;   // vừa bắn ra: phồng mạnh
      ctx.globalAlpha = 0.1 * f; ctx.fillStyle = tp.main; circle(x, y, o.r); ctx.fill();   // vùng trúng thật
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(pop, pop); ctx.lineCap = 'round';
      for (k = 2; k >= 1; k--) {                                // vệt dội phía sau (mờ, mảnh dần)
        ctx.globalAlpha = f * (0.55 - k * 0.15); ctx.beginPath(); ctx.arc(-k * R * 0.32, 0, R * (1 - k * 0.1), -1.05, 1.05);
        ctx.strokeStyle = '#7EDC8E'; ctx.lineWidth = 9 - k * 3; ctx.stroke();
      }
      ctx.globalAlpha = 0.45 * f; ctx.fillStyle = '#BFF2C8';   // thân liềm
      ctx.beginPath(); ctx.arc(0, 0, R, -1.15, 1.15); ctx.arc(-R * 0.3, 0, R * 0.78, 1.0, -1.0, true); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = f; ctx.beginPath(); ctx.arc(0, 0, R, -1.15, 1.15);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 14; ctx.stroke(); ctx.strokeStyle = '#7EDC8E'; ctx.lineWidth = 10; ctx.stroke();
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, R + 1, -0.8, 0.8); ctx.stroke();
      ctx.globalAlpha = 0.8 * f; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.5;   // vạch tốc độ
      ctx.beginPath();
      for (k = -2; k <= 2; k++) { aa = R * (0.75 + 0.35 * frac(t * 3.1 + k * 0.37)); ctx.moveTo(-R * 0.35, k * R * 0.28); ctx.lineTo(-R * 0.35 - aa, k * R * 0.28); }
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawCubes(state, alpha, t) {                         // khối hút: hình vuông xoay, bay vòng cung rồi hút zombie (vòng chấm thu vào)
    var gs = state.gravCubes, n = gs ? gs.length : 0, i, o, x, y, tp = pal('tech'), u, k, s, h, a;
    for (i = 0; i < n; i++) {
      o = gs[i]; if (!o) continue; x = lp(o, alpha, 'x'); y = lp(o, alpha, 'y');
      if (!onScreen(x, y, (o.pullR || 260) + 20)) continue;
      if (o.phase === 'pull') {
        u = o.pullTime > 0 ? clamp01(o.pullT / o.pullTime) : 0;
        ctx.globalAlpha = 0.1; ctx.fillStyle = tp.main; circle(x, y, o.pullR); ctx.fill(); ctx.globalAlpha = 1;
        K.dotRing(x, y, o.pullR, 0.6, 2.2, t * 12);
        for (k = 0; k < 3; k++) { s = frac(t * 0.9 + k / 3); K.dotRing(x, y, o.pullR * (1 - s), 0.55 * (1 - s), 2, 0); }
        if (u > 0.7) ring2(x, y, o.blastR * (u - 0.5) * 2, tp.edge, 0.5 * (u - 0.7) / 0.3, 2);
        h = 16; a = t * 2;
      } else {
        u = o.flight > 0 ? clamp01(o.t / o.flight) : 1; h = 14; a = t * 8;
        ctx.globalAlpha = 0.15 + 0.1 * u; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.ellipse(o.fromX + (o.toX - o.fromX) * u, o.fromY + (o.toY - o.fromY) * u + 4, 14, 5, 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1; K.dotRing(o.toX, o.toY, o.pullR, 0.25 + 0.3 * u, 2, 0);
      }
      ctx.globalAlpha = 1; ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.lineJoin = 'round';
      ctx.fillStyle = tp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.6; ctx.beginPath(); K.rrect(-h, -h, h * 2, h * 2, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = tp.core; ctx.beginPath(); K.rrect(-h * 0.5, -h * 0.5, h, h, 2); ctx.fill(); ctx.strokeStyle = tp.edge; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawTurrets(state, alpha) {                          // tháp pháo: đế ngũ giác + nòng xoay theo angle, mọc lên / lặn xuống
    var ts = state.turrets, n = ts ? ts.length : 0, i, o, x, y, f, tp = pal('tech'), k, a, u;
    for (i = 0; i < n; i++) {
      o = ts[i]; if (!o) continue; x = lp(o, alpha, 'x'); y = lp(o, alpha, 'y');
      if (!onScreen(x, y, 60)) continue;
      f = clamp01(Math.min(o.age / 0.3, (o.life - o.age) / 0.4));
      ctx.globalAlpha = 0.2 * f; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.ellipse(x, y + 14, 22 * f, 8 * f, 0, 0, TAU); ctx.fill();
      ctx.save(); ctx.translate(x, y + (1 - f) * 20); ctx.globalAlpha = f; ctx.lineJoin = 'round';
      ctx.fillStyle = tp.edge; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.5; ctx.beginPath();
      for (k = 0; k < 5; k++) { a = -PI / 2 + k * TAU / 5; if (k) ctx.lineTo(Math.cos(a) * 18, Math.sin(a) * 18 + 4); else ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18 + 4); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = tp.main; circle(0, 0, 12); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.rotate(o.angle || 0); ctx.fillStyle = tp.core; ctx.beginPath(); K.rrect(4, -4.5, 20, 9, 2); ctx.fill(); ctx.stroke(); ctx.restore();
      u = o.interval > 0 ? clamp01(1 - (o.next || 0) / o.interval) : 0;                  // nạp đạn: vòng cung quanh tháp
      ctx.beginPath(); ctx.arc(0, 0, 16, -PI / 2, -PI / 2 + TAU * u); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
    }
    for (i = 0; i < TRACER_MAX; i++) {                          // tia đạn từ tháp tới điểm nổ
      o = tracers[i]; if (!o || o.t <= 0) continue;
      o.t -= K.fxDt; if (!(o.t > 0)) { o.t = 0; continue; }
      ctx.globalAlpha = o.t / 0.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(o.x1, o.y1); ctx.lineTo(o.x2, o.y2);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = tp.core; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawGround(state, alpha, t) {
    ctx = K.ctx;
    drawRifts(state, t);
    drawXMarks(state, t);
    drawSwordFalls(state, t);
    drawTech(state, alpha);
    drawCubes(state, alpha, t);
  }
  function drawMid(state, alpha, t) {
    ctx = K.ctx;
    drawTurrets(state, alpha);
    drawDance(state, alpha, t);
  }
  function drawTop(state, alpha, t) {
    ctx = K.ctx;
    drawDemonX(state);
    drawBlackLightning(state);
    drawStarSlash(state, t);
    drawRebirth(state, alpha, t);
  }

  // ---------------- đạn vũ khí: sóng kiếm (vệt kiếm xanh bạc hình lưỡi liềm dẹt) ----------------
  function drawBullets(state, alpha, wp) {
    if (wp !== P.pal.sword) return false;
    var bs = state.bullets, n = bs.length, i, b, x, y, r, a;
    ctx = K.ctx; ctx.lineCap = 'round';
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.kind === 'leaf' || b.style === 'feather') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (!onScreen(x, y, 60)) continue;
      r = b.r || 7; a = Math.atan2(b.vy, b.vx);
      ctx.beginPath(); ctx.arc(x - Math.cos(a) * r * 1.2, y - Math.sin(a) * r * 1.2, r * 2.6, a - 0.9, a + 0.9);
      ctx.strokeStyle = P.ink; ctx.lineWidth = Math.max(2.6, r * 0.55) + 2.2; ctx.stroke(); ctx.strokeStyle = wp.main; ctx.lineWidth = Math.max(2.6, r * 0.55); ctx.stroke();
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 1.2; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return true;
  }
  function owns() { return false; }

  // ---------------- sự kiện ----------------
  var KIND_EL = { blackBolt: 'demon', crescent: 'demon', demonX: 'demon', hellRift: 'demon', rebirth: 'demon', swordFall: 'sword', star: 'sword', swordDrop: 'sword', gravCube: 'tech', turret: 'tech' };
  function bind() {
    var E = Game.Events;
    if (!E) return;
    offs.forEach(function (off) { off(); });
    offs.length = 0;
    offs.push(E.on('pushHit', function (e) {                  // sóng đẩy trúng zombie: chớp trắng + vòng xanh + chấm văng theo hướng đẩy
      if (!e) return;
      K.addFx(3, e.x, e.y, 0, 0, 0.12, 16, '#FFFFFF'); K.addFx(5, e.x, e.y, 0, 0, 0.3, 46, '#7EDC8E');
      for (var j = 0; j < 6; j++) { var ja = e.a + (Math.random() - 0.5) * 1.2, js = 260 + Math.random() * 220; K.addFx(1, e.x, e.y, Math.cos(ja) * js, Math.sin(ja) * js, 0.35, 3 + Math.random() * 2, j & 1 ? '#7EDC8E' : P.ink); }
    }));
    offs.push(E.on('skillExplosion', function (e) {
      if (!e) return;
      var el = KIND_EL[e.kind]; if (!el) return;
      var p = pal(el), r = e.radius || 100, st = Game.state, ts, i, best = null, bd = 1e12, d, o;
      if (e.kind === 'crescent' || e.kind === 'hellRift' || e.kind === 'demonX') {       // hình riêng: sao chổi (skillShape cone) / khe nứt / chữ X — không vẽ đĩa, chỉ tàn lửa đen + hồng
        K.burst(e.x, e.y, DARK, 10, 190, e.kind === 'crescent' ? r * 0.25 : 40, p.main); K.addFx(3, e.x, e.y, 0, 0, 0.14, 14, p.core);
        return;
      }
      if (e.kind === 'blackBolt') { K.addFx(5, e.x, e.y, 0, 0, 0.4, r, DARK); K.addFx(2, e.x, e.y, 0, 0, 0.5, r * 1.1, P.ink); K.burst(e.x, e.y, '#B58FE0', 12, 220, r * 0.3, DARK); return; }
      if (e.kind === 'turret') {                                // tia từ tháp gần nhất tới điểm nổ
        ts = st && st.turrets;
        for (i = 0; ts && i < ts.length; i++) { d = (ts[i].x - e.x) * (ts[i].x - e.x) + (ts[i].y - e.y) * (ts[i].y - e.y); if (d < bd) { bd = d; best = ts[i]; } }
        if (best) { o = tracers[tracerHead]; tracerHead = (tracerHead + 1) % TRACER_MAX; o.x1 = best.x; o.y1 = best.y; o.x2 = e.x; o.y2 = e.y; o.t = 0.2; }
      }
      K.addFx(5, e.x, e.y, 0, 0, 0.5, r, p.main); K.addFx(2, e.x, e.y, 0, 0, 0.6, r * 1.15, P.ink);
      if (e.kind === 'rebirth' || e.kind === 'swordDrop' || e.kind === 'star') K.addFx(3, e.x, e.y, 0, 0, 0.2, r * 0.4, p.core);
      K.burst(e.x, e.y, p.main, 20, 300, r * 0.4, p.edge);
    }));
  }

  function init(kit) {
    K = kit; ctx = K.ctx; P = K.P; CFG = K.CFG;
    if (!tracers.length) for (var i = 0; i < TRACER_MAX; i++) tracers.push({ x1: 0, y1: 0, x2: 0, y2: 0, t: 0 });
    bind();
  }

  Game.RenderElements6 = { init: init, drawGround: drawGround, drawMid: drawMid, drawTop: drawTop, drawBullets: drawBullets, owns: owns };
})(window.Game);
