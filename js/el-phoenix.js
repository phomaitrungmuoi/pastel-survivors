window.Game = window.Game || {};

// el-phoenix.js — hệ Phượng hoàng (SPEC §20.6). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Lửa phượng hoàng: đạn kind 'flame' rộng, nhanh, xuyên mọi zombie (Core xử lý qua weapons.phoenixFlame; Xuyên → +20% sát thương).
//   Q Lam hoả (blueFlameField) · E Liệt hoả tuyến (flameLine) · R Phượng hoàng giáng thế (phoenixDive).
// State thêm: blueFlames [{x,y,shape:'square'|'circle',half,r,life,maxLife,dps,heal}], flameLine [{x,y,t,delay,r,dmg}],
//   phoenixDives [{x,y,t,dive,r,dmg,zr,zt,zd,zh}]. skillExplosion kind: 'flame' (mỗi quả) · 'phoenix' (đáp). Người chơi trong vùng lửa xanh được hồi máu.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-phoenix.js phải nạp sau core.js');

  var ctx, BF = null, FL = null, PD = null;
  var fieldPool = [], linePool = [], divePool = [];
  var buf = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }
  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }

  function addField(shape, x, y, size, life, dps, heal) {
    if (BF.length >= ctx.CFG.pools.blueFlames) return;
    var f = fieldPool.pop() || { x: 0, y: 0, shape: 'square', half: 0, r: 0, life: 0, maxLife: 0, dps: 0, heal: 0 };
    f.x = x; f.y = y; f.shape = shape; f.half = shape === 'square' ? size : 0; f.r = shape === 'circle' ? size : 0;
    f.life = f.maxLife = life; f.dps = dps; f.heal = heal;
    BF.push(f);
  }

  // ---------------------------------------------------------------- Q Lam hoả
  function castField(slot, def) {
    var p = ctx.state.player;
    addField('square', p.x, p.y, ctx.area(def.half), ctx.dur(def.duration), def.dps * ctx.dmgMul(), def.heal);
  }

  function updateFields(dt) {
    var p = ctx.state.player;
    for (var i = BF.length - 1; i >= 0; i--) {
      var f = BF[i], inside;
      f.life -= dt;
      if (f.life <= 0) { removeAt(BF, i, fieldPool); continue; }
      if (f.shape === 'square') {
        ctx.zombiesInShape('square', f.x, f.y, 0, f.half, 0, buf);
        inside = Math.abs(p.x - f.x) <= f.half && Math.abs(p.y - f.y) <= f.half;
      } else {
        ctx.zombiesInCircle(f.x, f.y, f.r, buf);
        inside = (p.x - f.x) * (p.x - f.x) + (p.y - f.y) * (p.y - f.y) <= f.r * f.r;
      }
      for (var k = 0; k < buf.length; k++) ctx.dot(buf[k], f.dps * dt);
      if (inside) ctx.healPlayer(f.heal * dt);
    }
  }

  // ---------------------------------------------------------------- E Liệt hoả tuyến
  // count quả thành hàng về hướng con trỏ (cách spacing); nổ lần lượt từ gần ra xa, mỗi quả cách interval giây.
  function castLine(slot, def) {
    var p = ctx.state.player, a = ctx.aimAngleNow(), c = Math.cos(a), sn = Math.sin(a), mul = ctx.dmgMul(), r = ctx.area(def.radius);
    for (var i = 0; i < def.count && FL.length < ctx.CFG.pools.flameLine; i++) {
      var o = linePool.pop() || { x: 0, y: 0, t: 0, delay: 0, r: 0, dmg: 0 };
      o.x = p.x + c * def.spacing * (i + 1); o.y = p.y + sn * def.spacing * (i + 1);
      o.t = 0; o.delay = i * def.interval; o.r = r; o.dmg = def.damage * mul;
      FL.push(o);
    }
  }

  function updateLine(dt) {
    for (var i = FL.length - 1; i >= 0; i--) {
      var o = FL[i];
      o.t += dt;
      if (o.t < o.delay) continue;
      ctx.blast(o.x, o.y, o.r, o.dmg, 0, 0, 0);
      ctx.spawnParticles(o.x, o.y, ctx.CFG.colors.phoenix, 8, 200);
      ctx.emit('skillExplosion', { kind: 'flame', x: o.x, y: o.y, radius: o.r });
      removeAt(FL, i, linePool);
    }
  }

  // ---------------------------------------------------------------- R Phượng hoàng giáng thế
  function castDive(slot, def) {
    if (PD.length >= ctx.CFG.pools.phoenixDives) return;
    var t = ctx.aimPoint(def.range), mul = ctx.dmgMul();
    var o = divePool.pop() || { x: 0, y: 0, t: 0, dive: 0, r: 0, dmg: 0, zr: 0, zt: 0, zd: 0, zh: 0 };
    o.x = t.x; o.y = t.y; o.t = 0; o.dive = def.diveTime; o.r = ctx.area(def.radius); o.dmg = def.damage * mul;
    o.zr = ctx.area(def.zoneRadius); o.zt = ctx.dur(def.zoneTime); o.zd = def.zoneDps * mul; o.zh = def.zoneHeal;
    PD.push(o);
  }

  function updateDives(dt) {
    for (var i = PD.length - 1; i >= 0; i--) {
      var o = PD[i];
      o.t += dt;
      if (o.t < o.dive) continue;
      ctx.blast(o.x, o.y, o.r, o.dmg, 0, 0, ctx.X.blastKnock);
      addField('circle', o.x, o.y, o.zr, o.zt, o.zd, o.zh);       // biển lửa xanh: zombie mất máu, người chơi hồi máu
      ctx.spawnParticles(o.x, o.y, ctx.CFG.colors.phoenix, 36, 400);
      ctx.state.shake = Math.max(ctx.state.shake, 14);
      ctx.emit('skillExplosion', { kind: 'phoenix', x: o.x, y: o.y, radius: o.r });
      removeAt(PD, i, divePool);
    }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(BF, fieldPool); recycle(FL, linePool); recycle(PD, divePool);
      s.blueFlames = BF = []; s.flameLine = FL = []; s.phoenixDives = PD = [];
    },
    update: function (dt) { updateFields(dt); updateLine(dt); updateDives(dt); },
    casters: { blueFlameField: castField, flameLine: castLine, phoenixDive: castDive }
  });
})(window.Game);
