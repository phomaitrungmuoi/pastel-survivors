window.Game = window.Game || {};

// el-leaf.js — hệ Lá (SPEC §12–§14). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Cành cây ma thuật: lá tự nhắm — spawnLeaf/steerLeaf nằm ở Core (dùng chung với Đại thụ).
//   Q Hạt mầm (seedBurst: bắn chuỗi, nổ hồi máu) · E Khí độc (toxicGas: quả ga → vùng độc) · R Đại thụ (ancientTree: bắn lá tự nhắm).
// State thêm: poisonZones [{x,y,r,life,maxLife,dps}], trees [{x,y,life,maxLife,fireCooldown}].
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-leaf.js phải nạp sau core.js');

  var ctx;
  var PZ = null, TR = null;                         // state.poisonZones / trees hiện tại
  var poisonPool = [], treePool = [], seedVolley = { n: 0, t: 0, id: '', mul: 1 };   // seedVolley: chuỗi hạt đang bắn dở
  var near = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }

  // Q Hạt mầm: `count` hạt cách nhau `interval` (hướng lấy lúc bắn từng hạt); nổ trúng ≥1 zombie → hồi healPerHit phần máu.
  function castSeed(slot, def) { seedVolley.n = def.count; seedVolley.t = 0; seedVolley.id = slot.id; }

  function updateSeedVolley(dt) {
    if (seedVolley.n <= 0) return;
    seedVolley.t -= dt;
    if (seedVolley.t > 0) return;
    ctx.pushShot('seed', seedVolley.id, ctx.CFG.skills[seedVolley.id], ctx.aimAngleNow());
    seedVolley.n--;
    seedVolley.t += ctx.CFG.skills[seedVolley.id].interval;
  }

  function explodeSeed(m, def) {
    var R = def.blastRadius * m.area;                         // v13: area/dur chốt lúc tung (m.area, m.dur)
    var hits = ctx.blast(m.x, m.y, R, def.damage * m.mul, 0, 0, 0);
    ctx.spawnParticles(m.x, m.y, ctx.CFG.colors.leaf, 14, 200);
    ctx.emit('skillExplosion', { x: m.x, y: m.y, radius: R, kind: 'seed' });
    if (hits > 0) {                                           // hồi qua bộ tích luỹ phần lẻ (như regen); hp vẫn nguyên, không vượt max
      ctx.healPlayer(def.healPerHit);
    }
  }

  // E Khí độc: `count` quả ga lệch đều ±spreadDeg/2 quanh hướng con trỏ → nổ thành vùng độc (dps liên tục khi đứng trong vùng).
  function castGas(slot, def) {
    var a = ctx.aimAngleNow(), n = def.count, sp = def.spreadDeg * Math.PI / 180;
    for (var k = 0; k < n; k++) ctx.pushShot('gas', slot.id, def, a + (n > 1 ? (k / (n - 1) - 0.5) * sp : 0));
  }

  function explodeGas(m, def) {
    if (PZ.length < ctx.CFG.pools.poisonZones) {
      var f = poisonPool.pop() || { x: 0, y: 0, r: 0, life: 0, maxLife: 0, dps: 0 };
      f.x = m.x; f.y = m.y; f.r = def.cloudRadius * m.area; f.life = f.maxLife = def.cloudTime * m.dur; f.dps = def.dps * m.mul;
      PZ.push(f);
    }
    ctx.spawnParticles(m.x, m.y, ctx.CFG.colors.poison, 16, 140);
    ctx.emit('skillExplosion', { x: m.x, y: m.y, radius: def.cloudRadius * m.area, kind: 'gas' });
  }

  // Vùng độc: zombie đang đứng trong vùng mất dps*dt máu mỗi step (không để lại trạng thái, không zombieHit).
  function updatePoison(dt) {
    var reach = ctx.maxR + ctx.X.hashPad;
    for (var i = PZ.length - 1; i >= 0; i--) {
      var f = PZ[i];
      f.life -= dt;
      if (f.life <= 0) {
        var last = PZ.pop();
        if (i < PZ.length) PZ[i] = last;
        poisonPool.push(f);
        continue;
      }
      ctx.hash.query(f.x, f.y, f.r + reach, near);
      for (var k = 0; k < near.length; k++) {
        var z = ctx.state.zombies[near[k]];
        if (z._dead) continue;
        var dx = z.x - f.x, dy = z.y - f.y, rr = f.r + z.r * 0.5;
        if (dx * dx + dy * dy > rr * rr || z._pz === ctx.state.tick) continue;   // các vùng chồng nhau không cộng dồn: mỗi step chịu độc 1 lần
        z._pz = ctx.state.tick;
        ctx.dot(z, f.dps * dt);
      }
    }
  }


  // R Đại thụ: không vận chiêu; đặt tại con trỏ (kẹp trong range). Mỗi fireInterval bắn 1 lá tự nhắm vào zombie gần cây nhất.
  function castTree(slot, def) {
    if (TR.length >= ctx.X.maxTrees) return;
    var t = ctx.aimPoint(def.range), tr = treePool.pop() || { x: 0, y: 0, life: 0, maxLife: 0, fireCooldown: 0, range: 0, canopy: 0 };
    tr.x = t.x; tr.y = t.y; tr.life = tr.maxLife = ctx.dur(def.duration); tr.fireCooldown = 0;
    tr.range = ctx.area(def.leafRange); tr.canopy = ctx.area(def.canopyRadius);   // chốt lúc tung
    TR.push(tr);
  }

  function updateTrees(dt) {
    if (!TR.length) return;
    var def = ctx.CFG.skills.ancientTree;
    for (var i = TR.length - 1; i >= 0; i--) {
      var t = TR[i];
      t.life -= dt;
      if (t.life <= 0) {
        var last = TR.pop();
        if (i < TR.length) TR[i] = last;
        treePool.push(t);
        continue;
      }
      t.fireCooldown -= dt;
      if (t.fireCooldown > 0) continue;
      if (!ctx.nearestZombie(t.x, t.y, t.range, null)) { t.fireCooldown = 0; continue; }   // chưa có zombie trong tầm: sẵn sàng thả ngay khi có
      var ang = ctx.rnd() * 6.2831853, rad = Math.sqrt(ctx.rnd()) * t.canopy;               // lá sinh ở điểm ngẫu nhiên trong tán
      var lf = ctx.spawnLeaf(t.x + Math.cos(ang) * rad, t.y + Math.sin(ang) * rad, Math.PI / 2, def.leafSpeed,
                         def.leafDamage * ctx.dmgMul(), 0, 1, null, def.turnRate, t.range);
      if (lf) {                                               // pha rơi: không va chạm, không nhắm; hết pha mới chọn mục tiêu
        lf.fall = def.fallTime; lf._fallV = def.fallSpeed; lf._speed = def.leafSpeed; lf.life += def.fallTime;
        lf.vx = 0; lf.vy = def.fallSpeed;
      }
      t.fireCooldown += def.fireInterval;
    }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(PZ, poisonPool); recycle(TR, treePool);
      s.poisonZones = PZ = []; s.trees = TR = [];
      seedVolley.n = 0;
    },
    early: updateSeedVolley,                        // trước updateSkillShots: hạt mới bắn đã bay ngay trong step đó
    update: function (dt) { updatePoison(dt); updateTrees(dt); },
    casters: { seedBurst: castSeed, toxicGas: castGas, ancientTree: castTree },
    explodes: { seed: explodeSeed, gas: explodeGas }
  });
})(window.Game);
