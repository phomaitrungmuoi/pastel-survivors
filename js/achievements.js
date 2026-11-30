window.Game = window.Game || {};

// achievements.js — Thành tựu (SPEC §27.4). Thưởng 600 xu lần đầu. main.js dựng ctx rồi gọi evaluate(ctx, earned).
// ctx = { wave, time, bossesDefeated:[ids] (cả đời), runBosses:[ids] (ván này), ownedElements:[ids], ownedRelics:[ids], allElements:[ids],
//   allRelics:[ids] (mua được), elements:[ids dùng trong ván], skills:[ids hệ của Q/E/R đang trang bị], relics:[ids mang], idle25:bool,
//   gachaDry:number (số lần quay liên tiếp không ra epic), soundHits:number (zombie dính sóng vang cả đời), frozenAtOnce:number,
//   holyFull:bool, crystalBossKill:bool, skillsAtOnce:number, wavesSurvived:number, usedSkillIds:[ids chiêu dùng trong ván] }
(function (Game) {
  'use strict';

  var REWARD = 600;
  function has(a, id) { return (a || []).indexOf(id) >= 0; }
  function hasAll(a, list) { return list.every(function (x) { return has(a, x); }); }
  var BOSS_NAMES = Game.Relics ? Game.Relics.BOSSES : {};

  var LIST = [];
  function add(id, name, desc, test) { LIST.push({ id: id, name: name, desc: desc, test: test }); }

  [5, 10, 25, 50, 100].forEach(function (w) {
    add('wave' + w, 'Cột mốc ' + w, 'Vượt qua wave ' + w, function (c) { return c.wave - 1 >= w; });
  });
  add('elems_all', 'Nhà sưu tập', 'Mở khoá tất cả nguyên tố', function (c) { return hasAll(c.ownedElements, c.allElements || []) && (c.allElements || []).length > 0; });
  add('relics_all', 'Kho báu sống', 'Mua đủ mọi relic', function (c) { return hasAll(c.ownedRelics, c.allRelics || []) && (c.allRelics || []).length > 0; });
  add('boss8run', 'Thợ săn boss', 'Hạ 8 boss khác nhau trong một ván', function (c) { return (c.runBosses || []).length >= 8; });
  add('dry60', 'Hắc vận', 'Quay gacha 60 lần liên tiếp không ra epic', function (c) { return c.gachaDry >= 60; });
  add('survive792', 'Trường sinh', 'Sống sót 13 phút 12 giây', function (c) { return c.time >= 792; });
  add('aura_job', 'Đôi giày đối nghịch', 'Mang Aura bá khí và Job application, sống tới wave 25', function (c) { return has(c.relics, 'aura') && has(c.relics, 'jobapp') && c.wave >= 25; });
  add('sound25', 'Âm vang', 'Sóng vang đánh trúng tổng 25 zombie', function (c) { return c.soundHits >= 25; });
  add('freeze50', 'Kỷ băng hà', 'Đóng băng 50 zombie cùng lúc', function (c) { return c.frozenAtOnce >= 50; });
  add('holy_full', 'Lưỡi kiếm thánh', 'Dùng hết số lần lướt của Thánh kiếm', function (c) { return !!c.holyFull; });
  add('idle25', 'Tĩnh tâm', 'Đứng yên 25s lúc bắt đầu ván', function (c) { return !!c.idle25; });
  add('crystal_boss', 'Mảnh vỡ định mệnh', 'Kết liễu boss bằng tinh thể lơ lửng', function (c) { return !!c.crystalBossKill; });
  add('six_skills', 'Sáu tay', 'Dùng 6 kỹ năng trong 10s', function (c) { return c.skillsAtOnce >= 6; });
  Object.keys(BOSS_NAMES).forEach(function (b) {
    add('boss_' + b, 'Diệt ' + BOSS_NAMES[b], 'Đánh bại ' + BOSS_NAMES[b], function (c) { return has(c.bossesDefeated, b); });
  });
  // Chiêu đã dùng → hệ của chiêu (theo CONFIG.skills); usedSkillIds là id kỹ năng thật.
  function usedElements(c) {
    var sk = (Game.CONFIG && Game.CONFIG.skills) || {};
    return (c.usedSkillIds || []).map(function (id) { return sk[id] && sk[id].element; }).filter(Boolean);
  }
  add('combo_tech', 'Bộ ba lực hút', 'Dùng Khối hút, Xoáy nước, Cầu trọng lực và sống qua wave 30', function (c) {
    return c.wave >= 30 && hasAll(c.usedSkillIds, ['gravCube', 'waterVortex', 'gravityOrb']);
  });
  add('combo_fire', 'Ngọn lửa tam đầu', 'Dùng 1 chiêu Lửa, 1 Phượng hoàng, 1 Dung nham và sống qua wave 30', function (c) {
    return c.wave >= 30 && hasAll(usedElements(c), ['fire', 'phoenix', 'lava']);
  });
  add('combo_wet', 'Đầm lầy độc', 'Dùng 1 chiêu Nước, 1 Acid, 1 Slime và sống qua wave 30', function (c) {
    return c.wave >= 30 && hasAll(usedElements(c), ['water', 'acid', 'slime']);
  });
  add('combo_light', 'Bốn phương thiện ác', 'Dùng đủ Bóng tối, Ánh sáng, Thiên thần, Ác quỷ và vượt wave 30', function (c) {
    return c.wave >= 30 && hasAll(c.elements, ['dark', 'light', 'angel', 'demon']);
  });
  add('combo_time', 'Thời không', 'Dùng hệ Thời gian và Không gian, sống tới wave 30', function (c) { return c.wave >= 30 && hasAll(c.elements, ['time', 'space']); });
  var STARTER = ['fire', 'water', 'leaf'];                    // hệ có sẵn từ đầu (Storage BASE_UNLOCKED): không thưởng
  (Game.Relics ? Game.Relics.ELEMENTS : []).forEach(function (e) {
    if (STARTER.indexOf(e) >= 0) return;
    var nm = (Game.CONFIG.elements[e] && Game.CONFIG.elements[e].name) || e;
    add('own_' + e, 'Làm chủ ' + nm, 'Mở khoá nguyên tố ' + nm, function (c) { return has(c.ownedElements, e); });
  });

  /** Trả danh sách id mới đạt (chưa có trong earned). */
  function evaluate(ctx, earned) {
    var out = [];
    LIST.forEach(function (a) {
      if (has(earned, a.id)) return;
      var ok = false;
      try { ok = !!a.test(ctx); } catch (e) { ok = false; }
      if (ok) out.push(a.id);
    });
    return out;
  }

  Game.Achievements = { LIST: LIST, REWARD: REWARD, evaluate: evaluate, byId: function (id) { return LIST.filter(function (a) { return a.id === id; })[0] || null; } };
})(window.Game);
