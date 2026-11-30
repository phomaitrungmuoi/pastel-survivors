window.Game = window.Game || {};

// el-dragon.js — hệ Rồng (SPEC §20.6). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Vuốt rồng: 3 vệt cào ngang song song tại con trỏ (mỗi zombie 1 lần). Đa nòng → kích thước +20%/cấp, Xuyên → sát thương +20%/cấp.
//   Q Hơi thở rồng (dragonBreath, nón) · E Long hồn (dragonSpirit: hồn rồng uốn sin tới con trỏ rồi cuộn thành xoáy lửa hút) · R Bạn đồng hành (dragonRider: channel bất tử 5s, khè lửa nón theo con trỏ).
// State thêm: claws [{x,y,angle,len,gap,width,t,life}], dragonBreaths [{x,y,dir,range,angle,t,life,dps,bd}],
//   dragonSpirits [{sx,sy,tx,ty,t,flyTime,amp,waves,coilT,coilTime,coilR,x,y,dir,trail:[{x,y}×24]}] (coilT < 0 = đang bay, ≥ 0 = đang cuộn),
//   rider {x,y,dir,range,angle,t,max} | null. skillExplosion kind: 'spirit' (bắt đầu cuộn, radius = coilR). Event 'skillChannel' {id,key,time,active}.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-dragon.js phải nạp sau core.js');

  var CLAW_LIFE = 0.25;                                      // thời gian giữ hình vuốt cho Render
  var TRAIL = 24;                                            // số điểm vệt lưu cho mỗi hồn rồng
  var ctx, CL = null, BR = null, SPR = null;
  var clawPool = [], breathPool = [], spiritPool = [], clawSeq = 0, clawFlip = 1, spiritSeq = 0;   // *Seq không reset: id không trùng id cũ trên zombie tái dùng           // clawSeq không reset: id vệt không trùng id cũ trên zombie tái dùng
  var buf = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }
  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }

  // ---------------------------------------------------------------- Vũ khí Vuốt rồng
  // v15: 3 vệt CHÉO — trục vệt = hướng nhắm xoay ±angleDeg (luân phiên trái/phải mỗi nhát), 3 vệt song song cách `gap` vuông góc trục.
  function fireClaw(p, wd, st) {
    var c = ctx.aimPoint(wd.range), k = 1 + 0.2 * (st.multishot - 1), len = wd.length * k, gap = wd.gap * k, wid = wd.width * k;
    var dmg = st.damage * wd.damageMul * (1 + 0.2 * st.pierce), id = ++clawSeq, cx = c.x, cy = c.y;
    clawFlip = -clawFlip;
    var ang = ctx.aimAngleNow() + clawFlip * wd.angleDeg * Math.PI / 180, ca = Math.cos(ang), sa = Math.sin(ang);
    for (var j = -1; j <= 1; j++) {
      var ox = cx - sa * j * gap - ca * len / 2, oy = cy + ca * j * gap - sa * len / 2;       // đầu vệt: tâm − nửa dài dọc trục, lệch j·gap vuông góc
      ctx.zombiesInShape('rect', ox, oy, ang, len, wid, buf);
      for (var i = 0; i < buf.length; i++) {
        var z = buf[i];
        if (z._clawId === id) continue;                        // mỗi zombie trúng 1 lần dù nằm trong nhiều vệt
        z._clawId = id;
        ctx.skillDamage(z, dmg, 0, 0, 0);
      }
    }
    if (CL.length < ctx.CFG.pools.claws) {
      var o = clawPool.pop() || { x: 0, y: 0, len: 0, gap: 0, width: 0, t: 0, life: 0, angle: 0 };
      o.x = cx; o.y = cy; o.angle = ang; o.len = len; o.gap = gap; o.width = wid; o.t = 0; o.life = CLAW_LIFE;
      CL.push(o);
    }
    return true;
  }

  function updateClaws(dt) {
    for (var i = CL.length - 1; i >= 0; i--) {
      CL[i].t += dt;
      if (CL[i].t >= CL[i].life) removeAt(CL, i, clawPool);
    }
  }

  // ---------------------------------------------------------------- Q Hơi thở rồng
  function castBreath(slot, def) {
    var p = ctx.state.player, ang = def.angleDeg * Math.PI / 180;
    var b = breathPool.pop() || { x: 0, y: 0, dir: 0, range: 0, angle: 0, t: 0, life: 0, dps: 0, bd: 0 };
    b.x = p.x; b.y = p.y; b.dir = ctx.aimAngleNow(); b.range = ctx.area(def.range); b.angle = ang; b.t = 0; b.life = ctx.dur(def.duration);
    var mul = ctx.dmgMul(); b.dps = def.dps * mul; b.bd = def.burnDps * mul;
    BR.push(b);
    ctx.emitShape('cone', b.x, b.y, b.dir, 'dragon', b.life, { range: b.range, angle: ang });
  }

  function updateBreaths(dt) {
    var p = ctx.state.player, def = ctx.CFG.skills.dragonBreath;
    for (var i = BR.length - 1; i >= 0; i--) {
      var b = BR[i];
      b.t += dt;
      if (b.t >= b.life) { removeAt(BR, i, breathPool); continue; }
      b.x = p.x; b.y = p.y;                                    // nón bám theo người chơi, hướng cố định lúc phun
      ctx.zombiesInShape('cone', b.x, b.y, b.dir, b.range, b.angle, buf);
      for (var k = 0; k < buf.length; k++) {
        ctx.dot(buf[k], b.dps * dt);
        if (!buf[k]._dead) ctx.applyBurn(buf[k], b.bd, def.burnTime);
      }
    }
  }

  // ---------------------------------------------------------------- E Long hồn (thay Đuôi rồng, v16)
  // Hồn rồng bay từ người chơi tới con trỏ (kẹp range) theo đường uốn sin (biên độ amp, `waves` chu kỳ) trong flyTime; zombie mà đầu đi qua (hitRadius)
  // nhận damage + burn (1 lần / hồn). Tới đích cuộn thành xoáy lửa r coilRadius trong coilTime: hút nhẹ về tâm (pull px/s) + coilDps.
  // trail[0] = vị trí đầu hiện tại, trail[k] = k bước trước (Render nối các đốt theo vệt).
  function castSpirit(slot, def) {
    var p = ctx.state.player, mul = ctx.dmgMul(), base = ctx.aimAngleNow(), range = ctx.area(def.range), n = def.count, step = def.fanDeg * Math.PI / 180;
    for (var c = 0; c < n; c++) {                              // v22: 3 rồng xoè quạt, mỗi con uốn lượn ngược pha
      if (SPR.length >= ctx.CFG.pools.dragonSpirits) return;
      var ang = base + (c - (n - 1) / 2) * step, t = { x: p.x + Math.cos(ang) * range, y: p.y + Math.sin(ang) * range };
      spawnSpirit(def, p, t, mul, c % 2 ? -1 : 1);
    }
  }

  function spawnSpirit(def, p, t, mul, sgn) {
    var o = spiritPool.pop();
    if (!o) { o = { sx: 0, sy: 0, tx: 0, ty: 0, t: 0, flyTime: 0, amp: 0, waves: 0, coilT: 0, coilTime: 0, coilR: 0, x: 0, y: 0, dir: 0, id: 0, dmg: 0, bd: 0, cd: 0, trail: [] };
              for (var k = 0; k < TRAIL; k++) o.trail.push({ x: 0, y: 0 }); }
    o.sx = p.x; o.sy = p.y; o.tx = t.x; o.ty = t.y; o.t = 0; o.flyTime = def.flyTime; o.amp = def.amp * sgn; o.waves = def.waves;
    o.coilT = -1; o.coilTime = ctx.dur(def.coilTime); o.coilR = ctx.area(def.coilRadius); o.x = p.x; o.y = p.y;
    o.dir = Math.atan2(t.y - p.y, t.x - p.x); o.id = ++spiritSeq; o.dmg = def.damage * mul; o.bd = def.burnDps * mul; o.cd = def.coilDps * mul;
    for (var j = 0; j < TRAIL; j++) { o.trail[j].x = p.x; o.trail[j].y = p.y; }
    SPR.push(o);
  }

  function updateSpirits(dt) {
    var def = ctx.CFG.skills.dragonSpirit;
    for (var i = SPR.length - 1; i >= 0; i--) {
      var o = SPR[i], k;
      if (o.coilT < 0) {                                       // đang bay
        o.t = Math.min(o.flyTime, o.t + dt);
        var u = o.t / o.flyTime, dx = o.tx - o.sx, dy = o.ty - o.sy, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
        var off = o.amp * Math.sin(6.2831853 * o.waves * u) * Math.sin(Math.PI * u);      // uốn sin, thu về 0 ở hai đầu
        var px = o.x, py = o.y;
        o.x = o.sx + dx * u + nx * off; o.y = o.sy + dy * u + ny * off;
        if (Math.abs(o.x - px) + Math.abs(o.y - py) > 1e-6) o.dir = Math.atan2(o.y - py, o.x - px);
        for (k = TRAIL - 1; k > 0; k--) { o.trail[k].x = o.trail[k - 1].x; o.trail[k].y = o.trail[k - 1].y; }
        o.trail[0].x = o.x; o.trail[0].y = o.y;
        ctx.zombiesInCircle(o.x, o.y, def.hitRadius, buf);
        for (k = 0; k < buf.length; k++) {
          var z = buf[k];
          if (z._spId === o.id) continue;
          z._spId = o.id;
          ctx.skillDamage(z, o.dmg, 0, 0, 0);
          if (!z._dead) ctx.applyBurn(z, o.bd, def.burnTime);
        }
        if (o.t >= o.flyTime) {                                // tới đích: cuộn thành xoáy lửa
          o.coilT = 0; o.x = o.tx; o.y = o.ty;
          ctx.spawnParticles(o.x, o.y, ctx.CFG.colors.dragon, 20, 280);
          ctx.emit('skillExplosion', { kind: 'spirit', x: o.x, y: o.y, radius: o.coilR });
        }
        continue;
      }
      o.coilT += dt;
      if (o.coilT >= o.coilTime) { removeAt(SPR, i, spiritPool); continue; }
      ctx.zombiesInCircle(o.x, o.y, o.coilR, buf);
      for (k = 0; k < buf.length; k++) {
        var q = buf[k], ex = o.x - q.x, ey = o.y - q.y, dd = Math.hypot(ex, ey);
        if (dd > 1e-6 && q.stopTime <= 0) {
          var st = Math.min(def.pull * dt, dd);
          q.x = q.x + ex / dd * st; q.y = q.y + ey / dd * st;
        }
        ctx.dot(q, o.cd * dt);
      }
    }
  }

  // ---------------------------------------------------------------- R Bạn đồng hành
  function castRider(slot, def, key) {
    var p = ctx.state.player;
    ctx.beginChannel(key, slot, def, p.x, p.y, true, false);    // bất tử, đứng im, không bắn
    var r = ctx.state.rider || (ctx.state.rider = { x: 0, y: 0, dir: 0, range: 0, angle: 0, t: 0, max: 0, fireT: 0 });
    r.x = p.x; r.y = p.y; r.dir = ctx.aimAngleNow(); r.range = ctx.area(def.range); r.angle = def.angleDeg * Math.PI / 180; r.t = 0; r.max = def.castTime; r.fireT = 0;
    ctx.emit('skillChannel', { key: key, id: slot.id, time: def.castTime, active: true });
  }

  function finishRider(ch, def) {
    ctx.state.player.shield = Math.max(ctx.state.player.shield, def.afterInvuln);
    ctx.state.rider = null;
    ctx.emit('skillChannel', { key: ch.key, id: ch.id, time: 0, active: false });
  }

  // Khè lửa nón theo con trỏ (dps) + (v21) cầu lửa nổ bắn từ miệng rồng theo con trỏ mỗi fireInterval (skillShot kind 'dragonFire').
  function updateRider(dt) {
    var s = ctx.state, r = s.rider, p = s.player;
    if (!r) return;
    if (!p.channel || p.channel.id !== 'dragonRider') { s.rider = null; return; }
    var def = ctx.CFG.skills.dragonRider;
    r.x = p.x; r.y = p.y; r.dir = ctx.aimAngleNow(); r.t += dt;
    ctx.zombiesInShape('cone', r.x, r.y, r.dir, r.range, r.angle, buf);
    var d = def.dps * ctx.dmgMul() * dt;
    for (var i = 0; i < buf.length; i++) ctx.dot(buf[i], d);
    r.fireT -= dt;
    if (r.fireT <= 0) {
      r.fireT += def.fireInterval;
      var m = ctx.newShot('dragonFire', p.skills[p.channel.key].id);
      if (m) {
        var mz = p.size / 2 + 26;                                // miệng rồng
        m.x = m.prevX = m.sx = r.x + Math.cos(r.dir) * mz; m.y = m.prevY = m.sy = r.y + Math.sin(r.dir) * mz;
        m.vx = Math.cos(r.dir) * def.fireSpeed; m.vy = Math.sin(r.dir) * def.fireSpeed; m.r = 14; m.traveled = 0;
      }
    }
  }

  function fireballShot(m, def, dt) {
    var step = def.fireSpeed * dt, hit = false;
    m.x += m.vx * dt; m.y += m.vy * dt; m.traveled += step;
    if (m.traveled >= def.fireRange) hit = true;
    else { ctx.zombiesInCircle(m.x, m.y, m.r, buf); hit = buf.length > 0; }
    if (!hit) return false;
    var R = def.fireRadius * m.area;
    ctx.blast(m.x, m.y, R, def.fireDamage * m.mul, 0, 0, 200);
    ctx.spawnParticles(m.x, m.y, ctx.CFG.colors.dragon, 10, 220);
    ctx.emit('skillExplosion', { kind: 'dragonFire', x: m.x, y: m.y, radius: R });
    return true;
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(CL, clawPool); recycle(BR, breathPool); recycle(SPR, spiritPool);
      s.claws = CL = []; s.dragonBreaths = BR = []; s.dragonSpirits = SPR = []; s.rider = null; clawFlip = 1;
    },
    update: function (dt) { updateClaws(dt); updateBreaths(dt); updateSpirits(dt); updateRider(dt); },
    casters: { dragonBreath: castBreath, dragonSpirit: castSpirit, dragonRider: castRider },
    finishers: { dragonRider: finishRider },
    shots: { dragonFire: fireballShot },
    weapons: { dragonClaw: fireClaw }
  });
})(window.Game);
