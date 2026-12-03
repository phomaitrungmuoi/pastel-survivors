/* render-elements10.js — Model B (v22c): TOÀN BỘ hình ảnh hệ Slime — slime xanh lá-ngọc trong suốt, bóng, bọt khí, vệt nhớt.
 * Cùng kiểu render-elements3..9: init(kit), drawGround/drawMid/drawTop. Chỉ ĐỌC Game.state (comment đầu el-slime.js):
 *   slimeShots [{x,y,prevX,prevY,target,hits}] · slimeMinions [{x,y,prevX,prevY,sx,sy,tx,ty,jt,jumpTime,phase:'fly'|'wait',wait,idx}]
 *   slimePools [{x,y,prevX,prevY,r,phase:'fly'|'pool',t,flight,life,sx,sy,tx,ty,ball}] (fly: tia nước hoặc cục bể nhầy khi ball) · slimeKing {t,life,scale,nextJump,jumpEvery} | null
 *   Vua slime vẽ đè lên người chơi (render.js vẽ người chơi thường); nhún nhảy theo player.jump {t, airTime}.
 * Thay phần Slime của render-elements7.js (drawSlime) và drawSlimeShots của render-elements9.js (cả hai đã bị gỡ gọi).
 * Không cấp phát mỗi frame; Game.lowFx giảm bọt/hạt còn khoảng một nửa. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';
  if (Game.RenderElements10) return;

  var TAU = Math.PI * 2, PI = Math.PI;
  var K, ctx, P, offs = [];
  var SL = 'rgba(143,227,200,0.74)', SL_SOLID = '#8FE3C8', SL_D = 'rgba(79,191,158,0.8)', SL_L = 'rgba(216,250,238,0.9)', SL_W = '#EFFFF8', RIM = '#2F8F76';
  var BALL = 'rgba(143,227,200,0.5)';

  function frac(v) { return v - Math.floor(v); }
  function hash(a, b) { return frac(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453); }
  function clamp01(u) { return u < 0 ? 0 : (u > 1 ? 1 : u); }
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function onScreen(x, y, m) { return x > K.camX - K.VIEW.w / 2 - m && x < K.camX + K.VIEW.w / 2 + m && y > K.camY - K.VIEW.h / 2 - m && y < K.camY + K.VIEW.h / 2 + m; }
  function nHalf(n) { return Game.lowFx ? Math.max(2, (n / 2) | 0) : n; }
  function lerp(o, a, k) { var pk = 'prev' + k.toUpperCase(); return o[pk] !== undefined ? o[pk] + (o[k] - o[pk]) * a : o[k]; }
  function shadow(x, y, rx, a) { ctx.globalAlpha = a; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.ellipse(x, y, Math.max(1, rx), Math.max(0.5, rx * 0.4), 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }

  // ---------------- nguyên liệu vẽ: khối nhầy trong suốt (viền mực mảnh + lớp đậm đáy + bóng sáng + bọt) ----------------
  function bubbleDot(x, y, r) { ctx.fillStyle = SL_W; ctx.globalAlpha = 0.8; circle(x, y, r); ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = RIM; ctx.lineWidth = 1; ctx.stroke(); }
  function gooBlob(x, y, r, t, seed, sx, sy, bubbles) {    // sx, sy = squash/stretch (1 = tròn); viền gợn nhẹ theo thời gian
    var k, a, w, n = Game.lowFx ? 10 : 14, wob = 0.05 + 0.02 * Math.sin(t * 3 + seed);
    ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy);
    ctx.beginPath();
    for (k = 0; k <= n; k++) { a = k / n * TAU; w = r * (1 + wob * Math.sin(a * 3 + t * 5 + seed) + 0.03 * Math.sin(a * 5 - t * 4)); ctx.lineTo(Math.cos(a) * w, Math.sin(a) * w * 0.92); }
    ctx.closePath(); ctx.fillStyle = SL; ctx.fill(); ctx.strokeStyle = P.ink; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = SL_D; ctx.beginPath(); ctx.ellipse(0, r * 0.42, r * 0.78, r * 0.34, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = SL_L; ctx.beginPath(); ctx.ellipse(-r * 0.28, -r * 0.34, r * 0.3, r * 0.17, -0.5, 0, TAU); ctx.fill();
    if (bubbles) { bubbleDot(r * 0.28, -r * 0.05, r * 0.13); bubbleDot(-r * 0.12, r * 0.22, r * 0.09); if (r > 14) bubbleDot(r * 0.46, r * 0.3, r * 0.07); }
    ctx.restore();
  }
  function eyes(x, y, r) {                                 // mắt tròn dễ thương + miệng cười nhỏ
    var er = Math.max(1.6, r * 0.12), ex = r * 0.3;
    ctx.fillStyle = P.ink; circle(x - ex, y - r * 0.05, er); ctx.fill(); circle(x + ex, y - r * 0.05, er); ctx.fill();
    ctx.fillStyle = '#FFFFFF'; circle(x - ex + er * 0.35, y - r * 0.05 - er * 0.35, er * 0.38); ctx.fill(); circle(x + ex + er * 0.35, y - r * 0.05 - er * 0.35, er * 0.38); ctx.fill();
    ctx.strokeStyle = P.ink; ctx.lineWidth = Math.max(1.2, r * 0.07); ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(x, y + r * 0.12, r * 0.15, 0.15 * PI, 0.85 * PI); ctx.stroke();
  }
  function dropShape(x, y, r, ang) {                       // giọt nước: đầu tròn hướng ang, đuôi nhọn phía sau
    var ca = Math.cos(ang), sa = Math.sin(ang);
    ctx.fillStyle = SL; ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.beginPath();
    ctx.arc(x, y, r, ang + PI / 2, ang - PI / 2 + TAU, true); ctx.lineTo(x - ca * r * 2.4, y - sa * r * 2.4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = SL_L; circle(x + ca * r * 0.1 + sa * r * 0.35, y + sa * r * 0.1 - ca * r * 0.35, r * 0.28); ctx.fill();
  }
  function trail(x, y, ca, sa, r, n, step) {               // vệt nhớt: chấm nhỏ dần phía sau
    var k; for (k = 1; k <= n; k++) { ctx.globalAlpha = 0.55 - k * (0.5 / (n + 1)); ctx.fillStyle = SL_SOLID; circle(x - ca * k * step, y - sa * k * step, r * (1 - k / (n + 1.5))); ctx.fill(); }
    ctx.globalAlpha = 1;
  }

  // ---------------- Súng nhầy: giọt bay + dây nhầy nối zombie kế ----------------
  function drawShots(state, alpha, t) {
    var l = state.slimeShots, n = l ? l.length : 0, i, o, x, y, dx, dy, d, ca, sa, tg, nb, k, u, mx, my, wob;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o) continue; x = lerp(o, alpha, 'x'); y = lerp(o, alpha, 'y'); if (!onScreen(x, y, 60)) continue;
      dx = o.x - (o.prevX === undefined ? o.x : o.prevX); dy = o.y - (o.prevY === undefined ? o.y : o.prevY); d = Math.hypot(dx, dy); tg = o.target;
      if (d < 0.01) { dx = tg ? tg.x - x : 1; dy = tg ? tg.y - y : 0; d = Math.hypot(dx, dy) || 1; }
      ca = dx / d; sa = dy / d;
      trail(x, y, ca, sa, 6, 4, 10);
      if (tg && !tg._dead && o.hits && o.hits.length > 0) {   // dây nhầy căng tới zombie kế: gợn như dây đàn
        nb = Game.lowFx ? 6 : 10; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y);
        for (k = 1; k <= nb; k++) { u = k / nb; wob = Math.sin(u * PI) * Math.sin(t * 22 + k * 1.3) * 5; mx = x + (tg.x - x) * u - sa * wob; my = y + (tg.y - y) * u + ca * wob; ctx.lineTo(mx, my); }
        ctx.strokeStyle = P.ink; ctx.lineWidth = 5; ctx.globalAlpha = 0.45; ctx.stroke(); ctx.strokeStyle = SL_SOLID; ctx.lineWidth = 2.6; ctx.stroke(); ctx.globalAlpha = 1;
      }
      dropShape(x, y, 8.5, Math.atan2(sa, ca));
    }
  }

  // ---------------- Q Slime con: khối bay vòng cung, đợi nổ (nhún, mắt) ----------------
  function drawMinions(state, alpha, t) {
    var l = state.slimeMinions, n = l ? l.length : 0, i, o, x, y, u, h, sq, r, w;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o) continue; x = lerp(o, alpha, 'x'); y = lerp(o, alpha, 'y'); if (!onScreen(x, y, 60)) continue;
      r = 15;
      if (o.phase === 'fly') {
        u = o.jumpTime > 0 ? clamp01(o.jt / o.jumpTime) : 1; h = Math.sin(u * PI) * 46;
        shadow(x, y + 6, r * (1 - h / 120), 0.22);
        gooBlob(x, y - h, r, t, i, 1 - 0.12 * Math.sin(u * PI), 1 + 0.18 * Math.sin(u * PI), true);
        eyes(x, y - h, r);
      } else {                                              // wait: nhún nhẹ, rung mạnh dần khi sắp nổ
        w = o.wait > 0 ? clamp01(1 - o.wait / 0.6) : 0; sq = Math.sin(t * (8 + 14 * w) + i * 1.7) * (0.07 + 0.09 * w);
        shadow(x, y + 7, r, 0.24);
        gooBlob(x, y, r * (1 + 0.1 * w), t, i, 1 + sq, 1 - sq, true); eyes(x, y, r);
        if (w > 0.5) { ctx.globalAlpha = (w - 0.5) * 1.2; circle(x, y, r * 1.5); ctx.strokeStyle = SL_SOLID; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1; }
      }
    }
  }

  // ---------------- vũng nhầy: bọt nổi, gợn kéo vào tâm, xoáy hút (vũng lớn) ----------------
  function drawPool(o, alpha, t, i) {
    var r = o.r, x = o.x, y = o.y, f = o.life < 0.6 ? clamp01(o.life / 0.6) : 1, k, nb = nHalf(7), a, s, big = r > 80, arms = 3, steps = Game.lowFx ? 8 : 14, j, ph;
    ctx.globalAlpha = 0.5 * f; ctx.fillStyle = SL_SOLID; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.8, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.6 * f; ctx.fillStyle = SL_D; ctx.beginPath(); ctx.ellipse(x, y + r * 0.05, r * 0.82, r * 0.64, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = f; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.8, 0, 0, TAU); ctx.stroke(); ctx.strokeStyle = RIM; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(x, y, r * 0.93, r * 0.74, 0, 0, TAU); ctx.stroke();
    for (k = 0; k < 3; k++) {                                // gợn sóng co vào tâm (gợi ý lực kéo)
      s = frac(t * 0.8 + k / 3 + i * 0.13); ctx.globalAlpha = 0.5 * f * (1 - s) * s * 3.5; ctx.strokeStyle = SL_W; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.ellipse(x, y, r * (1 - s * 0.85), r * 0.8 * (1 - s * 0.85), 0, 0, TAU); ctx.stroke();
    }
    if (big) {                                              // xoáy hút: các nhánh cong quay chậm vào tâm
      ctx.lineCap = 'round'; ctx.globalAlpha = 0.45 * f; ctx.strokeStyle = SL_W; ctx.lineWidth = 2.4;
      for (k = 0; k < arms; k++) { ctx.beginPath(); for (j = 0; j <= steps; j++) { s = 1 - j / steps; ph = k / arms * TAU - t * 1.6 + (1 - s) * 3.4; if (j) ctx.lineTo(x + Math.cos(ph) * r * 0.85 * s, y + Math.sin(ph) * r * 0.68 * s); else ctx.moveTo(x + Math.cos(ph) * r * 0.85 * s, y + Math.sin(ph) * r * 0.68 * s); } ctx.stroke(); }
    }
    for (k = 0; k < nb; k++) {                              // bọt nổi lên rồi vỡ
      a = hash(i + 1, k) * TAU; s = frac(t * 0.55 + hash(k, i + 4));
      ctx.globalAlpha = f * (s < 0.8 ? 0.95 : (1 - s) / 0.2); ctx.fillStyle = SL_W; ctx.strokeStyle = RIM; ctx.lineWidth = 1;
      circle(x + Math.cos(a) * r * 0.62 * hash(k, i), y + Math.sin(a) * r * 0.5 * hash(k, i) - s * 7, (1.8 + hash(i, k + 2) * 2.6) * (0.5 + 0.5 * Math.min(1, s * 2))); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function drawRay(o, alpha, t) {                          // tia nước nhầy bay vòng cung (chỉ trang trí): giọt theo tiếp tuyến + vệt
    var u = o.flight > 0 ? clamp01(o.t / o.flight) : 1, gx = o.sx + (o.tx - o.sx) * u, gy = o.sy + (o.ty - o.sy) * u, h = Math.sin(u * PI) * 44, x = gx, y = gy - h, dx, dy, ang, tu, k;
    if (!onScreen(x, y, 40)) return;
    tu = clamp01(u + 0.03); dx = (o.tx - o.sx) * 0.03; dy = (o.ty - o.sy) * 0.03 - (Math.sin(tu * PI) - Math.sin(u * PI)) * 44; ang = Math.atan2(dy, dx) || 0;
    shadow(gx, gy + 2, 5 * (1 - h / 90), 0.25);
    for (k = 1; k <= 3; k++) { tu = clamp01(u - k * 0.05); ctx.globalAlpha = 0.5 - k * 0.12; ctx.fillStyle = SL_SOLID; circle(o.sx + (o.tx - o.sx) * tu, o.sy + (o.ty - o.sy) * tu - Math.sin(tu * PI) * 44, 5 - k); ctx.fill(); }
    ctx.globalAlpha = 1; dropShape(x, y, 6, ang);
  }
  function drawBall(o, alpha, t, i) {                      // Bể nhầy: cục nhầy lớn trong suốt, rung lắc; zombie dính nằm bên trong
    var x = lerp(o, alpha, 'x'), y = lerp(o, alpha, 'y'), r = o.r || 54, u = o.flight > 0 ? clamp01(o.t / o.flight) : 1, h = Math.sin(u * PI) * 36, jx = Math.sin(t * 40) * 1.6, jy = Math.cos(t * 37) * 1.6, k, a, w, q;
    if (!onScreen(x, y, r + 40)) return;
    shadow(x, y + r * 0.7, r * (1 - h / 140), 0.22);
    ctx.save(); ctx.translate(jx, jy - h);
    ctx.beginPath(); for (k = 0; k <= 16; k++) { a = k / 16 * TAU; w = r * (1 + 0.06 * Math.sin(a * 3 + t * 9) + 0.03 * Math.sin(a * 6 - t * 7)); ctx.lineTo(x + Math.cos(a) * w, y + Math.sin(a) * w * 0.94); }
    ctx.closePath(); ctx.fillStyle = BALL; ctx.fill(); ctx.strokeStyle = P.ink; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.strokeStyle = RIM; ctx.lineWidth = 1.4; circle(x, y, r * 0.88); ctx.stroke();
    ctx.fillStyle = SL_L; ctx.beginPath(); ctx.ellipse(x - r * 0.34, y - r * 0.4, r * 0.28, r * 0.15, -0.5, 0, TAU); ctx.fill();
    for (k = 0; k < nHalf(5); k++) { q = frac(t * 0.7 + k * 0.21 + i * 0.1); bubbleDot(x + (hash(k, 1) - 0.5) * r * 1.2, y + r * 0.4 - q * r * 0.9, 2 + hash(k, 2) * 3); }
    ctx.restore();
  }
  function drawPools(state, alpha, t, top) {                // top=false: vũng dưới zombie; top=true: tia bay + cục bể nhầy (đè lên zombie dính)
    var l = state.slimePools, n = l ? l.length : 0, i, o;
    for (i = 0; i < n; i++) {
      o = l[i]; if (!o) continue;
      if (o.phase === 'pool') { if (!top && onScreen(o.x, o.y, o.r + 20)) drawPool(o, alpha, t, i); }
      else if (top) { if (o.ball) drawBall(o, alpha, t, i); else drawRay(o, alpha, t); }
    }
  }
  function coatZombies(state, t) {                          // zombie trong vũng: phủ lớp nhầy xanh + dấu + nhỏ
    var pl = state.slimePools, zs = state.zombies, np = pl ? pl.length : 0, nz = zs ? zs.length : 0, i, j, o, z, dx, dy, f, ph;
    if (!np || !nz) return;
    for (i = 0; i < np; i++) {
      o = pl[i]; if (!o || o.phase !== 'pool' || !onScreen(o.x, o.y, o.r + 40)) continue;
      for (j = 0; j < nz; j++) {
        z = zs[j]; if (!z || z._dead || z.hidden) continue; dx = z.x - o.x; dy = z.y - o.y;
        if (dx * dx + dy * dy > o.r * o.r) continue;
        ctx.globalAlpha = 0.5; ctx.fillStyle = SL_SOLID; ctx.beginPath(); ctx.arc(z.x, z.y + z.r * 0.1, z.r * 1.02, 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.7; ctx.fillStyle = SL_L; ctx.beginPath(); ctx.ellipse(z.x - z.r * 0.3, z.y - z.r * 0.4, z.r * 0.26, z.r * 0.14, -0.5, 0, TAU); ctx.fill();
        f = frac(t * 1.4 + j * 0.37);
        if (f < 0.6 && !Game.lowFx) {                       // dấu + nhỏ nổi lên (sát thương theo thời gian)
          ph = f / 0.6; ctx.globalAlpha = 1 - ph; ctx.lineCap = 'round'; ctx.beginPath();
          ctx.moveTo(z.x - 4, z.y - z.r - 6 - ph * 12); ctx.lineTo(z.x + 4, z.y - z.r - 6 - ph * 12); ctx.moveTo(z.x, z.y - z.r - 10 - ph * 12); ctx.lineTo(z.x, z.y - z.r - 2 - ph * 12);
          ctx.strokeStyle = P.ink; ctx.lineWidth = 3.4; ctx.stroke(); ctx.strokeStyle = '#4FBF9E'; ctx.lineWidth = 1.8; ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  // ---------------- R Vua slime: khổng lồ, mắt/miệng cute, squash-stretch theo cú nhảy, bóng đổ ----------------
  function drawKing(state, alpha, t) {
    var Kg = state.slimeKing, p = state.player, base, R, x, y, jp, u, sx, sy, air = 0, ey, wob;
    if (!Kg || !p) return;
    x = p.prevX + (p.x - p.prevX) * alpha; y = p.prevY + (p.y - p.prevY) * alpha; base = (K.CFG.player && K.CFG.player.size) || 28; R = base * 0.55 * (Kg.scale || 2);
    jp = p.jump; wob = Math.sin(t * 5) * 0.03; sx = 1 + wob * 2; sy = 1 - wob * 2;
    if (jp && jp.airTime > 0) {
      u = clamp01(jp.t / jp.airTime); air = Math.sin(u * PI) * 70; sx = 1 - 0.16 * Math.sin(u * PI); sy = 1 + 0.26 * Math.sin(u * PI);
      if (u > 0.9) { sx = 1.25; sy = 0.78; } else if (u < 0.12) { sx = 1.2; sy = 0.82; }
    }
    if (!onScreen(x, y, R + 80)) return;
    shadow(x, y + R * 0.78, R * 1.05 * (1 - air / 220), 0.28);
    if (Kg.nextJump > 0 && Kg.nextJump < 0.35) { ctx.globalAlpha = 0.5; ctx.strokeStyle = SL_SOLID; ctx.lineWidth = 3; ctx.setLineDash([6, 6]); circle(x, y + R * 0.55, R * 1.2); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }   // báo trước cú nhảy
    gooBlob(x, y - air + R * 0.05, R, t, 7, sx, sy, true);
    ey = y - air - R * 0.05; eyes(x, ey, R * 0.8);
    ctx.fillStyle = '#FFB3C7'; ctx.globalAlpha = 0.55; circle(x - R * 0.5, ey + R * 0.2, R * 0.12); ctx.fill(); circle(x + R * 0.5, ey + R * 0.2, R * 0.12); ctx.fill(); ctx.globalAlpha = 1;   // má hồng
    if (Kg.life - Kg.t < 1.2 && ((t * 8) | 0) % 2) { ctx.globalAlpha = 0.5; circle(x, y - air, R * 1.12); ctx.strokeStyle = SL_W; ctx.lineWidth = 3; ctx.stroke(); ctx.globalAlpha = 1; }    // sắp hết chiêu: viền nhấp nháy
  }

  // ---------------- nổ (skillExplosion): bắn toé nhầy ----------------
  function onExplosion(e) {
    if (!e) return; var r = e.radius || 80;
    if (e.kind === 'slimeSplash') { K.addFx(5, e.x, e.y, 0, 0, 0.25, r, SL_SOLID); K.burst(e.x, e.y, SL_SOLID, nHalf(6), 160, 8, SL_W); return; }
    if (e.kind === 'slimeMinion') { K.addFx(5, e.x, e.y, 0, 0, 0.45, r * 0.8, SL_SOLID); K.addFx(2, e.x, e.y, 0, 0, 0.5, r * 0.9, P.ink); K.burst(e.x, e.y, SL_SOLID, nHalf(14), 240, r * 0.3, SL_W); }
    else if (e.kind === 'slimePool') { K.addFx(5, e.x, e.y, 0, 0, 0.55, r, SL_SOLID); K.addFx(2, e.x, e.y, 0, 0, 0.6, r * 1.05, P.ink); K.addFx(3, e.x, e.y, 0, 0, 0.2, r * 0.3, SL_W); K.burst(e.x, e.y, SL_SOLID, nHalf(22), 300, r * 0.3, SL_W); }
    else if (e.kind === 'slimeKing') { K.addFx(2, e.x, e.y, 0, 0, 0.7, r, P.ink); K.addFx(2, e.x, e.y, 0, 0, 0.9, r * 1.25, SL_SOLID); K.addFx(5, e.x, e.y, 0, 0, 0.6, r * 0.9, SL_SOLID); K.burst(e.x, e.y, SL_SOLID, nHalf(26), 340, r * 0.4, SL_W); }
  }
  function bind() {
    var E = Game.Events; if (!E) return;
    offs.forEach(function (off) { off(); }); offs.length = 0;
    offs.push(E.on('skillExplosion', onExplosion));
  }

  // ---------------- điểm vào ----------------
  function drawGround(state, alpha, t) { ctx = K.ctx; drawPools(state, alpha, t, false); }
  function drawMid(state, alpha, t) {
    ctx = K.ctx; coatZombies(state, t); drawMinions(state, alpha, t); drawPools(state, alpha, t, true); drawShots(state, alpha, t);
  }
  function drawTop(state, alpha, t) { ctx = K.ctx; drawKing(state, alpha, t); }
  function init(kit) { K = kit; ctx = K.ctx; P = K.P; bind(); }

  Game.RenderElements10 = { init: init, drawGround: drawGround, drawMid: drawMid, drawTop: drawTop };
})(window.Game);
