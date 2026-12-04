/* Đầu vào: phím gán lại được (mặc định WASD, 1-4 kỹ năng, Q/E relic, Shift lướt, Space tự bắn, F tốc độ), chuột (nhắm, bắn),
 * và cảm ứng đa chạm (Pointer Events: stick nổi, nút Bắn/Q/E/R/Lướt/Chế độ/Tự bắn/Tạm dừng). */
window.Game = window.Game || {};
(function (Game) {
  'use strict';

  const state = {
    up: false, down: false, left: false, right: false,
    mouseX: 0, mouseY: 0, // px CSS so với góc trên-trái canvas
    mouseDown: false
  };

  // v23: phím gán lại được (Cài đặt). Dùng e.code để không phụ thuộc bố cục bàn phím. Mũi tên luôn di chuyển.
  // Ô kỹ năng trong Core vẫn tên Q/E/F/R; phím mặc định 1/2/3 (Q/E/R; ô F không còn phím). Q/E = relic 1/2, Shift trái = lướt, Space = tự bắn, F = tốc độ.
  const DEFAULT_KEYS = {
    up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD',
    skillQ: 'Digit1', skillE: 'Digit2', skillR: 'Digit3',   // v26: bỏ ô 3 cũ (F) → chiêu cuối về phím 3
    relic1: 'KeyQ', relic2: 'KeyE', dash: 'ShiftLeft', auto: 'Space', speed: 'KeyF'
  };
  const ACTION_LABELS = {
    up: 'Lên', down: 'Xuống', left: 'Trái', right: 'Phải',
    skillQ: 'Kỹ năng 1', skillE: 'Kỹ năng 2', skillR: 'Chiêu cuối (3)',
    relic1: 'Relic 1', relic2: 'Relic 2', dash: 'Lướt', auto: 'Bật/tắt tự bắn', speed: 'Tốc độ game'
  };
  const KEYS_STORE = 'pastelSurvivors.keys';
  const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  const SKILL_OF = { skillQ: 'Q', skillE: 'E', skillF: 'F', skillR: 'R' };
  let keymap = Object.assign({}, DEFAULT_KEYS);
  let byCode = {};
  let captureCb = null;

  function rebuild() {
    byCode = {};
    Object.keys(keymap).forEach(function (act) { if (keymap[act]) byCode[keymap[act]] = act; });
  }
  function loadKeys() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(KEYS_STORE) || 'null');
      if (raw && typeof raw === 'object') {
        if (raw.skillR === 'Digit4' && raw.skillF === 'Digit3') raw.skillR = 'Digit3';   // bản lưu cũ (1-2-3-4): chiêu cuối về phím 3
        Object.keys(DEFAULT_KEYS).forEach(function (act) { if (typeof raw[act] === 'string' && raw[act]) keymap[act] = raw[act]; });
      }
    } catch (err) { /* bộ nhớ chặn: dùng mặc định */ }
    rebuild();
  }
  function saveKeys() {
    try { window.localStorage.setItem(KEYS_STORE, JSON.stringify(keymap)); } catch (err) { /* không lưu được: giữ trong phiên */ }
  }
  /** Gán phím code cho act; phím đang dùng ở hành động khác thì đổi chỗ cho nhau (không để 2 hành động cùng 1 phím). */
  function setKey(act, code) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_KEYS, act) || !code || code === 'Escape') return false;
    const other = byCode[code];
    if (other && other !== act) keymap[other] = keymap[act];
    keymap[act] = code;
    rebuild(); saveKeys(); resetInput();
    return true;
  }
  function resetKeys() { keymap = Object.assign({}, DEFAULT_KEYS); rebuild(); saveKeys(); resetInput(); }
  function getKeymap() { return Object.assign({}, keymap); }
  /** Nhãn ngắn để hiện trên HUD: 'Digit1' → '1', 'KeyQ' → 'Q', 'ShiftLeft' → 'Shift'. */
  function codeLabel(code) {
    if (!code) return '—';
    if (/^Digit\d$/.test(code)) return code.slice(5);
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Numpad\d$/.test(code)) return 'Num' + code.slice(6);
    const map = { ShiftLeft: 'Shift', ShiftRight: 'Shift P', ControlLeft: 'Ctrl', ControlRight: 'Ctrl P', AltLeft: 'Alt', AltRight: 'Alt P',
      Space: 'Space', Tab: 'Tab', CapsLock: 'Caps', Enter: 'Enter', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
      Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\' };
    return map[code] || code;
  }
  function keyLabel(act) { return codeLabel(keymap[act]); }
  /** Bắt phím kế tiếp để gán (Cài đặt). cb(code) — Esc → cb(null). */
  function captureKey(cb) { captureCb = cb; }

  // Giá trị cảm ứng; nếu Game.CONFIG.touch có, ghi đè các khoá tương ứng.
  const TOUCH_DEFAULTS = {
    stickRadius: 70,      // px CSS: bán kính tối đa của stick nổi
    stickDeadZone: 0.12,  // vùng chết của stick (tỉ lệ)
    dragPx: 10,           // kéo quá ngưỡng này mới tính là nhắm thủ công
    maxDragPx: 110,       // kéo đến đây thì đạt 100% tầm của chiêu
    minDist01: 0,         // v24b: kéo ngắn = đặt gần người chơi (main.js giữ tối thiểu 8% tầm)
    pendingAimMs: 300     // giữ hướng nhắm sau khi thả kỹ năng (ms)
  };
  const ACTION_BUTTONS = new Set(['tbtn-dash', 'tbtn-mode', 'tbtn-auto', 'tbtn-pause', 'tbtn-speed', 'tbtn-relic1', 'tbtn-relic2']);
  const SQRT1_2 = Math.SQRT1_2;

  let canvasRef = null;
  let initialized = false;
  let dashQueued = false;

  let skillQueued = { Q: false, E: false, R: false, F: false };
  let skillHeld = { Q: false, E: false, R: false, F: false };
  let upgradeQueued = { Q: false, E: false, R: false, F: false };
  let relicQueued = { 1: false, 2: false };
  let speedQueued = false;
  let autoFireQueued = false;
  let altFireQueued = false;

  // --- Trạng thái cảm ứng ---
  const pointers = new Map();   // pointerId → { role: 'stick'|'fire'|'skill', ... }
  const touchMove = { x: 0, y: 0 };
  let fireHeld = false;
  let fireAim = null;           // { dx, dy, dist01 } khi kéo nút Bắn
  let skillAim = null;          // { key, dragged, dx, dy, dist01 } khi đang nhắm kỹ năng
  let pendingAim = null;        // { aim, until } sau khi thả kỹ năng (không kéo → { auto: true })

  function resetInput() {
    state.up = false;
    state.down = false;
    state.left = false;
    state.right = false;
    state.mouseDown = false;
    dashQueued = false;
    skillQueued = { Q: false, E: false, R: false, F: false };
    skillHeld = { Q: false, E: false, R: false, F: false };
    upgradeQueued = { Q: false, E: false, R: false, F: false };
    relicQueued = { 1: false, 2: false };
    speedQueued = false;
    autoFireQueued = false;
    altFireQueued = false;
    pointers.clear();
    if (typeof document !== 'undefined' && document.getElementById) resetStick();
    touchMove.x = 0;
    touchMove.y = 0;
    fireHeld = false;
    fireAim = null;
    skillAim = null;
    pendingAim = null;
  }

  // Space khi focus trên <button> giữ nguyên để nút vẫn bấm được bằng Space.
  function focusIsButton() {
    const el = document.activeElement;
    return Boolean(el && el.tagName === 'BUTTON');
  }

  function emitEvent(name) {
    if (Game.Events) Game.Events.emit(name, {});
  }

  function isPlaying() {
    return Boolean(Game.state && Game.state.status === 'playing');
  }

  function touchCfg() {
    return Object.assign({}, TOUCH_DEFAULTS, Game.CONFIG && Game.CONFIG.touch);
  }

  function onKeyDown(e) {
    if (captureCb) {                                   // đang gán phím trong Cài đặt
      e.preventDefault(); e.stopImmediatePropagation();
      const cb = captureCb; captureCb = null;
      cb(e.code === 'Escape' ? null : e.code);
      return;
    }
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;   // đang gõ tên: không tính phím game
    if (e.code === 'Escape') { if (!e.repeat) emitEvent('input:pause'); return; }
    if (e.code === 'KeyM' && !byCode.KeyM) { if (!e.repeat) emitEvent('input:mute'); return; }
    const arrow = ARROWS[e.code];
    if (arrow) { state[arrow] = true; e.preventDefault(); }
    const act = byCode[e.code];
    if (!act) return;
    if (e.code === 'Space' || e.code === 'Tab' || arrow) { if (!focusIsButton()) e.preventDefault(); }
    if (act === 'up' || act === 'down' || act === 'left' || act === 'right') { state[act] = true; return; }
    const skill = SKILL_OF[act];
    if (skill) {
      skillHeld[skill] = true;
      if (!e.repeat) skillQueued[skill] = true;
      return;
    }
    if (e.repeat) return;
    if (act === 'dash') dashQueued = true;
    else if (act === 'auto') autoFireQueued = true;
    else if (act === 'relic1') relicQueued[1] = true;
    else if (act === 'relic2') relicQueued[2] = true;
    else if (act === 'speed') speedQueued = true;
  }

  function onKeyUp(e) {
    const arrow = ARROWS[e.code];
    if (arrow) state[arrow] = false;
    const act = byCode[e.code];
    if (!act) return;
    if (act === 'up' || act === 'down' || act === 'left' || act === 'right') state[act] = false;
    const skill = SKILL_OF[act];
    if (skill) skillHeld[skill] = false;
  }

  function updateMouse(e) {
    const rect = canvasRef.getBoundingClientRect();
    state.mouseX = e.clientX - rect.left;
    state.mouseY = e.clientY - rect.top;
  }

  function onMouseDown(e) {
    if (e.button !== 0) return;
    updateMouse(e);
    state.mouseDown = true;
  }

  // Lắng nghe trên window để nhả chuột ngoài canvas vẫn không bị kẹt.
  function onMouseUp(e) {
    if (e.button === 0) state.mouseDown = false;
  }

  // --- Cảm ứng: tiện ích ---

  function isTouchEvent(e) {
    return e.pointerType === 'touch' || e.pointerType === 'pen';
  }

  function isOverCancel(x, y) {
    const el = document.getElementById('touch-cancel');
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  /** Vector đơn vị + độ dài 0..1 từ độ kéo (px). null nếu chưa kéo. */
  function aimFrom(dx, dy, minDist01) {
    const cfg = touchCfg();
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return null;
    return {
      dx: dx / len,
      dy: dy / len,
      dist01: Math.min(1, Math.max(minDist01, len / cfg.maxDragPx))
    };
  }

  function clearPendingAim() {
    pendingAim = null;
  }

  /** Lấy { dx, dy, dist01 } cho kỹ năng: id và chargeable đọc từ Game.state.player.loadout. */
  // v21: id lấy từ ô hiện tại (player.skills[key].id, đúng bộ A/B). kind: 'point' (vùng tại điểm) | 'dir' (hướng).
  function skillInfo(key) {
    const player = Game.state && Game.state.player;
    const slot = player && player.skills ? player.skills[key] : null;
    const def = slot && slot.id && Game.CONFIG && Game.CONFIG.skills ? Game.CONFIG.skills[slot.id] : null;
    const kind = def && (def.aim === 'dir' || def.aim === 'point') ? def.aim : (def && def.range ? 'point' : 'dir');
    return { chargeable: Boolean(def && def.chargeable), kind, range: def && def.range ? def.range : 0 };
  }

  // --- Stick nổi (nửa trái màn hình) → getMove() ---

  // v23 (Index): joystick nổi — vòng hiện ngay dưới ngón tay, núm đi theo ngón; nhả tay thì về chỗ mặc định.
  function stickEls() { return { box: document.getElementById('stick'), knob: document.getElementById('stick-knob'), layer: document.getElementById('touch') }; }
  function placeStick(cx, cy) {
    const el = stickEls();
    if (!el.box || !el.layer) return;
    const r = el.layer.getBoundingClientRect(), half = el.box.offsetWidth / 2;
    el.box.style.left = (cx - r.left - half) + 'px';
    el.box.style.top = (cy - r.top - half) + 'px';
    el.box.style.bottom = 'auto';
    el.box.classList.add('active');
  }
  function moveKnob(dx, dy) {
    const el = stickEls();
    if (!el.box || !el.knob) return;
    const k = (el.box.offsetWidth * 0.5 * 0.62) / touchCfg().stickRadius;   // núm chạy tới gần mép vòng khi đạt bán kính stick
    el.knob.style.setProperty('--kx', (dx * k) + 'px');
    el.knob.style.setProperty('--ky', (dy * k) + 'px');
  }
  function resetStick() {
    const el = stickEls();
    if (!el.box) return;
    el.box.style.left = ''; el.box.style.top = ''; el.box.style.bottom = '';
    el.box.classList.remove('active');
    if (el.knob) { el.knob.style.setProperty('--kx', '0px'); el.knob.style.setProperty('--ky', '0px'); }
  }

  function startStick(e) {
    e.preventDefault();
    pointers.set(e.pointerId, { role: 'stick', cx: e.clientX, cy: e.clientY });
    touchMove.x = 0;
    touchMove.y = 0;
    placeStick(e.clientX, e.clientY);
    moveKnob(0, 0);
  }

  // v21: stick đi theo ngón tay — kéo quá bán kính thì tâm trượt theo (ngón tay luôn ở mép vòng).
  function updateStick(rec, e) {
    const cfg = touchCfg();
    let dx = e.clientX - rec.cx;
    let dy = e.clientY - rec.cy;
    let len = Math.hypot(dx, dy);
    if (len > cfg.stickRadius) {
      rec.cx = e.clientX - dx / len * cfg.stickRadius;
      rec.cy = e.clientY - dy / len * cfg.stickRadius;
      dx = e.clientX - rec.cx; dy = e.clientY - rec.cy; len = Math.hypot(dx, dy);
      placeStick(rec.cx, rec.cy);                          // tâm trượt theo → vòng cũng trượt theo
    }
    moveKnob(dx, dy);
    const n = Math.min(1, len / cfg.stickRadius);
    if (len < 1e-6 || n < cfg.stickDeadZone) {
      touchMove.x = 0;
      touchMove.y = 0;
      return;
    }
    const scaled = (n - cfg.stickDeadZone) / (1 - cfg.stickDeadZone);
    touchMove.x = (dx / len) * scaled;
    touchMove.y = (dy / len) * scaled;
  }

  /** Vector di chuyển đã chuẩn hoá (đi chéo không nhanh hơn). Cộng cả phím và stick. Trả về object mới. */
  function getMove() {
    let x = (state.right ? 1 : 0) - (state.left ? 1 : 0);
    let y = (state.down ? 1 : 0) - (state.up ? 1 : 0);
    if (x !== 0 && y !== 0) {
      x *= SQRT1_2;
      y *= SQRT1_2;
    }
    x += touchMove.x;
    y += touchMove.y;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  // --- Nút Bắn: giữ = bắn; kéo = hướng nhắm ---

  function handleFireDown(e, btn) {
    e.preventDefault();
    const r = btn.getBoundingClientRect();
    pointers.set(e.pointerId, { role: 'fire', cx: r.left + r.width / 2, cy: r.top + r.height / 2 });
    fireHeld = true;
    fireAim = null;
    state.mouseDown = true;
    clearPendingAim();
  }

  function updateFire(rec, e) {
    const cfg = touchCfg();
    const dx = e.clientX - rec.cx;
    const dy = e.clientY - rec.cy;
    fireAim = Math.hypot(dx, dy) > cfg.dragPx ? aimFrom(dx, dy, 0) : null;
  }

  // v26 dọc: nhân vật luôn ở giữa màn game → hướng bắn = từ tâm màn game tới ngón tay
  function startScreenFire(e, gh) {
    e.preventDefault();
    const rec = { role: 'fire', cx: window.innerWidth / 2, cy: gh / 2 };
    pointers.set(e.pointerId, rec);
    fireHeld = true;
    state.mouseDown = true;
    clearPendingAim();
    const dx = e.clientX - rec.cx, dy = e.clientY - rec.cy;
    fireAim = Math.hypot(dx, dy) > 4 ? aimFrom(dx, dy, 0) : null;
  }

  function endFire() {
    fireHeld = false;
    fireAim = null;
    state.mouseDown = false;
  }

  // --- Q/E/R: kéo để nhắm; gồng = keydown/keyup; thường = thả tay mới tung ---

  function handleSkillDown(e, btn, key) {
    e.preventDefault();
    const { chargeable, kind, range } = skillInfo(key);
    const r = btn.getBoundingClientRect();
    pointers.set(e.pointerId, {
      role: 'skill', key, chargeable, kind, range,
      cx: e.clientX, cy: e.clientY,          // v24b: gốc kéo = chỗ ngón tay chạm (không phải tâm nút) → không lệch khi chạm mép nút
      dx: 0, dy: 0, dragged: false, cancelled: false
    });
    void r;
    skillAim = { key, dragged: false, dx: 0, dy: 0, dist01: 0, kind, range };
    skillHeld[key] = true;
    if (chargeable) skillQueued[key] = true; // gồng: keydown
    clearPendingAim();
  }

  function updateSkill(rec, e) {
    const cfg = touchCfg();
    rec.dx = e.clientX - rec.cx;
    rec.dy = e.clientY - rec.cy;
    const len = Math.hypot(rec.dx, rec.dy);
    if (len > cfg.maxDragPx) {                // v24b: kéo quá tầm thì gốc trượt theo (như joystick) → đổi hướng tức thì, không phải kéo ngược cả quãng
      rec.cx = e.clientX - rec.dx / len * cfg.maxDragPx; rec.cy = e.clientY - rec.dy / len * cfg.maxDragPx;
      rec.dx = e.clientX - rec.cx; rec.dy = e.clientY - rec.cy;
    }
    rec.dragged = rec.dragged || len > cfg.dragPx;   // đã kéo một lần thì giữ chế độ nhắm tay (kéo về giữa = đặt sát người)
    const aim = rec.dragged ? aimFrom(rec.dx, rec.dy, cfg.minDist01) : null;
    rec.cancelled = isOverCancel(e.clientX, e.clientY);
    skillAim = {
      key: rec.key,
      dragged: rec.dragged,
      dx: aim ? aim.dx : 0,
      dy: aim ? aim.dy : 0,
      dist01: aim ? aim.dist01 : 0,
      kind: rec.kind, range: rec.range
    };
  }

  function endSkill(rec, e, forceCancel) {
    const cfg = touchCfg();
    skillHeld[rec.key] = false;
    skillAim = null;
    if (rec.chargeable) return; // gồng: keyup đã báo; đã queue lúc nhấn
    const cancelled = forceCancel || rec.cancelled || isOverCancel(e.clientX, e.clientY);
    if (cancelled) return;
    skillQueued[rec.key] = true;
    const aim = rec.dragged ? aimFrom(rec.dx, rec.dy, cfg.minDist01) : null;
    pendingAim = {
      aim: aim ? { dx: aim.dx, dy: aim.dy, dist01: aim.dist01 } : { auto: true },
      until: performance.now() + cfg.pendingAimMs
    };
  }

  // --- Nút Lướt / chế độ / tự bắn / tạm dừng: nhấn = như phím ---

  function handleActionDown(e, id) {
    e.preventDefault();
    if (id === 'tbtn-dash') dashQueued = true;
    else if (id === 'tbtn-mode') altFireQueued = true;
    else if (id === 'tbtn-auto') autoFireQueued = true;
    else if (id === 'tbtn-pause') emitEvent('input:pause');
    else if (id === 'tbtn-speed') speedQueued = true;
    else if (id === 'tbtn-relic1') relicQueued[1] = true;
    else if (id === 'tbtn-relic2') relicQueued[2] = true;
  }

  function handleButtonDown(e, btn) {
    if (!isPlaying()) return;
    const id = btn.id;
    if (id === 'tbtn-fire') return handleFireDown(e, btn);
    const skillMatch = /^tbtn-([QERF])$/.exec(id);
    if (skillMatch) return handleSkillDown(e, btn, skillMatch[1]);
    if (ACTION_BUTTONS.has(id)) return handleActionDown(e, id);
    return undefined;
  }

  // --- Router Pointer Events (chỉ chạm/bút; chuột vẫn đi qua listener cũ) ---

  function onPointerDown(e) {
    if (!isTouchEvent(e)) return;
    const btn = e.target instanceof Element ? e.target.closest('.tbtn') : null;
    if (btn) {
      handleButtonDown(e, btn);
      return;
    }
    if (!isPlaying()) return;
    if (document.body.classList.contains('portrait')) {          // v26 dọc: chạm màn game = bắn về chỗ chạm; chạm bảng dưới = joystick
      const gh = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gh')) || window.innerHeight / 2;
      if (e.clientY < gh) return startScreenFire(e, gh);
      return startStick(e);
    }
    if (e.clientX < window.innerWidth / 2) startStick(e);
  }

  function onPointerMove(e) {
    const rec = pointers.get(e.pointerId);
    if (!rec) return;
    if (rec.role === 'stick') updateStick(rec, e);
    else if (rec.role === 'fire') updateFire(rec, e);
    else if (rec.role === 'skill') updateSkill(rec, e);
  }

  function onPointerEnd(e) {
    const rec = pointers.get(e.pointerId);
    if (!rec) return;
    pointers.delete(e.pointerId);
    if (rec.role === 'stick') {
      touchMove.x = 0;
      touchMove.y = 0;
      resetStick();
    } else if (rec.role === 'fire') {
      endFire();
    } else if (rec.role === 'skill') {
      endSkill(rec, e, e.type === 'pointercancel');
    }
  }

  /** Hướng nhắm từ cảm ứng: { dx, dy, dist01 } | { auto: true } | null (không nhắm cảm ứng). */
  function getTouchAim() {
    if (skillAim) {
      if (!skillAim.dragged) return { auto: true };
      return { dx: skillAim.dx, dy: skillAim.dy, dist01: skillAim.dist01, kind: skillAim.kind, range: skillAim.range };
    }
    if (fireAim) return { dx: fireAim.dx, dy: fireAim.dy, dist01: fireAim.dist01 };
    if (fireHeld) return { auto: true };
    if (pendingAim && performance.now() < pendingAim.until) {
      return Object.assign({}, pendingAim.aim);
    }
    return null;
  }

  /** true khi đang kéo nhắm kỹ năng (để Render vẽ đường nhắm). */
  function isTouchAiming() {
    return Boolean(skillAim && skillAim.dragged);
  }

  /** Gắn listener một lần. canvas: phần tử #game. Không đọc Game.state ở đây (chưa có lúc init). */
  function init(canvas) {
    if (initialized) return;
    initialized = true;
    canvasRef = canvas;

    window.addEventListener('keydown', onKeyDown, true);   // capture: bắt phím gán trước các listener khác (Esc)
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', resetInput);

    canvas.addEventListener('mousemove', updateMouse);
    canvas.addEventListener('mousedown', onMouseDown);
    // Chuột phải trên canvas: chặn menu ngữ cảnh và ghi nhận cho chế độ bắn phụ.
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      altFireQueued = true;
    });

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
  }

  /** key ∈ 'Q'|'E'|'R': true đúng 1 lần cho mỗi lần nhấn (bỏ repeat), sau đó false. */
  function consumeSkill(key) {
    if (!Object.prototype.hasOwnProperty.call(skillQueued, key)) return false;
    const queued = skillQueued[key];
    skillQueued[key] = false;
    return queued;
  }

  /** true đúng 1 lần cho mỗi lần nhấn Space (bỏ qua key repeat), sau đó false. */
  function consumeDash() {
    const queued = dashQueued;
    dashQueued = false;
    return queued;
  }

  /** key ∈ 'Q'|'E'|'R': true khi phím đang được giữ (keyup hoặc blur → false). */
  function isSkillDown(key) {
    return Object.prototype.hasOwnProperty.call(skillHeld, key) ? skillHeld[key] : false;
  }

  /** true đúng 1 lần mỗi lần nhấn phím 3 (bỏ repeat), sau đó false. */
  function consumeAutoFireToggle() {
    const queued = autoFireQueued;
    autoFireQueued = false;
    return queued;
  }

  /** true đúng 1 lần mỗi lần nhấn chuột phải trên canvas, sau đó false. */
  function consumeAltFire() {
    const queued = altFireQueued;
    altFireQueued = false;
    return queued;
  }

  /** v23: nâng cấp ô chỉ bằng nút ^ trên HUD (Shift giờ là lướt); giữ hàm cho tương thích, luôn rỗng. */
  function consumeUpgrade(key) {
    if (!Object.prototype.hasOwnProperty.call(upgradeQueued, key)) return false;
    const queued = upgradeQueued[key];
    upgradeQueued[key] = false;
    return queued;
  }

  /** n ∈ 1|2: true đúng 1 lần mỗi lần nhấn phím 1/2 (kích hoạt relic ô tương ứng), sau đó false. */
  function consumeRelic(n) {
    if (!Object.prototype.hasOwnProperty.call(relicQueued, n)) return false;
    const queued = relicQueued[n];
    relicQueued[n] = false;
    return queued;
  }

  /** v23: phím Tốc độ game (mặc định F): true đúng 1 lần mỗi lần nhấn. */
  function consumeSpeedToggle() {
    const queued = speedQueued;
    speedQueued = false;
    return queued;
  }

  loadKeys();

  Game.Input = {
    init, state, getMove, consumeDash, consumeSkill, isSkillDown,
    consumeAutoFireToggle, consumeAltFire, getTouchAim, isTouchAiming,
    consumeUpgrade, consumeRelic, consumeSpeedToggle,
    DEFAULT_KEYS, ACTION_LABELS, getKeymap, setKey, resetKeys, keyLabel, codeLabel, captureKey
  };
})(window.Game);
