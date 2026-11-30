window.Game = window.Game || {};

// el-crystal.js — hệ Pha lê (SPEC §15.6). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Tinh thể kỳ lạ: 3 đạn kind 'shard' xoè nón — Core xử lý (weapons.oddCrystal.shards/spreadDeg).
//   Q Tinh thể lơ lửng (floatCrystal) · E Lưỡi kiếm (crystalBlade, nửa vòng tức thời) · R Đại tinh thể (giantCrystal: rơi, giữ chân, nổ).
// State thêm: crystals [{x,y,r,life,maxLife,cd}], giants [{x,y,r,t,fallTime,fuse,phase:'fall'|'stand'|'burst'}].
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-crystal.js phải nạp sau core.js');

  var BURST_SHOW = 0.25;                                     // giây giữ phase 'burst' cho Render vẽ vụ nổ
  var ctx, CR = null, GI = null;
  var crystalPool = [], giantPool = [];
  var near = [], buf = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }

  // ---------------------------------------------------------------- Q Tinh thể lơ lửng
  function castFloat(slot, def) {
    if (CR.length >= ctx.CFG.pools.crystals) return;
    var p = ctx.state.player;
    var c = crystalPool.pop() || { x: 0, y: 0, r: 0, life: 0, maxLife: 0, cd: 0 };
    c.x = p.x; c.y = p.y; c.r = ctx.area(def.radius); c.life = c.maxLife = ctx.dur(def.duration); c.cd = 0;
    CR.push(c);
  }

  // Người chơi trong vùng: hồi healRate phần/giây (qua bộ tích luỹ, không emit mỗi step). Mỗi beamInterval 1 tia vào zombie ngẫu nhiên trong vùng.
  function updateCrystals(dt) {
    var def = ctx.CFG.skills.floatCrystal, s = ctx.state, p = s.player, Z = s.zombies, mul = ctx.dmgMul(), reach = ctx.maxR + ctx.X.hashPad;
    for (var i = CR.length - 1; i >= 0; i--) {
      var c = CR[i];
      c.life -= dt;
      if (c.life <= 0) {
        var last = CR.pop();
        if (i < CR.length) CR[i] = last;
        crystalPool.push(c);
        continue;
      }
      var px = p.x - c.x, py = p.y - c.y;
      if (px * px + py * py <= c.r * c.r) ctx.healPlayer(def.healRate * dt);
      c.cd -= dt;
      if (c.cd > 0) continue;
      ctx.hash.query(c.x, c.y, c.r + reach, near);
      buf.length = 0;
      for (var k = 0; k < near.length; k++) {
        var z = Z[near[k]];
        if (z._dead) continue;
        var dx = z.x - c.x, dy = z.y - c.y, rr = c.r + z.r;
        if (dx * dx + dy * dy <= rr * rr) buf.push(z);
      }
      if (!buf.length) { c.cd = 0; continue; }
      var n = Math.min(def.beamTargets, buf.length);          // tối đa beamTargets zombie KHÁC NHAU (Fisher–Yates từng phần)
      for (var b = 0; b < n; b++) {
        var j = b + Math.floor(ctx.rnd() * (buf.length - b)), t = buf[j];
        buf[j] = buf[b]; buf[b] = t;
        ctx.addBolt(c.x, c.y, t.x, t.y, 0.15, 3, 'crystal');
        ctx.skillDamage(t, def.beamDamage * mul, 0, 0, 0);
        if (t._dead && t.big === 2) s.stats.crystalBossKill = true;   // thành tựu: kết liễu boss bằng tinh thể lơ lửng
      }
      c.cd += def.beamInterval;
    }
  }

  // ---------------------------------------------------------------- E Lưỡi kiếm
  // Vận sức `windup` giây (player.channel.mobile: vẫn đi được × charge.moveMul, không bắn); hướng vung lấy LÚC VUNG.
  function castBlade(slot, def, key) {
    var p = ctx.state.player;
    ctx.beginChannel(key, slot, def, p.x, p.y, false, true);
  }

  function finishBlade(ch, def) {
    var p = ctx.state.player, a = ctx.aimAngleNow(), mul = ctx.dmgMul();
    var R = ch.radius;                                       // def.radius × areaMul chốt lúc tung
    ctx.zombiesInShape('semicircle', p.x, p.y, a, R, 0, buf);
    for (var i = 0; i < buf.length; i++) ctx.skillDamage(buf[i], def.damage * mul, p.x, p.y, def.knockback);
    ctx.emitShape('semicircle', p.x, p.y, a, 'crystal', def.sweepTime, { radius: R });
    ctx.spawnParticles(p.x + Math.cos(a) * R * 0.7, p.y + Math.sin(a) * R * 0.7, ctx.CFG.colors.crystal, 10, 220);
    var n = def.shardCount, fan = def.shardFan * Math.PI / 180, dmg = def.shardDamage * mul, sp = def.shardSpeed;   // v22: tinh thể phóng ra từ đường kiếm, xoè về phía trước
    for (var k = 0; k < n; k++) {
      var sa = a + (n > 1 ? (k / (n - 1) - 0.5) * fan : 0), b = ctx.acquireBullet(p.x + Math.cos(sa) * R * 0.5, p.y + Math.sin(sa) * R * 0.5, sa, sp, 6, dmg, def.shardPierce);
      if (!b) break;
      b.kind = 'shard'; b.life = def.shardRange / sp;
    }
  }

  // ---------------------------------------------------------------- R Đại tinh thể
  function castGiant(slot, def) {
    if (GI.length >= ctx.CFG.pools.giants) return;
    var t = ctx.aimPoint(def.range);
    var g = giantPool.pop() || { x: 0, y: 0, r: 0, t: 0, fallTime: 0, fuse: 0, fuseMax: 0, phase: 'fall', dmg: 0 };
    g.x = t.x; g.y = t.y; g.r = ctx.area(def.radius); g.t = 0; g.fallTime = def.fallTime; g.fuse = g.fuseMax = ctx.dur(def.fuse); g.phase = 'fall';
    g.dmg = ctx.dmgMul();                                    // chốt hệ số sát thương lúc tung
    GI.push(g);
  }

  function inCircle(g, fn) {                                 // gọi fn(z) cho mọi zombie sống trong vòng của g
    var Z = ctx.state.zombies;
    ctx.hash.query(g.x, g.y, g.r + ctx.maxR + ctx.X.hashPad, near);
    for (var k = 0; k < near.length; k++) {
      var z = Z[near[k]];
      if (z._dead) continue;
      var dx = z.x - g.x, dy = z.y - g.y, rr = g.r + z.r;
      if (dx * dx + dy * dy <= rr * rr) fn(z);
    }
  }

  var cur = null, curDef = null;                             // tham số cho các callback bên dưới (tránh closure mới mỗi step)
  function impactHit(z) { ctx.skillDamage(z, curDef.impactDamage * cur.dmg, 0, 0, 0); if (!z._dead) ctx.applyStun(z, cur.fuseMax); }
  function holdHit(z) { ctx.applyStun(z, cur.fuse); }        // còn bao lâu tới lúc nổ thì giữ bất động bấy lâu
  function burstHit(z) { ctx.skillDamage(z, curDef.burstDamage * cur.dmg, cur.x, cur.y, 200); }

  function updateGiants(dt) {
    var def = ctx.CFG.skills.giantCrystal;
    curDef = def;
    for (var i = GI.length - 1; i >= 0; i--) {
      var g = GI[i];
      cur = g;
      g.t += dt;
      if (g.phase === 'fall') {
        if (g.t < g.fallTime) continue;
        g.phase = 'stand'; g.t = 0;
        inCircle(g, impactHit);
        ctx.state.shake = Math.max(ctx.state.shake, 12);
        ctx.spawnParticles(g.x, g.y, ctx.CFG.colors.crystal, 30, 300);
        ctx.emit('skillExplosion', { kind: 'crystalImpact', x: g.x, y: g.y, radius: g.r });
      } else if (g.phase === 'stand') {
        g.fuse = g.fuseMax - g.t;
        if (g.fuse > 0) { inCircle(g, holdHit); continue; }
        g.phase = 'burst'; g.t = 0; g.fuse = 0;
        inCircle(g, burstHit);
        ctx.state.shake = Math.max(ctx.state.shake, 16);
        ctx.spawnParticles(g.x, g.y, ctx.CFG.colors.crystal, 40, 420);
        ctx.emit('skillExplosion', { kind: 'crystalBurst', x: g.x, y: g.y, radius: g.r });
      } else if (g.t >= BURST_SHOW) {
        var last = GI.pop();
        if (i < GI.length) GI[i] = last;
        giantPool.push(g);
      }
    }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) { recycle(CR, crystalPool); recycle(GI, giantPool); s.crystals = CR = []; s.giants = GI = []; },
    update: function (dt) { updateCrystals(dt); updateGiants(dt); },
    casters: { floatCrystal: castFloat, crystalBlade: castBlade, giantCrystal: castGiant },
    finishers: { crystalBlade: finishBlade }
  });
})(window.Game);
