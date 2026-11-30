/* Lưu trữ cục bộ: điểm cao và cài đặt (localStorage).
 * Mọi truy cập đều bọc try/catch: trình duyệt có thể chặn localStorage (file://, chế độ riêng tư).
 * Khi bị chặn, giá trị vẫn giữ trong bộ nhớ đến khi tải lại trang. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';

  const BEST_KEY = 'pastelSurvivors.best';
  const SETTINGS_KEY = 'pastelSurvivors.settings';
  const LOADOUT_KEY = 'pastelSurvivors.loadout';
  const COINS_KEY = 'pastelSurvivors.coins';
  const SKINS_KEY = 'pastelSurvivors.skins';
  const DEFAULT_SKIN_ID = 'mint';
  const UNLOCKED_KEY = 'pastelSurvivors.unlocked';
  const ACCESSORIES_KEY = 'pastelSurvivors.accessories';
  const DEFAULT_SETTINGS = { muted: false };
  const START_COINS = 1000, START_STONES = 1;   // v24: save mới (chưa có key)

  // Bản dự phòng trong bộ nhớ khi localStorage không dùng được.
  let memBest = 0;
  let memSettings = null;
  let memLoadoutRaw = null; // chuỗi JSON của loadout đã lưu trong phiên này
  let memCoinsRaw = null;   // số xu đã lưu trong phiên này (dạng chuỗi)
  let memSkinsRaw = null;   // JSON skins đã lưu trong phiên này
  let memUnlockedRaw = null;     // JSON hệ đã mở khoá (phiên này)
  let memAccessoriesRaw = null;  // JSON phụ kiện (phiên này)

  function readRaw(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function writeRaw(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (err) {
      return false;
    }
  }

  /** Điểm cao nhất đã lưu (0 nếu chưa có hoặc không đọc được). */
  function getBest() {
    const stored = Math.floor(Number(readRaw(BEST_KEY)));
    const fromStore = Number.isFinite(stored) && stored > 0 ? stored : 0;
    return Math.max(fromStore, memBest);
  }

  /** Lưu điểm nếu cao hơn kỷ lục. Trả về true nếu là kỷ lục mới. */
  function saveBest(score) {
    const value = Math.floor(Number(score));
    if (!Number.isFinite(value) || value <= 0) return false;
    const previous = getBest();
    if (value <= previous) return false;
    memBest = value;
    writeRaw(BEST_KEY, String(value));
    return true;
  }

  /** Đọc cài đặt; luôn trả về object mới đầy đủ khoá mặc định. */
  function getSettings() {
    let parsed = null;
    try {
      parsed = JSON.parse(readRaw(SETTINGS_KEY) || 'null');
    } catch (err) {
      parsed = null;
    }
    if (!parsed || typeof parsed !== 'object') {
      parsed = memSettings || {};
    }
    return {
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted
    };
  }

  /** Gộp `patch` vào cài đặt hiện có rồi lưu. Trả về true nếu ghi được vào localStorage. */
  function saveSettings(patch) {
    const current = getSettings();
    const next = {
      muted: patch && typeof patch.muted === 'boolean' ? patch.muted : current.muted
    };
    memSettings = next;
    return writeRaw(SETTINGS_KEY, JSON.stringify(next));
  }

  /** Loadout đã lưu (object) hoặc null nếu thiếu/lỗi. Không kiểm tra từng ô: Core.normalizeLoadout lo. */
  function getLoadout() {
    let raw = readRaw(LOADOUT_KEY);
    if (raw === null) raw = memLoadoutRaw; // storage bị chặn hoặc chưa có: dùng bản trong phiên
    if (raw === null) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch (err) {
      return null;
    }
  }

  /** Lưu loadout dưới dạng JSON. Trả về true nếu ghi được vào localStorage. */
  function saveLoadout(loadout) {
    let json = null;
    try {
      json = JSON.stringify(loadout);
    } catch (err) {
      return false;
    }
    if (typeof json !== 'string') return false;
    memLoadoutRaw = json;
    return writeRaw(LOADOUT_KEY, json);
  }

  /** Số xu hiện có (số nguyên ≥ 0). */
  function getCoins() {
    let raw = readRaw(COINS_KEY);
    if (raw === null) raw = memCoinsRaw;
    if (raw === null) return START_COINS;   // save mới bắt đầu START_COINS xu
    const n = Math.floor(Number(raw));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function setCoins(total) {
    memCoinsRaw = String(total);
    return writeRaw(COINS_KEY, memCoinsRaw);
  }

  /** Cộng xu; bỏ qua n không hợp lệ hoặc âm. Trả về tổng mới. */
  function addCoins(n) {
    const add = Math.floor(Number(n));
    if (!Number.isFinite(add) || add <= 0) return getCoins();
    const total = getCoins() + add;
    setCoins(total);
    return total;
  }

  /** Trừ xu nếu đủ (lưu lại). Không đủ hoặc n không hợp lệ → false, không đổi gì. */
  function spendCoins(n) {
    const cost = Math.floor(Number(n));
    if (!Number.isFinite(cost) || cost < 0) return false;
    const current = getCoins();
    if (current < cost) return false;
    setCoins(current - cost);
    return true;
  }

  /** Chuẩn hoá skins: owned luôn có DEFAULT_SKIN_ID, equipped phải nằm trong owned. */
  function normalizeSkins(obj) {
    const source = obj && typeof obj === 'object' ? obj : {};
    const list = Array.isArray(source.owned) ? source.owned : [];
    const owned = [...new Set([DEFAULT_SKIN_ID, ...list.filter((id) => typeof id === 'string' && id)])];
    const equipped = typeof source.equipped === 'string' && owned.includes(source.equipped)
      ? source.equipped
      : DEFAULT_SKIN_ID;
    return { owned, equipped };
  }

  /** Skins đã sở hữu và đang mặc. Dữ liệu hỏng → mặc định { owned: ['mint'], equipped: 'mint' }. */
  function getSkins() {
    let raw = readRaw(SKINS_KEY);
    if (raw === null) raw = memSkinsRaw;
    if (raw === null) return normalizeSkins(null);
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      parsed = null;
    }
    return normalizeSkins(parsed);
  }

  /** Lưu skins sau khi chuẩn hoá. Trả về true nếu ghi được vào localStorage. */
  function saveSkins(obj) {
    const json = JSON.stringify(normalizeSkins(obj));
    memSkinsRaw = json;
    return writeRaw(SKINS_KEY, json);
  }

  // --- v18: hệ đã mở khoá và phụ kiện ---

  const BASE_UNLOCKED = ['fire', 'water', 'leaf'];
  const ACCESSORY_SLOTS = ['head', 'face'];

  function normalizeUnlocked(list) {
    const source = Array.isArray(list) ? list : [];
    return [...new Set([...BASE_UNLOCKED, ...source.filter((id) => typeof id === 'string' && id)])];
  }

  /** Các hệ đã mở khoá. Luôn chứa fire/water/leaf. */
  function getUnlocked() {
    let raw = readRaw(UNLOCKED_KEY);
    if (raw === null) raw = memUnlockedRaw;
    if (raw === null) return normalizeUnlocked(null);
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      parsed = null;
    }
    return normalizeUnlocked(parsed);
  }

  /** Lưu danh sách hệ đã mở khoá (luôn kèm fire/water/leaf). Trả về true nếu ghi được. */
  function saveUnlocked(list) {
    const json = JSON.stringify(normalizeUnlocked(list));
    memUnlockedRaw = json;
    return writeRaw(UNLOCKED_KEY, json);
  }

  function normalizeAccessories(obj) {
    const source = obj && typeof obj === 'object' ? obj : {};
    const list = Array.isArray(source.owned) ? source.owned : [];
    const owned = [...new Set(list.filter((id) => typeof id === 'string' && id))];
    const eq = source.equipped && typeof source.equipped === 'object' ? source.equipped : {};
    const equipped = {};
    for (const slot of ACCESSORY_SLOTS) {
      const id = eq[slot];
      equipped[slot] = typeof id === 'string' && owned.includes(id) ? id : null;
    }
    return { owned, equipped };
  }

  /** Phụ kiện: { owned: [], equipped: { head: null, face: null } } mặc định. */
  function getAccessories() {
    let raw = readRaw(ACCESSORIES_KEY);
    if (raw === null) raw = memAccessoriesRaw;
    if (raw === null) return normalizeAccessories(null);
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      parsed = null;
    }
    return normalizeAccessories(parsed);
  }

  /** Lưu phụ kiện sau khi chuẩn hoá. Trả về true nếu ghi được. */
  function saveAccessories(obj) {
    const json = JSON.stringify(normalizeAccessories(obj));
    memAccessoriesRaw = json;
    return writeRaw(ACCESSORIES_KEY, json);
  }

  // --- v21 (SPEC §26.10): chìa, linh thạch, cây kỹ năng, bảng xếp hạng, hồ sơ ---

  var KEYS_KEY = 'pastelSurvivors.keys', STONES_KEY = 'pastelSurvivors.stones';
  var TREE_KEY = 'pastelSurvivors.tree', RANKS_KEY = 'pastelSurvivors.ranks', PROFILE_KEY = 'pastelSurvivors.profile';
  var RANK_MAX = 10, NAME_MAX = 16, DEFAULT_NAME = 'Người chơi';
  var memCounts = {};          // key → chuỗi số (bản dự phòng trong phiên)
  var memTreeRaw = null, memRanksRaw = null, memProfileRaw = null;

  function readCount(key, fallback) {
    var raw = readRaw(key);
    if (raw === null) raw = memCounts[key] === undefined ? null : memCounts[key];
    if (raw === null && fallback !== undefined) return fallback;
    var n = Math.floor(Number(raw));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function writeCount(key, n) {
    memCounts[key] = String(n);
    return writeRaw(key, memCounts[key]);
  }

  function addCount(key, n, fallback) {
    var add = Math.floor(Number(n));
    if (!Number.isFinite(add) || add <= 0) return readCount(key, fallback);
    var total = readCount(key, fallback) + add;
    writeCount(key, total);
    return total;
  }

  function spendCount(key, n, fallback) {
    var cost = Math.floor(Number(n));
    if (!Number.isFinite(cost) || cost < 0) return false;
    var current = readCount(key, fallback);
    if (current < cost) return false;
    writeCount(key, current - cost);
    return true;
  }

  function getKeys() { return readCount(KEYS_KEY); }
  function addKeys(n) { return addCount(KEYS_KEY, n); }
  function spendKeys(n) { return spendCount(KEYS_KEY, n); }
  function getStones() { return readCount(STONES_KEY, START_STONES); }
  function addStones(n) { return addCount(STONES_KEY, n, START_STONES); }
  function spendStones(n) { return spendCount(STONES_KEY, n, START_STONES); }

  // Cây kỹ năng: { nodeId: rank }, chỉ giữ rank nguyên dương.
  function normalizeTree(obj) {
    var out = {};
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
    Object.keys(obj).forEach(function (id) {
      var r = Math.floor(Number(obj[id]));
      if (id && Number.isFinite(r) && r > 0) out[id] = r;
    });
    return out;
  }

  function getTree() {
    var raw = readRaw(TREE_KEY);
    if (raw === null) raw = memTreeRaw;
    if (raw === null) return {};
    try { return normalizeTree(JSON.parse(raw)); } catch (err) { return {}; }
  }

  function saveTree(obj) {
    var json = JSON.stringify(normalizeTree(obj));
    memTreeRaw = json;
    return writeRaw(TREE_KEY, json);
  }

  // Một dòng xếp hạng: { wave, kills, score, time, name }.
  function normalizeRank(e) {
    if (!e || typeof e !== 'object') return null;
    var wave = Math.floor(Number(e.wave)), kills = Math.floor(Number(e.kills)), score = Math.floor(Number(e.score));
    return {
      wave: Number.isFinite(wave) && wave > 0 ? wave : 0,
      kills: Number.isFinite(kills) && kills > 0 ? kills : 0,
      score: Number.isFinite(score) && score > 0 ? score : 0,
      time: Number.isFinite(Number(e.time)) ? Number(e.time) : 0,
      name: typeof e.name === 'string' && e.name ? e.name.slice(0, NAME_MAX) : DEFAULT_NAME
    };
  }

  function sortRanks(list) {
    list.sort(function (a, b) { return (b.wave - a.wave) || (b.kills - a.kills); });
    return list.slice(0, RANK_MAX);
  }

  /** Top 10 theo wave rồi kill. */
  function getRanks() {
    var raw = readRaw(RANKS_KEY);
    if (raw === null) raw = memRanksRaw;
    if (raw === null) return [];
    var parsed = null;
    try { parsed = JSON.parse(raw); } catch (err) { return []; }
    if (!Array.isArray(parsed)) return [];
    return sortRanks(parsed.map(normalizeRank).filter(function (e) { return e !== null; }));
  }

  /** Thêm một dòng vào bảng xếp hạng. Trả về vị trí 1..10 nếu vào top, 0 nếu không. */
  function addRank(entry) {
    var row = normalizeRank(entry);
    if (!row) return 0;
    var list = sortRanks(getRanks().concat([row]));
    var json = JSON.stringify(list);
    memRanksRaw = json;
    writeRaw(RANKS_KEY, json);
    return list.indexOf(row) === -1 ? 0 : list.indexOf(row) + 1;
  }

  function getProfile() {
    var raw = readRaw(PROFILE_KEY);
    if (raw === null) raw = memProfileRaw;
    var parsed = null;
    try { parsed = raw === null ? null : JSON.parse(raw); } catch (err) { parsed = null; }
    var name = parsed && typeof parsed.name === 'string' ? parsed.name.trim().slice(0, NAME_MAX) : '';
    return { name: name || DEFAULT_NAME };
  }

  function saveProfile(obj) {
    var name = obj && typeof obj.name === 'string' ? obj.name.trim().slice(0, NAME_MAX) : '';
    var json = JSON.stringify({ name: name || DEFAULT_NAME });
    memProfileRaw = json;
    return writeRaw(PROFILE_KEY, json);
  }

  // --- v22 (SPEC §27.3/27.4): relic, thành tựu, hệ đã sở hữu. Mỗi key là JSON; lỗi đọc → mặc định. ---

  var RELICS_KEY = 'pastelSurvivors.relics', ACH_KEY = 'pastelSurvivors.achievements', OWNED_EL_KEY = 'pastelSurvivors.ownedElements';
  var memJson = {};   // key → JSON đã lưu trong phiên (bản dự phòng khi localStorage bị chặn)

  function readJson(key) {
    var raw = readRaw(key);
    if (raw === null) raw = memJson[key] === undefined ? null : memJson[key];
    if (raw === null) return null;
    try { return JSON.parse(raw); } catch (err) { return null; }
  }

  function writeJson(key, value) {
    var json = JSON.stringify(value);
    memJson[key] = json;
    return writeRaw(key, json);
  }

  function idList(list) {
    return Array.isArray(list) ? [...new Set(list.filter(function (id) { return typeof id === 'string' && id; }))] : [];
  }

  /** Relic: owned (id đã mua), equipped [slot1, slot2] (id | null), ult [id R phụ, id R phụ] (id | null). */
  function normalizeRelics(obj) {
    var src = obj && typeof obj === 'object' ? obj : {};
    var eq = Array.isArray(src.equipped) ? src.equipped : [];
    var ult = Array.isArray(src.ult) ? src.ult : [];
    var owned = idList(src.owned);
    var equipped = [0, 1].map(function (i) { return typeof eq[i] === 'string' && eq[i] && owned.indexOf(eq[i]) >= 0 ? eq[i] : null; });
    if (equipped[0] && equipped[0] === equipped[1]) equipped[1] = null;   // không mang 2 relic giống nhau
    var ultOut = [0, 1].map(function (i) { return typeof ult[i] === 'string' && ult[i] ? ult[i] : null; });
    return { owned: owned, equipped: equipped, ult: ultOut };
  }

  function getRelics() {
    return normalizeRelics(readJson(RELICS_KEY));
  }

  function saveRelics(obj) {
    var v = normalizeRelics(obj);
    return writeJson(RELICS_KEY, v);
  }

  /** Thành tựu đã đạt (mảng id). */
  function getAch() {
    return idList(readJson(ACH_KEY));
  }

  function saveAch(list) {
    return writeJson(ACH_KEY, idList(list));
  }

  /** Hệ đã sở hữu (mua trong Shop). */
  function getOwnedElements() {
    return idList(readJson(OWNED_EL_KEY));
  }

  function saveOwnedElements(list) {
    return writeJson(OWNED_EL_KEY, idList(list));
  }

  Game.Storage = {
    getBest, saveBest, getSettings, saveSettings, getLoadout, saveLoadout,
    getCoins, addCoins, spendCoins, getSkins, saveSkins,
    getUnlocked, saveUnlocked, getAccessories, saveAccessories,
    getKeys, addKeys, spendKeys, getStones, addStones, spendStones,
    getTree, saveTree, getRanks, addRank, getProfile, saveProfile,
    getRelics, saveRelics, getAch, saveAch, getOwnedElements, saveOwnedElements
  };
})(window.Game);
