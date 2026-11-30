/* render-elements8.js — Model B (v22): hàng rào boss, 5 hệ mới (Linh hồn, Cực quang; Dung nham/Thiên nhiên/Vũ trụ → render-elements9.js), lưỡi hái ném, liên kết ảo ảnh, số crit lửa.
 * Cùng kiểu render-elements3..7: init(kit), drawGround/drawMid/drawTop, drawBullets(state, alpha, wPal) → true nếu đã vẽ.
 * TÊN STATE DO DEV/AUDIO ĐẶT — là phỏng đoán, sửa bảng NAMES khi có tên thật (mỗi mục là danh sách tên thử lần lượt):
 *   arena {x,y,r} hoặc {x,y,w,h} · aurora {t,max} · auroraStrikes [{x,y,r,delay,life}] · lavaPools [{x,y,r,life,maxLife}] · volcano {x,y,r,t,max}
 *   roots [{x,y,r,life,maxLife,slam}] · soulRing {x,y,r,life,maxLife} · ghosts [{x,y}]
 *   illusionLinks [{x1,y1,x2,y2}] · illusionZone {x,y,r,life,maxLife}; crit: sự kiện 'crit' {x,y,amount} hoặc 'zombieHit' {zombie, crit, amount}.
 * (dragonBreaths vẽ qua ctx.emitShape('cone') của el-dragon.js → render-elements2.js, không đọc trực tiếp.)
 * Chỉ ĐỌC Game.state; không cấp phát mỗi frame. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';
  if (Game.RenderElements8) return;

  var TAU = Math.PI * 2, PI = Math.PI;
  var K, ctx, P;
  var NAMES = {
    arena: ['barrier', 'arena'], aurora: ['auroraTint'], strikes: ['auroraBolts'],
    lava: ['lavaPools'], volcano: ['volcano'], roots: ['roots'], soulRing: ['soulRing', 'soulZone'],
    ghosts: ['ghosts', 'soulGhosts'], links: ['illusionLinks', 'links'], linkZone: ['illusionZone', 'linkZone']
  };
  var AURORA_COLS = ['#9BE8D2', '#B9A8F5', '#F5B8D0', '#8EC9F0'];
  var DASH = [10, 9], NONE = [];

  function pick(state, key) { var a = NAMES[key], i, v; for (i = 0; i < a.length; i++) { v = state[a[i]]; if (v) return v; } return null; }
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function clamp01(u) { return u < 0 ? 0 : (u > 1 ? 1 : u); }
  function onScreen(x, y, m) { return x > K.camX - K.VIEW.w / 2 - m && x < K.camX + K.VIEW.w / 2 + m && y > K.camY - K.VIEW.h / 2 - m && y < K.camY + K.VIEW.h / 2 + m; }
  function pal(n) { return P.pal[n] || P.pal.fire; }
  function ringInk(x, y, r, col, a, w) {
    ctx.globalAlpha = a; ctx.lineCap = 'round'; circle(x, y, r); ctx.strokeStyle = P.ink; ctx.lineWidth = w + 2.5; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); ctx.globalAlpha = 1;
  }
  function lifeF(o) { var m = o.maxLife || o.max || 0; return m > 0 ? clamp01(Math.min(o.life / 0.4, (m - o.life) / 0.25 + 0.3)) : 1; }

  // ---------------- hàng rào boss: vòng/ô vuông cố định, ngoài rào tối đi ----------------
  function drawFence(state, t) {
    var a = pick(state, 'arena'), vw = K.VIEW.w, vh = K.VIEW.h, cx0 = K.camX, cy0 = K.camY, k, n, ang, pulse = 0.5 + 0.5 * Math.sin(t * 3);
    if (!a) return;
    ctx.save();
    ctx.globalAlpha = 0.22; ctx.fillStyle = P.ink; ctx.beginPath();
    ctx.rect(cx0 - vw / 2 - 40, cy0 - vh / 2 - 40, vw + 80, vh + 80);
    if (a.r) ctx.arc(a.x, a.y, a.r, 0, TAU, true); else ctx.rect(a.x - a.w / 2, a.y - a.h / 2, a.w, a.h);
    ctx.fill('evenodd'); ctx.globalAlpha = 1;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath(); if (a.r) ctx.arc(a.x, a.y, a.r, 0, TAU); else ctx.rect(a.x - a.w / 2, a.y - a.h / 2, a.w, a.h);
    ctx.strokeStyle = P.ink; ctx.lineWidth = 9; ctx.stroke();
    ctx.strokeStyle = '#F4D9A8'; ctx.lineWidth = 5; ctx.setLineDash(DASH); ctx.lineDashOffset = -t * 14; ctx.stroke(); ctx.setLineDash(NONE);
    if (a.r) {
      n = Math.max(12, Math.round(a.r / 26));
      for (k = 0; k < n; k++) { ang = k / n * TAU; fencePost(a.x + Math.cos(ang) * a.r, a.y + Math.sin(ang) * a.r, pulse); }
    } else {
      n = Math.max(2, Math.round(a.w / 120)); for (k = 0; k <= n; k++) { fencePost(a.x - a.w / 2 + a.w * k / n, a.y - a.h / 2, pulse); fencePost(a.x - a.w / 2 + a.w * k / n, a.y + a.h / 2, pulse); }
      n = Math.max(2, Math.round(a.h / 120)); for (k = 1; k < n; k++) { fencePost(a.x - a.w / 2, a.y - a.h / 2 + a.h * k / n, pulse); fencePost(a.x + a.w / 2, a.y - a.h / 2 + a.h * k / n, pulse); }
    }
    ctx.restore();
  }
  function fencePost(x, y, pulse) {
    if (!onScreen(x, y, 30)) return;
    ctx.fillStyle = '#F4D9A8'; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.rect(x - 4, y - 11, 8, 16); ctx.fill(); ctx.stroke();
    ctx.fillStyle = pulse > 0.5 ? '#F29B6B' : '#F6C76B'; ctx.beginPath(); ctx.arc(x, y - 13, 4, 0, TAU); ctx.fill(); ctx.stroke();
  }

  // ---------------- Cực quang: đổi màu bản đồ + tia rơi có báo trước ----------------
  function drawAuroraMap(state, t) {
    var a = pick(state, 'aurora'), k, f, vw = K.VIEW.w, vh = K.VIEW.h, x0 = K.camX - vw / 2, y0 = K.camY - vh / 2, g, h;
    if (!a || !(a.t > 0)) return;
    f = a.max > 0 ? clamp01(Math.min(a.t / 0.8, (a.max - a.t) / 0.8)) : 1;
    ctx.save();
    for (k = 0; k < 4; k++) {
      h = vh / 4; g = ctx.createLinearGradient(x0, 0, x0 + vw, 0);
      g.addColorStop(0, AURORA_COLS[k]); g.addColorStop(0.5, AURORA_COLS[(k + 1) & 3]); g.addColorStop(1, AURORA_COLS[(k + 2) & 3]);
      ctx.globalAlpha = 0.2 * f; ctx.fillStyle = g;
      ctx.fillRect(x0, y0 + k * h + Math.sin(t * 1.3 + k) * 14, vw, h + 4);
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }
  function drawStrikes(state, t) {                       // auroraBolts {x,y,t,warn,r}: t<0 chưa hiện; t<warn báo trước; sau đó nổ
    var l = pick(state, 'strikes'), n = l ? l.length : 0, i, o, f, u;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o || o.t < 0 || !onScreen(o.x, o.y, o.r + 40)) continue;
      if (o.t < o.warn) {
        f = clamp01(o.t / o.warn); ringInk(o.x, o.y, o.r, AURORA_COLS[i & 3], 0.35 + 0.4 * f, 2.4);
        ctx.globalAlpha = 0.18 * f; ctx.fillStyle = AURORA_COLS[i & 3]; circle(o.x, o.y, o.r * f); ctx.fill(); ctx.globalAlpha = 1;
      } else {
        u = clamp01(1 - (o.t - o.warn) / 0.35); ctx.globalAlpha = u; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(o.x, o.y - 500 * u); ctx.lineTo(o.x, o.y); ctx.strokeStyle = P.ink; ctx.lineWidth = 11; ctx.stroke();
        ctx.strokeStyle = AURORA_COLS[i & 3]; ctx.lineWidth = 6; ctx.stroke(); ctx.globalAlpha = 1;
        ringInk(o.x, o.y, o.r * (1.2 - u * 0.4), '#FFFFFF', u, 3);
      }
    }
  }
  function hueCol(h, l) { return 'hsl(' + ((h | 0) % 360) + ',70%,' + l + '%)'; }
  function drawAuroras(state, t) {                       // màn cực quang đang bay + quả cầu
    var l = state.auroras, n = l ? l.length : 0, i, o, f, ca, sa, hw, th, k, wob, ob = state.auroraOrbs, u, x, y;
    ctx.lineJoin = 'round';
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o || !onScreen(o.x, o.y, (o.w || 80) + 40)) continue;
      f = o.maxLife > 0 ? clamp01(Math.min(o.life / 0.3, 1)) : 1; ca = Math.cos(o.angle); sa = Math.sin(o.angle); hw = (o.w || 80) / 2; th = (o.thick || 20) / 2;
      ctx.globalAlpha = 0.55 * f; ctx.fillStyle = hueCol(o.hue, 72); ctx.strokeStyle = P.ink; ctx.lineWidth = 2;
      ctx.beginPath();
      for (k = 0; k <= 8; k++) { wob = Math.sin(t * 6 + k * 0.9 + i) * th * 0.5; ctx.lineTo(o.x - sa * (hw * (k / 4 - 1)) + ca * (th + wob), o.y + ca * (hw * (k / 4 - 1)) + sa * (th + wob)); }
      for (k = 8; k >= 0; k--) { wob = Math.sin(t * 6 + k * 0.9 + i + 2) * th * 0.5; ctx.lineTo(o.x - sa * (hw * (k / 4 - 1)) - ca * (th + wob), o.y + ca * (hw * (k / 4 - 1)) - sa * (th + wob)); }
      ctx.closePath(); ctx.fill(); ctx.globalAlpha = 0.9 * f; ctx.stroke();
    }
    n = ob ? ob.length : 0;
    for (i = 0; i < n; i++) {
      o = ob[i]; if (!o) continue; u = o.flight > 0 ? clamp01(o.t / o.flight) : 1;
      x = o.sx + (o.tx - o.sx) * u; y = o.sy + (o.ty - o.sy) * u - Math.sin(u * PI) * 40;
      if (!onScreen(x, y, 40)) continue;
      ctx.globalAlpha = 1; ctx.fillStyle = hueCol(o.hue + t * 120, 70); ctx.strokeStyle = P.ink; ctx.lineWidth = 2.4; circle(x, y, o.r || 12); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#FFFFFF'; circle(x - 3, y - 3, 3); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ---------------- Linh hồn (v22c): ma của gậy, Ám, Tiếng than, Vực linh hồn ----------------
  var SOUL_FILL = '#E6F6FF', SOUL_EDGE = '#8FC2EC', SOUL_GLOW = '#BFE3FF';
  function ghost(x, y, r, s, a, face) {                   // ma trắng-xanh: thân tròn + đuôi lượn; a = alpha; face = hướng nhìn (rad) hoặc undefined
    var k, w = Game.lowFx ? 3 : 4;
    ctx.globalAlpha = a === undefined ? 1 : a; ctx.fillStyle = SOUL_FILL; ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.arc(x, y - r * 0.2, r, PI, 0); ctx.lineTo(x + r, y + r);
    for (k = 1; k <= w; k++) ctx.lineTo(x + r - (k * 2 * r / w) + (k & 1 ? -r / w : 0), y + r * (k & 1 ? 0.55 : 1));
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = SOUL_GLOW; ctx.globalAlpha *= 0.7; circle(x - r * 0.3, y - r * 0.55, r * 0.22); ctx.fill(); ctx.globalAlpha = a === undefined ? 1 : a;
    ctx.fillStyle = P.ink; circle(x - r * 0.35, y - r * 0.25, Math.max(1.4, r * 0.14)); ctx.fill(); circle(x + r * 0.35, y - r * 0.25, Math.max(1.4, r * 0.14)); ctx.fill();
    ctx.globalAlpha = 1;
  }
  function wisp(x0, y0, x1, y1, r, t, a) {                // vệt ma: dãy chấm sáng nhỏ dần dọc đoạn thẳng
    var k, n = Game.lowFx ? 5 : 8, u;
    for (k = 0; k < n; k++) { u = k / n; ctx.globalAlpha = a * (1 - u) * 0.8; ctx.fillStyle = k & 1 ? SOUL_FILL : SOUL_GLOW; circle(x0 + (x1 - x0) * u + Math.sin(t * 9 + k) * 4, y0 + (y1 - y0) * u + Math.cos(t * 7 + k) * 4, r * (1 - u * 0.7)); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  function drawSoul(state, alpha, t) {
    var g = state.soulGhosts || state.ghosts, n = g ? g.length : 0, i, o, x, y, d, k, p = state.player, H = state.soulHaunt || (state.soulHaunts && state.soulHaunts[0]), W = state.soulWail || state.soulBeam, F = state.soulField || state.soulRing;
    for (i = 0; i < n; i++) {                              // 3 ma của gậy: đuôi mờ phía sau
      o = g[i]; if (!o) continue; x = o.prevX !== undefined ? o.prevX + (o.x - o.prevX) * alpha : o.x; y = (o.prevY !== undefined ? o.prevY + (o.y - o.prevY) * alpha : o.y) + Math.sin(t * 4 + i) * 3;
      if (!onScreen(x, y, 40)) continue;
      d = Math.hypot(o.x - (o.prevX === undefined ? o.x : o.prevX), o.y - (o.prevY === undefined ? o.y : o.prevY)) || 0;
      for (k = 3; k >= 1; k--) { ctx.globalAlpha = 0.28 - k * 0.06; ctx.fillStyle = SOUL_GLOW; circle(x - (o.x - o.prevX) * k * 0.9 || x, y - (o.y - o.prevY) * k * 0.9 || y, 10 - k * 2); ctx.fill(); }
      ghost(x, y, 11, null, 0.82);
    }
    if (H && H.phase === 'warn' && H.length) {            // Q Ám v23: chữ nhật rất dài trước mặt, nổ sau 0.5s
      var fr = clamp01((H.t || 0) / 0.5);
      ctx.save(); ctx.translate(H.rx, H.ry); ctx.rotate(H.ang || 0);
      ctx.globalAlpha = 0.12 + 0.22 * fr; ctx.fillStyle = SOUL_GLOW; ctx.fillRect(0, -H.width / 2, H.length, H.width);
      ctx.globalAlpha = 0.85; ctx.setLineDash([12, 9]); ctx.lineDashOffset = -t * 40; ctx.strokeStyle = SOUL_EDGE; ctx.lineWidth = 3; ctx.strokeRect(0, -H.width / 2, H.length, H.width); ctx.setLineDash(NONE);
      ctx.globalAlpha = 0.5; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, -H.width / 2, H.length * fr, 3); ctx.fillRect(0, H.width / 2 - 3, H.length * fr, 3);
      ctx.restore(); ctx.globalAlpha = 1;
    }
    if (H && H.phase === 'back' && H.bx !== undefined) { H.x = H.bx; H.y = H.by; }   // ma lớn bay về: logic v23 dùng bx,by
    if (H && H.phase !== 'warn' && H.x !== undefined && onScreen(H.x, H.y, 120)) {   // Q Ám: linh hồn lớn
      x = H.prevX !== undefined ? H.prevX + (H.x - H.prevX) * alpha : H.x; y = H.prevY !== undefined ? H.prevY + (H.y - H.prevY) * alpha : H.y; d = (H.radius || 60);
      ctx.globalAlpha = 0.2; ctx.fillStyle = SOUL_GLOW; circle(x, y, d * 1.1); ctx.fill(); ctx.globalAlpha = 1;
      if (H.phase === 'hold' && H.auto) { ringInk(x, y, d * (1.15 + 0.08 * Math.sin(t * 6)), SOUL_EDGE, 0.7, 2.4); ctx.globalAlpha = 0.9; ctx.strokeStyle = SOUL_EDGE; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, d * 1.35, -PI / 2, -PI / 2 + TAU * clamp01(1 - H.t / H.auto)); ctx.stroke(); ctx.globalAlpha = 1; }   // vòng đếm ngược tự thu
      if (H.phase === 'back' && p) wisp(x, y, p.x, p.y, 7, t, 1);
      ghost(x, y + Math.sin(t * 5) * 4, Math.max(22, d * 0.55), null, 0.92);
    }
    if (H && H.marks) for (i = 0; i < H.marks.length; i++) {   // ma nhỏ ngồi trên đầu zombie bị ám
      o = H.marks[i]; if (!o || o._dead || !onScreen(o.x, o.y, 30)) continue;
      ghost(o.x, o.y - o.r - 12 + Math.sin(t * 6 + i) * 2, 7, null, 0.9);
      if (H.phase === 'back' && p) wisp(o.x, o.y - o.r - 12, p.x, p.y, 4, t, 0.6);
    }
    if (W && onScreen(W.x, W.y, 500)) {                    // E Tiếng than: nón sương + ma xanh bay ra
      var ang = Math.atan2(W.dy || 0, W.dx || 1), half = W.half > 0 ? W.half : 0.65, len = W.range || W.len || 420, fade = W.dur > 0 ? clamp01(Math.min(W.t / 0.2, (W.dur - W.t) / 0.3)) : 1, s, th, nn = Game.lowFx ? 6 : 12;
      ctx.globalAlpha = 0.2 * fade; ctx.fillStyle = SOUL_GLOW; ctx.beginPath(); ctx.moveTo(W.x, W.y); ctx.arc(W.x, W.y, len, ang - half, ang + half); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 0.7 * fade; ctx.setLineDash([10, 9]); ctx.lineDashOffset = -t * 50; ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(W.x, W.y); ctx.arc(W.x, W.y, len, ang - half, ang + half); ctx.closePath(); ctx.stroke(); ctx.setLineDash(NONE);
      for (k = 0; k < nn; k++) { s = (t * 0.9 + k / nn) % 1; th = Math.sin(k * 7.1) * half * 0.8; ghost(W.x + Math.cos(ang + th) * len * s, W.y + Math.sin(ang + th) * len * s, 7 + 6 * s, null, fade * (1 - s) * 0.9); }
    }
    if (F && F.r > 0 && onScreen(F.x, F.y, F.r + 30)) {    // R Vực linh hồn: vòng siêu bự lấp lánh, viền sáng, mũi tên điểm đối diện
      var f = F.dur > 0 ? clamp01(Math.min(F.t / 0.3, (F.dur - F.t) / 0.5)) : 1, band = F.edge || 60, ox, oy, ang2, sx, sy, ns = Game.lowFx ? 14 : 28;
      ctx.globalAlpha = 0.14 * f; ctx.fillStyle = SOUL_GLOW; circle(F.x, F.y, F.r); ctx.fill();
      ctx.globalAlpha = 0.35 * f; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = band; ctx.beginPath(); ctx.arc(F.x, F.y, F.r - band / 2, 0, TAU); ctx.stroke();   // vùng dịch chuyển
      ctx.setLineDash([16, 12]); ctx.lineDashOffset = -t * 24; ringInk(F.x, F.y, F.r - 3, SOUL_EDGE, 0.95 * f, 5); ctx.setLineDash(NONE);
      for (k = 0; k < ns; k++) { s = hashf(k, 3); th = hashf(k, 8) * TAU; sx = F.x + Math.cos(th) * F.r * Math.sqrt(s); sy = F.y + Math.sin(th) * F.r * Math.sqrt(s); ctx.globalAlpha = f * (0.4 + 0.6 * Math.abs(Math.sin(t * 3 + k * 1.7))); ctx.fillStyle = '#FFFFFF'; star4(sx, sy, 3 + 3 * hashf(k, 5)); }   // sao lấp lánh
      if (p) {                                            // mũi tên gợi điểm đối diện
        ox = 2 * F.x - p.x; oy = 2 * F.y - p.y; ang2 = Math.atan2(oy - p.y, ox - p.x); ctx.globalAlpha = 0.55 * f; ctx.setLineDash([4, 9]); ctx.strokeStyle = SOUL_EDGE; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(ox, oy); ctx.stroke(); ctx.setLineDash(NONE);
        ctx.fillStyle = SOUL_EDGE; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox - Math.cos(ang2 - 0.45) * 16, oy - Math.sin(ang2 - 0.45) * 16); ctx.lineTo(ox - Math.cos(ang2 + 0.45) * 16, oy - Math.sin(ang2 + 0.45) * 16); ctx.closePath(); ctx.fill(); ringInk(ox, oy, 12, SOUL_EDGE, 0.6 * f, 2);
      }
      ctx.globalAlpha = 1;
    }
    ctx.globalAlpha = 1;
  }
  function hashf(a, b) { var v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); }
  function star4(x, y, r) { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.3, y - r * 0.3); ctx.lineTo(x + r, y); ctx.lineTo(x + r * 0.3, y + r * 0.3); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.3, y + r * 0.3); ctx.lineTo(x - r, y); ctx.lineTo(x - r * 0.3, y - r * 0.3); ctx.closePath(); ctx.fill(); }

  function drawLinks(state, t) {
    var z = pick(state, 'linkZone'), l = pick(state, 'links'), n = l ? l.length : 0, i, o, f, il = pal('illusion');
    if (z && z.r > 0 && onScreen(z.x, z.y, z.r + 20)) { f = lifeF(z); ctx.globalAlpha = 0.14 * f; ctx.fillStyle = il.main; circle(z.x, z.y, z.r); ctx.fill(); ctx.globalAlpha = 1; ctx.setLineDash([4, 8]); ringInk(z.x, z.y, z.r, il.edge, 0.8 * f, 3); ctx.setLineDash(NONE); }
    ctx.lineCap = 'round';
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o) continue;
      ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 5 + i); ctx.beginPath(); ctx.moveTo(o.x1, o.y1); ctx.lineTo(o.x2, o.y2);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = '#A864E8'; ctx.lineWidth = 3.4; ctx.stroke(); ctx.strokeStyle = '#E3C4FF'; ctx.lineWidth = 1.2; ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // ---------------- số crit lửa (vòng đệm cố định) ----------------
  var CRIT_MAX = 24, critX = new Float32Array(CRIT_MAX), critY = new Float32Array(CRIT_MAX), critL = new Float32Array(CRIT_MAX), critV = new Int32Array(CRIT_MAX), critM = new Float32Array(CRIT_MAX), critHead = 0, offs = [];
  function addCrit(x, y, amount, mult) { var i = critHead; critHead = (critHead + 1) % CRIT_MAX; critX[i] = x; critY[i] = y; critL[i] = 0.9; critV[i] = Math.round(amount) || 0; critM[i] = mult > 2.25 ? 1.25 : 1; }
  function bind() {
    var E = Game.Events; if (!E) return;
    offs.forEach(function (off) { off(); }); offs.length = 0;
    offs.push(E.on('zombieCrit', function (e) { if (e) addCrit(e.x, e.y - 14, e.damage, e.mult); }));
    offs.push(E.on('crit', function (e) { if (!e) return; var z = e.zombie; addCrit(e.x !== undefined ? e.x : (z && z.x), (e.y !== undefined ? e.y : (z ? z.y - z.r : 0)) - 6, e.amount); }));
    offs.push(E.on('zombieHit', function (e) { if (e && e.crit && e.zombie) addCrit(e.zombie.x, e.zombie.y - e.zombie.r, e.amount); }));
  }
  function drawCrits(t) {
    var i, f, x, y, s, k, fx, fh;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (i = 0; i < CRIT_MAX; i++) {
      if (critL[i] <= 0) continue;
      critL[i] -= 1 / 60; f = critL[i] / 0.9; x = critX[i]; y = critY[i] - (1 - f) * 34; s = critM[i] * (1 + 0.5 * Math.max(0, f - 0.7) * 3);
      if (!onScreen(x, y, 40)) continue;
      ctx.globalAlpha = Math.min(1, f * 2.5);
      for (k = 0; k < 3; k++) {
        ctx.fillStyle = k === 1 ? '#F6C76B' : '#F29B6B'; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.6;
        fx = x + (k - 1) * 8 * s; fh = (10 + 4 * Math.sin(t * 22 + k * 2 + i)) * s;
        ctx.beginPath(); ctx.moveTo(fx - 4 * s, y - 6 * s); ctx.quadraticCurveTo(fx - 3 * s, y - 6 * s - fh * 0.6, fx, y - 6 * s - fh); ctx.quadraticCurveTo(fx + 3 * s, y - 6 * s - fh * 0.6, fx + 4 * s, y - 6 * s); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.font = '900 ' + Math.round(17 * s) + 'px system-ui, sans-serif';
      ctx.strokeStyle = P.ink; ctx.lineWidth = 4; ctx.strokeText(critV[i], x, y);
      ctx.fillStyle = '#FFE9A8'; ctx.fillText(critV[i], x, y);
    }
    ctx.globalAlpha = 1;
  }

  // ---------------- đạn vũ khí 5 hệ mới ----------------
  function drawBullets(state, alpha, wp) {
    var el = wp === P.pal.soul ? 'soul' : wp === P.pal.aurora ? 'aurora' : wp === P.pal.lava ? 'lava' : wp === P.pal.nature ? 'nature' : wp === P.pal.cosmos ? 'cosmos' : null;
    if (!el) return false;
    var bs = state.bullets, n = bs.length, i, b, x, y, r, a, t = state.time, k, q, rr;
    ctx = K.ctx;
    for (i = 0; i < n; i++) {
      b = bs[i]; if (b.kind === 'leaf' || b.style === 'feather') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha; if (!onScreen(x, y, 60)) continue;
      r = b.r || 8; a = Math.atan2(b.vy, b.vx);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 2.4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (el === 'aurora') {
        for (k = 0; k < 3; k++) { ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * 18, y - Math.sin(a) * 18 + (k - 1) * 6); ctx.quadraticCurveTo(x, y + (k - 1) * 6 + Math.sin(t * 8 + k) * 6, x + Math.cos(a) * 18, y + Math.sin(a) * 18 + (k - 1) * 6); ctx.lineWidth = 5; ctx.strokeStyle = AURORA_COLS[(k + i) & 3]; ctx.stroke(); }
        ctx.globalAlpha = 1;
      } else if (el === 'lava') {
        ctx.fillStyle = '#4A3F55'; ctx.beginPath(); for (k = 0; k < 6; k++) { q = a + k / 6 * TAU; rr = r * (k & 1 ? 0.8 : 1.1); ctx.lineTo(x + Math.cos(q) * rr, y + Math.sin(q) * rr); } ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#F29B6B'; circle(x, y, r * 0.35); ctx.fill();
      } else if (el === 'nature') {
        ctx.fillStyle = '#7FD6C2'; circle(x, y, r); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#D6F5EC'; circle(x - r * 0.3, y - r * 0.3, r * 0.3); ctx.fill();
      } else if (el === 'soul') {
        ghost(x, y, Math.max(8, r), wp, 1);
      } else {
        ctx.fillStyle = wp.main; circle(x, y, r); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(x, y, r * 1.6, r * 0.45, a * 0.3 + 0.5, 0, TAU); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    return true;
  }

  function drawGround(state, alpha, t) {
    ctx = K.ctx; drawAuroraMap(state, t); drawAuroras(state, t); drawSoul(state, alpha, t); drawLinks(state, t); drawStrikes(state, t);
  }
  function drawDecoys(state, t) {                        // state.decoys [{x,y,id}] — mồi nhử của Ảo ảnh: hình nhân tím mờ chớp nhẹ, có vòng thu hút
    var l = state.decoys, n = l ? l.length : 0, i, o, il = pal('illusion'), a;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o || !onScreen(o.x, o.y, 40)) continue; a = 0.55 + 0.25 * Math.sin(t * 6 + i);
      ringInk(o.x, o.y, 30 + Math.sin(t * 4 + i) * 3, il.edge, 0.4, 2);
      ctx.globalAlpha = a; ctx.fillStyle = il.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.2; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.rect(o.x - 12, o.y - 12, 24, 24); ctx.fill(); ctx.stroke();
      ctx.fillStyle = P.ink; circle(o.x + 4, o.y - 4, 2.2); ctx.fill(); circle(o.x + 4, o.y + 4, 2.2); ctx.fill(); ctx.globalAlpha = 1;
    }
  }
  function drawMid(state, alpha, t) { ctx = K.ctx; drawDecoys(state, t); }
  function drawTop(state, alpha, t) { ctx = K.ctx; drawFence(state, t); drawCrits(t); }
  function owns() { return false; }
  function init(kit) { K = kit; ctx = K.ctx; P = K.P; bind(); }

  Game.RenderElements8 = { init: init, drawGround: drawGround, drawMid: drawMid, drawTop: drawTop, drawBullets: drawBullets, owns: owns };
})(window.Game);
