window.Game = window.Game || {};

// el-lightning.js — hệ Điện (SPEC §13.4). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Thanh thu lôi (hitscan, nảy) · Q Giông bão (trễ rồi sét giáng + choáng) · E Mây sét (3 mây quanh người) ·
//   R Sàn điện (8s: mỗi giây 12 mục tiêu ngẫu nhiên trong khung nhìn + tăng tốc người chơi).
// State thêm: storms [{x,y,r,t,delay}], clouds [{x,y,prevX,prevY,angle,fireCooldown}], field {time,max,tick}|null.
// Tia sét (state.bolts) và event lightningStrike do Core cung cấp (ctx.addBolt / ctx.strike).
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-lightning.js phải nạp sau core.js');

  var ctx;
  var ST = null, CL = null;                          // state.storms / state.clouds hiện tại
  var stormPool = [], cloudPool = [];
  var cloudOrbit = 0, cloudRange = 0, cloudChain = 0;      // v13: bán kính quỹ đạo / tầm đánh / tầm lan đã nhân areaMul lúc tung
  var chainUsed = [];
  var cloudLife = 0, cloudAngle = 0;                 // thời gian còn lại + góc quay chung của đám mây
  var near = [], pickBuf = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }

  // ---------------------------------------------------------------- Vũ khí Thanh thu lôi
  // Không có đạn: sét tức thời tới zombie gần CON TRỎ nhất trong range quanh người chơi (không có → false = không bắn).
  // Nảy tới tối đa `chains` zombie gần mục tiêu nhất trong chainRange, mỗi con chainMul sát thương. Tất cả bị làm chậm.
  function rodHit(z, dmg, wd, emitHit) {
    ctx.applySlow(z, wd.slow, wd.slowTime);
    ctx.skillDamage(z, dmg, 0, 0, 0);
    if (emitHit) ctx.emit('zombieHit', { zombie: z });
  }

  // Zombie gần CON TRỎ nhất trong range quanh người chơi, bỏ qua các con trong `used`.
  function cursorTargetExcl(p, range, used) {
    var Z = ctx.state.zombies, inp = ctx.state.input, best = null, bd = Infinity, r2 = range * range;
    for (var i = 0; i < Z.length; i++) {
      var z = Z[i], dx = z.x - p.x, dy = z.y - p.y;
      if (z._dead || dx * dx + dy * dy > r2 || used.indexOf(z) !== -1) continue;
      var cx = z.x - inp.aimX, cy = z.y - inp.aimY, d = cx * cx + cy * cy;
      if (d < bd) { bd = d; best = z; }
    }
    return best;
  }

  // v14: Đa nòng (multishotAs 'bolts') = +1 tia chính mỗi cấp (mỗi tia vào zombie gần con trỏ kế tiếp, vẫn nảy);
  // Xuyên (pierceAs 'chains') = +1 lần nảy mỗi cấp. Không có mục tiêu nào → không bắn.
  function fireRod(p, wd, st) {
    var Z = ctx.state.zombies, muzzle = p.size / 2 + 4, dmg = st.damage * (wd.damageMul || 1);
    var bolts = st.multishot, chains = wd.chains + st.pierce, r2 = wd.chainRange * wd.chainRange, used = pickBuf, fired = false;
    used.length = 0;
    for (var b = 0; b < bolts; b++) {
      var z = cursorTargetExcl(p, wd.range, used);
      if (!z) break;
      fired = true;
      var a = Math.atan2(z.y - p.y, z.x - p.x), tx = z.x, ty = z.y;
      ctx.addBolt(p.x + Math.cos(a) * muzzle, p.y + Math.sin(a) * muzzle, tx, ty, 0.12, 3);
      used.push(z);
      rodHit(z, dmg, wd, true);
      for (var c = 0; c < chains; c++) {                       // lần lượt chọn con gần mục tiêu nhất chưa bị chọn
        var best = null, bd = r2;
        for (var i = 0; i < Z.length; i++) {
          var q = Z[i];
          if (q._dead || used.indexOf(q) !== -1) continue;
          var dx = q.x - tx, dy = q.y - ty, d2 = dx * dx + dy * dy;
          if (d2 < bd) { bd = d2; best = q; }
        }
        if (!best) break;
        used.push(best);
        ctx.addBolt(tx, ty, best.x, best.y, 0.12, 2);
        rodHit(best, dmg * wd.chainMul, wd, false);
      }
    }
    return fired;
  }

  // ---------------------------------------------------------------- Q Giông bão
  function castStorm(slot, def) {
    if (ST.length >= ctx.CFG.pools.storms) return;
    var t = ctx.aimPoint(def.range);
    var s = stormPool.pop() || { x: 0, y: 0, r: 0, t: 0, delay: 0 };
    s.x = t.x; s.y = t.y; s.r = ctx.area(def.radius); s.t = 0; s.delay = def.delay;
    ST.push(s);
  }

  // Hết delay: `strikes` tia sét vào điểm ngẫu nhiên trong vùng (hình ảnh); mọi zombie trong vùng nhận damage + choáng.
  function detonate(s, def) {
    var Z = ctx.state.zombies, mul = ctx.dmgMul(), reach = ctx.maxR + ctx.X.hashPad, i;
    for (i = 0; i < def.strikes; i++) {
      var a = ctx.rnd() * 6.2831853, r = Math.sqrt(ctx.rnd()) * s.r, px = s.x + Math.cos(a) * r, py = s.y + Math.sin(a) * r;
      ctx.addBolt(px + ctx.rndRange(-30, 30), py - 360, px, py, 0.25, 4);
      ctx.strike(px, py);
    }
    ctx.hash.query(s.x, s.y, s.r + reach, near);
    for (i = 0; i < near.length; i++) {
      var z = Z[near[i]];
      if (z._dead) continue;
      var dx = z.x - s.x, dy = z.y - s.y, rr = s.r + z.r;
      if (dx * dx + dy * dy > rr * rr) continue;
      ctx.applyStun(z, def.stun);
      ctx.skillDamage(z, def.damage * mul, 0, 0, 0);
    }
    ctx.state.shake = Math.max(ctx.state.shake, 5);
    ctx.emit('skillExplosion', { kind: 'storm', x: s.x, y: s.y, radius: s.r });
  }

  function updateStorms(dt) {
    for (var i = ST.length - 1; i >= 0; i--) {
      var s = ST[i];
      s.t += dt;
      if (s.t < s.delay) continue;
      detonate(s, ctx.CFG.skills.thunderstorm);
      var last = ST.pop();
      if (i < ST.length) ST[i] = last;
      stormPool.push(s);
    }
  }

  // ---------------------------------------------------------------- E Mây sét
  function castClouds(slot, def) {
    recycle(CL, cloudPool);                                   // cast lại = làm mới
    var p = ctx.state.player, n = Math.min(def.count, 8);
    cloudLife = ctx.dur(def.duration); cloudAngle = 0;
    cloudOrbit = ctx.area(def.orbitRadius); cloudRange = ctx.area(def.range); cloudChain = ctx.area(def.chainRange);
    for (var i = 0; i < n; i++) {
      var c = cloudPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, angle: 0, fireCooldown: 0 };
      c.angle = i * 6.2831853 / n;
      c.x = c.prevX = p.x + Math.cos(c.angle) * cloudOrbit; c.y = c.prevY = p.y + Math.sin(c.angle) * cloudOrbit;
      c.fireCooldown = 0.5 + 0.5 * i;                         // lệch pha 0.5s giữa các mây
      CL.push(c);
    }
  }

  // Mục tiêu của mây: ưu tiên con chưa bị choáng, rồi con chưa bị mây nào đánh trong 1 chu kỳ, rồi gần nhất.
  // → các mây rải ra mục tiêu khác nhau; nếu chỉ có 1 zombie thì vẫn đánh nó (phạt, không loại). Cùng step thì loại hẳn.
  function cloudTarget(c, def) {
    var Z = ctx.state.zombies, tick = ctx.state.tick, now = ctx.state.time, best = null, bk = Infinity;
    ctx.hash.query(c.x, c.y, cloudRange + ctx.maxR, near);
    for (var k = 0; k < near.length; k++) {
      var z = Z[near[k]];
      if (z._dead || z._cloudTick === tick) continue;
      var dx = z.x - c.x, dy = z.y - c.y, d2 = dx * dx + dy * dy;
      if (d2 > cloudRange * cloudRange) continue;
      var key = (z.stunTime > 0 ? 1e10 : 0) + (z._cloudT !== undefined && now - z._cloudT < def.interval ? 1e9 : 0) + d2;
      if (key < bk) { bk = key; best = z; }
    }
    return best;
  }

  // v13: tia lan — tối đa `chains` zombie gần mục tiêu nhất (chưa bị đánh trong tia này) trong cloudChain quanh mục tiêu.
  function chainFrom(z, def, mul) {
    var Z = ctx.state.zombies, tx = z.x, ty = z.y, r2 = cloudChain * cloudChain;
    chainUsed.length = 0; chainUsed.push(z);
    for (var c = 0; c < def.chains; c++) {
      ctx.hash.query(tx, ty, cloudChain + ctx.maxR + ctx.X.hashPad, near);
      var best = null, bd = r2;
      for (var k = 0; k < near.length; k++) {
        var q = Z[near[k]];
        if (q._dead || chainUsed.indexOf(q) !== -1) continue;
        var dx = q.x - tx, dy = q.y - ty, d2 = dx * dx + dy * dy;
        if (d2 < bd) { bd = d2; best = q; }
      }
      if (!best) return;
      chainUsed.push(best);
      ctx.addBolt(tx, ty, best.x, best.y, 0.2, 2, 'cloud');
      ctx.skillDamage(best, def.damage * mul * def.chainMul, 0, 0, 0);
      ctx.applyStun(best, def.chainStun);
    }
  }

  function updateClouds(dt) {
    if (!CL.length) return;
    var def = ctx.CFG.skills.stormClouds, p = ctx.state.player, mul = ctx.dmgMul(), n = CL.length;
    cloudLife -= dt;
    if (cloudLife <= 0) { recycle(CL, cloudPool); return; }
    cloudAngle += def.angularSpeed * dt;
    for (var i = 0; i < n; i++) {
      var c = CL[i];
      c.angle = cloudAngle + i * 6.2831853 / n;
      c.x = p.x + Math.cos(c.angle) * cloudOrbit; c.y = p.y + Math.sin(c.angle) * cloudOrbit;
      c.fireCooldown -= dt;
      if (c.fireCooldown > 0) continue;
      var z = cloudTarget(c, def);
      if (!z) { c.fireCooldown = 0; continue; }               // chưa có mục tiêu: sẵn sàng đánh ngay khi có
      z._cloudTick = ctx.state.tick; z._cloudT = ctx.state.time;
      ctx.addBolt(c.x, c.y, z.x, z.y, 0.2, 3);
      ctx.strike(z.x, z.y);
      ctx.skillDamage(z, def.damage * mul, 0, 0, 0);
      ctx.applyStun(z, def.stun);
      chainFrom(z, def, mul);
      c.fireCooldown += def.interval;
    }
  }

  // ---------------------------------------------------------------- R Sàn điện
  function castField(slot, def) {
    var d = ctx.dur(def.duration);
    ctx.state.field = { time: d, max: d, tick: 0 };           // tick = giây tới nhịp kế (0 → nhịp đầu ngay)
    ctx.hastePlayer(def.haste, d);
  }

  // Mỗi nhịp: chọn ngẫu nhiên tối đa targetsPerTick zombie TRONG KHUNG NHÌN (partial Fisher–Yates bằng RNG có seed).
  function pulse(def) {
    var s = ctx.state, Z = s.zombies, V = ctx.CFG.view, cam = s.camera, mul = ctx.dmgMul(), n = 0, i;
    for (i = 0; i < Z.length; i++) {
      var z = Z[i];
      if (!z._dead && Math.abs(z.x - cam.x) <= V.w / 2 && Math.abs(z.y - cam.y) <= V.h / 2) pickBuf[n++] = z;
    }
    pickBuf.length = n;
    var count = Math.min(def.targetsPerTick, n);
    for (i = 0; i < count; i++) {
      var j = i + Math.floor(ctx.rnd() * (n - i)), t = pickBuf[i];
      pickBuf[i] = pickBuf[j]; pickBuf[j] = t;
      var q = pickBuf[i];
      ctx.addBolt(q.x + ctx.rndRange(-20, 20), q.y - 380, q.x, q.y, 0.22, 3);   // sét từ trên xuống
      ctx.strike(q.x, q.y);
      ctx.skillDamage(q, def.damage * mul, 0, 0, 0);
      ctx.applyStun(q, def.stun);
    }
  }

  function updateField(dt) {
    var f = ctx.state.field;
    if (!f) return;
    var def = ctx.CFG.skills.electricField;
    f.tick -= dt;
    if (f.tick <= 0) { pulse(def); f.tick += def.tick; }
    f.time -= dt;
    if (f.time <= 0) ctx.state.field = null;
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(ST, stormPool); recycle(CL, cloudPool);
      s.storms = ST = []; s.clouds = CL = []; s.field = null;
      cloudLife = 0; cloudAngle = 0; cloudOrbit = cloudRange = cloudChain = 0;
    },
    savePrev: function () { for (var i = 0; i < CL.length; i++) { CL[i].prevX = CL[i].x; CL[i].prevY = CL[i].y; } },
    update: function (dt) { updateStorms(dt); updateClouds(dt); updateField(dt); },
    casters: { thunderstorm: castStorm, stormClouds: castClouds, electricField: castField },
    weapons: { lightningRod: fireRod }
  });
})(window.Game);
