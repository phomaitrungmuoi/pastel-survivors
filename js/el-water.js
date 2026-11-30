window.Game = window.Game || {};

// el-water.js — hệ Nước (SPEC §11). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Cầu nước: đạn orb thường (làm chậm do Core áp qua weapons.waterball.slow) — không cần code ở đây.
//   Q Xoáy nước (waterVortex) · E Tường nước (waterWall: vật cản + đẩy) · R Vòi rồng (waterSpout: vận chiêu rồi giáng, để lại vũng).
// State thêm: vortexes, walls [{x,y,prevX,prevY,dir,...}], puddles [{x,y,r,life,maxLife,slow}].
// Vật cản: tường nước là vật cản cho zombie (collide) và cho Core.blocksAt (blocks).
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-water.js phải nạp sau core.js');

  var ctx;
  var VX = null, WL = null, PD = null;              // state.vortexes / walls / puddles hiện tại
  var vortexPool = [], wallPool = [], puddlePool = [], wallSeq = 0;   // wallSeq không reset (xem novaSeq)
  var near = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }

  // Q Xoáy nước: closing (vòng khép dần, chưa gây gì) → khép xong: damage + 'vortex' → pulling: kéo zombie về tâm.
  function castVortex(slot, def) {
    if (VX.length >= ctx.X.maxVortexes) return;
    var t = ctx.aimPoint(def.range);
    var v = vortexPool.pop() || { x: 0, y: 0, r: 0, t: 0, closeTime: 0, pullTime: 0, phase: 'closing', dmg: 0, pull: 0 };
    v.x = t.x; v.y = t.y; v.r = ctx.area(def.radius); v.t = 0; v.closeTime = def.closeTime; v.pullTime = ctx.dur(def.pullTime);
    v.phase = 'closing'; v.dmg = def.damage * ctx.dmgMul(); v.pull = def.pullSpeed;
    VX.push(v);
  }

  function updateVortexes(dt) {
    var reach = ctx.maxR + ctx.X.hashPad;
    for (var i = VX.length - 1; i >= 0; i--) {
      var v = VX[i];
      v.t += dt;
      if (v.phase === 'closing') {
        if (v.t < v.closeTime) continue;
        v.phase = 'pulling'; v.t = 0;
        ctx.blast(v.x, v.y, v.r, v.dmg, 0, 0, 0);
        ctx.state.shake = Math.max(ctx.state.shake, ctx.X.vortexShake);
        ctx.emit('skillExplosion', { x: v.x, y: v.y, radius: v.r, kind: 'vortex' });
        continue;
      }
      ctx.hash.query(v.x, v.y, v.r + reach, near);
      for (var k = 0; k < near.length; k++) {
        var z = ctx.state.zombies[near[k]];
        if (z._dead) continue;
        var dx = v.x - z.x, dy = v.y - z.y, d2 = dx * dx + dy * dy;
        if (d2 > v.r * v.r || d2 < 1e-6) continue;
        var d = Math.sqrt(d2), step = Math.min(v.pull * dt, d);    // kéo về tâm, không vượt qua tâm
        z.x += (dx / d) * step; z.y += (dy / d) * step;
      }
      if (v.t >= v.pullTime) {
        var last = VX.pop();
        if (i < VX.length) VX[i] = last;
        vortexPool.push(v);
      }
    }
  }

  // E Tường nước: dải cong (mặt trước u = curve·(1-(v/halfWidth)²), dày `thickness` về phía sau). forming rồi moving.
  function castWall(slot, def) {
    if (WL.length >= ctx.X.maxWalls) return;
    var p = ctx.state.player, inp = ctx.state.input, a = Math.atan2(inp.aimY - p.y, inp.aimX - p.x);
    var w = wallPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, dir: 0, halfWidth: 0, thickness: 0, curve: 0, t: 0, formTime: 0,
                                traveled: 0, range: 0, phase: 'forming', id: 0, speed: 0, dmg: 0, knock: 0 };
    var off = ctx.area(def.offset);
    w.x = w.prevX = p.x + Math.cos(a) * off; w.y = w.prevY = p.y + Math.sin(a) * off;
    w.dir = a; w.halfWidth = ctx.area(def.halfWidth); w.thickness = ctx.area(def.thickness); w.curve = ctx.area(def.curve);
    w.t = 0; w.formTime = def.formTime; w.traveled = 0; w.range = def.range; w.phase = 'forming';
    w.id = ++wallSeq; w.speed = def.speed; w.dmg = def.damage * ctx.dmgMul(); w.knock = def.knockback;
    WL.push(w);
  }

  function updateWalls(dt) {
    for (var i = WL.length - 1; i >= 0; i--) {
      var w = WL[i];
      if (w.phase === 'forming') {
        w.t = Math.min(w.formTime, w.t + dt);
        if (w.t >= w.formTime) w.phase = 'moving';
      } else {
        var step = w.speed * dt;
        w.x += Math.cos(w.dir) * step; w.y += Math.sin(w.dir) * step; w.traveled += step;
        if (w.traveled >= w.range) {
          var last = WL.pop();
          if (i < WL.length) WL[i] = last;
          wallPool.push(w);
        }
      }
    }
  }

  // Điểm gần nhất trên dải tường tới (x,y), trong toạ độ tường (u dọc dir, v vuông góc). Kết quả → wq:
  // d2 = bình phương khoảng cách, (px,py) = điểm gần nhất, (nx,ny) = pháp tuyến đẩy ra, inside = tâm nằm trong dải.
  var wq = { d2: 0, nx: 0, ny: 0, px: 0, py: 0, inside: false };
  function wallQuery(w, x, y) {
    var c = Math.cos(w.dir), s = Math.sin(w.dir), dx = x - w.x, dy = y - w.y;
    var u = dx * c + dy * s, v = -dx * s + dy * c;
    var vc = ctx.clamp(v, -w.halfWidth, w.halfWidth), q = vc / w.halfWidth;
    var uf = w.curve * (1 - q * q), ub = uf - w.thickness, uc = ctx.clamp(u, ub, uf);
    var du = u - uc, dv = v - vc, nu, nv;
    wq.inside = du === 0 && dv === 0;
    if (wq.inside) {                                          // tâm trong dải: đẩy ra mặt trước nếu ở nửa trước, ngược lại mặt sau
      if (u - ub > w.thickness / 2) { uc = uf; nu = 1; } else { uc = ub; nu = -1; }
      nv = 0; wq.d2 = 0;
    } else {
      var d = Math.sqrt(du * du + dv * dv);
      nu = du / d; nv = dv / d; wq.d2 = d * d;
    }
    wq.px = w.x + uc * c - vc * s; wq.py = w.y + uc * s + vc * c;
    wq.nx = nu * c - nv * s; wq.ny = nu * s + nv * c;
    return wq;
  }

  // Zombie không đi xuyên tường; tường đang moving: mỗi zombie nhận damage + hất theo dir đúng 1 lần / tường.
  function collideWalls() {
    for (var i = 0; i < WL.length; i++) {
      var w = WL[i], moving = w.phase === 'moving';
      ctx.hash.query(w.x, w.y, w.halfWidth + w.curve + w.thickness + ctx.maxR + ctx.X.hashPad, near);
      for (var k = 0; k < near.length; k++) {
        var z = ctx.state.zombies[near[k]];
        if (z._dead) continue;
        wallQuery(w, z.x, z.y);
        if (!wq.inside && wq.d2 >= z.r * z.r) continue;
        z.x = wq.px + wq.nx * (z.r + 0.5);
        z.y = wq.py + wq.ny * (z.r + 0.5);
        var vn = z.vx * wq.nx + z.vy * wq.ny;
        if (vn < 0) { z.vx -= vn * wq.nx; z.vy -= vn * wq.ny; }   // bỏ phần knockback đâm vào tường
        if (moving && z._wallId !== w.id) {
          z._wallId = w.id;
          var kk = w.knock / z.mass;
          z.vx += Math.cos(w.dir) * kk; z.vy += Math.sin(w.dir) * kk;
          ctx.skillDamage(z, w.dmg, w.x, w.y, 0);
        }
      }
    }
  }

  // R Vòi rồng, pha 2: damage quanh (x,y) + puddleCount vũng (1 ở tâm, còn lại rải ~0.6·radius, lệch ngẫu nhiên).
  function releaseSpout(ch, def) {
    var n = def.puddleCount, x = ch.x, y = ch.y, i;
    ctx.blast(x, y, ch.radius, def.damage * ctx.dmgMul(), 0, 0, ctx.X.spoutKnock);   // ch.radius/area/dur chốt lúc tung
    for (i = 0; i < n && PD.length < ctx.CFG.pools.puddles; i++) {
      var a = (i - 1) * 6.2831853 / Math.max(1, n - 1) + ctx.rndRange(-0.3, 0.3), rad = ch.radius * 0.6 * ctx.rndRange(0.85, 1.15);
      var f = puddlePool.pop() || { x: 0, y: 0, r: 0, life: 0, maxLife: 0, slow: 0 };
      f.x = i === 0 ? x : x + Math.cos(a) * rad; f.y = i === 0 ? y : y + Math.sin(a) * rad;
      f.r = def.puddleRadius * ch.area; f.life = f.maxLife = def.puddleTime * ch.dur; f.slow = def.puddleSlow;
      PD.push(f);
    }
    ctx.spawnParticles(x, y, ctx.CFG.colors.water, 40, 380);
    ctx.state.shake = Math.max(ctx.state.shake, ctx.X.spoutShake);
    ctx.emit('skillExplosion', { x: x, y: y, radius: ch.radius, kind: 'spout' });
  }

  // Vũng nước: zombie trong vũng bị làm chậm mỗi step; hết life → trả pool.
  function updatePuddles(dt) {
    var reach = ctx.maxR + ctx.X.hashPad;
    for (var i = PD.length - 1; i >= 0; i--) {
      var f = PD[i];
      f.life -= dt;
      if (f.life <= 0) {
        var last = PD.pop();
        if (i < PD.length) PD[i] = last;
        puddlePool.push(f);
        continue;
      }
      ctx.hash.query(f.x, f.y, f.r + reach, near);
      for (var k = 0; k < near.length; k++) {
        var z = ctx.state.zombies[near[k]];
        if (z._dead) continue;
        var dx = z.x - f.x, dy = z.y - f.y, rr = f.r + z.r * 0.5;
        if (dx * dx + dy * dy <= rr * rr) ctx.applySlow(z, f.slow, 0.3);
      }
    }
  }

  // Vòi rồng: vận chiêu 0.5s ở điểm con trỏ đã kẹp tầm, rồi releaseSpout.
  function castSpout(slot, def, key) { var t = ctx.aimPoint(def.range); ctx.beginChannel(key, slot, def, t.x, t.y); }

  function blocksWalls(x, y, r) {
    for (var i = 0; i < WL.length; i++) {
      wallQuery(WL[i], x, y);
      if (wq.inside || wq.d2 <= r * r) return true;
    }
    return false;
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(VX, vortexPool); recycle(WL, wallPool); recycle(PD, puddlePool);
      s.vortexes = VX = []; s.walls = WL = []; s.puddles = PD = [];
    },
    savePrev: function () { for (var i = 0; i < WL.length; i++) { WL[i].prevX = WL[i].x; WL[i].prevY = WL[i].y; } },
    update: function (dt) { updateVortexes(dt); updateWalls(dt); updatePuddles(dt); },
    collide: collideWalls,
    blocks: blocksWalls,
    casters: { waterVortex: castVortex, waterWall: castWall, waterSpout: castSpout },
    finishers: { waterSpout: releaseSpout }
  });
})(window.Game);
