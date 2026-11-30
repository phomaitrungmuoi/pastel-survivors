window.Game = window.Game || {};

// el-chaos.js — hệ Hỗn loạn (SPEC §24.7). Nạp SAU core.js / core-effects.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Bản vẽ hỗn loạn (chaosSketch): cầu xuyên zombie, đi `travel` rồi nằm lại; quả thứ 7 nằm xuống → thu hồi cả 7 bay về người chơi (2.5× sát thương).
//   Q Hỗn mang (chaosMix: 2 kỹ năng Q ngẫu nhiên của hệ khác qua ctx.castSkillAs) · E Vụ nổ entropy (entropyBurst) · R Gộp (chaosFusion: 2 khối hợp nhất rồi bắn).
// State thêm: sketches [{x,y,prevX,prevY,dir,traveled,phase:'fly'|'rest'|'recall',hits,id}], entropies [{x,y,r,maxR,t,dur,id,dmg}],
//   fusion {x,y,dir,t,mergeTime,phase:'merge'|'fly',traveled,dist,r (đã ×sizeMul 1.75),dmg,...} | null.
//   sketches[i].bonus = true: quả bonus của entropy (phase 'rest' quanh tâm; thu hồi cùng 7 quả, hoặc tự thu sau auto = 4s nếu không cầm Bản vẽ hỗn loạn). Event 'chaosMix' {ids:[a,b], names:[..]} (banner HUD).
// skillExplosion kind: 'entropy' (sóng vòng) · 'fusion' (khối tím nổ).
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-chaos.js phải nạp sau core.js');

  var ctx, SK = null, EN = null;
  var skPool = [], enPool = [], skSeq = 0, enSeq = 0, buf = [];   // *Seq không reset: id không trùng id cũ trên zombie tái dùng

  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }

  // ---------------------------------------------------------------- Vũ khí Bản vẽ hỗn loạn
  function fireSketch(p, wd, st) {
    if (SK.length >= ctx.CFG.pools.sketches) return false;
    var o = skPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, dir: 0, traveled: 0, phase: 'fly', hits: [], id: 0, dmg: 0, bonus: false, age: 0, auto: -1 };
    o.bonus = false; o.age = 0; o.auto = -1;
    var a = ctx.aimAngleNow(), mz = p.size / 2 + 4;
    o.x = o.prevX = p.x + Math.cos(a) * mz; o.y = o.prevY = p.y + Math.sin(a) * mz; o.dir = a; o.traveled = 0; o.phase = 'fly';
    o.hits.length = 0; o.id = ++skSeq; o.dmg = st.damage * wd.damageMul * (wd.pierceAs === 'damage' ? 1 + 0.2 * st.pierce : 1);
    SK.push(o);
    return true;
  }

  function sweepSketch(o, Z, near, dmg) {                      // đoạn prev→cur vs zombie, mỗi con 1 lần / lượt (o.hits)
    var sx = o.x - o.prevX, sy = o.y - o.prevY, len2 = sx * sx + sy * sy, r = 12;
    ctx.hash.query((o.x + o.prevX) / 2, (o.y + o.prevY) / 2, Math.sqrt(len2) / 2 + r + ctx.maxR + ctx.X.hashPad, near);
    for (var k = 0; k < near.length; k++) {
      var z = Z[near[k]];
      if (z._dead || o.hits.indexOf(z.id) !== -1) continue;
      var t = len2 > 0 ? ((z.x - o.prevX) * sx + (z.y - o.prevY) * sy) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      var dx = z.x - (o.prevX + sx * t), dy = z.y - (o.prevY + sy * t), rr = z.r + r;
      if (dx * dx + dy * dy >= rr * rr) continue;
      o.hits.push(z.id);
      ctx.skillDamage(z, dmg, 0, 0, 0);
    }
  }

  var near = [];
  function recallAll() {
    for (var k = 0; k < SK.length; k++) if (SK[k].phase === 'rest') { SK[k].phase = 'recall'; SK[k].hits.length = 0; SK[k].id = ++skSeq; }
  }

  // v19: nổ entropy xong → 10 quả bản vẽ bonus nằm quanh tâm (vòng r 260·area, cách đều + lệch nhẹ). Thu cùng lúc vũ khí thu hồi; nếu không cầm Bản vẽ hỗn loạn thì tự thu sau 4s.
  function spawnBonusSketches(x, y) {
    var wd = ctx.CFG.weapons.chaosSketch, st = ctx.state.player.stats, R = ctx.area(wd.bonusRadius), carrying = ctx.state.player.weaponId === 'chaosSketch';
    for (var i = 0; i < wd.bonusCount && SK.length < ctx.CFG.pools.sketches; i++) {
      var o = skPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, dir: 0, traveled: 0, phase: 'rest', hits: [], id: 0, dmg: 0, bonus: true, age: 0, auto: -1 };
      var a = i * 6.2831853 / wd.bonusCount + (ctx.rnd() - 0.5) * 0.35, r = R * (0.92 + ctx.rnd() * 0.16);
      o.x = o.prevX = x + Math.cos(a) * r; o.y = o.prevY = y + Math.sin(a) * r;
      o.dir = a; o.traveled = wd.travel; o.phase = 'rest'; o.hits.length = 0; o.id = ++skSeq; o.bonus = true; o.age = 0; o.auto = carrying ? -1 : wd.bonusAuto;
      o.dmg = st.damage * wd.damageMul;
      SK.push(o);
    }
  }

  function updateSketches(dt) {
    var wd = ctx.CFG.weapons.chaosSketch, s = ctx.state, p = s.player, Z = s.zombies, i, k;
    for (i = SK.length - 1; i >= 0; i--) {
      var o = SK[i];
      o.prevX = o.x; o.prevY = o.y;
      if (o.phase === 'fly') {
        var step = Math.min(wd.speed * dt, wd.travel - o.traveled);
        o.x += Math.cos(o.dir) * step; o.y += Math.sin(o.dir) * step; o.traveled += step;
        sweepSketch(o, Z, near, o.dmg);
        if (o.traveled >= wd.travel - 1e-6) {
          o.phase = 'rest';
          var rest = 0;
          for (k = 0; k < SK.length; k++) if (SK[k].phase === 'rest' && !SK[k].bonus) rest++;      // quả bonus (entropy) không tính vào giới hạn 7
          if (rest >= wd.maxStay) recallAll();                  // quả thứ 7 nằm xuống → thu hồi cả 7 (và mọi quả bonus)
        }
      } else if (o.phase === 'rest') {
        if (o.bonus && o.auto > 0 && (o.age += dt) >= o.auto) { o.phase = 'recall'; o.hits.length = 0; o.id = ++skSeq; }   // không cầm Bản vẽ: tự thu sau `auto` giây
      } else if (o.phase === 'recall') {
        var dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy);
        if (d <= 20) { removeAt(SK, i, skPool); continue; }
        var st2 = Math.min(wd.recallSpeed * dt, d);
        o.x += dx / d * st2; o.y += dy / d * st2; o.dir = Math.atan2(dy, dx);
        sweepSketch(o, Z, near, o.dmg * wd.recallMul);
      }
    }
  }

  // ---------------------------------------------------------------- Q Hỗn mang
  function castMix(slot, def, key) {
    var ids = [], id;
    for (id in ctx.CFG.skills) {
      var d = ctx.CFG.skills[id];
      if (d.type === 'Q' && d.element !== 'chaos') ids.push(id);
    }
    var picked = [], names = [];
    for (var n = 0; n < def.picks && ids.length; n++) {         // chọn đều ngẫu nhiên, 2 kỹ năng KHÁC NHAU
      var j = Math.floor(ctx.rnd() * ids.length), sid = ids.splice(j, 1)[0];
      if (ctx.castSkillAs(sid, key)) { picked.push(sid); names.push(ctx.CFG.skills[sid].name); }
      else n--;
    }
    ctx.emit('chaosMix', { ids: picked, names: names });
  }

  // ---------------------------------------------------------------- E Vụ nổ entropy
  function castEntropy(slot, def) {
    if (EN.length >= ctx.CFG.pools.entropies) return;
    var p = ctx.state.player, o = enPool.pop() || { x: 0, y: 0, r: 0, maxR: 0, t: 0, dur: 0, id: 0, dmg: 0 };
    o.x = p.x; o.y = p.y; o.r = 0; o.maxR = ctx.area(def.radius); o.t = 0; o.dur = def.expandTime; o.id = ++enSeq; o.dmg = def.damage * ctx.dmgMul();
    EN.push(o);
    ctx.state.shake = Math.max(ctx.state.shake, 8);
    ctx.emit('skillExplosion', { kind: 'entropy', x: o.x, y: o.y, radius: o.maxR, duration: def.expandTime });
  }

  // Sóng vòng lan 0 → maxR; mỗi zombie chạm sóng (1 lần) nhận damage + đẩy văng + ngẫu nhiên 1 trạng thái: cháy / chậm / choáng / lạnh.
  function updateEntropies(dt) {
    var def = ctx.CFG.skills.entropyBurst, mul = ctx.dmgMul();
    for (var i = EN.length - 1; i >= 0; i--) {
      var o = EN[i];
      o.t = Math.min(o.dur, o.t + dt);
      o.r = o.maxR * o.t / o.dur;
      ctx.zombiesInCircle(o.x, o.y, o.r, buf);
      for (var k = 0; k < buf.length; k++) {
        var z = buf[k];
        if (z._entId === o.id) continue;
        z._entId = o.id;
        var pick = Math.floor(ctx.rnd() * 4);
        if (pick === 0) ctx.applyBurn(z, def.burnDps * mul, def.burnTime);
        else if (pick === 1) ctx.applySlow(z, def.slow, def.slowTime);
        else if (pick === 2) ctx.applyStun(z, def.stun);
        else ctx.addChill(z, def.chill);
        ctx.skillDamage(z, o.dmg, o.x, o.y, def.knockback);
      }
      if (o.t >= o.dur) { spawnBonusSketches(o.x, o.y); removeAt(EN, i, enPool); }
    }
  }

  // ---------------------------------------------------------------- R Gộp
  // merge: 2 khối đỏ/xanh hiện trước mặt người chơi, xoay quanh nhau và hợp nhất trong mergeTime (Render vẽ theo t/mergeTime). Rồi khối tím bắn theo con trỏ
  // (tốc speed, tầm range, xuyên: mỗi zombie hitDamage 1 lần), tới điểm nhắm/hết tầm thì nổ blastRadius·area, blastDamage.
  function castFusion(slot, def) {
    var s = ctx.state, p = s.player, f = s.fusion || (s.fusion = { x: 0, y: 0, prevX: 0, prevY: 0, dir: 0, t: 0, mergeTime: 0, phase: 'merge', traveled: 0, dist: 0, id: 0, hits: [], dmg: 0, hit: 0, r: 0, blastR: 0 });
    f.dir = ctx.aimAngleNow(); f.x = f.prevX = p.x + Math.cos(f.dir) * 70; f.y = f.prevY = p.y + Math.sin(f.dir) * 70;
    f.t = 0; f.mergeTime = def.mergeTime; f.phase = 'merge'; f.traveled = 0; f.dist = 0; f.hits.length = 0;
    var mul = ctx.dmgMul(); f.dmg = def.blastDamage * mul; f.hit = def.hitDamage * mul; f.r = def.radius * def.sizeMul; f.blastR = ctx.area(def.blastRadius);   // v19: khối ×1.75 (hình + hitbox)
  }

  function updateFusion(dt) {
    var s = ctx.state, f = s.fusion;
    if (!f) return;
    var def = ctx.CFG.skills.chaosFusion, p = s.player, inp = s.input;
    f.prevX = f.x; f.prevY = f.y;
    if (f.phase === 'merge') {
      f.t += dt; f.dir = ctx.aimAngleNow();
      f.x = p.x + Math.cos(f.dir) * 70; f.y = p.y + Math.sin(f.dir) * 70;
      if (f.t < f.mergeTime) return;
      f.phase = 'fly'; f.traveled = 0;
      var dx = inp.aimX - f.x, dy = inp.aimY - f.y;
      f.dist = Math.min(def.range, Math.hypot(dx, dy));
      f.dir = Math.atan2(dy, dx);
      f.id = ++skSeq; f.hits.length = 0;
      return;
    }
    var step = Math.min(def.speed * dt, f.dist - f.traveled);
    f.x += Math.cos(f.dir) * step; f.y += Math.sin(f.dir) * step; f.traveled += step;
    ctx.zombiesInCircle(f.x, f.y, f.r, buf);
    for (var k = 0; k < buf.length; k++) {
      var z = buf[k];
      if (f.hits.indexOf(z.id) !== -1) continue;
      f.hits.push(z.id);
      ctx.skillDamage(z, f.hit, 0, 0, 0);
    }
    if (f.traveled < f.dist - 1e-6) return;
    ctx.blast(f.x, f.y, f.blastR, f.dmg, 0, 0, ctx.X.blastKnock);
    ctx.spawnParticles(f.x, f.y, ctx.CFG.colors.chaos, 40, 420);
    s.shake = Math.max(s.shake, 14);
    ctx.emit('skillExplosion', { kind: 'fusion', x: f.x, y: f.y, radius: f.blastR });
    s.fusion = null;
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      while (SK && SK.length) skPool.push(SK.pop()); while (EN && EN.length) enPool.push(EN.pop());
      s.sketches = SK = []; s.entropies = EN = []; s.fusion = null;
    },
    update: function (dt) { updateSketches(dt); updateEntropies(dt); updateFusion(dt); },
    casters: { chaosMix: castMix, entropyBurst: castEntropy, chaosFusion: castFusion },
    weapons: { chaosSketch: fireSketch }
  });
})(window.Game);
