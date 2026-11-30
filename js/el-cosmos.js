window.Game = window.Game || {};

// el-cosmos.js — hệ Vũ trụ (Epic, v22 dòng 65–69 yêu cầu). Nạp SAU el-slime.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Hành tinh (planetToss): mỗi lần bắn ném ngẫu nhiên 1 trong 7 hành tinh; trúng/hết tầm thì nổ (aoe; Mộc = jupiterAoe).
//     Thuỷ tinh (Mercury): chậm · Hoả tinh (Mars): cháy · Mộc (Jupiter): hất tung + aoe lớn · Thổ (Saturn): đẩy lùi
//     Kim tinh (Venus): độc · Trái Đất (Earth): sát thương thường · Thiên Vương (Uranus): choáng ngắn.
//   Q Nhảy đối xứng (cosmicLeap): nhảy tới điểm đối xứng của người chơi qua con trỏ (kẹp maxDist); tại con trỏ nổ `booms` vụ nổ.
//   E Mưa thiên thạch (meteorShower): count hố ngẫu nhiên quanh người chơi (spread); sau delay giây thiên thạch rơi: sát thương + choáng.
//   R Siêu tân tinh (supernova): vòng radius quanh con trỏ hút zombie vào lõi (pullSpeed) trong fuse giây rồi nổ + sóng shockRadius.
// State: cosmosShots [{x,y,prevX,prevY,dx,dy,speed,travel,traveled,type,r,dmg,aoe}], cosmosHoles [{x,y,t,delay,r,dmg,stun}],
//   cosmosNova {x,y,prevX,prevY,r,t,fuse,pull,dmg,shockR,shockDmg} | null.
// Kind skillExplosion: 'cosmicBoom' · 'meteorHole' · 'supernova'.
// Số tự thêm (không có trong config): Venus độc 6/s 3s; Uranus choáng 0.6s; Mercury chậm 0.4 trong 2s; Mars cháy 10/s 3s;
//   Saturn đẩy lùi 380; Jupiter hất 520; sóng Q booms dùng radius Q. Báo Dev nếu muốn đưa vào config.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-cosmos.js phải nạp sau core.js');

  var ctx;
  var PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus'];
  var SHOT_MAX = 24, HOLE_MAX = 16;
  var VENUS_DPS = 6, VENUS_T = 3, STUN_T = 0.6, MERCURY_SLOW = 0.4, MERCURY_T = 2;
  var MARS_BURN = 10, MARS_BURN_T = 3, SATURN_KNOCK = 380, JUPITER_KNOCK = 520;
  var buf = [];

  function num(v, fb) { return typeof v === 'number' && isFinite(v) ? v : fb; }
  function removeAt(arr, i) { var last = arr.pop(); if (i < arr.length) arr[i] = last; }

  // Kéo mọi zombie trong r về tâm (không vượt tâm).
  function pullAll(cx, cy, r, step) {
    ctx.zombiesInCircle(cx, cy, r, buf);
    for (var i = 0; i < buf.length; i++) {
      var z = buf[i], dx = cx - z.x, dy = cy - z.y, d = Math.hypot(dx, dy);
      if (d < 1e-6) continue;
      var m = Math.min(step, d); z.x += dx / d * m; z.y += dy / d * m;
    }
  }

  // ---------------------------------------------------------------- Vũ khí Hành tinh
  function fireToss(p, wd, st) {
    var s = ctx.state, aim = ctx.aimPoint(num(wd.range, 640)), dx = aim.x - p.x, dy = aim.y - p.y, d = Math.hypot(dx, dy) || 1;
    if (s.cosmosShots.length >= SHOT_MAX) return false;
    var kind = PLANETS[Math.floor(ctx.rnd() * PLANETS.length)];
    s.cosmosShots.push({
      x: p.x, y: p.y, prevX: p.x, prevY: p.y, dx: dx / d, dy: dy / d, speed: num(wd.speed, 560), travel: num(wd.range, 640),
      traveled: 0, r: num(wd.radius, 12), type: kind, dmg: st.damage * num(wd.damageMul, 1.5),
      aoe: ctx.area(kind === 'jupiter' ? num(wd.jupiterAoe, 130) : num(wd.aoe, 70))
    });
    return true;
  }

  function explodeShot(S) {
    var z, i;
    ctx.blast(S.x, S.y, S.aoe, S.dmg, 0, 0, S.type === 'jupiter' ? JUPITER_KNOCK : (S.type === 'saturn' ? -SATURN_KNOCK : 0));
    ctx.zombiesInCircle(S.x, S.y, S.aoe, buf);
    for (i = 0; i < buf.length; i++) {
      z = buf[i];
      if (z._dead) continue;
      if (S.type === 'mercury') ctx.applySlow(z, MERCURY_SLOW, MERCURY_T);
      else if (S.type === 'mars') ctx.applyBurn(z, MARS_BURN, MARS_BURN_T);
      else if (S.type === 'venus') ctx.dot(z, VENUS_DPS * VENUS_T);
      else if (S.type === 'uranus') ctx.applyStun(z, STUN_T);
    }
    ctx.emit('skillExplosion', { kind: 'cosmicBoom', x: S.x, y: S.y, radius: S.aoe, planet: S.type });
  }

  function updateShots(dt) {
    var list = ctx.state.cosmosShots, i, S, step, hit, k;
    for (i = list.length - 1; i >= 0; i--) {
      S = list[i];
      S.prevX = S.x; S.prevY = S.y;
      step = S.speed * dt; S.x += S.dx * step; S.y += S.dy * step; S.traveled += step;
      ctx.zombiesInCircle(S.x, S.y, S.r, buf);
      hit = false;
      for (k = 0; k < buf.length && !hit; k++) if (!buf[k]._dead) hit = true;
      if (hit || S.traveled >= S.travel) { explodeShot(S); removeAt(list, i); }
    }
  }

  // ---------------------------------------------------------------- Q Nhảy đối xứng
  function castLeap(slot, def) {
    var s = ctx.state, p = s.player, aim = ctx.aimPoint(num(def.maxDist, 600)), r = ctx.area(num(def.radius, 110)), mul = ctx.dmgMul(), i;
    var bx = aim.x, by = aim.y;                                // copy trước: aimPoint dùng chung object
    var sx = 2 * bx - p.x, sy = 2 * by - p.y, dx = sx - p.x, dy = sy - p.y, d = Math.hypot(dx, dy) || 1;
    var cap = num(def.maxDist, 600) * 2;
    if (d > cap) { sx = p.x + dx / d * cap; sy = p.y + dy / d * cap; }
    ctx.startJump(sx, sy, num(def.airTime, 0.5), 0, 'cosmos');
    for (i = 0; i < num(def.booms, 3); i++) {                 // 3 vụ nổ tại con trỏ
      ctx.blast(bx, by, r, num(def.damage, 50) * mul, 0, 0, 0);
      ctx.emit('skillExplosion', { kind: 'cosmicBoom', x: bx, y: by, radius: r, planet: 'leap' });
    }
  }

  // ---------------------------------------------------------------- E Mưa thiên thạch
  function castMeteor(slot, def) {
    var s = ctx.state, p = s.player, mul = ctx.dmgMul(), i, a, d;
    for (i = 0; i < num(def.count, 5) && s.cosmosHoles.length < HOLE_MAX; i++) {
      a = ctx.rnd() * Math.PI * 2; d = Math.sqrt(ctx.rnd()) * ctx.area(num(def.spread, 520));   // rải đều trong đĩa (không dồn về tâm)
      s.cosmosHoles.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, t: 0, delay: num(def.delay, 1),
        r: ctx.area(num(def.radius, 100)), dmg: num(def.damage, 70) * mul, stun: num(def.stun, 1.2) });
    }
  }

  function updateHoles(dt) {
    var list = ctx.state.cosmosHoles, i, H, k, z;
    for (i = list.length - 1; i >= 0; i--) {
      H = list[i];
      H.t += dt;
      if (H.t < H.delay) continue;
      ctx.blast(H.x, H.y, H.r, H.dmg, 0, 0, 0);
      ctx.zombiesInCircle(H.x, H.y, H.r, buf);
      for (k = 0; k < buf.length; k++) { z = buf[k]; if (!z._dead) ctx.applyStun(z, H.stun); }
      ctx.emit('skillExplosion', { kind: 'meteorHole', x: H.x, y: H.y, radius: H.r });
      removeAt(list, i);
    }
  }

  // ---------------------------------------------------------------- R Siêu tân tinh
  function castNova(slot, def) {
    var s = ctx.state, aim = ctx.aimPoint(num(def.range, 600));
    if (s.cosmosNova) return;
    s.cosmosNova = { x: aim.x, y: aim.y, prevX: aim.x, prevY: aim.y, r: ctx.area(num(def.radius, 300)), t: 0,
      fuse: ctx.dur(num(def.fuse, 3)), pull: num(def.pullSpeed, 260), dmg: num(def.damage, 260) * ctx.dmgMul(),
      shockR: ctx.area(num(def.shockRadius, 520)), shockDmg: num(def.shockDamage, 90) * ctx.dmgMul() };
  }

  function updateNova(dt) {
    var s = ctx.state, N = s.cosmosNova, z, k;
    if (!N) return;
    N.t += dt;
    pullAll(N.x, N.y, N.r, N.pull * dt);                      // hút zombie vào lõi
    if (N.t < N.fuse) return;
    ctx.blast(N.x, N.y, N.r, N.dmg, 0, 0, 0);
    ctx.zombiesInCircle(N.x, N.y, N.shockR, buf);            // sóng xung kích: zombie ngoài vùng nổ
    for (k = 0; k < buf.length; k++) { z = buf[k]; if (!z._dead && Math.hypot(z.x - N.x, z.y - N.y) > N.r) ctx.skillDamage(z, N.shockDmg, N.x, N.y, 0); }
    ctx.state.shake = Math.max(ctx.state.shake, 10);
    ctx.emit('skillExplosion', { kind: 'supernova', x: N.x, y: N.y, radius: N.r });
    s.cosmosNova = null;
  }

  function savePrev(s) {
    var i, L = s.cosmosShots || [];
    for (i = 0; i < L.length; i++) { L[i].prevX = L[i].x; L[i].prevY = L[i].y; }
    if (s.cosmosNova) { s.cosmosNova.prevX = s.cosmosNova.x; s.cosmosNova.prevY = s.cosmosNova.y; }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      s.cosmosShots = []; s.cosmosHoles = []; s.cosmosNova = null;
    },
    savePrev: savePrev,
    update: function (dt) {
      var pj = ctx.state.player.jump;
      if (pj && pj.done && pj.owner === 'cosmos') ctx.state.player.jump = null;   // hết nhảy phải trả quyền điều khiển (không thì bất tử + không bắn/skill mãi)
      updateShots(dt); updateHoles(dt); updateNova(dt);
    },
    casters: { cosmicLeap: castLeap, meteorShower: castMeteor, supernova: castNova },
    weapons: { planetToss: fireToss }
  });
})(window.Game);
