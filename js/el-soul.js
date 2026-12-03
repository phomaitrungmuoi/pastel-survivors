window.Game = window.Game || {};

// el-soul.js — hệ Linh hồn (Epic). v23 §29.7. Nạp SAU el-cosmos.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Gậy gọi hồn (soulStaff, giữ chuột): 3 ma bay quanh con trỏ, đuổi theo con trỏ, gây sát thương khi lướt qua (hitInterval).
//   Q Ám (soulHaunt, dòng 2): hình chữ nhật rất dài trước mặt (cảnh báo hiện ngay). Sau 0.5s: sát thương phép + gắn ma nhỏ lên mọi
//       zombie trúng. Bấm lại Q (hoặc tự sau 5s) → ma bay về người chơi, gỡ ma. Zombie mất ma nhận ghostDamage + 20% sát thương nó đã
//       nhận khi mang ma. Hồi chiêu 14s tính từ lúc thu về (slot.cooldown = slot.cooldownMax khi thu; slot.window = cửa sổ bấm lại).
//   E Tiếng than (soulWail, dòng 2): hơi thở hình nón tầm như Hơi thở rồng (dragonBreath.range), góc angleDeg; duration giây gây dps/giây;
//       zombie đang bị ám (z._ghost) nhận hauntedMul; người chơi bị giật lùi recoil px trong suốt thời gian thi triển.
//   R Vực linh hồn (soulField): vòng bán kính radius đặt trước mặt (centerDist), gây damage tức thì; chạm viền (edgeBand) → dịch sang đối diện tâm.
//
// STATE (tên CHÍNH XÁC; Designer/render đọc đúng các tên này):
//   soulGhosts  = [{x,y,prevX,prevY,angle,hold}]  — 3 ma của gậy (gậy giữ chuột).
//   soulAim     = {x,y} | null                    — điểm con trỏ mà ma đuổi theo.
//   soulHaunt   = {key,phase:'warn'|'hold'|'back',t,auto,rx,ry,ang,dx,dy,length,width,dmg,ghostDmg,bx,by,prevX,prevY,marks} | null
//       rx,ry,ang,length,width: hình chữ nhật cảnh báo (phase 'warn', fuse 0.5s); marks = zombie đang mang ma (z._ghost = true);
//       bx,by = vị trí ma đang bay về (phase 'back'); key = phím ô kỹ năng ('Q').
//   zombie: _ghost (bool) · _ghostAcc (sát thương đã nhận khi mang ma) · _ghostHp (máu lần đo trước).
//   soulWail    = {x,y,dx,dy,angle,t,dur,range,half,dps,hauntedMul,recoil} | null   — hơi thở của E (x,y = vị trí người chơi lúc tung).
//   soulField   = {x,y,prevX,prevY,r,t,dur,lastTp,edge} | null                       — vòng của R.
// Kind skillExplosion: 'soulHaunt' (chữ nhật Q nổ) · 'soulRecall' (không dùng) · 'soulField' (vòng R).
// Số tự thêm (không có trong config): GHOST_HOLD 0.25, BACK_SPEED 700, GHOST_ORBIT 50, GHOST_TURN 9, HAUNT_FUSE 0.5, DETACH_R 40.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-soul.js phải nạp sau core.js');

  var ctx;
  var GHOST_HOLD = 0.25, BACK_SPEED = 700, GHOST_ORBIT = 50, GHOST_TURN = 9;
  var buf = [];

  function num(v, fb) { return typeof v === 'number' && isFinite(v) ? v : fb; }

  // ---------------------------------------------------------------- Gậy gọi hồn (vũ khí, giữ chuột) — làm lại v25
  // Ma bay vòng quanh con trỏ; có zombie gần con trỏ (SEEK_R) thì từng con ma lao vào cắn rồi quay lại vòng.
  // Sát thương chốt lúc bắn (để hệ số cân bằng/relic nhân vào st.damage có hiệu lực); nhịp cắn rút ngắn theo tốc bắn.
  // Đa nòng: +1 ma mỗi cấp.
  var SEEK_R = 170, DASH_MUL = 1.6, ghostSeq = 0;
  function fireStaff(p, wd, st) {
    var s = ctx.state, aim = ctx.aimPoint(num(wd.range, 600)), n = num(wd.ghosts, 3) + Math.max(0, (st.multishot || 1) - 1), i;
    while (s.soulGhosts.length < n) {
      i = s.soulGhosts.length;
      s.soulGhosts.push({ id: ++ghostSeq, x: p.x, y: p.y, prevX: p.x, prevY: p.y, angle: i * 2 * Math.PI / n, hold: 0, prey: null });
    }
    for (i = 0; i < s.soulGhosts.length; i++) s.soulGhosts[i].hold = GHOST_HOLD;   // còn đang giữ chuột
    s.soulAim = { x: aim.x, y: aim.y };
    s.soulStaffDmg = st.damage * num(wd.damageMul, 0.9);
    s.soulStaffInt = num(wd.hitInterval, 0.4) * ctx.CFG.weapon.fireRate / Math.max(0.1, st.fireRate);
    return true;
  }

  function updateStaff(dt) {
    var s = ctx.state, G = s.soulGhosts, wd = ctx.CFG.weapons.soulStaff || {}, i, k, g, z, a, tx, ty;
    if (!G.length) return;
    var aim = s.soulAim || { x: s.player.x, y: s.player.y }, orbit = num(wd.orbitRadius, GHOST_ORBIT), speed = num(wd.followSpeed, 540);
    var dmg = s.soulStaffDmg || 0, every = s.soulStaffInt || num(wd.hitInterval, 0.4), hitR = num(wd.hitRadius, 28);
    for (i = G.length - 1; i >= 0; i--) {
      g = G[i];
      g.hold -= dt;
      if (g.hold <= -0.6) { G.splice(i, 1); continue; }    // ngừng giữ lâu → ma tan
      g.angle += GHOST_TURN * dt;
      if (g.prey && (g.prey._dead || Math.hypot(g.prey.x - aim.x, g.prey.y - aim.y) > SEEK_R * 1.3)) g.prey = null;
      if (!g.prey && g.hold > 0) g.prey = ctx.nearestZombie(aim.x, aim.y, SEEK_R);
      if (g.prey) { tx = g.prey.x; ty = g.prey.y; }
      else { tx = aim.x + Math.cos(g.angle) * orbit; ty = aim.y + Math.sin(g.angle) * orbit; }
      var dx = tx - g.x, dy = ty - g.y, d = Math.hypot(dx, dy), step = Math.min(d, speed * (g.prey ? DASH_MUL : 1) * dt);
      if (d > 0) { g.x += dx / d * step; g.y += dy / d * step; }
      ctx.zombiesInCircle(g.x, g.y, hitR, buf);
      for (k = 0; k < buf.length; k++) {
        z = buf[k];
        if (z._dead) continue;
        z._staffT = z._staffT || {};
        a = z._staffT[g.id] || 0;
        if (a > s.time) continue;
        z._staffT[g.id] = s.time + every;
        ctx.skillDamage(z, dmg, g.x, g.y, 0);
        if (z === g.prey) { g.prey = null; g.angle += Math.PI; }   // cắn xong: bật ra vòng ngoài rồi tìm con khác
      }
    }
  }

  // ---------------------------------------------------------------- Q Ám (v23 §29.7)
  // warn: hình chữ nhật dài hiện ngay (cảnh báo) → sau HAUNT_FUSE giây gây sát thương phép + gắn ma nhỏ lên zombie trúng (hold)
  // → bấm lại Q hoặc hết auto: back (ma bay về người chơi, gỡ ma: zombie nhận ghostDamage + 20% sát thương đã nhận khi mang ma)
  // Hồi chiêu (slot.cooldown = slot.cooldownMax) bắt đầu từ lúc thu ma về (startRecall).
  var HAUNT_FUSE = 0.5, DETACH_R = 60, SLOT_WINDOW = 999;

  function haunt(H, z) {
    if (z._ghost) return;
    z._ghost = true; z._ghostAcc = 0; z._ghostHp = z.hp; H.marks.push(z);
  }

  function detach(H, z, px, py) {
    z._ghost = false;
    ctx.skillDamage(z, H.ghostDmg + 0.2 * (z._ghostAcc || 0), px, py, 0);   // gỡ ma: cơ bản + 20% đã nhận
    z._ghostAcc = 0;
  }

  function fireHaunt(H) {
    var z, i;
    ctx.zombiesInShape('rect', H.rx, H.ry, H.ang, H.length, H.width, buf);
    for (i = 0; i < buf.length; i++) {
      z = buf[i];
      if (z._dead) continue;
      ctx.skillDamage(z, H.dmg, H.rx, H.ry, 0);               // sát thương phép
      haunt(H, z);
    }
    H.phase = 'hold'; H.t = 0;
    ctx.emit('skillExplosion', { kind: 'soulHaunt', x: H.rx, y: H.ry, radius: H.length });
  }

  function castHaunt(slot, def, key) {
    var s = ctx.state, p = s.player, H = s.soulHaunt;
    if (H) return;                                            // đang có ma: bấm lại xử lý ở reenterHaunt
    var aim = ctx.aimPoint(num(def.range, 538)), dx = aim.x - p.x, dy = aim.y - p.y, d = Math.hypot(dx, dy) || 1;
    var len = ctx.area(num(def.length, 538)), wid = ctx.area(num(def.width, 180));
    s.soulHaunt = {
      key: key, phase: 'warn', t: 0, auto: num(def.autoRecall, 5),
      rx: p.x, ry: p.y, ang: Math.atan2(dy, dx), dx: dx / d, dy: dy / d, length: len, width: wid,
      dmg: num(def.damage, 35) * ctx.dmgMul(), ghostDmg: num(def.ghostDamage, 30) * ctx.dmgMul(),
      bx: p.x, by: p.y, prevX: p.x, prevY: p.y, marks: []
    };
    if (slot) slot.window = SLOT_WINDOW;                        // cửa sổ bấm lại (core đếm; đặt 0 khi thu ma)
  }

  function startRecall(H) {
    var s = ctx.state, sl = s.player.skills[H.key];
    H.phase = 'back'; H.bx = H.rx + H.dx * H.length; H.by = H.ry + H.dy * H.length;   // ma bay về từ đầu xa của hình chữ nhật
    if (sl) { sl.window = 0; sl.cooldown = sl.cooldownMax || sl.cooldown; }          // hồi chiêu tính từ lúc thu về
  }

  function reenterHaunt(slot, def, key) {
    var H = ctx.state.soulHaunt;
    if (!H) return;
    if (H.phase === 'warn') { if (slot) slot.window = SLOT_WINDOW; return; }   // còn cảnh báo: giữ cửa sổ
    if (H.phase === 'hold') startRecall(H);
  }

  function endHaunt() {
    var s = ctx.state, H = s.soulHaunt, sl;
    if (H) {
      for (var i = 0; i < H.marks.length; i++) H.marks[i]._ghost = false;
      sl = s.player.skills[H.key];
      if (sl) sl.window = 0;
    }
    s.soulHaunt = null;
  }

  function updateHaunt(dt) {
    var s = ctx.state, H = s.soulHaunt, p = s.player, i, z, dh, dx, dy, d, step;
    if (!H) return;
    H.prevX = H.bx; H.prevY = H.by;
    if (H.phase === 'warn') { H.t += dt; if (H.t >= HAUNT_FUSE) fireHaunt(H); return; }
    for (i = H.marks.length - 1; i >= 0; i--) {                 // ghi sát thương mỗi zombie đang mang ma
      z = H.marks[i];
      if (z._dead) { H.marks.splice(i, 1); continue; }
      dh = z._ghostHp - z.hp; if (dh > 0) z._ghostAcc = (z._ghostAcc || 0) + dh;
      z._ghostHp = z.hp;
    }
    if (H.phase === 'hold') { H.t += dt; if (H.t >= H.auto) startRecall(H); return; }
    dx = p.x - H.bx; dy = p.y - H.by; d = Math.hypot(dx, dy);
    step = BACK_SPEED * dt;
    H.bx += (d > 0 ? dx / d : 0) * Math.min(step, d); H.by += (d > 0 ? dy / d : 0) * Math.min(step, d);
    for (i = H.marks.length - 1; i >= 0; i--) {                 // ma rời đầu zombie khi bay qua
      z = H.marks[i];
      if (Math.hypot(z.x - H.bx, z.y - H.by) <= DETACH_R) { detach(H, z, H.bx, H.by); H.marks.splice(i, 1); }
    }
    if (d <= step) {                                            // về tới người chơi: gỡ nốt
      for (i = H.marks.length - 1; i >= 0; i--) detach(H, H.marks[i], p.x, p.y);
      H.marks.length = 0;
      endHaunt();
    }
  }

  // ---------------------------------------------------------------- E Tiếng than
  function castWail(slot, def) {
    var s = ctx.state, p = s.player, aim = ctx.aimPoint(def.range), dx = aim.x - p.x, dy = aim.y - p.y, d = Math.hypot(dx, dy) || 1;
    var breathRange = num((ctx.CFG.skills && ctx.CFG.skills.dragonBreath || {}).range, 420);   // tầm như hơi thở rồng
    s.soulWail = { x: p.x, y: p.y, dx: dx / d, dy: dy / d, angle: Math.atan2(dy, dx), t: 0, dur: ctx.dur(def.duration),
      range: ctx.area(num(def.range, breathRange)), half: num(def.angleDeg, 75) * Math.PI / 360, dps: def.dps * ctx.dmgMul(),
      hauntedMul: num(def.hauntedMul, 1.6), recoil: num(def.recoil, 260) };
  }

  function updateWail(dt) {
    var s = ctx.state, W = s.soulWail, p = s.player, i, z, a, d;
    if (!W) return;
    W.t += dt;
    if (W.t >= W.dur) { s.soulWail = null; return; }
    var back = W.recoil * dt / W.dur;                           // giật lùi đều trong thời gian thi triển
    p.x -= W.dx * back; p.y -= W.dy * back; p.prevX = p.x; p.prevY = p.y;
    ctx.zombiesInCircle(W.x, W.y, W.range, buf);
    for (i = 0; i < buf.length; i++) {
      z = buf[i];
      if (z._dead) continue;
      a = Math.atan2(z.y - W.y, z.x - W.x) - W.angle;
      while (a > Math.PI) a -= 2 * Math.PI;
      while (a < -Math.PI) a += 2 * Math.PI;
      if (Math.abs(a) > W.half) continue;
      ctx.skillDamage(z, W.dps * dt * (z._ghost ? W.hauntedMul : 1), W.x, W.y, 0);
      ctx.applySlow(z, 0.2, 0.2);
    }
  }

  // ---------------------------------------------------------------- R Vực linh hồn
  function castField(slot, def) {
    var s = ctx.state, p = s.player, mul = ctx.dmgMul(), i;
    var dist = ctx.area(num(def.centerDist, 260)), aim = ctx.aimPoint(def.centerDist || 260);
    var dx = aim.x - p.x, dy = aim.y - p.y, d = Math.hypot(dx, dy) || 1;
    var cx = p.x + dx / d * dist, cy = p.y + dy / d * dist, r = ctx.area(def.radius);
    s.soulField = { x: cx, y: cy, prevX: cx, prevY: cy, r: r, t: 0, dur: ctx.dur(def.duration), lastTp: -1, edge: num(def.edgeBand, 60) };
    ctx.zombiesInCircle(cx, cy, r, buf);
    for (i = 0; i < buf.length; i++) if (!buf[i]._dead) ctx.skillDamage(buf[i], def.damage * mul, cx, cy, 0);
    ctx.emit('skillExplosion', { kind: 'soulField', x: cx, y: cy, radius: r });
  }

  function updateField(dt) {
    var s = ctx.state, F = s.soulField, p = s.player, dx, dy, d;
    if (!F) return;
    F.t += dt;
    if (F.t >= F.dur) { s.soulField = null; return; }
    dx = p.x - F.x; dy = p.y - F.y; d = Math.hypot(dx, dy);
    if (Math.abs(d - F.r) <= F.edge && F.t - F.lastTp > 0.5) {  // chạm viền: dịch sang phía đối diện tâm
      p.x = F.x - dx; p.y = F.y - dy; p.prevX = p.x; p.prevY = p.y;
      F.lastTp = F.t;
    }
  }

  function savePrev(s) {
    var i, list = s.soulGhosts || [];
    for (i = 0; i < list.length; i++) { list[i].prevX = list[i].x; list[i].prevY = list[i].y; }
    if (s.soulHaunt) { s.soulHaunt.prevX = s.soulHaunt.x; s.soulHaunt.prevY = s.soulHaunt.y; }
    if (s.soulField) { s.soulField.prevX = s.soulField.x; s.soulField.prevY = s.soulField.y; }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      s.soulGhosts = []; s.soulHaunt = null; s.soulWail = null; s.soulField = null; s.soulAim = null;
    },
    savePrev: savePrev,
    update: function (dt) { updateStaff(dt); updateHaunt(dt); updateWail(dt); updateField(dt); },
    reenter: { soulHaunt: function (slot) {        // bấm Q lần nữa trong lúc ma còn ngoài: thu ma về, hồi chiêu vẫn đứng
      var H = ctx.state.soulHaunt; if (H) H.phase = 'back'; slot.window = 999;
    } },
    casters: { soulHaunt: castHaunt, soulWail: castWail, soulField: castField },
    reenter: { soulHaunt: reenterHaunt },
    weapons: { soulStaff: fireStaff }
  });
})(window.Game);
