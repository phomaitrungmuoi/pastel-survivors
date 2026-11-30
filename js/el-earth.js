window.Game = window.Game || {};

// el-earth.js — hệ Đất (SPEC §13.5). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Cục gạch: đạn orb thường, các chỉ số riêng (fireRateMul, damageMul, bulletScale, speedMul) do Core áp dụng.
//   Q Ép đá (crushingWalls): 2 tường ép vào con trỏ, gom zombie · E Tảng đá (boulder): ném vòng cung · R Trụ đất (earthPillars).
// State thêm: earthWalls [{x,y,dir,length,offset,t,closeTime,phase}], pillars [{x,y,r,t,warn,life,maxLife}].
// Vật cản: tường đang ép và trụ đã trồi là vật cản (Core.blocksAt) — zombie bị đẩy ra khỏi chúng.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-earth.js phải nạp sau core.js');

  var ctx;
  var EW = null, PL = null;                          // state.earthWalls / state.pillars hiện tại
  var wallPool = [], pillarPool = [], crushSeq = 0;  // crushSeq không reset (xem windRings): id không trùng id cũ trên zombie tái dùng
  var near = [], cand = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }

  // ---------------------------------------------------------------- Q Ép đá
  // Một phần tử = CẢ HAI tường: nằm dọc dir (người chơi → con trỏ), đối xứng qua tâm (x,y) = con trỏ, mỗi tường ở bên v = ±offset.
  // closing: offset trượt từ startOffset về thickness/2 (chạm nhau) trong closeTime; sau đó crumble rồi xoá. t chạy suốt.
  function castCrush(slot, def) {
    if (EW.length >= 4) return;
    var p = ctx.state.player, t = ctx.aimPoint(1e9);
    var w = wallPool.pop() || { x: 0, y: 0, dir: 0, length: 0, offset: 0, t: 0, closeTime: 0, phase: 'closing',
                                id: 0, startOff: 0, thick: 0, dmg: 0, crumbleTime: 0 };
    w.x = t.x; w.y = t.y; w.dir = Math.atan2(t.y - p.y, t.x - p.x); w.length = ctx.area(def.length);
    w.startOff = ctx.area(def.startOffset); w.offset = w.startOff; w.thick = ctx.area(def.thickness);
    w.t = 0; w.closeTime = def.closeTime; w.crumbleTime = def.crumbleTime; w.phase = 'closing';
    w.id = ++crushSeq; w.dmg = def.damage * ctx.dmgMul();
    EW.push(w);
  }

  function updateCrush(dt) {
    for (var i = EW.length - 1; i >= 0; i--) {
      var w = EW[i];
      w.t += dt;
      if (w.phase === 'closing') {
        var u = Math.min(1, w.t / w.closeTime);
        w.offset = w.startOff + (w.thick / 2 - w.startOff) * u;
        if (w.t >= w.closeTime) {                               // khép xong → vỡ vụn
          w.phase = 'crumble';
          ctx.spawnParticles(w.x, w.y, ctx.CFG.colors.earth, 22, 240);
          ctx.state.shake = Math.max(ctx.state.shake, 6);
          ctx.emit('skillExplosion', { kind: 'crush', x: w.x, y: w.y, radius: w.length / 2 });
        }
      } else if (w.t >= w.closeTime + w.crumbleTime) {
        var last = EW.pop();
        if (i < EW.length) EW[i] = last;
        wallPool.push(w);
      }
    }
  }

  // Tường (hình chữ nhật) vs vòng tròn (x,y,r) trong toạ độ tường. Trả về số tường (0/1/2) đang chồng; kết quả đẩy ra ở out.
  var push = { x: 0, y: 0, hit: false };
  function slabPush(w, px, py, r) {
    var c = Math.cos(w.dir), s = Math.sin(w.dir), dx = px - w.x, dy = py - w.y;
    var u = dx * c + dy * s, v = -dx * s + dy * c, hl = w.length / 2, ht = w.thick / 2, hit = false;
    for (var sg = 1; sg >= -1; sg -= 2) {
      var vc = sg * w.offset, qu = u < -hl ? -hl : u > hl ? hl : u, lo = vc - ht, hi = vc + ht;
      var qv = v < lo ? lo : v > hi ? hi : v, du = u - qu, dv = v - qv, d2 = du * du + dv * dv, nu, nv;
      if (d2 >= r * r && d2 > 0) continue;
      hit = true;
      if (d2 === 0) {                                           // tâm trong tường: đẩy về phía khe giữa (mặt trong)
        nu = u; nv = vc - sg * ht - sg * (r + 0.5);
      } else {
        var d = Math.sqrt(d2);
        nu = qu + du / d * (r + 0.5); nv = qv + dv / d * (r + 0.5);
      }
      u = nu; v = nv;
    }
    push.hit = hit;
    push.x = w.x + u * c - v * s; push.y = w.y + u * s + v * c;
    return push;
  }

  // Zombie bị tường đang ép đẩy/gom về tâm; chạm lần đầu nhận damage (1 lần / zombie / lần ép).
  function collideCrush() {
    var Z = ctx.state.zombies;
    for (var i = 0; i < EW.length; i++) {
      var w = EW[i];
      if (w.phase !== 'closing') continue;
      ctx.hash.query(w.x, w.y, w.length / 2 + w.startOff + w.thick + ctx.maxR + ctx.X.hashPad, near);
      for (var k = 0; k < near.length; k++) {
        var z = Z[near[k]];
        if (z._dead) continue;
        var q = slabPush(w, z.x, z.y, z.r);
        if (!q.hit) continue;
        z.x = q.x; z.y = q.y;
        if (z._crushId !== w.id) { z._crushId = w.id; ctx.skillDamage(z, w.dmg, 0, 0, 0); }
      }
    }
  }

  function blocksCrush(x, y, r) {
    for (var i = 0; i < EW.length; i++) {
      if (EW[i].phase !== 'closing') continue;
      var q = slabPush(EW[i], x, y, r);
      if (q.hit) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- E Tảng đá
  // Bay vòng cung tới con trỏ (kẹp range) trong flightTime; x,y = vị trí MẶT ĐẤT (Render tự vẽ độ cao theo t/flightTime).
  function castBoulder(slot, def) {
    var p = ctx.state.player, t = ctx.aimPoint(def.range), m = ctx.newShot('boulder', slot.id);
    if (!m) return;
    m.x = m.prevX = m.sx = p.x; m.y = m.prevY = m.sy = p.y;
    m.tx = t.x; m.ty = t.y; m.t = 0; m.flightTime = def.flightTime; m.r = 12;
  }

  function boulderShot(m, def, dt) {
    m.t += dt;
    var u = Math.min(1, m.t / m.flightTime);
    m.x = m.sx + (m.tx - m.sx) * u; m.y = m.sy + (m.ty - m.sy) * u;
    if (m.t < m.flightTime) return false;
    var R = def.radius * m.area;
    ctx.blast(m.tx, m.ty, R, def.damage * m.mul, 0, 0, ctx.X.blastKnock);   // chạm đất
    ctx.spawnParticles(m.tx, m.ty, ctx.CFG.colors.earth, 26, 260);
    ctx.state.shake = Math.max(ctx.state.shake, 7);
    ctx.emit('skillExplosion', { kind: 'boulder', x: m.tx, y: m.ty, radius: R });
    return true;
  }

  // ---------------------------------------------------------------- R Trụ đất
  // Chọn tối đa `count` zombie trong khung nhìn (ưu tiên máu cao; các trụ cách nhau ≥ minSpacing). Báo trước `warn` rồi
  // trụ trồi: damage + choáng trong radius, tồn tại `duration` giây (life đếm lùi từ lúc trồi) và là vật cản.
  function castPillars(slot, def) {
    var s = ctx.state, Z = s.zombies, V = ctx.CFG.view, cam = s.camera, mul = ctx.dmgMul(), n = 0, i, j;
    for (i = 0; i < Z.length; i++) {
      var z = Z[i];
      if (!z._dead && Math.abs(z.x - cam.x) <= V.w / 2 && Math.abs(z.y - cam.y) <= V.h / 2) cand[n++] = z;
    }
    cand.length = n;
    cand.sort(function (a, b) { return b.hp - a.hp || a.id - b.id; });   // máu cao trước; id làm khoá phụ để tất định
    var made = 0, base = PL.length, spacing = ctx.area(def.minSpacing);
    for (i = 0; i < n && made < def.count && PL.length < ctx.CFG.pools.pillars; i++) {
      var ok = true;
      for (j = base; j < PL.length; j++) {
        var dx = PL[j].x - cand[i].x, dy = PL[j].y - cand[i].y;
        if (dx * dx + dy * dy < spacing * spacing) { ok = false; break; }
      }
      if (!ok) continue;
      var pl = pillarPool.pop() || { x: 0, y: 0, r: 0, t: 0, warn: 0, life: 0, maxLife: 0, up: false, mul: 1 };
      pl.x = cand[i].x; pl.y = cand[i].y; pl.r = ctx.area(def.radius); pl.t = 0; pl.warn = def.warn;
      pl.life = pl.maxLife = ctx.dur(def.duration); pl.up = false; pl.mul = mul;
      PL.push(pl); made++;
    }
    cand.length = 0;
  }

  function erupt(pl, def) {
    var Z = ctx.state.zombies;
    ctx.hash.query(pl.x, pl.y, pl.r + ctx.maxR + ctx.X.hashPad, near);
    for (var k = 0; k < near.length; k++) {
      var z = Z[near[k]];
      if (z._dead) continue;
      var dx = z.x - pl.x, dy = z.y - pl.y, rr = pl.r + z.r;
      if (dx * dx + dy * dy > rr * rr) continue;
      ctx.applyStun(z, def.stun);
      ctx.skillDamage(z, def.damage * pl.mul, 0, 0, 0);
    }
    ctx.spawnParticles(pl.x, pl.y, ctx.CFG.colors.earth, 14, 200);
    ctx.state.shake = Math.max(ctx.state.shake, 4);
    ctx.emit('skillExplosion', { kind: 'pillar', x: pl.x, y: pl.y, radius: pl.r });
  }

  function updatePillars(dt) {
    if (!PL.length) return;
    var def = ctx.CFG.skills.earthPillars;
    for (var i = PL.length - 1; i >= 0; i--) {
      var pl = PL[i];
      pl.t += dt;
      if (!pl.up) {
        if (pl.t >= pl.warn) { pl.up = true; erupt(pl, def); }
        continue;
      }
      pl.life -= dt;
      if (pl.life <= 0) {
        var last = PL.pop();
        if (i < PL.length) PL[i] = last;
        pillarPool.push(pl);
      }
    }
  }

  // Zombie không đi xuyên trụ: đẩy ra mặt ngoài theo phương xuyên tâm.
  function collidePillars() {
    var Z = ctx.state.zombies;
    for (var i = 0; i < PL.length; i++) {
      var pl = PL[i];
      if (!pl.up) continue;
      ctx.hash.query(pl.x, pl.y, pl.r + ctx.maxR + ctx.X.hashPad, near);
      for (var k = 0; k < near.length; k++) {
        var z = Z[near[k]];
        if (z._dead) continue;
        var dx = z.x - pl.x, dy = z.y - pl.y, rr = pl.r + z.r, d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr) continue;
        var d = Math.sqrt(d2), nx = d > 1e-6 ? dx / d : 1, ny = d > 1e-6 ? dy / d : 0;
        z.x = pl.x + nx * (rr + 0.5); z.y = pl.y + ny * (rr + 0.5);
      }
    }
  }

  function blocksPillars(x, y, r) {
    for (var i = 0; i < PL.length; i++) {
      if (!PL[i].up) continue;
      var dx = x - PL[i].x, dy = y - PL[i].y, rr = PL[i].r + r;
      if (dx * dx + dy * dy <= rr * rr) return true;
    }
    return false;
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(EW, wallPool); recycle(PL, pillarPool);
      s.earthWalls = EW = []; s.pillars = PL = [];
    },
    update: function (dt) { updateCrush(dt); updatePillars(dt); },
    collide: function () { collideCrush(); collidePillars(); },
    blocks: function (x, y, r) { return blocksCrush(x, y, r) || blocksPillars(x, y, r); },
    casters: { crushingWalls: castCrush, boulder: castBoulder, earthPillars: castPillars },
    shots: { boulder: boulderShot }
  });
})(window.Game);
