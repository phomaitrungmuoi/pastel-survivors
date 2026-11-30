window.Game = window.Game || {};

// el-fire.js — hệ Lửa (SPEC §9). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Cầu lửa: đạn orb thường (burn do Core áp qua weapons.fireball.burnDps) — không cần code ở đây.
//   Q Thiên thạch (fireMeteor) · E Vòng lửa (fireOrbit) · R Hoả ngục (fireNova: vận chiêu rồi sóng nổ lan).
// State thêm: fireZones [{x,y,r,life,maxLife,dps,burnT}], orbiters [{x,y,prevX,prevY,r,angle}], novas [{x,y,r,maxR,t,duration,id,dmg,bdps,bt}].
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-fire.js phải nạp sau core.js');

  var ctx;                                          // ctx của Core: đọc ctx.CFG / ctx.state / ctx.hash TẠI LÚC GỌI
  var FZ = null, OB = null, NV = null;              // state.fireZones / orbiters / novas hiện tại
  var zonePool = [], orbiterPool = [], novaPool = [], novaSeq = 0;   // novaSeq không reset: id sóng không trùng id cũ còn trên zombie tái dùng
  var KEYS = ['Q', 'E', 'R'], orbitAngle = 0, orbitRad = 0;   // orbitRad: bán kính quỹ đạo đã nhân areaMul lúc tung
  var near = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }

  function castMeteor(slot, def) { ctx.pushShot('meteor', slot.id, def, ctx.aimAngleNow()); }

  function explodeMeteor(m, def) {
    var R = def.blastRadius * m.area;                         // v13: area/dur chốt lúc tung (m.area, m.dur)
    ctx.blast(m.x, m.y, R, def.blastDamage * m.mul, 0, 0, ctx.X.blastKnock);
    if (FZ.length < ctx.CFG.pools.fireZones) {                    // vùng lửa; đầy pool → bỏ qua vùng, vẫn nổ
      var f = zonePool.pop() || { x: 0, y: 0, r: 0, life: 0, maxLife: 0, dps: 0, burnT: 0 };
      f.x = m.x; f.y = m.y; f.r = def.zoneRadius * m.area; f.life = f.maxLife = def.zoneTime * m.dur;
      f.dps = def.zoneBurnDps * m.mul; f.burnT = def.zoneBurnTime;
      FZ.push(f);
    }
    ctx.spawnParticles(m.x, m.y, ctx.CFG.colors.fire, 24, 260);
    ctx.state.shake = Math.max(ctx.state.shake, ctx.X.meteorShake);
    ctx.emit('skillExplosion', { x: m.x, y: m.y, radius: R, kind: 'meteor' });
  }

  function castOrbit(slot, def) {
    var p = ctx.state.player, n = Math.min(def.count, ctx.X.orbHitSlots), i;
    slot.active = ctx.dur(def.duration);                      // cast lại khi đang chạy = làm mới
    orbitRad = ctx.area(def.orbitRadius);                     // chốt lúc tung
    while (OB.length) orbiterPool.push(OB.pop());
    orbitAngle = 0;
    for (i = 0; i < n; i++) {
      var o = orbiterPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, r: 0, angle: 0 };
      o.angle = i * 6.2831853 / n; o.r = ctx.area(def.radius);
      o.x = o.prevX = p.x + Math.cos(o.angle) * orbitRad;
      o.y = o.prevY = p.y + Math.sin(o.angle) * orbitRad;
      OB.push(o);
    }
  }

  // Cầu quay: mỗi (cầu, zombie) chỉ đánh lại sau hitInterval — nhớ trong z._orbT[i] (mảng cấp sẵn, không cấp phát).
  function updateOrbiters(dt) {
    var p = ctx.state.player, slot = null, i, k;
    for (i = 0; i < KEYS.length; i++) if (p.skills[KEYS[i]].id === 'fireOrbit') slot = p.skills[KEYS[i]];
    if (!slot || slot.active <= 0) { while (OB.length) orbiterPool.push(OB.pop()); return; }
    var def = ctx.CFG.skills.fireOrbit, n = OB.length, mul = ctx.dmgMul(), reach = ctx.maxR + ctx.X.hashPad, now = ctx.state.time;
    orbitAngle += def.angularSpeed * dt;
    for (i = 0; i < n; i++) {
      var o = OB[i];
      o.angle = orbitAngle + i * 6.2831853 / n;
      o.x = p.x + Math.cos(o.angle) * orbitRad; o.y = p.y + Math.sin(o.angle) * orbitRad;
      ctx.hash.query(o.x, o.y, o.r + reach, near);
      for (k = 0; k < near.length; k++) {
        var z = ctx.state.zombies[near[k]];
        if (z._dead || now - z._orbT[i] < def.hitInterval) continue;
        var dx = z.x - o.x, dy = z.y - o.y, rr = o.r + z.r;
        if (dx * dx + dy * dy > rr * rr) continue;
        z._orbT[i] = now;
        ctx.applyBurn(z, def.burnDps * mul, def.burnTime);
        ctx.spawnParticles(o.x, o.y, ctx.CFG.colors.fire, 2, 120);
        ctx.skillDamage(z, def.damage * mul, o.x, o.y, ctx.X.orbitKnock);
      }
    }
  }

  function castNova(slot, def, key) { ctx.beginChannel(key, slot, def, ctx.state.player.x, ctx.state.player.y); }

  // R pha 2 — sóng nổ tại vị trí người chơi lúc hết vận chiêu; sát thương đi cùng mặt sóng (updateNovas).
  function startNova(ch, def) {
    var p = ctx.state.player, mul = ctx.dmgMul();
    var nv = novaPool.pop() || { x: 0, y: 0, r: 0, maxR: 0, t: 0, duration: 0, id: 0, dmg: 0, bdps: 0, bt: 0, linger: 0, lingerDps: 0 };
    nv.x = p.x; nv.y = p.y; nv.r = 0; nv.maxR = ch.radius; nv.t = 0; nv.duration = def.expandTime;     // ch.radius = def.radius × areaMul lúc tung
    nv.linger = def.lingerTime * ch.dur; nv.lingerDps = def.lingerDps * mul;
    nv.id = ++novaSeq;                                        // zombie nhớ id sóng đã trúng → mỗi sóng 1 lần, không cấp phát
    nv.dmg = def.damage * mul; nv.bdps = def.burnDps * mul; nv.bt = def.burnTime;
    NV.push(nv);
    ctx.spawnParticles(p.x, p.y, ctx.CFG.colors.fire, 48, 420);
    ctx.state.shake = Math.max(ctx.state.shake, ctx.X.novaShake);
    ctx.emit('skillExplosion', { x: nv.x, y: nv.y, radius: nv.maxR, kind: 'nova', duration: def.expandTime });
  }

  // Mỗi step: r = ctx.maxR * easeOutCubic(t/duration); zombie có tâm trong r mà chưa trúng sóng này → damage + burn.
  function updateNovas(dt) {
    var reach = ctx.maxR + ctx.X.hashPad;
    for (var i = NV.length - 1; i >= 0; i--) {
      var nv = NV[i], u;
      nv.t = Math.min(nv.duration, nv.t + dt);
      u = 1 - nv.t / nv.duration;
      nv.r = nv.maxR * (1 - u * u * u);
      ctx.hash.query(nv.x, nv.y, nv.r + reach, near);
      for (var k = 0; k < near.length; k++) {
        var z = ctx.state.zombies[near[k]];
        if (z._dead || z._novaId === nv.id) continue;
        var dx = z.x - nv.x, dy = z.y - nv.y;
        if (dx * dx + dy * dy > nv.r * nv.r) continue;
        z._novaId = nv.id;
        ctx.applyBurn(z, nv.bdps, nv.bt);
        ctx.skillDamage(z, nv.dmg, nv.x, nv.y, ctx.X.novaKnock);
      }
      if (nv.t >= nv.duration) {
        lingerFire(nv);
        var last = NV.pop();
        if (i < NV.length) NV[i] = last;
        novaPool.push(nv);
      }
    }
  }

  // v13: sóng nổ lan xong → biển lửa phủ toàn bán kính trong linger giây (cùng loại vùng lửa của Thiên thạch).
  function lingerFire(nv) {
    if (FZ.length >= ctx.CFG.pools.fireZones) return;
    var f = zonePool.pop() || { x: 0, y: 0, r: 0, life: 0, maxLife: 0, dps: 0, burnT: 0 };
    f.x = nv.x; f.y = nv.y; f.r = nv.maxR; f.life = f.maxLife = nv.linger;
    f.dps = nv.lingerDps; f.burnT = ctx.CFG.skills.fireNova.lingerBurnTime;
    FZ.push(f);
  }

  // Vùng lửa: zombie trong vùng bị burn mỗi step; hết life → trả pool.
  function updateZones(dt) {
    var reach = ctx.maxR + ctx.X.hashPad;
    for (var i = FZ.length - 1; i >= 0; i--) {
      var f = FZ[i];
      f.life -= dt;
      if (f.life <= 0) {
        var last = FZ.pop();
        if (i < FZ.length) FZ[i] = last;
        zonePool.push(f);
        continue;
      }
      ctx.hash.query(f.x, f.y, f.r + reach, near);
      for (var k = 0; k < near.length; k++) {
        var z = ctx.state.zombies[near[k]];
        if (z._dead) continue;
        var dx = z.x - f.x, dy = z.y - f.y, rr = f.r + z.r * 0.5;
        if (dx * dx + dy * dy <= rr * rr) ctx.applyBurn(z, f.dps, f.burnT);
      }
    }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(FZ, zonePool); recycle(OB, orbiterPool); recycle(NV, novaPool);
      s.fireZones = FZ = []; s.orbiters = OB = []; s.novas = NV = [];
      orbitAngle = 0; orbitRad = 0;
    },
    savePrev: function () { for (var i = 0; i < OB.length; i++) { OB[i].prevX = OB[i].x; OB[i].prevY = OB[i].y; } },
    update: function (dt) { updateOrbiters(dt); updateZones(dt); updateNovas(dt); },
    casters: { fireMeteor: castMeteor, fireOrbit: castOrbit, fireNova: castNova },
    explodes: { meteor: explodeMeteor },
    finishers: { fireNova: startNova }
  });
})(window.Game);
