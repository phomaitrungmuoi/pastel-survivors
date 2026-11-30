window.Game = window.Game || {};

// el-angel.js — hệ Thiên thần (SPEC §20.6). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Cung thiên sứ (modes 2, chuột phải đổi): mode 0 = mũi tên (đạn kind 'arrow') + mưa tên rơi sau rainDelay (Đa nòng +2 mũi);
//   mode 1 (gồng, không giảm tốc) = mũi tên xuyên tới con trỏ, nổ r 90→160 / 40→170 sát thương theo % gồng, sinh lông vũ tự tìm.
//   Q Cánh vũ (featherWings: 2 cung phình giao nhau ở con trỏ rồi đi tiếp thành chữ X) · E Thánh kiếm (holyCharge: lướt xuyên zombie, nổ nhỏ phía sau,
//   tự lướt tiếp) · R Cứu rỗi (salvation: 18 tia sáng, mỗi 0.8s 1 tia).
// State thêm: arrowRain [{x,y,t,delay,fall,r,dmg}], wingFeathers [{x,y,prevX,prevY,dir,u,alpha,size,sway,t,delay,s,L1,L2,…}], holy {sx,sy,dir,length,traveled,passed,count,key,r,dmg} | null,
//   holyBlasts [{x,y,t,delay,r,dmg}], salvationRays [{x,y,t,fall,r,dmg,...}].
// skillShot kind 'holyArrow'. bullets: kind 'arrow' (mũi tên), 'feather' (lông vũ tự tìm). skillExplosion kind: 'arrowRain' · 'holyBoom' · 'holy' · 'salvation'.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-angel.js phải nạp sau core.js');

  var RAIN_FALL = 0.25, RAIN_SPREAD = 0.25, RAIN_HIT = 26;  // mũi tên mưa: giây rơi · ngẫu nhiên thêm vào delay · bán kính trúng
  var ctx, AR = null, WF = null, SR = null, HB = null;
  var rainPool = [], featherPool = [], rayPool = [], blastPool = [];
  var recoil = { left: 0, t: 0, dx: 0, dy: 0 };               // Cánh vũ: đẩy lùi mượt người chơi
  var holySeq = 0;                                           // không reset: id vụ nổ không trùng id cũ còn trên zombie tái dùng
  var sal = { n: 0, t: 0 };                                  // chuỗi tia Cứu rỗi đang phóng
  var near = [], buf = [];

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }
  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }
  function lerp(a, b, u) { return a + (b - a) * u; }

  // ---------------------------------------------------------------- Vũ khí Cung thiên sứ
  function fireBow(p, wd, st, charge) {
    var inp = ctx.state.input;
    if (p.weaponMode === wd.chargeMode) return fireHoly(p, wd, st, charge);
    var muzzle = p.size / 2 + 4, a = p.aimAngle;                // mode 0: 1 mũi tên + mưa tên
    ctx.spawnBullet(p.x + Math.cos(a) * muzzle, p.y + Math.sin(a) * muzzle, a);
    var n = wd.rainCount + wd.rainPerLevel * (st.multishot - 1), dmg = st.damage * wd.damageMul * wd.rainMul, cx = inp.aimX, cy = inp.aimY;
    for (var i = 0; i < n && AR.length < ctx.CFG.pools.arrowRain; i++) {
      var ang = ctx.rnd() * 6.2831853, rad = Math.sqrt(ctx.rnd()) * wd.rainRadius;
      var o = rainPool.pop() || { x: 0, y: 0, t: 0, delay: 0, fall: 0, r: 0, dmg: 0 };
      o.x = cx + Math.cos(ang) * rad; o.y = cy + Math.sin(ang) * rad;
      o.t = 0; o.delay = wd.rainDelay + ctx.rnd() * RAIN_SPREAD; o.fall = RAIN_FALL; o.r = RAIN_HIT; o.dmg = dmg;
      AR.push(o);
    }
    return true;
  }

  function updateRain(dt) {
    for (var i = AR.length - 1; i >= 0; i--) {
      var o = AR[i];
      o.t += dt;
      if (o.t < o.delay + o.fall) continue;
      ctx.blast(o.x, o.y, o.r, o.dmg, 0, 0, 0);
      ctx.emit('skillExplosion', { kind: 'arrowRain', x: o.x, y: o.y, radius: o.r });
      removeAt(AR, i, rainPool);
    }
  }

  // mode 1: mũi tên xuyên bay tới con trỏ (kẹp range), nổ ở đó. u = % gồng quyết định bán kính + sát thương nổ.
  function fireHoly(p, wd, st, charge) {
    var m = ctx.newShot('holyArrow', p.weaponId);
    if (!m) return false;
    var inp = ctx.state.input, dx = inp.aimX - p.x, dy = inp.aimY - p.y, d = Math.hypot(dx, dy) || 1, dist = Math.min(d, wd.range);
    var a = Math.atan2(dy, dx), u = Math.min(1, charge / wd.maxHold);
    m.x = m.prevX = m.sx = p.x; m.y = m.prevY = m.sy = p.y; m.vx = Math.cos(a); m.vy = Math.sin(a);
    m.tx = p.x + Math.cos(a) * dist; m.ty = p.y + Math.sin(a) * dist; m.r = 10; m.traveled = 0; m.flightTime = dist;   // flightTime = quãng đường
    m.scale = u; m.pd = st.damage * wd.damageMul; m.fe = wd.feathers + wd.featherPerLevel * (st.multishot - 1);
    return true;
  }

  function holyArrowShot(m, wdUnused, dt) {
    var wd = ctx.CFG.weapons.angelBow, Z = ctx.state.zombies, step = wd.arrowSpeed * dt, last = false;
    if (m.traveled + step >= m.flightTime) { step = m.flightTime - m.traveled; last = true; }
    m.x += m.vx * step; m.y += m.vy * step; m.traveled += step;
    var sx = m.x - m.prevX, sy = m.y - m.prevY, len2 = sx * sx + sy * sy;
    ctx.hash.query((m.x + m.prevX) / 2, (m.y + m.prevY) / 2, Math.sqrt(len2) / 2 + m.r + ctx.maxR + ctx.X.hashPad, near);
    for (var k = 0; k < near.length; k++) {                    // xuyên mọi zombie: mỗi con 1 lần
      var z = Z[near[k]];
      if (z._dead || m.hits.indexOf(z.id) !== -1) continue;
      var t = len2 > 0 ? ((z.x - m.prevX) * sx + (z.y - m.prevY) * sy) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      var dx = z.x - (m.prevX + sx * t), dy = z.y - (m.prevY + sy * t), rr = z.r + m.r;
      if (dx * dx + dy * dy >= rr * rr) continue;
      m.hits.push(z.id);
      ctx.skillDamage(z, m.pd, 0, 0, 0);
    }
    if (!last) return false;
    var R = lerp(wd.chargeRadius[0], wd.chargeRadius[1], m.scale), D = lerp(wd.chargeDamage[0], wd.chargeDamage[1], m.scale) * m.mul;
    ctx.blast(m.x, m.y, R, D, 0, 0, 0);
    ctx.homingFeathers(m.x, m.y, m.fe, wd.featherDamage * m.mul);
    ctx.spawnParticles(m.x, m.y, ctx.CFG.colors.angel, 24, 300);
    ctx.state.shake = Math.max(ctx.state.shake, 6);
    ctx.emit('skillExplosion', { kind: 'holyBoom', x: m.x, y: m.y, radius: R });
    return true;
  }

  // ---------------------------------------------------------------- Q Cánh vũ (v19: tự nhiên hơn)
  // Mỗi bên là một cánh xoè: `feathers` lông xuất phát từ các điểm rải dọc mép cánh (quạt `wingFan`° sau lưng người chơi; lông ngoài mép xa thân hơn).
  // Mỗi lông có quỹ đạo Bézier bậc 2 RIÊNG: S → T với điều khiển lệch ±(0.3–0.5)·|AB| (phình ra phía cánh của nó), đích T rải trong r `spreadR` quanh B (con trỏ).
  // Tốc độ ±15%, ease-in 0.1s, xuất phát lệch 0–0.12s (gần thân đi trước). Qua đích: đi thêm 80–140px theo tiếp tuyến, CHẬM DẦN, lượn lắc (sin ±6°) và MỜ
  // dần như lông rơi. Trường cho Render: x,y,prevX,prevY,dir (hướng bay đã gồm lắc), u 0..1 tiến độ, alpha 0..1, size 0.85–1.15, sway (rad), t, delay.
  function castWings(slot, def) {
    var p = ctx.state.player, c = ctx.aimPoint(def.range), dx = c.x - p.x, dy = c.y - p.y, ab = Math.hypot(dx, dy);
    var bx = c.x, by = c.y, a = ab > 1e-3 ? Math.atan2(dy, dx) : ctx.aimAngleNow(), nx = -Math.sin(a), ny = Math.cos(a), mul = ctx.dmgMul();
    var back = a + Math.PI, side = ctx.area(def.side), n = def.feathers, abLen = Math.max(ab, 80);
    for (var sg = -1; sg <= 1; sg += 2) {
      for (var i = 0; i < n && WF.length < ctx.CFG.pools.wingFeathers; i++) {
        var q = n > 1 ? i / (n - 1) : 0;                                           // 0 = gần thân, 1 = mép cánh
        var ang = back + sg * (15 + q * def.wingFan) * Math.PI / 180, rad = side * (0.35 + 0.65 * q);
        var sx = p.x + Math.cos(ang) * rad, sy = p.y + Math.sin(ang) * rad;
        var ta = ctx.rnd() * 6.2831853, tr = Math.sqrt(ctx.rnd()) * def.spreadR;
        var tx = bx + Math.cos(ta) * tr, ty = by + Math.sin(ta) * tr;
        var bulge = (def.bulgeMin + ctx.rnd() * (def.bulgeMax - def.bulgeMin)) * abLen;
        var qx = (sx + tx) / 2 + nx * sg * bulge, qy = (sy + ty) / 2 + ny * sg * bulge;
        var ux = tx - qx, uy = ty - qy, ul = Math.hypot(ux, uy) || 1;               // tiếp tuyến tại đích
        var L1 = 0, px = sx, py = sy;
        for (var k = 1; k <= 12; k++) {
          var u = k / 12, v = 1 - u, X = v * v * sx + 2 * v * u * qx + u * u * tx, Y = v * v * sy + 2 * v * u * qy + u * u * ty;
          L1 += Math.hypot(X - px, Y - py); px = X; py = Y;
        }
        var f = featherPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, sx: 0, sy: 0, qx: 0, qy: 0, bx: 0, by: 0, tx: 0, ty: 0, L1: 1, L2: 0, s: 0, u: 0, dir: 0,
                                       alpha: 1, size: 1, sway: 0, swayPh: 0, spd: 1, t: 0, t2: 0, delay: 0, dmg: 0, hits: [] };
        f.sx = sx; f.sy = sy; f.qx = qx; f.qy = qy; f.bx = tx; f.by = ty; f.tx = ux / ul; f.ty = uy / ul;
        f.L1 = Math.max(1, L1); f.L2 = def.overMin + ctx.rnd() * (def.overMax - def.overMin);
        f.x = f.prevX = sx; f.y = f.prevY = sy; f.s = 0; f.u = 0; f.t = 0; f.t2 = 0; f.alpha = 1; f.sway = 0; f.swayPh = ctx.rnd() * 6.2831853;
        f.size = 0.85 + ctx.rnd() * 0.3; f.spd = 1 + (ctx.rnd() * 2 - 1) * def.speedJitter; f.delay = q * def.delayMax;
        f.dir = Math.atan2(qy - sy, qx - sx); f.dmg = def.damage * mul; f.hits.length = 0;
        WF.push(f);
      }
    }
    recoil.left = def.recoil; recoil.t = def.recoilTime; recoil.dx = -Math.cos(a); recoil.dy = -Math.sin(a);   // lùi mượt recoil px trong recoilTime giây
  }

  function updateRecoil(dt) {
    if (recoil.t <= 0) return;
    var p = ctx.state.player, h = p.size / 2;
    var step = Math.min(dt, recoil.t), mv = recoil.left * step / recoil.t;
    p.x = p.x + recoil.dx * mv; p.y = p.y + recoil.dy * mv;
    recoil.left -= mv; recoil.t -= step;
  }

  function updateFeathers(dt) {
    var def = ctx.CFG.skills.featherWings, Z = ctx.state.zombies, SWAY = 6 * Math.PI / 180;
    for (var i = WF.length - 1; i >= 0; i--) {
      var f = WF[i];
      if (f.delay > 0) { f.delay -= dt; continue; }
      var ox = f.x, oy = f.y, v;
      f.prevX = f.x; f.prevY = f.y;
      f.t += dt;
      if (f.s <= f.L1) {                                                          // trên cung Bézier: ease-in 0.1s đầu
        v = def.speed * f.spd * (0.25 + 0.75 * Math.min(1, f.t / def.easeIn));
        f.s += v * dt;
        if (f.s <= f.L1) {
          var u = f.s / f.L1, w = 1 - u;
          f.x = w * w * f.sx + 2 * w * u * f.qx + u * u * f.bx; f.y = w * w * f.sy + 2 * w * u * f.qy + u * u * f.by;
        } else { f.x = f.bx; f.y = f.by; }
        f.sway = 0;
      } else {                                                                    // qua đích: chậm dần, lượn lắc ±6°, mờ dần như lông rơi
        var o2 = f.s - f.L1, fall = Math.min(1, o2 / f.L2);
        v = def.speed * f.spd * Math.max(0.12, 1 - fall * 0.88);
        f.s += v * dt; f.t2 += dt;
        o2 = f.s - f.L1; fall = Math.min(1, o2 / f.L2);
        f.sway = Math.sin(f.t2 * 9 + f.swayPh) * SWAY * Math.min(1, f.t2 / 0.15);
        var ca = Math.cos(f.sway), sa = Math.sin(f.sway), hx = f.tx * ca - f.ty * sa, hy = f.tx * sa + f.ty * ca;
        f.x = f.bx + hx * o2; f.y = f.by + hy * o2;                               // đi theo tiếp tuyến đã xoay nhẹ
        f.alpha = 1 - fall;
      }
      if (Math.abs(f.x - ox) + Math.abs(f.y - oy) > 1e-6) f.dir = Math.atan2(f.y - oy, f.x - ox);
      f.u = Math.min(1, f.s / (f.L1 + f.L2));
      if (f.alpha > 0.15) {                                                       // lông còn rõ mới gây sát thương
        ctx.hash.query(f.x, f.y, def.hitRadius + ctx.maxR + ctx.X.hashPad, near);
        for (var k = 0; k < near.length; k++) {
          var z = Z[near[k]];
          if (z._dead || f.hits.indexOf(z.id) !== -1) continue;
          var dx = z.x - f.x, dy = z.y - f.y, rr = z.r + def.hitRadius;
          if (dx * dx + dy * dy > rr * rr) continue;
          f.hits.push(z.id);
          ctx.skillDamage(z, f.dmg, 0, 0, 0);
        }
      }
      if (f.s >= f.L1 + f.L2 || f.t2 > 1.4) removeAt(WF, i, featherPool);
    }
  }

  // ---------------------------------------------------------------- E Thánh kiếm (v15)
  // Lướt dashDist theo hướng con trỏ lúc bắt đầu lượt, tốc speed, bất tử, xuyên qua zombie. Mỗi zombie bị lướt qua (1 lần / lượt) để lại
  // vụ nổ nhỏ ngay tại chỗ nó sau blastDelay. Hết lượt: nếu đã qua ≥ 1 zombie → lướt tiếp theo con trỏ HIỆN TẠI (tối đa maxReact lần); không thì dừng.
  function beginDash(h, def, keepDir) {
    var p = ctx.state.player;
    h.sx = p.x; h.sy = p.y; h.length = def.dashDist; h.traveled = 0; h.passed = 0; h.run = ++holySeq;
    if (!keepDir) h.dir = ctx.aimAngleNow();
    h.t = 0; h.speedFrac = def.startFrac; h.pause = 0;
  }

  function castHoly(slot, def, key) {
    var s = ctx.state, p = s.player;
    var h = s.holy || (s.holy = { sx: 0, sy: 0, dir: 0, length: 0, traveled: 0, passed: 0, run: 0, count: 1, key: '', r: 0, dmg: 0, healed: 0, t: 0, speedFrac: 1, pause: 0 });
    h.count = 1; h.healed = 0; h.key = key; h.r = ctx.area(def.radius); h.dmg = def.damage * ctx.dmgMul();
    beginDash(h, def, false);
    slot.window = 999;                                         // hồi chiêu đứng cho tới lúc dừng ("tính từ lúc dừng")
    p.shield = Math.max(p.shield, 0.1);
    if (p.dashTime > 0) p.dashTime = -1;
  }

  function stopHoly() {
    var s = ctx.state, h = s.holy;
    if (!h) return;
    s.player.skills[h.key].window = 0;
    if (h.count > ctx.CFG.skills.holyCharge.maxReact) s.stats.holyFull = true;   // thành tựu: lướt hết số lần tối đa
    s.player.shield = Math.max(s.player.shield, 0.1);
    s.holy = null;
  }

  function addBlast(x, y, h, def) {
    if (HB.length >= ctx.CFG.pools.holyBlasts) return;
    var o = blastPool.pop() || { x: 0, y: 0, t: 0, delay: 0, r: 0, dmg: 0 };
    o.x = x; o.y = y; o.t = 0; o.delay = def.blastDelay; o.r = h.r; o.dmg = h.dmg;
    HB.push(o);
  }

  // Chuyển động tự nhiên (v20c): tốc độ theo đường cong — ease-out `accelTime` đầu (startFrac → 1), giảm tốc ở `decelFrac` quãng cuối (về endFrac);
  // hướng lái dần theo con trỏ (≤ steerRate rad/s) nên đường lướt hơi cong; giữa 2 lượt tự lướt nghỉ `restTime`: đứng yên, hướng xoay mượt sang con trỏ.
  // Render: holy.speedFrac (0..1 so với CONFIG speed), holy.pause (giây nghỉ còn lại, > 0 = đang nghỉ), holy.dir = hướng hiện tại, holy.t = giây của lượt.
  function turnToward(h, rate, dt) {
    var d = ctx.aimAngleNow() - h.dir;
    d -= 6.2831853 * Math.round(d / 6.2831853);
    var lim = rate * dt;
    h.dir += d > lim ? lim : d < -lim ? -lim : d;
  }

  function updateHoly(dt) {
    var s = ctx.state, h = s.holy, p = s.player;
    if (!h) return;
    var def = ctx.CFG.skills.holyCharge, Z = s.zombies, hh = p.size / 2;
    p.vx = 0; p.vy = 0; p.shield = Math.max(p.shield, 0.1); p.noFire = Math.max(p.noFire, 0.1);
    if (h.pause > 0) {                                          // nghỉ giữa 2 lượt: đứng, xoay mượt (hằng số thời gian ngắn) sang hướng con trỏ
      var d0 = ctx.aimAngleNow() - h.dir; d0 -= 6.2831853 * Math.round(d0 / 6.2831853);
      h.dir += d0 * (1 - Math.exp(-def.restTurn * dt));
      h.pause -= dt;
      if (h.pause > 0) { h.speedFrac = 0; return; }
      h.pause = 0; beginDash(h, def, true);
      return;
    }
    h.t += dt;
    turnToward(h, def.steerRate, dt);
    var p01 = h.traveled / h.length, frac = def.startFrac + (1 - def.startFrac) * (1 - Math.pow(1 - Math.min(1, h.t / def.accelTime), 2));
    if (p01 > 1 - def.decelFrac) frac = Math.min(frac, 1 - (1 - def.endFrac) * Math.min(1, (p01 - (1 - def.decelFrac)) / def.decelFrac));
    h.speedFrac = frac;
    var step = Math.min(def.speed * frac * dt, h.length - h.traveled);
    p.x += Math.cos(h.dir) * step; p.y += Math.sin(h.dir) * step; h.traveled += step;
    for (var i = 0; i < Z.length; i++) {                        // zombie bị lướt qua: gần vị trí người chơi ≤ size/2 + z.r, mỗi con 1 lần / lượt
      var z = Z[i];
      if (z._dead || z._holyRun === h.run) continue;
      var dx = z.x - p.x, dy = z.y - p.y, rr = p.size / 2 + z.r;
      if (dx * dx + dy * dy > rr * rr) continue;
      z._holyRun = h.run; h.passed++;
      if (h.healed < def.healCap) h.healed += ctx.healPlayer(Math.min(def.healPerPass, def.healCap - h.healed));   // v16: hồi máu mỗi zombie lướt qua (trần healCap / lần dùng)
      addBlast(z.x, z.y, h, def);
    }
    if (h.traveled < h.length - 1e-6) return;
    if (h.passed >= 1 && h.count <= def.maxReact) { h.count++; h.pause = def.restTime; h.speedFrac = 0; return; }   // tái kích hoạt theo con trỏ sau khi nghỉ
    stopHoly();
  }


  function updateBlasts(dt) {
    for (var i = HB.length - 1; i >= 0; i--) {
      var o = HB[i];
      o.t += dt;
      if (o.t < o.delay) continue;
      ctx.blast(o.x, o.y, o.r, o.dmg, 0, 0, 0);
      ctx.spawnParticles(o.x, o.y, ctx.CFG.colors.angel, 8, 200);
      ctx.emit('skillExplosion', { kind: 'holy', x: o.x, y: o.y, radius: o.r });
      removeAt(HB, i, blastPool);
    }
  }

  // ---------------------------------------------------------------- R Cứu rỗi
  function castSalvation(slot, def) { sal.n = def.rays; sal.t = 0; }

  function launchRay(def) {
    var s = ctx.state, Z = s.zombies, V = ctx.CFG.view, cam = s.camera, cnt = 0, pick = null;
    for (var i = 0; i < Z.length; i++) {                      // chọn ngẫu nhiên đều 1 zombie trong khung nhìn (reservoir)
      var z = Z[i];
      if (z._dead || Math.abs(z.x - cam.x) > V.w / 2 || Math.abs(z.y - cam.y) > V.h / 2) continue;
      cnt++;
      if (ctx.rnd() * cnt < 1) pick = z;
    }
    if (!pick || SR.length >= ctx.CFG.pools.salvationRays) return;
    var o = rayPool.pop() || { x: 0, y: 0, t: 0, fall: 0, r: 0, dmg: 0, fe: 0, fd: 0 };
    o.x = pick.x; o.y = pick.y; o.t = 0; o.fall = def.fallTime; o.r = ctx.area(def.radius); o.dmg = def.damage * ctx.dmgMul();
    o.fe = def.feathersMin + Math.floor(ctx.rnd() * (def.feathersMax - def.feathersMin + 1)); o.fd = def.featherDamage * ctx.dmgMul();
    SR.push(o);
  }

  function updateSalvation(dt) {
    var def = ctx.CFG.skills.salvation;
    if (sal.n > 0) {
      ctx.state.player.noFire = Math.max(ctx.state.player.noFire, 0.1);   // v22: Cứu rỗi chỉ thả lông vũ — không bắn đòn đánh vũ khí trong lúc các tia rơi
      sal.t -= dt;
      while (sal.t <= 0 && sal.n > 0) { launchRay(def); sal.n--; sal.t += def.interval; }
    }
    for (var i = SR.length - 1; i >= 0; i--) {
      var o = SR[i];
      o.t += dt;
      if (o.t < o.fall) continue;
      ctx.blast(o.x, o.y, o.r, o.dmg, 0, 0, 0);
      ctx.homingFeathers(o.x, o.y, o.fe, o.fd);
      ctx.spawnParticles(o.x, o.y, ctx.CFG.colors.angel, 12, 240);
      ctx.emit('skillExplosion', { kind: 'salvation', x: o.x, y: o.y, radius: o.r });
      removeAt(SR, i, rayPool);
    }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(AR, rainPool); recycle(WF, featherPool); recycle(SR, rayPool); recycle(HB, blastPool);
      s.arrowRain = AR = []; s.wingFeathers = WF = []; s.salvationRays = SR = []; s.holyBlasts = HB = []; s.holy = null;
      sal.n = 0; recoil.t = 0; recoil.left = 0;
    },
    savePrev: function () { for (var i = 0; i < WF.length; i++) { WF[i].prevX = WF[i].x; WF[i].prevY = WF[i].y; } },
    update: function (dt) { updateRain(dt); updateRecoil(dt); updateFeathers(dt); updateHoly(dt); updateBlasts(dt); updateSalvation(dt); },
    casters: { featherWings: castWings, holyCharge: castHoly, salvation: castSalvation },
    shots: { holyArrow: holyArrowShot },
    weapons: { angelBow: fireBow }
  });
})(window.Game);
