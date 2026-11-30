window.Game = window.Game || {};

// el-wind.js — hệ Gió (SPEC §13.3). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Chong chóng: đạn orb thường (knockback riêng trong CONFIG.weapons.pinwheel) → không cần code ở đây.
//   Q Gió lốc (gale): 3 đợt 1→2→3 lốc xuyên · E Gió xoáy (galeBurst): gồng rồi thả sóng · R Cuồng phong (cyclone): lốc lớn hút.
// State thêm: windRings [{x,y,r,maxR,damage}], cyclones [{x,y,prevX,prevY,r,pullR,life,maxLife}].
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-wind.js phải nạp sau core.js');

  var ctx;                                          // ctx của Core: đọc ctx.CFG / ctx.state / ctx.hash TẠI LÚC GỌI
  var RG = null, CY = null;                         // state.windRings / state.cyclones hiện tại
  var ringPool = [], cyclonePool = [], ringSeq = 0; // ringSeq không reset: id sóng không bao giờ trùng id cũ còn sót trên zombie tái dùng
  var galeQ = { n: 0, k: 0, t: 0, id: '' };         // chuỗi n đợt gió lốc, đã bắn k đợt
  var near = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }

  // ---------------------------------------------------------------- Q Gió lốc
  // Đợt thứ k+1 có k+1 lốc xoè đều trong cung spreadDeg quanh hướng con trỏ LÚC BẮN đợt đó.
  function fireWave(def) {
    var n = galeQ.k + 1, a = ctx.aimAngleNow(), arc = def.spreadDeg * Math.PI / 180;
    for (var j = 0; j < n; j++) {
      var m = ctx.pushShot('gale', galeQ.id, def, a + (n > 1 ? (j / (n - 1) - 0.5) * arc : 0));
      if (m) m.r *= m.area;                                   // v13: kích thước lốc × areaMul lúc bắn đợt
    }
    galeQ.k++;
  }

  function castGale(slot, def) {
    galeQ.n = 3; galeQ.k = 0; galeQ.t = def.waveInterval; galeQ.id = slot.id;
    fireWave(def);
  }

  function updateGale(dt) {
    if (galeQ.k >= galeQ.n) return;
    galeQ.t -= dt;
    if (galeQ.t > 0) return;
    var def = ctx.CFG.skills[galeQ.id];
    fireWave(def);
    galeQ.t += def.waveInterval;
  }

  // Lốc xuyên: không đổi quỹ đạo; mỗi zombie nhận damage + đẩy theo hướng bay đúng 1 lần / lốc (m.hits).
  function galeShot(m, def, dt) {
    var sp = Math.hypot(m.vx, m.vy) || 1;
    m.x += m.vx * dt; m.y += m.vy * dt; m.traveled += sp * dt;
    if (m.traveled >= def.range) return true;
    var Z = ctx.state.zombies, sx = m.x - m.prevX, sy = m.y - m.prevY, len2 = sx * sx + sy * sy;
    ctx.hash.query((m.x + m.prevX) / 2, (m.y + m.prevY) / 2, Math.sqrt(len2) / 2 + m.r + ctx.maxR + ctx.X.hashPad, near);
    for (var k = 0; k < near.length; k++) {
      var z = Z[near[k]];
      if (z._dead || m.hits.indexOf(z.id) !== -1) continue;
      var t = len2 > 0 ? ((z.x - m.prevX) * sx + (z.y - m.prevY) * sy) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      var dx = z.x - (m.prevX + sx * t), dy = z.y - (m.prevY + sy * t), rr = z.r + m.r;
      if (dx * dx + dy * dy >= rr * rr) continue;
      m.hits.push(z.id);
      z.vx += (m.vx / sp) * def.knockback / z.mass; z.vy += (m.vy / sp) * def.knockback / z.mass;
      ctx.skillDamage(z, def.damage * m.mul, 0, 0, 0);
    }
    return false;
  }

  // ---------------------------------------------------------------- E Gió xoáy (gồng)
  // charge = số giây đã gồng → nội suy radius/damage; sóng lan từ tâm ra ringSpeed px/s, mỗi zombie trúng 1 lần.
  function castBurst(slot, def, key, charge) {
    var p = ctx.state.player, u = Math.min(1, charge / def.chargeTime);
    var radius = ctx.area(def.radius + (def.maxRadius - def.radius) * u);
    var dmg = (def.damage + (def.maxDamage - def.damage) * u) * ctx.dmgMul();
    if (RG.length < 8) {
      var g = ringPool.pop() || { x: 0, y: 0, r: 0, maxR: 0, damage: 0, id: 0, speed: 0, knock: 0 };
      g.x = p.x; g.y = p.y; g.r = 0; g.maxR = radius; g.damage = dmg;
      g.id = ++ringSeq; g.speed = def.ringSpeed; g.knock = def.knockback;
      RG.push(g);
    }
    ctx.slowPlayer(def.selfSlow, def.selfSlowTime);           // tự làm chậm sau khi thả
    ctx.spawnParticles(p.x, p.y, ctx.CFG.colors.wind, 24, 320);
    ctx.emit('skillExplosion', { kind: 'windBurst', x: p.x, y: p.y, radius: radius });
  }

  function updateRings(dt) {
    var Z = ctx.state.zombies, reach = ctx.maxR + ctx.X.hashPad;
    for (var i = RG.length - 1; i >= 0; i--) {
      var g = RG[i];
      g.r = Math.min(g.maxR, g.r + g.speed * dt);
      ctx.hash.query(g.x, g.y, g.r + reach, near);
      for (var k = 0; k < near.length; k++) {
        var z = Z[near[k]];
        if (z._dead || z._ringId === g.id) continue;
        var dx = z.x - g.x, dy = z.y - g.y;
        if (dx * dx + dy * dy > g.r * g.r) continue;
        var d = Math.sqrt(dx * dx + dy * dy) || 1, kn = g.knock / z.mass;
        z._ringId = g.id;
        z.vx += (dx / d) * kn; z.vy += (dy / d) * kn;           // đẩy ra ngoài
        ctx.skillDamage(z, g.damage, 0, 0, 0);
      }
      if (g.r >= g.maxR) {
        var last = RG.pop();
        if (i < RG.length) RG[i] = last;
        ringPool.push(g);
      }
    }
  }

  // ---------------------------------------------------------------- R Cuồng phong
  function castCyclone(slot, def) {
    if (CY.length >= ctx.CFG.pools.cyclones) return;
    var t = ctx.aimPoint(1e9);                                // lốc đặt tại con trỏ (chỉ kẹp trong world)
    var c = cyclonePool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, r: 0, pullR: 0, life: 0, maxLife: 0 };
    c.x = c.prevX = t.x; c.y = c.prevY = t.y; c.r = ctx.area(def.radius); c.pullR = ctx.area(def.pullRadius); c.life = c.maxLife = ctx.dur(def.duration);
    CY.push(c);
  }

  // Mỗi step: bay về phía con trỏ (followSpeed); zombie trong pullRadius bị hút về tâm (không vượt tâm); trong radius mất dps·dt.
  function updateCyclones(dt) {
    if (!CY.length) return;
    var def = ctx.CFG.skills.cyclone, Z = ctx.state.zombies, reach = ctx.maxR + ctx.X.hashPad, mul = ctx.dmgMul();
    var cur = ctx.aimPoint(1e9), cx = cur.x, cy = cur.y;      // aimPoint dùng scratch chung: chép ra trước khi gọi tiếp
    for (var i = CY.length - 1; i >= 0; i--) {
      var c = CY[i];
      c.life -= dt;
      if (c.life <= 0) {
        var last = CY.pop();
        if (i < CY.length) CY[i] = last;
        cyclonePool.push(c);
        continue;
      }
      var fx = cx - c.x, fy = cy - c.y, fd = Math.hypot(fx, fy);
      if (fd > 1e-6) { var st = Math.min(def.followSpeed * dt, fd); c.x += fx / fd * st; c.y += fy / fd * st; }
      ctx.hash.query(c.x, c.y, c.pullR + reach, near);
      for (var k = 0; k < near.length; k++) {
        var z = Z[near[k]];
        if (z._dead) continue;
        var dx = c.x - z.x, dy = c.y - z.y, d2 = dx * dx + dy * dy;
        if (d2 > c.pullR * c.pullR) continue;
        if (d2 >= 1e-6) {                                       // đã ở đúng tâm thì thôi hút, nhưng vẫn chịu sát thương
          var d = Math.sqrt(d2), pull = Math.min(def.pullSpeed * dt, d);
          z.x += dx / d * pull; z.y += dy / d * pull;
        }
        if (d2 <= c.r * c.r) {
          ctx.dot(z, def.dps * mul * dt);
        }
      }
    }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(RG, ringPool); recycle(CY, cyclonePool);
      s.windRings = RG = []; s.cyclones = CY = [];
      galeQ.k = galeQ.n = 0;
    },
    savePrev: function () { for (var i = 0; i < CY.length; i++) { CY[i].prevX = CY[i].x; CY[i].prevY = CY[i].y; } },
    update: function (dt) { updateGale(dt); updateRings(dt); updateCyclones(dt); },
    casters: { gale: castGale, galeBurst: castBurst, cyclone: castCyclone },
    shots: { gale: galeShot }
  });
})(window.Game);
