window.Game = window.Game || {};

// el-aurora.js — hệ Cực quang (SPEC §27.2, yêu cầu dòng 47–51). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Mọi màn (veil/wave/curtain) giảm sát thương theo quãng đã bay: 100% → 30% ở cuối tầm (DECAY).
//   Vũ khí Màn cực quang (auroraVeil): click đánh 1 bức màn bay chậm, xuyên mọi zombie; Xuyên → +20% sát thương (pierceAs 'damage'); Đa nòng → thêm màn xoè nhẹ.
//   Q Sóng cực quang (auroraWaves): 3 sóng lớn lần lượt bay theo hướng con trỏ (xoè ±fanDeg), xuyên qua gây sát thương.
//   E Cầu cực quang (auroraOrbs): lần lượt bắn 3 cầu nhiều màu tới con trỏ; nổ xong mỗi cầu phóng 3 màn cực quang ra mọi phía.
//   R Bão cực quang (auroraStorm): ô R hiện điểm cực quang (state.auroraPts, +ptPerKill (0.12)/zombie chết, tối đa 30, chỉ tích khi đang mang chiêu này).
//     Kích hoạt tiêu toàn bộ điểm: map đổi màu 10s (state.auroraTint), từ trên trời rơi N tia (N = số điểm) xuống vị trí ngẫu nhiên (hiện AOE báo trước `warn`s rồi nổ);
//     tia nổ trúng người chơi → hồi `heal` máu.
// State thêm (Render đọc): auroras [{x,y,angle,w,thick,traveled,range,kind:'veil'|'wave'|'curtain',hue,life,maxLife}] (màn đang bay; hue 0..360),
//   auroraOrbs [{x,y,sx,sy,tx,ty,t,flight,hue,r}] · auroraBolts [{x,y,t,warn,r}] (chỉ vẽ khi t ≥ 0; t < 0 = chưa xuất hiện) · auroraTint {t,max} | null · auroraPts (số).
//   skillExplosion kind: 'auroraOrb' {x,y,radius} · 'auroraBolt' {x,y,radius}. Event 'auroraStart' {duration,bolts}.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-aurora.js phải nạp sau core.js');

  var DECAY = 0.7;                                           // v24: cuối đường màn chỉ còn 30% sát thương
  var MAX_CURTAINS = 48, MAX_ORBS = 12, MAX_BOLTS = 40;
  var ctx, AU = null, OB = null, BO = null;
  var auPool = [], obPool = [], boPool = [], buf = [];
  var seqW = null, seqO = null, auSeq = 0;
  var HAS = false;                                           // đang mang Bão cực quang (cập nhật mỗi step)

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }
  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }
  function randDisc(cx, cy, R) { var a = ctx.rnd() * 6.2831853, r = Math.sqrt(ctx.rnd()) * R; return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }; }

  // ---------------------------------------------------------------- màn cực quang (hình chữ nhật mỏng vuông góc hướng bay, xuyên mọi zombie, mỗi con 1 lần)
  function addCurtain(kind, x, y, angle, speed, range, w, thick, dmg) {
    if (AU.length >= MAX_CURTAINS) return null;
    var o = auPool.pop() || { x: 0, y: 0, vx: 0, vy: 0, angle: 0, w: 0, thick: 0, speed: 0, traveled: 0, range: 0, dmg: 0, id: 0, kind: '', hue: 0, life: 0, maxLife: 0 };
    o.x = x; o.y = y; o.angle = angle; o.vx = Math.cos(angle) * speed; o.vy = Math.sin(angle) * speed; o.speed = speed;
    o.w = w; o.thick = thick; o.traveled = 0; o.range = range; o.dmg = dmg; o.id = ++auSeq; o.kind = kind; o.hue = (ctx.rnd() * 140 + 120) % 360;   // 120..260: lục → lam → tím
    o.life = o.maxLife = range / speed;
    o.hits = {};   // mỗi màn nhớ riêng các zombie đã trúng (z._auId chỉ nhớ màn cuối → các màn chồng nhau đánh lặp mỗi khung)
    AU.push(o);
    return o;
  }

  function updateCurtains(dt) {
    for (var i = AU.length - 1; i >= 0; i--) {
      var o = AU[i];
      o.x += o.vx * dt; o.y += o.vy * dt; o.traveled += o.speed * dt; o.life -= dt;
      if (o.traveled >= o.range) { removeAt(AU, i, auPool); continue; }
      var px = -Math.sin(o.angle), py = Math.cos(o.angle);     // vuông góc hướng bay: màn trải ngang
      ctx.zombiesInShape('rect', o.x - px * o.w / 2, o.y - py * o.w / 2, Math.atan2(py, px), o.w, o.thick, buf);
      for (var k = 0; k < buf.length; k++) {
        var z = buf[k];
        if (o.hits[z.id]) continue;
        o.hits[z.id] = true;
        ctx.skillDamage(z, o.dmg * (1 - DECAY * o.traveled / o.range), 0, 0, 0);   // v24: màn bay càng lâu càng yếu
      }
    }
  }

  // ---------------------------------------------------------------- vũ khí
  function fireVeil(p, wd, st) {
    var n = st.multishot, a = p.aimAngle, step = 0.18, dmg = st.damage * wd.damageMul * (1 + 0.2 * st.pierce), muzzle = p.size / 2 + 10;
    for (var k = 0; k < n; k++) {
      var ang = a + (k - (n - 1) / 2) * step;
      addCurtain('veil', p.x + Math.cos(ang) * muzzle, p.y + Math.sin(ang) * muzzle, ang, wd.speed, wd.range, wd.width, wd.thick, dmg);
    }
    return true;
  }

  // ---------------------------------------------------------------- Q Sóng cực quang
  function castWaves(slot, def) {
    seqW = { n: def.count, i: 0, t: 0, mul: ctx.dmgMul(), area: ctx.area(1) };
  }

  function updateWaves(dt) {
    if (!seqW) return;
    var def = ctx.CFG.skills.auroraWaves, p = ctx.state.player;
    seqW.t -= dt;
    while (seqW.t <= 0 && seqW.n > 0) {
      var a = ctx.aimAngleNow() + (seqW.i - (def.count - 1) / 2) * def.fanDeg * Math.PI / 180;
      addCurtain('wave', p.x + Math.cos(a) * 30, p.y + Math.sin(a) * 30, a, def.speed, def.range, def.width * seqW.area, def.thick, def.damage * seqW.mul);
      seqW.n--; seqW.i++; seqW.t += def.delay;
    }
    if (seqW.n <= 0) seqW = null;
  }

  // ---------------------------------------------------------------- E Cầu cực quang
  function castOrbs(slot, def) {
    seqO = { n: def.count, t: 0, mul: ctx.dmgMul(), area: ctx.area(1) };
  }

  function updateOrbSeq(dt) {
    if (!seqO) return;
    var def = ctx.CFG.skills.auroraOrbs, p = ctx.state.player;
    seqO.t -= dt;
    while (seqO.t <= 0 && seqO.n > 0) {
      if (OB.length < MAX_ORBS) {
        var c = ctx.aimPoint(def.range), t = randDisc(c.x, c.y, def.scatter * (seqO.n === def.count ? 0.3 : 1));
        var o = obPool.pop() || { x: 0, y: 0, sx: 0, sy: 0, tx: 0, ty: 0, t: 0, flight: 0, hue: 0, r: 0, dmg: 0, cd: 0, mul: 1, area: 1 };
        o.x = o.sx = p.x; o.y = o.sy = p.y; o.tx = t.x; o.ty = t.y; o.t = 0; o.flight = def.flight; o.hue = ctx.rnd() * 360;
        o.r = def.radius * seqO.area; o.dmg = def.damage * seqO.mul; o.cd = def.curtainDamage * seqO.mul; o.area = seqO.area;
        OB.push(o);
      }
      seqO.n--; seqO.t += def.interval;
    }
    if (seqO.n <= 0) seqO = null;
  }

  function updateOrbs(dt) {
    var def = ctx.CFG.skills.auroraOrbs;
    for (var i = OB.length - 1; i >= 0; i--) {
      var o = OB[i];
      o.t += dt;
      var u = Math.min(1, o.t / o.flight);
      o.x = o.sx + (o.tx - o.sx) * u; o.y = o.sy + (o.ty - o.sy) * u;
      if (u < 1) continue;
      ctx.blast(o.tx, o.ty, o.r, o.dmg, 0, 0, ctx.X.blastKnock * 0.4);
      ctx.spawnParticles(o.tx, o.ty, ctx.CFG.colors.crystal, 16, 280);
      ctx.emit('skillExplosion', { kind: 'auroraOrb', x: o.tx, y: o.ty, radius: o.r });
      var base = ctx.rnd() * 6.2831853;
      for (var k = 0; k < def.curtains; k++) {                 // sau khi nổ: mỗi cầu phóng 3 màn ra mọi phía
        var a = base + k * 6.2831853 / def.curtains;
        addCurtain('curtain', o.tx, o.ty, a, def.curtainSpeed, def.curtainRange, def.curtainWidth * o.area, 22, o.cd);
      }
      removeAt(OB, i, obPool);
    }
  }

  // ---------------------------------------------------------------- R Bão cực quang
  function castStorm(slot, def) {
    var s = ctx.state, n = Math.floor(s.auroraPts + 1e-9), mul = ctx.dmgMul(), area = ctx.area(1), dur = ctx.dur(def.duration);
    s.auroraPts = 0;
    s.auroraTint = { t: dur, max: dur };
    for (var i = 0; i < n && BO.length < MAX_BOLTS; i++) {
      var o = boPool.pop() || { x: 0, y: 0, t: 0, warn: 0, r: 0, dmg: 0, placed: false };
      o.warn = def.warn; o.r = def.radius * area; o.dmg = def.damage * mul; o.placed = false;
      o.t = -ctx.rnd() * Math.max(0.01, dur - def.warn);       // xuất hiện rải đều trong thời gian bão
      BO.push(o);
    }
    ctx.emit('auroraStart', { duration: dur, bolts: n });
  }

  function updateBolts(dt) {
    var s = ctx.state, def = ctx.CFG.skills.auroraStorm, p = s.player;
    for (var i = BO.length - 1; i >= 0; i--) {
      var o = BO[i];
      o.t += dt;
      if (o.t < 0) continue;
      if (!o.placed) { 
        var hw = 440, hh = 300, W = ctx.CFG.world;   // §29.6: rơi trong ±(440,300) quanh người chơi
        o.x = Math.max(0, Math.min(W.w, p.x + (ctx.rnd() * 2 - 1) * hw)); o.y = Math.max(0, Math.min(W.h, p.y + (ctx.rnd() * 2 - 1) * hh)); o.placed = true;
      }   // chọn chỗ rơi lúc xuất hiện
      if (o.t < o.warn) continue;
      ctx.blast(o.x, o.y, o.r, o.dmg, 0, 0, ctx.X.blastKnock * 0.5);
      var dx = p.x - o.x, dy = p.y - o.y, rr = o.r + p.size / 2;
      if (dx * dx + dy * dy <= rr * rr) ctx.healPlayer(def.heal);   // tia nổ trúng người chơi: hồi máu nhỏ
      ctx.spawnParticles(o.x, o.y, ctx.CFG.colors.crystal, 14, 300);
      ctx.state.shake = Math.max(ctx.state.shake, 3);
      ctx.emit('skillExplosion', { kind: 'auroraBolt', x: o.x, y: o.y, radius: o.r });
      removeAt(BO, i, boPool);
    }
    if (s.auroraTint) { s.auroraTint.t -= dt; if (s.auroraTint.t <= 0) s.auroraTint = null; }
  }

  function hasStorm() {
    var sk = ctx.state.player.skills;
    return sk.R.id === 'auroraStorm' || sk.Q.id === 'auroraStorm' || sk.E.id === 'auroraStorm' || sk.F.id === 'auroraStorm';
  }

  Game.Events.on('zombieKilled', function () {
    if (!ctx || !ctx.state || !HAS) return;
    var def = ctx.CFG.skills.auroraStorm, s = ctx.state;
    s.auroraPts = Math.min(def.maxPts, s.auroraPts + def.ptPerKill);
  });

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(AU, auPool); recycle(OB, obPool); recycle(BO, boPool);
      s.auroras = AU = []; s.auroraOrbs = OB = []; s.auroraBolts = BO = []; s.auroraTint = null; s.auroraPts = 0; seqW = null; seqO = null; HAS = false;
    },
    update: function (dt) { HAS = hasStorm(); updateWaves(dt); updateOrbSeq(dt); updateOrbs(dt); updateCurtains(dt); updateBolts(dt); },
    casters: { auroraWaves: castWaves, auroraOrbs: castOrbs, auroraStorm: castStorm },
    weapons: { auroraVeil: fireVeil }
  });
})(window.Game);
