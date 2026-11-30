window.Game = window.Game || {};

// core-effects.js — trạng thái hiệu ứng + hình dạng dùng chung (tách từ core.js, KHÔNG đổi hành vi). Nạp SAU core.js, TRƯỚC js/el-*.js.
//   Choáng/chậm/tăng tốc/thiêu đốt, lạnh + đóng băng, nổ lan (splash), điểm-trong-hình (cone/rect/hex/square/semicircle) + skillShape,
//   nhảy (startJump) và dịch chuyển (warp) của người chơi. Gắn vào ctx của Core (CTX.*) qua registerElement.init.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('core-effects.js phải nạp sau core.js');

  var ctx;
  var near2 = [], near3 = [], near4 = [], near5 = [];           // scratch riêng cho splash() / zombiesInShape() / zombiesInCircle()

  function applyStun(z, t) {                                  // giữ max; boss chỉ nhận 50% thời gian
    if (z.type === 'boss') t *= 0.5;
    if (t > z.stunTime) z.stunTime = t;
  }

  function slowPlayer(mul, t) {                               // giữ mức chậm mạnh nhất / thời gian dài nhất
    var p = ctx.state.player;
    if (p.slowTime <= 0 || mul < p.slowMul) p.slowMul = mul;
    if (t > p.slowTime) p.slowTime = t;
  }

  function hastePlayer(mul, t) {
    var p = ctx.state.player;
    if (p.hasteTime <= 0 || mul > p.hasteMul) p.hasteMul = mul;
    if (t > p.hasteTime) p.hasteTime = t;
  }

  function applyBurn(z, dps, t) {                             // giữ max của thời gian và dps
    var rf = ctx.state.relicFx;                               // relic Lửa địa ngục: hiệu quả đốt +15%, thời gian +1s
    if (rf && rf.dotMul) { dps *= rf.dotMul; t += rf.dotAdd || 0; }
    if (t > z.burnTime) z.burnTime = t;
    if (dps > z.burnDps) z.burnDps = dps;
  }

  function applySlow(z, s, t) {                               // giữ max của độ chậm và thời gian
    if (s > z.slow) z.slow = s;
    if (t > z.slowTime) z.slowTime = t;
  }

  // ---------------------------------------------------------------- cơ chế dùng chung v9 (SPEC §15.2)
  // Choáng + cờ frozenTime (Render vẽ khối băng). Boss nhận 50% thời gian, trừ khi full = true (Đóng băng vĩnh cửu).
  // Chói lóa (v14): chậm 20%, nhận +20% sát thương từ mọi nguồn (Core nhân trong skillDamage/đạn/dot/burn) trong `time` giây.
  function applyDazzle(z, time) {
    applySlow(z, ctx.CFG.dazzle.slow, time);
    if (time > z.dazzleTime) z.dazzleTime = time;
  }

  // Lông vũ tự tìm (v14): n lông bay ngẫu nhiên rồi xoay dần tới zombie gần nhất (bullets kind 'feather'); dmg đã nhân sẵn.
  function homingFeathers(x, y, n, dmg) {
    var F = ctx.CFG.feathers;
    for (var i = 0; i < n; i++) {
      var b = ctx.spawnLeaf(x, y, ctx.rnd() * 6.2831853, F.speed, dmg, 0, 1, null, F.turnRate, F.range);
      if (!b) return;
      b.kind = 'feather'; b.life = F.life;
    }
  }

  // Acid (v18): độc acidDps (= acid.dps × dmgMul lúc nhiễm) mỗi giây, nhận +acid.vuln sát thương (không cộng dồn với Chói lóa: lấy lớn nhất),
  // thân hoá xanh (z.acidTime > 0). Chết khi đang nhiễm → để lại vũng nhỏ (acidSpread). Làm mới = lấy max thời gian.
  function applyAcid(z, time, dpsMul) {                       // dpsMul (tuỳ chọn): Xuyên của Bình acid → +20% độc mỗi cấp
    var rf = ctx.state.relicFx;
    if (rf && rf.dotMul) { dpsMul = (dpsMul || 1) * rf.dotMul; time += rf.dotAdd || 0; }
    if (time > z.acidTime) z.acidTime = time;
    var d = ctx.CFG.acid.dps * ctx.dmgMul() * (dpsMul || 1);
    if (d > z.acidDps) z.acidDps = d;
  }

  // Dễ tổn thương (v18): nhận thêm sát thương ×mul trong `time` giây (gộp với Chói lóa/acid: lấy lớn nhất).
  function applyVulnerable(z, time, mul) {
    if (time > z.vulnTime) z.vulnTime = time;
    if (z.vulnTime > 0 && mul > z.vulnMul) z.vulnMul = mul;
  }

  // Vũng acid (state.acidPuddles): zombie đứng trong bị nhiễm acid `infect` giây (làm mới mỗi step). spread = true → vũng "lây" từ zombie chết (tối đa acid.maxSpread).
  var AP = null, puddlePool = [];
  function addAcidPuddle(x, y, r, life, infect, spread, dpsMul) {
    if (AP.length >= ctx.CFG.pools.acidPuddles) return null;
    if (spread) { var n = 0; for (var i = 0; i < AP.length; i++) if (AP[i].spread) n++; if (n >= ctx.CFG.acid.maxSpread) return null; }
    var p = puddlePool.pop() || { x: 0, y: 0, r: 0, life: 0, maxLife: 0, infect: 0, spread: false, dpsMul: 1 };
    p.x = x; p.y = y; p.r = r; p.life = p.maxLife = life; p.infect = infect; p.spread = !!spread; p.dpsMul = dpsMul || 1;
    AP.push(p);
    return p;
  }
  function acidSpread(x, y) { var A = ctx.CFG.acid; addAcidPuddle(x, y, A.puddleRadius, A.puddleTime, A.infect, true); }

  function updateAcidPuddles(dt) {
    for (var i = AP.length - 1; i >= 0; i--) {
      var p = AP[i];
      p.life -= dt;
      if (p.life <= 0) { var last = AP.pop(); if (i < AP.length) AP[i] = last; puddlePool.push(p); continue; }
      zombiesInCircle(p.x, p.y, p.r, near5);
      var ps = ctx.CFG.acid.puddleSlow || 0;   // v23b: vũng acid làm chậm
      for (var k = 0; k < near5.length; k++) { applyAcid(near5[k], p.infect, p.dpsMul); if (ps) applySlow(near5[k], ps, 0.3); }
    }
  }

  // Ngưng đọng (v16): đứng im hoàn toàn, không gây sát thương chạm (z.stopTime). Boss: thời gian ×0.5.
  function applyTimeStop(z, time) {
    var t = z.type === 'boss' ? time * 0.5 : time;
    if (t > z.stopTime) z.stopTime = t;
  }

  // Hất tung (v13): bay lên cung parabol (Render dùng liftTime/liftMax), choáng time + 0.05. Boss: thời gian ×0.5 (không nhân đôi qua applyStun).
  function knockUp(z, time) {
    var t = z.type === 'boss' ? time * 0.5 : time;
    z.liftTime = z.liftMax = t;
    if (t + 0.05 > z.stunTime) z.stunTime = t + 0.05;
  }

  function freeze(z, t, full) {
    var tt = z.type === 'boss' && !full ? t * 0.5 : t;
    if (tt > z.stunTime) z.stunTime = tt;
    if (tt > z.frozenTime) z.frozenTime = tt;
  }

  // Lạnh: đủ 3 → đóng băng ice.freezeTime và về 0. chillTime = giây từ lần nhận cuối (decay trong updateBurn).
  function addChill(z, n) {
    z.chillTime = 0;
    z.chill += n;
    if (z.chill >= 3) { z.chill = 0; freeze(z, ctx.CFG.ice.freezeTime, false); }
  }

  function iceSlow(z, s, t) { applySlow(z, s, t); z._iceSlow = true; }   // làm chậm do Băng (Đóng băng vĩnh cửu nhận ra)

  // Đũa chỉ huy: nổ nhỏ quanh zombie trúng đạn (không gồm chính nó), không emit gì (tránh bão event).
  function splash(h, dmg, radius) {
    ctx.hash.query(h.x, h.y, radius + ctx.maxR + ctx.X.hashPad, near2);
    for (var k = 0; k < near2.length; k++) {
      var z = ctx.state.zombies[near2[k]];
      if (z === h || z._dead) continue;
      var dx = z.x - h.x, dy = z.y - h.y, rr = radius + z.r;
      if (dx * dx + dy * dy <= rr * rr) ctx.skillDamage(z, dmg, 0, 0, 0);
    }
    ctx.spawnParticles(h.x, h.y, ctx.CFG.colors.sound, 4, 140);
  }

  // Điểm-trong-hình cho đòn tức thời (zombie coi như hình tròn bán kính z.r). s1,s2 tuỳ hình:
  //   cone(range, góc mở RADIAN) · rect(length, width; bắt đầu tại x,y kéo dài theo dir) · hex(bán kính ngoại tiếp; đỉnh ở góc 0°, dir bỏ qua)
  //   square(half, dir bỏ qua) · semicircle(radius; nửa phía trước theo dir)
  var SQ3_2 = 0.8660254;
  function inShape(shape, z, x, y, dir, s1, s2) {
    var dx = z.x - x, dy = z.y - y, r = z.r, c, s, u, v;
    switch (shape) {
      case 'cone': {
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d > s1 + r) return false;
        if (d <= r) return true;
        var df = Math.atan2(dy, dx) - dir;
        df -= 6.2831853 * Math.round(df / 6.2831853);
        return Math.abs(df) <= s2 / 2 + Math.asin(Math.min(1, r / d));
      }
      case 'rect':
        c = Math.cos(dir); s = Math.sin(dir); u = dx * c + dy * s; v = -dx * s + dy * c;
        return u >= -r && u <= s1 + r && Math.abs(v) <= s2 / 2 + r;
      case 'hex': {
        var ax = Math.abs(dx), ay = Math.abs(dy), ap = s1 * SQ3_2 + r;      // apothem + bù bán kính (xấp xỉ)
        return ay <= ap && ax * SQ3_2 + ay * 0.5 <= ap;
      }
      case 'square': return Math.abs(dx) <= s1 + r && Math.abs(dy) <= s1 + r;
      case 'semicircle':
        if (dx * dx + dy * dy > (s1 + r) * (s1 + r)) return false;
        return dx * Math.cos(dir) + dy * Math.sin(dir) >= -r;
    }
    return false;
  }

  // Điền `out` (mảng người gọi sở hữu) bằng các zombie sống nằm trong hình. Gọi trong phase kỹ năng (hash còn hợp lệ).
  function zombiesInShape(shape, x, y, dir, s1, s2, out) {
    var bound = shape === 'rect' ? Math.sqrt(s1 * s1 + s2 * s2) : shape === 'square' ? s1 * 1.4143 : s1;
    out.length = 0;
    ctx.hash.query(x, y, bound + ctx.maxR + ctx.X.hashPad, near3);
    for (var k = 0; k < near3.length; k++) {
      var z = ctx.state.zombies[near3[k]];
      if (!z._dead && inShape(shape, z, x, y, dir, s1, s2)) out.push(z);
    }
    return out;
  }

  // Điền `out` bằng zombie sống có vòng tròn chạm hình tròn (x,y,r) — dùng trong phase kỹ năng (hash còn hợp lệ).
  function zombiesInCircle(x, y, r, out) {
    var Z = ctx.state.zombies;
    out.length = 0;
    ctx.hash.query(x, y, r + ctx.maxR + ctx.X.hashPad, near4);
    for (var k = 0; k < near4.length; k++) {
      var z = Z[near4[k]];
      if (z._dead) continue;
      var dx = z.x - x, dy = z.y - y, rr = r + z.r;
      if (dx * dx + dy * dy <= rr * rr) out.push(z);
    }
    return out;
  }

  // Báo Render vẽ hình tức thời: extra = {range, angle} | {length, width} | {radius} | {half}
  function emitShape(shape, x, y, dir, element, duration, extra) {
    var e = { shape: shape, x: x, y: y, dir: dir, element: element, duration: duration };
    if (extra) for (var k in extra) e[k] = extra[k];
    ctx.emit('skillShape', e);
  }

  // Nhảy (Trọng lực R): updatePlayer bay parabol; hết airTime đặt j.done — module tự xử lý đáp trong update() rồi đặt player.jump = null.
  function startJump(toX, toY, airTime, index, owner) {
    var p = ctx.state.player, h = p.size / 2;
    p.jump = { fromX: p.x, fromY: p.y, toX: toX, toY: toY, t: 0, airTime: airTime, index: index, done: false, owner: owner || 'gravity' };   // owner: module nào xử lý lúc đáp
    if (p.dashTime > 0) p.dashTime = -1;
    p.vx = 0; p.vy = 0;
  }

  // Dịch chuyển (Plasma E): đặt thẳng, prev = đích (không kéo vệt nội suy).
  function warp(x, y) {
    var p = ctx.state.player, h = p.size / 2, fx = p.x, fy = p.y;
    p.x = p.prevX = x; p.y = p.prevY = y;
    ctx.emit('playerWarp', { fromX: fx, fromY: fy, x: p.x, y: p.y });
  }

  Game.Core.registerElement({
    init: function (c) {
      ctx = c;
      c.applyStun = applyStun; c.applySlow = applySlow; c.applyBurn = applyBurn; c.slowPlayer = slowPlayer; c.hastePlayer = hastePlayer;
      c.freeze = freeze; c.knockUp = knockUp; c.applyDazzle = applyDazzle; c.applyAcid = applyAcid; c.applyVulnerable = applyVulnerable; c.addAcidPuddle = addAcidPuddle; c.acidSpread = acidSpread; c.applyTimeStop = applyTimeStop; c.homingFeathers = homingFeathers; c.addChill = addChill; c.iceSlow = iceSlow; c.splash = splash;
      c.inShape = inShape; c.zombiesInShape = zombiesInShape; c.zombiesInCircle = zombiesInCircle; c.emitShape = emitShape; c.startJump = startJump; c.warp = warp;
    },
    reset: function (st) { while (AP && AP.length) puddlePool.push(AP.pop()); st.acidPuddles = AP = []; },   // state.acidPuddles [{x,y,r,life,maxLife,infect,spread}]
    update: updateAcidPuddles
  });
})(window.Game);
