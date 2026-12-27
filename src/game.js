/*
 * 贱陀螺 · 游戏主体
 * ----------------------------------------------------------------------------
 * 纯 Canvas 2D + 原生 DOM，无外部文件或网络请求：头像和贱笑 MP3 在构建时内嵌为 data URI。
 * 场地、手、鞭子、蓝色小身板、粒子和文字都是矢量绘制；声音见 audio.js。
 * 核心循环由 requestAnimationFrame 驱动。
 */
(function () {
  'use strict';

  // ==========================================================================
  // 0. 小工具 & 配置
  // ==========================================================================
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const TAU = Math.PI * 2;
  const px = (value) => {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
  };
  const fmt = (n) => String(Math.max(0, Math.floor(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeOutBack = (t) => {
    const c = 1.70158;
    const x = clamp(t, 0, 1) - 1;
    return 1 + (c + 1) * x * x * x + c * x * x;
  };
  const cleanNameText = (raw) => (typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '');

  const query = new URLSearchParams(window.location.search);
  const envDuration = parseFloat(query.get('duration'));
  // 默认 60 秒。?duration=8 仅供试玩/自动化验收使用。
  const DURATION = Number.isFinite(envDuration) ? clamp(Math.round(envDuration), 3, 60) : 60;
  const HIT_DELAY = 0.095;
  const WHIP_LIFE = 0.44;
  const DEFAULT_NAME = '阿贱';
  const NAME_MAX = 6;
  const UNLOCK_NAME_AT = 9000;
  const UNLOCK_PHOTO_AT = 10000;
  const PHOTO_OUT_W = 366;
  const PHOTO_OUT_H = 460;
  // 彩蛋道具：任意连续 10 秒内抽鞭超过 20 次（即第 21 次）触发；出现后 5 秒内可用，仅可使用一次。
  const EGG_TRIGGER_WINDOW = 10;
  const EGG_TRIGGER_HITS = 21;
  const EGG_ITEM_LIFE = 5;
  const EGG_FLIGHT = 0.28;      // 与裁剪后音效的主撞击峰对齐
  const EGG_SPLAT_LIFE = 1.12;
  const EGG_SCORE_BONUS = 100;
  const EGG_RING_LENGTH = 175.93; // 2π × 28，与 SVG 倒计时圆环一致
  // 人物与音效素材在构建时以内嵌 data URI 写进单文件（见 build.mjs）。
  const HEAD_DATA_URI = '/* @@HEAD_DATA_URI@@ */';
  const LAUGH_DATA_URI = '/* @@LAUGH_DATA_URI@@ */';
  const EGG_DATA_URI = '/* @@EGG_DATA_URI@@ */';
  const CHAR_TOP = 186;   // 头像顶部到陀螺尖的本地高度
  const HIT_HEIGHT = 40;  // 鞭梢落点：抽在蓝色小身板上，不挡那张贱脸
  const FONT_STACK = '"Arial Black", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Heiti SC", sans-serif';
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const PAL = {
    ink: '#211D19',
    inkDeep: '#15110E',
    inkSoft: '#4C3B30',
    cream: '#FFF7E3',
    creamDim: '#EADCB9',
    orange: '#F15A32',
    orangeDeep: '#CC3C18',
    orangeLight: '#FF9866',
    yellow: '#FFD044',
    gold: '#F3B83A',
    goldLight: '#FFE38E',
    lime: '#D8EF5A',
    teal: '#1D7C71',
    tealLight: '#2D9588',
    tealDeep: '#13564F',
    skin: '#F5B68D',
    skinShade: '#DE9168',
    hair: '#27201F',
    hairLight: '#63504A',
    white: '#FFFDF7',
    mouth: '#421D1B',
    tongue: '#D45C4E'
  };

  // 本局贱号：按犯贱值从低到高。阈值经过平衡试玩后设定。
  const RANKS = [
    { min: 0, name: '嘴硬青铜', stars: 1, quote: '他还没出汗，你已经先喘了。' },
    { min: 1400, name: '手速学徒', stars: 2, quote: '抽是抽了，贱气还没上头。' },
    { min: 3600, name: '犯贱高手', stars: 3, quote: '有点东西，他嘴角抽了一下。' },
    { min: 6800, name: '人间贱圣', stars: 4, quote: '这手速，陀螺都想报警。' },
    { min: 11500, name: '万贱归宗', stars: 5, quote: '他转疯了，你抽爽了。' }
  ];

  // 随机冒出来的欠抽气泡。前 6 句来自需求原文，后面是同风格的扩充。
  const TAUNT_POOL = [
    '就这点力量吗？',
    '我JJ小，能抽我吗？',
    '我喜欢装逼，能抽我吗？',
    '就这？',
    '今晚吃的饭倒马桶了？',
    '你的力量怎么跟你颜值不成正比？',
    '没吃饭吗？再用点力。',
    '你这手速，抢红包都抢不到吧？',
    '别停呀，我才刚开始贱。',
    '力气这么小，是怕我疼吗？',
    '你抽得越狠，我笑得越开心。',
    '就这点本事，也敢来抽我？'
  ];

  const store = {
    get(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch (err) { return fallback; }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
        return true;
      } catch (err) { return false; }
    }
  };

  const dom = {
    canvas: $('#stage'),
    hud: $('#hud'),
    whipCount: $('#whipCount'),
    scoreValue: $('#scoreValue'),
    timer: $('#timer'),
    timeText: $('#timeText'),
    pauseBtn: $('#pauseBtn'),
    soundBtns: $$('[data-sound-toggle]'),
    toast: $('#toast'),
    startScreen: $('#startScreen'),
    pauseScreen: $('#pauseScreen'),
    endScreen: $('#endScreen'),
    startBtn: $('#startBtn'),
    startBottom: $('#startBottom'),
    hero: $('.hero', $('#startScreen')),
    resumeBtn: $('#resumeBtn'),
    quitBtn: $('#quitBtn'),
    againBtn: $('#againBtn'),
    homeBtn: $('#homeBtn'),
    endRank: $('#endRank'),
    endQuote: $('#endQuote'),
    endScore: $('#endScore'),
    endWhips: $('#endWhips'),
    endWalls: $('#endWalls'),
    endRpm: $('#endRpm'),
    rankStars: $('#rankStars'),
    recordStamp: $('#recordStamp'),
    bestLine: $('#bestLine'),
    startRoleName: $('#startRoleName'),
    startCustomizeBtn: $('#startCustomizeBtn'),
    endCustomizeBtn: $('#endCustomizeBtn'),
    unlockBanner: $('#unlockBanner'),
    unlockBannerTitle: $('#unlockBannerTitle'),
    unlockBannerDesc: $('#unlockBannerDesc'),
    unlockCallout: $('#unlockCallout'),
    unlockCalloutTitle: $('#unlockCalloutTitle'),
    unlockCalloutDesc: $('#unlockCalloutDesc'),
    unlockCustomizeBtn: $('#unlockCustomizeBtn'),
    itemBar: $('#itemBar'),
    eggItemBtn: $('#eggItemBtn'),
    eggItemTime: $('#eggItemTime'),
    eggItemRing: $('#eggItemRing'),
    itemAnnounce: $('#itemAnnounce'),
    customizeScreen: $('#customizeScreen'),
    customizeCloseBtn: $('#customizeCloseBtn'),
    customizeDoneBtn: $('#customizeDoneBtn'),
    nameSection: $('#nameSection'),
    photoSection: $('#photoSection'),
    nameLockPill: $('#nameLockPill'),
    photoLockPill: $('#photoLockPill'),
    currentName: $('#currentName'),
    photoCurrent: $('#photoCurrent'),
    nameHint: $('#nameHint'),
    photoHint: $('#photoHint'),
    nameInput: $('#nameInput'),
    saveNameBtn: $('#saveNameBtn'),
    nameMessage: $('#nameMessage'),
    photoPreview: $('#photoPreview'),
    photoChooseBtn: $('#photoChooseBtn'),
    photoResetBtn: $('#photoResetBtn'),
    photoInput: $('#photoInput'),
    photoMessage: $('#photoMessage')
  };

  const audio = new window.JTAudio({ muted: !!store.get('jianTuoLuo.muted', false) });
  const ctx = dom.canvas.getContext('2d');
  let headImg = new Image();
  let headRequestId = 0;
  if (HEAD_DATA_URI.indexOf('data:') === 0) headImg.src = HEAD_DATA_URI;

  // 角色资料：解锁状态永久保存在本机；名字和照片都随改随生效。
  const profile = (function () {
    const savedName = Array.from(cleanNameText(store.get('jianTuoLuo.name', ''))).slice(0, NAME_MAX).join('');
    const savedPhoto = store.get('jianTuoLuo.photo', '');
    return {
      name: savedName || DEFAULT_NAME,
      photo: typeof savedPhoto === 'string' && savedPhoto.indexOf('data:image/') === 0 ? savedPhoto : '',
      unlockedName: !!store.get('jianTuoLuo.unlockName', false),
      unlockedPhoto: !!store.get('jianTuoLuo.unlockPhoto', false)
    };
  })();

  // ==========================================================================
  // 1. 状态
  // ==========================================================================
  const state = {
    mode: 'ready',
    muted: !!store.get('jianTuoLuo.muted', false),
    clock: 0,
    simTime: 0,
    timeLeft: DURATION,
    whips: 0,
    score: 0,
    scoreFloat: 0,
    spin: 0.24,
    yaw: 0,
    x: 0, y: 0, vx: 0, vy: 0,
    hop: 0, hopV: 0, land: 0,
    tempo: 0, tempoGap: 0.6, lastTapAt: -99,
    bubble: null,
    bubbleBag: [],
    bubbleBagIndex: 0,
    nextBubbleAt: 0,
    bubbleCount: 0,
    wallHits: 0,
    maxSpin: 0.24,
    hitCount: 0,
    showToast: false,
    toastUntil: 0,
    shake: 0,
    wallFlash: { left: 0, right: 0, top: 0, bottom: 0 },
    best: clamp(Number(store.get('jianTuoLuo.best', 0)) || 0, 0, 99999999),
    roundUnlocks: [],
    customizeOpen: false,
    lastResult: null,
    lastHudWhips: -1,
    lastHudScore: -1,
    lastHudSecond: -1,
    lastUrgent: null,
    lastBump: { whip: 0, score: 0 },
    whipTimes: [],
    eggItem: { active: false, expiresAt: 0, armed: true, acquired: 0, used: 0, expired: 0 },
    lastItemActive: null,
    lastItemTenth: -1,
    lastItemEnding: null
  };

  const fx = {
    whips: [],
    pending: [],
    particles: [],
    floats: [],
    bursts: [],
    eggs: [],
    nextId: 1,
    kbSide: 1
  };

  const view = {
    W: 0, H: 0, dpr: 1, scale: 1,
    safe: { t: 0, r: 0, b: 0, l: 0 },
    frame: { x: 0, y: 0, w: 0, h: 0 },
    floor: { x: 0, y: 0, w: 0, h: 0 },
    mx: 0, my: 0,
    apron: 0, playTop: 0,
    cache: null,
    resizeQueued: false
  };

  // ==========================================================================
  // 2. 布局 & 静态场地缓存
  // ==========================================================================
  function readSafeArea() {
    const cs = getComputedStyle(document.documentElement);
    return {
      t: px(cs.getPropertyValue('--sat')),
      r: px(cs.getPropertyValue('--sar')),
      b: px(cs.getPropertyValue('--sab')),
      l: px(cs.getPropertyValue('--sal'))
    };
  }

  function readyPosition() {
    const f = view.floor;
    const lowX = f.x + view.mx + 4;
    const highX = f.x + f.w - view.mx - 4;
    const lowY = view.playTop + 4;
    const highY = f.y + f.h - view.my - 6;
    const x = f.x + f.w * 0.5;
    let y;

    const heroRect = dom.hero.getBoundingClientRect();
    const bottomRect = dom.startBottom.getBoundingClientRect();
    if (bottomRect.height > 0 && heroRect.height > 0) {
      const topLimit = heroRect.bottom + 8 + CHAR_TOP * view.scale;
      const bottomLimit = bottomRect.top - 12;
      if (bottomLimit > topLimit) y = bottomLimit;
      else y = (lowY + highY) * 0.5;
    } else {
      y = f.y + f.h * 0.56;
    }
    return { x: clamp(x, lowX, highX), y: clamp(y, lowY, highY) };
  }

  function clampSpinnerToBounds() {
    const f = view.floor;
    const minX = f.x + view.mx;
    const maxX = f.x + f.w - view.mx;
    const minY = view.playTop;
    const maxY = f.y + f.h - view.my;
    const nx = clamp(state.x, minX, maxX);
    const ny = clamp(state.y, minY, maxY);
    if (nx !== state.x) {
      state.x = nx;
      if ((nx <= minX && state.vx < 0) || (nx >= maxX && state.vx > 0)) state.vx = 0;
    }
    if (ny !== state.y) {
      state.y = ny;
      if ((ny <= minY && state.vy < 0) || (ny >= maxY && state.vy > 0)) state.vy = 0;
    }
  }

  function layout() {
    const W = Math.max(280, window.innerWidth || document.documentElement.clientWidth || 390);
    const H = Math.max(280, window.innerHeight || document.documentElement.clientHeight || 800);
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
    const safe = readSafeArea();
    // 高度越大，人物按比例略放大；短屏优先保证跑道长度，人物适当缩小。
    const scale = clamp(Math.min(W / 390, (H - safe.t - safe.b - 190) / 560), 0.56, 1.25);

    const side = Math.max(10, W * 0.028);
    const frameX = safe.l + side;
    const frameW = W - safe.l - safe.r - side * 2;
    const frameBottom = H - safe.b - clamp(H * 0.022, 10, 18);
    const hudRect = dom.hud.getBoundingClientRect();
    const frameTop = Math.max(hudRect.bottom + 18, safe.t + 12);
    const frameH = Math.max(150, frameBottom - frameTop);

    view.W = W;
    view.H = H;
    view.dpr = dpr;
    view.scale = scale;
    view.safe = safe;
    view.frame = { x: frameX, y: frameTop, w: frameW, h: frameH };
    view.floor = { x: frameX + 11, y: frameTop + 11, w: frameW - 22, h: frameH - 22 };
    view.mx = 64 * scale;
    view.my = 28 * scale;
    // 道具栏贴着右侧 HUD 下方，仅在有道具时显示；空栏默认完全隐藏。
    // 待机时 .hud 有 translateY(-10px) 入场位移，用未变换的 offset 高度避免把道具栏量高 10px。
    if (dom.itemBar) dom.itemBar.style.top = Math.round(dom.hud.offsetTop + dom.hud.offsetHeight + 18) + 'px';
    // 场地上方留出一条看台背墙，其下沿的防撞栏就是上边界。
    // 这样陀螺顶到上墙时整只人仍站在斗场里，不会飞到 HUD 后面。
    view.apron = 210 * scale;
    view.playTop = view.floor.y + view.apron;

    const cw = Math.round(W * dpr);
    const ch = Math.round(H * dpr);
    if (dom.canvas.width !== cw || dom.canvas.height !== ch) {
      dom.canvas.width = cw;
      dom.canvas.height = ch;
      dom.canvas.style.width = W + 'px';
      dom.canvas.style.height = H + 'px';
    }

    buildStaticLayer();

    if (state.mode === 'ready') {
      const p = readyPosition();
      state.x = p.x;
      state.y = p.y;
      state.vx = 0; state.vy = 0;
      state.hop = 0; state.hopV = 0;
    } else {
      if (state.x === 0 && state.y === 0) {
        state.x = view.floor.x + view.floor.w * 0.5;
        state.y = view.playTop + (view.floor.y + view.floor.h - view.my - view.playTop) * 0.5;
      }
      clampSpinnerToBounds();
    }
  }

  function scheduleLayout() {
    if (view.resizeQueued) return;
    view.resizeQueued = true;
    window.requestAnimationFrame(function () {
      view.resizeQueued = false;
      layout();
    });
  }

  function rr(g, x, y, w, h, r) {
    const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    g.beginPath();
    g.moveTo(x + rad, y);
    g.lineTo(x + w - rad, y);
    g.quadraticCurveTo(x + w, y, x + w, y + rad);
    g.lineTo(x + w, y + h - rad);
    g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    g.lineTo(x + rad, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - rad);
    g.lineTo(x, y + rad);
    g.quadraticCurveTo(x, y, x + rad, y);
    g.closePath();
  }

  function drawBackdrop(g) {
    const W = view.W, H = view.H;
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#F9EACA');
    bg.addColorStop(0.55, '#F2DEB5');
    bg.addColorStop(1, '#E6CB99');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // 右上角一颗被裁掉的橘色太阳
    const sun = g.createRadialGradient(W * 0.95, H * 0.02, 4, W * 0.95, H * 0.02, Math.min(W, H) * 0.34);
    sun.addColorStop(0, 'rgba(241, 90, 50, .30)');
    sun.addColorStop(0.55, 'rgba(241, 90, 50, .12)');
    sun.addColorStop(1, 'rgba(241, 90, 50, 0)');
    g.fillStyle = sun;
    g.fillRect(0, 0, W, H * 0.45);

    // 印刷网点：顶部右侧
    g.fillStyle = 'rgba(204, 60, 24, .17)';
    const dotStartX = W - 235;
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < 14; col++) {
        const x = dotStartX + col * 18 + (row % 2) * 9;
        const y = 10 + row * 15;
        if (x > W - 5 || y > H * 0.27) continue;
        const r = 1.0 + row * 0.27;
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.fill();
      }
    }

    // 顶部左侧的斜线，像旧海报的底纹
    g.save();
    g.beginPath();
    g.rect(0, 0, W * 0.38, H * 0.2);
    g.clip();
    g.strokeStyle = 'rgba(33, 29, 25, .065)';
    g.lineWidth = 9;
    for (let i = -3; i < 18; i++) {
      g.beginPath();
      g.moveTo(-30 + i * 25, -20);
      g.lineTo(90 + i * 25, H * 0.26);
      g.stroke();
    }
    g.restore();

    // 几颗随手画的小星星 / 加号
    const marks = [
      [W * 0.09, H * 0.17, 9, PAL.orangeDeep, 0.22],
      [W * 0.92, H * 0.25, 8, PAL.teal, 0.26],
      [W * 0.7, H * 0.12, 6, PAL.ink, 0.22],
      [W * 0.31, H * 0.105, 5, PAL.ink, 0.2]
    ];
    for (const mk of marks) drawStaticSpark(g, mk[0], mk[1], mk[2], mk[3], mk[4]);
  }

  function drawStaticSpark(g, x, y, r, color, alpha) {
    g.save();
    g.translate(x, y);
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const rad = i % 2 === 0 ? r : r * 0.32;
      const px2 = Math.cos(a) * rad;
      const py2 = Math.sin(a) * rad;
      if (i === 0) g.moveTo(px2, py2);
      else g.lineTo(px2, py2);
    }
    g.closePath();
    g.fill();
    g.restore();
  }

  function drawArena(g) {
    const f = view.frame;
    const fl = view.floor;
    const cx = fl.x + fl.w / 2;
    const playTop = view.playTop;
    const playBottom = fl.y + fl.h;
    const playH = playBottom - playTop;
    const cy = playTop + playH * 0.5;
    const outerR = Math.min(34, f.w * 0.1);
    const innerR = 24;
    const sc = view.scale;
    const apronH = Math.max(24, playTop - fl.y);

    // 场地的投影 + 2.5D 厚度
    rr(g, f.x + 2, f.y + 17, f.w, f.h, outerR + 3);
    g.fillStyle = 'rgba(55, 31, 12, .22)';
    g.fill();
    rr(g, f.x, f.y + 13, f.w, f.h, outerR);
    g.fillStyle = PAL.inkDeep;
    g.fill();
    rr(g, f.x, f.y + 6, f.w, f.h, outerR);
    g.fillStyle = '#2A211A';
    g.fill();

    // 外框：暖黄色金属包边
    rr(g, f.x, f.y, f.w, f.h, outerR);
    g.fillStyle = '#F8D24B';
    g.fill();
    g.strokeStyle = PAL.ink;
    g.lineWidth = 4;
    g.stroke();

    // 内场底色
    rr(g, fl.x, fl.y, fl.w, fl.h, innerR);
    g.fillStyle = '#1F7F74';
    g.fill();

    g.save();
    rr(g, fl.x, fl.y, fl.w, fl.h, innerR);
    g.clip();

    const floorGrad = g.createLinearGradient(0, fl.y, 0, fl.y + fl.h);
    floorGrad.addColorStop(0, '#154D47');
    floorGrad.addColorStop(0.45, '#1F7F74');
    floorGrad.addColorStop(1, '#12534C');
    g.fillStyle = floorGrad;
    g.fillRect(fl.x, fl.y, fl.w, fl.h);

    // ------------------------------------------------------------------
    // 后场：一条 2.5D “看台背墙”，下沿的防撞栏才是真正的上边界
    // ------------------------------------------------------------------
    g.save();
    g.beginPath();
    g.rect(fl.x, fl.y, fl.w, apronH);
    g.clip();
    const apronGrad = g.createLinearGradient(0, fl.y, 0, playTop);
    apronGrad.addColorStop(0, '#0F3E3B');
    apronGrad.addColorStop(0.55, '#175C55');
    apronGrad.addColorStop(1, '#1E7167');
    g.fillStyle = apronGrad;
    g.fillRect(fl.x, fl.y, fl.w, apronH);

    const spot = g.createRadialGradient(cx, fl.y - 20, 5, cx, fl.y + apronH * 0.55, fl.w * 0.78);
    spot.addColorStop(0, 'rgba(255, 231, 150, .20)');
    spot.addColorStop(0.45, 'rgba(255, 231, 150, .06)');
    spot.addColorStop(1, 'rgba(255, 231, 150, 0)');
    g.fillStyle = spot;
    g.fillRect(fl.x, fl.y, fl.w, apronH);

    // 印刷斜纹，让背墙像一张旧海报
    g.save();
    g.strokeStyle = 'rgba(255, 247, 227, .06)';
    g.lineWidth = 10;
    g.lineCap = 'butt';
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(fl.x - 24 + i * 28, fl.y + apronH + 12);
      g.lineTo(fl.x + 34 + i * 28, fl.y - apronH * 0.4);
      g.stroke();
      g.beginPath();
      g.moveTo(fl.x + fl.w + 24 - i * 28, fl.y + apronH + 12);
      g.lineTo(fl.x + fl.w - 34 - i * 28, fl.y - apronH * 0.4);
      g.stroke();
    }
    g.restore();

    // 网点
    g.fillStyle = 'rgba(255, 247, 227, .07)';
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 9; col++) {
        const x = fl.x + fl.w - 70 - col * 8.5 + (row % 2) * 4.25;
        const y = fl.y + 12 + row * 8.5;
        g.beginPath();
        g.arc(x, y, Math.max(0.5, 1.05 - row * 0.12), 0, TAU);
        g.fill();
      }
    }

    // 大字招牌
    const bigSize = Math.round(clamp(apronH * 0.235, 18, 44));
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 ' + bigSize + 'px ' + FONT_STACK;
    g.fillStyle = 'rgba(255, 244, 214, .13)';
    g.fillText('贱 气 斗 场', cx, fl.y + apronH * 0.47);
    g.font = '800 ' + Math.max(7, Math.round(bigSize * 0.25)) + 'px ' + FONT_STACK;
    g.fillStyle = 'rgba(255, 244, 214, .34)';
    g.fillText('J I A N   Q I   A R E N A', cx, fl.y + apronH * 0.735);
    g.restore();

    // 两颗小星星
    g.save();
    g.fillStyle = 'rgba(255, 214, 92, .52)';
    starPath(g, fl.x + 34 * clamp(sc, 0.72, 1), fl.y + apronH * 0.34, Math.max(5, 8 * sc), Math.max(1.8, 2.7 * sc), 4, 0.36);
    g.fill();
    g.fillStyle = 'rgba(216, 239, 90, .42)';
    starPath(g, fl.x + fl.w - 31 * clamp(sc, 0.72, 1), fl.y + apronH * 0.62, Math.max(4, 6 * sc), Math.max(1.4, 2.1 * sc), 4, 0.2);
    g.fill();
    g.restore();
    g.restore(); // apron clip

    // ------------------------------------------------------------------
    // 真正的斗场：从防撞栏下方一直到下边框
    // ------------------------------------------------------------------
    g.save();
    g.beginPath();
    g.rect(fl.x - 4, playTop - 1, fl.w + 8, playH + 10);
    g.clip();

    const light = g.createRadialGradient(cx, cy - 30 * sc, 12, cx, cy, Math.max(fl.w, playH) * 0.7);
    light.addColorStop(0, 'rgba(255, 238, 165, .19)');
    light.addColorStop(0.48, 'rgba(255, 238, 165, .05)');
    light.addColorStop(1, 'rgba(255, 238, 165, 0)');
    g.fillStyle = light;
    g.fillRect(fl.x, playTop, fl.w, playH + 6);

    // 透视方格：纵线朝上方消失点收拢，横线越靠下越宽
    g.strokeStyle = 'rgba(255, 247, 227, .065)';
    g.lineWidth = 1.15;
    const vpX = cx;
    const vpY = playTop - playH * 0.72;
    for (let i = -2; i <= 10; i++) {
      const xb = fl.x + (fl.w * i) / 8;
      g.beginPath();
      g.moveTo(vpX, vpY);
      g.lineTo(xb, playBottom + 20);
      g.stroke();
    }
    const rows = [0.08, 0.19, 0.32, 0.47, 0.64, 0.83];
    for (const t of rows) {
      const y = playTop + playH * t;
      g.beginPath();
      g.moveTo(fl.x, y);
      g.lineTo(fl.x + fl.w, y);
      g.stroke();
    }

    // 画在地板上的“贱气轨道”
    const ringSpecs = [
      [0.08, 2.0, 0.11, []],
      [0.16, 1.5, 0.085, [3, 10]],
      [0.26, 2.0, 0.105, []],
      [0.36, 1.3, 0.075, [4, 12]],
      [0.46, 2.2, 0.09, []]
    ];
    for (const spec of ringSpecs) {
      const rx = fl.w * spec[0];
      const ry = rx * 0.56;
      g.save();
      g.translate(cx, cy);
      g.scale(1, ry / rx);
      g.strokeStyle = 'rgba(255, 247, 227, ' + spec[2] + ')';
      g.lineWidth = spec[1];
      g.setLineDash(spec[3]);
      g.beginPath();
      g.arc(0, 0, rx, 0, TAU);
      g.stroke();
      g.restore();
    }

    // 中央巨大的“贱”字水印
    g.save();
    g.translate(cx, cy + Math.min(fl.w, playH) * 0.015);
    g.rotate(-0.14);
    g.font = '900 ' + Math.round(Math.min(fl.w, playH) * 0.46) + 'px ' + FONT_STACK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255, 247, 227, .052)';
    g.fillText('贱', 0, 0);
    g.restore();

    // 左下角网点
    g.fillStyle = 'rgba(255, 247, 227, .09)';
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 8; col++) {
        const x = fl.x + 18 + col * 11 + (row % 2) * 5.5;
        const y = fl.y + fl.h - 14 - row * 11;
        g.beginPath();
        g.arc(x, y, 1.0 + (5 - row) * 0.15, 0, TAU);
        g.fill();
      }
    }
    g.restore(); // playfield clip

    // ------------------------------------------------------------------
    // 上边界的防撞栏：黄黑警示条 + 厚度 + 落在地上的阴影
    // ------------------------------------------------------------------
    const rh = clamp(13 * sc, 9, 15);
    const railY = playTop - rh + 2;
    const shadowH = 24 * clamp(sc, 0.65, 1.1);
    const railShadow = g.createLinearGradient(0, playTop + 2, 0, playTop + 2 + shadowH);
    railShadow.addColorStop(0, 'rgba(4, 22, 20, .43)');
    railShadow.addColorStop(1, 'rgba(4, 22, 20, 0)');
    g.fillStyle = railShadow;
    g.fillRect(fl.x, playTop + 2, fl.w, shadowH);

    rr(g, fl.x - 3, railY + 3.5, fl.w + 6, rh, rh * 0.42);
    g.fillStyle = PAL.inkDeep;
    g.fill();
    rr(g, fl.x - 3, railY, fl.w + 6, rh, rh * 0.42);
    g.fillStyle = PAL.yellow;
    g.fill();
    g.save();
    rr(g, fl.x - 3, railY, fl.w + 6, rh, rh * 0.42);
    g.clip();
    g.fillStyle = 'rgba(33, 29, 25, .84)';
    g.fillRect(fl.x - 3, railY + rh * 0.64, fl.w + 6, rh * 0.42);
    g.strokeStyle = PAL.ink;
    g.lineWidth = Math.max(2.2, rh * 0.32);
    g.lineCap = 'butt';
    const gap = Math.max(18, 24 * sc);
    for (let x = fl.x - gap; x < fl.x + fl.w + gap; x += gap) {
      g.beginPath();
      g.moveTo(x, railY + rh * 0.69);
      g.lineTo(x + rh * 0.56, railY - 1);
      g.stroke();
    }
    g.fillStyle = 'rgba(255, 255, 255, .42)';
    g.fillRect(fl.x - 3, railY + 1.1, fl.w + 6, Math.max(1, rh * 0.13));
    g.restore();
    rr(g, fl.x - 3, railY, fl.w + 6, rh, rh * 0.42);
    g.strokeStyle = PAL.ink;
    g.lineWidth = 3.0;
    g.stroke();

    // 栏杆上的小铆钉
    for (let i = 0; i < 5; i++) {
      const bx = fl.x + (fl.w * (i + 0.5)) / 5;
      g.beginPath();
      g.arc(bx, railY + rh * 0.33, Math.max(1.4, rh * 0.17), 0, TAU);
      g.fillStyle = 'rgba(255, 247, 227, .7)';
      g.fill();
      g.strokeStyle = 'rgba(33, 29, 25, .6)';
      g.lineWidth = 1;
      g.stroke();
    }

    // 内侧阴影
    let sh = g.createLinearGradient(0, fl.y + fl.h - 22, 0, fl.y + fl.h);
    sh.addColorStop(0, 'rgba(4, 20, 19, 0)');
    sh.addColorStop(1, 'rgba(4, 20, 19, .30)');
    g.fillStyle = sh;
    g.fillRect(fl.x, fl.y + fl.h - 22, fl.w, 22);
    sh = g.createLinearGradient(fl.x, 0, fl.x + 16, 0);
    sh.addColorStop(0, 'rgba(4, 20, 19, .24)');
    sh.addColorStop(1, 'rgba(4, 20, 19, 0)');
    g.fillStyle = sh;
    g.fillRect(fl.x, playTop, 16, playH);
    sh = g.createLinearGradient(fl.x + fl.w - 16, 0, fl.x + fl.w, 0);
    sh.addColorStop(0, 'rgba(4, 20, 19, 0)');
    sh.addColorStop(1, 'rgba(4, 20, 19, .24)');
    g.fillStyle = sh;
    g.fillRect(fl.x + fl.w - 16, playTop, 16, playH);

    g.restore(); // floor clip

    // 内场描边 + 细高光
    rr(g, fl.x, fl.y, fl.w, fl.h, innerR);
    g.strokeStyle = PAL.ink;
    g.lineWidth = 3.8;
    g.stroke();
    rr(g, fl.x + 5, fl.y + 5, fl.w - 10, fl.h - 10, innerR - 5);
    g.strokeStyle = 'rgba(255, 247, 227, .15)';
    g.lineWidth = 1.2;
    g.stroke();

    // 外框高光
    g.save();
    g.beginPath();
    g.moveTo(f.x + outerR, f.y + 4.3);
    g.lineTo(f.x + f.w * 0.36, f.y + 4.3);
    g.strokeStyle = 'rgba(255, 255, 255, .42)';
    g.lineWidth = 1.7;
    g.lineCap = 'round';
    g.stroke();
    g.restore();

    // 外框顶部的刻度装饰
    g.save();
    g.strokeStyle = 'rgba(33, 29, 25, .44)';
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.setLineDash([5, 6]);
    g.beginPath();
    g.moveTo(cx - 38, f.y + 5.6);
    g.lineTo(cx + 38, f.y + 5.6);
    g.stroke();
    g.restore();

    // 外框四角的小铆钉
    const bolts = [
      [f.x + 15, f.y + 15],
      [f.x + f.w - 15, f.y + 15],
      [f.x + 15, f.y + f.h - 15],
      [f.x + f.w - 15, f.y + f.h - 15]
    ];
    for (const b of bolts) {
      g.beginPath();
      g.arc(b[0], b[1], 4.3, 0, TAU);
      g.fillStyle = '#34271C';
      g.fill();
      g.strokeStyle = PAL.ink;
      g.lineWidth = 1.8;
      g.stroke();
      g.beginPath();
      g.arc(b[0] - 1.2, b[1] - 1.3, 1.2, 0, TAU);
      g.fillStyle = 'rgba(255, 247, 227, .6)';
      g.fill();
    }
  }


  function buildStaticLayer() {
    const c = document.createElement('canvas');
    c.width = Math.round(view.W * view.dpr);
    c.height = Math.round(view.H * view.dpr);
    const g = c.getContext('2d');
    g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    drawBackdrop(g);
    drawArena(g);
    view.cache = c;
  }

  // ==========================================================================
  // 3. 回合流程、输入与物理
  // ==========================================================================
  function tempoFromGap(gap) {
    return clamp((0.42 - gap) / (0.42 - 0.10), 0, 1);
  }

  function formatTime(seconds) {
    const total = Math.max(0, Math.ceil(seconds - 1e-7));
    const mm = Math.floor(total / 60);
    const ss = total % 60;
    return String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
  }

  function rpmFromSpin(spin) {
    return Math.round(900 + Math.max(0, spin) * 7200);
  }

  let lastVibrateAt = 0;
  function vibrate(pattern) {
    if (reduceMotion || typeof navigator.vibrate !== 'function') return;
    const now = performance.now();
    if (now - lastVibrateAt < 32) return;
    lastVibrateAt = now;
    try { navigator.vibrate(pattern); } catch (err) {}
  }

  function setMode(mode) {
    state.mode = mode;
    document.body.dataset.state = mode;
    dom.startScreen.classList.toggle('is-hidden', mode !== 'ready');
    dom.pauseScreen.classList.toggle('is-hidden', mode !== 'paused');
    dom.endScreen.classList.toggle('is-hidden', mode !== 'over');
  }

  function clearFx() {
    fx.whips.length = 0;
    fx.pending.length = 0;
    fx.particles.length = 0;
    fx.floats.length = 0;
    fx.bursts.length = 0;
    fx.eggs.length = 0;
  }

  function resetIdle() {
    clearFx();
    state.simTime = 0;
    state.timeLeft = DURATION;
    state.whips = 0;
    state.score = 0;
    state.scoreFloat = 0;
    state.spin = 0.24;
    state.yaw = 0;
    state.vx = 0; state.vy = 0;
    state.hop = 0; state.hopV = 0; state.land = 0;
    state.tempo = 0; state.tempoGap = 0.6; state.lastTapAt = -99;
    state.bubble = null;
    state.bubbleBag = [];
    state.bubbleBagIndex = 0;
    state.nextBubbleAt = 0;
    state.bubbleCount = 0;
    state.wallHits = 0;
    state.maxSpin = 0.24;
    state.hitCount = 0;
    state.showToast = false;
    state.toastUntil = 0;
    state.shake = 0;
    state.wallFlash = { left: 0, right: 0, top: 0, bottom: 0 };
    state.roundUnlocks = [];
    state.lastResult = null;
    state.lastHudWhips = -1;
    state.lastHudScore = -1;
    state.lastHudSecond = -1;
    state.lastUrgent = null;
    resetEggItemState();
    hideUnlockBanner();
    if (dom.unlockCallout) dom.unlockCallout.classList.add('is-hidden');
  }

  function resetRound() {
    resetIdle();
    const f = view.floor;
    state.x = f.x + f.w * 0.5;
    state.y = view.playTop + (f.y + f.h - view.my - view.playTop) * 0.5;
    const a = rand(0, TAU);
    state.vx = Math.cos(a) * 110;
    state.vy = Math.sin(a) * 78;
    state.spin = 0.42;
    state.maxSpin = 0.42;
    state.nextBubbleAt = state.clock + rand(0.95, 1.55);
    dom.whipCount.textContent = '0';
    dom.scoreValue.textContent = '0';
    dom.timeText.textContent = formatTime(DURATION);
    dom.timer.classList.remove('is-urgent');
  }

  function startRound() {
    if (state.customizeOpen) closeCustomizeScreen(true);
    audio.unlock();
    audio.stopLaugh(0.01);
    audio.stopEggs(0.012);
    resetRound();
    setMode('playing');
    state.showToast = true;
    state.toastUntil = state.clock + 3.6;
    updateSoundUI();
    syncHud(true);
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  }

  function pauseGame() {
    if (state.mode !== 'playing') return;
    setMode('paused');
    state.showToast = false;
    if (audio.ctx && audio.ctx.state === 'running') {
      try { audio.ctx.suspend().catch(function () {}); } catch (err) {}
    }
  }

  function resumeGame() {
    if (state.mode !== 'paused') return;
    audio.unlock();
    setMode('playing');
    lastFrame = performance.now();
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  }

  function goHome() {
    audio.unlock();
    audio.stopLaugh(0.01);
    audio.stopEggs(0.012);
    resetIdle();
    setMode('ready');
    layout();
    syncHud(true);
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  }

  function rankFor(score) {
    let chosen = RANKS[0];
    for (let i = 0; i < RANKS.length; i++) {
      if (score >= RANKS[i].min) chosen = RANKS[i];
    }
    return chosen;
  }

  function populateResult(rank, isNewRecord) {
    dom.endRank.textContent = rank.name;
    dom.endQuote.textContent = '「' + profile.name + '」' + rank.quote;
    dom.endScore.textContent = fmt(state.score);
    dom.endWhips.textContent = fmt(state.whips);
    dom.endWalls.textContent = fmt(state.wallHits);
    dom.endRpm.textContent = String(rpmFromSpin(state.maxSpin));
    let stars = '';
    for (let i = 0; i < 5; i++) {
      stars += '<svg viewBox="0 0 24 24" class="' + (i < rank.stars ? 'on' : '') + '" aria-hidden="true">' +
        '<path d="M12 2.9l2.75 5.75 6.3.82-4.62 4.4 1.17 6.25L12 17.1l-5.6 3.02 1.17-6.25-4.62-4.4 6.3-.82z"/>' +
        '</svg>';
    }
    dom.rankStars.innerHTML = stars;
    dom.recordStamp.classList.toggle('is-hidden', !isNewRecord);
    dom.bestLine.textContent = '历史最佳 ' + fmt(state.best);
    renderUnlockCallout();
  }

  function endRound() {
    if (state.mode !== 'playing') return;
    state.timeLeft = 0;
    state.simTime = DURATION;
    fx.pending.length = 0;
    state.score = Math.floor(state.scoreFloat);
    state.best = clamp(Number(state.best) || 0, 0, 99999999);
    const isNewRecord = state.score > state.best;
    if (isNewRecord) {
      state.best = state.score;
      store.set('jianTuoLuo.best', state.best);
    }
    checkUnlocks();
    const rank = rankFor(state.score);
    state.lastResult = {
      score: state.score, whips: state.whips, wallHits: state.wallHits,
      maxRpm: rpmFromSpin(state.maxSpin), rank: rank.name, stars: rank.stars, newRecord: isNewRecord
    };
    populateResult(rank, isNewRecord);
    setMode('over');
    state.showToast = false;
    state.bubble = null;
    state.eggItem.active = false;
    dom.itemAnnounce.textContent = '';
    syncEggItemUI(true);
    hideUnlockBanner();
    dom.timeText.textContent = '00:00';
    dom.timer.classList.remove('is-urgent');
    audio.stopLaugh(0.07);
    audio.endJingle();
    vibrate([18, 45, 18]);
  }

  function refillBubbleBag() {
    const bag = TAUNT_POOL.map(function (_, i) { return i; });
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = bag[i]; bag[i] = bag[j]; bag[j] = tmp;
    }
    if (state.bubbleBag.length && bag.length > 1) {
      const prevLast = state.bubbleBag[state.bubbleBag.length - 1];
      if (bag[0] === prevLast) {
        const tmp = bag[0]; bag[0] = bag[1]; bag[1] = tmp;
      }
    }
    state.bubbleBag = bag;
    state.bubbleBagIndex = 0;
  }

  /** 在随机时刻冒一句欠抽的话；只有气泡，不抢鞭子和贱笑的音效。 */
  function showRandomBubble() {
    if (state.bubble || state.mode !== 'playing') return false;
    if (!state.bubbleBag.length || state.bubbleBagIndex >= state.bubbleBag.length) refillBubbleBag();
    const text = TAUNT_POOL[state.bubbleBag[state.bubbleBagIndex++]];
    const dur = clamp(1.35 + text.length * 0.07, 1.45, 2.7);
    state.bubble = { text: text, start: state.clock, until: state.clock + dur };
    state.bubbleCount++;
    state.nextBubbleAt = state.bubble.until + rand(1.45, 3.05);
    return true;
  }

  /**
   * 在屏幕 (x, y) 甩一鞭。计数立刻 +1，95ms 后鞭梢落在陀螺当前所在位置：
   * 接触瞬间才计算方向、加速与加值，所以即使手速极快也不会“打在空气上”。
   */
  function addWhip(x, y, opts) {
    if (state.mode !== 'playing') return false;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    const o = opts || {};
    x = clamp(x, 2, view.W - 2);
    y = clamp(y, 2, view.H - 2);

    const now = state.simTime;
    const gap = now - state.lastTapAt;
    if (gap < 0.6) {
      if (gap > 0.48 || state.lastTapAt < -50 || state.tempoGap >= 0.599) {
        state.tempoGap = Math.max(0, gap);
      } else {
        state.tempoGap = state.tempoGap * 0.55 + Math.max(0, gap) * 0.45;
      }
    } else {
      state.tempoGap = 0.6;
    }
    state.tempoGap = clamp(state.tempoGap, 0, 0.6);
    state.tempo = tempoFromGap(state.tempoGap);
    state.lastTapAt = now;
    state.whips++;

    const tempo = state.tempo;
    const id = fx.nextId++;
    const power = 0.62 + tempo * 0.38;
    const side = id % 2 === 0 ? 1 : -1;
    fx.whips.push({
      id: id, x: x, y: y, start: state.clock, variant: id % 5, side: side, power: power
    });
    if (!o.demo) {
      trackEggWhip(now);
      fx.pending.push({
        id: id, at: now + HIT_DELAY, x: x, y: y, tempo: tempo, power: power
      });
      audio.crack(0.7 + tempo * 0.3, clamp((x / view.W - 0.5) * 1.3, -0.85, 0.85), Math.max(0, HIT_DELAY - 0.066));
      vibrate(6);
      state.showToast = false;
    }
    return true;
  }

  function applyHit(p) {
    if (state.mode !== 'playing') return;
    let dx = state.x - p.x;
    let dy = state.y - p.y;
    const len = Math.hypot(dx, dy);
    let nx, ny;
    if (len < 8) {
      const a = rand(0, TAU);
      nx = Math.cos(a);
      ny = Math.sin(a);
    } else {
      nx = dx / len;
      ny = dy / len;
    }

    const heat = clamp(p.tempo, 0, 1);
    // 越接近上限，单次加速收益越小；但“频率高 → 转速快”仍然严格成立。
    const room = 1 - clamp((state.spin - 0.95) / 0.37, 0, 1) * 0.7;
    const add = (0.12 + 0.085 * heat) * room;
    state.spin = clamp(state.spin + add, 0.24, 1.32);

    const push = (52 + 48 * heat) * (0.88 + rand(0, 0.22)) * (1 + Math.min(0.22, state.spin * 0.1));
    state.vx += nx * push;
    state.vy += ny * push;
    const maxV = 170 + state.spin * 135;
    const vspd = Math.hypot(state.vx, state.vy);
    if (vspd > maxV) {
      state.vx *= maxV / vspd;
      state.vy *= maxV / vspd;
    }
    // 只有快落地时才给新的弹跳冲量：极高频率连抽也不会把“弹跳高度”越叠越高。
    if (state.hop <= 0.8) state.hopV = Math.max(state.hopV, 95 + heat * 55 + rand(0, 18));
    state.land = 0;

    // 犯贱值：新转速 + 当前抽打频率共同决定本次落鞭收益。
    const gain = Math.round(7 + state.spin * 12 + heat * 7);
    state.scoreFloat += gain;
    state.score = Math.floor(state.scoreFloat);
    state.hitCount++;
    if (state.spin > state.maxSpin) state.maxSpin = state.spin;

    spawnHitFx(state.x, state.y, state.hop, nx, ny, gain, state.spin, heat);

    const pan = clamp((state.x / view.W - 0.5) * 1.5, -0.85, 0.85);
    // 每落一鞭都重新触发那声贱笑；上一声若没放完，会立刻被截断重播。
    const laughRate = clamp(0.95 + (state.spin - 0.55) * 0.08 + rand(-0.012, 0.012), 0.92, 1.05);
    if (!audio.restartLaugh(pan, { rate: laughRate, gain: 0.95 + heat * 0.1 })) {
      audio.shortVoice(0.94 + state.spin * 0.22 + rand(-0.025, 0.025), pan, 0.82 + heat * 0.16);
    }

    // 飘字只出现在人物侧边，最多同时两枚；屏幕小、手速快也不会糊脸。
    if (fx.floats.length < 2) {
      const s = view.scale;
      const side = state.x < view.floor.x + view.floor.w * 0.5 ? 1 : -1;
      fx.floats.push({
        text: '+' + gain,
        x: clamp(state.x + side * 68 * s, 40, view.W - 40),
        y: state.y - state.hop - 38 * s,
        start: state.clock,
        life: 0.72,
        color: heat > 0.55 ? '#F3FFB1' : '#FFF0BA',
        size: (15.5 + heat * 3) * clamp(s, 0.8, 1.1)
      });
    }

    vibrate(7);
  }

  function handleWallBounce(hx, hy) {
    const before = state.spin;
    if (hx) state.vx = -state.vx * 0.84;
    if (hy) state.vy = -state.vy * 0.84;
    state.vx *= 0.88;
    state.vy *= 0.88;

    const after = Math.max(0.22, state.spin * 0.88 - 0.03);
    state.spin = after;
    state.tempoGap = Math.min(0.6, state.tempoGap + 0.03);
    state.tempo = Math.min(state.tempo, tempoFromGap(state.tempoGap));
    state.wallHits++;
    state.land = 0.15;
    state.hop = 0;
    state.hopV = 0;

    if (hx < 0) state.wallFlash.left = 1;
    else if (hx > 0) state.wallFlash.right = 1;
    if (hy < 0) state.wallFlash.top = 1;
    else if (hy > 0) state.wallFlash.bottom = 1;
    state.shake = Math.max(state.shake, reduceMotion ? 0 : 5.5 + before * 4 + rand(0, 2));

    const pan = clamp((state.x / view.W - 0.5) * 1.5, -0.85, 0.85);
    audio.bonk(pan, 0.55 + before * 0.35);
    const wallX = hx < 0 ? view.floor.x + 2 : hx > 0 ? view.floor.x + view.floor.w - 2 : state.x;
    const wallY = hy < 0 ? view.playTop - 2 : hy > 0 ? view.floor.y + view.floor.h - 2 : state.y;
    spawnWallFx(wallX, wallY, hx, hy, before - after, before);

    vibrate(24);
  }

  function updateGame(dt) {
    if (state.mode !== 'playing') return;
    state.simTime += dt;
    state.timeLeft = Math.max(0, DURATION - state.simTime);
    updateEggItem();

    // 一段时间没有新鞭子，频率热度自动回落
    if (state.simTime - state.lastTapAt > 0.42) {
      state.tempoGap = Math.min(0.6, state.tempoGap + dt * 0.95);
      state.tempo = tempoFromGap(state.tempoGap);
    }

    // 转速自然衰减（越高速掉得越快一点）
    state.spin = Math.max(0.23, state.spin - (state.spin - 0.23) * 0.56 * dt);

    // 速度阻尼 + 高速时像真陀螺一样“游走”
    const damp = Math.exp(-0.82 * dt);
    state.vx *= damp;
    state.vy *= damp;
    if (state.spin > 0.5) {
      const s = state.spin - 0.5;
      const ang = state.clock * 1.55 + Math.sin(state.clock * 0.63) * 1.25;
      const acc = s * 135 * (0.7 + 0.3 * Math.min(1, state.tempo + 0.15));
      state.vx += Math.cos(ang) * acc * dt;
      state.vy += Math.sin(ang) * acc * dt;
    }
    const maxV = 170 + state.spin * 135;
    let vspd = Math.hypot(state.vx, state.vy);
    if (vspd > maxV) {
      state.vx *= maxV / vspd;
      state.vy *= maxV / vspd;
    }

    // 积分 + 四壁碰撞
    const f = view.floor;
    const left = f.x + view.mx;
    const right = f.x + f.w - view.mx;
    const top = view.playTop;
    const bottom = f.y + f.h - view.my;
    let nx = state.x + state.vx * dt;
    let ny = state.y + state.vy * dt;
    let hx = 0, hy = 0;
    if (nx < left) { nx = left; hx = -1; }
    else if (nx > right) { nx = right; hx = 1; }
    if (ny < top) { ny = top; hy = -1; }
    else if (ny > bottom) { ny = bottom; hy = 1; }
    state.x = nx;
    state.y = ny;
    if (hx || hy) handleWallBounce(hx, hy);

    // 小小弹跳和落地说服力
    if (state.hop > 0 || state.hopV > 0) {
      state.hopV -= 1350 * dt;
      state.hop += state.hopV * dt;
      if (state.hop > 20) {
        state.hop = 20;
        if (state.hopV > 0) state.hopV = 0;
      }
      if (state.hop <= 0) {
        if (state.hopV < -55) state.land = 0.14;
        state.hop = 0;
        state.hopV = 0;
      }
    }
    if (state.land > 0) state.land = Math.max(0, state.land - dt);

    // 处理到时的鞭梢
    if (fx.pending.length) {
      const due = [];
      const rest = [];
      for (let i = 0; i < fx.pending.length; i++) {
        const p = fx.pending[i];
        if (p.at <= state.simTime) due.push(p);
        else rest.push(p);
      }
      fx.pending = rest;
      due.sort(function (a, b) { return a.at - b.at; });
      for (let i = 0; i < due.length; i++) applyHit(due[i]);
    }

    // 高速运转的被动“漏贱气”
    state.scoreFloat += state.spin * 1.55 * dt;
    state.score = Math.floor(state.scoreFloat);
    checkUnlocks();
    if (state.spin > state.maxSpin) state.maxSpin = state.spin;

    // 随机气泡：随机开始、随机停留、随机间隔；暂停时随 clock 一起冻结。
    if (!state.bubble && state.clock >= state.nextBubbleAt) showRandomBubble();

    if (state.timeLeft <= 0) endRound();
  }

  function keyboardWhip() {
    if (state.mode !== 'playing') return;
    fx.kbSide *= -1;
    const s = fx.kbSide;
    const x = clamp(state.x + s * Math.min(180, view.floor.w * 0.36), 10, view.W - 10);
    const y = clamp(state.y + 110 + rand(-30, 30), 10, view.H - 10);
    addWhip(x, y);
  }

  // ==========================================================================
  // 4. 粒子、飘字与打击反馈
  // ==========================================================================
  function addParticle(p) {
    fx.particles.push(Object.assign({
      x: 0, y: 0, vx: 0, vy: 0, g: 520, drag: 0.8,
      age: 0, life: 0.55, size: 5, color: PAL.lime, shape: 'star',
      rot: rand(0, TAU), vr: rand(-7, 7)
    }, p));
  }

  const STAR_COLORS = [PAL.lime, PAL.cream, PAL.yellow, '#FFE38E', PAL.orangeLight, PAL.white];

  function spawnHitFx(baseX, baseY, hop, nx, ny, gain, spin, heat) {
    const s = view.scale;
    const tx = baseX - nx * 8 * s;
    const ty = baseY - hop - HIT_HEIGHT * s;
    const baseAng = Math.atan2(ny, nx);
    const count = Math.round(5 + heat * 2 + Math.min(1.6, spin));

    // 手速很快时只保留最新两朵“啪！”，不让文字糊住阿贱的脸。
    const oldHits = fx.bursts.filter(function (b) { return b.kind === 'hit'; });
    if (oldHits.length >= 2) {
      oldHits.sort(function (a, b) { return a.start - b.start; });
      const idx = fx.bursts.indexOf(oldHits[0]);
      if (idx >= 0) fx.bursts.splice(idx, 1);
    }
    fx.bursts.push({
      kind: 'hit', x: tx, y: ty, start: state.clock, life: 0.3,
      angle: rand(-0.28, 0.28), size: (25 + heat * 9) * s,
      color: heat > 0.55 ? PAL.yellow : PAL.lime, text: '啪！'
    });

    for (let i = 0; i < count; i++) {
      const ang = baseAng + rand(-1.25, 1.25);
      const speed = rand(95, 350) * (0.72 + heat * 0.45);
      const shape = i % 3 === 0 ? 'dot' : i % 3 === 1 ? 'star' : 'streak';
      addParticle({
        x: tx + rand(-7, 7) * s,
        y: ty + rand(-9, 9) * s,
        vx: Math.cos(ang) * speed + rand(-25, 25),
        vy: Math.sin(ang) * speed - rand(15, 90),
        g: shape === 'dot' ? 640 : 420,
        age: 0,
        life: rand(0.36, 0.72),
        size: rand(3.3, 6.7) * (shape === 'star' ? 1.25 : 1),
        color: pick(STAR_COLORS),
        shape: shape,
        rot: rand(0, TAU),
        vr: rand(-11, 11)
      });
    }

  }

  function spawnWallFx(wx, wy, hx, hy, lost, before) {
    const s = view.scale;
    let nx = hx ? -hx : 0;
    let ny = hy ? -hy : 0;
    let baseAng = Math.atan2(ny, nx);
    if (!hx && !hy) baseAng = rand(0, TAU);
    const count = 7 + Math.round(Math.min(3, before * 2.5));
    const colors = [PAL.orangeLight, PAL.yellow, PAL.cream, PAL.lime, PAL.white];

    for (let i = 0; i < count; i++) {
      const ang = baseAng + rand(-1.35, 1.35);
      const speed = rand(105, 390);
      const isBig = i < 2;
      addParticle({
        x: wx + rand(-8, 8) * s,
        y: wy + rand(-12, 12) * s,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - rand(20, 100),
        g: 610,
        age: 0,
        life: rand(0.36, 0.68),
        size: (isBig ? rand(6.2, 8.6) : rand(3.2, 5.6)) * s,
        color: pick(colors),
        shape: isBig ? 'star' : i % 2 ? 'dot' : 'streak',
        rot: rand(0, TAU),
        vr: rand(-10, 10)
      });
    }

    fx.bursts.push({
      kind: 'wall',
      x: clamp(wx - hx * 26 * s, 38, view.W - 38),
      y: clamp(wy - hy * 21 * s - 6, 38, view.H - 38),
      start: state.clock,
      life: 0.58,
      angle: rand(-0.13, 0.13),
      size: 23 * s,
      color: '#FFE38B',
      text: '-掉速!',
      ringX: wx, ringY: wy
    });
  }

  function updateFx(dt) {
    // 粒子
    for (let i = fx.particles.length - 1; i >= 0; i--) {
      const p = fx.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        fx.particles.splice(i, 1);
        continue;
      }
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy = p.vy * drag + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    // 视觉鞭子、爆点、飘字（均以 state.clock 为时间基准）
    if (fx.whips.length) {
      fx.whips = fx.whips.filter(function (w) { return state.clock - w.start < WHIP_LIFE; });
    }
    if (fx.bursts.length) {
      fx.bursts = fx.bursts.filter(function (b) { return state.clock - b.start < b.life; });
    }
    if (fx.floats.length) {
      fx.floats = fx.floats.filter(function (f) { return state.clock - f.start < f.life; });
    }
    // 撞击余韵
    for (const key in state.wallFlash) {
      if (state.wallFlash[key] > 0) {
        state.wallFlash[key] *= Math.exp(-dt * 8.5);
        if (state.wallFlash[key] < 0.012) state.wallFlash[key] = 0;
      }
    }
    if (state.shake > 0) {
      state.shake *= Math.exp(-dt * 13);
      if (state.shake < 0.06) state.shake = 0;
    }
    if (state.bubble && state.clock >= state.bubble.until) state.bubble = null;
    updateEggFx();
  }

  // ==========================================================================
  // 5. HUD 与声音开关
  // ==========================================================================
  function bumpEl(el, key, amount) {
    if (reduceMotion || !el || typeof el.animate !== 'function') return;
    const now = performance.now();
    if (now - (state.lastBump[key] || 0) < 58) return;
    state.lastBump[key] = now;
    try {
      el.animate(
        [{ transform: 'scale(' + amount + ')' }, { transform: 'scale(1)' }],
        { duration: 150, easing: 'cubic-bezier(.2, 1.35, .4, 1)' }
      );
    } catch (err) {}
  }

  function syncHud(force) {
    const w = state.whips;
    if (w !== state.lastHudWhips) {
      dom.whipCount.textContent = fmt(w);
      if (!force) bumpEl(dom.whipCount, 'whip', 1.16);
      state.lastHudWhips = w;
    }
    const sc = Math.floor(state.score);
    if (sc !== state.lastHudScore) {
      dom.scoreValue.textContent = fmt(sc);
      if (!force) bumpEl(dom.scoreValue, 'score', 1.11);
      state.lastHudScore = sc;
    } else if (force) {
      dom.scoreValue.textContent = fmt(sc);
    }
    const sec = Math.ceil(Math.max(0, state.timeLeft) - 1e-7);
    if (sec !== state.lastHudSecond || force) {
      dom.timeText.textContent = formatTime(state.timeLeft);
      state.lastHudSecond = sec;
    }
    const urgent = state.mode === 'playing' && state.timeLeft <= 10 && state.timeLeft > 0;
    if (urgent !== state.lastUrgent || force) {
      dom.timer.classList.toggle('is-urgent', urgent);
      state.lastUrgent = urgent;
    }
    const toastOn = state.mode === 'playing' && state.showToast && state.clock < state.toastUntil;
    dom.toast.classList.toggle('is-on', toastOn);
    syncEggItemUI(false);
  }

  function updateSoundUI() {
    for (let i = 0; i < dom.soundBtns.length; i++) {
      const btn = dom.soundBtns[i];
      const use = btn.querySelector('use');
      if (use) use.setAttribute('href', state.muted ? '#ico-sound-off' : '#ico-sound-on');
      btn.setAttribute('aria-label', state.muted ? '开启声音' : '关闭声音');
      const label = btn.querySelector('[data-sound-label]');
      if (label) {
        const compact = btn.hasAttribute('data-sound-compact');
        if (state.muted) label.textContent = compact ? '声音已关' : '声音已关 · 点我开声';
        else label.textContent = compact ? '声音已开' : '声音已开 · 效果更贱';
      }
    }
  }

  function toggleSound() {
    state.muted = !state.muted;
    audio.setMuted(state.muted);
    store.set('jianTuoLuo.muted', state.muted);
    if (!state.muted) audio.unlock();
    updateSoundUI();
  }

  // ==========================================================================
  // 5.2 彩蛋道具：连续 10 秒内抽鞭超过 20 次（第 21 次）→ 右侧道具栏弹出鸡蛋
  //     默认不显示任何道具；弹出后 5 秒内可点，点击只消耗一次，超时自动消失。
  // ==========================================================================
  function resetEggItemState() {
    state.whipTimes.length = 0;
    const item = state.eggItem;
    item.active = false;
    item.expiresAt = 0;
    item.armed = true;
    item.acquired = 0;
    item.used = 0;
    item.expired = 0;
    state.lastItemActive = null;
    state.lastItemTenth = -1;
    state.lastItemEnding = null;
    if (dom.itemBar) {
      dom.itemBar.classList.add('is-hidden');
      dom.itemBar.classList.remove('is-on', 'is-ending');
      dom.itemBar.setAttribute('aria-hidden', 'true');
    }
    if (dom.eggItemBtn) {
      dom.eggItemBtn.disabled = true;
      dom.eggItemBtn.setAttribute('aria-label', '使用彩蛋道具：扔鸡蛋，剩余 ' + EGG_ITEM_LIFE + ' 秒，仅可使用一次');
    }
    if (dom.eggItemTime) dom.eggItemTime.textContent = EGG_ITEM_LIFE.toFixed(1) + 's';
    if (dom.eggItemRing) dom.eggItemRing.style.strokeDashoffset = '0';
    if (dom.itemAnnounce) dom.itemAnnounce.textContent = '';
  }

  function pruneWhipTimes(now) {
    const cutoff = now - EGG_TRIGGER_WINDOW - 1e-6;
    let drop = 0;
    while (drop < state.whipTimes.length && state.whipTimes[drop] < cutoff) drop++;
    if (drop) state.whipTimes.splice(0, drop);
    // 必须等窗口内的次数回落到 20 次或以下，才重新“上膛”，防止用完后每抽一下又立刻弹一个。
    if (state.whipTimes.length < EGG_TRIGGER_HITS) state.eggItem.armed = true;
  }

  function syncEggItemUI(force) {
    const item = state.eggItem;
    const active = !!item.active;
    if (active !== state.lastItemActive || force) {
      dom.itemBar.classList.toggle('is-hidden', !active);
      dom.itemBar.classList.toggle('is-on', active);
      dom.itemBar.setAttribute('aria-hidden', active ? 'false' : 'true');
      dom.eggItemBtn.disabled = !active;
      state.lastItemActive = active;
      state.lastItemTenth = -1;
      state.lastItemEnding = null;
    }
    if (!active) return;

    const remain = Math.max(0, item.expiresAt - state.simTime);
    const tenths = Math.max(0, Math.ceil(remain * 10 - 1e-6));
    if (tenths !== state.lastItemTenth || force) {
      state.lastItemTenth = tenths;
      dom.eggItemTime.textContent = (tenths / 10).toFixed(1) + 's';
      const seconds = Math.max(1, Math.ceil(remain - 1e-6));
      dom.eggItemBtn.setAttribute('aria-label', '使用彩蛋道具：扔鸡蛋，剩余 ' + seconds + ' 秒，仅可使用一次');
    }
    const ratio = clamp(remain / EGG_ITEM_LIFE, 0, 1);
    dom.eggItemRing.style.strokeDashoffset = String(EGG_RING_LENGTH * (1 - ratio));
    const ending = remain <= 2;
    if (ending !== state.lastItemEnding) {
      state.lastItemEnding = ending;
      dom.itemBar.classList.toggle('is-ending', ending);
    }
  }

  function acquireEggItem() {
    const item = state.eggItem;
    if (state.mode !== 'playing' || item.active) return false;
    item.active = true;
    item.expiresAt = state.simTime + EGG_ITEM_LIFE;
    item.armed = false;
    item.acquired++;
    dom.itemAnnounce.textContent = '';
    dom.itemAnnounce.textContent = '彩蛋出现：右侧道具栏多了鸡蛋，' + EGG_ITEM_LIFE + ' 秒内点击扔出，仅可使用一次。';
    syncEggItemUI(true);
    return true;
  }

  function expireEggItem() {
    const item = state.eggItem;
    if (!item.active) return;
    item.active = false;
    item.expired++;
    dom.itemAnnounce.textContent = '鸡蛋道具超时，已从道具栏消失。';
    syncEggItemUI(true);
  }

  function useEggItem() {
    const item = state.eggItem;
    if (state.mode !== 'playing' || !item.active) return false;
    const rect = dom.eggItemBtn.getBoundingClientRect();
    const originX = rect.left + rect.width / 2;
    const originY = rect.top + rect.height / 2;
    // 先消耗并隐藏，保证连点、双击都只能生效一次；鸡蛋声源和人物音效互不接管。
    item.active = false;
    item.used++;
    // 彩蛋奖励：每次成功扔出鸡蛋（仅一次）立刻 +100 犯贱值，与普通抽鞭分数走同一套累计 / 解锁 / 最佳成绩。
    state.scoreFloat += EGG_SCORE_BONUS;
    state.score = Math.floor(state.scoreFloat);
    spawnEggThrowFx(originX, originY);
    audio.throwEgg(0.28, { gain: 1.04, rate: 1 });
    dom.itemAnnounce.textContent = '鸡蛋已扔出，道具已用完。';
    syncEggItemUI(true);
    vibrate(14);
    return true;
  }

  function trackEggWhip(now) {
    state.whipTimes.push(now);
    pruneWhipTimes(now);
    const item = state.eggItem;
    if (!item.active && item.armed && state.whipTimes.length >= EGG_TRIGGER_HITS) {
      acquireEggItem();
    }
  }

  function updateEggItem() {
    pruneWhipTimes(state.simTime);
    const item = state.eggItem;
    if (item.active && state.simTime >= item.expiresAt) expireEggItem();
  }

  function eggHeadTarget() {
    const s = view.scale;
    return { x: state.x, y: state.y - state.hop - 126 * s };
  }

  function spawnEggThrowFx(originX, originY) {
    fx.eggs.push({
      id: fx.nextId++,
      start: state.clock,
      sx: originX,
      sy: originY,
      flight: EGG_FLIGHT,
      splatLife: EGG_SPLAT_LIFE,
      impacted: false,
      hitDx: 0,
      hitDy: 0,
      seed: rand(0, TAU)
    });
  }

  function spawnEggSplatFx(x, y, egg) {
    const s = view.scale;
    const k = clamp(s, 0.8, 1.14);
    const side = x < view.W * 0.5 ? 1 : -1;
    fx.floats.push({
      text: '+' + EGG_SCORE_BONUS,
      x: clamp(x + side * 66 * s, 44, view.W - 44),
      y: y - 26 * s,
      start: state.clock,
      life: 1.02,
      color: '#FFE04B',
      size: 25 * k
    });
    fx.bursts.push({
      kind: 'egg',
      x: x,
      y: y - 4 * s,
      start: state.clock,
      life: 0.58,
      angle: -0.08,
      size: 29 * k,
      color: '#FFD044',
      text: '啪叽!'
    });
    for (let i = 0; i < 12; i++) {
      const a = rand(0, TAU);
      const sp = rand(70, 255) * s;
      addParticle({
        x: x,
        y: y,
        vx: Math.cos(a) * sp + rand(-18, 18),
        vy: Math.sin(a) * sp - rand(35, 130),
        g: 700,
        drag: 1.5,
        age: 0,
        life: rand(0.42, 0.78),
        size: rand(4.2, 8.2) * s,
        color: i % 4 === 0 ? '#FFD044' : '#FFF9E8',
        shape: 'eggdrop',
        rot: rand(0, TAU),
        vr: rand(-10, 10)
      });
    }
    state.shake = Math.max(state.shake, reduceMotion ? 0 : 5.2);
  }

  function updateEggFx() {
    if (!fx.eggs.length) return;
    const now = state.clock;
    for (let i = fx.eggs.length - 1; i >= 0; i--) {
      const egg = fx.eggs[i];
      const age = now - egg.start;
      if (!egg.impacted && age >= egg.flight) {
        egg.impacted = true;
        const s = view.scale;
        const target = eggHeadTarget();
        egg.hitDx = rand(-6, 6) * s;
        egg.hitDy = rand(-4, 4) * s;
        spawnEggSplatFx(target.x + egg.hitDx, target.y + egg.hitDy, egg);
      }
      if (age >= egg.flight + egg.splatLife) fx.eggs.splice(i, 1);
    }
  }

  // ==========================================================================
  // 5.5 解锁与角色定制（9,000 分改名 / 10,000 分换照片）
  // ==========================================================================
  let unlockBannerKinds = [];
  let unlockBannerTimer = 0;

  function setFieldMessage(el, text, ok) {
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('is-ok', !!ok);
  }

  function setHeadImage(src) {
    if (!src) return;
    const id = ++headRequestId;
    const img = new Image();
    img.onload = function () {
      if (id === headRequestId) headImg = img;
    };
    img.onerror = function () {
      if (id !== headRequestId) return;
      if (src !== HEAD_DATA_URI) {
        profile.photo = '';
        store.set('jianTuoLuo.photo', '');
        updateCustomizeUI();
      }
      const fallback = new Image();
      fallback.src = HEAD_DATA_URI;
      headImg = fallback;
    };
    img.src = src;
  }

  function updateRoleUI() {
    dom.startRoleName.textContent = profile.name;
    dom.currentName.textContent = profile.name;
    if (state.mode === 'over' && state.lastResult) {
      dom.endQuote.textContent = '「' + profile.name + '」' + rankFor(state.score).quote;
    }
  }

  function updateCustomizeUI() {
    const best = state.best;
    const nameOpen = profile.unlockedName;
    const photoOpen = profile.unlockedPhoto;

    dom.nameSection.classList.toggle('is-locked', !nameOpen);
    dom.photoSection.classList.toggle('is-locked', !photoOpen);
    dom.nameLockPill.textContent = nameOpen ? '已解锁' : '9,000 分解锁';
    dom.nameLockPill.classList.toggle('is-open', nameOpen);
    dom.photoLockPill.textContent = photoOpen ? '已解锁' : '10,000 分解锁';
    dom.photoLockPill.classList.toggle('is-open', photoOpen);

    dom.nameInput.disabled = !nameOpen;
    dom.saveNameBtn.disabled = !nameOpen;
    dom.photoChooseBtn.disabled = !photoOpen;
    dom.photoInput.disabled = !photoOpen;
    dom.photoResetBtn.disabled = !photoOpen || !profile.photo;

    dom.nameHint.innerHTML = nameOpen
      ? '已解锁！最多 ' + NAME_MAX + ' 个字；留空保存可恢复默认「' + DEFAULT_NAME + '」。'
      : '单局达到 ' + fmt(UNLOCK_NAME_AT) + ' 分解锁<br>当前最佳 ' + fmt(best) + ' 分' +
        (best < UNLOCK_NAME_AT ? '，还差 ' + fmt(UNLOCK_NAME_AT - best) + ' 分。' : '。');
    dom.photoHint.innerHTML = photoOpen
      ? '已解锁！选一张照片，会自动居中裁剪成 ' + PHOTO_OUT_W + '×' + PHOTO_OUT_H + '（与当前头像比例一致），只保存在本机。'
      : '单局达到 ' + fmt(UNLOCK_PHOTO_AT) + ' 分解锁<br>当前最佳 ' + fmt(best) + ' 分' +
        (best < UNLOCK_PHOTO_AT ? '，还差 ' + fmt(UNLOCK_PHOTO_AT - best) + ' 分。' : '。');

    dom.photoCurrent.textContent = profile.photo ? '自定义照片' : '默认贱笑';
    const previewSrc = profile.photo || HEAD_DATA_URI;
    if (dom.photoPreview.getAttribute('src') !== previewSrc) dom.photoPreview.src = previewSrc;
    dom.photoPreview.classList.toggle('is-custom', !!profile.photo);
    updateRoleUI();
  }

  function initProfile() {
    if (state.best >= UNLOCK_NAME_AT && !profile.unlockedName) {
      profile.unlockedName = true;
      store.set('jianTuoLuo.unlockName', true);
    }
    if (state.best >= UNLOCK_PHOTO_AT && !profile.unlockedPhoto) {
      profile.unlockedPhoto = true;
      store.set('jianTuoLuo.unlockPhoto', true);
    }
    if (profile.photo) setHeadImage(profile.photo);
    updateCustomizeUI();
  }

  function hideUnlockBanner() {
    if (unlockBannerTimer) window.clearTimeout(unlockBannerTimer);
    unlockBannerTimer = 0;
    unlockBannerKinds = [];
    if (dom.unlockBanner) dom.unlockBanner.classList.remove('is-on');
  }

  function notifyUnlock(kinds) {
    if (state.mode !== 'playing') return;
    unlockBannerKinds = Array.from(new Set(unlockBannerKinds.concat(kinds)));
    const both = unlockBannerKinds.length > 1;
    dom.unlockBannerTitle.textContent = both
      ? '双解锁：角色名 + 角色照片'
      : (unlockBannerKinds[0] === 'name' ? '解锁：自定义角色名' : '解锁：自定义角色照片');
    dom.unlockBannerDesc.textContent = both
      ? '结算后去「角色定制」改头换面'
      : (unlockBannerKinds[0] === 'name' ? '结算后去「角色定制」改名' : '结算后去「角色定制」换照片');
    dom.unlockBanner.style.top = Math.round(dom.hud.getBoundingClientRect().bottom + 12) + 'px';
    dom.unlockBanner.classList.add('is-on');
    if (unlockBannerTimer) window.clearTimeout(unlockBannerTimer);
    unlockBannerTimer = window.setTimeout(function () {
      dom.unlockBanner.classList.remove('is-on');
      unlockBannerKinds = [];
    }, 3800);
  }

  function checkUnlocks() {
    const newly = [];
    if (!profile.unlockedName && state.score >= UNLOCK_NAME_AT) {
      profile.unlockedName = true;
      store.set('jianTuoLuo.unlockName', true);
      newly.push('name');
    }
    if (!profile.unlockedPhoto && state.score >= UNLOCK_PHOTO_AT) {
      profile.unlockedPhoto = true;
      store.set('jianTuoLuo.unlockPhoto', true);
      newly.push('photo');
    }
    if (!newly.length) return;
    state.roundUnlocks = state.roundUnlocks.concat(newly.filter(function (kind) {
      return state.roundUnlocks.indexOf(kind) < 0;
    }));
    updateCustomizeUI();
    notifyUnlock(newly);
    if (typeof audio.unlockChime === 'function') audio.unlockChime(newly.length);
    vibrate([12, 35, 12]);
  }

  function renderUnlockCallout() {
    const kinds = state.roundUnlocks || [];
    if (!kinds.length) {
      dom.unlockCallout.classList.add('is-hidden');
      return;
    }
    const hasName = kinds.indexOf('name') >= 0;
    const hasPhoto = kinds.indexOf('photo') >= 0;
    dom.unlockCallout.classList.remove('is-hidden');
    dom.unlockCalloutTitle.textContent = hasName && hasPhoto
      ? '解锁角色名 + 角色照片'
      : (hasName ? '解锁自定义角色名' : '解锁自定义角色照片');
    dom.unlockCalloutDesc.innerHTML = hasName && hasPhoto
      ? '双分达成！<br>去「角色定制」改头换面。'
      : (hasName ? '达到 9,000 分！<br>去「角色定制」里改名。' : '达到 10,000 分！<br>去「角色定制」里换照片。');
  }

  function openCustomizeScreen() {
    if (state.mode === 'playing') return;
    state.customizeOpen = true;
    dom.nameInput.value = profile.name;
    setFieldMessage(dom.nameMessage, '', false);
    setFieldMessage(dom.photoMessage, '', false);
    updateCustomizeUI();
    dom.customizeScreen.classList.remove('is-hidden');
    window.setTimeout(function () {
      if (!state.customizeOpen) return;
      if (!dom.nameInput.disabled) {
        try { dom.nameInput.focus({ preventScroll: true }); dom.nameInput.select(); } catch (err) { dom.nameInput.focus(); }
      } else {
        try { dom.customizeCloseBtn.focus({ preventScroll: true }); } catch (err) { dom.customizeCloseBtn.focus(); }
      }
    }, 60);
  }

  function closeCustomizeScreen(silent) {
    state.customizeOpen = false;
    dom.customizeScreen.classList.add('is-hidden');
    if (!silent && document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  }

  function saveCustomName() {
    if (!profile.unlockedName) return;
    const raw = cleanNameText(dom.nameInput.value);
    if (!raw) {
      profile.name = DEFAULT_NAME;
      store.set('jianTuoLuo.name', '');
      dom.nameInput.value = DEFAULT_NAME;
      updateCustomizeUI();
      setFieldMessage(dom.nameMessage, '已恢复默认名字「' + DEFAULT_NAME + '」。', true);
      return;
    }
    const chars = Array.from(raw);
    if (chars.length > NAME_MAX) {
      setFieldMessage(dom.nameMessage, '名字最多 ' + NAME_MAX + ' 个字，现在有 ' + chars.length + ' 个。', false);
      return;
    }
    profile.name = chars.join('');
    store.set('jianTuoLuo.name', profile.name);
    dom.nameInput.value = profile.name;
    updateCustomizeUI();
    setFieldMessage(dom.nameMessage, '已保存！新名字「' + profile.name + '」已生效。', true);
  }

  function handlePhotoFile(file) {
    if (!profile.unlockedPhoto || !file) return;
    if (file.type && file.type.indexOf('image/') !== 0) {
      setFieldMessage(dom.photoMessage, '请选择 JPG、PNG 或 WebP 图片。', false);
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setFieldMessage(dom.photoMessage, '照片太大啦，请选择 12MB 以内的图片。', false);
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = PHOTO_OUT_W;
        canvas.height = PHOTO_OUT_H;
        const c = canvas.getContext('2d');
        const sw = img.naturalWidth || img.width;
        const sh = img.naturalHeight || img.height;
        if (!sw || !sh) throw new Error('empty image');
        c.fillStyle = '#F6E7C9';
        c.fillRect(0, 0, PHOTO_OUT_W, PHOTO_OUT_H);
        const scale = Math.max(PHOTO_OUT_W / sw, PHOTO_OUT_H / sh);
        const dw = sw * scale;
        const dh = sh * scale;
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = 'high';
        c.drawImage(img, (PHOTO_OUT_W - dw) / 2, (PHOTO_OUT_H - dh) / 2, dw, dh);
        const data = canvas.toDataURL('image/jpeg', 0.86);
        if (!data || data.indexOf('data:image/') !== 0) throw new Error('encode failed');
        if (data.length > 1500000) {
          setFieldMessage(dom.photoMessage, '照片压缩后还是太大，请换一张小一点的。', false);
          return;
        }
        if (!store.set('jianTuoLuo.photo', data)) {
          setFieldMessage(dom.photoMessage, '浏览器本地存储空间不足，换一张小一点的照片试试。', false);
          return;
        }
        profile.photo = data;
        setHeadImage(data);
        updateCustomizeUI();
        setFieldMessage(dom.photoMessage, '已换上！照片只保存在这台设备上。', true);
      } catch (err) {
        setFieldMessage(dom.photoMessage, '这张照片处理失败了，请换一张试试。', false);
      }
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      setFieldMessage(dom.photoMessage, '图片打不开，请换一张试试。', false);
    };
    img.src = url;
  }

  function resetCustomPhoto() {
    if (!profile.unlockedPhoto) return;
    profile.photo = '';
    store.set('jianTuoLuo.photo', '');
    setHeadImage(HEAD_DATA_URI);
    updateCustomizeUI();
    setFieldMessage(dom.photoMessage, '已恢复默认贱笑头像。', true);
  }

  // ==========================================================================
  // 6. 场地动态图层：撞墙闪光、旋转气环、手与鞭子
  // ==========================================================================
  function drawWallFlash(g) {
    const fl = view.floor;
    const f = state.wallFlash;
    const pad = 3;
    if (f.top > 0.01) {
      const topEdge = view.playTop + 2;
      const grd = g.createLinearGradient(0, topEdge, 0, topEdge + 48);
      grd.addColorStop(0, 'rgba(255, 226, 111, ' + (0.62 * f.top) + ')');
      grd.addColorStop(1, 'rgba(255, 226, 111, 0)');
      g.fillStyle = grd;
      g.fillRect(fl.x + 14, topEdge, fl.w - 28, 48);
      g.strokeStyle = 'rgba(255, 245, 203, ' + (0.86 * f.top) + ')';
      g.lineWidth = 3 + 3 * f.top;
      g.beginPath();
      g.moveTo(fl.x + 20, topEdge + 2.5);
      g.lineTo(fl.x + fl.w - 20, topEdge + 2.5);
      g.stroke();
    }
    if (f.bottom > 0.01) {
      const grd = g.createLinearGradient(0, fl.y + fl.h - 52, 0, fl.y + fl.h);
      grd.addColorStop(0, 'rgba(255, 226, 111, 0)');
      grd.addColorStop(1, 'rgba(255, 226, 111, ' + (0.58 * f.bottom) + ')');
      g.fillStyle = grd;
      g.fillRect(fl.x + 14, fl.y + fl.h - 52 - pad, fl.w - 28, 52);
      g.strokeStyle = 'rgba(255, 245, 203, ' + (0.86 * f.bottom) + ')';
      g.lineWidth = 3 + 3 * f.bottom;
      g.beginPath();
      g.moveTo(fl.x + 20, fl.y + fl.h - pad - 1.5);
      g.lineTo(fl.x + fl.w - 20, fl.y + fl.h - pad - 1.5);
      g.stroke();
    }
    if (f.left > 0.01) {
      const grd = g.createLinearGradient(fl.x, 0, fl.x + 50, 0);
      grd.addColorStop(0, 'rgba(255, 226, 111, ' + (0.58 * f.left) + ')');
      grd.addColorStop(1, 'rgba(255, 226, 111, 0)');
      g.fillStyle = grd;
      g.fillRect(fl.x + pad, fl.y + 14, 50, fl.h - 28);
      g.strokeStyle = 'rgba(255, 245, 203, ' + (0.86 * f.left) + ')';
      g.lineWidth = 3 + 3 * f.left;
      g.beginPath();
      g.moveTo(fl.x + pad + 1.5, fl.y + 20);
      g.lineTo(fl.x + pad + 1.5, fl.y + fl.h - 20);
      g.stroke();
    }
    if (f.right > 0.01) {
      const grd = g.createLinearGradient(fl.x + fl.w - 50, 0, fl.x + fl.w, 0);
      grd.addColorStop(0, 'rgba(255, 226, 111, 0)');
      grd.addColorStop(1, 'rgba(255, 226, 111, ' + (0.58 * f.right) + ')');
      g.fillStyle = grd;
      g.fillRect(fl.x + fl.w - 50 - pad, fl.y + 14, 50, fl.h - 28);
      g.strokeStyle = 'rgba(255, 245, 203, ' + (0.86 * f.right) + ')';
      g.lineWidth = 3 + 3 * f.right;
      g.beginPath();
      g.moveTo(fl.x + fl.w - pad - 1.5, fl.y + 20);
      g.lineTo(fl.x + fl.w - pad - 1.5, fl.y + fl.h - 20);
      g.stroke();
    }
  }

  function drawSpinAura(g) {
    const s = view.scale;
    const sp = clamp(state.spin, 0, 1.32);
    const alpha = 0.07 + 0.21 * clamp(sp / 0.92, 0, 1);
    const r1 = (46 + sp * 14) * s;
    const r2 = (61 + sp * 19) * s;
    g.save();
    g.translate(state.x, state.y + 3 * s);
    g.scale(1, 0.48);
    g.lineCap = 'butt';

    g.save();
    g.rotate(state.yaw * 0.78);
    g.strokeStyle = 'rgba(216, 239, 90, ' + alpha + ')';
    g.lineWidth = Math.max(1.5, 2.3 * s);
    g.setLineDash([15 * s, 20 * s]);
    g.beginPath();
    g.arc(0, 0, r1, 0, TAU);
    g.stroke();
    g.restore();

    g.save();
    g.rotate(-state.yaw * 1.8 + 0.8);
    g.strokeStyle = 'rgba(255, 247, 227, ' + (alpha * 0.68) + ')';
    g.lineWidth = Math.max(1, 1.5 * s);
    g.setLineDash([3.2 * s, 9.5 * s]);
    g.beginPath();
    g.arc(0, 0, r2, 0, TAU);
    g.stroke();
    g.restore();

    g.restore();
  }

  function drawShadow(g) {
    const s = view.scale;
    const hopK = clamp(state.hop / (46 * s), 0, 1);
    const rad = 40 * s * (1 - hopK * 0.2);
    g.save();
    g.translate(state.x, state.y + 5 * s);
    g.scale(1, 0.44);
    const grad = g.createRadialGradient(0, 0, rad * 0.1, 0, 0, rad);
    grad.addColorStop(0, 'rgba(5, 22, 20, .55)');
    grad.addColorStop(0.5, 'rgba(5, 22, 20, .35)');
    grad.addColorStop(1, 'rgba(5, 22, 20, 0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, rad, 0, TAU);
    g.fill();
    g.restore();
  }

  function drawGhosts(g) {
    const s = view.scale;
    const yaw = state.yaw;
    const a = clamp((state.spin - 0.56) / 0.72, 0, 1);
    if (a <= 0) return;
    // 只给“小身板”和袖子留残影：那颗贱脸始终清清楚楚，不跟着转。
    for (let k = 2; k >= 1; k--) {
      const ph = yaw - k * 0.95;
      const off = Math.sin(ph) * (12 + 16 * a) * s + state.vx * 0.012 * k;
      const c = Math.cos(ph);
      const sn = Math.sin(ph);
      g.save();
      g.translate(state.x + off, state.y - state.hop);
      g.scale(s, s);
      g.globalAlpha = (0.05 + 0.065 * a) * (k === 1 ? 1 : 0.7);
      g.fillStyle = k === 1 ? PAL.lime : PAL.cream;
      g.strokeStyle = g.fillStyle;
      g.beginPath();
      g.moveTo(-48, -67);
      g.bezierCurveTo(-47, -60, -28, -36, -6, -24);
      g.quadraticCurveTo(0, -21, 6, -24);
      g.bezierCurveTo(28, -36, 47, -60, 48, -67);
      g.quadraticCurveTo(0, -74, -48, -67);
      g.closePath();
      g.fill();
      g.lineWidth = 8.5;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-29 * c, -52 - sn * 4);
      g.lineTo(-60 * c, -50 - sn * 8);
      g.stroke();
      g.beginPath();
      g.moveTo(29 * c, -52 + sn * 4);
      g.lineTo(60 * c, -50 + sn * 8);
      g.stroke();
      g.restore();
    }
  }

  function drawStylizedArm(g, side, yaw, t) {
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const shoulderX = side * 29 * c;
    const shoulderY = -53 - side * sn * 4;
    const ex = side * 61 * c;
    const ey = -51 - side * sn * 8 + Math.sin(t * 7 + side * 1.7) * 1.5;
    let dx = ex - shoulderX;
    let dy = ey - shoulderY;
    let len = Math.hypot(dx, dy);
    if (len < 3) { dx = side * 0.4 * c; dy = side > 0 ? 0.5 : -0.5; len = 3; }
    const ux = dx / len;
    const uy = dy / len;
    const ang = Math.atan2(dy, dx);
    const sleeveLen = Math.max(2.5, len - 4.2);

    g.save();
    g.lineCap = 'round';
    g.strokeStyle = PAL.ink;
    g.lineWidth = 14.6;
    g.beginPath();
    g.moveTo(shoulderX, shoulderY);
    g.lineTo(shoulderX + ux * sleeveLen, shoulderY + uy * sleeveLen);
    g.stroke();
    g.strokeStyle = '#789ADF';
    g.lineWidth = 10.0;
    g.beginPath();
    g.moveTo(shoulderX, shoulderY);
    g.lineTo(shoulderX + ux * sleeveLen, shoulderY + uy * sleeveLen);
    g.stroke();
    // 袖子上一条随手画的亮边
    g.strokeStyle = 'rgba(225, 237, 255, .68)';
    g.lineWidth = 2.0;
    g.beginPath();
    g.moveTo(lerp(shoulderX, ex, 0.18) - uy * 2.6, lerp(shoulderY, ey, 0.18) + ux * 2.6);
    g.lineTo(lerp(shoulderX, ex, 0.72) - uy * 2.6, lerp(shoulderY, ey, 0.72) + ux * 2.6);
    g.stroke();

    // 袖口
    const cuffX = shoulderX + ux * sleeveLen;
    const cuffY = shoulderY + uy * sleeveLen;
    g.save();
    g.translate(cuffX, cuffY);
    g.rotate(ang);
    g.fillStyle = PAL.cream;
    g.strokeStyle = PAL.ink;
    g.lineWidth = 2.6;
    rr(g, -3.2, -6.8, 6.4, 13.6, 2.3);
    g.fill();
    g.stroke();
    g.restore();

    // 日和式圆乎乎的小手
    g.save();
    g.translate(ex, ey);
    g.rotate(ang);
    g.scale(0.8 + 0.2 * Math.abs(c), 0.82 + 0.18 * Math.abs(c));
    g.fillStyle = '#F3DAC5';
    g.strokeStyle = PAL.ink;
    g.lineWidth = 3.0;
    g.beginPath();
    g.ellipse(0, 0, 5.8, 4.7, 0, 0, TAU);
    g.fill();
    g.stroke();
    g.beginPath();
    g.ellipse(3.8, -3.2, 3.2, 2.0, -0.35, 0, TAU);
    g.fill();
    g.stroke();
    g.strokeStyle = 'rgba(33, 29, 25, .55)';
    g.lineWidth = 1.7;
    g.beginPath();
    g.moveTo(1.2, -0.2);
    g.lineTo(4.6, 0.3);
    g.stroke();
    g.restore();
    g.restore();
  }

  function drawStylizedBody(g, yaw, t) {
    const cy = Math.cos(yaw);
    const d = 'M -48 -68 C -47 -60 -28 -36 -6 -24 Q 0 -21 6 -24 C 28 -36 47 -60 48 -68 Q 0 -75 -48 -68 Z';
    const p = new Path2D(d);
    const grad = g.createLinearGradient(-46, -68, 44, -25);
    grad.addColorStop(0, '#86A6E8');
    grad.addColorStop(0.42, '#7699DF');
    grad.addColorStop(1, '#5877BE');
    g.fillStyle = grad;
    g.fill(p);

    g.save();
    g.clip(p);
    // 右侧暗面
    g.fillStyle = 'rgba(52, 74, 139, .32)';
    g.beginPath();
    g.moveTo(8, -82);
    g.lineTo(62, -82);
    g.lineTo(18, -16);
    g.lineTo(-2, -16);
    g.closePath();
    g.fill();
    // 衣褶
    g.strokeStyle = 'rgba(222, 235, 255, .48)';
    g.lineWidth = 3.2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-30, -65);
    g.bezierCurveTo(-28, -55, -15, -40, -6, -32);
    g.stroke();
    g.strokeStyle = 'rgba(52, 74, 139, .38)';
    g.beginPath();
    g.moveTo(32, -63);
    g.bezierCurveTo(27, -54, 13, -41, 5, -34);
    g.stroke();

    // 腰间米白束带
    g.fillStyle = '#F1E9D6';
    g.fillRect(-56, -37, 112, 5.2);
    g.strokeStyle = 'rgba(33, 29, 25, .72)';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(-54, -37); g.lineTo(54, -37);
    g.moveTo(-54, -31.8); g.lineTo(54, -31.8);
    g.stroke();

    // 随身体旋转而左右甩动的两条系带
    g.strokeStyle = PAL.ink;
    g.lineWidth = 4.4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-7, -34);
    g.quadraticCurveTo(-15 - Math.sin(yaw) * 4, -28, -24 - Math.sin(yaw) * 7, -22);
    g.stroke();
    g.beginPath();
    g.moveTo(-7, -34);
    g.quadraticCurveTo(-5 + Math.sin(yaw) * 5, -28, -10 + Math.sin(yaw) * 8, -20);
    g.stroke();
    g.strokeStyle = '#F1E9D6';
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(-7, -34);
    g.quadraticCurveTo(-15 - Math.sin(yaw) * 4, -28, -24 - Math.sin(yaw) * 7, -22);
    g.stroke();
    g.beginPath();
    g.moveTo(-7, -34);
    g.quadraticCurveTo(-5 + Math.sin(yaw) * 5, -28, -10 + Math.sin(yaw) * 8, -20);
    g.stroke();

    if (cy > 0.05) {
      // 正面：衣襟线 + 一颗小铜扣
      g.strokeStyle = PAL.ink;
      g.lineWidth = 2.6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(0, -65);
      g.quadraticCurveTo(-2, -52, 0, -38);
      g.stroke();
      g.beginPath();
      g.arc(11, -51, 3.4, 0, TAU);
      g.fillStyle = PAL.gold;
      g.fill();
      g.strokeStyle = PAL.ink;
      g.lineWidth = 2.1;
      g.stroke();
      g.beginPath();
      g.arc(10.0, -52, 0.95, 0, TAU);
      g.fillStyle = 'rgba(255, 247, 227, .82)';
      g.fill();
    } else {
      // 背面：一个歪歪扭扭的“贱”字
      g.save();
      g.translate(0, -46.5);
      g.rotate(-0.06);
      g.font = '900 21px ' + FONT_STACK;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.strokeStyle = PAL.ink;
      g.lineWidth = 4.2;
      g.strokeText('贱', 0, 0);
      g.fillStyle = PAL.cream;
      g.fillText('贱', 0, 0);
      g.restore();
    }

    // 一块滚动的亮面，让蓝袍看起来真的在转
    const hx = Math.sin(yaw) * 12;
    g.fillStyle = 'rgba(255, 255, 255, .15)';
    g.beginPath();
    g.ellipse(hx, -48, 8, 18, 0.15, 0, TAU);
    g.fill();
    g.restore();

    g.strokeStyle = PAL.ink;
    g.lineWidth = 4.6;
    g.lineJoin = 'round';
    g.stroke(p);

    // 头像底下的一点点领口阴影
    g.strokeStyle = 'rgba(33, 29, 25, .34)';
    g.lineWidth = 2.4;
    g.beginPath();
    g.ellipse(0, -61, 35, 5, 0, 0, Math.PI);
    g.stroke();
  }

  function drawHeadPortrait(g) {
    const H = 122;
    const BOTTOM = -62;
    if (headImg.complete && headImg.naturalWidth > 0) {
      const w = (H * headImg.naturalWidth) / headImg.naturalHeight;
      g.save();
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(headImg, -w / 2, BOTTOM - H, w, H);
      g.restore();
      return;
    }
    // 图片尚在解码时的占位（最终版内嵌 data URI，通常第一帧前就绪）
    g.save();
    g.translate(0, BOTTOM - H / 2);
    g.fillStyle = '#F6D9C4';
    g.strokeStyle = PAL.ink;
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(0, 1, 38, 44, 0, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = PAL.hair;
    g.beginPath();
    g.ellipse(0, -22, 40, 26, 0, Math.PI, TAU);
    g.quadraticCurveTo(42, -4, 37, 4);
    g.quadraticCurveTo(0, -16, -37, 4);
    g.quadraticCurveTo(-42, -4, -40, -22);
    g.fill();
    g.fillStyle = '#6A5D9B';
    rr(g, -22, -66, 44, 24, 8);
    g.fill();
    g.stroke();
    pStroke(g, 'M -25 -4 Q -15 5 -5 0 M 5 0 Q 15 5 25 -4', 4.2);
    pStroke(g, 'M -18 21 Q 0 34 23 18', 4.0);
    g.restore();
  }

  function drawSpinner(g) {
    const s = view.scale;
    drawShadow(g);

    if (state.mode !== 'ready' && state.mode !== 'paused') drawGhosts(g);

    const landK = state.land > 0 ? state.land / 0.15 : 0;
    const tilt = clamp(state.vx * 0.0001 + Math.sin(state.yaw) * 0.006, -0.05, 0.05);

    g.save();
    g.translate(state.x, state.y - state.hop);

    // 身体 + 袖子：真正绕竖轴旋转的部分（带一点惯性倾斜）
    g.save();
    g.rotate(tilt);
    g.scale(s * (1 + landK * 0.04), s * (1 - landK * 0.07));
    drawSpindle(g);
    drawStylizedBody(g, state.yaw, state.clock);
    drawStylizedArm(g, -1, state.yaw, state.clock);
    drawStylizedArm(g, 1, state.yaw, state.clock);
    g.restore();

    // 人头像：永远正对镜头、保持原图不动，不参与旋转，也不换表情
    g.save();
    g.scale(s * (1 + landK * 0.018), s * (1 - landK * 0.03));
    drawHeadPortrait(g);
    g.restore();

    g.restore();
  }


  function drawWhipLayer(g) {
    if (!fx.whips.length) return;
    const s = view.scale;
    const hs = clamp(s, 0.72, 1.08);
    for (let wi = 0; wi < fx.whips.length; wi++) {
      const w = fx.whips[wi];
      const age = state.clock - w.start;
      if (age < 0 || age >= WHIP_LIFE) continue;

      const alpha = 1 - clamp((age - 0.25) / 0.175, 0, 1);
      if (alpha <= 0) continue;

      const targetX = state.x;
      const targetY = state.y - state.hop - HIT_HEIGHT * s;
      let dx = targetX - w.x;
      let dy = targetY - w.y;
      let len = Math.hypot(dx, dy);
      if (len < 8) { dx = 0; dy = -8; len = 8; }
      const ang = Math.atan2(dy, dx);

      const wind = clamp(age / 0.07, 0, 1);
      const swing = -0.38 * (1 - easeOutCubic(wind)) + 0.13 * clamp((age - 0.14) / 0.2, 0, 1);
      const pop = 0.76 + 0.24 * easeOutBack(clamp(age / 0.085, 0, 1));
      const curHs = hs * pop;
      const rootX = Math.cos(swing) * 30 * curHs;
      const rootY = Math.sin(swing) * 30 * curHs;

      const ext = easeOutCubic(clamp((age - 0.026) / 0.069, 0, 1));
      const recoil = clamp((age - 0.15) / 0.19, 0, 1);
      const keep = 1 - recoil * 0.24;
      const tipX = rootX + (len - rootX) * ext * keep;
      const tipY = 0 + (0 - rootY) * ext * keep;

      const curve = (1 - ext) * (42 + 14 * w.side) + recoil * 25 + 11 + 4.5 * w.side;
      const c1x = lerp(rootX, tipX, 0.28);
      const c1y = rootY - curve * 0.94;
      const c2x = lerp(rootX, tipX, 0.72);
      const c2y = tipY + curve * 0.62;

      g.save();
      g.globalAlpha = alpha;
      g.translate(w.x, w.y);
      g.rotate(ang);

      // 袖子
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.strokeStyle = PAL.ink;
      g.lineWidth = 25 * curHs;
      g.beginPath();
      g.moveTo(-80 * curHs, 6 * curHs);
      g.lineTo(-15 * curHs, 3 * curHs);
      g.stroke();
      g.strokeStyle = PAL.cream;
      g.lineWidth = 18.6 * curHs;
      g.beginPath();
      g.moveTo(-80 * curHs, 6 * curHs);
      g.lineTo(-15 * curHs, 3 * curHs);
      g.stroke();
      g.strokeStyle = PAL.orange;
      g.lineWidth = 18.6 * curHs;
      g.beginPath();
      g.moveTo(-61 * curHs, 5.4 * curHs);
      g.lineTo(-52 * curHs, 5.1 * curHs);
      g.stroke();
      g.save();
      g.translate(-18 * curHs, 3.2 * curHs);
      g.rotate(-0.045);
      g.fillStyle = PAL.cream;
      g.strokeStyle = PAL.ink;
      g.lineWidth = 3.1 * curHs;
      rr(g, -6 * curHs, -11 * curHs, 10 * curHs, 22 * curHs, 3 * curHs);
      g.fill();
      g.stroke();
      g.restore();

      // 鞭子：沿三次贝塞尔采样，渐细、带墨线描边
      if (ext > 0.01) {
        const N = 20;
        const pts = [];
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          const mt = 1 - t;
          const bx = mt * mt * mt * rootX + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * tipX;
          const by = mt * mt * mt * rootY + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * tipY;
          pts.push([bx, by]);
        }
        const unit = curHs;
        for (let pass = 0; pass < 2; pass++) {
          g.strokeStyle = pass === 0 ? PAL.ink : PAL.orange;
          g.lineCap = 'round';
          for (let i = 0; i < N; i++) {
            const t = (i + 0.5) / N;
            const baseW = lerp(6.6, 1.35, Math.pow(t, 0.82)) * unit;
            g.lineWidth = pass === 0 ? baseW + 3.1 * unit : baseW;
            g.beginPath();
            g.moveTo(pts[i][0], pts[i][1]);
            g.lineTo(pts[i + 1][0], pts[i + 1][1]);
            g.stroke();
          }
        }
        // 鞭梢一点亮色
        g.strokeStyle = PAL.cream;
        g.lineWidth = 2.2 * unit;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(pts[N - 1][0], pts[N - 1][1]);
        g.lineTo(pts[N][0], pts[N][1]);
        g.stroke();
      }

      // 握把 + 拳头（绕原点轻微甩腕）
      g.save();
      g.rotate(swing);
      g.scale(curHs, curHs);

      // 木质握把 + 黄色缠带
      g.fillStyle = '#56372A';
      g.strokeStyle = PAL.ink;
      g.lineWidth = 3.5;
      rr(g, 5, -4.8, 28, 9.6, 4.2);
      g.fill();
      g.stroke();
      g.strokeStyle = PAL.yellow;
      g.lineWidth = 2.6;
      g.lineCap = 'butt';
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.moveTo(11 + i * 5.4, -3.6);
        g.lineTo(14 + i * 5.4, 3.6);
        g.stroke();
      }
      g.fillStyle = PAL.gold;
      g.strokeStyle = PAL.ink;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(33.2, 0, 4.8, 0, TAU);
      g.fill();
      g.stroke();

      // 拳头
      g.fillStyle = PAL.skin;
      g.strokeStyle = PAL.ink;
      g.lineWidth = 3.8;
      rr(g, -9.5, -10.2, 20.5, 21.2, 7.2);
      g.fill();
      g.stroke();
      g.lineWidth = 2.5;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(1, -4.2);
      g.quadraticCurveTo(5.2, -1.8, 9.2, -4.2);
      g.moveTo(1.5, 1.6);
      g.quadraticCurveTo(5.8, 3.8, 10, 1.6);
      g.moveTo(0.8, 6.5);
      g.quadraticCurveTo(5, 8.1, 8.4, 6.2);
      g.stroke();
      g.save();
      g.translate(0.5, -10.5);
      g.rotate(-0.4);
      rr(g, -4.5, -4.2, 13, 9.2, 4.6);
      g.fillStyle = PAL.skin;
      g.strokeStyle = PAL.ink;
      g.lineWidth = 3;
      g.fill();
      g.stroke();
      g.restore();

      g.restore(); // fist / swing
      g.restore(); // whip transform
    }
  }

  function drawBursts(g) {
    if (!fx.bursts.length) return;
    const s = view.scale;
    for (let i = 0; i < fx.bursts.length; i++) {
      const b = fx.bursts[i];
      const k = clamp((state.clock - b.start) / b.life, 0, 1);
      const fade = 1 - Math.pow(k, 2.4);
      const pop = 0.68 + 0.32 * easeOutBack(clamp(k * 3.2, 0, 1));
      const size = b.size * pop;
      g.save();
      g.globalAlpha = fade;
      g.translate(b.x, b.y);
      g.rotate(b.angle);

      // 被击中的一圈扩散线
      const rp = easeOutCubic(k);
      g.strokeStyle = b.kind === 'wall' ? 'rgba(255, 227, 139, ' + (0.8 * (1 - k)) + ')' : 'rgba(255, 247, 227, ' + (0.78 * (1 - k)) + ')';
      g.lineWidth = Math.max(0.8, (b.kind === 'wall' ? 3.2 : 3.8) * (1 - k) * clamp(s, 0.7, 1));
      g.beginPath();
      g.arc(0, 0, size * (0.74 + rp * 1.28), 0, TAU);
      g.stroke();

      // 星爆
      g.save();
      g.rotate(0.1 + Math.sin(i * 2.1) * 0.2);
      g.beginPath();
      const points = b.kind === 'wall' ? 14 : 16;
      for (let j = 0; j < points; j++) {
        const a = (j * TAU) / points;
        const rr2 = j % 2 === 0 ? size : size * 0.42;
        const x = Math.cos(a) * rr2;
        const y = Math.sin(a) * rr2;
        if (j === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.fillStyle = b.kind === 'wall' ? 'rgba(33,29,25,.22)' : (b.kind === 'egg' ? 'rgba(33,29,25,.28)' : PAL.ink);
      g.save();
      g.translate(2.4, 3.2);
      g.fill();
      g.restore();
      g.fillStyle = b.color;
      g.fill();
      g.strokeStyle = PAL.ink;
      g.lineWidth = 3.2;
      g.lineJoin = 'round';
      g.stroke();
      g.restore();

      // 拟声词
      const fontSize = b.kind === 'wall' ? Math.max(16, size * 0.74) : Math.max(25, size * 0.84);
      g.font = '900 ' + Math.round(fontSize) + 'px ' + FONT_STACK;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineCap = 'round';
      const lift = (b.kind === 'wall' ? 10 : 16) * easeOutCubic(k) * clamp(s, 0.72, 1);
      g.save();
      g.translate(0, -lift - (b.kind === 'wall' ? 0 : size * 0.58));
      g.rotate(b.kind === 'wall' ? -0.04 : -0.09);
      if (b.kind === 'wall') {
        g.lineWidth = 6.2;
        g.strokeStyle = PAL.ink;
        g.strokeText(b.text, 0, 0);
        g.fillStyle = b.color;
        g.fillText(b.text, 0, 0);
      } else {
        g.lineWidth = 7.4;
        g.strokeStyle = PAL.ink;
        g.strokeText(b.text, 0, 0);
        g.fillStyle = b.kind === 'egg' ? '#FFE45C' : '#FFF9E8';
        g.fillText(b.text, 0, 0);
      }
      g.restore();

      g.restore();
    }
  }

  function starPath(g, x, y, outer, inner, points, rot) {
    g.beginPath();
    const total = points * 2;
    for (let i = 0; i < total; i++) {
      const a = (i * Math.PI) / points + (rot || 0);
      const r = i % 2 === 0 ? outer : inner;
      const px2 = x + Math.cos(a) * r;
      const py2 = y + Math.sin(a) * r;
      if (i === 0) g.moveTo(px2, py2);
      else g.lineTo(px2, py2);
    }
    g.closePath();
  }

  function drawParticles(g) {
    if (!fx.particles.length) return;
    for (let i = 0; i < fx.particles.length; i++) {
      const p = fx.particles[i];
      const k = clamp(p.age / p.life, 0, 1);
      const alpha = 1 - Math.pow(k, 2.3);
      if (alpha <= 0.01) continue;
      g.save();
      g.globalAlpha = alpha;
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.fillStyle = p.color;
      g.strokeStyle = p.color;
      if (p.shape === 'star') {
        starPath(g, 0, 0, p.size * 1.25, p.size * 0.38, 4, 0.35);
        g.fill();
        g.strokeStyle = PAL.ink;
        g.lineWidth = Math.max(1, p.size * 0.22);
        g.lineJoin = 'round';
        g.stroke();
      } else if (p.shape === 'dot') {
        g.beginPath();
        g.arc(0, 0, p.size * 0.62, 0, TAU);
        g.fill();
      } else if (p.shape === 'eggdrop') {
        g.beginPath();
        g.ellipse(0, 0, p.size * 0.86, p.size * 1.08, 0, 0, TAU);
        g.fillStyle = p.color;
        g.fill();
        g.strokeStyle = PAL.ink;
        g.lineWidth = Math.max(1.2, p.size * 0.25);
        g.stroke();
      } else {
        g.lineCap = 'round';
        g.lineWidth = Math.max(1.5, p.size * 0.62);
        g.beginPath();
        g.moveTo(-p.size * 1.5, 0);
        g.lineTo(p.size * 1.5, 0);
        g.stroke();
      }
      g.restore();
    }
  }

  function drawFloats(g) {
    if (!fx.floats.length) return;
    for (let i = 0; i < fx.floats.length; i++) {
      const f = fx.floats[i];
      const k = clamp((state.clock - f.start) / f.life, 0, 1);
      const alpha = 1 - clamp((k - 0.62) / 0.38, 0, 1);
      if (alpha <= 0.01) continue;
      g.save();
      g.globalAlpha = alpha;
      g.translate(f.x, f.y - easeOutCubic(k) * 40 * clamp(view.scale, 0.7, 1.1));
      const pop = 0.76 + 0.28 * easeOutBack(clamp(k * 4.2, 0, 1));
      g.rotate(-0.065);
      g.scale(pop, pop);
      g.font = '900 ' + Math.round(f.size) + 'px ' + FONT_STACK;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.lineWidth = Math.max(4, f.size * 0.34);
      g.strokeStyle = PAL.ink;
      g.strokeText(f.text, 0, 0);
      g.fillStyle = f.color;
      g.fillText(f.text, 0, 0);
      g.restore();
    }
  }

  function drawBubble(g) {
    const b = state.bubble;
    if (!b) return;
    const now = state.clock;
    if (now < b.start || now >= b.until) return;
    const age = now - b.start;
    const remain = b.until - now;
    const inK = clamp(age / 0.16, 0, 1);
    const outK = clamp(remain / 0.18, 0, 1);
    const alpha = Math.min(inK, outK);
    if (alpha <= 0.01) return;

    const s = view.scale;
    const fs = Math.round(clamp(13.5 + 3.5 * clamp(s, 0.6, 1.05), 13, 18));
    const fsName = Math.max(10, Math.round(fs * 0.67));
    const speaker = profile.name || DEFAULT_NAME;

    g.save();
    g.font = '900 ' + fs + 'px ' + FONT_STACK;
    const tw = g.measureText(b.text).width;
    g.font = '900 ' + fsName + 'px ' + FONT_STACK;
    const nameW = g.measureText(speaker).width;
    const chipW = nameW + 16;
    const chipH = fsName + 8;
    const bw = Math.max(tw + 27, chipW + 10);
    const bh = fs + 18;
    const bx = clamp(state.x, bw / 2 + 8, view.W - bw / 2 - 8);
    let by = state.y - state.hop - (CHAR_TOP - 1) * s - bh / 2 - 15;
    by = Math.max(by, bh / 2 + chipH - 1);
    const bot = by + bh / 2;
    const top = by - bh / 2;
    const chipX = bx - bw / 2 + 4;
    const chipY = top - chipH + 5;
    const tipX = clamp(state.x, bx - bw / 2 + 20, bx + bw / 2 - 20);
    const tipY = Math.max(bot + 3, Math.min(state.y - state.hop - 140 * s, bot + 45 * s));
    const pop = 0.72 + 0.28 * easeOutBack(inK);

    g.globalAlpha = alpha;
    g.translate(bx, by);
    g.scale(pop, pop);
    g.translate(-bx, -by);
    g.lineJoin = 'round';
    g.lineCap = 'round';

    // 小尾巴：叠在气泡底边，再画气泡主体盖住接缝
    g.beginPath();
    g.moveTo(tipX - 7.5, bot - 2);
    g.lineTo(tipX + 7.5, bot - 2);
    g.lineTo(tipX, tipY);
    g.closePath();
    g.fillStyle = PAL.cream;
    g.fill();
    g.strokeStyle = PAL.ink;
    g.lineWidth = 3.4;
    g.stroke();

    // 硬阴影 + 主体
    rr(g, bx - bw / 2 + 2.5, top + 3.4, bw, bh, 14);
    g.fillStyle = 'rgba(11, 31, 28, .30)';
    g.fill();
    rr(g, bx - bw / 2, top, bw, bh, 14);
    g.fillStyle = PAL.cream;
    g.fill();
    g.strokeStyle = PAL.ink;
    g.lineWidth = 3.4;
    g.stroke();

    // 角色名牌：自定义名字会在这里随气泡一起出现
    rr(g, chipX + 2, chipY + 3, chipW, chipH, chipH / 2);
    g.fillStyle = 'rgba(11, 31, 28, .28)';
    g.fill();
    rr(g, chipX, chipY, chipW, chipH, chipH / 2);
    g.fillStyle = PAL.orange;
    g.fill();
    g.strokeStyle = PAL.ink;
    g.lineWidth = 2.8;
    g.stroke();
    g.fillStyle = '#FFF8EA';
    g.font = '900 ' + fsName + 'px ' + FONT_STACK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(speaker, chipX + chipW / 2, chipY + chipH / 2 + 0.7);

    g.fillStyle = PAL.ink;
    g.font = '900 ' + fs + 'px ' + FONT_STACK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(b.text, bx, by + 1.4);
    g.restore();
  }

  // ==========================================================================
  // 6.5 彩蛋动效：从右侧道具栏飞出的鸡蛋，以及糊在阿贱脸上的蛋黄蛋清
  // ==========================================================================
  function eggShapePath(g, rx, ry) {
    g.beginPath();
    g.moveTo(0, -ry);
    g.bezierCurveTo(rx * 0.66, -ry, rx * 1.02, -ry * 0.16, rx * 0.94, ry * 0.28);
    g.bezierCurveTo(rx * 0.84, ry * 0.82, rx * 0.42, ry, 0, ry);
    g.bezierCurveTo(-rx * 0.42, ry, -rx * 0.84, ry * 0.82, -rx * 0.94, ry * 0.28);
    g.bezierCurveTo(-rx * 1.02, -ry * 0.16, -rx * 0.66, -ry, 0, -ry);
    g.closePath();
  }

  function drawWholeEgg(g, rx, ry) {
    eggShapePath(g, rx, ry);
    const grad = g.createLinearGradient(-rx * 0.7, -ry, rx * 0.7, ry);
    grad.addColorStop(0, '#FFFEF5');
    grad.addColorStop(0.5, '#FFF0D2');
    grad.addColorStop(1, '#E6B77C');
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = PAL.ink;
    g.lineWidth = 3.4;
    g.lineJoin = 'round';
    g.stroke();

    g.save();
    eggShapePath(g, rx, ry);
    g.clip();
    g.strokeStyle = 'rgba(255, 255, 255, .9)';
    g.lineWidth = 2.8;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-rx * 0.42, -ry * 0.48);
    g.quadraticCurveTo(-rx * 0.72, -ry * 0.04, -rx * 0.54, ry * 0.32);
    g.stroke();
    g.restore();

    g.fillStyle = 'rgba(190, 133, 73, .52)';
    g.beginPath(); g.arc(rx * 0.32, ry * 0.15, rx * 0.075, 0, TAU); g.fill();
    g.beginPath(); g.arc(-rx * 0.08, ry * 0.48, rx * 0.06, 0, TAU); g.fill();
    g.beginPath(); g.arc(rx * 0.42, ry * 0.52, rx * 0.07, 0, TAU); g.fill();
  }

  function drawFlyingEgg(g, egg, age) {
    const k = clamp(view.scale, 0.78, 1.12);
    const u = clamp(age / Math.max(0.08, egg.flight), 0, 1);
    const target = eggHeadTarget();
    const arc = clamp(Math.abs(target.x - egg.sx) * 0.52 + Math.abs(target.y - egg.sy) * 0.1, 56, 175);
    const cx = lerp(egg.sx, target.x, 0.5);
    const cy = lerp(egg.sy, target.y, 0.5) - arc;
    const posAt = function (v) {
      const m = 1 - v;
      return {
        x: m * m * egg.sx + 2 * m * v * cx + v * v * target.x,
        y: m * m * egg.sy + 2 * m * v * cy + v * v * target.y
      };
    };

    // 三道渐隐的蛋形残影，让 0.28 秒的飞行轨迹也看得清。
    for (let trail = 3; trail >= 1; trail--) {
      const p = posAt(clamp(u - trail * 0.065, 0, 1));
      g.save();
      g.globalAlpha = 0.13 * (4 - trail);
      g.fillStyle = '#FFF5D8';
      g.beginPath();
      g.ellipse(p.x, p.y, 13 * k, 17 * k, -0.55 + u * 8.1, 0, TAU);
      g.fill();
      g.restore();
    }

    const p = posAt(u);
    g.save();
    g.translate(p.x, p.y);
    g.scale(k, k);
    g.rotate(-0.55 + u * 8.1);
    g.shadowColor = 'rgba(20, 12, 8, .28)';
    g.shadowBlur = 7;
    g.shadowOffsetY = 4;
    drawWholeEgg(g, 15, 19);
    g.restore();
  }

  function drawEggSplat(g, egg, splatAge) {
    const k = clamp(splatAge / Math.max(0.1, egg.splatLife), 0, 1);
    const alpha = 1 - clamp((k - 0.64) / 0.36, 0, 1);
    if (alpha <= 0.01) return;
    const s = clamp(view.scale, 0.72, 1.12);
    const target = eggHeadTarget();
    const bx = target.x + egg.hitDx;
    const by = target.y + egg.hitDy;
    const pop = 0.35 + 0.65 * easeOutBack(clamp(splatAge / 0.16, 0, 1));
    const seed = egg.seed;
    const splatK = clamp(splatAge / 0.22, 0, 1);

    g.save();
    g.globalAlpha = alpha;
    g.translate(bx, by);
    g.scale(s * pop, s * pop);
    g.lineJoin = 'round';
    g.lineCap = 'round';

    // 飞溅出去的蛋液小滴
    const spread = 1 + easeOutCubic(clamp(splatAge / 0.3, 0, 1)) * 0.18;
    for (let i = 0; i < 8; i++) {
      const a = seed + (i * TAU) / 8 + Math.sin(seed * 3 + i) * 0.2;
      const d = (48 + 12 * Math.sin(seed * 2 + i * 1.7)) * spread;
      const r = 4.2 + 2.6 * (0.5 + 0.5 * Math.sin(seed + i * 2.4));
      const dx = Math.cos(a) * d;
      const dy = Math.sin(a) * d * 0.78 + 6;
      g.beginPath();
      g.ellipse(dx, dy, r * 1.06, r * 1.16, a, 0, TAU);
      g.fillStyle = '#FFF8E8';
      g.fill();
      g.strokeStyle = PAL.ink;
      g.lineWidth = 2.9;
      g.stroke();
      if (i % 3 === 0) {
        g.beginPath();
        g.arc(dx + 0.8, dy + 0.2, r * 0.54, 0, TAU);
        g.fillStyle = '#FFD044';
        g.fill();
      }
    }

    // 往下挂的蛋清滴
    const drips = [
      { x: -25, y: 16, len: 38 + 10 * Math.sin(seed), w: 9 },
      { x: 8, y: 25, len: 31 + 8 * Math.cos(seed * 1.4), w: 8 },
      { x: 29, y: 15, len: 22 + 8 * Math.sin(seed * 2.2), w: 7 }
    ];
    for (let i = 0; i < drips.length; i++) {
      const d = drips[i];
      const stretch = 0.7 + 0.3 * splatK;
      g.beginPath();
      g.moveTo(d.x - d.w / 2, d.y);
      g.quadraticCurveTo(d.x - d.w * 0.78, d.y + d.len * stretch * 0.72, d.x, d.y + d.len * stretch);
      g.quadraticCurveTo(d.x + d.w * 0.78, d.y + d.len * stretch * 0.72, d.x + d.w / 2, d.y);
      g.closePath();
      g.fillStyle = '#FFF8E8';
      g.fill();
      g.strokeStyle = PAL.ink;
      g.lineWidth = 3.2;
      g.stroke();
    }

    // 不规则的蛋白主体
    g.beginPath();
    const points = 28;
    for (let i = 0; i < points; i++) {
      const a = (i * TAU) / points;
      const wobble = 1 + 0.13 * Math.sin(i * 2.5 + seed * 1.3) + 0.08 * Math.sin(i * 4.4 + seed * 2.1) +
        0.07 * Math.cos(i * 1.3 + seed);
      const rx = 43 * wobble;
      const ry = 37 * wobble;
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry * 0.93;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fillStyle = '#FFF8E8';
    g.fill();
    g.strokeStyle = PAL.ink;
    g.lineWidth = 3.4;
    g.stroke();

    // 中间偏上的蛋黄
    g.save();
    g.translate(Math.sin(seed) * 4, 2 + Math.cos(seed) * 3);
    g.rotate(seed * 0.4);
    const yolkGrad = g.createRadialGradient(-5, -6, 1, 0, 0, 19);
    yolkGrad.addColorStop(0, '#FFEF9A');
    yolkGrad.addColorStop(0.55, '#FFD23D');
    yolkGrad.addColorStop(1, '#F0A51F');
    g.beginPath();
    for (let i = 0; i < 20; i++) {
      const a = (i * TAU) / 20;
      const r = 17 * (1 + 0.08 * Math.sin(i * 2.6 + seed) + 0.06 * Math.cos(i * 4.2 + seed));
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r * 0.88;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fillStyle = yolkGrad;
    g.fill();
    g.strokeStyle = PAL.ink;
    g.lineWidth = 3;
    g.stroke();
    g.beginPath();
    g.ellipse(-6, -6, 4.2, 2.6, -0.55, 0, TAU);
    g.fillStyle = 'rgba(255, 255, 255, .62)';
    g.fill();
    g.restore();

    g.restore();
  }

  function drawEggSplats(g) {
    if (!fx.eggs.length) return;
    for (let i = 0; i < fx.eggs.length; i++) {
      const egg = fx.eggs[i];
      const age = state.clock - egg.start;
      if (egg.impacted) drawEggSplat(g, egg, age - egg.flight);
    }
  }

  function drawEggFlights(g) {
    if (!fx.eggs.length) return;
    for (let i = 0; i < fx.eggs.length; i++) {
      const egg = fx.eggs[i];
      const age = state.clock - egg.start;
      if (age >= 0 && age < egg.flight) drawFlyingEgg(g, egg, age);
    }
  }


  function render() {
    if (!ctx) return;
    const W = view.W, H = view.H, dpr = view.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#F1DDB5';
    ctx.fillRect(0, 0, W, H);

    let sx = 0, sy = 0;
    if (state.shake > 0.04 && !reduceMotion) {
      sx = (Math.random() * 2 - 1) * state.shake;
      sy = (Math.random() * 2 - 1) * state.shake * 0.7;
    }

    ctx.save();
    ctx.translate(sx, sy);
    if (view.cache) ctx.drawImage(view.cache, 0, 0, W, H);
    drawWallFlash(ctx);
    drawSpinAura(ctx);
    drawSpinner(ctx);
    drawWhipLayer(ctx);
    drawEggSplats(ctx);
    drawBursts(ctx);
    drawParticles(ctx);
    drawFloats(ctx);
    drawBubble(ctx);
    drawEggFlights(ctx);
    ctx.restore();
  }

  // ==========================================================================
  // 7. 人形陀螺 · 阿贱本贱
  // ==========================================================================
  // 占位头像用到的细笔画工具
  function pStroke(g, d, w, color) {
    g.strokeStyle = color || PAL.ink;
    g.lineWidth = w;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.stroke(new Path2D(d));
  }

  function drawSpindle(g) {
    const grad = g.createLinearGradient(-7.5, -27, 8, 2);
    grad.addColorStop(0, '#FFEB9F');
    grad.addColorStop(0.42, PAL.gold);
    grad.addColorStop(1, '#996018');
    g.beginPath();
    g.moveTo(-7.5, -27);
    g.lineTo(7.5, -27);
    g.quadraticCurveTo(5.5, -14, 3.4, -4);
    g.quadraticCurveTo(2.2, 1.5, 0, 2);
    g.quadraticCurveTo(-2.2, 1.5, -3.4, -4);
    g.quadraticCurveTo(-5.5, -14, -7.5, -27);
    g.closePath();
    g.fillStyle = grad;
    g.fill();
    g.lineJoin = 'round';
    g.strokeStyle = PAL.ink;
    g.lineWidth = 3.5;
    g.stroke();

    g.beginPath();
    g.moveTo(-3.6, -23.5);
    g.quadraticCurveTo(-2.2, -13, -1, -7.5);
    g.strokeStyle = 'rgba(255, 247, 227, .74)';
    g.lineWidth = 1.8;
    g.lineCap = 'round';
    g.stroke();

    g.beginPath();
    g.ellipse(0, -26.4, 8.1, 3.0, 0, 0, TAU);
    g.fillStyle = '#C48925';
    g.fill();
    g.strokeStyle = PAL.ink;
    g.lineWidth = 3.1;
    g.stroke();
    g.beginPath();
    g.ellipse(-2, -26.9, 3.2, 1.1, -0.15, 0, TAU);
    g.fillStyle = 'rgba(255, 247, 227, .66)';
    g.fill();
  }

  // ==========================================================================
  // 8. 事件、主循环与启动
  // ==========================================================================
  let lastFrame = performance.now();

  function frame(now) {
    let raw = (now - lastFrame) / 1000;
    lastFrame = now;
    if (!Number.isFinite(raw) || raw < 0) raw = 0;
    const dt = Math.min(raw, 0.1);

    if (state.mode !== 'paused') {
      state.clock += dt;
      let yawSpeed;
      if (state.mode === 'ready') yawSpeed = 2.7 + state.spin * 2.4;
      else if (state.mode === 'over') yawSpeed = 3.2 + state.spin * 7.0;
      else yawSpeed = 3.2 + state.spin * 17.5;
      state.yaw += yawSpeed * dt;
      if (state.yaw > TAU * 512) state.yaw %= TAU;
      updateFx(dt);
    }

    if (state.mode === 'playing') updateGame(dt);

    render();
    syncHud(false);
    window.requestAnimationFrame(frame);
  }

  function bindEvents() {
    dom.startBtn.addEventListener('click', startRound);
    dom.againBtn.addEventListener('click', startRound);
    dom.pauseBtn.addEventListener('click', pauseGame);
    dom.resumeBtn.addEventListener('click', resumeGame);
    dom.quitBtn.addEventListener('click', goHome);
    dom.homeBtn.addEventListener('click', goHome);

    dom.startCustomizeBtn.addEventListener('click', openCustomizeScreen);
    dom.endCustomizeBtn.addEventListener('click', openCustomizeScreen);
    dom.unlockCustomizeBtn.addEventListener('click', openCustomizeScreen);
    dom.customizeCloseBtn.addEventListener('click', function () { closeCustomizeScreen(); });
    dom.customizeDoneBtn.addEventListener('click', function () { closeCustomizeScreen(); });
    dom.customizeScreen.addEventListener('pointerdown', function (e) {
      if (e.target === dom.customizeScreen) closeCustomizeScreen();
    });
    dom.saveNameBtn.addEventListener('click', saveCustomName);
    dom.nameInput.addEventListener('input', function () {
      setFieldMessage(dom.nameMessage, '', false);
    });
    dom.nameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveCustomName();
      }
    });
    dom.photoChooseBtn.addEventListener('click', function () {
      if (profile.unlockedPhoto) dom.photoInput.click();
    });
    dom.photoInput.addEventListener('change', function () {
      const file = dom.photoInput.files && dom.photoInput.files[0];
      if (file) handlePhotoFile(file);
      dom.photoInput.value = '';
    });
    dom.photoResetBtn.addEventListener('click', resetCustomPhoto);
    dom.eggItemBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      useEggItem();
      // 道具用完按钮随即禁用；主动还焦点，Space / Enter 才能马上继续抽鞭。
      if (state.mode === 'playing' && typeof dom.eggItemBtn.blur === 'function') dom.eggItemBtn.blur();
    });

    for (let i = 0; i < dom.soundBtns.length; i++) {
      const btn = dom.soundBtns[i];
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        toggleSound();
        if (state.mode === 'playing' && typeof btn.blur === 'function') btn.blur();
      });
    }

    dom.canvas.addEventListener('pointerdown', function (e) {
      if (state.mode !== 'playing') return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      const rect = dom.canvas.getBoundingClientRect();
      addWhip(e.clientX - rect.left, e.clientY - rect.top);
    }, { passive: false });

    dom.canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    // 开始页的入场动画用 transform 位移，会让第一帧量到的卡片位置偏高 14px；
    // 动画一结束就重新量一次，头像就能刚好停在规则卡上方。
    dom.startBottom.addEventListener('animationend', function () {
      if (state.mode === 'ready') scheduleLayout();
    });
    dom.hero.addEventListener('animationend', function () {
      if (state.mode === 'ready') scheduleLayout();
    });

    window.addEventListener('keydown', function (e) {
      if (e.repeat) return;
      if (state.customizeOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeCustomizeScreen();
        }
        return;
      }
      const target = e.target;
      const onButton = target && typeof target.closest === 'function' && target.closest('button');
      if (onButton) return; // 让已经聚焦的按钮走原生 Enter / Space 行为

      if (state.mode === 'playing') {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          keyboardWhip();
        } else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
          e.preventDefault();
          pauseGame();
        } else if (e.key === 'm' || e.key === 'M') {
          toggleSound();
        }
      } else if (state.mode === 'paused') {
        if (e.code === 'Space' || e.code === 'Enter' || e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
          e.preventDefault();
          resumeGame();
        } else if (e.key === 'm' || e.key === 'M') {
          toggleSound();
        }
      } else if (state.mode === 'ready') {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          startRound();
        } else if (e.key === 'm' || e.key === 'M') {
          toggleSound();
        }
      } else if (state.mode === 'over') {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          startRound();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          goHome();
        } else if (e.key === 'm' || e.key === 'M') {
          toggleSound();
        }
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && state.mode === 'playing') pauseGame();
    });

    window.addEventListener('resize', scheduleLayout);
    window.addEventListener('orientationchange', scheduleLayout);
    window.addEventListener('load', scheduleLayout);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', scheduleLayout);
    }

    // 某些 iOS Safari 版本仍会响应双指缩放 / 双击缩放
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, { passive: false });
    document.addEventListener('dblclick', function (e) { e.preventDefault(); }, { passive: false });
  }

  function init() {
    // 页面一打开就把贱笑 MP3 解码进 AudioBuffer；点击“开抽”时只需恢复音频上下文，立刻能响。
    if (audio && typeof audio.preloadLaugh === 'function') audio.preloadLaugh(LAUGH_DATA_URI);
    if (audio && typeof audio.preloadEgg === 'function') audio.preloadEgg(EGG_DATA_URI);
    resetIdle();
    setMode('ready');
    updateSoundUI();
    initProfile();
    layout();
    syncHud(true);
    bindEvents();
    lastFrame = performance.now();
    window.requestAnimationFrame(frame);
    window.setTimeout(function () {
      if (state.mode === 'ready') layout();
    }, 700);
  }

  // 一个很小的调试/验收接口：只读状态 + 正常的回合控制，不参与任何游戏逻辑。
  window.__JIAN_TUO__ = {
    getState: function () {
      return {
        mode: state.mode, duration: DURATION, timeLeft: state.timeLeft, simTime: state.simTime,
        whips: state.whips, score: state.score, spin: state.spin, tempo: state.tempo, yaw: state.yaw,
        maxSpin: state.maxSpin, x: state.x, y: state.y, vx: state.vx, vy: state.vy,
        hop: state.hop, hopV: state.hopV, land: state.land,
        wallHits: state.wallHits, hitCount: state.hitCount, pending: fx.pending.length,
        particles: fx.particles.length, whipsActive: fx.whips.length,
        bubble: state.bubble ? state.bubble.text : null,
        bubbleCount: state.bubbleCount,
        toastOn: dom.toast.classList.contains('is-on'),
        muted: state.muted, best: state.best, lastResult: state.lastResult,
        roleName: profile.name,
        unlockedName: profile.unlockedName,
        unlockedPhoto: profile.unlockedPhoto,
        hasCustomPhoto: !!profile.photo,
        roundUnlocks: state.roundUnlocks.slice(),
        customizeOpen: !!state.customizeOpen,
        eggItem: {
          kind: state.eggItem.active ? 'egg' : null,
          active: state.eggItem.active,
          remaining: state.eggItem.active ? Math.max(0, state.eggItem.expiresAt - state.simTime) : 0,
          armed: state.eggItem.armed,
          acquired: state.eggItem.acquired,
          used: state.eggItem.used,
          expired: state.eggItem.expired
        },
        recentWhips: state.whipTimes.length,
        eggFx: fx.eggs.length,
        itemVisible: !dom.itemBar.classList.contains('is-hidden'),
        headLoaded: !!(headImg.complete && headImg.naturalWidth > 0),
        headSize: [headImg.naturalWidth || 0, headImg.naturalHeight || 0]
      };
    },
    getView: function () {
      return {
        W: view.W, H: view.H, scale: view.scale, mx: view.mx, my: view.my,
        apron: view.apron, playTop: view.playTop,
        frame: Object.assign({}, view.frame), floor: Object.assign({}, view.floor),
        safe: Object.assign({}, view.safe)
      };
    },
    audioInfo: function () {
      const c = audio.ctx;
      return {
        supported: !!(window.AudioContext || window.webkitAudioContext),
        hasContext: !!c, state: c ? c.state : 'none', sampleRate: c ? c.sampleRate : 0,
        muted: audio.muted, stats: audio.stats ? Object.assign({}, audio.stats) : null,
        eggReady: typeof audio.eggReady === 'function' ? audio.eggReady() : false,
        eggVoices: typeof audio.eggVoiceCount === 'function' ? audio.eggVoiceCount() : 0
      };
    },
    startRound: startRound,
    addWhip: addWhip,
    pauseGame: pauseGame,
    resumeGame: resumeGame,
    goHome: goHome
  };

  init();
})();
