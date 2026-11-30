/* render-elements2.js — Model B: hình vẽ 5 hệ mới (Âm thanh, Băng, Plasma, Pha lê, Trọng lực) — SPEC §15.
 * Phần mở rộng của render.js (giống render-elements.js): render.js gọi init(kit) rồi drawGround/drawMid/drawTop,
 * drawZombie (băng/dấu nốt nhạc trên từng zombie) và drawBullets (đạn nốt nhạc/mảnh/hạt plasma/cầu tuyết).
 * Chỉ ĐỌC Game.state; không cấp phát mỗi frame (pool hình dạng tức thời cố định); hiệu ứng phụ qua pool FX của render.js. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';
  if (Game.RenderElements2) return;      // render.js tự nạp file này; nếu index.html cũng có thẻ script thì bỏ qua lần hai

  var TAU = Math.PI * 2, PI = Math.PI;
  var K, ctx, P, CFG;
  var offs = [];
  var DASH = [2, 7], NONE = [];
  var RED = '#EE9A9A';
  var SHAPE_MAX = 24;
  var shapes = [];                       // pool skillShape: { life, dur, shape, x, y, dir, el, a, b }
  var shapeHead = 0;

  function frac(v) { return v - Math.floor(v); }
  function easeOut(u) { return 1 - (1 - u) * (1 - u) * (1 - u); }
  function clamp01(u) { return u < 0 ? 0 : (u > 1 ? 1 : u); }
  function pal(el) { return P.pal[el] || P.pal.fire; }
  function lerpPos(o, alpha, key) {
    var lk = key.toLowerCase();
    return o['prev' + key] !== undefined ? o['prev' + key] + (o[lk] - o['prev' + key]) * alpha : o[lk];
  }
  function onScreen(x, y, m) {
    return x > K.camX - K.VIEW.w / 2 - m && x < K.camX + K.VIEW.w / 2 + m && y > K.camY - K.VIEW.h / 2 - m && y < K.camY + K.VIEW.h / 2 + m;
  }
  function hexPath(cx, cy, R, rot) {
    for (var i = 0; i < 6; i++) {
      var a = rot + i * PI / 3, px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
  }
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function dashed(on) { ctx.setLineDash(on ? DASH : NONE); }
  function ring2(x, y, r, el, a, w) {          // vòng đôi: nét mực dày + nét màu hệ mảnh
    ctx.globalAlpha = a; ctx.lineCap = 'round';
    circle(x, y, r); ctx.strokeStyle = P.ink; ctx.lineWidth = w + 2.5; ctx.stroke();
    ctx.strokeStyle = el; ctx.lineWidth = w; ctx.stroke();
  }

  // Tinh thể đứng: thân lục giác nhọn + 2 mũi nhỏ hai bên; (cx, by) = chân, w rộng, h cao
  function gem(cx, by, w, h, p, lw) {
    ctx.lineJoin = 'round'; ctx.strokeStyle = P.ink; ctx.lineWidth = lw;
    ctx.fillStyle = p.main;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.5, by - h * 0.18); ctx.lineTo(cx - w * 0.78, by - h * 0.5); ctx.lineTo(cx - w * 0.38, by);
    ctx.moveTo(cx + w * 0.5, by - h * 0.18); ctx.lineTo(cx + w * 0.78, by - h * 0.5); ctx.lineTo(cx + w * 0.38, by);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, by - h); ctx.lineTo(cx + w * 0.5, by - h * 0.7); ctx.lineTo(cx + w * 0.42, by);
    ctx.lineTo(cx - w * 0.42, by); ctx.lineTo(cx - w * 0.5, by - h * 0.7); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = p.core;
    ctx.beginPath(); ctx.moveTo(cx, by - h); ctx.lineTo(cx - w * 0.5, by - h * 0.7); ctx.lineTo(cx - w * 0.42, by); ctx.lineTo(cx - w * 0.08, by); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = p.edge; ctx.lineWidth = lw * 0.6;
    ctx.beginPath(); ctx.moveTo(cx, by - h); ctx.lineTo(cx - w * 0.08, by); ctx.moveTo(cx - w * 0.5, by - h * 0.7); ctx.lineTo(cx + w * 0.5, by - h * 0.7); ctx.stroke();
  }

  // ---------------- tầng dưới ----------------
  function drawEchoCharge(p, alpha, t) {          // Âm Q gồng: vòng đỏ nhạt thu hẹp dần về ~40%
    var ch = p.charging;
    if (!ch || ch.id !== 'echoWave') return;
    var def = (CFG.skills && CFG.skills.echoWave) || {};
    var max = ch.max > 0 ? ch.max : (def.maxHold || 2);
    var k = clamp01(ch.t / max), kr = clamp01(ch.t / (def.chargeTime || max));
    var r0 = def.radius || 180, r1 = def.maxRadius || r0, rr = r0 + (r1 - r0) * kr;
    var x = lerpPos(p, alpha, 'X'), y = lerpPos(p, alpha, 'Y'), rs = rr * (1 - 0.6 * k);
    ctx.globalAlpha = 0.07 + 0.12 * k; ctx.fillStyle = RED; circle(x, y, rs); ctx.fill();
    K.dotRing(x, y, rr, 0.35, 2, t * 8);                                     // vòng đích mờ
    ring2(x, y, rs, RED, 0.9, 2.4);
    dashed(true); ctx.globalAlpha = 0.8; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.6; ctx.lineDashOffset = -t * 30;
    circle(x, y, rs * 0.7); ctx.stroke(); dashed(false);
    ctx.globalAlpha = 1;
  }

  function drawStageRing(p, t) {                 // Âm R vận chiêu: vòng đích tại con trỏ, vòng chấm co dần
    var ch = p.channel;
    if (!ch || !(ch.radius > 0)) return;
    var cid = ch.id || (p.loadout && p.loadout[ch.key]);
    if (cid !== 'soundStage') return;
    var cp = ch.max > 0 ? clamp01(1 - ch.time / ch.max) : 0, sp = pal('sound'), rs = ch.radius * (1 + 0.5 * (1 - cp) * (1 - cp));
    ctx.globalAlpha = 0.08 + 0.12 * cp; ctx.fillStyle = sp.main; circle(ch.x, ch.y, ch.radius); ctx.fill();
    K.dotRing(ch.x, ch.y, ch.radius, 0.6, 2.4, 0);
    ring2(ch.x, ch.y, rs, sp.edge, 0.9, 2.2);
    for (var i = 0; i < 4; i++) {                // nốt nhạc nhỏ bay quanh vòng
      var a = t * 1.4 + i * PI / 2, nx = ch.x + Math.cos(a) * ch.radius * 0.8, ny = ch.y + Math.sin(a) * ch.radius * 0.8;
      note(nx, ny, 0.9, sp, 1);
    }
    ctx.globalAlpha = 1;
  }

  function note(x, y, s, p, a) {                  // nốt nhạc phẳng: đầu elip + cán + cờ, viền mực
    ctx.globalAlpha = a; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = P.ink; ctx.lineWidth = 3.2 * s;
    ctx.beginPath(); ctx.moveTo(x + 4 * s, y); ctx.lineTo(x + 4 * s, y - 13 * s); ctx.lineTo(x + 10 * s, y - 10 * s); ctx.stroke();
    ctx.strokeStyle = p.edge; ctx.lineWidth = 1.5 * s;
    ctx.beginPath(); ctx.moveTo(x + 4 * s, y); ctx.lineTo(x + 4 * s, y - 13 * s); ctx.lineTo(x + 10 * s, y - 10 * s); ctx.stroke();
    ctx.fillStyle = p.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.4 * s;
    ctx.beginPath(); ctx.ellipse(x, y, 4.6 * s, 3.4 * s, -0.4, 0, TAU); ctx.fill(); ctx.stroke();
  }

  function drawSoundRings(state, t) {
    var rs = state.soundRings, n = rs ? rs.length : 0, i, o, u, a, sp = pal('sound');
    for (i = 0; i < n; i++) {
      o = rs[i];
      if (!o || !(o.r > 0) || !onScreen(o.x, o.y, o.r)) continue;
      u = clamp01(o.r / (o.maxR || 1)); a = 1 - u * 0.65;
      if (o.kind === 'echo') {
        ring2(o.x, o.y, o.r, sp.core, a * 0.9, 1.8);
        K.dotRing(o.x, o.y, o.r * 0.9, a * 0.7, 2, 0);
      } else {
        ctx.globalAlpha = 0.1 * a; ctx.fillStyle = sp.main; circle(o.x, o.y, o.r); ctx.fill();
        ring2(o.x, o.y, o.r, sp.main, a, 3.2);
        K.dotRing(o.x, o.y, o.r * 0.86, a * 0.8, 2.2, t * 20);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawWells(state, t) {                  // giếng trọng lực: vòng chấm xoáy vào tâm, hố mực ở giữa
    var ws = state.wells, n = ws ? ws.length : 0, i, k, o, f, gp = pal('gravity'), rr;
    for (i = 0; i < n; i++) {
      o = ws[i];
      if (!o || !onScreen(o.x, o.y, o.r)) continue;
      f = clamp01(Math.min(o.life / 0.5, (o.maxLife - o.life) / 0.25 + 0.2));
      ctx.globalAlpha = 0.13 * f; ctx.fillStyle = gp.main; circle(o.x, o.y, o.r); ctx.fill();
      K.dotRing(o.x, o.y, o.r, 0.6 * f, 2.4, 0);
      for (k = 0; k < 3; k++) {                   // vòng thu hẹp liên tục = hút vào
        rr = o.r * (1 - frac(t * 0.9 + k / 3));
        K.dotRing(o.x, o.y, rr, 0.8 * f * (rr / o.r), 2.2, t * 26);
      }
      ctx.globalAlpha = f; ctx.fillStyle = P.ink; circle(o.x, o.y, 7 + Math.sin(t * 9) * 1.2); ctx.fill();
      ring2(o.x, o.y, 12, gp.edge, 0.9 * f, 1.6);
    }
    ctx.globalAlpha = 1;
  }

  function drawPlasmaFields(state, t) {           // trường plasma: ô vuông tím, phát tia rồi cháy
    var fs = state.plasmaFields, n = fs ? fs.length : 0, i, k, o, h, beam, pp = pal('plasma'), fade, s, px, py;
    for (i = 0; i < n; i++) {
      o = fs[i];
      if (!o || !onScreen(o.x, o.y, o.half * 1.5)) continue;
      h = o.half;
      beam = o.t < o.beamTime;
      fade = clamp01(o.life / 0.5);
      ctx.globalAlpha = (beam ? 0.16 : 0.11 + 0.04 * Math.sin(t * 12 + i)) * fade;
      ctx.fillStyle = pp.main; ctx.fillRect(o.x - h, o.y - h, h * 2, h * 2);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 3.2; ctx.globalAlpha = 0.9 * fade; ctx.strokeRect(o.x - h, o.y - h, h * 2, h * 2);
      ctx.strokeStyle = beam ? pp.core : pp.edge; ctx.lineWidth = 1.8; ctx.strokeRect(o.x - h, o.y - h, h * 2, h * 2);
      dashed(true); ctx.lineDashOffset = -t * 24; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.4; ctx.globalAlpha = 0.7 * fade;
      ctx.strokeRect(o.x - h * 0.8, o.y - h * 0.8, h * 1.6, h * 1.6); dashed(false);
      if (!beam) {                                // lửa plasma: vài đốm vuông tím bốc lên
        ctx.fillStyle = pp.edge; ctx.globalAlpha = 0.85 * fade;
        for (k = 0; k < 8; k++) {
          s = frac(t * 1.3 + k * 0.37 + i * 0.11);
          px = o.x + (frac(k * 0.618 + i * 0.3) * 2 - 1) * h * 0.9; py = o.y + h * 0.7 - s * h * 1.4;
          ctx.globalAlpha = 0.85 * fade * (1 - s);
          ctx.fillRect(px - 3, py - 3, 6, 6);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawSphereBody(state, t) {              // quả cầu plasma: nền + vòng chấm quay (rìa sáng vẽ ở tầng trên)
    var s = state.sphere;
    if (!s || !onScreen(s.x, s.y, s.r)) return;
    var pp = pal('plasma'), sk = CFG.skills && CFG.skills.plasmaSphere, f = clamp01(Math.min(s.life / 0.4, 1));
    ctx.globalAlpha = (s.phase === 'burst' ? 0.2 : 0.1) * f; ctx.fillStyle = pp.main; circle(s.x, s.y, s.r); ctx.fill();
    if (s.phase !== 'burst') {
      K.dotRing(s.x, s.y, (sk && sk.pullRadius) || 440, 0.28, 2, -t * 14);      // tầm hút
      K.dotRing(s.x, s.y, s.r * 0.72, 0.5, 2, t * 18);
    }
    ctx.globalAlpha = 1;
  }

  function drawCrystalZones(state, t) {            // Pha lê Q: vùng hồi máu
    var cs = state.crystals, n = cs ? cs.length : 0, i, o, f, cp = pal('crystal');
    for (i = 0; i < n; i++) {
      o = cs[i];
      if (!o || !onScreen(o.x, o.y, o.r)) continue;
      f = clamp01(Math.min(o.life / 0.5, (o.maxLife - o.life) / 0.3 + 0.2));
      ctx.globalAlpha = 0.09 * f; ctx.fillStyle = cp.main; circle(o.x, o.y, o.r); ctx.fill();
      K.dotRing(o.x, o.y, o.r, 0.7 * f, 2.4, t * 10);
      K.dotRing(o.x, o.y, o.r * (0.55 + 0.1 * Math.sin(t * 3)), 0.35 * f, 2, 0);
    }
    ctx.globalAlpha = 1;
  }

  function drawGiantsGround(state, t) {            // Đại tinh thể: bóng + vùng ảnh hưởng
    var gs = state.giants, n = gs ? gs.length : 0, i, g, u, cp = pal('crystal');
    for (i = 0; i < n; i++) {
      g = gs[i];
      if (!g || !onScreen(g.x, g.y, g.r)) continue;
      if (g.phase === 'fall') {
        u = clamp01(g.t / (g.fallTime || 0.6));
        ctx.globalAlpha = 0.08 + 0.2 * u; ctx.fillStyle = P.ink;
        ctx.beginPath(); ctx.ellipse(g.x, g.y + 8, g.r * 0.55 * (0.25 + 0.75 * u), g.r * 0.22 * (0.25 + 0.75 * u), 0, 0, TAU); ctx.fill();
        K.dotRing(g.x, g.y, g.r, 0.25 + 0.55 * u, 2.4, 0);
      } else {
        ctx.globalAlpha = 0.1; ctx.fillStyle = cp.main; circle(g.x, g.y, g.r); ctx.fill();
        K.dotRing(g.x, g.y, g.r, 0.8, 2.6, t * 8);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawWhipSquares(state, t) {             // Roi siêu nhẹ: ô vuông mờ, viền chạy dần quanh chu vi (góc trên-trái, chiều kim đồng hồ)
    var ws = state.whipSquares, n = ws ? ws.length : 0, i, o, h, u, gp = pal('gravity'), d, e, len, f, k;
    for (i = 0; i < n; i++) {
      o = ws[i];
      if (!o || !onScreen(o.x, o.y, o.size)) continue;
      h = o.size / 2; u = clamp01(o.t / (o.windup || 1));
      ctx.globalAlpha = 0.1 + 0.08 * u; ctx.fillStyle = gp.main; ctx.fillRect(o.x - h, o.y - h, o.size, o.size);
      dashed(true); ctx.lineDashOffset = 0; ctx.globalAlpha = 0.6; ctx.strokeStyle = P.inkSoft; ctx.lineWidth = 2; ctx.strokeRect(o.x - h, o.y - h, o.size, o.size); dashed(false);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      d = u * o.size * 4;                           // phần viền đã chạy
      for (k = 0; k < 2; k++) {
        ctx.beginPath(); ctx.moveTo(o.x - h, o.y - h);
        e = d;
        if (e > 0) { len = Math.min(e, o.size); ctx.lineTo(o.x - h + len, o.y - h); e -= len; }
        if (e > 0) { len = Math.min(e, o.size); ctx.lineTo(o.x + h, o.y - h + len); e -= len; }
        if (e > 0) { len = Math.min(e, o.size); ctx.lineTo(o.x + h - len, o.y + h); e -= len; }
        if (e > 0) { len = Math.min(e, o.size); ctx.lineTo(o.x - h, o.y + h - len); }
        ctx.globalAlpha = 1; ctx.strokeStyle = k ? gp.main : P.ink; ctx.lineWidth = k ? 2.6 : 5; ctx.stroke();
      }
      if (u >= 1) {                                 // khép kín: loé nhẹ
        f = clamp01(1 - (o.t - o.windup) / 0.15);
        ctx.globalAlpha = 0.35 * f; ctx.fillStyle = gp.core; ctx.fillRect(o.x - h, o.y - h, o.size, o.size);
      }
      ctx.globalAlpha = 1; ctx.fillStyle = gp.edge;  // đầu chạy: chấm sáng
      if (u < 1) { var hx = o.x - h, hy = o.y - h, q = d; if (q <= o.size) hx += q; else if (q <= o.size * 2) { hx = o.x + h; hy += q - o.size; } else if (q <= o.size * 3) { hx = o.x + h - (q - o.size * 2); hy = o.y + h; } else { hx = o.x - h; hy = o.y + h - (q - o.size * 3); } circle(hx, hy, 4); ctx.fill(); ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2; ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }

  function drawWeightless(state, t) {              // Nhẹ như không: hình chữ nhật dài mờ + vệt lướt + sóng tròn ở cuối đường
    var w = state.weightless;
    if (w && w.length !== undefined) w = w[0];     // chấp nhận cả mảng một phần tử
    if (!w || !(w.width > 0)) return;
    var gp = pal('gravity'), dx = w.toX - w.x, dy = w.toY - w.y, L = Math.sqrt(dx * dx + dy * dy) || 1, ang = Math.atan2(dy, dx);
    var u = clamp01(w.t / (w.dashTime || 0.35)), hw = w.width / 2, head = L * u, k, a, rr, er = w.endRadius || 140;
    if (!onScreen((w.x + w.toX) / 2, (w.y + w.toY) / 2, L)) return;
    ctx.save(); ctx.translate(w.x, w.y); ctx.rotate(ang);
    ctx.globalAlpha = 0.12; ctx.fillStyle = gp.main; ctx.fillRect(0, -hw, L, w.width);
    dashed(true); ctx.lineDashOffset = -t * 20; ctx.globalAlpha = 0.7; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.6; ctx.strokeRect(0, -hw, L, w.width); dashed(false);
    ctx.globalAlpha = 0.22; ctx.fillStyle = gp.edge; ctx.fillRect(0, -hw, head, w.width);       // phần đã quét
    ctx.lineCap = 'round';
    for (k = 0; k < 7; k++) {                       // vệt lướt: nét dài sau đầu người chơi
      var ly = ((k * 0.43) % 1 - 0.5) * w.width * 0.8, lx1 = head - 30 - ((k * 37) % 90), lx0 = lx1 - 40 - (k % 3) * 25;
      if (lx1 <= 0) continue;
      ctx.globalAlpha = 0.9 * (1 - (head - lx1) / 140 > 0 ? 1 - (head - lx1) / 140 : 0);
      ctx.beginPath(); ctx.moveTo(Math.max(0, lx0), ly); ctx.lineTo(lx1, ly);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 4.4; ctx.stroke(); ctx.strokeStyle = k & 1 ? gp.core : gp.main; ctx.lineWidth = 2.4; ctx.stroke();
    }
    ctx.restore();
    dashed(true); ctx.lineDashOffset = -t * 30; ctx.globalAlpha = 0.9; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.2; ctx.lineCap = 'round';     // quỹ đạo nét đứt từ đầu tới cuối
    ctx.beginPath(); ctx.moveTo(w.x, w.y); ctx.lineTo(w.toX, w.toY); ctx.stroke(); dashed(false);
    var pz = (state.player && state.player.size) || 28, hh = pz / 2;                                                                          // vệt bóng mờ người chơi dọc đường đã qua
    for (k = 0; k < 6; k++) {
      var df = head * (1 - k * 0.14) - 6; if (df < 0) continue;
      ctx.globalAlpha = 0.34 - k * 0.05; ctx.fillStyle = gp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.4;
      ctx.beginPath(); K.rrect(w.x + Math.cos(ang) * df - hh, w.y + Math.sin(ang) * df - hh, pz, pz, 3); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (k = 0; k < 2; k++) {                       // sóng tròn ở cuối đường: hiện dần, đập mạnh khi người chơi tới nơi
      a = 0.25 + 0.75 * u; rr = er * (k ? 0.6 : 1) * (0.35 + 0.65 * easeOut(u));
      ring2(w.toX, w.toY, rr, gp.main, a * (k ? 0.6 : 1), k ? 1.8 : 2.8);
    }
    K.dotRing(w.toX, w.toY, er, 0.5, 2.2, -t * 14);
    ctx.globalAlpha = 1;
  }

  function drawBladeWindup(p, alpha, t) {          // Pha lê E vận sức: lưỡi kiếm hiện dần quanh người chơi rồi mới quét
    var ch = p.channel;
    if (!ch || ch.id !== 'crystalBlade' || !(ch.max > 0)) return;
    var cp = clamp01(1 - ch.time / ch.max), def = (CFG.skills && CFG.skills.crystalBlade) || {}, R = def.radius || 280, cpal = pal('crystal');
    var x = lerpPos(p, alpha, 'X'), y = lerpPos(p, alpha, 'Y'), aim = p.aimAngle || 0, sa = aim - PI / 2, ang = sa - 0.5 * (1 - cp) + Math.sin(t * 40) * 0.02 * cp;
    var L = R * (0.3 + 0.7 * easeOut(cp));
    dashed(true); ctx.globalAlpha = 0.25 + 0.5 * cp; ctx.strokeStyle = P.inkSoft; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineDashOffset = -t * 10;
    ctx.beginPath(); ctx.arc(x, y, R, sa, sa + PI); ctx.stroke(); dashed(false);     // nửa vòng sẽ quét
    ctx.globalAlpha = 0.08 + 0.1 * cp; ctx.fillStyle = cpal.main; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, R, sa, sa + PI); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.35 + 0.65 * cp; ctx.lineJoin = 'round'; ctx.fillStyle = cpal.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x + Math.cos(ang) * 14, y + Math.sin(ang) * 14);
    ctx.lineTo(x + Math.cos(ang - 0.1) * L * 0.8, y + Math.sin(ang - 0.1) * L * 0.8);
    ctx.lineTo(x + Math.cos(ang) * L * 1.05, y + Math.sin(ang) * L * 1.05);
    ctx.lineTo(x + Math.cos(ang + 0.1) * L * 0.8, y + Math.sin(ang + 0.1) * L * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = cpal.edge; ctx.lineWidth = 1.4; ctx.beginPath();
    ctx.moveTo(x + Math.cos(ang) * 20, y + Math.sin(ang) * 20); ctx.lineTo(x + Math.cos(ang) * L * 0.95, y + Math.sin(ang) * L * 0.95); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawGround(state, alpha, t) {
    ctx = K.ctx;
    var p = state.player;
    drawWhipSquares(state, t);
    drawWeightless(state, t);
    drawEchoCharge(p, alpha, t);
    drawStageRing(p, t);
    drawSoundRings(state, t);
    drawWells(state, t);
    drawPlasmaFields(state, t);
    drawSphereBody(state, t);
    drawCrystalZones(state, t);
    drawGiantsGround(state, t);
  }

  // ---------------- tầng giữa: đạn kỹ năng, tinh thể ----------------
  function hexDots(x, y, R, rot, el, a) {          // lục giác chấm (vùng đích bông tuyết / vùng trọng lực)
    ctx.globalAlpha = a; ctx.strokeStyle = P.inkSoft; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    dashed(true); ctx.beginPath(); hexPath(x, y, R, rot); ctx.stroke(); dashed(false);
  }

  function drawSkillShots(state, alpha, t) {
    var ss = state.skillShots, n = ss ? ss.length : 0, i, k, s, x, y, r, sp, ux, uy, kd, p, sc, sk;
    for (i = 0; i < n; i++) {
      s = ss[i]; kd = s.kind;
      if (kd !== 'soundOrb' && kd !== 'snowflake' && kd !== 'plasmaOrb' && kd !== 'gravOrb') continue;
      x = s.prevX + (s.x - s.prevX) * alpha; y = s.prevY + (s.y - s.prevY) * alpha;
      r = s.r || 12;
      sp = Math.sqrt(s.vx * s.vx + s.vy * s.vy) || 1; ux = s.vx / sp; uy = s.vy / sp;
      p = pal(kd === 'soundOrb' ? 'sound' : kd === 'snowflake' ? 'ice' : kd === 'plasmaOrb' ? 'plasma' : 'gravity');
      if (kd === 'soundOrb' && s.tx !== undefined) {
        sk = CFG.skills && CFG.skills.soundStage;
        K.dotRing(s.tx, s.ty, ((sk && sk.radius) || 260) * ((sk && sk.blastMul) || 1.25), 0.6, 2.4, t * 12);
      } else if (kd === 'snowflake' && s.tx !== undefined) {
        sk = CFG.skills && CFG.skills.snowflake; hexDots(s.tx, s.ty, (sk && sk.radius) || 120, 0, p.main, 0.7);
      }
      ctx.fillStyle = p.main;                      // vệt đuôi giảm dần
      for (k = 1; k <= 3; k++) {
        ctx.globalAlpha = 0.5 - 0.13 * k;
        circle(x - ux * r * 1.2 * k, y - uy * r * 1.2 * k, r * (1 - 0.2 * k)); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (kd === 'gravOrb') {                      // quả cầu trọng lực: to theo scale, xoáy chấm hút
        sc = s.scale || 1; r *= sc;
        K.dotRing(x, y, 120 * sc, 0.45, 2, -t * 22);
        ctx.fillStyle = p.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; circle(x, y, r); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = p.edge; ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(x, y, r * 0.62, t * 6, t * 6 + 4); ctx.stroke();
        ctx.fillStyle = P.ink; circle(x, y, r * 0.22); ctx.fill();
      } else if (kd === 'snowflake') {             // bông tuyết 6 cành xoay
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (k = 0; k < 3; k++) { var a = t * 5 + k * PI / 3; ctx.moveTo(x - Math.cos(a) * r * 1.3, y - Math.sin(a) * r * 1.3); ctx.lineTo(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3); }
        ctx.strokeStyle = P.ink; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = p.main; ctx.lineWidth = 2.6; ctx.stroke();
        ctx.fillStyle = p.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.4; ctx.beginPath(); hexPath(x, y, r * 0.5, t * 5); ctx.fill(); ctx.stroke();
      } else if (kd === 'plasmaOrb') {             // hạt plasma: rìa sáng
        ctx.globalAlpha = 0.35; ctx.fillStyle = p.edge; circle(x, y, r * 1.7); ctx.fill();
        ctx.globalAlpha = 1; ctx.fillStyle = p.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; circle(x, y, r * 1.1); ctx.fill(); ctx.stroke();
        ctx.fillStyle = p.core; circle(x, y, r * 0.55); ctx.fill();
      } else {                                     // siêu cầu âm thanh: cầu hồng + vòng sóng + nốt nhạc xoay
        ctx.fillStyle = p.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; circle(x, y, r * 1.15); ctx.fill(); ctx.stroke();
        ctx.fillStyle = p.core; circle(x - r * 0.25, y - r * 0.25, r * 0.5); ctx.fill();
        ring2(x, y, r * (1.5 + 0.25 * Math.sin(t * 14)), p.edge, 0.7, 1.6);
        note(x + Math.cos(t * 7) * r * 1.9, y + Math.sin(t * 7) * r * 1.9, 0.8, p, 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawCrystalGems(state, t) {             // Pha lê Q lơ lửng + Đại tinh thể đứng
    var cs = state.crystals, n = cs ? cs.length : 0, i, o, s, bob, cp = pal('crystal'), gs, g, sh;
    for (i = 0; i < n; i++) {
      o = cs[i];
      if (!o || !onScreen(o.x, o.y, 60)) continue;
      s = clamp01(Math.min((o.maxLife - o.life) / 0.3, o.life / 0.4)); bob = Math.sin(t * 2.2 + i) * 5;
      ctx.globalAlpha = 0.18 * s; ctx.fillStyle = P.ink;
      ctx.beginPath(); ctx.ellipse(o.x, o.y + 6, 15 * s, 5 * s, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = s; gem(o.x, o.y - 14 + bob, 24 * s, 38 * s, cp, 1.6);
    }
    gs = state.giants; n = gs ? gs.length : 0;
    for (i = 0; i < n; i++) {
      g = gs[i];
      if (!g || g.phase !== 'stand' || !onScreen(g.x, g.y, g.r)) continue;
      sh = clamp01(g.t / (g.fuse || 3)); sh = sh > 0.7 ? (sh - 0.7) * 14 : 0;           // gần nổ: rung mạnh dần
      ctx.globalAlpha = 0.22; ctx.fillStyle = P.ink;
      ctx.beginPath(); ctx.ellipse(g.x, g.y + 6, g.r * 0.5, g.r * 0.17, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1; gem(g.x + Math.sin(t * 90) * sh, g.y + 4, g.r * 0.62, g.r * 0.95, cp, 2.2);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.globalAlpha = 0.85;     // cung đếm ngược
      ctx.beginPath(); ctx.arc(g.x, g.y, g.r, -PI / 2, -PI / 2 + TAU * clamp01(g.t / (g.fuse || 3))); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function drawMid(state, alpha, t) {
    ctx = K.ctx;
    drawSkillShots(state, alpha, t);
    drawCrystalGems(state, t);
  }

  // ---------------- tầng trên ----------------
  function drawSphereRim(state, alpha, t) {
    var s = state.sphere;
    if (!s || !onScreen(s.x, s.y, s.r)) return;
    var pp = pal('plasma'), f = clamp01(s.life / 0.4), burst = s.phase === 'burst', k, a;
    ctx.globalAlpha = (burst ? 0.5 : 0.28) * f; ctx.strokeStyle = pp.edge; ctx.lineWidth = burst ? 16 : 10; circle(s.x, s.y, s.r); ctx.stroke();
    ring2(s.x, s.y, s.r, pp.core, f, 2.6);
    ctx.fillStyle = pp.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2;
    for (k = 0; k < 10; k++) {                    // hạt năng lượng chạy trên rìa
      a = t * 2.2 + k * TAU / 10;
      ctx.globalAlpha = f; circle(s.x + Math.cos(a) * s.r, s.y + Math.sin(a) * s.r, 4); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawGiantFall(state) {
    var gs = state.giants, n = gs ? gs.length : 0, i, g, u, cp = pal('crystal');
    for (i = 0; i < n; i++) {
      g = gs[i];
      if (!g || g.phase !== 'fall' || !onScreen(g.x, g.y - 300, g.r + 300)) continue;
      u = clamp01(g.t / (g.fallTime || 0.6));
      ctx.globalAlpha = 1; gem(g.x, g.y + 4 - (1 - u * u) * 560, g.r * 0.62, g.r * 0.95, cp, 2.2);
    }
  }

  function drawGravityCharge(p, alpha, t) {         // Trọng lực Q gồng: quả cầu nhỏ lớn dần trên đầu
    var ch = p.charging;
    if (!ch || ch.id !== 'gravityOrb') return;
    var def = (CFG.skills && CFG.skills.gravityOrb) || {}, k = clamp01(ch.t / (ch.max > 0 ? ch.max : (def.maxHold || 2)));
    var x = lerpPos(p, alpha, 'X'), y = lerpPos(p, alpha, 'Y') - p.size * 0.5 - 16 - 10 * k, r = 7 + 15 * k, gp = pal('gravity'), a, j;
    K.dotRing(x, y, r * 2.6, 0.5, 2, -t * 20);
    K.dotRing(x, y, r * 1.8, 0.7, 2, t * 26);
    ctx.fillStyle = gp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; circle(x, y, r); ctx.fill(); ctx.stroke();
    ctx.fillStyle = P.ink; circle(x, y, r * 0.28); ctx.fill();
    ctx.fillStyle = gp.edge;
    for (j = 0; j < 4; j++) { a = -t * 7 + j * PI / 2; ctx.globalAlpha = 0.9; circle(x + Math.cos(a) * r * 1.9, y + Math.sin(a) * r * 1.9, 2.4); ctx.fill(); }
    ctx.globalAlpha = 1;
  }

  // Đuôi sao chổi (Ác quỷ: Lưỡi hái, Trăng máu): đầu sáng dày ở mép đang quét, thuôn nhỏ + mờ dần về sau dọc cung; đỏ rượu → hồng → trong suốt
  var COMET_N = 30, cometFill = [], cometInit = false;
  function initComet() {
    var i, k, r, g, b, a;
    for (i = 0; i < COMET_N; i++) {
      k = i / (COMET_N - 1);                                   // 0 = đầu, 1 = đuôi
      if (k < 0.5) { r = 255 + (245 - 255) * (k / 0.5); g = 200 + (140 - 200) * (k / 0.5); b = 210 + (160 - 210) * (k / 0.5); }      // trắng hồng → hồng
      else { r = 245 + (154 - 245) * ((k - 0.5) / 0.5); g = 140 + (50 - 140) * ((k - 0.5) / 0.5); b = 160 + (70 - 160) * ((k - 0.5) / 0.5); }   // hồng → đỏ rượu
      a = Math.pow(1 - k, 1.05) * 0.95;
      cometFill.push('rgba(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ',' + a.toFixed(3) + ')');
    }
    cometInit = true;
  }
  function drawComet(o, u, f) {
    if (!cometInit) initComet();
    var half = (o.b > 6.3 ? o.b * PI / 180 : o.b) / 2, R = o.a, sweep = easeOut(clamp01(u * 1.6)), head = o.dir - half + 2 * half * sweep, span = 2 * half * 0.85 * Math.min(1, sweep + 0.15);
    var i, a0, a1, k0, k1, w0, w1, c, s;
    ctx.lineJoin = 'round';
    for (i = 0; i < COMET_N - 1; i++) {                          // mỗi lát: băng cung giữa bán kính trong/ngoài, mỏng dần về đuôi
      k0 = i / (COMET_N - 1); k1 = (i + 1) / (COMET_N - 1);
      a0 = head - span * k0; a1 = head - span * k1;
      w0 = R * (0.04 + 0.34 * (1 - k0) * (1 - k0)); w1 = R * (0.04 + 0.34 * (1 - k1) * (1 - k1));
      ctx.globalAlpha = f < 0.35 ? f / 0.35 : 1; ctx.fillStyle = cometFill[i];
      ctx.beginPath(); ctx.arc(o.x, o.y, R, a0, a1, true);
      ctx.lineTo(o.x + Math.cos(a1) * (R - w1), o.y + Math.sin(a1) * (R - w1)); ctx.lineTo(o.x + Math.cos(a0) * (R - w0), o.y + Math.sin(a0) * (R - w0)); ctx.closePath(); ctx.fill();
    }
    c = Math.cos(head); s = Math.sin(head);                      // đầu sao chổi: chấm sáng viền mực ở mép
    ctx.globalAlpha = Math.min(1, f * 1.5); ctx.fillStyle = '#FFE4EC'; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.6;
    circle(o.x + c * (R - R * 0.06), o.y + s * (R - R * 0.06), Math.max(3, R * 0.045)); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#4A3A5C';                                   // hạt lửa đen rơi dọc đuôi
    for (i = 0; i < 6; i++) {
      var ak = head - span * (0.15 + 0.14 * i), rr = R - R * 0.05 - frac(u * 2 + i * 0.37) * R * 0.18;
      ctx.globalAlpha = 0.8 * (1 - u) * f; circle(o.x + Math.cos(ak) * rr, o.y + Math.sin(ak) * rr, 2.2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Hình dạng tức thời (skillShape): cone / rect / hex / square / semicircle
  function drawShape(o, t) {
    var u = clamp01(1 - o.life / o.dur), f = 1 - u, p = pal(o.el), k, r, a, e;
    if (o.shape === 'cone' && o.el === 'demon') { drawComet(o, u, f); }
    else if (o.shape === 'cone') {
      var half = (o.b > 6.3 ? o.b * PI / 180 : o.b) / 2, R = o.a;
      ctx.globalAlpha = 0.14 * f; ctx.fillStyle = p.main;
      ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.arc(o.x, o.y, R * easeOut(clamp01(u * 2)), o.dir - half, o.dir + half); ctx.closePath(); ctx.fill();
      ctx.lineCap = 'round';
      for (k = 0; k < 3; k++) {                   // 3 cung âm lan dần
        e = clamp01(u * 1.5 - k * 0.16); if (e <= 0) continue;
        r = R * easeOut(e); a = f * (1 - k * 0.2) * (e < 1 ? 1 : 0.5);
        ctx.globalAlpha = a; ctx.strokeStyle = P.ink; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(o.x, o.y, r, o.dir - half, o.dir + half); ctx.stroke();
        ctx.strokeStyle = k === 1 ? p.core : p.main; ctx.lineWidth = 3.4; ctx.stroke();
      }
    } else if (o.shape === 'rect') {
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.dir);
      ctx.globalAlpha = 0.14 * f; ctx.fillStyle = p.main; ctx.fillRect(0, -o.b / 2, o.a, o.b);
      dashed(true); ctx.globalAlpha = 0.8 * f; ctx.strokeStyle = P.inkSoft; ctx.lineWidth = 2.2; ctx.strokeRect(0, -o.b / 2, o.a, o.b); dashed(false);
      ctx.lineCap = 'round';
      for (k = 0; k < 9; k++) {                   // gió tuyết thổi dọc hình
        var px = frac(u * 1.8 + k * 0.139) * o.a, py = ((k * 0.381) % 1 - 0.5) * o.b * 0.86;
        ctx.globalAlpha = f * (px / o.a < 0.15 ? px / o.a / 0.15 : 1);
        ctx.beginPath(); ctx.moveTo(px - 16, py); ctx.lineTo(px + 8, py);
        ctx.strokeStyle = P.ink; ctx.lineWidth = 4.4; ctx.stroke(); ctx.strokeStyle = k & 1 ? p.core : p.main; ctx.lineWidth = 2.4; ctx.stroke();
      }
      ctx.restore();
    } else if (o.shape === 'hex' || o.shape === 'square') {
      var sc = easeOut(clamp01(u * 3));
      R = o.a * sc;
      ctx.globalAlpha = 0.15 * f; ctx.fillStyle = p.main; ctx.beginPath();
      if (o.shape === 'hex') hexPath(o.x, o.y, R, 0); else ctx.rect(o.x - R, o.y - R, R * 2, R * 2);
      ctx.fill();
      ctx.globalAlpha = f; ctx.lineJoin = 'round'; ctx.strokeStyle = P.ink; ctx.lineWidth = 5; ctx.beginPath();
      if (o.shape === 'hex') hexPath(o.x, o.y, R, 0); else ctx.rect(o.x - R, o.y - R, R * 2, R * 2);
      ctx.stroke(); ctx.strokeStyle = p.main; ctx.lineWidth = 2.8; ctx.stroke();
      if (o.shape === 'hex') {                    // cành tuyết / vòng thu vào giữa
        ctx.globalAlpha = f * 0.8; ctx.lineCap = 'round'; ctx.strokeStyle = p.edge; ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (k = 0; k < 3; k++) { a = k * PI / 3; ctx.moveTo(o.x - Math.cos(a) * R, o.y - Math.sin(a) * R); ctx.lineTo(o.x + Math.cos(a) * R, o.y + Math.sin(a) * R); }
        ctx.stroke();
        ctx.globalAlpha = f; ctx.beginPath(); hexPath(o.x, o.y, R * (1 - u) * 0.8, PI / 6); ctx.stroke();
      }
    } else if (o.shape === 'ring') {              // vòng đẩy tại điểm xuất phát (Plasma E)
      R = o.a * (0.25 + 0.75 * easeOut(clamp01(u * 2.2)));
      ctx.globalAlpha = 0.18 * f; ctx.fillStyle = p.main; circle(o.x, o.y, R); ctx.fill();
      ring2(o.x, o.y, R, p.main, f, 3);
      ctx.lineCap = 'round'; ctx.strokeStyle = p.edge; ctx.lineWidth = 2.4; ctx.globalAlpha = f; ctx.beginPath();
      for (k = 0; k < 10; k++) { a = k * TAU / 10 + 0.3; ctx.moveTo(o.x + Math.cos(a) * R * 0.7, o.y + Math.sin(a) * R * 0.7); ctx.lineTo(o.x + Math.cos(a) * R * 0.95, o.y + Math.sin(a) * R * 0.95); }
      ctx.stroke();
    } else if (o.shape === 'semicircle') {        // lưỡi pha lê quét từ trái sang phải
      var R2 = o.a, sa = o.dir - PI / 2, ang = sa + PI * easeOut(clamp01(u * 1.4));
      ctx.globalAlpha = 0.2 * f; ctx.fillStyle = p.main;
      ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.arc(o.x, o.y, R2, sa, ang); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = f; ctx.lineJoin = 'round';
      ctx.fillStyle = p.core; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x + Math.cos(ang - 0.09) * R2 * 0.8, o.y + Math.sin(ang - 0.09) * R2 * 0.8);
      ctx.lineTo(o.x + Math.cos(ang) * R2 * 1.05, o.y + Math.sin(ang) * R2 * 1.05);
      ctx.lineTo(o.x + Math.cos(ang + 0.09) * R2 * 0.8, o.y + Math.sin(ang + 0.09) * R2 * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = p.edge; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(o.x, o.y, R2, sa, ang); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawTop(state, alpha, t) {
    ctx = K.ctx;
    drawSphereRim(state, alpha, t);
    drawGiantFall(state);
    drawGravityCharge(state.player, alpha, t);
    drawBladeWindup(state.player, alpha, t);
    for (var i = 0; i < SHAPE_MAX; i++) {
      var o = shapes[i];
      if (o.life > 0) { if (K.fxDt > 0) o.life -= K.fxDt; if (o.life > 0 && onScreen(o.x, o.y, o.a + 80)) drawShape(o, t); }
    }
  }

  // ---------------- từng zombie: lạnh / băng / dấu nốt nhạc ----------------
  function drawZombie(z, x, y, rx, ry, t) {
    if (z.dazzleTime > 0) {                         // chói lóa: 3 tia lấp lánh vàng xoay quanh đầu
      var dz = z.r, dy0 = y - ry - 4, q;
      ctx.fillStyle = P.badge; ctx.strokeStyle = P.ink; ctx.lineWidth = 1; ctx.beginPath();
      for (var di = 0; di < 3; di++) {
        var da = t * 3 + di * TAU / 3, dx0 = x + Math.cos(da) * dz * 0.85, dyy = dy0 + Math.sin(da) * 4; q = 3.2 + Math.sin(t * 9 + di * 2) * 1.2;
        ctx.moveTo(dx0, dyy - q); ctx.lineTo(dx0 + q * 0.3, dyy - q * 0.3); ctx.lineTo(dx0 + q, dyy); ctx.lineTo(dx0 + q * 0.3, dyy + q * 0.3);
        ctx.lineTo(dx0, dyy + q); ctx.lineTo(dx0 - q * 0.3, dyy + q * 0.3); ctx.lineTo(dx0 - q, dyy); ctx.lineTo(dx0 - q * 0.3, dyy - q * 0.3); ctx.closePath();
      }
      ctx.fill(); ctx.stroke();
    }
    var ip = pal('ice'), c = z.chill > 0 ? z.chill : 0, fz = z.frozenTime > 0, r = z.r;
    if (c > 0 && !fz) {                             // lạnh: phủ xanh băng nhạt, từ 2 lạnh có vành sương
      ctx.globalAlpha = 0.14 * c; ctx.fillStyle = ip.main;
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
      if (c >= 2) {
        ctx.globalAlpha = 0.35 * c; ctx.strokeStyle = ip.edge; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.ellipse(x, y, rx + 2.5, ry + 2.5, 0, 0, TAU); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (fz) {                                       // khối băng bọc zombie; sắp vỡ thì nứt
      var bw = rx + 5, bh = ry + 5;
      ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.62; ctx.fillStyle = ip.core;
      ctx.beginPath(); K.rrect(x - bw, y - bh, bw * 2, bh * 2, Math.min(9, r * 0.45)); ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; ctx.stroke();
      ctx.strokeStyle = '#FFFFFF'; ctx.globalAlpha = 0.85; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - bw * 0.62, y - bh * 0.35); ctx.lineTo(x - bw * 0.62, y - bh * 0.7); ctx.lineTo(x - bw * 0.28, y - bh * 0.8); ctx.stroke();
      if (z.frozenTime < 0.45) {
        ctx.globalAlpha = 1; ctx.strokeStyle = ip.edge; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x - bw * 0.1, y - bh); ctx.lineTo(x + bw * 0.1, y - bh * 0.3); ctx.lineTo(x - bw * 0.2, y + bh * 0.1); ctx.lineTo(x + bw * 0.25, y + bh); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (z.markTime > 0) {                           // dấu: nốt nhạc nhỏ lắc trên đầu
      var top = z.type === 'boss' ? y - ry * 1.75 - 8 : y - ry - (z.stunTime > 0 ? 18 : 10);
      note(x - 3, top + Math.sin(t * 6 + (z.id | 0)) * 2, Math.max(0.8, Math.min(1.4, r / 14)), pal('sound'), 1);
    }
  }

  // ---------------- đạn vũ khí: nốt nhạc / mảnh pha lê / hạt plasma / cầu tuyết ----------------
  function drawBullets(state, alpha, wp) {          // true = đã vẽ hết đạn (render.js bỏ qua đường vẽ mặc định)
    var isS = wp === P.pal.sound, isC = wp === P.pal.crystal, isP = wp === P.pal.plasma, isI = wp === P.pal.ice, isG = wp === P.pal.gravity;
    if (!(isS || isC || isP || isI || isG)) return false;
    var bs = state.bullets, n = bs.length, i, k, b, x, y, r, L, sp, ux, uy, a;
    var cl = K.camX - K.VIEW.w / 2 - 40, cr = K.camX + K.VIEW.w / 2 + 40, ct = K.camY - K.VIEW.h / 2 - 40, cb = K.camY + K.VIEW.h / 2 + 40;
    ctx = K.ctx;
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.kind === 'leaf' || b.style === 'feather') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (x < cl || x > cr || y < ct || y > cb) continue;
      r = b.r || 5;
      sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1; ux = b.vx / sp; uy = b.vy / sp;
      if (b.kind === 'note' || (isS && b.kind !== 'shard')) {
        note(x - 2, y + 3, Math.max(0.9, r / 5), wp, 1);
      } else if (b.kind === 'shard' || isC) {      // mảnh pha lê: thoi nhọn theo hướng bay
        L = r * 2.8;
        ctx.lineJoin = 'round'; ctx.fillStyle = wp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline;
        ctx.beginPath(); ctx.moveTo(x + ux * L, y + uy * L); ctx.lineTo(x - uy * r * 0.9, y + ux * r * 0.9);
        ctx.lineTo(x - ux * L * 0.6, y - uy * L * 0.6); ctx.lineTo(x + uy * r * 0.9, y - ux * r * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = wp.core; ctx.beginPath(); ctx.moveTo(x + ux * L, y + uy * L); ctx.lineTo(x - uy * r * 0.9, y + ux * r * 0.9);
        ctx.lineTo(x - ux * L * 0.2, y - uy * L * 0.2); ctx.closePath(); ctx.fill();
      } else if (isP) {                             // hạt plasma: rìa sáng + vệt dài (xuyên mọi zombie)
        ctx.globalAlpha = 0.45; ctx.strokeStyle = wp.edge; ctx.lineWidth = r * 1.6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x - ux * r * 4, y - uy * r * 4); ctx.lineTo(x, y); ctx.stroke();
        ctx.globalAlpha = 1; ctx.fillStyle = wp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline; circle(x, y, r * 1.2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = wp.core; circle(x, y, r * 0.55); ctx.fill();
      } else if (isI) {                             // cầu tuyết: bóng xanh băng + dấu tuyết
        ctx.fillStyle = wp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline; circle(x, y, r * 1.25); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = wp.edge; ctx.lineWidth = 1.2; ctx.lineCap = 'round'; ctx.beginPath();
        for (k = 0; k < 3; k++) { a = k * PI / 3 + x * 0.05; ctx.moveTo(x - Math.cos(a) * r * 0.8, y - Math.sin(a) * r * 0.8); ctx.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8); }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    return true;
  }

  // ---------------- sự kiện ----------------
  function addShape(e) {
    if (e.element !== undefined && typeof e.element !== 'string') return;      // bỏ qua sự kiện sai tham số (element phải là chuỗi)
    var o = shapes[shapeHead]; shapeHead = (shapeHead + 1) % SHAPE_MAX;
    o.dur = Math.max(0.1, e.duration || 0.3); o.life = o.dur; o.shape = e.shape; o.x = e.x; o.y = e.y; o.dir = e.dir || 0; o.el = e.element || 'sound';
    if (e.shape === 'cone') { o.a = e.range || 300; o.b = e.angle || 75; }
    else if (e.shape === 'rect') { o.a = e.length || 300; o.b = e.width || 100; }
    else if (e.shape === 'square') { o.a = e.half || 150; o.b = 0; }
    else if (e.shape === 'semicircle') { o.a = e.radius || 200; o.b = 0; }
    else if (e.shape === 'ring') { o.a = e.radius || 110; o.b = 0; if (!e.element) o.el = 'plasma'; }
    else { o.a = e.radius || 120; o.b = 0; }
  }

  function bind() {
    var E = Game.Events;
    if (!E) return;
    offs.forEach(function (off) { off(); });
    offs.length = 0;
    offs.push(E.on('skillShape', function (e) { if (e && e.shape) addShape(e); }));
    offs.push(E.on('skillExplosion', function (e) {
      if (!e) return;
      var r = e.radius || 100, k = e.kind, sp = P.pal.sound, ip = P.pal.ice, pp = P.pal.plasma, cp = P.pal.crystal, gp = P.pal.gravity;
      if (k === 'stage') {                          // siêu cầu âm thanh nổ
        K.addFx(5, e.x, e.y, 0, 0, 0.55, r, sp.main); K.addFx(2, e.x, e.y, 0, 0, 0.7, r * 1.15, P.ink);
        K.addFx(3, e.x, e.y, 0, 0, 0.2, r * 0.4, sp.core); K.burst(e.x, e.y, sp.main, 26, 320, r * 0.4, sp.edge);
      } else if (k === 'shatter') {                 // phá băng: mảnh vỡ
        K.addFx(2, e.x, e.y, 0, 0, 0.4, 46, P.ink); K.addFx(3, e.x, e.y, 0, 0, 0.14, 22, '#FFFFFF');
        K.burst(e.x, e.y, ip.main, 16, 300, 12, ip.edge);
      } else if (k === 'plasma') {
        K.addFx(5, e.x, e.y, 0, 0, 0.45, r, pp.main); K.addFx(2, e.x, e.y, 0, 0, 0.5, r * 1.15, P.ink);
        K.addFx(3, e.x, e.y, 0, 0, 0.2, r * 0.5, pp.core); K.burst(e.x, e.y, pp.main, 22, 300, r * 0.3, pp.edge);
      } else if (k === 'crystalImpact' || k === 'crystalBurst') {
        var big = k === 'crystalBurst';
        K.addFx(5, e.x, e.y, 0, 0, big ? 0.6 : 0.45, r, cp.main); K.addFx(2, e.x, e.y, 0, 0, 0.6, r * 1.15, P.ink);
        if (big) K.addFx(2, e.x, e.y, 0, 0, 0.8, r * 1.4, P.ink);
        K.burst(e.x, e.y, cp.main, big ? 40 : 24, big ? 380 : 300, r * 0.4, cp.edge);
      } else if (k === 'gravity') {
        K.addFx(5, e.x, e.y, 0, 0, 0.45, r, gp.main); K.addFx(2, e.x, e.y, 0, 0, 0.5, r * 1.2, P.ink);
        K.burst(e.x, e.y, gp.main, 16, 220, r * 0.3, gp.edge);
      } else if (k === 'slam') {                    // đáp đè: sóng vòng + bụi
        K.addFx(5, e.x, e.y, 0, 0, 0.5, r, gp.main); K.addFx(2, e.x, e.y, 0, 0, 0.55, r, P.ink); K.addFx(2, e.x, e.y, 0, 0, 0.8, r * 1.25, P.ink);
        K.burst(e.x, e.y, gp.main, 28, 340, r * 0.5, gp.edge);
      }
    }));
    offs.push(E.on('playerWarp', function (e) {     // dịch chuyển: vòng ở điểm đi và điểm đến, hạt dọc đường
      if (!e) return;
      var pp = P.pal.plasma, i, f;
      K.addFx(2, e.fromX, e.fromY, 0, 0, 0.35, 44, P.ink); K.addFx(5, e.fromX, e.fromY, 0, 0, 0.3, 36, pp.main);
      K.addFx(2, e.x, e.y, 0, 0, 0.4, 56, P.ink); K.addFx(3, e.x, e.y, 0, 0, 0.16, 26, pp.core);
      for (i = 0; i < 10; i++) {
        f = i / 9; K.addFx(i & 1, e.fromX + (e.x - e.fromX) * f, e.fromY + (e.y - e.fromY) * f, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60,
          0.4 + Math.random() * 0.3, 3 + Math.random() * 3, i % 3 ? pp.main : pp.edge);
      }
    }));
    offs.push(E.on('skillCast', function (e) {
      var p = Game.state && Game.state.player; if (!e || !p) return;
      var id = e.id || (p.loadout && p.loadout[e.key]);
      if (id === 'echoWave') {                      // thả sóng vang
        K.addFx(2, p.x, p.y, 0, 0, 0.35, 70, P.ink); K.burst(p.x, p.y, P.pal.sound.main, 10, 180, 10, P.pal.sound.edge);
      } else if (id === 'deepFreeze') {              // đóng băng diện rộng: sương lạnh quanh người chơi
        K.addFx(2, p.x, p.y, 0, 0, 0.6, 140, P.ink); K.addFx(5, p.x, p.y, 0, 0, 0.5, 100, P.pal.ice.main);
        K.burst(p.x, p.y, P.pal.ice.main, 18, 260, 20, P.pal.ice.edge);
      }
    }));
  }

  function init(kit) {
    K = kit; ctx = K.ctx; P = K.P; CFG = K.CFG;
    RED = K.mix(P.pal.sound.main, 238, 110, 110, 0.55);
    if (!shapes.length) for (var i = 0; i < SHAPE_MAX; i++) shapes.push({ life: 0, dur: 1, shape: '', x: 0, y: 0, dir: 0, el: 'sound', a: 0, b: 0 });
    bind();
  }

  Game.RenderElements2 = { init: init, drawGround: drawGround, drawMid: drawMid, drawTop: drawTop, drawZombie: drawZombie, drawBullets: drawBullets };
})(window.Game);
