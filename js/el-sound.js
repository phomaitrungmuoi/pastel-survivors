window.Game = window.Game || {};

// el-sound.js — hệ Âm thanh (SPEC §15.3). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Đũa chỉ huy: đạn kind 'note' + nổ nhỏ lan — Core xử lý (weapons.baton.splash*), không cần code ở đây.
//   Q Sóng vang (echoWave, gồng) · E Tiếng gầm (roar, hình nón) · R Sân khấu âm thanh (soundStage: vận chiêu bất tử, đánh dấu, siêu cầu).
// State thêm: soundRings [{x,y,r,maxR,kind:'wave'|'echo',id,speed,damage,castId,healed}].
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-sound.js phải nạp sau core.js');

  var ctx, SR = null;
  var ringPool = [], ringSeq = 0;                           // ringSeq không reset: id không trùng id cũ còn sót trên zombie tái dùng
  var cur = { id: 0, heal: 0, echoes: 0 };                  // ngân sách hồi / số echo của lần dùng Sóng vang gần nhất
  var near = [], buf = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }

  function addRing(x, y, maxR, speed, kind, damage) {
    if (SR.length >= ctx.CFG.pools.soundRings) return null;
    var g = ringPool.pop() || { x: 0, y: 0, r: 0, maxR: 0, kind: 'wave', id: 0, speed: 0, damage: 0, castId: 0, healed: false };
    g.x = x; g.y = y; g.r = 0; g.maxR = maxR; g.kind = kind; g.id = ++ringSeq; g.speed = speed; g.damage = damage;
    g.castId = cur.id; g.healed = false;
    SR.push(g);
    return g;
  }

  // ---------------------------------------------------------------- Q Sóng vang
  function castEcho(slot, def, key, charge) {
    var p = ctx.state.player, u = Math.min(1, charge / def.chargeTime);
    var radius = ctx.area(def.radius + (def.maxRadius - def.radius) * u);
    var dmg = (def.damage + (def.maxDamage - def.damage) * u) * ctx.dmgMul();
    cur.id = ringSeq + 1; cur.heal = def.maxHealPerCast; cur.echoes = def.maxEchoes;
    addRing(p.x, p.y, radius, def.ringSpeed, 'wave', dmg);
    ctx.spawnParticles(p.x, p.y, ctx.CFG.colors.sound, 18, 300);
  }

  // wave: mỗi zombie trúng 1 lần → damage + dội 1 echo tại zombie (zombie gần ra trước nên "gần nhất trước").
  // echo: không sát thương; chạm người chơi → hồi echoHeal (tối đa maxHealPerCast mỗi lần dùng).
  function updateRings(dt) {
    if (!SR.length) return;
    var def = ctx.CFG.skills.echoWave, Z = ctx.state.zombies, p = ctx.state.player, reach = ctx.maxR + ctx.X.hashPad;
    for (var i = SR.length - 1; i >= 0; i--) {
      var g = SR[i];
      g.r = Math.min(g.maxR, g.r + g.speed * dt);
      if (g.kind === 'wave') {
        ctx.hash.query(g.x, g.y, g.r + reach, near);
        for (var k = 0; k < near.length; k++) {
          var z = Z[near[k]];
          if (z._dead || z._sndId === g.id) continue;
          var dx = z.x - g.x, dy = z.y - g.y;
          if (dx * dx + dy * dy > g.r * g.r) continue;
          z._sndId = g.id;
          var zx = z.x, zy = z.y;
          ctx.skillDamage(z, g.damage, 0, 0, 0);
          ctx.state.stats.soundHits++;                        // thành tựu: số zombie dính sóng vang
          if (g.castId === cur.id && cur.echoes > 0 && addRing(zx, zy, g.maxR * def.echoRatio, def.echoSpeed, 'echo', 0)) cur.echoes--;
        }
      } else if (!g.healed && g.castId === cur.id && cur.heal > 0) {
        var px = p.x - g.x, py = p.y - g.y, rr = g.r + p.size / 2;
        if (px * px + py * py <= rr * rr) {
          g.healed = true;
          var amt = Math.min(def.echoHeal, cur.heal);
          cur.heal -= amt;
          ctx.healPlayer(amt);
        }
      }
      if (g.r >= g.maxR) {
        var last = SR.pop();
        if (i < SR.length) SR[i] = last;
        ringPool.push(g);
      }
    }
  }

  // ---------------------------------------------------------------- E Tiếng gầm
  function castRoar(slot, def) {
    var p = ctx.state.player, a = ctx.aimAngleNow(), ang = def.angleDeg * Math.PI / 180, mul = ctx.dmgMul(), range = ctx.area(def.range);
    ctx.zombiesInShape('cone', p.x, p.y, a, range, ang, buf);
    for (var i = 0; i < buf.length; i++) {
      ctx.skillDamage(buf[i], def.damage * mul, p.x, p.y, def.knockback);
      if (!buf[i]._dead) ctx.applySlow(buf[i], def.slow, ctx.dur(def.slowTime));   // v22 (mục 20): gầm làm chậm zombie trúng
    }
    ctx.emitShape('cone', p.x, p.y, a, 'sound', 0.3, { range: range, angle: ang });
    ctx.state.shake = Math.max(ctx.state.shake, 5);
  }

  // ---------------------------------------------------------------- R Sân khấu âm thanh
  function castStage(slot, def, key) {
    var t = ctx.aimPoint(def.range);
    ctx.beginChannel(key, slot, def, t.x, t.y, true);       // bất tử suốt lúc vận (Core giữ player.shield)
  }

  // Trong lúc vận: zombie trong vòng được đánh dấu, dấu kéo dài tới lúc siêu cầu nổ.
  function markCircle() {
    var ch = ctx.state.player.channel, Z = ctx.state.zombies, def = ctx.CFG.skills.soundStage;
    var keep = Math.max(0, ch.time) + def.flightTime + 0.3;
    ctx.hash.query(ch.x, ch.y, ch.radius + ctx.maxR + ctx.X.hashPad, near);
    for (var k = 0; k < near.length; k++) {
      var z = Z[near[k]];
      if (z._dead) continue;
      var dx = z.x - ch.x, dy = z.y - ch.y, rr = ch.radius + z.r;
      if (dx * dx + dy * dy <= rr * rr && keep > z.markTime) z.markTime = keep;
    }
  }

  function finishStage(ch, def) {
    var p = ctx.state.player, m = ctx.newShot('soundOrb', ch.id);
    p.shield = Math.max(p.shield, def.afterInvuln);
    if (!m) return;
    m.x = m.prevX = m.sx = p.x; m.y = m.prevY = m.sy = p.y;
    m.tx = ch.x; m.ty = ch.y; m.t = 0; m.flightTime = def.flightTime; m.r = 14; m.area = ch.area;
  }

  function orbShot(m, def, dt) {
    m.t += dt;
    var u = Math.min(1, m.t / m.flightTime);
    m.x = m.sx + (m.tx - m.sx) * u; m.y = m.sy + (m.ty - m.sy) * u;
    if (m.t < m.flightTime) return false;
    var R = def.radius * m.area * def.blastMul, Z = ctx.state.zombies, mul = ctx.dmgMul();
    ctx.hash.query(m.tx, m.ty, R + ctx.maxR + ctx.X.hashPad, near);
    for (var k = 0; k < near.length; k++) {
      var z = Z[near[k]];
      if (z._dead) continue;
      var dx = z.x - m.tx, dy = z.y - m.ty, rr = R + z.r;
      if (dx * dx + dy * dy > rr * rr) continue;
      var marked = z.markTime > 0;
      z.markTime = 0;
      ctx.skillDamage(z, def.damage * mul * (marked ? def.markMul : 1), m.tx, m.ty, 300);
    }
    ctx.spawnParticles(m.tx, m.ty, ctx.CFG.colors.sound, 40, 400);
    ctx.state.shake = Math.max(ctx.state.shake, 14);
    ctx.emit('skillExplosion', { kind: 'stage', x: m.tx, y: m.ty, radius: R });
    return true;
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) { recycle(SR, ringPool); s.soundRings = SR = []; cur.id = 0; cur.heal = 0; cur.echoes = 0; },
    update: function (dt) {
      var ch = ctx.state.player.channel;
      if (ch && ch.id === 'soundStage') markCircle();
      updateRings(dt);
    },
    casters: { echoWave: castEcho, roar: castRoar, soundStage: castStage },
    finishers: { soundStage: finishStage },
    shots: { soundOrb: orbShot }
  });
})(window.Game);
