window.Game = window.Game || {};

// el-ice.js — hệ Băng (SPEC §15.4). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Cầu tuyết: đạn orb thường, chậm + lạnh do Core xử lý (weapons.snowball.slow/chill).
//   Q Bão tuyết (blizzard, hình chữ nhật) · E Bông tuyết (snowflake, lục giác) · R Đóng băng vĩnh cửu (deepFreeze, 3s sau vỡ).
// State thêm: freezeTimer (giây còn lại trước khi phá băng) | 0.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-ice.js phải nạp sau core.js');

  var ctx;
  var buf = [];
  var fz = [], fid = [];                                     // zombie đang bị đóng băng vĩnh cửu + id lúc đóng (id đổi khi pool tái dùng)

  // ---------------------------------------------------------------- Q Bão tuyết
  function castBlizzard(slot, def) {
    var p = ctx.state.player, a = ctx.aimAngleNow(), mul = ctx.dmgMul();
    var len = ctx.area(def.length), wid = ctx.area(def.width);
    ctx.zombiesInShape('rect', p.x, p.y, a, len, wid, buf);
    for (var i = 0; i < buf.length; i++) {
      var z = buf[i];
      ctx.iceSlow(z, def.slow, def.slowTime);
      ctx.skillDamage(z, def.damage * mul, 0, 0, 0);
      if (!z._dead) ctx.addChill(z, def.chill);
    }
    ctx.emitShape('rect', p.x, p.y, a, 'ice', 0.4, { length: len, width: wid });
  }

  // ---------------------------------------------------------------- E Bông tuyết
  function castSnowflake(slot, def) {
    var p = ctx.state.player, t = ctx.aimPoint(def.range), m = ctx.newShot('snowflake', slot.id);
    if (!m) return;
    m.x = m.prevX = m.sx = p.x; m.y = m.prevY = m.sy = p.y;
    m.tx = t.x; m.ty = t.y; m.t = 0; m.flightTime = def.flightTime; m.r = 10;
  }

  function snowflakeShot(m, def, dt) {
    m.t += dt;
    var u = Math.min(1, m.t / m.flightTime);
    m.x = m.sx + (m.tx - m.sx) * u; m.y = m.sy + (m.ty - m.sy) * u;
    if (m.t < m.flightTime) return false;
    var R = def.radius * m.area;
    ctx.zombiesInShape('hex', m.tx, m.ty, 0, R, 0, buf);
    for (var i = 0; i < buf.length; i++) {
      var z = buf[i];
      ctx.skillDamage(z, def.damage * m.mul, 0, 0, 0);
      if (!z._dead) ctx.addChill(z, def.chill);
    }
    ctx.emitShape('hex', m.tx, m.ty, 0, 'ice', 0.4, { radius: R });
    ctx.spawnParticles(m.tx, m.ty, ctx.CFG.colors.ice, 18, 220);
    return true;
  }

  // ---------------------------------------------------------------- R Đóng băng vĩnh cửu
  // Lúc dùng: mọi zombie TRONG KHUNG NHÌN có lạnh ≥ 1 hoặc đang chậm do Băng bị đóng băng freezeTime (boss cũng đủ). Hết giờ → vỡ.
  function castDeepFreeze(slot, def) {
    var s = ctx.state, Z = s.zombies, V = ctx.CFG.view, cam = s.camera;
    fz.length = 0; fid.length = 0;
    for (var i = 0; i < Z.length; i++) {
      var z = Z[i];
      if (z._dead || Math.abs(z.x - cam.x) > V.w / 2 || Math.abs(z.y - cam.y) > V.h / 2) continue;
      if (!(z.chill >= 1 || (z._iceSlow && z.slowTime > 0))) continue;
      z.chill = 0;
      ctx.freeze(z, def.freezeTime, true);
      fz.push(z); fid.push(z.id);
    }
    s.freezeTimer = fz.length ? def.freezeTime : 0;
  }

  function shatter(def) {
    var mul = ctx.dmgMul();
    for (var i = 0; i < fz.length; i++) {
      var z = fz[i];
      if (z._dead || z.id !== fid[i]) continue;
      z.frozenTime = 0;
      ctx.emit('skillExplosion', { kind: 'shatter', x: z.x, y: z.y });   // trước khi damage: z còn nguyên vị trí
      ctx.skillDamage(z, def.damage * mul, 0, 0, 0);
    }
    fz.length = 0; fid.length = 0;
  }

  function updateFreeze(dt) {
    var s = ctx.state;
    if (s.freezeTimer <= 0) return;
    s.freezeTimer -= dt;
    if (s.freezeTimer > 0) return;
    s.freezeTimer = 0;
    shatter(ctx.CFG.skills.deepFreeze);
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) { s.freezeTimer = 0; fz.length = 0; fid.length = 0; },
    update: updateFreeze,
    casters: { blizzard: castBlizzard, snowflake: castSnowflake, deepFreeze: castDeepFreeze },
    shots: { snowflake: snowflakeShot }
  });
})(window.Game);
