window.Game = window.Game || {};

// el-tech.js — hệ Công nghệ (SPEC §24.7). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Súng công nghệ (techGun): tia laze từ người chơi theo con trỏ, dài range, rộng width (config), tồn tại life giây;
//   gây sát thương theo tick (tổng ≈ totalMul × sát thương phát). Chu kỳ theo fireRateMul.
//   v19 (SPEC §25.2): sóng đẩy đọc speed/flyTime từ config.
//   Q Sóng đẩy (pushRings): 3 vòng bay ra hình nón ±spreadDeg; vòng trúng zombie → sát thương + đẩy lùi (mỗi vòng 1 lần/zombie).
//   E Khối hút (gravCube): ném khối tới con trỏ; rơi xuống kéo zombie trong pullRadius pullTime giây rồi nổ.
//   R Pháo đài (techTurrets): count tháp pháo xếp quanh người chơi (cố định tại chỗ tung) duration giây; mỗi interval bắn cầu năng lượng
//   vào zombie gần nhất trong range, nổ blastRadius. Tháp i lệch stagger giây.
// State thêm (Render đọc):
//   techBeams [{x,y,angle,length,width,t,life,tickT,tick,dmgTick}]
//   pushRings [{x,y,prevX,prevY,vx,vy,t,life,r,id,dmg,knock}]
//   gravCubes [{x,y,prevX,prevY,fromX,fromY,toX,toY,t,flight,phase:'fly'|'pull',pullT,pullTime,pullR,pull,blastR,dmg,knock}]
//   turrets [{x,y,prevX,prevY,angle,age,life,next,interval,range,blastR,dmg}]
// Kind skillExplosion: 'gravCube' · 'turret'. Sóng đẩy không phát skillExplosion (Render vẽ từ state pushRings).
// Vẽ tức thời qua ctx.emitShape (rect).
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-tech.js phải nạp sau core.js');

  var ctx;
  var BEAM_MAX = 6, RING_MAX = 12, CUBE_MAX = 3, TURRET_MAX = 10;
  // Số liệu đọc từ def/wd (config.js); fallback = số v19 phòng khi thiếu khoá.
  function num(v, fb) { return typeof v === 'number' && isFinite(v) ? v : fb; }
  var ringSeq = 0;
  var buf = [];

  function removeAt(arr, i) {
    var last = arr.pop();
    if (i < arr.length) arr[i] = last;
  }

  function prevAll(list) {
    if (!list) return;
    for (var i = 0; i < list.length; i++) { list[i].prevX = list[i].x; list[i].prevY = list[i].y; }
  }

  // Lưu vị trí trước khi update (Core gọi savePrev trước mỗi update) để Render nội suy.
  function savePrev(s) {
    prevAll(s.pushRings);
    prevAll(s.gravCubes);
    prevAll(s.turrets);
  }

  // ---------------------------------------------------------------- Vũ khí Súng công nghệ
  // v22 (mục 24): mỗi cấp nâng cấp vũ khí (fireRate/damage/pierce/multishot) cộng 5% sát thương súng công nghệ.
  var WEAPON_UPGRADES = ['fireRate', 'damage', 'pierce', 'multishot'];
  function upgradeLevels(p) {
    var u = p.upgrades || {}, n = 0;
    for (var i = 0; i < WEAPON_UPGRADES.length; i++) n += u[WEAPON_UPGRADES[i]] || 0;
    return n;
  }

  // v22 (mục 24): gồng (giữ chuột trái) → độ rộng tia tăng tới chargeWidthMul lần khi đạt maxHold giây (tối đa 2s).
  function fireGun(p, wd, st, charge) {
    var s = ctx.state;
    if (s.techBeams.length >= BEAM_MAX) return false;
    var a = ctx.aimAngleNow(), total = st.damage * wd.damageMul * wd.totalMul * (1 + num(wd.upgradeDmg, 0.05) * upgradeLevels(p));
    var hold = num(wd.maxHold, 2), grow = num(wd.chargeWidthMul, 2);
    var f = Math.min(1, (charge || 0) / hold), width = num(wd.width, 24) * (1 + grow * f);
    s.techBeams.push({
      x: p.x, y: p.y, angle: a, length: wd.range, width: width, t: 0, life: wd.life,
      tick: wd.tick, tickT: wd.tick, dmgTick: total * wd.tick / wd.life
    });
    ctx.emitShape('rect', p.x, p.y, a, 'tech', wd.life, { length: wd.range, width: width });
    return true;
  }

  // Tia tồn tại life giây, gây dmgTick mỗi tick (tổng = total).
  function updateBeams(dt) {
    var list = ctx.state.techBeams;
    for (var i = list.length - 1; i >= 0; i--) {
      var b = list[i];
      b.t += dt;
      if (b.t >= b.life) { removeAt(list, i); continue; }
      b.tickT -= dt;
      if (b.tickT > 0) continue;
      b.tickT += b.tick;
      ctx.zombiesInShape('rect', b.x, b.y, b.angle, b.length, b.width, buf);
      for (var k = 0; k < buf.length; k++) ctx.skillDamage(buf[k], b.dmgTick, b.x, b.y, 0);
    }
  }

  // ---------------------------------------------------------------- Q Sóng đẩy
  function castRings(slot, def) {
    var s = ctx.state, p = s.player, a = ctx.aimAngleNow(), n = def.rings;
    var spread = def.spreadDeg * Math.PI / 180, half = (n - 1) / 2, speed = num(def.speed, 350);
    var life = ctx.dur(num(def.flyTime, 2.2)), r = ctx.area(def.radius), dmg = def.damage * ctx.dmgMul();
    for (var i = 0; i < n && s.pushRings.length < RING_MAX; i++) {
      var ang = a + (half > 0 ? (i - half) * spread / half : 0);   // ±spreadDeg ở hai mép
      s.pushRings.push({
        x: p.x, y: p.y, prevX: p.x, prevY: p.y,
        vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
        t: 0, life: life, r: r, id: ++ringSeq, dmg: dmg, knock: def.knockback
      });
    }
  }

  // Vòng bay thẳng; zombie chạm vòng (mỗi vòng một lần) bị sát thương + đẩy lùi theo tâm vòng.
  function updateRings(dt) {
    var list = ctx.state.pushRings;
    for (var i = list.length - 1; i >= 0; i--) {
      var rg = list[i];
      rg.x += rg.vx * dt; rg.y += rg.vy * dt; rg.t += dt;
      if (rg.t >= rg.life) { removeAt(list, i); continue; }
      ctx.zombiesInCircle(rg.x, rg.y, rg.r, buf);
      for (var k = 0; k < buf.length; k++) {
        var z = buf[k];
        if (z._dead) continue;
        z.x += rg.vx * dt; z.y += rg.vy * dt;                 // v22 (mục 16): sóng đẩy zombie đi theo sóng
        if (z._prId === rg.id) continue;
        z._prId = rg.id;
        ctx.skillDamage(z, rg.dmg, rg.x, rg.y, rg.knock);
        ctx.emit('pushHit', { x: z.x, y: z.y, a: Math.atan2(rg.vy, rg.vx) });
        ctx.state.shake = Math.max(ctx.state.shake || 0, 3);
      }
    }
  }

  // ---------------------------------------------------------------- E Khối hút
  function castCube(slot, def) {
    var s = ctx.state, p = s.player;
    if (s.gravCubes.length >= CUBE_MAX) return;
    var c = ctx.aimPoint(def.range), px = p.x, py = p.y, tx = c.x, ty = c.y;   // aimPoint trả về object dùng chung: đọc ngay
    s.gravCubes.push({
      x: px, y: py, prevX: px, prevY: py, fromX: px, fromY: py, toX: tx, toY: ty,
      t: 0, flight: def.flyTime, phase: 'fly', pullT: 0, pullTime: ctx.dur(def.pullTime),
      pullR: ctx.area(def.pullRadius), pull: def.pull, blastR: ctx.area(def.blastRadius),
      dmg: def.damage * ctx.dmgMul(), knock: def.knockback
    });
  }

  // Kéo zombie trong r về tâm với tốc độ speed (không vượt qua tâm), giữ trong sân.
  function pullToward(x, y, r, speed, dt) {
    ctx.zombiesInCircle(x, y, r, buf);
    for (var k = 0; k < buf.length; k++) {
      var z = buf[k], dx = x - z.x, dy = y - z.y, d = Math.hypot(dx, dy);
      if (d < 1e-6) continue;
      var step = Math.min(speed * dt, d);
      z.x += dx / d * step; z.y += dy / d * step;      // v21: bản đồ vô tận, không kẹp theo world
    }
  }

  function updateCubes(dt) {
    var list = ctx.state.gravCubes;
    for (var i = list.length - 1; i >= 0; i--) {
      var g = list[i];
      if (g.phase === 'fly') {
        g.t += dt;
        var u = Math.min(1, g.t / g.flight);
        g.x = g.fromX + (g.toX - g.fromX) * u; g.y = g.fromY + (g.toY - g.fromY) * u;
        if (g.t < g.flight) continue;
        g.phase = 'pull'; g.x = g.toX; g.y = g.toY;
      }
      g.pullT += dt;
      pullToward(g.x, g.y, g.pullR, g.pull, dt);
      if (g.pullT < g.pullTime) continue;
      ctx.blast(g.x, g.y, g.blastR, g.dmg, 0, 0, g.knock);
      ctx.spawnParticles(g.x, g.y, ctx.CFG.colors.tech, 18, 280);
      ctx.emit('skillExplosion', { kind: 'gravCube', x: g.x, y: g.y, radius: g.blastR });
      removeAt(list, i);
    }
  }

  // ---------------------------------------------------------------- R Pháo đài
  function castTurrets(slot, def) {
    var s = ctx.state, p = s.player;
    if (s.turrets.length) return;                              // một nhóm tháp một lúc
    var n = Math.min(def.count, TURRET_MAX), R = ctx.area(def.ringRadius), life = ctx.dur(def.duration), dmg = def.damage * ctx.dmgMul();
    for (var i = 0; i < n; i++) {
      var ang = -Math.PI / 2 + i * 2 * Math.PI / n;             // ngũ giác: tháp 0 ở đỉnh trên
      var x = p.x + Math.cos(ang) * R, y = p.y + Math.sin(ang) * R;
      s.turrets.push({
        x: x, y: y, prevX: x, prevY: y, angle: ang, age: 0, life: life,
        next: i * def.stagger, interval: def.interval, range: def.range, blastR: ctx.area(def.blastRadius), dmg: dmg
      });
    }
  }

  function fireTurret(T) {
    var z = ctx.nearestZombie(T.x, T.y, T.range, null);
    if (!z) return;
    var tx = z.x, ty = z.y;                                     // copy trước blast (zombie có thể chết)
    ctx.addBolt(T.x, T.y, tx, ty, ctx.dur(0.15), 3, 'plasma');
    ctx.blast(tx, ty, T.blastR, T.dmg, 0, 0, 0);
    ctx.emit('skillExplosion', { kind: 'turret', x: tx, y: ty, radius: T.blastR });
  }

  function updateTurrets(dt) {
    var list = ctx.state.turrets;
    for (var i = list.length - 1; i >= 0; i--) {
      var T = list[i];
      T.age += dt;
      if (T.age >= T.life) { removeAt(list, i); continue; }
      while (T.age >= T.next) { fireTurret(T); T.next += T.interval; }
    }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      s.techBeams = []; s.pushRings = []; s.gravCubes = []; s.turrets = [];
    },
    savePrev: savePrev,
    update: function (dt) {
      updateBeams(dt); updateRings(dt); updateCubes(dt); updateTurrets(dt);
    },
    casters: { pushRings: castRings, gravCube: castCube, techTurrets: castTurrets },
    weapons: { techGun: fireGun }
  });
})(window.Game);
