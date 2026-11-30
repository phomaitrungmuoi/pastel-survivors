/* Âm thanh tổng hợp bằng WebAudio (không dùng file âm thanh).
 * AudioContext chỉ được tạo trong init(), và main gọi init() trong thao tác click đầu tiên. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';

  // Giá trị dự phòng; nếu Game.CONFIG.audio có, ghi đè các khoá tương ứng.
  const DEFAULTS = { masterVolume: 0.35, minGapMs: 40, maxVoices: 12, pitchJitter: 0.04 };
  // Giới hạn tần suất riêng cho từng tên âm (ghi đè minGapMs).
  const NAME_GAP_MS = { thunder: 120, plasmaBeam: 60, coin: 50, laser: 60, arrow: 60, arrowRain: 60, tick: 80, slime: 80, enemyShot: 60, spaceCut: 60, spaceOrb: 60 };
  // Gam ngũ cung (C trưởng bỏ 4 và 7) cho âm kind 'pentatonic'.
  const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880];

  // Mỗi âm là danh sách nốt: at = lệch thời gian (s), f0→f1 = tần số (Hz), dur = độ dài (s),
  // vol = âm lượng đỉnh, lp = lọc thông thấp (Hz, 0 = tắt), noise = tỉ lệ tiếng xì nhẹ (0..1).
  const note = (at, wave, f0, f1, dur, vol, lp = 0, noise = 0) => ({ at, wave, f0, f1, dur, vol, lp, noise });
  const SOUNDS = {
    // shoot: tiếng phụt lửa nhẹ (tone trầm + xì lọc thấp).
    shoot:    [note(0, 'triangle', 300, 180, 0.07, 0.08, 900, 0.3)],
    cast:     [note(0, 'triangle', 600, 1400, 0.12, 0.09, 2000, 0.4)],
    explode:  [note(0, 'sine', 140, 60, 0.35, 0.22, 500, 0.5)],
    nova:     [note(0, 'sine', 90, 40, 0.8, 0.28, 400, 0.6),
               note(0, 'triangle', 180, 70, 0.6, 0.12, 600)],
    notready: [note(0, 'sine', 1200, 1000, 0.03, 0.05)],
    // Hòm thính / gacha / hệ mới (v18), pastel nhẹ.
    crate:     [note(0, 'sine', 180, 120, 0.12, 0.12, 800, 0.5),
                note(0.02, 'triangle', 400, 300, 0.08, 0.05)],
    cratePop:  [note(0, 'sine', 800, 1400, 0.05, 0.08, 3000, 0.3)],
    gacha:     [note(0, 'sine', 700, 700, 0.05, 0.04),
                note(0.08, 'sine', 700, 700, 0.05, 0.04),
                note(0.16, 'sine', 700, 700, 0.05, 0.04),
                note(0.24, 'sine', 700, 700, 0.05, 0.04)],
    capsule:   [{ kind: 'whoosh', at: 0, dur: 0.4, vol: 0.1, f0: 400, f1: 1600 },
                note(0.35, 'sine', 1046.5, 1046.5, 0.3, 0.08)],
    rareGet:   [note(0, 'triangle', 880, 880, 0.25, 0.1),
                note(0.07, 'triangle', 1174.66, 1174.66, 0.25, 0.1),
                note(0.14, 'triangle', 1567.98, 1567.98, 0.25, 0.1),
                note(0.21, 'triangle', 2093, 2093, 0.25, 0.1)],
    acid:      [note(0, 'sine', 400, 200, 0.25, 0.1, 1200, 0.4),
                note(0.05, 'sine', 900, 500, 0.15, 0.05)],
    cards:     [{ kind: 'whoosh', at: 0, dur: 0.15, vol: 0.09, f0: 2500, f1: 1200 },
                note(0.1, 'triangle', 1800, 1800, 0.04, 0.04)],
    scythe:    [{ kind: 'whoosh', at: 0, dur: 0.25, vol: 0.12, f0: 1500, f1: 400 },
                note(0.2, 'sine', 150, 150, 0.2, 0.06, 400)],
    swordWave: [{ kind: 'whoosh', at: 0, dur: 0.18, vol: 0.1, f0: 3000, f1: 1500 },
                note(0, 'triangle', 900, 900, 0.1, 0.03)],
    laserShot: [note(0, 'triangle', 1400, 400, 0.1, 0.07, 4000)],
    turret:    [note(0, 'triangle', 300, 180, 0.08, 0.09, 1000, 0.8)],
    clockwork: [note(0, 'sine', 2400, 2400, 0.02, 0.04),
                note(0.12, 'sine', 2400, 2400, 0.02, 0.04),
                note(0.24, 'sine', 2400, 2400, 0.02, 0.04),
                note(0, 'triangle', 180, 180, 0.3, 0.04, 600)],
    fusion:    [note(0, 'sine', 200, 800, 0.6, 0.12, 2000),
                note(0, 'triangle', 400, 1600, 0.6, 0.05),
                note(0.6, 'sine', 900, 900, 0.2, 0.12, 3000, 0.5)],
    rebirth:   [note(0, 'sine', 330, 660, 0.8, 0.12),
                note(0.2, 'triangle', 523.25, 523.25, 0.8, 0.05),
                note(0.2, 'triangle', 659.25, 659.25, 0.8, 0.05),
                note(0.2, 'triangle', 783.99, 783.99, 0.8, 0.05)],
    // v21 (SPEC §26.15): boss, quái, hòm/đá/chìa, đổi bộ, x2, slime, không gian, cây, đồng hồ cát.
    bossIntro:  [note(0, 'triangle', 110, 220, 1.2, 0.14, 900), note(0, 'sine', 165, 165, 1.2, 0.08)],
    bossLaser:  [note(0, 'triangle', 1200, 300, 0.6, 0.08, 4000), note(0, 'sine', 900, 200, 0.6, 0.1, 3000, 0.2)],
    enemyShot:  [note(0, 'sine', 700, 500, 0.08, 0.06, 2500, 0.2)],
    bomberFuse: [{ kind: 'whoosh', at: 0, dur: 0.5, vol: 0.05, f0: 3000, f1: 2000 }],
    bomberBoom: [note(0, 'sine', 110, 40, 0.5, 0.22, 400, 0.7)],
    stone:      [note(0, 'sine', 300, 220, 0.07, 0.1, 1000, 0.5)],
    key:        [note(0, 'triangle', 1318.5, 1318.5, 0.1, 0.09), note(0.08, 'triangle', 1760, 1760, 0.16, 0.09)],
    swap:       [{ kind: 'whoosh', at: 0, dur: 0.12, vol: 0.07, f0: 800, f1: 1400 },
                 note(0.05, 'sine', 600, 600, 0.06, 0.04)],
    speedUp:    [note(0, 'sine', 600, 1200, 0.15, 0.07), note(0.12, 'sine', 1200, 1200, 0.1, 0.05)],
    slime:      [note(0, 'sine', 220, 440, 0.2, 0.11, 1500, 0.1)],
    spaceOrb:   [note(0, 'sine', 1900, 2600, 0.2, 0.06, 4000), note(0.05, 'sine', 2600, 2600, 0.15, 0.04)],
    spaceCut:   [{ kind: 'whoosh', at: 0, dur: 0.15, vol: 0.1, f0: 2600, f1: 900 },
                 note(0, 'triangle', 1200, 1200, 0.05, 0.03)],
    treeBuy:    [note(0, 'triangle', 784, 784, 0.2, 0.09), note(0.08, 'triangle', 988, 988, 0.2, 0.09),
                 note(0.16, 'triangle', 1174.66, 1174.66, 0.2, 0.09)],
    rewindTime: [{ kind: 'whoosh', at: 0, dur: 0.5, vol: 0.12, f0: 2000, f1: 200 },
                 note(0, 'sine', 800, 300, 0.5, 0.05)],
    // Thời gian / hồn rồng (v16): pastel nhẹ. tick có giới hạn tần suất riêng (NAME_GAP_MS).
    tick:      [note(0, 'sine', 2000, 2000, 0.02, 0.04, 4000, 0.5)],
    chime:     [note(0, 'sine', 1046.5, 1046.5, 1.2, 0.12),
                note(0, 'sine', 1568, 1568, 1.0, 0.06),
                note(0.02, 'sine', 2093, 2093, 0.8, 0.03)],
    rewind:    [{ kind: 'whoosh', at: 0, dur: 0.35, vol: 0.12, f0: 2500, f1: 300 }],
    spirit:    [note(0, 'sine', 150, 400, 0.8, 0.14, 1500, 0.3),
                note(0, 'triangle', 100, 300, 0.8, 0.06, 1000)],
    hourglass: [{ kind: 'whoosh', at: 0, dur: 0.6, vol: 0.06, f0: 1800, f1: 1200 }],
    timeStop:  [note(0, 'sine', 55, 48, 1.2, 0.2, 300),
                note(0, 'triangle', 82, 82, 1.2, 0.06, 300)],
    // Hiệu ứng v14: pastel nhẹ. laser là một xung ngắn (không vòng lặp: API play() là one-shot).
    lightSlash:    [{ kind: 'whoosh', at: 0, dur: 0.12, vol: 0.08, f0: 2000, f1: 5000 }],
    daggerSlash:   [{ kind: 'whoosh', at: 0, dur: 0.09, vol: 0.09, f0: 1200, f1: 3000 }],
    phoenixWhoosh: [{ kind: 'whoosh', at: 0, dur: 0.4, vol: 0.12, f0: 400, f1: 1800 },
                    note(0, 'triangle', 600, 1200, 0.4, 0.04, 2000)],
    claw:          [note(0, 'triangle', 500, 200, 0.08, 0.09, 2000, 0.9)],
    arrow:         [{ kind: 'whoosh', at: 0, dur: 0.12, vol: 0.08, f0: 1500, f1: 800 }],
    arrowRain:     [{ kind: 'whoosh', at: 0, dur: 0.2, vol: 0.05, f0: 2000, f1: 1000 }],
    holyBoom:      [note(0, 'sine', 260, 130, 0.6, 0.2, 1500, 0.3),
                    note(0.02, 'triangle', 523.25, 523.25, 0.5, 0.05)],
    laser:         [note(0, 'sine', 900, 1100, 0.09, 0.06, 3000)],
    dragonRoar:    [note(0, 'sine', 70, 50, 1.0, 0.22, 350, 0.5),
                    note(0, 'triangle', 110, 60, 1.0, 0.07, 400)],
    breath:        [{ kind: 'whoosh', at: 0, dur: 0.6, vol: 0.1, f0: 300, f1: 900 }],
    feather:       [note(0, 'sine', 2000, 2600, 0.1, 0.04, 0, 0.2)],
    toggle:        [note(0, 'sine', 660, 660, 0.05, 0.05),
                    note(0.05, 'sine', 880, 880, 0.06, 0.05)],
    // Xu / mua (v12): ting nhỏ khi nhặt xu (≥ 50 ms, NAME_GAP_MS), chuông vui khi mua.
    coin:  [note(0, 'sine', 1400, 2100, 0.09, 0.07, 4000),
            note(0, 'triangle', 2800, 2800, 0.08, 0.03, 4000)],
    buy:   [note(0, 'triangle', 1046.5, 1046.5, 0.18, 0.10),
            note(0.08, 'triangle', 1318.5, 1318.5, 0.18, 0.10),
            note(0.16, 'triangle', 1568, 1568, 0.30, 0.10)],
    // Âm thanh / băng / plasma / pha lê / trọng lực (v9). shootNote dùng kind 'pentatonic' (cao độ ngẫu nhiên).
    shootNote:   [{ kind: 'pentatonic', at: 0, dur: 0.12, vol: 0.08, lp: 2500 }],
    echo:        [note(0, 'sine', 600, 300, 0.6, 0.10, 1500),
                  note(0.25, 'sine', 600, 300, 0.5, 0.05, 1500)],
    roar:        [note(0, 'sine', 80, 60, 0.9, 0.2, 300, 0.4),
                  note(0, 'triangle', 120, 70, 0.9, 0.07, 400)],
    stage:       [note(0, 'sine', 120, 40, 0.8, 0.25, 500, 0.6),
                  note(0, 'triangle', 262, 262, 0.7, 0.06, 1200),
                  note(0, 'triangle', 330, 330, 0.7, 0.06, 1200),
                  note(0, 'triangle', 392, 392, 0.7, 0.06, 1200)],
    // v22: hệ Linh hồn, Vũ trụ, relic, nâng cấp kỹ năng (pastel nhẹ).
    soulStaff:    [note(0, 'sine', 900, 1100, 0.06, 0.05, 2500, 0.3)],
    soulHaunt:    [{ kind: 'whoosh', at: 0, dur: 0.25, vol: 0.09, f0: 1400, f1: 300 }],
    soulWail:     [note(0, 'sine', 260, 180, 0.6, 0.12, 900, 0.6), note(0.1, 'triangle', 390, 260, 0.5, 0.05)],
    soulField:    [note(0, 'sine', 120, 90, 1.0, 0.18, 500, 0.4), note(0.2, 'triangle', 240, 180, 0.8, 0.06)],
    soulRecall:   [note(0, 'triangle', 1200, 500, 0.15, 0.07, 2500, 0.2)],
    planetToss:   [{ kind: 'whoosh', at: 0, dur: 0.2, vol: 0.08, f0: 600, f1: 1600 }],
    cosmicLeap:   [note(0, 'sine', 500, 1000, 0.15, 0.1), note(0.15, 'triangle', 1000, 700, 0.1, 0.05)],
    meteorShower: [note(0, 'sine', 900, 500, 0.08, 0.06), note(0.2, 'sine', 800, 420, 0.08, 0.06), note(0.4, 'sine', 700, 340, 0.1, 0.07)],
    supernova:    [{ kind: 'whoosh', at: 0, dur: 1.2, vol: 0.12, f0: 200, f1: 2400 }, note(1.2, 'sine', 110, 50, 0.6, 0.22, 500, 0.5)],
    relicEquip:   [note(0, 'triangle', 660, 880, 0.12, 0.08), note(0.08, 'triangle', 990, 1320, 0.12, 0.06)],
    skillUp:      [note(0, 'sine', 740, 740, 0.08, 0.07), note(0.07, 'sine', 990, 990, 0.1, 0.06)],
    shootSnow:   [{ kind: 'whoosh', at: 0, dur: 0.06, vol: 0.06, f0: 2000, f1: 3000 }],
    blizzard:    [{ kind: 'whoosh', at: 0, dur: 1.0, vol: 0.14, f0: 800, f1: 2400 }],
    freeze:      [note(0, 'sine', 1800, 2400, 0.25, 0.07),
                  note(0.08, 'sine', 2400, 2400, 0.2, 0.05)],
    shatter:     [{ kind: 'whoosh', at: 0, dur: 0.25, vol: 0.12, f0: 3000, f1: 1200 },
                  note(0, 'triangle', 500, 250, 0.15, 0.06, 0, 0.7)],
    shootPlasma: [note(0, 'triangle', 400, 900, 0.08, 0.05, 2500, 0.4)],
    plasmaBeam:  [note(0, 'triangle', 260, 340, 0.07, 0.05, 1800, 0.2)],
    warp:        [{ kind: 'whoosh', at: 0, dur: 0.35, vol: 0.12, f0: 300, f1: 2500 },
                  note(0, 'sine', 1400, 200, 0.35, 0.06)],
    sphere:      [note(0, 'sine', 60, 70, 1.0, 0.12, 300),
                  note(0, 'triangle', 90, 90, 1.0, 0.06, 300)],
    shootCrystal:[note(0, 'sine', 1500, 2000, 0.12, 0.07),
                  note(0.04, 'sine', 2250, 2250, 0.1, 0.04)],
    crystalHum:  [note(0, 'sine', 880, 880, 0.8, 0.06),
                  note(0, 'sine', 1320, 1320, 0.8, 0.03)],
    slash:       [{ kind: 'whoosh', at: 0, dur: 0.15, vol: 0.1, f0: 1500, f1: 4000 }],
    crystalDrop: [note(0, 'triangle', 1000, 700, 0.35, 0.1, 4000, 0.3),
                  note(0.02, 'sine', 1760, 1760, 0.3, 0.05)],
    whip:        [{ kind: 'whoosh', at: 0, dur: 0.18, vol: 0.1, f0: 800, f1: 3000 }],
    gravity:     [note(0, 'sine', 60, 120, 0.8, 0.10, 500),
                  note(0, 'triangle', 300, 120, 0.8, 0.05, 600)],
    slam:        [note(0, 'sine', 100, 40, 0.45, 0.22, 400, 0.7)],
    // Gió / điện / đất (v7). Âm lượng dịu; thunder có giới hạn tần suất riêng (NAME_GAP_MS).
    shootWind:  [note(0, 'triangle', 500, 300, 0.05, 0.06, 1500, 0.8)],
    gust:       [note(0, 'triangle', 300, 700, 0.2, 0.09, 1800, 0.8)],
    windBurst:  [note(0, 'triangle', 200, 500, 0.45, 0.14, 1400, 0.9),
                 note(0, 'sine', 120, 80, 0.45, 0.08, 500, 0.5)],
    cyclone:    [note(0, 'triangle', 150, 260, 1.0, 0.12, 900, 0.8),
                 note(0, 'sine', 90, 140, 1.0, 0.07, 600, 0.4)],
    zap:        [note(0, 'triangle', 1400, 300, 0.05, 0.05, 3000, 0.8)],
    thunder:    [note(0, 'sine', 70, 45, 0.9, 0.2, 400, 0.9),
                 note(0, 'triangle', 110, 60, 0.7, 0.08, 500, 0.6)],
    field:      [note(0, 'triangle', 600, 900, 0.6, 0.05, 2500, 0.5),
                 note(0, 'sine', 1200, 1400, 0.6, 0.02, 3000)],
    shootEarth: [note(0, 'sine', 160, 90, 0.09, 0.14, 500, 0.3)],
    crush:      [note(0, 'triangle', 300, 180, 0.1, 0.10, 1200, 0.9)],
    boulder:    [note(0, 'sine', 100, 50, 0.5, 0.22, 450, 0.8),
                 note(0.15, 'triangle', 140, 70, 0.3, 0.1, 500, 0.6)],
    pillar:     [note(0, 'sine', 90, 160, 0.4, 0.18, 600, 0.6)],
    // Lá / mầm / cây (v6): vút lá rất ngắn (bắn liên tục), bụp hạt, xì khí, cây mọc trầm ấm.
    shootLeaf:  [note(0, 'triangle', 700, 900, 0.04, 0.05, 2500, 0.3)],
    seed:       [note(0, 'sine', 260, 150, 0.1, 0.1, 900, 0.3)],
    gas:        [note(0, 'triangle', 240, 120, 0.4, 0.08, 1000, 0.8)],
    tree:       [note(0, 'sine', 130, 220, 0.6, 0.16, 600, 0.2),
                 note(0.1, 'triangle', 195, 330, 0.5, 0.06, 700)],
    // Nước (v5): bụp nước nhẹ, xoáy ực, ào sóng, vòi rồng ầm.
    shootWater: [note(0, 'sine', 420, 260, 0.08, 0.07, 1200, 0.35)],
    vortex:     [note(0, 'sine', 180, 320, 0.3, 0.12, 700, 0.3),
                 note(0.05, 'triangle', 120, 200, 0.3, 0.06, 500)],
    wall:       [note(0, 'triangle', 200, 320, 0.35, 0.10, 900, 0.7)],
    spout:      [note(0, 'sine', 110, 55, 0.7, 0.24, 500, 0.7),
                 note(0, 'triangle', 220, 110, 0.6, 0.08, 800, 0.4)],
    // charge: gom năng lượng 0.5s, cao độ tăng dần; kết thúc đúng lúc nova bắt đầu.
    charge:   [note(0, 'sine', 220, 660, 0.5, 0.10, 2000, 0.2),
               note(0, 'triangle', 330, 990, 0.5, 0.05, 2000)],
    hit:      [note(0, 'triangle', 440, 330, 0.08, 0.10, 2400, 0.25)],
    kill:     [note(0, 'sine', 520, 1040, 0.12, 0.12, 0, 0.10)],
    hurt:     [note(0, 'triangle', 260, 180, 0.18, 0.14, 600)],
    levelup:  [note(0.00, 'triangle', 523.25, 523.25, 0.16, 0.12),
               note(0.09, 'triangle', 659.25, 659.25, 0.16, 0.12),
               note(0.18, 'triangle', 783.99, 783.99, 0.16, 0.12),
               note(0.27, 'triangle', 1046.5, 1046.5, 0.22, 0.12)],
    boss:     [note(0, 'sine', 110, 165, 0.6, 0.20, 800),
               note(0, 'sine', 111.5, 166.5, 0.6, 0.12, 800)],
    gameover: [note(0.00, 'triangle', 392, 392, 0.30, 0.13),
               note(0.22, 'triangle', 294, 294, 0.30, 0.13),
               note(0.44, 'triangle', 220, 220, 0.50, 0.13)],
    // Whoosh: noise qua bandpass quét tần số (kind 'whoosh' → scheduleWhoosh).
    dash:     [{ kind: 'whoosh', at: 0, dur: 0.12, vol: 0.16, f0: 400, f1: 2200 }]
  };

  /** Chọn ngẫu nhiên một nốt ngũ cung cho âm kind 'pentatonic'. */
  function pentatonicNote(item) {
    const f = PENTATONIC_HZ[Math.floor(Math.random() * PENTATONIC_HZ.length)];
    return note(item.at, 'sine', f, f, item.dur, item.vol, item.lp, 0);
  }

  const state = {
    ctx: null,
    noiseBuffer: null,
    muted: null,        // null = chưa đọc cài đặt
    voices: 0,          // số âm đang phát
    lastPlayed: {}      // name → performance.now() lần cuối
  };

  const noop = () => {};

  function config() {
    return Object.assign({}, DEFAULTS, Game.CONFIG && Game.CONFIG.audio);
  }

  function ensureSettings() {
    if (state.muted !== null) return;
    const settings = Game.Storage ? Game.Storage.getSettings() : { muted: false };
    state.muted = settings.muted;
  }

  function saveMuted() {
    if (Game.Storage) Game.Storage.saveSettings({ muted: state.muted });
  }

  function makeNoise(ctx) {
    const length = Math.floor(ctx.sampleRate * 0.2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** Dựng một nốt: oscillator (+ lọc, + xì nhẹ) với envelope nhanh vào, chậm ra. */
  function scheduleNote(ctx, out, when, n, pitch) {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.exponentialRampToValueAtTime(n.vol, when + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, when + n.dur);

    const osc = ctx.createOscillator();
    osc.type = n.wave;
    osc.frequency.setValueAtTime(n.f0 * pitch, when);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, n.f1 * pitch), when + n.dur);
    osc.connect(env);

    let last = env;
    if (n.lp) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = n.lp;
      env.connect(filter);
      last = filter;
    }
    last.connect(out);
    osc.start(when);
    osc.stop(when + n.dur + 0.02);

    if (n.noise > 0 && state.noiseBuffer) {
      const src = ctx.createBufferSource();
      const noiseEnv = ctx.createGain();
      src.buffer = state.noiseBuffer;
      noiseEnv.gain.setValueAtTime(n.vol * n.noise, when);
      noiseEnv.gain.exponentialRampToValueAtTime(0.0001, when + 0.04);
      src.connect(noiseEnv);
      noiseEnv.connect(out);
      src.start(when, Math.random() * 0.1);
      src.stop(when + 0.05);
    }
  }

  /** Whoosh: noise ngắn qua bandpass có tần số quét từ f0 lên f1. */
  function scheduleWhoosh(ctx, out, when, n, pitch) {
    if (!state.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = state.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(n.f0 * pitch, when);
    filter.frequency.exponentialRampToValueAtTime(n.f1 * pitch, when + n.dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.exponentialRampToValueAtTime(n.vol, when + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, when + n.dur);
    src.connect(filter);
    filter.connect(env);
    env.connect(out);
    src.start(when, Math.random() * 0.05);
    src.stop(when + n.dur + 0.02);
  }

  /** Tạo AudioContext. Idempotent; gọi trong user gesture (nút Chơi). Lỗi → im lặng. */
  function init() {
    ensureSettings();
    if (state.ctx) return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = config().masterVolume;
      master.connect(ctx.destination);
      state.ctx = ctx;
      state.master = master;
      state.noiseBuffer = makeNoise(ctx);
      if (ctx.state === 'suspended') ctx.resume().catch(noop);
    } catch (err) {
      state.ctx = null;
      console.warn('[Audio] Không khởi tạo được WebAudio:', err);
    }
  }

  /** Phát âm theo tên: shoot|hit|kill|hurt|levelup|boss|gameover. Chưa init/đang tắt tiếng → bỏ qua. */
  function play(name) {
    ensureSettings();
    const ctx = state.ctx;
    const sound = SOUNDS[name];
    if (!ctx || !sound || state.muted) return;
    if (ctx.state !== 'running') {
      ctx.resume().catch(noop);
      return;
    }
    const cfg = config();
    const nowMs = performance.now();
    const last = state.lastPlayed[name];
    const gap = NAME_GAP_MS[name] || cfg.minGapMs;
    if (last !== undefined && nowMs - last < gap) return;
    if (state.voices >= cfg.maxVoices) return;
    state.lastPlayed[name] = nowMs;

    try {
      const now = ctx.currentTime;
      // Lệch tần số nhẹ mỗi lần phát để đỡ nhàm.
      const pitch = 1 + (Math.random() * 2 - 1) * cfg.pitchJitter;
      let end = now;
      for (const item of sound) {
        const n = item.kind === 'pentatonic' ? pentatonicNote(item) : item;
        const when = now + n.at;
        if (n.kind === 'whoosh') scheduleWhoosh(ctx, state.master, when, n, pitch);
        else scheduleNote(ctx, state.master, when, n, pitch);
        end = Math.max(end, when + n.dur);
      }
      state.voices += 1;
      setTimeout(() => { state.voices = Math.max(0, state.voices - 1); }, (end - now) * 1000 + 100);
    } catch (err) {
      console.warn('[Audio] Lỗi khi phát âm:', name, err);
    }
  }

  /** Đặt trạng thái tắt/bật tiếng và lưu lại. Trả về trạng thái mới (true = đang tắt). */
  function setMuted(flag) {
    ensureSettings();
    state.muted = !!flag;
    saveMuted();
    return state.muted;
  }

  function toggleMute() {
    return setMuted(!isMuted());
  }

  function isMuted() {
    ensureSettings();
    return state.muted;
  }

  Game.Audio = { init, play, setMuted, toggleMute, isMuted };
})(window.Game);
