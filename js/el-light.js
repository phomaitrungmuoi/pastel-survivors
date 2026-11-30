window.Game = window.Game || {};

// el-light.js — hệ Ánh sáng (SPEC §20.6). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Gươm ánh sáng: đạn kind 'crescent' (lưỡi liềm rộng, xuyên 2) — Core xử lý qua weapons.lightSword.
//   Q Kiếm thánh giáng (lightSwords) · E Hội tụ (prismBeam) · R Thái dương (sunOrb).
// State thêm: lightSwords [{x,y,t,delay,fall,dmg,r,zr,zt}], lightZones [{x,y,r,life,maxLife,dps,dazzle}],
//   prisms [{sx,sy,tx,ty,t,dur,r,dmg,dazzle,subs}], suns [{x,y,t,fall,r,dmg,sr,sd,sdur,count}], sparks [{x,y,vx,vy,t,fuse,r,dmg,dazzle}].
// skillExplosion kind: 'lightSword' · 'prism' · 'sun' · 'spark'. Chói lóa = ctx.applyDazzle.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-light.js phải nạp sau core.js');

  var SPARK_TWEEN = 0.4;                                     // giây hạt sáng toả từ tâm ra vị trí đích
  var ctx, SW = null, LZ = null, PR = null, SN = null, SP = null;
  var swordPool = [], zonePool = [], prismPool = [], sunPool = [], sparkPool = [];
  var buf = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }
  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }

  // dazzle rồi mới gây sát thương trong vòng tròn: đòn đầu đã nhận +20%.
  function lightBlast(x, y, r, dmg, dazzle) {
    ctx.zombiesInCircle(x, y, r, buf);
    for (var i = 0; i < buf.length; i++) { ctx.applyDazzle(buf[i], dazzle); ctx.skillDamage(buf[i], dmg, x, y, 0); }
  }

  // ---------------------------------------------------------------- Q Kiếm thánh giáng
  function castSwords(slot, def) {
    var c = ctx.aimPoint(def.range), cx = c.x, cy = c.y, mul = ctx.dmgMul(), R = ctx.area(def.spread);
    for (var i = 0; i < def.count && SW.length < ctx.CFG.pools.lightSwords; i++) {
      var a = ctx.rnd() * 6.2831853, rad = Math.sqrt(ctx.rnd()) * R;
      var s = swordPool.pop() || { x: 0, y: 0, t: 0, delay: 0, fall: 0, dmg: 0, r: 0, zr: 0, zt: 0 };
      s.x = cx + Math.cos(a) * rad; s.y = cy + Math.sin(a) * rad;
      s.t = 0; s.delay = ctx.rnd() * def.stagger; s.fall = def.fallTime;
      s.dmg = def.damage * mul; s.r = ctx.area(def.radius); s.zr = ctx.area(def.zoneRadius); s.zt = ctx.dur(def.zoneTime);
      s.zd = def.zoneDps * mul;
      SW.push(s);
    }
  }

  function updateSwords(dt) {
    var def = ctx.CFG.skills.lightSwords;
    for (var i = SW.length - 1; i >= 0; i--) {
      var s = SW[i];
      s.t += dt;
      if (s.t < s.delay + s.fall) continue;
      ctx.blast(s.x, s.y, s.r, s.dmg, 0, 0, 0);
      if (LZ.length < ctx.CFG.pools.lightZones) {
        var z = zonePool.pop() || { x: 0, y: 0, r: 0, life: 0, maxLife: 0, dps: 0, dazzle: 0 };
        z.x = s.x; z.y = s.y; z.r = s.zr; z.life = z.maxLife = s.zt; z.dps = s.zd; z.dazzle = def.dazzle;
        LZ.push(z);
      }
      ctx.spawnParticles(s.x, s.y, ctx.CFG.colors.light, 8, 180);
      ctx.emit('skillExplosion', { kind: 'lightSword', x: s.x, y: s.y, radius: s.r });
      removeAt(SW, i, swordPool);
    }
  }

  function updateZones(dt) {
    for (var i = LZ.length - 1; i >= 0; i--) {
      var z = LZ[i];
      z.life -= dt;
      if (z.life <= 0) { removeAt(LZ, i, zonePool); continue; }
      ctx.zombiesInCircle(z.x, z.y, z.r, buf);
      for (var k = 0; k < buf.length; k++) {
        ctx.applyDazzle(buf[k], z.dazzle);                      // làm mới khi còn đứng trong
        ctx.dot(buf[k], z.dps * dt);
      }
    }
  }

  // ---------------------------------------------------------------- E Hội tụ
  function castPrism(slot, def) {
    if (PR.length >= ctx.CFG.pools.prisms) return;
    var p = ctx.state.player, t = ctx.aimPoint(def.range);
    var o = prismPool.pop() || { sx: 0, sy: 0, tx: 0, ty: 0, t: 0, dur: 0, r: 0, dmg: 0, dazzle: 0, subs: 3 };
    o.sx = p.x; o.sy = p.y; o.tx = t.x; o.ty = t.y; o.t = 0; o.dur = def.flightTime;
    o.r = ctx.area(def.radius); o.dmg = def.damage * ctx.dmgMul(); o.dazzle = def.dazzle; o.subs = 3;
    PR.push(o);
  }

  function updatePrisms(dt) {
    for (var i = PR.length - 1; i >= 0; i--) {
      var o = PR[i];
      o.t += dt;
      if (o.t < o.dur) continue;
      lightBlast(o.tx, o.ty, o.r, o.dmg, o.dazzle);
      ctx.spawnParticles(o.tx, o.ty, ctx.CFG.colors.light, 18, 260);
      ctx.state.shake = Math.max(ctx.state.shake, 5);
      ctx.emit('skillExplosion', { kind: 'prism', x: o.tx, y: o.ty, radius: o.r });
      removeAt(PR, i, prismPool);
    }
  }

  // ---------------------------------------------------------------- R Thái dương
  function castSun(slot, def) {
    if (SN.length >= ctx.CFG.pools.suns) return;
    var t = ctx.aimPoint(def.range), mul = ctx.dmgMul();
    var o = sunPool.pop() || { x: 0, y: 0, t: 0, fall: 0, r: 0, dmg: 0, sr: 0, sd: 0, sdur: 1, count: 0 };
    o.x = t.x; o.y = t.y; o.t = 0; o.fall = def.fallTime; o.r = ctx.area(def.radius); o.dmg = def.damage * mul;
    o.sr = ctx.area(def.sparkRadius); o.sd = def.sparkDamage * mul; o.sdur = ctx.state.player.stats.durationMul; o.count = def.sparks;
    SN.push(o);
  }

  function updateSuns(dt) {
    var def = ctx.CFG.skills.sunOrb;
    for (var i = SN.length - 1; i >= 0; i--) {
      var o = SN[i];
      o.t += dt;
      if (o.t < o.fall) continue;
      ctx.blast(o.x, o.y, o.r, o.dmg, 0, 0, ctx.X.blastKnock);
      ctx.spawnParticles(o.x, o.y, ctx.CFG.colors.light, 40, 420);
      ctx.state.shake = Math.max(ctx.state.shake, 14);
      ctx.emit('skillExplosion', { kind: 'sun', x: o.x, y: o.y, radius: o.r });
      for (var k = 0; k < o.count && SP.length < ctx.CFG.pools.sparks; k++) {         // hạt sáng rải đều trong vùng nổ (xoắn ốc góc vàng + nhiễu ±10%)
        var rr = o.r * Math.sqrt((k + 0.5) / o.count) * (0.9 + ctx.rnd() * 0.2), th = k * 2.39996 + (ctx.rnd() - 0.5) * 0.2, a = ctx.rnd() * 6.2831853, sp = 6 + ctx.rnd() * 10;
        var s = sparkPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, sx: 0, sy: 0, tx: 0, ty: 0, vx: 0, vy: 0, t: 0, fuse: 0, r: 0, dmg: 0, dazzle: 0 };
        s.sx = o.x; s.sy = o.y; s.tx = o.x + Math.cos(th) * rr; s.ty = o.y + Math.sin(th) * rr;
        s.x = s.prevX = o.x; s.y = s.prevY = o.y; s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp; s.t = 0;
        s.fuse = (def.sparkMin + ctx.rnd() * (def.sparkMax - def.sparkMin)) * o.sdur; s.r = o.sr; s.dmg = o.sd; s.dazzle = def.sparkDazzle;
        SP.push(s);
      }
      removeAt(SN, i, sunPool);
    }
  }

  function updateSparks(dt) {
    for (var i = SP.length - 1; i >= 0; i--) {
      var s = SP[i];
      s.t += dt;
      if (s.t < SPARK_TWEEN) {                                  // tween từ tâm ra vị trí đích (ease-out), rồi trôi nhẹ
        var u = s.t / SPARK_TWEEN; u = 1 - (1 - u) * (1 - u);
        s.x = s.sx + (s.tx - s.sx) * u; s.y = s.sy + (s.ty - s.sy) * u;
      } else {
        s.tx = s.tx + s.vx * dt; s.ty = s.ty + s.vy * dt; s.x = s.tx; s.y = s.ty;
      }
      if (s.t < s.fuse) continue;
      lightBlast(s.x, s.y, s.r, s.dmg, s.dazzle);
      ctx.emit('skillExplosion', { kind: 'spark', x: s.x, y: s.y, radius: s.r });
      removeAt(SP, i, sparkPool);
    }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(SW, swordPool); recycle(LZ, zonePool); recycle(PR, prismPool); recycle(SN, sunPool); recycle(SP, sparkPool);
      s.lightSwords = SW = []; s.lightZones = LZ = []; s.prisms = PR = []; s.suns = SN = []; s.sparks = SP = [];
    },
    savePrev: function () { for (var i = 0; i < SP.length; i++) { SP[i].prevX = SP[i].x; SP[i].prevY = SP[i].y; } },
    update: function (dt) { updateSwords(dt); updateZones(dt); updatePrisms(dt); updateSuns(dt); updateSparks(dt); },
    casters: { lightSwords: castSwords, prismBeam: castPrism, sunOrb: castSun }
  });
})(window.Game);
