window.Game = window.Game || {};

// el-gravity.js — hệ Trọng lực (SPEC §15.7, làm lại ở §19.4). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Roi siêu nhẹ (featherWhip): đặt ô vuông tại con trỏ, viền chạy 1s rồi hất tung + sát thương mọi zombie trong ô.
//   Q Cầu trọng lực (gravOrb, gồng) · E Nhẹ như không (id gravityZone: lướt dọc hình chữ nhật, hất tung, nổ cuối) ·
//   R Áp lực đè nén (crushingPressure: 3 cú nhảy, bất tử suốt chuỗi + afterShield).
// State thêm: wells [{x,y,r,life,maxLife}], whipSquares [{x,y,size,t,windup,dmg}],
//   weightless {x,y,toX,toY,dir,length,width,t,dashTime,id} | null. player.jump / shield / noFire do Core cung cấp.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-gravity.js phải nạp sau core.js');

  var ctx, WE = null, WS = null;                            // state.wells / whipSquares hiện tại
  var wellPool = [], squarePool = [], wlSeq = 0, lastSquare = -1e9;            // wlSeq không reset: id lướt không trùng id cũ còn trên zombie tái dùng
  var seq = { active: false, k: 0, t: 0, id: '' };          // chuỗi nhảy Áp lực đè nén
  var near = [], buf = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }

  // ---------------------------------------------------------------- Vũ khí Roi siêu nhẹ
  // Mỗi phát: ô vuông cạnh `size` quanh con trỏ (kẹp trong `range` quanh người chơi). Tối đa maxActive ô; đầy → không bắn.
  // v14 (Ô phản trọng): Đa nòng → cạnh ô +20%/cấp; Xuyên → +20% sát thương/cấp; hai lần đặt ô cách nhau ≥ minInterval giây.
  function fireWhip(p, wd, st) {
    if (WS.length >= wd.maxActive || ctx.state.time - lastSquare < wd.minInterval) return false;
    lastSquare = ctx.state.time;
    var t = ctx.aimPoint(wd.range);
    var q = squarePool.pop() || { x: 0, y: 0, size: 0, t: 0, windup: 0, dmg: 0 };
    q.x = t.x; q.y = t.y; q.size = wd.size * (1 + 0.2 * (st.multishot - 1)); q.t = 0; q.windup = wd.windup;
    q.dmg = st.damage * wd.damageMul * (1 + 0.2 * st.pierce);
    WS.push(q);
    return true;
  }

  // Viền khép kín (t ≥ windup) → hất tung mọi zombie trong ô + sát thương.
  function updateSquares(dt) {
    var wd = ctx.CFG.weapons.featherWhip;
    for (var i = WS.length - 1; i >= 0; i--) {
      var q = WS[i];
      q.t += dt;
      if (q.t < q.windup) continue;
      var last = WS.pop();
      if (i < WS.length) WS[i] = last;
      squarePool.push(q);
      ctx.zombiesInShape('square', q.x, q.y, 0, q.size / 2, 0, buf);
      for (var k = 0; k < buf.length; k++) {
        ctx.knockUp(buf[k], wd.liftTime);
        ctx.skillDamage(buf[k], q.dmg, 0, 0, 0);
      }
      ctx.spawnParticles(q.x, q.y, ctx.CFG.colors.gravity, 8, 200);
      ctx.state.shake = Math.max(ctx.state.shake, 3);
      ctx.emit('skillExplosion', { kind: 'slam', x: q.x, y: q.y, radius: q.size * 0.7 });
    }
  }

  // ---------------------------------------------------------------- Q Cầu trọng lực
  // Nhả: ném tới hướng con trỏ. Bay: kéo zombie trong pullRadius·scale. Chạm zombie / hết fuse → nổ + tạo giếng.
  function castOrb(slot, def, key, charge) {
    var p = ctx.state.player, u = Math.min(1, charge / def.chargeTime), sc = 1 + (def.maxScale - 1) * u;
    var m = ctx.newShot('gravOrb', slot.id);
    if (!m) return;
    var a = ctx.aimAngleNow();
    m.x = m.prevX = p.x; m.y = m.prevY = p.y;
    m.vx = Math.cos(a) * def.speed; m.vy = Math.sin(a) * def.speed;
    m.scale = sc; m.r = def.radius * sc; m.tx = u; m.t = 0;   // tx = tỉ lệ gồng 0..1, t = tuổi
  }

  function pullToward(x, y, radius, speed, dt, stopAtCenter) {
    var Z = ctx.state.zombies;
    ctx.hash.query(x, y, radius + ctx.maxR + ctx.X.hashPad, near);
    for (var k = 0; k < near.length; k++) {
      var z = Z[near[k]];
      if (z._dead) continue;
      var dx = x - z.x, dy = y - z.y, d2 = dx * dx + dy * dy;
      if (d2 > radius * radius || d2 < 1e-6) continue;
      var d = Math.sqrt(d2), st = stopAtCenter ? Math.min(speed * dt, d) : speed * dt;
      z.x = z.x + dx / d * st; z.y = z.y + dy / d * st;
    }
  }

  function orbShot(m, def, dt) {
    var Z = ctx.state.zombies, boom = false;
    m.t += dt;
    m.x += m.vx * dt; m.y += m.vy * dt;
    if (m.t >= def.fuse) boom = true;
    else {
      pullToward(m.x, m.y, def.pullRadius * m.scale * m.area, def.pullSpeed, dt, true);
      ctx.hash.query(m.x, m.y, m.r + ctx.maxR + ctx.X.hashPad, near);
      for (var k = 0; k < near.length && !boom; k++) {
        var z = Z[near[k]];
        if (z._dead) continue;
        var dx = z.x - m.x, dy = z.y - m.y, rr = z.r + m.r;
        if (dx * dx + dy * dy < rr * rr) boom = true;
      }
    }
    if (!boom) return false;
    var dmg = (def.damage + (def.maxDamage - def.damage) * m.tx) * m.mul, R = def.wellRadius * m.scale * m.area;
    ctx.blast(m.x, m.y, R, dmg, 0, 0, 0);
    if (WE.length < ctx.CFG.pools.wells) {
      var w = wellPool.pop() || { x: 0, y: 0, r: 0, life: 0, maxLife: 0 };
      w.x = m.x; w.y = m.y; w.r = R; w.life = w.maxLife = def.wellTime * m.dur;
      WE.push(w);
    }
    ctx.spawnParticles(m.x, m.y, ctx.CFG.colors.gravity, 22, 260);
    ctx.state.shake = Math.max(ctx.state.shake, 6);
    ctx.emit('skillExplosion', { kind: 'gravity', x: m.x, y: m.y, radius: R });
    return true;
  }

  function updateWells(dt) {
    var def = ctx.CFG.skills.gravityOrb;
    for (var i = WE.length - 1; i >= 0; i--) {
      var w = WE[i];
      w.life -= dt;
      if (w.life <= 0) {
        var last = WE.pop();
        if (i < WE.length) WE[i] = last;
        wellPool.push(w);
        continue;
      }
      pullToward(w.x, w.y, w.r, def.wellPull, dt, true);
    }
  }

  // ---------------------------------------------------------------- E Nhẹ như không (id gravityZone)
  // Hình chữ nhật length × width từ người chơi theo hướng con trỏ (cắt trong sân). Người chơi lướt hết đường trong dashTime
  // (bất tử, không bắn); zombie bị đầu lướt quét qua → hất tung + damage (1 lần). Cuối đường nổ endRadius: đẩy văng + damage.
  function castWeightless(slot, def) {
    var s = ctx.state, p = s.player, h = p.size / 2, a = ctx.aimAngleNow(), c = Math.cos(a), sn = Math.sin(a);
    var L = ctx.area(def.length), tmax = L;
    tmax = Math.max(0, tmax);
    var w = s.weightless || (s.weightless = { x: 0, y: 0, toX: 0, toY: 0, dir: 0, length: 0, width: 0, t: 0, dashTime: 0, id: 0, endR: 0 });
    w.x = p.x; w.y = p.y; w.dir = a; w.length = tmax; w.width = ctx.area(def.width);
    w.toX = p.x + c * tmax; w.toY = p.y + sn * tmax; w.t = 0; w.dashTime = def.dashTime; w.id = ++wlSeq; w.endR = ctx.area(def.endRadius);
    w.dmg = def.damage * ctx.dmgMul(); w.endDmg = def.endDamage * ctx.dmgMul();
    if (p.dashTime > 0) p.dashTime = -1;
    p.shield = Math.max(p.shield, def.dashTime);
  }

  function updateWeightless(dt) {
    var s = ctx.state, w = s.weightless;
    if (!w) return;
    var def = ctx.CFG.skills.gravityZone, p = s.player;
    w.t = Math.min(w.dashTime, w.t + dt);
    var u = w.t / w.dashTime;
    p.x = w.x + (w.toX - w.x) * u; p.y = w.y + (w.toY - w.y) * u; p.vx = 0; p.vy = 0;
    p.shield = Math.max(p.shield, 0.1); p.noFire = Math.max(p.noFire, 0.1);
    var head = w.length * u, c = Math.cos(w.dir), sn = Math.sin(w.dir);
    ctx.zombiesInShape('rect', w.x, w.y, w.dir, w.length, w.width, buf);
    for (var k = 0; k < buf.length; k++) {
      var z = buf[k];
      if (z._wlId === w.id || (z.x - w.x) * c + (z.y - w.y) * sn > head + z.r) continue;   // đầu lướt chưa tới
      z._wlId = w.id;
      ctx.knockUp(z, def.liftTime);
      ctx.skillDamage(z, w.dmg, 0, 0, 0);
    }
    if (w.t < w.dashTime) return;
    ctx.blast(p.x, p.y, w.endR, w.endDmg, 0, 0, def.knockback);
    ctx.spawnParticles(p.x, p.y, ctx.CFG.colors.gravity, 24, 320);
    s.shake = Math.max(s.shake, 8);
    ctx.emit('skillExplosion', { kind: 'gravity', x: p.x, y: p.y, radius: w.endR });
    s.weightless = null;
  }

  // ---------------------------------------------------------------- R Áp lực đè nén
  function nextJump(def) {
    var p = ctx.state.player, t;
    if (!p.channel && !p.jump) {                             // đang vận chiêu khác thì bỏ lượt (không cắt ngang)
      t = ctx.aimPoint(def.maxDistance);
      ctx.startJump(t.x, t.y, def.airTime, seq.k, 'gravity');
    }
    seq.k++;
  }

  function castPressure(slot, def) {
    seq.active = true; seq.k = 0; seq.t = 0; seq.id = slot.id;
    ctx.state.player.shield = Math.max(ctx.state.player.shield, 0.1);
    nextJump(def);
  }

  function updatePressure(dt) {
    var s = ctx.state, p = s.player, def = ctx.CFG.skills.crushingPressure;
    if (p.jump && p.jump.done && p.jump.owner === 'gravity') {   // đáp: damage + đẩy, bán kính tăng 30% mỗi cú
      var idx = p.jump.index, R = ctx.area(def.radius) * Math.pow(def.growth, idx);
      p.jump = null;
      ctx.blast(p.x, p.y, R, def.damage * ctx.dmgMul(), 0, 0, def.knockback);
      ctx.spawnParticles(p.x, p.y, ctx.CFG.colors.gravity, 20 + idx * 6, 300);
      s.shake = Math.max(s.shake, 8 + idx * 4);
      ctx.emit('skillExplosion', { kind: 'slam', x: p.x, y: p.y, radius: R });
    }
    if (!seq.active) return;
    seq.t += dt;
    if (seq.k < def.jumps && seq.t >= seq.k * def.interval) nextJump(def);
    if (seq.k >= def.jumps && !p.jump) {
      seq.active = false;
      p.shield = Math.max(p.shield, def.afterShield);        // hết chiêu: thêm bất tử afterShield giây
    } else {
      p.noFire = Math.max(p.noFire, 0.1);                    // giữa các cú: đi lại được nhưng không bắn
      p.shield = Math.max(p.shield, 0.1);                    // bất tử suốt chuỗi
    }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(WE, wellPool); recycle(WS, squarePool);
      s.wells = WE = []; s.whipSquares = WS = []; s.weightless = null;
      seq.active = false; seq.k = 0; seq.t = 0; lastSquare = -1e9;
    },
    update: function (dt) { updateSquares(dt); updateWells(dt); updateWeightless(dt); updatePressure(dt); },
    casters: { gravityOrb: castOrb, gravityZone: castWeightless, crushingPressure: castPressure },
    shots: { gravOrb: orbShot },
    weapons: { featherWhip: fireWhip }
  });
})(window.Game);
