window.Game = window.Game || {};

// el-acid.js — hệ Acid (SPEC §24.7). Nạp SAU core.js / core-effects.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Acid = độc 12/s + nhận +15% sát thương (ctx.applyAcid) và LÂY: zombie chết khi nhiễm để lại vũng (core-effects: state.acidPuddles).
//   Vũ khí Bình acid (acidFlask: ném vòng cung, vỡ thành vũng) · Q Bình đại acid (acidBomb) · E Dây chuyền acid (acidChain) · R Mưa acid (acidRain).
// State thêm: acidDiscs [{x,y,prevX,prevY,vx,vy,t,depth,range,traveled,rec}], acidRain {x,y,r,t,dur,tickT} | null. skillShots kind: 'acidFlask', 'acidBomb'.
// skillExplosion kind: 'acid' (bình vỡ / bình đại nổ, radius). Vũng acid: ctx.addAcidPuddle → state.acidPuddles (core-effects).
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-acid.js phải nạp sau core.js');

  var ctx, DI = null;
  var discPool = [], near = [], buf = [];

  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }

  // ---------------------------------------------------------------- Vũ khí Bình acid (v21)
  // Bay (vòng cung) tới con trỏ trong flightTime và NỔ NGAY khi chạm zombie trên đường (hoặc tới đích): sát thương nhẹ + vũng acid.
  // Đa nòng → vũng +20% bán kính/cấp; Xuyên → +20% sát thương ĐỘC acid/cấp (m.pd = hệ số độc), không tăng sát thương ném.
  function fireFlask(p, wd, st) {
    var t = ctx.aimPoint(wd.range), m = ctx.newShot('acidFlask', p.weaponId);
    if (!m) return false;
    m.x = m.prevX = m.sx = p.x; m.y = m.prevY = m.sy = p.y;
    m.tx = t.x; m.ty = t.y; m.t = 0; m.flightTime = wd.flightTime; m.r = 10;
    m.scale = 1 + 0.2 * (st.multishot - 1); m.pd = 1 + 0.2 * st.pierce; m.hitDmg = st.damage * wd.damageMul;
    return true;
  }

  function acidSplash(x, y, R, dmg, infect, knock, dpsMul) {
    ctx.zombiesInCircle(x, y, R, buf);
    for (var i = 0; i < buf.length; i++) { ctx.applyAcid(buf[i], infect, dpsMul); ctx.skillDamage(buf[i], dmg, x, y, knock); }
    ctx.spawnParticles(x, y, ctx.CFG.colors.acid, 14, 200);
    ctx.emit('skillExplosion', { kind: 'acid', x: x, y: y, radius: R });
  }

  function flaskShot(m, wdUnused, dt) {
    var wd = ctx.CFG.weapons.acidFlask;
    m.t += dt;
    var u = Math.min(1, m.t / m.flightTime);
    m.x = m.sx + (m.tx - m.sx) * u; m.y = m.sy + (m.ty - m.sy) * u;
    var hit = false;
    if (u < 1) { ctx.zombiesInCircle(m.x, m.y, m.r, buf); hit = buf.length > 0; }     // chạm zombie trên đường bay → nổ ngay tại đó
    if (u < 1 && !hit) return false;
    var R = wd.puddleRadius * m.scale;
    acidSplash(m.x, m.y, R, m.hitDmg, wd.infectTime, 0, m.pd);
    ctx.addAcidPuddle(m.x, m.y, R, wd.puddleTime, wd.infectTime, false, m.pd);
    return true;
  }

  // ---------------------------------------------------------------- Q Bình đại acid (bay thẳng, nổ khi chạm zombie / hết tầm)
  function castBomb(slot, def) { ctx.pushShot('acidBomb', slot.id, def, ctx.aimAngleNow()); }

  function explodeBomb(m, def) {
    var R = def.blastRadius * m.area;
    acidSplash(m.x, m.y, R, def.damage * m.mul, def.infect, 300);
    var pr = def.puddleRadius * m.area, pt = def.puddleTime * m.dur, sc = def.scatter * m.area;
    for (var i = 0; i < def.puddles; i++) {                    // văng vũng nhỏ ngẫu nhiên trong `scatter` quanh điểm nổ
      var a = ctx.rnd() * 6.2831853, d = Math.sqrt(ctx.rnd()) * sc;
      ctx.addAcidPuddle(m.x + Math.cos(a) * d, m.y + Math.sin(a) * d, pr, pt, def.infect, false);
    }
    ctx.state.shake = Math.max(ctx.state.shake, 5);
  }

  // ---------------------------------------------------------------- E Dây chuyền acid
  // Đĩa bay thẳng theo con trỏ; chạm zombie CHƯA nhiễm → hitDamage + nhiễm infect giây, rồi tách `splits` đĩa từ chỗ zombie tới các zombie chưa nhiễm gần nhất
  // (≤ splitRange). Mỗi nhánh tách tối đa maxDepth tầng; tổng ≤ maxHits lần trúng cho mỗi lần tung (rec.hits).
  function addDisc(x, y, tx, ty, def, depth, range, rec) {
    if (DI.length >= ctx.CFG.pools.acidDiscs) return;
    var d = discPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, vx: 0, vy: 0, t: 0, depth: 0, range: 0, traveled: 0, rec: null, skipId: 0 };
    d.skipId = 0;
    var dx = tx - x, dy = ty - y, l = Math.hypot(dx, dy) || 1;
    d.x = d.prevX = x; d.y = d.prevY = y; d.vx = dx / l * def.speed; d.vy = dy / l * def.speed;
    d.t = 0; d.depth = depth; d.range = range; d.traveled = 0; d.rec = rec;
    DI.push(d);
  }

  function castChain(slot, def) {
    var p = ctx.state.player, a = ctx.aimAngleNow(), rec = { hits: 0, dmg: def.hitDamage * ctx.dmgMul() };
    addDisc(p.x, p.y, p.x + Math.cos(a) * 100, p.y + Math.sin(a) * 100, def, 0, def.range, rec);
  }

  function splitFrom(z, d, def) {
    var Z = ctx.state.zombies, used = 0, i, k, picked = [];
    var r2 = def.splitRange * def.splitRange;
    while (used < def.splits) {
      var best = null, bd = r2;
      for (i = 0; i < Z.length; i++) {
        var q = Z[i];
        if (q._dead || q === z || picked.indexOf(q) !== -1) continue;
        var dx = q.x - z.x, dy = q.y - z.y, d2 = dx * dx + dy * dy;
        if (d2 < bd) { bd = d2; best = q; }
      }
      if (!best) break;
      picked.push(best); used++;
    }
    for (k = 0; k < picked.length; k++) { addDisc(z.x, z.y, picked[k].x, picked[k].y, def, d.depth + 1, def.splitRange * 1.5, d.rec); if (DI.length) DI[DI.length - 1].skipId = z.id; }
  }

  function updateDiscs(dt) {
    var def = ctx.CFG.skills.acidChain, Z = ctx.state.zombies, reach = ctx.maxR + ctx.X.hashPad;
    for (var i = DI.length - 1; i >= 0; i--) {
      var d = DI[i], sp = Math.hypot(d.vx, d.vy), hit = null, bt = 2;
      d.prevX = d.x; d.prevY = d.y;
      d.x += d.vx * dt; d.y += d.vy * dt; d.traveled += sp * dt; d.t += dt;
      var sx = d.x - d.prevX, sy = d.y - d.prevY, len2 = sx * sx + sy * sy, k;
      ctx.hash.query((d.x + d.prevX) / 2, (d.y + d.prevY) / 2, Math.sqrt(len2) / 2 + def.radius + reach, near);
      for (k = 0; k < near.length; k++) {                      // quét đoạn vs zombie chưa nhiễm; trúng con gần điểm xuất phát nhất
        var z = Z[near[k]];
        if (z._dead || z.id === d.skipId) continue;
        var t = len2 > 0 ? ((z.x - d.prevX) * sx + (z.y - d.prevY) * sy) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        var dx = z.x - (d.prevX + sx * t), dy = z.y - (d.prevY + sy * t), rr = z.r + def.radius;
        if (dx * dx + dy * dy < rr * rr && t < bt) { bt = t; hit = z; }
      }
      if (hit) {                                               // v21 đảo cơ chế: chạm zombie ĐÃ nhiễm → tách 3 đĩa; chạm zombie CHƯA nhiễm → gán acid + sát thương, đĩa dừng
        var wasInfected = hit.acidTime > 0;
        d.rec.hits++;
        ctx.applyAcid(hit, def.infect);
        ctx.skillDamage(hit, d.rec.dmg, 0, 0, 0);
        ctx.spawnParticles(hit.x, hit.y, ctx.CFG.colors.acid, 6, 160);
        if (wasInfected && d.depth < def.maxDepth && d.rec.hits < def.maxHits) splitFrom(hit, d, def);
        removeAt(DI, i, discPool);
        continue;
      }
      if (d.traveled >= d.range) { removeAt(DI, i, discPool); continue; }
    }
  }

  // ---------------------------------------------------------------- R Mưa acid
  function castRain(slot, def) {
    var s = ctx.state, p = s.player, R = s.acidRain || (s.acidRain = { x: 0, y: 0, r: 0, t: 0, dur: 0, tickT: 0, dps: 0 });
    R.x = p.x; R.y = p.y; R.r = ctx.area(def.radius); R.t = 0; R.dur = ctx.dur(def.duration); R.tickT = 0; R.dps = def.dps * ctx.dmgMul();
  }

  // Vùng mưa BÁM THEO người chơi; mỗi step zombie trong vùng nhiễm acid + dps. Hết mưa: `puddles` vũng rải đều (xoắn ốc góc vàng) trong vùng.
  function updateRain(dt) {
    var s = ctx.state, R = s.acidRain;
    if (!R) return;
    var def = ctx.CFG.skills.acidRain, p = s.player, i;
    R.x = p.x; R.y = p.y; R.t += dt; R.tickT += dt;
    if (R.tickT >= def.tick) R.tickT -= def.tick;               // nhịp giọt rơi (Render đọc tickT / t)
    ctx.zombiesInCircle(R.x, R.y, R.r, buf);
    for (i = 0; i < buf.length; i++) { ctx.applyAcid(buf[i], def.infect); ctx.dot(buf[i], R.dps * dt); }
    if (R.t < R.dur) return;
    var pr = ctx.area(def.puddleRadius), pt = ctx.dur(def.puddleTime);
    for (i = 0; i < def.puddles; i++) {
      var rr = R.r * 0.85 * Math.sqrt((i + 0.5) / def.puddles), th = i * 2.39996;
      ctx.addAcidPuddle(R.x + Math.cos(th) * rr, R.y + Math.sin(th) * rr, pr, pt, def.infect, false);
    }
    s.acidRain = null;
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) { while (DI && DI.length) discPool.push(DI.pop()); s.acidDiscs = DI = []; s.acidRain = null; },
    update: function (dt) { updateDiscs(dt); updateRain(dt); },
    casters: { acidBomb: castBomb, acidChain: castChain, acidRain: castRain },
    shots: { acidFlask: flaskShot },
    explodes: { acidBomb: explodeBomb },
    weapons: { acidFlask: fireFlask }
  });
})(window.Game);
