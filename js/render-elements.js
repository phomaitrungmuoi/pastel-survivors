/* render-elements.js — Model B: hình vẽ cho các hệ Gió, Điện, Đất (flat pastel, viền mực, vòng chấm).
 * Là phần mở rộng của render.js: render.js tạo bộ dụng cụ Game.RenderKit (ctx, màu, hàm vẽ dùng chung, pool FX)
 * rồi gọi init(kit) và 3 hàm vẽ theo tầng: drawGround (dưới thực thể), drawMid (cùng tầng thực thể), drawTop (trên cùng).
 * Chỉ ĐỌC Game.state; hiệu ứng phụ đi qua pool FX của render.js. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';
  if (Game.RenderElements) return;   // render.js tự nạp file này; nếu index.html cũng có thẻ script thì bỏ qua lần thứ hai

  var TAU = Math.PI * 2;
  var K, ctx, P, CFG;
  var offs = [];
  var cloudFill = '#DCDAE8';

  function frac(v) { return v - Math.floor(v); }
  function easeOut(u) { return 1 - (1 - u) * (1 - u) * (1 - u); }
  function lerpPos(o, alpha, key) {                 // nội suy theo prevX/prevY nếu có
    var lk = key.toLowerCase();
    return o['prev' + key] !== undefined ? o['prev' + key] + (o[lk] - o['prev' + key]) * alpha : o[lk];
  }

  // Đám mây flat: 3 cụm tròn + đế bo góc, viền mực dày rồi tô đè → chỉ còn viền ngoài
  function drawCloud(cx, cy, w, a) {
    ctx.globalAlpha = a; ctx.fillStyle = cloudFill; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 2; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.08, cy); ctx.arc(cx - w * 0.28, cy, w * 0.2, 0, TAU);
    ctx.moveTo(cx + w * 0.48, cy); ctx.arc(cx + w * 0.28, cy, w * 0.2, 0, TAU);
    ctx.moveTo(cx + w * 0.27, cy - w * 0.08); ctx.arc(cx, cy - w * 0.08, w * 0.27, 0, TAU);
    K.rrect(cx - w * 0.46, cy, w * 0.92, w * 0.16, w * 0.08);
    ctx.stroke(); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ---------------- tầng dưới: dưới thực thể ----------------
  function drawCharge(state, alpha, t) {          // gồng E (Gió xoáy): vòng chấm quanh người chơi to dần theo t/max
    var p = state.player, ch = p.charging;
    if (!ch || ch.id === 'echoWave' || ch.id === 'gravityOrb') return;     // hai kiểu gồng này do render-elements2.js vẽ
    var def = (CFG.skills && CFG.skills[ch.id]) || {};
    var k = Math.min(1, ch.t / (def.chargeTime || ch.max || 1));
    var r0 = def.radius || 170, r1 = def.maxRadius || r0, rr = r0 + (r1 - r0) * k;
    var x = lerpPos(p, alpha, 'X'), y = lerpPos(p, alpha, 'Y');
    ctx.globalAlpha = 0.06 + 0.1 * k; ctx.fillStyle = P.wind;
    ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
    K.dotRing(x, y, rr, 0.95, 2.6, t * 18);
    K.dotRing(x, y, rr * 0.62, 0.45 * k, 2, -t * 12);
    ctx.globalAlpha = 0.5 + 0.5 * k; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline;
    ctx.beginPath(); ctx.arc(x, y, rr, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();   // cung mực = tiến độ gồng
    ctx.globalAlpha = 1;
  }

  function drawStorms(state, t) {                 // giông bão: mây xám nhạt + vòng chấm co dần trong thời gian delay
    var ss = state.storms, n = ss ? ss.length : 0, i, o, u, rr;
    for (i = 0; i < n; i++) {
      o = ss[i];
      u = Math.min(1, o.t / (o.delay || 1.5));
      rr = o.r * (1 + 0.6 * (1 - u) * (1 - u));
      ctx.globalAlpha = 0.05 + 0.1 * u; ctx.fillStyle = P.ink;
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill();
      K.dotRing(o.x, o.y, o.r, 0.45, 2.2, 0);
      K.dotRing(o.x, o.y, rr, 0.95, 2.6, -t * 16);
      drawCloud(o.x, o.y - o.r * 0.35 + Math.sin(t * 2 + o.x) * 4, o.r * 1.5, easeOut(Math.min(1, o.t / 0.3)) * 0.95);
    }
    ctx.globalAlpha = 1;
  }

  function drawWindRings(state) {                 // sóng gió lan rất nhanh từ tâm
    var rs = state.windRings, n = rs ? rs.length : 0, i, o, f;
    for (i = 0; i < n; i++) {
      o = rs[i];
      f = 1 - (o.maxR > 0 ? Math.min(1, o.r / o.maxR) : 0) * 0.7;
      ctx.globalAlpha = 0.12 * f; ctx.fillStyle = P.wind;
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill();
      K.dotRing(o.x, o.y, o.r * 0.88, 0.5 * f, 2, 0);
      K.dotRing(o.x, o.y, o.r, 0.95 * f + 0.05, 2.6, 0);
      ctx.globalAlpha = 0.7 * f; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.6;
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawCyclones(state, alpha, t) {        // cuồng phong: lốc lớn xoay + vạch hút chạy vào tâm
    var cs = state.cyclones, n = cs ? cs.length : 0, i, j, k, o, x, y, g, fade, rr, f, a, ang;
    for (i = 0; i < n; i++) {
      o = cs[i];
      x = lerpPos(o, alpha, 'X'); y = lerpPos(o, alpha, 'Y');
      g = easeOut(Math.min(1, ((o.maxLife || 6) - o.life) / 0.3)); fade = Math.min(1, o.life / 0.5);
      ctx.globalAlpha = 0.12 * fade; ctx.fillStyle = P.wind;
      ctx.beginPath(); ctx.arc(x, y, o.r * g, 0, TAU); ctx.fill();
      K.dotRing(x, y, o.pullR * g, 0.5 * fade, 2.2, t * 8);
      K.dotRing(x, y, o.r * g, 0.9 * fade, 2.4, 0);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (j = 0; j < 2; j++) {                    // lượt 0: nét gió dày, lượt 1: nét mực mảnh
        ctx.globalAlpha = (j ? 0.9 : 0.85) * fade; ctx.strokeStyle = j ? P.ink : P.wind; ctx.lineWidth = j ? P.outline : 5;
        ctx.beginPath();
        for (k = 0; k < 4; k++) {
          for (a = 0; a <= 16; a++) {
            f = a / 16; rr = o.r * g * (1 - 0.9 * f); ang = -t * 5 + k * TAU / 4 + f * 2.6;
            if (a) ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr); else ctx.moveTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr);
          }
        }
        ctx.stroke();
      }
      ctx.strokeStyle = P.windEdge; ctx.lineWidth = 2;              // vạch hút chạy vào tâm
      for (k = 0; k < 10; k++) {
        f = frac(t * 0.9 + k * 0.37); rr = o.pullR * g * (1 - f); ang = k * TAU / 10 + t * 0.8;
        ctx.globalAlpha = f * 0.8 * fade;
        ctx.beginPath(); ctx.moveTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr);
        ctx.lineTo(x + Math.cos(ang) * (rr - 14), y + Math.sin(ang) * (rr - 14)); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawPillarWarn(state) {                // trụ đất pha báo trước: vết nứt + vòng chấm
    var ps = state.pillars, n = ps ? ps.length : 0, i, k, o, u, len, ang;
    for (i = 0; i < n; i++) {
      o = ps[i];
      if (o.t >= o.warn) continue;
      u = o.t / (o.warn || 0.3);
      ctx.globalAlpha = 0.15 * u; ctx.fillStyle = P.earth;
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill();
      K.dotRing(o.x, o.y, o.r, 0.5 + 0.4 * u, 2.2, 0);
      ctx.globalAlpha = 0.85; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      for (k = 0; k < 6; k++) {
        ang = k * TAU / 6 + 0.4; len = o.r * (0.35 + 0.55 * u);
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(o.x + Math.cos(ang + 0.25) * len * 0.5, o.y + Math.sin(ang + 0.25) * len * 0.5);
        ctx.lineTo(o.x + Math.cos(ang - 0.1) * len, o.y + Math.sin(ang - 0.1) * len);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawGround(state, alpha, t) {
    ctx = K.ctx;
    drawCharge(state, alpha, t);
    drawStorms(state, t);
    drawWindRings(state);
    drawCyclones(state, alpha, t);
    drawPillarWarn(state);
  }

  // ---------------- tầng giữa: cùng tầng thực thể ----------------
  function drawEarthWalls(state) {                // ép đá: 2 khối đá dài trượt vào nhau, rồi vỡ vụn
    var ws = state.earthWalls, n = ws ? ws.length : 0, i, k, w, sgn, vc, len, th, cu, tt, bw, s, du, dv, def, ct;
    def = (CFG.skills && CFG.skills.crushingWalls) || {}; th = def.thickness || 22; ct = def.crumbleTime || 0.3;
    for (i = 0; i < n; i++) {
      w = ws[i]; len = w.length; cu = 0;
      if (w.phase === 'crumble') { tt = w.t > w.closeTime ? w.t - w.closeTime : w.t; cu = Math.min(1, tt / ct); }
      ctx.save();
      ctx.translate(w.x, w.y); ctx.rotate(w.dir);
      ctx.fillStyle = P.earth; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline; ctx.lineJoin = 'round';
      for (sgn = -1; sgn <= 1; sgn += 2) {
        vc = sgn * w.offset;
        if (!cu) {
          ctx.beginPath(); K.rrect(-len / 2, vc - th / 2, len, th, 5); ctx.fill(); ctx.stroke();
          ctx.strokeStyle = P.inkSoft; ctx.lineWidth = 1; ctx.beginPath();     // khe giữa các khối đá
          for (k = 1; k < 5; k++) { ctx.moveTo(-len / 2 + len * k / 5, vc - th / 2); ctx.lineTo(-len / 2 + len * k / 5, vc + th / 2); }
          ctx.stroke(); ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline;
        } else {                                                                // vỡ thành 5 mảnh văng ra, nhỏ dần + mờ
          bw = len / 5; s = 1 - 0.5 * cu; ctx.globalAlpha = 1 - cu;
          for (k = 0; k < 5; k++) {
            dv = sgn * (10 + 30 * frac(Math.sin(k * 12.9 + sgn) * 437.5)) * cu; du = (frac(Math.sin(k * 78.2) * 437.5) - 0.5) * 30 * cu;
            ctx.beginPath(); K.rrect(-len / 2 + k * bw + du + bw * (1 - s) / 2, vc + dv - th * s / 2, bw * s * 0.92, th * s, 4);
            ctx.fill(); ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();
    }
  }

  function drawPillars(state, t) {                // trụ đất: trồi lên, đứng yên, sụp xuống trong 0.3s cuối
    var ps = state.pillars, n = ps ? ps.length : 0, i, k, o, rise, col, H, W, sx;
    for (i = 0; i < n; i++) {
      o = ps[i];
      if (o.t < o.warn) continue;
      rise = easeOut(Math.min(1, (o.t - o.warn) / 0.18)); col = o.life < 0.3 ? Math.max(0, o.life / 0.3) : 1;
      H = o.r * 1.25 * rise * col; W = o.r * 0.62; sx = col < 1 ? Math.sin(t * 60 + i) * 2 : 0;
      ctx.fillStyle = P.shadow;
      ctx.beginPath(); ctx.ellipse(o.x, o.y + 2, W * 1.3, W * 0.4, 0, 0, TAU); ctx.fill();
      K.dotRing(o.x, o.y, o.r, 0.35 * col, 2, 0);
      ctx.globalAlpha = 1;                               // dotRing để lại alpha thấp → đặt lại trước khi vẽ thân trụ
      ctx.fillStyle = P.earth; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline; ctx.lineJoin = 'round';
      ctx.beginPath(); K.rrect(o.x - W + sx, o.y - H, W * 2, H, 6); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = P.inkSoft; ctx.lineWidth = 1;                                // vân đất
      ctx.beginPath();
      for (k = 1; k <= 2; k++) { ctx.moveTo(o.x - W + sx, o.y - H * k / 3); ctx.lineTo(o.x + W + sx, o.y - H * k / 3); }
      ctx.stroke();
      ctx.fillStyle = P.earthCore; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline;
      ctx.beginPath(); ctx.ellipse(o.x + sx, o.y - H, W, W * 0.35, 0, 0, TAU); ctx.fill(); ctx.stroke();
    }
  }

  function drawShots(state, alpha, t) {           // gale (lốc nhỏ) và boulder (đá bay parabol + bóng)
    var ss = state.skillShots, n = ss ? ss.length : 0, i, k, s, x, y, r, sp, spin, u, h, hn, tx, ty, R, a, def;
    for (i = 0; i < n; i++) {
      s = ss[i];
      if (s.kind !== 'gale' && s.kind !== 'boulder') continue;
      x = lerpPos(s, alpha, 'X'); y = lerpPos(s, alpha, 'Y'); r = s.r || 16;
      if (s.kind === 'gale') {
        spin = t * 12 + i * 2;
        ctx.strokeStyle = P.windEdge; ctx.lineCap = 'round'; ctx.lineWidth = r * 0.9; ctx.globalAlpha = 0.4;
        ctx.beginPath(); ctx.moveTo(x - s.vx * 0.05, y - s.vy * 0.05); ctx.lineTo(x, y); ctx.stroke();
        ctx.globalAlpha = 1; ctx.fillStyle = P.wind; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline;
        ctx.beginPath(); ctx.arc(x, y, r * 0.9, 0, TAU); ctx.fill(); ctx.stroke();
        for (k = 0; k < 2; k++) {
          ctx.beginPath(); ctx.arc(x, y, r * (0.3 + 0.3 * k), spin + k * 2, spin + k * 2 + 3.6); ctx.stroke();
        }
      } else {
        def = (CFG.skills && CFG.skills.boulder) || {};
        tx = s.tx !== undefined ? s.tx : x; ty = s.ty !== undefined ? s.ty : y;
        u = s.flightTime > 0 ? Math.min(1, s.t / s.flightTime) : 1; h = 4 * 120 * u * (1 - u); hn = h / 120;
        R = def.radius || 110;
        ctx.fillStyle = P.earth; ctx.globalAlpha = 0.12 + 0.12 * u;                  // vùng rơi: vòng chấm co dần
        ctx.beginPath(); ctx.arc(tx, ty, R, 0, TAU); ctx.fill();
        K.dotRing(tx, ty, R * (1.12 - 0.12 * u), 0.7, 2.4, 0);
        ctx.globalAlpha = 1; ctx.fillStyle = P.shadow;                               // bóng dưới đất co theo độ cao
        ctx.beginPath(); ctx.ellipse(x, y + 2, r * 1.5 * (1 - 0.4 * hn), r * 0.55 * (1 - 0.4 * hn), 0, 0, TAU); ctx.fill();
        ctx.fillStyle = P.earth; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline; ctx.lineJoin = 'round';
        ctx.beginPath();                                                             // tảng đá: đa giác 7 cạnh, xoay
        for (k = 0; k < 7; k++) {
          a = t * 4 + k * TAU / 7; sp = r * 1.3 * (0.85 + 0.3 * frac(Math.sin(k * 12.9898 + i) * 43758.5453));
          if (k) ctx.lineTo(x + Math.cos(a) * sp, y - h + Math.sin(a) * sp); else ctx.moveTo(x + Math.cos(a) * sp, y - h + Math.sin(a) * sp);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = P.earthCore;
        ctx.beginPath(); ctx.arc(x - r * 0.35, y - h - r * 0.35, r * 0.28, 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawMid(state, alpha, t) {
    ctx = K.ctx;
    drawEarthWalls(state);
    drawPillars(state, t);
    drawShots(state, alpha, t);
  }

  // Đạn của vũ khí Đất: viên gạch chữ nhật xoay theo hướng bay (render.js gọi khi vũ khí đang đeo thuộc hệ Đất)
  function drawBricks(state, alpha) {
    ctx = K.ctx;
    var bs = state.bullets, n = bs.length, i, b, x, y, r, c, s, hw = 0, hh = 0, vl;
    var cl = K.camX - K.VIEW.w / 2, cr = K.camX + K.VIEW.w / 2, ct = K.camY - K.VIEW.h / 2, cb = K.camY + K.VIEW.h / 2;
    function corners(px, py, cc, ss) {
      ctx.moveTo(px + cc * hw - ss * hh, py + ss * hw + cc * hh); ctx.lineTo(px - cc * hw - ss * hh, py - ss * hw + cc * hh);
      ctx.lineTo(px - cc * hw + ss * hh, py - ss * hw - cc * hh); ctx.lineTo(px + cc * hw + ss * hh, py + ss * hw - cc * hh); ctx.closePath();
    }
    ctx.strokeStyle = P.earthEdge; ctx.lineCap = 'round'; ctx.lineWidth = 5; ctx.globalAlpha = 0.4; ctx.beginPath();
    for (i = 0; i < n; i++) {
      b = bs[i]; x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (x < cl - 40 || x > cr + 40 || y < ct - 40 || y > cb + 40) continue;
      ctx.moveTo(x - b.vx * 0.04, y - b.vy * 0.04); ctx.lineTo(x, y);
    }
    ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = P.earth; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      b = bs[i]; x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (x < cl - 40 || x > cr + 40 || y < ct - 40 || y > cb + 40) continue;
      r = (b.r || 5) * (b.scale || 1); hw = r * 1.5; hh = r * 0.95; vl = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
      corners(x, y, b.vx / vl, b.vy / vl);
    }
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = P.earthEdge; ctx.lineWidth = 1; ctx.beginPath();            // đường ngăn giữa viên gạch
    for (i = 0; i < n; i++) {
      b = bs[i]; x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (x < cl - 40 || x > cr + 40 || y < ct - 40 || y > cb + 40) continue;
      r = (b.r || 5) * (b.scale || 1); hh = r * 0.95; vl = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1; c = b.vx / vl; s = b.vy / vl;
      ctx.moveTo(x - s * hh, y + c * hh); ctx.lineTo(x + s * hh, y - c * hh);
    }
    ctx.stroke();
  }

  // ---------------- tầng trên: mây sét + tia sét ----------------
  function drawClouds(state, alpha, t) {          // mây sét bay quanh người chơi: mây nhỏ flat + tia chớp nhỏ
    var cs = state.clouds, n = cs ? cs.length : 0, i, o, x, y;
    for (i = 0; i < n; i++) {
      o = cs[i];
      x = lerpPos(o, alpha, 'X'); y = lerpPos(o, alpha, 'Y') - 14 + Math.sin(t * 3 + i * 2) * 3;
      drawCloud(x, y, 46, 1);
      ctx.fillStyle = P.bolt; ctx.strokeStyle = P.ink; ctx.lineWidth = 1; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(x + 2, y - 7); ctx.lineTo(x - 3, y + 1); ctx.lineTo(x, y + 1); ctx.lineTo(x - 2, y + 8);
      ctx.lineTo(x + 4, y - 1); ctx.lineTo(x + 1, y - 1); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }

  function drawBolts(state) {                     // tia sét zíc-zắc ngẫu nhiên mỗi frame: lõi boltCore, viền bolt, mép mực
    var bs = state.bolts, n = bs ? bs.length : 0, i, k, b, a, dx, dy, len, segs, nx, ny, amp, f, off, w, sty, cOut, cCore;
    for (i = 0; i < n; i++) {
      b = bs[i];
      a = b.maxLife > 0 ? b.life / b.maxLife : 1;
      if (a <= 0) continue;
      dx = b.x2 - b.x1; dy = b.y2 - b.y1; len = Math.sqrt(dx * dx + dy * dy) || 1;
      segs = Math.max(3, Math.min(14, (len / 26) | 0)); nx = -dy / len; ny = dx / len; amp = Math.min(16, len * 0.07 + 4);
      sty = b.style;                                // kiểu tia: plasma tím / pha lê / roi trọng lực (cong, ít rung) / sét
      cOut = sty === 'plasma' ? P.plasma : sty === 'crystal' ? P.crystal : sty === 'whip' ? P.gravity : P.bolt;
      cCore = sty === 'plasma' ? P.plasmaCore : sty === 'crystal' ? P.crystalCore : sty === 'whip' ? P.gravityCore : P.boltCore;
      if (sty === 'whip') amp = Math.min(6, len * 0.03 + 1.5); else if (sty === 'crystal') amp = Math.min(8, len * 0.035 + 2);
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1);
      for (k = 1; k < segs; k++) {
        f = k / segs; off = (Math.random() * 2 - 1) * amp;
        ctx.lineTo(b.x1 + dx * f + nx * off, b.y1 + dy * f + ny * off);
      }
      ctx.lineTo(b.x2, b.y2);
      w = b.width || 3;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.globalAlpha = Math.min(1, a * 1.6);
      ctx.strokeStyle = P.ink; ctx.lineWidth = w + 3.5; ctx.stroke();
      ctx.strokeStyle = cOut; ctx.lineWidth = w + 1; ctx.stroke();
      ctx.strokeStyle = cCore; ctx.lineWidth = Math.max(1, w * 0.4); ctx.stroke();
      ctx.fillStyle = cCore; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2;     // điểm chạm + vòng chấm cháy xém
      ctx.beginPath(); ctx.arc(b.x2, b.y2, 4 + w * 0.7 * a, 0, TAU); ctx.fill(); ctx.stroke();
      K.dotRing(b.x2, b.y2, 10 + 16 * (1 - a), a * 0.8, 2, 0);
    }
    ctx.globalAlpha = 1;
  }

  function drawTop(state, alpha, t) {
    ctx = K.ctx;
    drawClouds(state, alpha, t);
    drawBolts(state);
  }

  // ---------------- sự kiện ----------------
  function bind() {
    var E = Game.Events;
    if (!E) return;
    offs.forEach(function (off) { off(); });
    offs.length = 0;
    offs.push(E.on('skillExplosion', function (e) {
      if (!e) return;
      var r = e.radius || 100;
      if (e.kind === 'windBurst') {                      // sóng gió bung ra
        K.addFx(5, e.x, e.y, 0, 0, 0.4, r * 0.5, P.wind);
        K.addFx(2, e.x, e.y, 0, 0, 0.5, r, P.ink);
        K.burst(e.x, e.y, P.wind, 16, 260, r * 0.3, P.windEdge);
      } else if (e.kind === 'storm') {                   // giông bão giáng xuống
        K.addFx(2, e.x, e.y, 0, 0, 0.5, r, P.ink);
        K.addFx(5, e.x, e.y, 0, 0, 0.35, r * 0.7, P.bolt);
        K.burst(e.x, e.y, P.bolt, 14, 240, r * 0.3, P.boltEdge);
      } else if (e.kind === 'crush') {                   // ép đá khép lại: đá vụn văng ra
        K.addFx(2, e.x, e.y, 0, 0, 0.4, r, P.ink);
        K.burst(e.x, e.y, P.earth, 22, 220, r * 0.4, P.earthEdge);
      } else if (e.kind === 'boulder') {                 // tảng đá đáp đất
        K.addFx(5, e.x, e.y, 0, 0, 0.5, r, P.earth);
        K.addFx(2, e.x, e.y, 0, 0, 0.45, r * 1.15, P.ink);
        K.burst(e.x, e.y, P.earth, 26, 280, r * 0.3, P.earthEdge);
      } else if (e.kind === 'pillar') {                  // trụ đất trồi lên
        K.addFx(5, e.x, e.y, 0, 0, 0.4, r, P.earth);
        K.burst(e.x, e.y, P.earth, 12, 200, r * 0.3, P.earthEdge);
      }
    }));
    offs.push(E.on('lightningStrike', function (e) {     // chớp sáng ở điểm sét đánh
      if (!e) return;
      K.addFx(3, e.x, e.y, 0, 0, 0.18, 24, P.boltCore);
      K.addFx(2, e.x, e.y, 0, 0, 0.3, 34, P.ink);
    }));
    offs.push(E.on('skillCast', function (e) {
      var p = Game.state && Game.state.player; if (!e || !p) return;
      var id = e.id || (p.loadout && p.loadout[e.key]) || (CFG.loadout && CFG.loadout[e.key]);
      var d = p.size / 2 + 12;
      if (id === 'gale' || id === 'boulder') {
        K.addFx(3, p.x + Math.cos(p.aimAngle) * d, p.y + Math.sin(p.aimAngle) * d, 0, 0, 0.12, 12, id === 'gale' ? P.windCore : P.earthCore);
      } else if (id === 'galeBurst') {
        K.addFx(2, p.x, p.y, 0, 0, 0.4, 70, P.ink);
      } else if (id === 'cyclone') {
        var cx = e.x !== undefined ? e.x : p.x, cy = e.y !== undefined ? e.y : p.y;
        K.addFx(2, cx, cy, 0, 0, 0.5, 90, P.ink);
        K.burst(cx, cy, P.wind, 12, 160, 20, P.windEdge);
      } else if (id === 'stormClouds' || id === 'electricField') {
        K.addFx(2, p.x, p.y, 0, 0, id === 'electricField' ? 0.7 : 0.5, id === 'electricField' ? 420 : 100, P.ink);
        K.burst(p.x, p.y, P.bolt, 10, 180, 12, P.boltEdge);
      }
    }));
  }

  function init(kit) {
    K = kit; ctx = K.ctx; P = K.P; CFG = K.CFG;
    cloudFill = K.mix(P.bg, 62, 58, 85, 0.14);           // xám nhạt suy ra từ nền
    bind();
  }

  Game.RenderElements = { init: init, drawGround: drawGround, drawMid: drawMid, drawTop: drawTop, drawBricks: drawBricks };
})(window.Game);
