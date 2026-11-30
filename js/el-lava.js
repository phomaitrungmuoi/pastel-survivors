window.Game = window.Game || {};

// el-lava.js — hệ Dung nham (SPEC §27.2, yêu cầu dòng 53–57). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Hắc diện thạch (obsidian): click 1 → 2 → 3 viên đá (xoè quạt fanDeg), nổ nhỏ, không xuyên (Xuyên → +20% sát thương). Đạn bulletKind 'rock'.
//   Q Cầu dung nham (lavaBombs): ném lần lượt 3 cầu tới con trỏ, nổ + để lại vũng đốt.
//   E Ổ dung nham (lavaVents): 5 ổ ngẫu nhiên, sau 1s nổ + để lại vũng.
//   R Eruption: núi lửa mọc 2s (đẩy lùi) → phun 9 cục dung nham rơi ngẫu nhiên (vũng dung nham) → nổ văng 7 đá. Người chơi bất động + miễn thương suốt (player.channel).
// State thêm (Render đọc):
//   lavaPools [{x,y,r,life,maxLife,dps}] · lavaLobs [{x,y,sx,sy,tx,ty,t,flight,kind:'bomb'|'spit'|'rock',r}] (cầu đang bay: vị trí = nội suy, độ cao parabol theo t/flight)
//   lavaVents [{x,y,t,delay,r}] (ổ đang đợi nổ) · volcano {x,y,t,phase:'rise'|'spit'|'rocks',riseTime,radius} | null.
//   skillExplosion kind: 'lavaBurst' {x,y,radius} · 'volcanoRise' · 'volcanoBlast' · 'volcanoEnd'.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-lava.js phải nạp sau core.js');

  var MAX_POOLS = 40, MAX_LOBS = 40, MAX_VENTS = 12;
  var ctx, LP = null, LB = null, LV = null;
  var poolPool = [], lobPool = [], ventPool = [], buf = [];
  var seq = null;                                            // chuỗi ném Q đang chạy dở
  var combo = 0;                                             // vũ khí: 0,1,2 → 1,2,3 viên

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }
  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }
  function randDisc(cx, cy, R) { var a = ctx.rnd() * 6.2831853, r = Math.sqrt(ctx.rnd()) * R; return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }; }
  function dotLife(t) { var f = ctx.state.relicFx; return t + (f && f.dotAdd ? f.dotAdd : 0); }   // relic Lửa địa ngục: vũng tồn tại +1s

  // ---------------------------------------------------------------- vũng dung nham
  function addPool(x, y, r, life, dps) {
    if (LP.length >= MAX_POOLS) return;
    var o = poolPool.pop() || { x: 0, y: 0, r: 0, life: 0, maxLife: 0, dps: 0 };
    o.x = x; o.y = y; o.r = r; o.life = o.maxLife = dotLife(life); o.dps = dps;
    LP.push(o);
  }

  function updatePools(dt) {
    for (var i = LP.length - 1; i >= 0; i--) {
      var o = LP[i];
      o.life -= dt;
      if (o.life <= 0) { removeAt(LP, i, poolPool); continue; }
      ctx.zombiesInCircle(o.x, o.y, o.r, buf);
      for (var k = 0; k < buf.length; k++) ctx.applyBurn(buf[k], o.dps, 0.6);   // đốt liên tục trong lúc đứng trong vũng (+0.6s dư nhiệt)
    }
  }

  // ---------------------------------------------------------------- cầu ném (parabol)
  function addLob(kind, sx, sy, tx, ty, flight, r, dmg, extra) {
    if (LB.length >= MAX_LOBS) return null;
    var o = lobPool.pop() || { x: 0, y: 0, sx: 0, sy: 0, tx: 0, ty: 0, t: 0, flight: 0, kind: '', r: 0, dmg: 0, pr: 0, pt: 0, pd: 0 };
    o.x = sx; o.y = sy; o.sx = sx; o.sy = sy; o.tx = tx; o.ty = ty; o.t = 0; o.flight = flight; o.kind = kind; o.r = r; o.dmg = dmg;
    o.pr = extra ? extra.pr : 0; o.pt = extra ? extra.pt : 0; o.pd = extra ? extra.pd : 0;
    LB.push(o);
    return o;
  }

  function burst(x, y, r, dmg, knock, pool, o) {
    ctx.blast(x, y, r, dmg, 0, 0, knock);
    if (pool && o.pr > 0) addPool(x, y, o.pr, o.pt, o.pd);
    ctx.spawnParticles(x, y, ctx.CFG.colors.fire, 14, 260);
    ctx.state.shake = Math.max(ctx.state.shake, 4);
    ctx.emit('skillExplosion', { kind: 'lavaBurst', x: x, y: y, radius: r });
  }

  function updateLobs(dt) {
    for (var i = LB.length - 1; i >= 0; i--) {
      var o = LB[i];
      o.t += dt;
      var u = Math.min(1, o.t / o.flight);
      o.x = o.sx + (o.tx - o.sx) * u; o.y = o.sy + (o.ty - o.sy) * u;
      if (u < 1) continue;
      burst(o.tx, o.ty, o.r, o.dmg, ctx.X.blastKnock * 0.5, o.kind !== 'rock', o);
      removeAt(LB, i, lobPool);
    }
  }

  // ---------------------------------------------------------------- vũ khí Hắc diện thạch
  function fireObsidian(p, wd, st) {
    var n = combo + 1 + (st.multishot - 1), a = p.aimAngle, fan = wd.fanDeg * Math.PI / 180, muzzle = p.size / 2 + 4;
    combo = (combo + 1) % wd.combo;
    for (var k = 0; k < n; k++) {
      var ang = n > 1 ? a + (k / (n - 1) - 0.5) * fan : a;
      ctx.spawnBullet(p.x + Math.cos(ang) * muzzle, p.y + Math.sin(ang) * muzzle, ang);
    }
    return true;
  }

  // ---------------------------------------------------------------- Q Cầu dung nham
  function castBombs(slot, def) {
    seq = { n: def.count, t: 0, mul: ctx.dmgMul(), area: ctx.area(1), dur: ctx.dur(1) };
  }

  function updateSeq(dt) {
    if (!seq) return;
    var def = ctx.CFG.skills.lavaBombs, p = ctx.state.player;
    seq.t -= dt;
    while (seq.t <= 0 && seq.n > 0) {
      var c = ctx.aimPoint(def.range), t = randDisc(c.x, c.y, def.scatter * (seq.n === def.count ? 0.3 : 1));
      addLob('bomb', p.x, p.y, t.x, t.y, def.flight, def.radius * seq.area, def.damage * seq.mul,
             { pr: def.poolRadius * seq.area, pt: def.poolTime * seq.dur, pd: def.poolDps * seq.mul });
      seq.n--; seq.t += def.interval;
    }
    if (seq.n <= 0) seq = null;
  }

  // ---------------------------------------------------------------- E Ổ dung nham
  function castVents(slot, def) {
    var p = ctx.state.player, mul = ctx.dmgMul(), area = ctx.area(1), dur = ctx.dur(1);
    for (var i = 0; i < def.count && LV.length < MAX_VENTS; i++) {
      var t = randDisc(p.x, p.y, def.spread), o = ventPool.pop() || { x: 0, y: 0, t: 0, delay: 0, r: 0, dmg: 0, pr: 0, pt: 0, pd: 0 };
      o.x = t.x; o.y = t.y; o.t = 0; o.delay = def.delay; o.r = def.radius * area; o.dmg = def.damage * mul;
      o.pr = def.poolRadius * area; o.pt = def.poolTime * dur; o.pd = def.poolDps * mul;
      LV.push(o);
    }
  }

  function updateVents(dt) {
    for (var i = LV.length - 1; i >= 0; i--) {
      var o = LV[i];
      o.t += dt;
      if (o.t < o.delay) continue;
      burst(o.x, o.y, o.r, o.dmg, ctx.X.blastKnock * 0.6, true, o);
      removeAt(LV, i, ventPool);
    }
  }

  // ---------------------------------------------------------------- R Eruption
  // Vận chiêu bất tử không đi được (Core: channel, castTime = tổng thời gian); module điều khiển 3 pha theo state.volcano.
  function castEruption(slot, def, key) {
    var p = ctx.state.player;
    ctx.beginChannel(key, slot, def, p.x, p.y, true);
    var s = ctx.state;
    s.volcano = { x: p.x, y: p.y, t: 0, phase: 'rise', riseTime: def.riseTime, radius: ctx.area(def.riseRadius), spitLeft: def.spitCount, spitT: 0,
                  mul: ctx.dmgMul(), area: ctx.area(1), dur: ctx.dur(1), rocksDone: false };
    ctx.blast(p.x, p.y, s.volcano.radius, def.boomDmg * s.volcano.mul, 0, 0, def.riseKnock);   // mọc lên: hất zombie ra xa
    ctx.state.shake = Math.max(ctx.state.shake, 14);
    ctx.emit('skillExplosion', { kind: 'volcanoRise', x: p.x, y: p.y, radius: s.volcano.radius });
  }

  function updateVolcano(dt) {
    var v = ctx.state.volcano;
    if (!v) return;
    var def = ctx.CFG.skills.eruption, i;
    v.t += dt;
    if (v.phase === 'rise') {
      ctx.zombiesInCircle(v.x, v.y, v.radius, buf);            // giữ zombie ngoài chân núi trong lúc mọc
      for (i = 0; i < buf.length; i++) {
        var z = buf[i], dx = z.x - v.x, dy = z.y - v.y, d = Math.hypot(dx, dy) || 1;
        z.vx += (dx / d) * 1400 * dt / z.mass; z.vy += (dy / d) * 1400 * dt / z.mass;
      }
      if (v.t >= v.riseTime) { v.phase = 'spit'; v.spitT = 0; }
      return;
    }
    if (v.phase === 'spit') {                                  // phun từng cục dung nham từ đỉnh, rơi ngẫu nhiên trên map
      v.spitT -= dt;
      while (v.spitT <= 0 && v.spitLeft > 0) {
        var t = randDisc(v.x, v.y, def.spitSpread * v.area);
        addLob('spit', v.x, v.y, t.x, t.y, def.flight, def.boomR * v.area, def.boomDmg * v.mul,
               { pr: def.poolRadius * v.area, pt: def.poolTime * v.dur, pd: def.poolDps * v.mul });
        v.spitLeft--; v.spitT += def.spitInterval;
      }
      if (v.spitLeft <= 0 && v.t >= v.riseTime + def.spitCount * def.spitInterval + def.flight) { v.phase = 'rocks'; v.rocksDone = false; }
      return;
    }
    if (!v.rocksDone) {                                        // pha cuối: núi nổ, văng 7 đá ra vị trí ngẫu nhiên gây AOE
      v.rocksDone = true;
      ctx.blast(v.x, v.y, 220 * v.area, def.rockDmg * v.mul * 0.6, 0, 0, ctx.X.blastKnock);
      ctx.state.shake = Math.max(ctx.state.shake, 16);
      ctx.emit('skillExplosion', { kind: 'volcanoBlast', x: v.x, y: v.y, radius: 220 * v.area });
      for (i = 0; i < def.rocks; i++) {
        var q = randDisc(v.x, v.y, def.rockSpread * v.area);
        addLob('rock', v.x, v.y, q.x, q.y, def.rockDelay, def.rockRadius * v.area, def.rockDmg * v.mul, null);
      }
    }
  }

  function finishEruption() {                                  // hết vận chiêu: núi lún xuống
    var s = ctx.state;
    if (s.volcano) { ctx.emit('skillExplosion', { kind: 'volcanoEnd', x: s.volcano.x, y: s.volcano.y, radius: 0 }); s.volcano = null; }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      recycle(LP, poolPool); recycle(LB, lobPool); recycle(LV, ventPool);
      s.lavaPools = LP = []; s.lavaLobs = LB = []; s.lavaVents = LV = []; s.volcano = null; seq = null; combo = 0;
    },
    update: function (dt) { updateSeq(dt); updateVents(dt); updateVolcano(dt); updateLobs(dt); updatePools(dt); },
    casters: { lavaBombs: castBombs, lavaVents: castVents, eruption: castEruption },
    finishers: { eruption: finishEruption },
    weapons: { obsidian: fireObsidian }
  });
})(window.Game);
