window.Game = window.Game || {};

// el-dark.js — hệ Bóng tối (SPEC §20.6). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Dao găm bóng đêm: chém quạt 110° tầm 95, hồi máu theo zombie trúng (trần healCap máu/s). Đa nòng → tầm +20%/cấp, Xuyên → sát thương +20%/cấp.
//   Q Vòng dao (knifeCircle) · E Hạt hắc ám (darkOrbs, skillShot kind 'darkOrb') · R Tia hư không (voidLaser: channel mobile + bất tử).
// State thêm: knifeCircles [{x,y,r,t,fly,dmg,fr,ft,fd}], darkFires [{x,y,r,life,maxLife,dps}],
//   voidLaser {x,y,angle,length,width,t,max,tickT} | null. skillExplosion kind: 'knives' · 'darkOrb'. Event 'skillChannel' {id,key,time,active}.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-dark.js phải nạp sau core.js');

  var ORB_SPREAD = 4 * Math.PI / 180;
  var ctx, KC = null, DF = null;
  var circlePool = [], firePool = [], volley = { n: 0, t: 0, id: '' };
  var healBank = 0;                                          // máu còn được hút trong "giây" hiện tại (trần healCap máu/s)
  var buf = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }
  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }

  // ---------------------------------------------------------------- Vũ khí Dao găm
  function fireDagger(p, wd, st) {
    var a = ctx.aimAngleNow(), range = wd.range * (1 + 0.2 * (st.multishot - 1)), ang = wd.angleDeg * Math.PI / 180;
    var dmg = st.damage * wd.damageMul * (1 + 0.2 * st.pierce);
    ctx.zombiesInShape('cone', p.x, p.y, a, range, ang, buf);
    var n = buf.length;
    for (var i = 0; i < n; i++) ctx.skillDamage(buf[i], dmg, p.x, p.y, 0);
    var h = Math.min(n * wd.heal, healBank);
    if (h > 0) { healBank -= h; ctx.healPlayer(h); }
    ctx.emitShape('cone', p.x, p.y, a, 'dark', 0.15, { range: range, angle: ang });
    return true;
  }

  // ---------------------------------------------------------------- Q Vòng dao
  function castCircle(slot, def) {
    if (KC.length >= ctx.CFG.pools.knifeCircles) return;
    var t = ctx.aimPoint(def.range), mul = ctx.dmgMul();
    var c = circlePool.pop() || { x: 0, y: 0, r: 0, t: 0, fly: 0, dmg: 0, ft: 0, fd: 0, knives: 0 };
    c.x = t.x; c.y = t.y; c.r = ctx.area(def.radius); c.t = 0; c.fly = def.flyTime; c.dmg = def.damage * mul;
    c.ft = ctx.dur(def.fireTime); c.fd = def.fireDps * mul; c.knives = def.knives;
    KC.push(c);
  }

  function updateCircles(dt) {
    for (var i = KC.length - 1; i >= 0; i--) {
      var c = KC[i];
      c.t += dt;
      if (c.t < c.fly) continue;
      ctx.blast(c.x, c.y, c.r, c.dmg, 0, 0, 0);
      if (DF.length < ctx.CFG.pools.darkFires) {                 // lửa đen phủ vòng
        var f = firePool.pop() || { x: 0, y: 0, r: 0, life: 0, maxLife: 0, dps: 0 };
        f.x = c.x; f.y = c.y; f.r = c.r; f.life = f.maxLife = c.ft; f.dps = c.fd;
        DF.push(f);
      }
      ctx.spawnParticles(c.x, c.y, ctx.CFG.colors.dark, 20, 260);
      ctx.emit('skillExplosion', { kind: 'knives', x: c.x, y: c.y, radius: c.r });
      removeAt(KC, i, circlePool);
    }
  }

  function updateFires(dt) {
    for (var i = DF.length - 1; i >= 0; i--) {
      var f = DF[i];
      f.life -= dt;
      if (f.life <= 0) { removeAt(DF, i, firePool); continue; }
      ctx.zombiesInCircle(f.x, f.y, f.r, buf);
      for (var k = 0; k < buf.length; k++) ctx.dot(buf[k], f.dps * dt);
    }
  }

  // ---------------------------------------------------------------- E Hạt hắc ám
  function castOrbs(slot, def) { volley.n = def.count; volley.t = 0; volley.id = slot.id; }

  function updateVolley(dt) {
    if (volley.n <= 0) return;
    volley.t -= dt;
    if (volley.t > 0) return;
    var def = ctx.CFG.skills[volley.id];
    ctx.pushShot('darkOrb', volley.id, def, ctx.aimAngleNow() + (ctx.rnd() - 0.5) * 2 * ORB_SPREAD);   // theo con trỏ, lệch ngẫu nhiên ±4°
    volley.n--; volley.t += def.interval;
  }

  function explodeOrb(m, def) {
    var R = def.blastRadius * m.area;
    ctx.blast(m.x, m.y, R, def.damage * m.mul, 0, 0, 0);
    ctx.spawnParticles(m.x, m.y, ctx.CFG.colors.dark, 8, 200);
    ctx.emit('skillExplosion', { kind: 'darkOrb', x: m.x, y: m.y, radius: R });
  }

  // ---------------------------------------------------------------- R Tia hư không
  function castLaser(slot, def, key) {
    var p = ctx.state.player;
    ctx.beginChannel(key, slot, def, p.x, p.y, true, true);    // bất tử + vẫn đi được (× charge.moveMul) + không bắn (channel)
    var L = ctx.state.voidLaser || (ctx.state.voidLaser = { x: 0, y: 0, angle: 0, length: 0, width: 0, t: 0, max: 0, tickT: 0 });
    L.x = p.x; L.y = p.y; L.angle = ctx.aimAngleNow(); L.length = 0; L.width = ctx.area(def.width); L.t = 0; L.max = def.castTime; L.tickT = 0;
    ctx.emit('skillChannel', { key: key, id: slot.id, time: def.castTime, active: true });
  }

  function finishLaser(ch, def) {
    var p = ctx.state.player;
    p.shield = Math.max(p.shield, def.afterInvuln);            // +1s bất tử sau chiêu
    ctx.state.voidLaser = null;
    ctx.emit('skillChannel', { key: ch.key, id: ch.id, time: 0, active: false });
  }

  function updateLaser(dt) {
    var s = ctx.state, L = s.voidLaser, p = s.player;
    if (!L) return;
    if (!p.channel || p.channel.id !== 'voidLaser') { s.voidLaser = null; return; }
    var def = ctx.CFG.skills.voidLaser, mul = ctx.dmgMul();
    var d = ctx.aimAngleNow() - L.angle, lim = def.turnRate * dt;          // xoay theo con trỏ, tối đa turnRate rad/s
    d -= 6.2831853 * Math.round(d / 6.2831853);
    L.angle += d > lim ? lim : d < -lim ? -lim : d;
    L.x = p.x; L.y = p.y; L.t += dt;
    L.length = def.length;                                                 // v21: bản đồ vô tận — laze dài cố định (quá màn hình)
    L.tickT -= dt;
    if (L.tickT > 0) return;
    L.tickT += def.tick;
    ctx.zombiesInShape('rect', L.x, L.y, L.angle, L.length, L.width, buf);
    for (var i = 0; i < buf.length; i++) ctx.skillDamage(buf[i], def.dps * def.tick * mul, 0, 0, 0);
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(KC, circlePool); recycle(DF, firePool);
      s.knifeCircles = KC = []; s.darkFires = DF = []; s.voidLaser = null;
      volley.n = 0; healBank = ctx.CFG.weapons.shadowDagger.heal * 2;
    },
    update: function (dt) {
      var wd = ctx.CFG.weapons.shadowDagger;                     // thùng token: nạp healCap máu/s, chứa tối đa 2 cú trúng → ≈ trần healCap máu/s
      healBank = Math.min(wd.heal * 2, healBank + wd.healCap * dt);
      updateCircles(dt); updateFires(dt); updateVolley(dt); updateLaser(dt);
    },
    casters: { knifeCircle: castCircle, darkOrbs: castOrbs, voidLaser: castLaser },
    finishers: { voidLaser: finishLaser },
    explodes: { darkOrb: explodeOrb },
    weapons: { shadowDagger: fireDagger }
  });
})(window.Game);
