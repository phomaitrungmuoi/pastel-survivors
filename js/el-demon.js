window.Game = window.Game || {};

// el-demon.js — hệ Ác quỷ (SPEC §24.7). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Lưỡi hái cô độc (loneScythe): quét cung 160° bán kính 100 quanh điểm con trỏ (kẹp 300). Đa nòng → bán kính +20%/cấp;
//   Xuyên → sát thương +20%/cấp.
//   Q Khe nứt địa ngục (hellRift): đường 620×90 từ người chơi theo con trỏ — hất tung + sát thương lúc nứt; khe tồn tại 5s làm chậm 40%,
//   mỗi zombie thử kết liễu 4% một lần khi vào khe (trừ boss).
//   E Trăng máu (bloodCrescent): lưỡi liềm 290 / cung 180° tại con trỏ: sát thương, choáng, chậm, dễ tổn thương.
//   R Trùng sinh (rebirth): bất động + bất tử (freezeTime), rồi buff 10s; Q/E ghi đè thành demonX / blackLightning (mỗi chiêu một lần rồi trả lại).
// State thêm (Render đọc, Core không dùng):
//   hellRifts [{x,y,angle,length,width,t,life,id,slow,killChance}]
//   demonX {x,y,t,k,n,gap,length,width,dmg} | null — 3 nhát chữ X theo thời gian (k = số nhát đã chém)
//   xMarks [{x,y,angle,length,width,life,maxLife}] — dấu X sau khi chém: 2 vệt ('/' và '\'), 7s; zombie chạm nhận 40/s + chậm 30%.
//   Số liệu v19 (khe nứt, chém X, dấu X) đọc từ config.js (def); fallback = số v19 khi thiếu khoá.
//   blackLightning {x,y,t,k,n,interval,pts[{x,y}],radius,dmg} | null — tia sét đen tới các điểm cụm đông nhất
//   rebirth {x,y,t,phase:'freeze'|'buff',freeze,buffTime,buff} | null
// Kind skillExplosion: 'hellRift' · 'crescent' · 'rebirth' · 'demonX' · 'blackBolt'.
// Vẽ tức thời qua ctx.emitShape (cone/rect).
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-demon.js phải nạp sau core.js');

  var ctx;
  var RIFT_MAX = 4;
  var riftSeq = 0;
  var DEMON_X_RANGE = 600, BLACK_CLUSTER_RADIUS = 150, BLACK_CANDIDATES = 60;
  // Số liệu đọc từ def (config.js); fallback = số v19 phòng khi config thiếu khoá.
  function num(v, fb) { return typeof v === 'number' && isFinite(v) ? v : fb; }
  var REBIRTH_HEAL = 1;   // v22 (mục 27): phần máu hồi khi kích hoạt Trùng sinh (yêu cầu không ghi số; chọn 1 phần)
  var REBIRTH_DIST = 200, REBIRTH_STAB = 0.3;   // v21: 3 kiếm Trùng sinh đâm vào người trong REBIRTH_STAB giây
  var buf = [], cand = [];
  var pendingRestore = [];   // phím Q/E vừa tung chiêu ghi đè → trả lại ở update kế (Core emit skillCast trước khi gọi caster)
  var listening = false;

  function removeAt(arr, i) {
    var last = arr.pop();
    if (i < arr.length) arr[i] = last;
  }

  // ---------------------------------------------------------------- Vũ khí Lưỡi hái cô độc
  function fireScythe(p, wd, st) {
    var c = ctx.aimPoint(wd.range), cx = c.x, cy = c.y;      // aimPoint trả về object dùng chung: đọc ngay
    var a = ctx.aimAngleNow(), r = num(wd.radius, 100) * (1 + 0.2 * (st.multishot - 1)), arc = num(wd.arcDeg, 160) * Math.PI / 180;
    var dmg = st.damage * wd.damageMul * (1 + 0.2 * st.pierce);
    ctx.zombiesInShape('cone', cx, cy, a, r, arc, buf);
    for (var i = 0; i < buf.length; i++) ctx.skillDamage(buf[i], dmg, cx, cy, 0);
    ctx.emitShape('cone', cx, cy, a, 'demon', 0.2, { range: r, angle: arc });
    return true;
  }

  // ---------------------------------------------------------------- v22 (mục 38): trong buff R, vũ khí đổi sang Lưỡi hái ném
  // v23: KHÔNG còn dùng (người chơi bỏ lưỡi hái ném); giữ hàm để endThrowWeapon dọn ván cũ an toàn.
  // Ném tới con trỏ, quay tròn trên đường đi, dừng (hết tầm hoặc hết THROW_LIFE) thì gây sát thương 1 lần; cách nhau THROW_CD giây.
  var THROW_ID = 'demonThrow', THROW_CD = 1, THROW_LIFE = 3, THROW_RANGE = 520, THROW_SPEED = 620, THROW_R = 60, THROW_SPIN = 14, THROW_MAX = 3;
  var throwCd = 0, savedWeapon = null;

  function startThrowWeapon(p) {
    if (p.weaponId === THROW_ID) return;
    savedWeapon = p.weaponId; p.weaponId = THROW_ID; throwCd = 0;
  }

  function endThrowWeapon() {
    var p = ctx.state.player;
    if (savedWeapon !== null && p.weaponId === THROW_ID) p.weaponId = savedWeapon;   // hết buff: trả vũ khí đã trang bị
    savedWeapon = null;
    ctx.state.demonScythes = [];
  }

  function fireThrow(p, wd, st) {
    var s = ctx.state;
    if (throwCd > 0 || s.demonScythes.length >= THROW_MAX) return false;
    var c = ctx.aimPoint(THROW_RANGE), dx = c.x - p.x, dy = c.y - p.y, d = Math.hypot(dx, dy) || 1;
    throwCd = THROW_CD;
    s.demonScythes.push({ x: p.x, y: p.y, prevX: p.x, prevY: p.y, dx: dx / d, dy: dy / d, travelled: 0, range: THROW_RANGE,
      t: 0, ang: 0, dmg: st.damage * 2, stopped: false });
    return true;
  }

  function updateThrows(dt) {
    var list = ctx.state.demonScythes, i, S, step, k;
    if (throwCd > 0) throwCd -= dt;
    for (i = list.length - 1; i >= 0; i--) {
      S = list[i];
      S.prevX = S.x; S.prevY = S.y; S.t += dt; S.ang += THROW_SPIN * dt;
      if (!S.stopped) {
        step = Math.min(THROW_SPEED * dt, S.range - S.travelled);
        S.x += S.dx * step; S.y += S.dy * step; S.travelled += step;
        if (S.travelled >= S.range - 1e-6 || S.t >= THROW_LIFE) S.stopped = true;
        if (!S.stopped) continue;
      }
      ctx.zombiesInCircle(S.x, S.y, THROW_R, buf);             // dừng: sát thương 1 lần
      for (k = 0; k < buf.length; k++) if (!buf[k]._dead) ctx.skillDamage(buf[k], S.dmg, S.x, S.y, 0);
      ctx.emit('skillExplosion', { kind: 'demonThrow', x: S.x, y: S.y, radius: THROW_R });
      removeAt(list, i);
    }
  }

  // ---------------------------------------------------------------- Q Khe nứt địa ngục
  function castRift(slot, def) {
    var s = ctx.state, p = s.player;
    if (s.hellRifts.length >= RIFT_MAX) return;
    var a = ctx.aimAngleNow(), len = ctx.area(num(def.length, 930)), wid = ctx.area(num(def.width, 135)), mul = ctx.dmgMul();
    var px = p.x, py = p.y;
    s.hellRifts.push({
      x: px, y: py, angle: a, length: len, width: wid, t: 0, life: ctx.dur(def.riftTime),
      id: ++riftSeq, slow: def.slow, killChance: def.killChance
    });
    ctx.zombiesInShape('rect', px, py, a, len, wid, buf);
    for (var i = 0; i < buf.length; i++) {
      var z = buf[i];
      ctx.knockUp(z, def.lift);
      ctx.skillDamage(z, def.damage * mul, px, py, 0);
    }
    ctx.emitShape('rect', px, py, a, 'demon', 0.4, { length: len, width: wid });
    ctx.spawnParticles(px, py, ctx.CFG.colors.demonDark, 14, 280);
    s.shake = Math.max(s.shake, 5);
    ctx.emit('skillExplosion', { kind: 'hellRift', x: px, y: py, radius: len });
  }

  // Khe còn hiệu lực: chậm zombie trong khe; mỗi zombie thử kết liễu một lần khi bước vào (boss không bị kết liễu).
  function updateRifts(dt) {
    var list = ctx.state.hellRifts;
    for (var i = list.length - 1; i >= 0; i--) {
      var r = list[i];
      r.t += dt;
      if (r.t >= r.life) { removeAt(list, i); continue; }
      ctx.zombiesInShape('rect', r.x, r.y, r.angle, r.length, r.width, buf);
      for (var k = 0; k < buf.length; k++) {
        var z = buf[k];
        if (z._dead) continue;
        if (z._hrId !== r.id) {
          z._hrId = r.id;
          if (ctx.rnd() < r.killChance && ctx.execute(z)) continue;
        }
        ctx.applySlow(z, r.slow, 0.2);
      }
    }
  }

  // ---------------------------------------------------------------- E Trăng máu
  function castCrescent(slot, def) {
    var c = ctx.aimPoint(def.range), cx = c.x, cy = c.y;
    var a = ctx.aimAngleNow(), R = ctx.area(num(def.radius, 290)), arc = num(def.arcDeg, 180) * Math.PI / 180, dmg = def.damage * ctx.dmgMul();
    ctx.zombiesInShape('cone', cx, cy, a, R, arc, buf);
    for (var i = 0; i < buf.length; i++) {
      var z = buf[i];
      ctx.applyStun(z, def.stun);
      ctx.applySlow(z, def.slow, def.slowTime);
      ctx.applyVulnerable(z, def.vulnTime, def.vulnMul);
      ctx.skillDamage(z, dmg, cx, cy, 0);
    }
    ctx.emitShape('cone', cx, cy, a, 'demon', 0.3, { range: R, angle: arc });
    ctx.spawnParticles(cx, cy, ctx.CFG.colors.demon, 16, 280);
    ctx.state.shake = Math.max(ctx.state.shake, 6);
    ctx.emit('skillExplosion', { kind: 'crescent', x: cx, y: cy, radius: R });
  }

  // ---------------------------------------------------------------- R Trùng sinh
  function castRebirth(slot, def) {
    var s = ctx.state, p = s.player;
    if (s.rebirth) return;                                   // đang hồi sinh: không cho tung lại
    var a0 = ctx.aimAngleNow(), swords = [], k;
    for (k = 0; k < 3; k++) swords.push({ ang: a0 + k * 2 * Math.PI / 3, dist: REBIRTH_DIST, x: p.x, y: p.y });   // 3 kiếm cách 120°
    s.rebirth = { x: p.x, y: p.y, t: 0, phase: 'freeze', freeze: def.freezeTime, buffTime: def.buffTime, buff: def.buff, swords: swords };
    p.shield = Math.max(p.shield, def.freezeTime);
    p.noFire = Math.max(p.noFire, def.freezeTime);
    p.vx = 0; p.vy = 0;
    if (ctx.heal) ctx.heal(REBIRTH_HEAL);                      // v22 (mục 27): kích hoạt hồi 1 phần máu
  }

  // v21 Trùng sinh: 3 kiếm từ 3 phía đâm vào người chơi (rebirth.swords cho Render); rút về 0 khoảng cách sau REBIRTH_STAB giây.
  function stabSwords(R) {
    var u = Math.min(1, R.t / REBIRTH_STAB), i;
    for (i = 0; i < R.swords.length; i++) {
      var sw = R.swords[i], d = REBIRTH_DIST * (1 - u);
      sw.dist = d; sw.x = R.x + Math.cos(sw.ang) * d; sw.y = R.y + Math.sin(sw.ang) * d;
    }
  }

  // Hết đóng băng: buff prio 2, Q/E thành demonX/blackLightning. Hết buffTime: trả lại Q/E và xoá trạng thái.
  function updateRebirth(dt) {
    var s = ctx.state, R = s.rebirth, p = s.player;
    if (!R) return;
    R.t += dt;
    if (R.phase === 'freeze') {
      p.x = R.x; p.y = R.y; p.vx = 0; p.vy = 0;              // bất động
      p.shield = Math.max(p.shield, 0.1); p.noFire = Math.max(p.noFire, 0.1);
      stabSwords(R);
      if (R.t < R.freeze) return;
      R.phase = 'buff'; R.t = 0; R.swords = [];
      ctx.setBuff({
        time: R.buffTime, dmgMul: R.buff.dmgMul, takenMul: R.buff.takenMul,
        speedMul: R.buff.speedMul, dashCdMul: R.buff.dashCdMul, prio: 2
      });
      ctx.overrideSkill('Q', 'demonX');
      ctx.overrideSkill('E', 'blackLightning');
      ctx.emit('skillExplosion', { kind: 'rebirth', x: p.x, y: p.y, radius: 200 });
      return;
    }
    if (R.t >= R.buffTime) {
      ctx.overrideSkill('Q', null);
      ctx.overrideSkill('E', null);
      endThrowWeapon();
      s.rebirth = null;
    }
  }

  // ---------------------------------------------------------------- Chiêu ghi đè: demonX (X) và blackLightning (sét đen)
  // Dùng 1 lần: lắng nghe skillCast; Core emit trước khi gọi caster nên việc trả lại làm ở update kế.
  function listenCasts() {
    if (listening || !Game.Events) return;
    listening = true;
    Game.Events.on('skillCast', function (e) {
      if (e && (e.id === 'demonX' || e.id === 'blackLightning')) pendingRestore.push(e.key);
    });
  }

  function restoreOverrides() {
    if (!pendingRestore.length) return;
    var skills = ctx.state.player.skills;
    for (var i = 0; i < pendingRestore.length; i++) {
      var slot = skills[pendingRestore[i]];
      if (slot && (slot.override === 'demonX' || slot.override === 'blackLightning')) ctx.overrideSkill(pendingRestore[i], null);
    }
    pendingRestore.length = 0;
  }

  // demonX: 3 nhát (2 '/' rồi '\'), tâm = con trỏ; mỗi nhát là hình chữ nhật dài length, rộng width, đi qua tâm.
  function castDemonX(slot, def) {
    var c = ctx.aimPoint(def.range || DEMON_X_RANGE);
    ctx.state.demonX = {
      x: c.x, y: c.y, t: 0, k: 0, n: def.slashes, gap: def.gap,
      length: ctx.area(num(def.length, 840)), width: ctx.area(num(def.width, 120)), dmg: def.damage * ctx.dmgMul(),
      markLife: num(def.markLife, 7), markDps: num(def.markDps, 40), markSlow: num(def.markSlow, 0.3)
    };
  }

  // Dấu X sau khi chém: 2 vệt ('/' và '\') ở lại markLife giây; zombie chạm nhận markDps (×dmgMul) + chậm markSlow.
  function pushXMarks(s) {
    var life = ctx.dur(s.markLife), marks = ctx.state.xMarks;
    var dirs = [-Math.PI / 4, Math.PI / 4];
    for (var i = 0; i < dirs.length; i++) {
      marks.push({ x: s.x, y: s.y, angle: dirs[i], length: s.length, width: s.width, life: life, maxLife: life,
                   dps: s.markDps, slow: s.markSlow });
    }
  }

  function updateXMarks(dt) {
    var list = ctx.state.xMarks, mul = ctx.dmgMul();
    for (var i = list.length - 1; i >= 0; i--) {
      var m = list[i];
      m.life -= dt;
      if (m.life <= 0) { removeAt(list, i); continue; }
      ctx.zombiesInShape('rect', m.x - Math.cos(m.angle) * m.length / 2, m.y - Math.sin(m.angle) * m.length / 2,
        m.angle, m.length, m.width, buf);
      for (var k = 0; k < buf.length; k++) {
        if (buf[k]._dead) continue;
        ctx.dot(buf[k], m.dps * mul * dt);
        ctx.applySlow(buf[k], m.slow, 0.2);
      }
    }
  }

  function slashX(s, k) {
    var dir = k < s.n - 1 ? -Math.PI / 4 : Math.PI / 4;      // '/' là -45°, '\' là +45° (trên màn hình)
    var half = s.length / 2, sx = s.x - Math.cos(dir) * half, sy = s.y - Math.sin(dir) * half;
    ctx.zombiesInShape('rect', sx, sy, dir, s.length, s.width, buf);
    for (var i = 0; i < buf.length; i++) ctx.skillDamage(buf[i], s.dmg, s.x, s.y, 0);
    ctx.emitShape('rect', sx, sy, dir, 'demon', 0.25, { length: s.length, width: s.width });
    ctx.spawnParticles(s.x, s.y, ctx.CFG.colors.demonDark, 10, 300);
    ctx.state.shake = Math.max(ctx.state.shake, 5);
  }

  function updateDemonX(dt) {
    var s = ctx.state.demonX;
    if (!s) return;
    s.t += dt;
    while (s.k < s.n && s.t >= s.k * s.gap) { slashX(s, s.k); s.k++; }
    if (s.k >= s.n) {
      pushXMarks(s);
      ctx.emit('skillExplosion', { kind: 'demonX', x: s.x, y: s.y, radius: s.length / 2 });
      ctx.state.demonX = null;
    }
  }

  // blackLightning: chọn zombie đông nhất trong tầm làm điểm đánh; mỗi tia tới một điểm (lặp vòng nếu thiếu điểm).
  function castBlackLightning(slot, def) {
    var s = ctx.state, p = s.player, i, j;
    ctx.zombiesInCircle(p.x, p.y, def.range, cand);
    var n = Math.min(cand.length, BLACK_CANDIDATES);
    if (n === 0) return;
    var scored = [];
    for (i = 0; i < n; i++) {
      var a = cand[i], cnt = 0;
      for (j = 0; j < n; j++) {
        var b = cand[j], dx = a.x - b.x, dy = a.y - b.y;
        if (dx * dx + dy * dy <= BLACK_CLUSTER_RADIUS * BLACK_CLUSTER_RADIUS) cnt++;
      }
      scored.push({ i: i, cnt: cnt });
    }
    scored.sort(function (u, v) { return v.cnt - u.cnt; });
    var pts = [];
    for (i = 0; i < scored.length && pts.length < def.bolts; i++) {
      var z = cand[scored[i].i];
      pts.push({ x: z.x, y: z.y });
    }
    s.blackLightning = {
      x: p.x, y: p.y, t: 0, k: 0, n: def.bolts, interval: def.interval, pts: pts,
      radius: ctx.area(def.radius), dmg: def.damage * ctx.dmgMul()
    };
  }

  function updateBlackLightning(dt) {
    var s = ctx.state, L = s.blackLightning;
    if (!L) return;
    L.t += dt;
    while (L.k < L.n && L.t >= L.k * L.interval) {
      var q = L.pts[L.k % L.pts.length];
      ctx.addBolt(s.player.x, s.player.y, q.x, q.y, ctx.dur(0.15), 3, 'lightning');
      ctx.blast(q.x, q.y, L.radius, L.dmg, 0, 0, 0);
      ctx.emit('skillExplosion', { kind: 'blackBolt', x: q.x, y: q.y, radius: L.radius });
      L.k++;
    }
    if (L.k >= L.n) s.blackLightning = null;
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; listenCasts(); },
    reset: function (s) {
      s.hellRifts = []; s.demonX = null; s.blackLightning = null; s.rebirth = null; s.xMarks = []; s.demonScythes = [];
      pendingRestore.length = 0; throwCd = 0; savedWeapon = null;
    },
    update: function (dt) {
      updateRifts(dt); updateDemonX(dt); updateXMarks(dt); updateBlackLightning(dt); updateRebirth(dt); updateThrows(dt);
      restoreOverrides();
    },
    casters: {
      hellRift: castRift, bloodCrescent: castCrescent, rebirth: castRebirth,
      demonX: castDemonX, blackLightning: castBlackLightning
    },
    weapons: { loneScythe: fireScythe }   // v23: bỏ lưỡi hái ném (demonThrow)
  });
})(window.Game);
