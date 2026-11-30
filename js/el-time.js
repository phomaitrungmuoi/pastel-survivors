window.Game = window.Game || {};

// el-time.js — hệ Thời gian (SPEC §22.3). Nạp SAU core.js (và core-effects.js); đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Kim đồng hồ: đạn kind 'needle' mảnh, làm chậm 15%; mỗi zombie đếm z.ticks, trúng lần thứ 4 → kết liễu (boss: ngưng đọng 0.4s) — Core xử lý qua weapons.clockHand.
//   Q Đồng hồ cát (hourglass: nội tại lưu bóng mỗi 1s, kích hoạt → về bóng cũ nhất 7s trước, các bóng khác nổ) · E Bánh răng thời gian (clockwork: kim giờ/phút quét zombie, hết giờ 12 vạch nổ + ngưng đọng)
//   · R Ngưng đọng thời gian (timeStop: 4s mọi zombie đứng im, sát thương tích luỹ rồi ×1.5, tạm dừng sinh quái).
// State thêm: shadows [{x,y,age}] (bóng nội tại, tối đa 7), clockworks [{x,y,r,t,dur,a0,…}] (kim giờ góc a0+2π·t/dur, kim phút a0+4π·t/dur), state.timeStop {t,max} | null.
// skillExplosion kind: 'clockwork' · 'chime' · 'shadow' (bóng nổ) · 'rewind' (về bóng cũ nhất) (hết ngưng đọng, radius lan toàn màn hình). Event skillChannel {id:'timeStop', key, time, active}.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-time.js phải nạp sau core.js');

  var ctx, SH = null, CW = null;
  var shPool = [], cwPool = [], buf = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }
  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }

  // ---------------------------------------------------------------- Q Đồng hồ cát (v21: làm lại)
  // NỘI TẠI (khi kỹ năng nằm ở bất kỳ ô nào): mỗi shadowInterval giây lưu 1 bóng của người chơi, giữ tối đa shadowCount bóng (7s gần nhất, state.shadows [{x,y,age}]).
  // KÍCH HOẠT: người chơi dịch chuyển về bóng CŨ NHẤT (7s trước), TẤT CẢ bóng PHÁT NỔ cùng lúc (r radius·area, damage). cd 17s.
  var shAcc = 0;
  function hasHourglass() {
    var sk = ctx.state.player.skills, ks = ['Q', 'E', 'F'];
    for (var i = 0; i < ks.length; i++) if (sk[ks[i]] && sk[ks[i]].id === 'hourglass') return true;
    return false;
  }

  function updateShadows(dt) {
    var def = ctx.CFG.skills.hourglass, p = ctx.state.player, i;
    for (i = 0; i < SH.length; i++) SH[i].age += dt;
    if (!hasHourglass()) { if (SH.length) { while (SH.length) shPool.push(SH.pop()); } shAcc = 0; return; }
    shAcc += dt;
    if (shAcc < def.shadowInterval - dt / 2) return;
    shAcc = 0;
    var o = shPool.pop() || { x: 0, y: 0, age: 0 };
    o.x = p.x; o.y = p.y; o.age = 0;
    SH.push(o);
    while (SH.length > def.shadowCount) shPool.push(SH.shift());   // quá 7 bóng → bỏ bóng cũ nhất
  }

  function castHourglass(slot, def) {
    if (!SH.length) return;                                    // chưa có bóng nào: không làm gì (vẫn tính hồi chiêu)
    var p = ctx.state.player, target = SH[0], R = ctx.area(def.radius), dmg = def.damage * ctx.dmgMul(), i;
    var tx = target.x, ty = target.y;
    for (i = 0; i < SH.length; i++) {                          // v22 (mục 23): tất cả bóng (7) nổ cùng lúc, kể cả bóng cũ nhất nơi người chơi về
      ctx.blast(SH[i].x, SH[i].y, R, dmg, 0, 0, ctx.X.blastKnock);
      ctx.spawnParticles(SH[i].x, SH[i].y, ctx.CFG.colors.time, 12, 220);
      ctx.emit('skillExplosion', { kind: 'shadow', x: SH[i].x, y: SH[i].y, radius: R });
    }
    while (SH.length) shPool.push(SH.pop());
    shAcc = 0;
    ctx.warp(tx, ty);                                          // dịch chuyển về chỗ 7s trước (event playerWarp)
    p.vx = 0; p.vy = 0; p.shield = Math.max(p.shield, 0.3);
    if (p.dashTime > 0) p.dashTime = -1;
    ctx.emit('skillExplosion', { kind: 'rewind', x: tx, y: ty, radius: R });
  }

  // ---------------------------------------------------------------- E Bánh răng thời gian (thay Tua ngược, v18)
  // Mặt đồng hồ khổng lồ bán kính r tại con trỏ. Kim giờ quét 1 vòng, kim phút 2 vòng trong dur giây: zombie bị kim quét qua (tâm zombie cắt
  // đường kim) nhận hitDamage mỗi lần. Hết giờ: 12 vạch số nổ — toàn mặt nổ burstDamage + ngưng đọng `stop` giây.
  function castClockwork(slot, def) {
    if (CW.length >= ctx.CFG.pools.clockworks) return;
    var t = ctx.aimPoint(def.range), mul = ctx.dmgMul();
    var o = cwPool.pop() || { x: 0, y: 0, r: 0, t: 0, dur: 0, a0: 0, hit: 0, burst: 0, stop: 0 };
    o.x = t.x; o.y = t.y; o.r = ctx.area(def.radius); o.t = 0; o.dur = def.sweepTime; o.a0 = -Math.PI / 2;   // kim bắt đầu ở số 12
    o.hit = def.hitDamage * mul; o.burst = def.burstDamage * mul; o.stop = def.stop;
    CW.push(o);
  }

  var TWO_PI = 6.2831853;
  function sweepHand(o, a1, a2) {                            // zombie có góc (so với tâm) nằm trong (a1, a2] bị quét
    var da = a2 - a1;
    ctx.zombiesInCircle(o.x, o.y, o.r, buf);
    for (var i = 0; i < buf.length; i++) {
      var z = buf[i], ang = Math.atan2(z.y - o.y, z.x - o.x), d = ang - a1;
      d -= TWO_PI * Math.floor(d / TWO_PI);                  // 0..2π
      if (d > 0 && d <= da) ctx.skillDamage(z, o.hit, 0, 0, 0);
    }
  }

  function updateClockworks(dt) {
    for (var i = CW.length - 1; i >= 0; i--) {
      var o = CW[i], t0 = o.t;
      o.t = Math.min(o.dur, o.t + dt);
      var u0 = t0 / o.dur, u1 = o.t / o.dur;
      sweepHand(o, o.a0 + TWO_PI * u0, o.a0 + TWO_PI * u1);              // kim giờ: 1 vòng
      sweepHand(o, o.a0 + 2 * TWO_PI * u0, o.a0 + 2 * TWO_PI * u1);      // kim phút: 2 vòng
      if (o.t < o.dur) continue;
      ctx.zombiesInCircle(o.x, o.y, o.r, buf);
      for (var k = 0; k < buf.length; k++) { ctx.applyTimeStop(buf[k], o.stop); ctx.skillDamage(buf[k], o.burst, o.x, o.y, 0); }
      ctx.spawnParticles(o.x, o.y, ctx.CFG.colors.time, 24, 320);
      ctx.state.shake = Math.max(ctx.state.shake, 8);
      ctx.emit('skillExplosion', { kind: 'clockwork', x: o.x, y: o.y, radius: o.r });
      removeAt(CW, i, cwPool);
    }
  }

  // ---------------------------------------------------------------- R Ngưng đọng thời gian
  function castTimeStop(slot, def, key) {
    ctx.state.timeStop = { t: 0, max: ctx.dur(def.duration), key: key };
    ctx.emit('skillChannel', { key: key, id: slot.id, time: def.duration, active: true });
  }

  function updateTimeStop(dt) {
    var s = ctx.state, ts = s.timeStop;
    if (!ts) return;
    var def = ctx.CFG.skills.timeStop, Z = s.zombies, i;
    ts.t += dt;
    if (ts.t < ts.max) {                                       // mọi zombie (kể cả mới sinh) đứng im; sát thương nhận được tích luỹ (Core.takeDmg)
      var rem = ts.max - ts.t + 0.05;
      for (i = 0; i < Z.length; i++) if (!Z[i]._dead && Z[i].stopTime < rem) Z[i].stopTime = rem;
      return;
    }
    s.timeStop = null;                                         // trước khi áp: sát thương áp thẳng, không tích luỹ nữa
    for (i = 0; i < Z.length; i++) {
      if (Z[i]._dead) continue;
      Z[i].stopTime = 0;
      ctx.releaseStored(Z[i], def.mul);
    }
    var p = s.player;
    s.shake = Math.max(s.shake, 10);
    ctx.emit('skillExplosion', { kind: 'chime', x: p.x, y: p.y, radius: Math.hypot(ctx.CFG.view.w, ctx.CFG.view.h) });
    ctx.emit('skillChannel', { key: ts.key, id: 'timeStop', time: 0, active: false });
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(SH, shPool); recycle(CW, cwPool); shAcc = 0;
      s.shadows = SH = []; s.clockworks = CW = []; s.timeStop = null;
    },
    update: function (dt) { updateShadows(dt); updateClockworks(dt); updateTimeStop(dt); },
    casters: { hourglass: castHourglass, clockwork: castClockwork, timeStop: castTimeStop }
  });
})(window.Game);
