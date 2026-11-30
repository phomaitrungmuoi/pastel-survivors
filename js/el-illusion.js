window.Game = window.Game || {};

// el-illusion.js — hệ Ảo ảnh (SPEC §24.7). Nạp SAU core.js / core-effects.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Bộ bài tây (cardDeck): 3 lá bài tự nhắm 3 mục tiêu KHÁC NHAU gần con trỏ, 5% kết liễu (trừ boss).
//   Q Bức màn ảo ảnh (illusionVeil: mê hoặc zombie trong vòng) · E Lập phương 4 chiều (tesseract: hút + sát thương) · R Phân thân (mirrorClones: bản sao làm mồi nhử rồi nổ).
// State thêm: cards [{x,y,prevX,prevY,vx,vy,tx,ty,tid,target,life,dmg}], veils [{x,y,r,t,castTime}], tesseracts [{x,y,t,dur,pullR,dmgR}],
//   clones [{x,y,prevX,prevY,tx,ty,t,dur,r,dmg,decoy}]. skillExplosion kind: 'veil' (màn mở, radius) · 'clone' (bản sao nổ).
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-illusion.js phải nạp sau core.js');

  var ctx, CD = null, VL = null, TS = null, CL = null;
  var cardPool = [], veilPool = [], tessPool = [], clonePool = [], buf = [], picked = [];

  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }

  // ---------------------------------------------------------------- Vũ khí Bộ bài tây
  function targetNearCursor(p, range, used) {                  // zombie gần con trỏ nhất trong range quanh người chơi, bỏ qua `used`
    var Z = ctx.state.zombies, inp = ctx.state.input, best = null, bd = Infinity, r2 = range * range;
    for (var i = 0; i < Z.length; i++) {
      var z = Z[i], dx = z.x - p.x, dy = z.y - p.y;
      if (z._dead || dx * dx + dy * dy > r2 || used.indexOf(z) !== -1) continue;
      var cx = z.x - inp.aimX, cy = z.y - inp.aimY, d = cx * cx + cy * cy;
      if (d < bd) { bd = d; best = z; }
    }
    return best;
  }

  function fireCards(p, wd, st) {
    picked.length = 0;
    var dmg = st.damage * wd.damageMul, fired = 0;
    var total = wd.targets + Math.max(0, (st.multishot || 1) - 1);   // v22 (mục 28): +1 đạn = +1 lá bài
    for (var k = 0; k < total && CD.length < ctx.CFG.pools.cards; k++) {
      var z = targetNearCursor(p, wd.range, picked);
      if (!z) break;
      picked.push(z); fired++;
      var c = cardPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, vx: 0, vy: 0, tx: 0, ty: 0, tid: 0, target: null, life: 0, dmg: 0 };
      var a = Math.atan2(z.y - p.y, z.x - p.x) + (k - (total - 1) / 2) * 0.35;      // xoè nhẹ lúc rời tay rồi bẻ về mục tiêu
      c.x = c.prevX = p.x + Math.cos(a) * (p.size / 2 + 4); c.y = c.prevY = p.y + Math.sin(a) * (p.size / 2 + 4);
      c.vx = Math.cos(a) * wd.cardSpeed; c.vy = Math.sin(a) * wd.cardSpeed; c.tx = z.x; c.ty = z.y; c.tid = z.id; c.target = z; c.life = 1.2; c.dmg = dmg;
      CD.push(c);
    }
    return fired > 0;
  }

  function updateCards(dt) {
    var wd = ctx.CFG.weapons.cardDeck;
    for (var i = CD.length - 1; i >= 0; i--) {
      var c = CD[i], z = c.target;
      c.prevX = c.x; c.prevY = c.y;
      if (z && (z._dead || z.id !== c.tid)) { z = null; c.target = null; }      // mục tiêu chết / tái dùng: bay tới điểm cuối
      if (z) { c.tx = z.x; c.ty = z.y; }
      var dx = c.tx - c.x, dy = c.ty - c.y, d = Math.hypot(dx, dy) || 1, cur = Math.atan2(c.vy, c.vx), want = Math.atan2(dy, dx), da = want - cur;
      da -= 6.2831853 * Math.round(da / 6.2831853);
      var lim = 14 * dt, turn = da > lim ? lim : da < -lim ? -lim : da;                 // bẻ hướng dần về mục tiêu (14 rad/s)
      cur += turn; c.vx = Math.cos(cur) * wd.cardSpeed; c.vy = Math.sin(cur) * wd.cardSpeed;
      c.x += c.vx * dt; c.y += c.vy * dt; c.life -= dt;
      if (z) {
        var ex = z.x - c.x, ey = z.y - c.y, rr = z.r + 10;
        if (ex * ex + ey * ey <= rr * rr) {                    // trúng: 5% kết liễu (trừ boss), không thì sát thương thường
          if (!(ctx.rnd() < wd.executeChance && ctx.execute(z))) ctx.skillDamage(z, c.dmg, 0, 0, 0);
          removeAt(CD, i, cardPool);
          continue;
        }
      }
      if (c.life <= 0 || (!z && d < 12)) removeAt(CD, i, cardPool);
    }
  }

  // ---------------------------------------------------------------- Q Bức màn ảo ảnh
  // v22 (mục 18) Liên kết vô hình: vòng lớn tại con trỏ; mỗi zombie trong vòng liên kết tối đa LINK_MAX zombie bất kỳ
  // (boss tối đa BOSS_LINK_MAX). Liên kết tồn tại life giây. Zombie có liên kết chết → đối phương nhận LINK_PCT máu tối đa của nó
  // (cộng dồn qua nhiều liên kết và chuỗi chết).
  var LINK_MAX = 5, BOSS_LINK_MAX = 8, LINK_PCT = 0.15, LINK_CAP = 600;
  var LK = [];   // [{ a, b, hpA, hpB, t, life }] — hp = máu tối đa lúc liên kết (còn dùng khi đã chết)

  function linkCount(id) {
    var n = 0;
    for (var k = 0; k < LK.length; k++) if (LK[k].a === id || LK[k].b === id) n++;
    return n;
  }

  function hasLink(a, b) {
    for (var k = 0; k < LK.length; k++) if ((LK[k].a === a && LK[k].b === b) || (LK[k].a === b && LK[k].b === a)) return true;
    return false;
  }

  function castVeil(slot, def) {
    if (VL.length >= ctx.CFG.pools.veils) return;
    var t = ctx.aimPoint(def.range), r = ctx.area(def.radius), life = ctx.dur(def.duration || 7);
    var o = veilPool.pop() || { x: 0, y: 0, r: 0, t: 0, castTime: 0, life: 0 };
    o.x = t.x; o.y = t.y; o.r = r; o.t = 0; o.castTime = 0; o.life = life;
    VL.push(o);
    ctx.zombiesInCircle(t.x, t.y, r, buf);
    var ring = buf.slice(), i, j, tries, cap;
    for (i = 0; i < ring.length && LK.length < LINK_CAP; i++) {
      cap = (ring[i].bossId || ring[i].type === 'boss') ? BOSS_LINK_MAX : LINK_MAX;
      tries = cap * 3;
      while (tries-- > 0 && linkCount(ring[i].id) < cap && LK.length < LINK_CAP) {
        j = Math.floor(ctx.rnd() * ring.length);
        if (j === i || hasLink(ring[i].id, ring[j].id)) continue;
        LK.push({ a: ring[i].id, b: ring[j].id, hpA: ring[i].maxHp, hpB: ring[j].maxHp, t: 0, life: life });
      }
    }
    ctx.emit('skillExplosion', { kind: 'veil', x: t.x, y: t.y, radius: r });
  }

  function updateVeils(dt) {
    for (var i = VL.length - 1; i >= 0; i--) {
      VL[i].t += dt;
      if (VL[i].t >= VL[i].life) removeAt(VL, i, veilPool);
    }
  }

  // Kiểm tra liên kết mỗi bước: hết hạn → bỏ; một đầu chết còn đầu kia sống (trong hạn) → đầu sống nhận 15% máu tối đa của đầu chết.
  function updateLinks(dt) {
    var Z = ctx.state.zombies, alive = {}, i, E, za, zb;
    for (i = 0; i < Z.length; i++) alive[Z[i].id] = Z[i];
    for (i = LK.length - 1; i >= 0; i--) {
      E = LK[i];
      E.t += dt;
      za = alive[E.a]; zb = alive[E.b];
      if (E.t < E.life && za && zb) continue;
      if (E.t < E.life) {
        if (!za && zb) ctx.skillDamage(zb, E.hpA * LINK_PCT, zb.x, zb.y, 0);
        else if (za && !zb) ctx.skillDamage(za, E.hpB * LINK_PCT, za.x, za.y, 0);
      }
      LK[i] = LK[LK.length - 1]; LK.pop();
    }    // Render vẽ đường nối tím: state.illusionLinks [{x1,y1,x2,y2}] (mảng dùng lại, không cấp mới mỗi khung)
    var out = ctx.state.illusionLinks || (ctx.state.illusionLinks = []), n = 0;
    for (i = 0; i < LK.length; i++) {
      za = alive[LK[i].a]; zb = alive[LK[i].b];
      if (!za || !zb) continue;
      var o = out[n] || (out[n] = { x1: 0, y1: 0, x2: 0, y2: 0 });
      o.x1 = za.x; o.y1 = za.y; o.x2 = zb.x; o.y2 = zb.y; n++;
    }
    out.length = n;
  }

  // ---------------------------------------------------------------- E Lập phương 4 chiều
  function castTesseract(slot, def) {
    if (TS.length >= ctx.CFG.pools.tesseracts) return;
    var t = ctx.aimPoint(def.range), o = tessPool.pop() || { x: 0, y: 0, t: 0, dur: 0, pullR: 0, dmgR: 0, dps: 0 };
    o.x = t.x; o.y = t.y; o.t = 0; o.dur = ctx.dur(def.duration); o.pullR = ctx.area(def.pullRadius); o.dmgR = ctx.area(def.damageRadius); o.dps = def.dps * ctx.dmgMul();
    TS.push(o);
  }

  function updateTesseracts(dt) {
    var def = ctx.CFG.skills.tesseract;
    for (var i = TS.length - 1; i >= 0; i--) {
      var o = TS[i];
      o.t += dt;
      if (o.t >= o.dur) { removeAt(TS, i, tessPool); continue; }
      ctx.zombiesInCircle(o.x, o.y, o.pullR, buf);
      for (var k = 0; k < buf.length; k++) {
        var z = buf[k], dx = o.x - z.x, dy = o.y - z.y, d = Math.hypot(dx, dy);
        if (d > 1e-6 && z.stopTime <= 0) {
          var st = Math.min(def.pull * dt, d);
          z.x = z.x + dx / d * st; z.y = z.y + dy / d * st;
        }
        if (d <= o.dmgR) ctx.dot(z, o.dps * dt);
      }
    }
  }

  // ---------------------------------------------------------------- R Phân thân
  // 3 bản sao chạy (tốc speed) tới 3 cụm zombie đông nhất KHÁC NHAU, làm mồi nhử (ctx.decoy). Hết duration: cả 3 nổ blastRadius·area.
  function densestClusters(n, out) {
    var Z = ctx.state.zombies, L = Z.length, used = [], i, j, k;
    out.length = 0;
    for (k = 0; k < n; k++) {
      var best = null, bc = -1;
      for (i = 0; i < L; i++) {
        var a = Z[i], skip = false;
        if (a._dead) continue;
        for (j = 0; j < out.length; j++) { var ox = a.x - out[j].x, oy = a.y - out[j].y; if (ox * ox + oy * oy < 300 * 300) { skip = true; break; } }
        if (skip) continue;
        var c = ctx.zombiesInCircle(a.x, a.y, 150, buf).length;      // mật độ quanh a (hash, không quét O(n²))
        if (c > bc) { bc = c; best = a; }
      }
      if (!best) break;
      out.push({ x: best.x, y: best.y });
    }
    return out;
  }

  var clusters = [];
  function castClones(slot, def) {
    var s = ctx.state, p = s.player, n = Math.min(def.count, ctx.CFG.pools.clones - CL.length);
    densestClusters(n, clusters);
    for (var i = 0; i < n; i++) {
      var o = clonePool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, tx: 0, ty: 0, t: 0, dur: 0, r: 0, dmg: 0, decoy: null };
      var c = clusters[i];
      if (!c) { var a = ctx.rnd() * 6.2831853; c = { x: p.x + Math.cos(a) * 300, y: p.y + Math.sin(a) * 300 }; }
      o.x = o.prevX = p.x; o.y = o.prevY = p.y; o.tx = c.x; o.ty = c.y; o.t = 0; o.dur = ctx.dur(def.duration);
      o.r = ctx.area(def.blastRadius); o.dmg = def.blastDamage * ctx.dmgMul(); o.decoy = ctx.decoy(o.x, o.y);
      CL.push(o);
    }
  }

  function updateClones(dt) {
    var def = ctx.CFG.skills.mirrorClones;
    for (var i = CL.length - 1; i >= 0; i--) {
      var o = CL[i];
      o.prevX = o.x; o.prevY = o.y; o.t += dt;
      var dx = o.tx - o.x, dy = o.ty - o.y, d = Math.hypot(dx, dy);
      if (d > 1e-6) { var st = Math.min(def.speed * dt, d); o.x += dx / d * st; o.y += dy / d * st; }
      if (o.decoy) { o.decoy.x = o.x; o.decoy.y = o.y; }
      if (o.t < o.dur) continue;
      if (o.decoy) { ctx.removeDecoy(o.decoy); o.decoy = null; }
      ctx.blast(o.x, o.y, o.r, o.dmg, 0, 0, ctx.X.blastKnock);
      ctx.spawnParticles(o.x, o.y, ctx.CFG.colors.illusion, 24, 320);
      ctx.state.shake = Math.max(ctx.state.shake, 8);
      ctx.emit('skillExplosion', { kind: 'clone', x: o.x, y: o.y, radius: o.r });
      removeAt(CL, i, clonePool);
    }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      var arrs = [[CD, cardPool], [VL, veilPool], [TS, tessPool], [CL, clonePool]];
      for (var k = 0; k < arrs.length; k++) while (arrs[k][0] && arrs[k][0].length) { var o = arrs[k][0].pop(); if (o.decoy) o.decoy = null; arrs[k][1].push(o); }
      s.cards = CD = []; s.veils = VL = []; s.tesseracts = TS = []; s.clones = CL = [];
      LK.length = 0; s.illusionLinks = [];
    },
    update: function (dt) { updateCards(dt); updateVeils(dt); updateLinks(dt); updateTesseracts(dt); updateClones(dt); },
    casters: { illusionVeil: castVeil, tesseract: castTesseract, mirrorClones: castClones },
    weapons: { cardDeck: fireCards }
  });
})(window.Game);
