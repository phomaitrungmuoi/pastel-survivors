window.Game = window.Game || {};

// el-plasma.js — hệ Plasma (SPEC §15.5). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Hạt plasma: đạn orb xuyên mọi zombie (weapons.plasmaBolt.pierceAll) — Core xử lý.
//   Q Trường plasma (plasmaField) · E Bước plasma (plasmaWarp, hạt nổ ở cự ly cố định rồi dịch chuyển) · R Quả cầu plasma (plasmaSphere).
// State thêm: plasmaFields [{x,y,half,t,beamTime,life,maxLife,cd}], sphere {x,y,r,life,maxLife,phase:'hold'|'burst',...} | null.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-plasma.js phải nạp sau core.js');

  var ctx, PF = null;
  var fieldPool = [], sphereSeq = 0;                         // sphereSeq không reset (id trên zombie tái dùng)
  var near = [], buf = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }

  // ---------------------------------------------------------------- Q Trường plasma
  function castField(slot, def) {
    if (PF.length >= ctx.CFG.pools.plasmaFields) return;
    var t = ctx.aimPoint(def.range);
    var f = fieldPool.pop() || { x: 0, y: 0, half: 0, t: 0, beamTime: 0, life: 0, maxLife: 0, cd: 0 };
    f.x = t.x; f.y = t.y; f.half = ctx.area(def.half); f.t = 0; f.beamTime = def.beamTime;
    f.life = f.maxLife = def.beamTime + ctx.dur(def.burnTime); f.cd = 0;
    PF.push(f);
  }

  // 0..beamTime: mỗi beamInterval 1 tia vào zombie ngẫu nhiên trong hình. Sau đó: lửa plasma — mỗi zombie chỉ chịu 1 vùng / step.
  function updateFields(dt) {
    var def = ctx.CFG.skills.plasmaField, mul = ctx.dmgMul(), s = ctx.state;
    for (var i = PF.length - 1; i >= 0; i--) {
      var f = PF[i];
      f.t += dt;
      if (f.t >= f.life) {
        var last = PF.pop();
        if (i < PF.length) PF[i] = last;
        fieldPool.push(f);
        continue;
      }
      if (f.t - dt < f.beamTime) {
        f.cd -= dt;
        while (f.cd <= 0) {
          f.cd += def.beamInterval;
          ctx.zombiesInShape('square', f.x, f.y, 0, f.half, 0, buf);
          if (!buf.length) { f.cd = Math.max(f.cd, 0.02); break; }
          var z = buf[Math.floor(ctx.rnd() * buf.length)];
          ctx.addBolt(f.x, f.y, z.x, z.y, 0.12, 3, 'plasma');
          ctx.skillDamage(z, def.beamDamage * mul, 0, 0, 0);
        }
      }
      if (f.t >= f.beamTime) {
        ctx.zombiesInShape('square', f.x, f.y, 0, f.half, 0, buf);
        for (var k = 0; k < buf.length; k++) {
          var q = buf[k];
          if (q._plTick === s.tick || q._dead) continue;
          q._plTick = s.tick;
          ctx.skillDamage(q, def.dps * mul * dt, 0, 0, 0);
        }
      }
    }
  }

  // ---------------------------------------------------------------- E Bước plasma
  function castWarp(slot, def) {
    var p = ctx.state.player, a = ctx.aimAngleNow(), m = ctx.newShot('plasmaOrb', slot.id);
    if (!m) return;
    m.x = m.prevX = m.sx = p.x; m.y = m.prevY = m.sy = p.y;
    m.vx = Math.cos(a) * def.speed; m.vy = Math.sin(a) * def.speed; m.r = 8;
  }

  function departPush(x, y, def, radius) {
    var Z = ctx.state.zombies;
    ctx.hash.query(x, y, radius + ctx.maxR + ctx.X.hashPad, near);
    for (var k = 0; k < near.length; k++) {
      var z = Z[near[k]];
      if (z._dead) continue;
      var dx = z.x - x, dy = z.y - y, rr = radius + z.r;
      if (dx * dx + dy * dy > rr * rr) continue;
      var d = Math.sqrt(dx * dx + dy * dy) || 1, kn = def.departKnockback / z.mass;
      z.vx += dx / d * kn; z.vy += dy / d * kn;
    }
    ctx.emitShape('ring', x, y, 0, 'plasma', 0.4, { radius: radius });
  }

  // Bay đúng `distance` (không nổ khi chạm); chạm biên world thì nổ tại biên. Nổ: damage + đẩy, rồi dịch chuyển người chơi tới đó.
  function warpShot(m, def, dt) {
    var step = def.speed * dt, left = def.distance - m.traveled, end = false;
    if (step >= left) { step = left; end = true; }
    var a = Math.atan2(m.vy, m.vx);
    m.x += Math.cos(a) * step; m.y += Math.sin(a) * step; m.traveled += step;
    if (!end) return false;
    var p = ctx.state.player;
    var R = def.radius * m.area;
    ctx.blast(m.x, m.y, R, def.damage * m.mul, 0, 0, def.knockback);
    departPush(p.x, p.y, def, def.departRadius * m.area);                               // đẩy lùi (không sát thương) tại điểm đi, trước khi dịch chuyển
    ctx.spawnParticles(m.x, m.y, ctx.CFG.colors.plasma, 26, 320);
    ctx.state.shake = Math.max(ctx.state.shake, 6);
    ctx.emit('skillExplosion', { kind: 'plasma', x: m.x, y: m.y, radius: R });
    ctx.warp(m.x, m.y);
    p.shield = Math.max(p.shield, def.shield);
    return true;
  }

  // ---------------------------------------------------------------- R Quả cầu plasma
  function castSphere(slot, def) {
    var p = ctx.state.player, sp = ctx.state.sphere || (ctx.state.sphere = { x: 0, y: 0, r: 0, r0: 0, pullR: 0, burstR: 0, life: 0, maxLife: 0, phase: 'hold', t: 0, cd: 0, id: 0 });
    sp.x = p.x; sp.y = p.y; sp.r = sp.r0 = ctx.area(def.radius); sp.pullR = ctx.area(def.pullRadius); sp.burstR = ctx.area(def.burstRadius);
    sp.life = sp.maxLife = ctx.dur(def.duration); sp.phase = 'hold'; sp.t = 0; sp.cd = 0;
    sp.id = ++sphereSeq;
  }

  function updateSphere(dt) {
    var s = ctx.state, sp = s.sphere;
    if (!sp) return;
    var def = ctx.CFG.skills.plasmaSphere, p = s.player, Z = s.zombies, mul = ctx.dmgMul(), reach = ctx.maxR + ctx.X.hashPad;
    var k, z, dx, dy, d, mv;
    if (sp.phase === 'hold') {
      sp.x = p.x; sp.y = p.y; sp.life -= dt; sp.cd -= dt;
      var wantBeam = sp.cd <= 0, best = null, bd = Infinity;
      ctx.hash.query(sp.x, sp.y, sp.pullR + reach, near);
      for (k = 0; k < near.length; k++) {
        z = Z[near[k]];
        if (z._dead) continue;
        dx = z.x - sp.x; dy = z.y - sp.y; d = Math.sqrt(dx * dx + dy * dy);
        if (d > sp.pullR) continue;
        if (d < 1e-4) { dx = Math.cos(z.id); dy = Math.sin(z.id); d = 1; }
        mv = Math.min(def.pullSpeed * dt, Math.abs(d - sp.r));     // trong → ra rìa, ngoài → vào rìa, không vượt rìa
        mv = d < sp.r ? mv : -mv;
        z.x = z.x + dx / d * mv; z.y = z.y + dy / d * mv;
        if (wantBeam) { var off = Math.abs(d - sp.r); if (off < bd) { bd = off; best = z; } }
      }
      if (wantBeam && best) {
        sp.cd += def.beamInterval;
        ctx.addBolt(p.x, p.y, best.x, best.y, 0.1, 3, 'plasma');
        ctx.skillDamage(best, def.beamDamage * mul, 0, 0, 0);
      } else if (wantBeam) sp.cd = 0;
      if (sp.life <= 0) { sp.phase = 'burst'; sp.t = 0; ctx.state.shake = Math.max(ctx.state.shake, 10); }
      return;
    }
    sp.x = p.x; sp.y = p.y; sp.t += dt;                        // burst: phình tới burstRadius, mỗi zombie nhận damage + đẩy 1 lần
    var u = Math.min(1, sp.t / def.burstTime);
    sp.r = sp.r0 + (sp.burstR - sp.r0) * u;
    ctx.hash.query(sp.x, sp.y, sp.r + reach, near);
    for (k = 0; k < near.length; k++) {
      z = Z[near[k]];
      if (z._dead || z._sphId === sp.id) continue;
      dx = z.x - sp.x; dy = z.y - sp.y;
      var rr = sp.r + z.r;
      if (dx * dx + dy * dy > rr * rr) continue;
      z._sphId = sp.id;
      ctx.skillDamage(z, def.burstDamage * mul, sp.x, sp.y, def.knockback);
    }
    if (sp.t >= def.burstTime) s.sphere = null;
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) { recycle(PF, fieldPool); s.plasmaFields = PF = []; s.sphere = null; },
    update: function (dt) { updateFields(dt); updateSphere(dt); },
    casters: { plasmaField: castField, plasmaWarp: castWarp, plasmaSphere: castSphere },
    shots: { plasmaOrb: warpShot }
  });
})(window.Game);
