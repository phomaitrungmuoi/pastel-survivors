window.Game = window.Game || {};

// core-relics.js — nhận hiệu ứng Relic (SPEC §27.3). Nạp SAU core-progress.js, TRƯỚC js/el-*.js. Không có file này Core vẫn chạy (mọi hook tuỳ chọn: CTX.relic*).
//   Core.newGame(loadout, seed, { relics: [id0, id1], relicUlt: [idR0, idR1] }) → state.relics / relicFx (Game.Relics.effects) / relicRt[slot] = {id, kind, uses, usesMax, cd, cdMax}.
//   Core.useRelic(slot) (slot 0|1, phím 1/2) → true nếu kích hoạt. relicUlt[slot]: id chiêu R phụ của relic Thuốc siêu cấp (khác R chính).
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('core-relics.js phải nạp sau core.js');

  var ctx;

  function fxOf() { return ctx.state.relicFx || null; }

  function relicInit(s, opts) {
    var ids = (opts.relics || []).slice(0, 2), R = Game.Relics, fx = R ? R.effects(ids) : { goldMul: 1, elementDmg: {}, speedMul: 1, dmgMul: 1 };
    var p = s.player, st = p.stats, i;
    s.relics = ids; s.relicFx = fx; s.relicGoldMul = fx.goldMul || 1; s.relicUsed = {};
    if (fx.hpMul) { p.maxHp *= fx.hpMul; p.hp = p.maxHp; }
    if (fx.speedMul) p.speed *= fx.speedMul;
    if (fx.dmgMul && fx.dmgMul !== 1) st.damage *= fx.dmgMul;
    if (fx.durMul) st.durationMul *= fx.durMul;
    if (fx.pickupMul) st.magnetRadius *= fx.pickupMul;
    if (fx.bossDmgMul) s.meta.bossDmgMul *= fx.bossDmgMul;
    if (fx.pierce) st.pierce += fx.pierce;
    if (fx.shots) st.multishot += fx.shots;
    if (fx.rerolls) { s.meta.rerolls += fx.rerolls; s.relicRerolls = fx.rerolls; }
    s.relicRt = [];
    for (i = 0; i < 2; i++) {
      var r = ids[i] && R ? R.byId(ids[i]) : null, a = r && r.act;
      s.relicRt.push(a ? { id: r.id, kind: a.kind, uses: a.uses + (ids[1 - i] === 'poker' && ids[i] !== 'poker' ? 1 : 0), usesMax: 0, cd: 0, cdMax: a.cd, alt: (opts.relicUlt || [])[i] || null } : null);
      if (s.relicRt[i]) s.relicRt[i].usesMax = s.relicRt[i].uses;
    }
    if (fx.startF && !s.training) giveStartF(s);
  }

  // Đo ni đóng giày: ô F nhận ngẫu nhiên 1 kỹ năng Q/E của hệ đã có (state.unlocked; null = mọi hệ), có module cài đặt.
  function giveStartF(s) {
    var held = {}, out = [], k, id, d;
    for (k in s.player.skills) if (s.player.skills[k].id) held[s.player.skills[k].id] = true;
    for (id in ctx.CFG.skills) {
      d = ctx.CFG.skills[id];
      if ((d.type !== 'Q' && d.type !== 'E') || held[id] || !ctx.hasCaster(id)) continue;
      if (s.unlocked && s.unlocked.indexOf(d.element) === -1) continue;
      out.push(id);
    }
    if (out.length) ctx.equipSkill('F', out[Math.floor(ctx.rnd() * out.length)]);
  }

  // Nhân sát thương theo relic: +20% hệ · Aura bá khí (chiêu/đòn dạng vận) · Job application (đạn đạo & ném). id = id kỹ năng / vũ khí.
  function relicSkillMul(id, def) {
    var fx = fxOf();
    if (!fx) return 1;
    var m = 1, tags = ctx.CFG.relicTags;
    if (def && def.element && fx.elementDmg[def.element]) m *= fx.elementDmg[def.element];
    if (fx.yunDmgMul && tags.yun.indexOf(id) !== -1) m *= fx.yunDmgMul;
    if (fx.shotDmgMul && tags.shot.indexOf(id) !== -1) m *= fx.shotDmgMul;
    return m;
  }

  // Giảm sát thương nhận theo nguồn: nổ (zombie nổ) · đạn/tia tầm xa · mọi đòn trong lúc đánh boss (xấp xỉ "từ boss": wave boss không sinh zombie thường).
  function relicHurt(dmg, opts) {
    var fx = fxOf();
    if (!fx) return dmg;
    var src = opts.source;
    if (fx.bomberDmgTaken && src === 'explode') dmg *= fx.bomberDmgTaken;
    if (fx.rangedDmgTaken && (src === 'shot' || src === 'beam')) dmg *= fx.rangedDmgTaken;
    if (fx.bossDmgTaken && ctx.state.bossAlive) dmg *= fx.bossDmgTaken;
    return dmg;
  }

  // Đàn thiên thần: 1 lần/ván, hồi sinh tại chỗ; hồi chiêu mọi chiêu về 1s, miễn thương 5s, +5% sát thương tới hết ván.
  function relicRevive() {
    var s = ctx.state, fx = fxOf();
    if (!fx || !fx.revive || s.relicUsed.angels) return false;
    s.relicUsed.angels = true;
    var p = s.player, k;
    p.hp = p.maxHp * 0.5; p.shield = Math.max(p.shield, 5); p.stats.damage *= 1.05;
    for (k in p.skills) { var sl = p.skills[k]; if (sl.cooldown > 1) sl.cooldown = 1; }
    ctx.emit('relicRevive', { x: p.x, y: p.y });
    return true;
  }

  function relicWave(n) {                                      // Sách: mỗi wave (trừ wave 1) +1 máu tối đa / +1% sát thương / +1% tốc chạy
    var fx = fxOf(), p = ctx.state.player;
    if (!fx || !fx.perWave || n < 2) return;
    var r = Math.floor(ctx.rnd() * 3);
    if (r === 0) { p.maxHp += 1; p.hp += 1; } else if (r === 1) p.stats.damage *= 1.01; else p.speed *= 1.01;
  }

  function relicKill() {                                       // Hút máu: kết liễu bằng vũ khí → leech% hồi 1 máu
    var fx = fxOf();
    if (fx && fx.leech && ctx.rnd() < fx.leech) ctx.healPlayer(1);
  }

  function removeCoffee(s) {
    var p = s.player;
    if (!s.coffeeT) return;
    s.coffeeT = 0; p.speed /= 0.9; p.stats.damage /= 0.9;
  }

  // Phím 1/2: kích hoạt relic chủ động ở ô slot. Trả true nếu thành công (còn lượt, hết hồi, đang chơi).
  function useRelic(slot) {
    var s = ctx.state, rt = s && s.relicRt && s.relicRt[slot], p = s && s.player;
    if (!rt || rt.uses <= 0 || rt.cd > 0 || p.hp <= 0) return false;
    var ok = true;
    switch (rt.kind) {
      case 'shield': p.shield = Math.max(p.shield, 2); p.noSkill = 2; p.noFire = Math.max(p.noFire, 2); break;
      case 'crates': ctx.spawnCratesNow(3); break;
      case 'coffee':
        if (!s.coffeeT) { p.speed *= 0.9; p.stats.damage *= 0.9; }
        s.coffeeT = 30;
        break;
      case 'herb': s.herbT = 10; break;
      case 'ultAlt': ok = !!(rt.alt && ctx.CFG.skills[rt.alt] && ctx.CFG.skills[rt.alt].type === 'R' && rt.alt !== p.skills.R.id && ctx.castSkillAs(rt.alt, 'R')); break;
      default: ok = false;
    }
    if (!ok) return false;
    rt.uses--; rt.cd = rt.cdMax;
    ctx.emit('relicUsed', { slot: slot, id: rt.id, kind: rt.kind, usesLeft: rt.uses });
    return true;
  }

  function relicUpdate(dt) {
    var s = ctx.state, p = s.player, i;
    if (p.noSkill > 0) p.noSkill = Math.max(0, p.noSkill - dt);
    for (i = 0; i < 2; i++) { var rt = s.relicRt[i]; if (rt && rt.cd > 0) rt.cd = Math.max(0, rt.cd - dt); }
    if (s.coffeeT > 0) {                                       // Cafe: hồi chiêu R nhanh gấp đôi, nhưng chậm 10% & −10% sát thương
      s.coffeeT -= dt;
      var R = p.skills.R;
      if (R.cooldown > 0 && R.window <= 0) R.cooldown = Math.max(0, R.cooldown - dt);
      if (s.coffeeT <= 0) removeCoffee(s);
    }
    if (s.herbT > 0) { s.herbT -= dt; ctx.healPlayer(p.maxHp * 0.025 * dt); }   // Cây rau má: 2.5% máu/giây trong 10s
  }

  Game.Core.useRelic = useRelic;
  Game.Core.registerElement({
    init: function (c) {
      ctx = c;
      c.relicInit = relicInit; c.relicSkillMul = relicSkillMul; c.relicHurt = relicHurt; c.relicRevive = relicRevive;
      c.relicWave = relicWave; c.relicKill = relicKill; c.relicUpdate = relicUpdate;
    }
  });
})(window.Game);
