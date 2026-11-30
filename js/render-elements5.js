/* render-elements5.js — Model B: Acid, Hỗn loạn, Ảo ảnh + Bánh răng thời gian (clockwork) — SPEC §24.1, §24.7.
 * Cùng kiểu render-elements3/4: init(kit), drawGround/drawMid/drawTop, drawBullets, drawZombie (acid / mê hoặc / dễ tổn thương), owns(kind).
 * Tên state của 3 hệ mới do Dev đặt: sửa bảng ZONES / SHOTS / KIND_EL bên dưới khi có tên thật. clockwork theo SPEC: state.clockworks [{x,y,r,t,dur}].
 * Chỉ ĐỌC Game.state; không cấp phát mỗi frame. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';
  if (Game.RenderElements5) return;

  var TAU = Math.PI * 2, PI = Math.PI;
  var K, ctx, P, CFG;
  var offs = [];
  var DASH = [2, 7], NONE = [];
  var NEW_ELS = ['acid', 'chaos', 'illusion'];
  var texts = [], textHead = 0, TEXT_MAX = 16;          // chữ "tíc" vàng khi Kim đồng hồ kết liễu (event zombieExecuted)

  // vùng tồn tại (state.<tên>[] { x, y, r, life, maxLife }) → hệ
  var ZONES = { acidPuddles: 'acid', entropies: 'chaos' };      // entropies {x,y,r,maxR,t,dur}: sóng lan; acidPuddles {x,y,r,life,maxLife}
  var ZONE_KEYS = Object.keys(ZONES);
  // đạn kỹ năng (state.skillShots[].kind) → hệ; 'orb' = cầu + vệt, 'disc' = đĩa xoay
  var SHOTS = {
    acidFlask: { el: 'acid', form: 'orb' }, acidBomb: { el: 'acid', form: 'orb' }, acidDisc: { el: 'acid', form: 'disc' }, acidChain: { el: 'acid', form: 'disc' },
    chaosFusion: { el: 'chaos', form: 'orb' }, chaosOrb: { el: 'chaos', form: 'orb' }
  };           // acidFlask/acidBomb = bình bay vòng cung (skillShots); acidDiscs, sketches, cards, fusion... có mảng riêng ở drawSpecial
  var KIND_EL = { acid: 'acid', entropy: 'chaos', fusion: 'chaos', veil: 'illusion', clone: 'illusion', acidBomb: 'acid', acidFlask: 'acid', acidRain: 'acid', clockwork: 'time', entropy: 'chaos', fusion: 'chaos', veil: 'illusion', tesseract: 'illusion', mirror: 'illusion', clone: 'illusion' };

  function clamp01(u) { return u < 0 ? 0 : (u > 1 ? 1 : u); }
  function frac(v) { return v - Math.floor(v); }
  function pal(el) { return P.pal[el] || P.pal.fire; }
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function onScreen(x, y, m) {
    return x > K.camX - K.VIEW.w / 2 - m && x < K.camX + K.VIEW.w / 2 + m && y > K.camY - K.VIEW.h / 2 - m && y < K.camY + K.VIEW.h / 2 + m;
  }
  function dashOn(on) { ctx.setLineDash(on ? DASH : NONE); }
  function ring2(x, y, r, col, a, w) {
    ctx.globalAlpha = a; ctx.lineCap = 'round'; circle(x, y, r); ctx.strokeStyle = P.ink; ctx.lineWidth = w + 2.5; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); ctx.globalAlpha = 1;
  }

  // ---------------- vùng: vũng acid (bong bóng), màn ảo ảnh (lấp lánh), tesseract, sóng entropy ----------------
  function drawZones(state, t) {
    var ki, list, n, i, o, el, p, f, k, s, px, py, r;
    for (ki = 0; ki < ZONE_KEYS.length; ki++) {
      list = state[ZONE_KEYS[ki]]; n = list ? list.length : 0;
      if (!n) continue;
      el = ZONES[ZONE_KEYS[ki]]; p = pal(el);
      for (i = 0; i < n; i++) {
        o = list[i];
        if (!o || !(o.r > 0)) continue;
        r = o.r;
        if (!onScreen(o.x, o.y, r * 1.2)) continue;
        f = o.maxLife > 0 ? clamp01(Math.min(o.life / 0.5, (o.maxLife - o.life) / 0.25 + 0.2)) : (o.maxR > 0 ? 1 - clamp01(o.r / o.maxR) * 0.7 : 1);
        ctx.globalAlpha = (0.15 + 0.04 * Math.sin(t * 6 + i)) * f; ctx.fillStyle = p.main; circle(o.x, o.y, r); ctx.fill();
        ctx.globalAlpha = 1; ring2(o.x, o.y, r, p.edge, 0.7 * f, 2); K.dotRing(o.x, o.y, r * 0.88, 0.6 * f, 2, t * 10);
        for (k = 0; k < 6; k++) {                  // acid: bong bóng nổi lên · ảo ảnh/hỗn loạn: tia lấp lánh
          s = frac(t * 0.7 + k * 0.29 + i * 0.13);
          px = o.x + (frac(k * 0.618 + i * 0.31) * 2 - 1) * r * 0.75; py = o.y + (frac(k * 0.37 + i * 0.1) * 2 - 1) * r * 0.5 - s * 18;
          ctx.globalAlpha = 0.85 * f * (1 - s); ctx.fillStyle = k & 1 ? p.core : p.edge; ctx.strokeStyle = P.ink; ctx.lineWidth = 1;
          if (el === 'acid') { circle(px, py, 2 + 4 * s); ctx.fill(); ctx.stroke(); }
          else { ctx.beginPath(); ctx.moveTo(px, py - 4); ctx.lineTo(px + 1.4, py - 1.4); ctx.lineTo(px + 4, py); ctx.lineTo(px + 1.4, py + 1.4); ctx.lineTo(px, py + 4); ctx.lineTo(px - 1.4, py + 1.4); ctx.lineTo(px - 4, py); ctx.lineTo(px - 1.4, py - 1.4); ctx.closePath(); ctx.fill(); }
        }
        ctx.globalAlpha = 1;
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawTesseract(o, t) {                     // 2 hình vuông lồng xoay + nối đỉnh = lập phương 4 chiều
    var p = pal('illusion'), a = t * 0.9, s1 = 26, s2 = 15, k, c = Math.cos(a), sn = Math.sin(a), b = -a * 1.3, cb = Math.cos(b), sb = Math.sin(b), ox, oy, s, ca, sa;
    ctx.lineJoin = 'round'; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.6; ctx.fillStyle = p.core;
    ctx.beginPath();
    for (k = 0; k < 4; k++) {
      ox = (k & 1 ? 1 : -1); oy = (k & 2 ? 1 : -1);
      ctx.moveTo(o.x + (ox * s1) * c - (oy * s1) * sn, o.y + (ox * s1) * sn + (oy * s1) * c);
      ctx.lineTo(o.x + (ox * s2) * cb - (oy * s2) * sb, o.y + (ox * s2) * sb + (oy * s2) * cb);
    }
    ctx.stroke();
    for (k = 0; k < 2; k++) {
      s = k ? s2 : s1; ca = k ? cb : c; sa = k ? sb : sn;
      ctx.beginPath();
      ctx.moveTo(o.x + (-s) * ca - (-s) * sa, o.y + (-s) * sa + (-s) * ca); ctx.lineTo(o.x + s * ca - (-s) * sa, o.y + s * sa + (-s) * ca);
      ctx.lineTo(o.x + s * ca - s * sa, o.y + s * sa + s * ca); ctx.lineTo(o.x + (-s) * ca - s * sa, o.y + (-s) * sa + s * ca); ctx.closePath();
      ctx.globalAlpha = k ? 0.9 : 0.35; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
    }
  }

  // ---------------- Bánh răng thời gian: mặt đồng hồ khổng lồ, kim phút quét 2 vòng + kim giờ 1 vòng, 12 vạch ----------------
  function drawClockworks(state, t) {
    var cs = state.clockworks, n = cs ? cs.length : 0, i, o, u, tp = pal('time'), R, k, a, r1, f, mx, my;
    for (i = 0; i < n; i++) {
      o = cs[i];
      if (!o || !onScreen(o.x, o.y, o.r + 30)) continue;
      u = clamp01(o.t / (o.dur || 1.2)); R = o.r; f = clamp01(o.t / 0.15);
      ctx.globalAlpha = 0.1 * f; ctx.fillStyle = tp.main; circle(o.x, o.y, R); ctx.fill();
      ring2(o.x, o.y, R, tp.main, 0.9 * f, 4); ring2(o.x, o.y, R * 0.92, tp.edge, 0.5 * f, 2);
      ctx.lineCap = 'round'; ctx.globalAlpha = f; ctx.strokeStyle = P.ink; ctx.lineWidth = 5; ctx.beginPath();
      for (k = 0; k < 12; k++) {                   // 12 vạch số
        a = k * TAU / 12 - PI / 2; r1 = R * (k % 3 ? 0.84 : 0.76);
        ctx.moveTo(o.x + Math.cos(a) * r1, o.y + Math.sin(a) * r1); ctx.lineTo(o.x + Math.cos(a) * R * 0.95, o.y + Math.sin(a) * R * 0.95);
      }
      ctx.stroke();
      ctx.strokeStyle = P.timeAccent; ctx.lineWidth = 2.6; ctx.stroke();
      var a0 = o.a0 !== undefined ? o.a0 : -PI / 2;
      a = a0 + u * TAU * 2; mx = o.x + Math.cos(a) * R * 0.92; my = o.y + Math.sin(a) * R * 0.92;     // kim phút: dải quét mờ phía sau
      ctx.globalAlpha = 0.18 * f; ctx.fillStyle = tp.edge; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.arc(o.x, o.y, R * 0.92, a - 1.1, a); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = f; ctx.strokeStyle = P.ink; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(mx, my); ctx.stroke();
      ctx.strokeStyle = tp.core; ctx.lineWidth = 4.4; ctx.stroke();
      a = a0 + u * TAU; ctx.strokeStyle = P.ink; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x + Math.cos(a) * R * 0.6, o.y + Math.sin(a) * R * 0.6); ctx.stroke();
      ctx.strokeStyle = P.timeAccent; ctx.lineWidth = 6; ctx.stroke();
      ctx.fillStyle = P.ink; circle(o.x, o.y, 8); ctx.fill();
      if (u > 0.9) { ctx.globalAlpha = (u - 0.9) * 5 * 0.4; ctx.fillStyle = P.timeAccent; circle(o.x, o.y, R); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }

  // ---------------- phân thân (Ảo ảnh R): bóng người chơi tím mờ ----------------
  function drawClones(state, alpha, t) {
    var cl = state.clones || state.mirrorClones, n = cl ? cl.length : 0, i, o, p = state.player, hh = p.size / 2, ip = pal('illusion'), x, y;
    for (i = 0; i < n; i++) {
      o = cl[i]; if (!o) continue;
      x = o.prevX !== undefined ? o.prevX + (o.x - o.prevX) * alpha : o.x; y = o.prevY !== undefined ? o.prevY + (o.y - o.prevY) * alpha : o.y;
      if (!onScreen(x, y, 40)) continue;
      ctx.globalAlpha = 0.55 + 0.15 * Math.sin(t * 8 + i); ctx.fillStyle = ip.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
      ctx.beginPath(); K.rrect(x - hh, y - hh, p.size, p.size, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = P.ink; circle(x + hh * 0.4, y - hh * 0.36, 2.2); ctx.fill(); circle(x + hh * 0.4, y + hh * 0.36, 2.2); ctx.fill();
      K.dotRing(x, y, p.size * 0.95, 0.5, 2, t * 14);
    }
    ctx.globalAlpha = 1;
  }

  // ---------------- các thực thể có mảng riêng (tên thật từ Dev) ----------------
  function lp(o, alpha, k) { var pk = 'prev' + k.toUpperCase(); return o[pk] !== undefined ? o[pk] + (o[k] - o[pk]) * alpha : o[k]; }

  function drawSpecialGround(state, alpha, t) {
    var rn = state.acidRain, ac = pal('acid'), ip = pal('illusion'), cp = pal('chaos'), list, n, i, o, k, f, s, px, py, u, r;
    if (rn && rn.r > 0) {                            // mưa acid bám theo người chơi: nền xanh + giọt rơi
      ctx.globalAlpha = 0.12; ctx.fillStyle = ac.main; circle(rn.x, rn.y, rn.r); ctx.fill();
      ctx.globalAlpha = 1; ring2(rn.x, rn.y, rn.r, ac.edge, 0.7, 2.4); K.dotRing(rn.x, rn.y, rn.r * 0.9, 0.5, 2, -t * 12);
      ctx.strokeStyle = ac.edge; ctx.lineCap = 'round'; ctx.lineWidth = 2; ctx.beginPath();
      for (k = 0; k < 24; k++) {
        s = frac(t * 1.6 + k * 0.173); var a = k * 2.399, rr = rn.r * Math.sqrt(frac(k * 0.618 + 0.1));
        px = rn.x + Math.cos(a) * rr; py = rn.y + Math.sin(a) * rr * 0.9 - 40 + s * 46;
        ctx.moveTo(px, py - 8); ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    list = state.veils; n = list ? list.length : 0;  // bức màn ảo ảnh: vòng thu lại + lấp lánh theo t/castTime
    for (i = 0; i < n; i++) {
      o = list[i]; if (!o || !onScreen(o.x, o.y, o.r + 20)) continue;
      u = clamp01(o.t / (o.castTime || 0.5)); f = 1 - clamp01((o.t - o.castTime) / 0.3);
      ctx.globalAlpha = 0.16 * f; ctx.fillStyle = ip.main; circle(o.x, o.y, o.r); ctx.fill();
      ctx.globalAlpha = 1; ring2(o.x, o.y, o.r * (1.3 - 0.3 * u), ip.edge, 0.9 * f, 3);
      for (k = 0; k < 8; k++) { var aa = k * TAU / 8 + t * 2; ctx.globalAlpha = 0.9 * f; ctx.fillStyle = ip.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 1; circle(o.x + Math.cos(aa) * o.r * 0.8 * u, o.y + Math.sin(aa) * o.r * 0.8 * u, 3.2); ctx.fill(); ctx.stroke(); }
    }
    list = state.tesseracts; n = list ? list.length : 0;       // lập phương 4 chiều: vòng hút + vòng sát thương
    for (i = 0; i < n; i++) {
      o = list[i]; if (!o || !onScreen(o.x, o.y, (o.pullR || 260) + 20)) continue;
      f = o.dur > 0 ? clamp01(Math.min(o.t / 0.3, (o.dur - o.t) / 0.5)) : 1; r = o.pullR || 260;
      ctx.globalAlpha = 0.1 * f; ctx.fillStyle = ip.main; circle(o.x, o.y, r); ctx.fill(); ctx.globalAlpha = 1;
      K.dotRing(o.x, o.y, r, 0.6 * f, 2.2, t * 10); ring2(o.x, o.y, o.dmgR || 120, ip.edge, 0.6 * f, 2);
      for (k = 0; k < 3; k++) K.dotRing(o.x, o.y, r * (1 - frac(t * 0.7 + k / 3)), 0.5 * f * (1 - frac(t * 0.7 + k / 3)), 2, 0);
      ctx.globalAlpha = f; drawTesseract(o, t); ctx.globalAlpha = 1;
    }
    list = state.entropies; n = list ? list.length : 0;       // entropy: viền ngoài nét đứt xoay (vòng tô nền do ZONES vẽ)
    for (i = 0; i < n; i++) { o = list[i]; if (o && onScreen(o.x, o.y, o.r + 20)) K.dotRing(o.x, o.y, o.r * 0.7, 0.6, 2, -t * 20); }
    ctx.globalAlpha = 1;
  }

  function drawSpecialMid(state, alpha, t) {
    var cp = pal('chaos'), ac = pal('acid'), ip = pal('illusion'), list, n, i, o, x, y, u, a, k;
    list = state.sketches; n = list ? list.length : 0;         // bản vẽ hỗn loạn: bay (đặc), nằm lại (nét đứt), thu hồi (kéo vệt)
    for (i = 0; i < n; i++) {
      o = list[i]; x = lp(o, alpha, 'x'); y = lp(o, alpha, 'y'); if (!onScreen(x, y, 40)) continue;
      ctx.globalAlpha = o.bonus ? 0.7 : 1;                    // quả bonus (sinh từ entropy) nhạt hơn một chút
      ctx.fillStyle = o.phase === 'rest' ? cp.core : cp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4;
      if (o.phase === 'recall') { ctx.globalAlpha = 0.4; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(o.dir || 0) * 30, y - Math.sin(o.dir || 0) * 30); ctx.strokeStyle = cp.edge; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; ctx.globalAlpha = o.bonus ? 0.7 : 1; }
      circle(x, y, 9); ctx.fill(); ctx.stroke();
      if (o.phase === 'rest') { dashOn(true); ctx.lineDashOffset = -t * 20; ctx.strokeStyle = cp.edge; ctx.lineWidth = 1.6; circle(x, y, 14 + Math.sin(t * 4 + i) * 1.5); ctx.stroke(); dashOn(false); }
      else { ctx.fillStyle = cp.core; circle(x - 2.5, y - 2.5, 3); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    var fu = state.fusion;                                      // gộp: 2 khối đỏ/xanh quay quanh nhau rồi hợp nhất thành khối tím; kích thước đọc từ fu.r (to ×1.75)
    if (fu && onScreen(fu.x, fu.y, 200)) {
      var fx = lp(fu, alpha, 'x'), fy = lp(fu, alpha, 'y'), R = fu.r > 0 ? fu.r : 32, sep;
      if (fu.phase === 'merge') {
        u = clamp01(fu.t / (fu.mergeTime || 1)); a = t * 10 + u * 6; sep = R * 2.1 * (1 - u * u);
        ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.5;
        ctx.fillStyle = '#E58FB8'; circle(fx + Math.cos(a) * sep, fy + Math.sin(a) * sep, R * 0.72); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#9C8CF0'; circle(fx - Math.cos(a) * sep, fy - Math.sin(a) * sep, R * 0.72); ctx.fill(); ctx.stroke();
        if (u > 0.7) { ctx.globalAlpha = (u - 0.7) / 0.3; ctx.fillStyle = '#B58FE0'; circle(fx, fy, R); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1; }
      } else {
        ctx.globalAlpha = 0.3; ctx.fillStyle = '#B58FE0'; circle(fx, fy, R * 1.6); ctx.fill(); ctx.globalAlpha = 1;
        ctx.fillStyle = '#B58FE0'; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.6; circle(fx, fy, R); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#E8D5FA'; circle(fx - R * 0.28, fy - R * 0.28, R * 0.33); ctx.fill();
        K.dotRing(fx, fy, R * 1.3, 0.5, 2, t * 20); ctx.globalAlpha = 1;
      }
    }
    list = state.acidDiscs; n = list ? list.length : 0;         // đĩa acid răng cưa xoay
    for (i = 0; i < n; i++) {
      o = list[i]; x = lp(o, alpha, 'x'); y = lp(o, alpha, 'y'); if (!onScreen(x, y, 40)) continue;
      ctx.beginPath();
      for (k = 0; k < 16; k++) { a = t * 6 + k * TAU / 16; var rr = k & 1 ? 11 : 16; if (k) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fillStyle = ac.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; ctx.lineJoin = 'round'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = ac.core; circle(x, y, 5); ctx.fill();
    }
    list = state.cards; n = list ? list.length : 0;             // lá bài của bộ bài tây
    for (i = 0; i < n; i++) { o = list[i]; x = lp(o, alpha, 'x'); y = lp(o, alpha, 'y'); if (onScreen(x, y, 30)) card(x, y, Math.atan2(o.vy, o.vx) + t * 14 + i, ip); }
    for (i = 0; i < TEXT_MAX; i++) {                            // chữ "tíc" vàng bay lên
      o = texts[i]; if (!o || o.t <= 0) continue;
      o.t -= K.fxDt; u = 1 - o.t / 0.7; if (!(u < 1)) { o.t = 0; continue; }
      ctx.globalAlpha = 1 - u * u; ctx.font = '900 13px ' + (CFG.style && CFG.style.font || 'sans-serif'); ctx.textAlign = 'center'; ctx.lineJoin = 'round';
      ctx.strokeStyle = P.ink; ctx.lineWidth = 3.4; ctx.strokeText('tíc', o.x, o.y - u * 26); ctx.fillStyle = P.timeAccent; ctx.fillText('tíc', o.x, o.y - u * 26);
    }
    ctx.globalAlpha = 1;
  }

  function drawGround(state, alpha, t) {
    ctx = K.ctx;
    drawZones(state, t);
    drawSpecialGround(state, alpha, t);
    drawClockworks(state, t);
  }

  // ---------------- đạn kỹ năng: giọt acid, đĩa acid xoay, cầu hỗn loạn ----------------
  function drawShots(state, alpha, t) {
    var ss = state.skillShots, n = ss ? ss.length : 0, i, s, d, p, x, y, r, sp, ux, uy, k, a, rr, col;
    for (i = 0; i < n; i++) {
      s = ss[i]; d = SHOTS[s.kind];
      if (!d) continue;
      x = s.prevX + (s.x - s.prevX) * alpha; y = s.prevY + (s.y - s.prevY) * alpha; r = s.r || 12;
      if (!onScreen(x, y, 80)) continue;
      p = pal(d.el); sp = Math.sqrt(s.vx * s.vx + s.vy * s.vy) || 1; ux = s.vx / sp; uy = s.vy / sp;
      ctx.fillStyle = p.main;
      for (k = 1; k <= 3; k++) { ctx.globalAlpha = 0.5 - 0.13 * k; circle(x - ux * r * 1.2 * k, y - uy * r * 1.2 * k, r * (1 - 0.2 * k)); ctx.fill(); }
      ctx.globalAlpha = 1;
      if (d.form === 'disc') {                     // đĩa răng cưa xoay
        ctx.beginPath();
        for (k = 0; k < 16; k++) { a = t * 5 + k * TAU / 16; rr = k & 1 ? r * 0.85 : r * 1.25; if (k) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fillStyle = p.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; ctx.lineJoin = 'round'; ctx.fill(); ctx.stroke();
        ctx.fillStyle = p.core; circle(x, y, r * 0.4); ctx.fill();
      } else {                                     // cầu: acid xanh chanh (có bong bóng) / hỗn loạn (đỏ ↔ xanh)
        col = d.el === 'chaos' ? (Math.sin(t * 12) > 0 ? '#E58FB8' : '#9C8CF0') : p.main;
        ctx.fillStyle = col; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; circle(x, y, r * 1.1); ctx.fill(); ctx.stroke();
        ctx.fillStyle = p.core; circle(x - r * 0.3, y - r * 0.3, r * 0.4); ctx.fill();
        if (d.el === 'acid') { circle(x + r * 0.3, y + r * 0.25, r * 0.22); ctx.fill(); }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawMid(state, alpha, t) {
    ctx = K.ctx;
    drawShots(state, alpha, t);
    drawSpecialMid(state, alpha, t);
    drawClones(state, alpha, t);
  }

  function drawTop(state, alpha, t) {
    ctx = K.ctx;
  }

  // ---------------- đạn vũ khí: bình acid, bản vẽ hỗn loạn, bộ bài ----------------
  function card(x, y, a, p) {                        // lá bài xoay: nền trắng, viền mực, một cơ hồng nhỏ
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
    ctx.beginPath(); K.rrect(-6, -9, 12, 18, 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = p.main; ctx.beginPath(); ctx.moveTo(0, -3.5); ctx.bezierCurveTo(5, -8, 7, -1, 0, 4); ctx.bezierCurveTo(-7, -1, -5, -8, 0, -3.5); ctx.fill();
    ctx.restore();
  }

  function drawBullets(state, alpha, wp) {
    var isA = wp === P.pal.acid, isC = wp === P.pal.chaos, isI = wp === P.pal.illusion;
    if (!(isA || isC || isI)) return false;
    var bs = state.bullets, n = bs.length, i, b, x, y, r, a, t = state.time;
    ctx = K.ctx;
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.kind === 'leaf' || b.style === 'feather') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (!onScreen(x, y, 60)) continue;
      r = b.r || 6; a = Math.atan2(b.vy, b.vx);
      if (isI) card(x, y, a + t * 12 + i, wp);
      else if (isC) {                                // bản vẽ hỗn loạn: cầu nét đứt rung
        ctx.fillStyle = wp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.3; circle(x + Math.sin(t * 40 + i) * 0.8, y, r * 1.2); ctx.fill(); ctx.stroke();
        dashOn(true); ctx.lineDashOffset = -t * 30; ctx.strokeStyle = wp.edge; ctx.lineWidth = 1.5; circle(x, y, r * 1.9); ctx.stroke(); dashOn(false);
      } else {                                       // bình acid: giọt xanh chanh
        ctx.fillStyle = wp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.3; circle(x, y, r * 1.2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = wp.core; circle(x - r * 0.35, y - r * 0.35, r * 0.4); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    return true;
  }

  function owns(kind) { return !!SHOTS[kind]; }

  // ---------------- zombie: nhiễm acid · mê hoặc · dễ tổn thương ----------------
  function heart(x, y, s) {
    ctx.beginPath(); ctx.moveTo(x, y + s * 0.9); ctx.bezierCurveTo(x - s * 1.5, y - s * 0.2, x - s * 0.7, y - s * 1.3, x, y - s * 0.3);
    ctx.bezierCurveTo(x + s * 0.7, y - s * 1.3, x + s * 1.5, y - s * 0.2, x, y + s * 0.9); ctx.closePath();
  }
  function drawZombie(z, x, y, rx, ry, t) {
    ctx = K.ctx;
    var id = z.id | 0, ap, ip, k, s;
    if (z.acidTime > 0) {                            // xanh chanh + bong bóng nhỏ trồi lên
      ap = pal('acid');
      ctx.globalAlpha = 0.42; ctx.fillStyle = ap.main; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.9; ctx.fillStyle = ap.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 1;
      for (k = 0; k < 2; k++) { s = frac(t * 0.9 + k * 0.5 + id * 0.17); circle(x + (k ? 0.4 : -0.4) * rx, y - ry * 0.2 - s * ry * 1.1, 1.8 + 1.6 * (1 - s)); ctx.fill(); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    if (z.charmed) {                                 // mê hoặc: ám tím hồng + trái tim nổi trên đầu
      ip = pal('illusion');
      ctx.globalAlpha = 0.3; ctx.fillStyle = ip.main; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = '#F0A0C0'; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2; ctx.lineJoin = 'round';
      heart(x, y - ry - 9 + Math.sin(t * 5 + id) * 2, Math.max(3.4, z.r * 0.28)); ctx.fill(); ctx.stroke();
    }
    if (z.vulnTime > 0) {                            // dễ tổn thương: vành đỏ nét đứt + vết nứt
      ctx.strokeStyle = '#E27A7A'; ctx.lineWidth = 2; ctx.globalAlpha = 0.9; dashOn(true); ctx.lineDashOffset = -t * 20;
      ctx.beginPath(); ctx.ellipse(x, y, rx + 3, ry + 3, 0, 0, TAU); ctx.stroke(); dashOn(false);
      ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - rx * 0.3, y - ry * 0.9); ctx.lineTo(x - rx * 0.05, y - ry * 0.35); ctx.lineTo(x - rx * 0.4, y - ry * 0.1); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // ---------------- sự kiện: nổ theo hệ ----------------
  function bind() {
    var E = Game.Events;
    if (!E) return;
    offs.forEach(function (off) { off(); });
    offs.length = 0;
    offs.push(E.on('zombieExecuted', function (e) {              // Kim đồng hồ kết liễu: chữ "tíc" vàng + tia
      if (!e) return;
      var o = texts[textHead]; textHead = (textHead + 1) % TEXT_MAX; o.x = e.x; o.y = e.y; o.t = 0.7;
      K.addFx(3, e.x, e.y, 0, 0, 0.16, 16, P.timeAccent); K.burst(e.x, e.y, P.timeAccent, 6, 160, 6, P.pal.time.edge);
    }));
    offs.push(E.on('skillExplosion', function (e) {
      if (!e) return;
      var el = (e.element && NEW_ELS.indexOf(e.element) >= 0) ? e.element : KIND_EL[e.kind];
      if (!el) return;
      var p = pal(el), r = e.radius || 100, tp = pal('time');
      if (e.kind === 'clockwork') {                  // mặt đồng hồ nổ: sóng toàn mặt + hạt vàng đồng hồ
        K.addFx(5, e.x, e.y, 0, 0, 0.55, r, tp.main); K.addFx(2, e.x, e.y, 0, 0, 0.7, r * 1.08, P.ink); K.addFx(3, e.x, e.y, 0, 0, 0.2, r * 0.4, P.timeAccent);
        K.burst(e.x, e.y, P.timeAccent, 24, 320, r * 0.5, tp.edge);
        return;
      }
      K.addFx(5, e.x, e.y, 0, 0, 0.5, r, p.main); K.addFx(2, e.x, e.y, 0, 0, 0.6, r * 1.15, P.ink);
      K.burst(e.x, e.y, p.main, el === 'acid' ? 22 : 18, 280, r * 0.4, p.edge);
    }));
  }

  function init(kit) {
    K = kit; ctx = K.ctx; P = K.P; CFG = K.CFG;
    if (!texts.length) for (var i = 0; i < TEXT_MAX; i++) texts.push({ x: 0, y: 0, t: 0 });
    bind();
  }

  Game.RenderElements5 = { init: init, drawGround: drawGround, drawMid: drawMid, drawTop: drawTop, drawBullets: drawBullets, drawZombie: drawZombie, owns: owns };
})(window.Game);
