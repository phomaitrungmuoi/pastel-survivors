window.Game = window.Game || {};

// el-nature.js — hệ Thiên nhiên (SPEC §27.2, yêu cầu dòng 59–63). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Rễ cây (rootLash): đánh thường quật 1 rễ về phía trước, sát thương mọi zombie trên đường (hình chữ nhật). Đa nòng → thêm rễ xoè; Xuyên → +20% sát thương.
//   Q Bào tử nổ (sporeShot): đạn xanh nước, trúng zombie (hoặc hết tầm) nổ thành 3 cục văng quanh; 3 cục rơi nổ, mỗi cục nổ thêm 3 cục (9) — 9 cục nổ là hết.
//   E Bão lá (leafStorm): bão lá hình nón bay về phía trước, sát thương trên đường bay (theo tick) và kéo zombie theo bão.
//   R Rễ khổng lồ (rootSurge): 7 rễ chồi lên khắp map; mỗi giây mỗi rễ quật xuống 1 zombie gần (AOE lớn); sau 5s rễ chui về lòng đất.
// State thêm (Render đọc): roots [{x,y,angle,len,w,t,life}] (rễ quật của vũ khí; chỉ hình) · spores [{x,y,sx,sy,tx,ty,t,flight,stage:0|1|2,r}] (stage 0 bay thẳng, 1–2 văng parabol)
//   leafStorms [{x,y,dir,len,angle,t,life}] · rootField [{x,y,t,life,rise,slam:{x,y,t}|null}] (rễ khổng lồ: t < rise đang trồi, t > life−0.5 đang rút).
//   skillExplosion kind: 'sporeBurst' {x,y,radius,stage} · 'rootSlam' {x,y,radius}.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-nature.js phải nạp sau core.js');

  var MAX_ROOTS = 16, MAX_SPORES = 24, MAX_STORMS = 4, MAX_FIELD = 12;
  var ctx, RT = null, SP = null, ST = null, RF = null;
  var rtPool = [], spPool = [], stPool = [], rfPool = [], buf = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }
  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }
  function randDisc(cx, cy, R) { var a = ctx.rnd() * 6.2831853, r = Math.sqrt(ctx.rnd()) * R; return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }; }

  // ---------------------------------------------------------------- vũ khí Rễ cây
  function fireRoot(p, wd, st) {
    var n = st.multishot, a = p.aimAngle, fan = wd.fanDeg * Math.PI / 180, dmg = st.damage * wd.damageMul * (1 + 0.2 * st.pierce);
    for (var k = 0; k < n; k++) {
      var ang = a + (n > 1 ? (k - (n - 1) / 2) * fan : 0);
      ctx.zombiesInShape('rect', p.x, p.y, ang, wd.length, wd.width, buf);
      for (var i = 0; i < buf.length; i++) ctx.skillDamage(buf[i], dmg, p.x, p.y, 120);
      if (RT.length < MAX_ROOTS) {
        var o = rtPool.pop() || { x: 0, y: 0, angle: 0, len: 0, w: 0, t: 0, life: 0 };
        o.x = p.x; o.y = p.y; o.angle = ang; o.len = wd.length; o.w = wd.width; o.t = 0; o.life = wd.life;
        RT.push(o);
      }
    }
    return true;
  }

  function updateRoots(dt) {
    for (var i = RT.length - 1; i >= 0; i--) {
      var o = RT[i];
      o.t += dt;
      if (o.t >= o.life) removeAt(RT, i, rtPool);
    }
  }

  // ---------------------------------------------------------------- Q Bào tử nổ
  // stage 0: đạn thẳng (speed) · stage 1/2: cục văng parabol tới (tx,ty) trong lobFlight. Nổ: stage0 → 3 cục stage1 · stage1 → 3 cục stage2 · stage2 → hết.
  function addSpore(stage, x, y, tx, ty, flight, dmg, area, mul) {
    if (SP.length >= MAX_SPORES) return null;
    var o = spPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, vx: 0, vy: 0, sx: 0, sy: 0, tx: 0, ty: 0, t: 0, flight: 0, stage: 0, r: 0, dmg: 0, area: 1, mul: 1, traveled: 0 };
    o.x = o.prevX = o.sx = x; o.y = o.prevY = o.sy = y; o.tx = tx; o.ty = ty; o.t = 0; o.flight = flight; o.stage = stage; o.dmg = dmg; o.area = area; o.mul = mul; o.traveled = 0;
    o.r = stage === 0 ? ctx.CFG.skills.sporeShot.radius : 8;
    if (stage === 0) { var d = Math.hypot(tx - x, ty - y) || 1; o.vx = (tx - x) / d; o.vy = (ty - y) / d; }
    SP.push(o);
    return o;
  }

  function castSpore(slot, def) {
    var p = ctx.state.player, a = ctx.aimAngleNow();
    addSpore(0, p.x, p.y, p.x + Math.cos(a), p.y + Math.sin(a), 0, def.damage * ctx.dmgMul(), ctx.area(1), ctx.dmgMul());
  }

  function explodeSpore(o, x, y) {
    var def = ctx.CFG.skills.sporeShot, R = (o.stage === 0 ? def.burstR : def.lobR) * o.area;
    ctx.blast(x, y, R, o.dmg, 0, 0, ctx.X.blastKnock * 0.3);
    ctx.spawnParticles(x, y, ctx.CFG.colors.water, 10, 220);
    ctx.emit('skillExplosion', { kind: 'sporeBurst', x: x, y: y, radius: R, stage: o.stage });
    if (o.stage >= 2) return;
    for (var k = 0; k < 3; k++) {                              // 3 cục văng ra quanh điểm nổ
      var a = ctx.rnd() * 6.2831853, d = def.lobSpread * o.area * (0.5 + ctx.rnd() * 0.5), nd = o.stage === 0 ? def.lobDmg : def.lobDmg2;
      addSpore(o.stage + 1, x, y, x + Math.cos(a) * d, y + Math.sin(a) * d, def.lobFlight, nd * o.mul, o.area, o.mul);
    }
  }

  function updateSpores(dt) {
    var def = ctx.CFG.skills.sporeShot;
    for (var i = SP.length - 1; i >= 0; i--) {
      var o = SP[i];
      o.prevX = o.x; o.prevY = o.y;
      if (o.stage === 0) {
        o.x += o.vx * def.speed * dt; o.y += o.vy * def.speed * dt; o.traveled += def.speed * dt;
        ctx.zombiesInCircle(o.x, o.y, o.r, buf);
        if (buf.length || o.traveled >= def.range) {
          var bx = buf.length ? buf[0].x : o.x, by = buf.length ? buf[0].y : o.y;
          var c = { stage: o.stage, dmg: o.dmg, area: o.area, mul: o.mul };   // bản sao: addSpore có thể lấy lại chính o từ pool
          removeAt(SP, i, spPool);
          explodeSpore(c, bx, by);
        }
        continue;
      }
      o.t += dt;
      var u = Math.min(1, o.t / o.flight);
      o.x = o.sx + (o.tx - o.sx) * u; o.y = o.sy + (o.ty - o.sy) * u;
      if (u < 1) continue;
      var tx = o.tx, ty = o.ty, saved = { stage: o.stage, dmg: o.dmg, area: o.area, mul: o.mul };
      removeAt(SP, i, spPool);
      explodeSpore(saved, tx, ty);
    }
  }

  // ---------------------------------------------------------------- E Bão lá
  function castLeafStorm(slot, def) {
    if (ST.length >= MAX_STORMS) return;
    var p = ctx.state.player, o = stPool.pop() || { x: 0, y: 0, dir: 0, len: 0, angle: 0, t: 0, life: 0, tick: 0, dps: 0, speed: 0 };
    o.x = p.x; o.y = p.y; o.dir = ctx.aimAngleNow(); o.len = ctx.area(def.len); o.angle = def.angleDeg * Math.PI / 180; o.t = 0; o.life = ctx.dur(def.life);
    o.tick = 0; o.dps = def.dps * ctx.dmgMul(); o.speed = def.speed;
    ST.push(o);
  }

  function updateStorms(dt) {
    var def = ctx.CFG.skills.leafStorm;
    for (var i = ST.length - 1; i >= 0; i--) {
      var o = ST[i], cs = Math.cos(o.dir), sn = Math.sin(o.dir);
      o.t += dt;
      if (o.t >= o.life) { removeAt(ST, i, stPool); continue; }
      o.x += cs * o.speed * dt; o.y += sn * o.speed * dt;
      ctx.zombiesInShape('cone', o.x, o.y, o.dir, o.len, o.angle, buf);
      o.tick -= dt;
      var hit = o.tick <= 0;
      if (hit) o.tick += def.tick;
      for (var k = 0; k < buf.length; k++) {
        var z = buf[k];
        if (hit) { ctx.skillDamage(z, o.dps * def.tick, 0, 0, 0); if (z._dead) continue; }
        if (z.big || z.stopTime > 0) continue;                  // boss / ngưng đọng: không bị cuốn
        z.x += cs * o.speed * def.pull * dt; z.y += sn * o.speed * def.pull * dt;   // kéo zombie theo bão
        var off = -(z.x - o.x) * sn + (z.y - o.y) * cs;         // lệch ngang so với trục bão → hút nhẹ về trục
        z.x += sn * off * 1.2 * dt; z.y -= cs * off * 1.2 * dt;
      }
    }
  }

  // ---------------------------------------------------------------- R Rễ khổng lồ
  function castRoots(slot, def) {
    var p = ctx.state.player, dur = ctx.dur(def.duration), i;
    for (i = 0; i < def.count && RF.length < MAX_FIELD; i++) {
      var q = randDisc(p.x, p.y, def.spread), o = rfPool.pop() || { x: 0, y: 0, t: 0, life: 0, rise: 0, cd: 0, slam: null, mul: 1, area: 1 };
      o.x = q.x; o.y = q.y; o.t = 0; o.life = dur; o.rise = def.riseTime; o.cd = def.riseTime + ctx.rnd() * def.slamEvery; o.slam = null;
      o.mul = ctx.dmgMul(); o.area = ctx.area(1);
      RF.push(o);
    }
  }

  function updateField(dt) {
    var def = ctx.CFG.skills.rootSurge;
    for (var i = RF.length - 1; i >= 0; i--) {
      var o = RF[i];
      o.t += dt;
      if (o.slam) {                                            // đang quật: sau 0.25s chạm đất → AOE
        o.slam.t += dt;
        if (o.slam.t >= 0.25) {
          var R = def.slamRadius * o.area;
          ctx.blast(o.slam.x, o.slam.y, R, def.slamDmg * o.mul, 0, 0, ctx.X.blastKnock * 0.5);
          ctx.state.shake = Math.max(ctx.state.shake, 5);
          ctx.emit('skillExplosion', { kind: 'rootSlam', x: o.slam.x, y: o.slam.y, radius: R });
          o.slam = null;
        }
      }
      if (o.t >= o.life) { removeAt(RF, i, rfPool); continue; }
      if (o.t < o.rise || o.t > o.life - 0.5 || o.slam) continue;
      o.cd -= dt;
      if (o.cd > 0) continue;
      o.cd += def.slamEvery;
      ctx.zombiesInCircle(o.x, o.y, def.slamRange * o.area, buf);   // quật xuống 1 zombie ngẫu nhiên trong tầm của rễ
      if (!buf.length) continue;
      var z = buf[Math.floor(ctx.rnd() * buf.length)];
      o.slam = { x: z.x, y: z.y, t: 0 };
    }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(RT, rtPool); recycle(SP, spPool); recycle(ST, stPool); recycle(RF, rfPool);
      s.roots = RT = []; s.spores = SP = []; s.leafStorms = ST = []; s.rootField = RF = [];
    },
    update: function (dt) { updateRoots(dt); updateSpores(dt); updateStorms(dt); updateField(dt); },
    casters: { sporeShot: castSpore, leafStorm: castLeafStorm, rootSurge: castRoots },
    weapons: { rootLash: fireRoot }
  });
})(window.Game);
