/*
 * 贱陀螺 · 内置示意音效
 * ----------------------------------------------------------------------------
 * 用户提供的“贱笑”MP3 在页面打开时解码进 AudioBuffer，之后每次落鞭立刻重播（离线、零延迟）；
 * 彩蛋音效走单独的 AudioBuffer、声源与 eggBus，不打断贱笑 / 拟声，也不会被它们打断；
 * 鞭声、撞墙和结束小旋律仍然全部在浏览器里实时合成。不依赖网络请求。
 *   - preloadLaugh() 解码 data URI 形式的贱笑；自动跳过开头静音
 *   - restartLaugh() 每次落鞭调用；上一声未结束也会立刻淡出，从开头重播
 *   - preloadEgg()  解码裁剪后的彩蛋音效，自动跳过开头静音
 *   - throwEgg()    点击鸡蛋道具时调用；独立总线，可与人物声音同时输出
 *   - crack()       鞭梢破空 + 清脆“啪”
 *   - bonk()        撞墙的闷响、金属声和弹跳余韵
 *   - shortVoice()  仅当贱笑样音还没解码好时的合成拟声兜底（哎、哟、嘿、呼……）
 *   - longVoice()   周期性触发的完整台词（就这？、没吃饭吗～、你过来呀～……）
 *   - endJingle()   结束的小旋律
 *
 * 替换 src/assets/laugh-original.mp3 后重新 build 即可；audio.js 一般不须改动。
 */
(function () {
  'use strict';

  const AC = window.AudioContext || window.webkitAudioContext;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));

  // 成年男声的三个共振峰（近似值）。声源 → 共振峰带通 → 包络 → 压缩器。
  const VOWELS = {
    a: [730, 1090, 2440],
    e: [540, 1840, 2480],
    i: [270, 2290, 3010],
    o: [570, 840, 2410],
    u: [300, 870, 2240],
    v: [300, 1900, 2500],
    n: [280, 1200, 2500],
    m: [260, 950, 2400],
    er: [520, 1450, 1780]
  };

  // 每个音节只需要：多长（d）、音高走向（f0）、元音从哪滑到哪（v）。
  const S = (d, f0, v, extra) => Object.assign({ d, f0, v }, extra || {});

  // 每次落鞭的一声短促拟声。循环洗牌，避免连续重复。
  const SHORTS = [
    { id: 'ai', text: '哎', syl: [S(0.095, [210, 240, 285], ['a', 'i'])] },
    { id: 'yo', text: '哟', syl: [S(0.115, [235, 290, 310, 245], ['i', 'o'])] },
    { id: 'hei', text: '嘿', syl: [S(0.09, [155, 185, 215], ['e', 'i'])] },
    { id: 'hu', text: '呼', syl: [S(0.105, [185, 225, 285], ['u', 'u'], { vib: 0.01 })] },
    { id: 'ou', text: '噢', syl: [S(0.105, [170, 230, 300], ['o', 'u'])] },
    { id: 'ei', text: '欸', syl: [S(0.105, [220, 260, 235], ['e', 'i'])] },
    { id: 'ha', text: '哈', syl: [S(0.085, [180, 160, 215], ['a', 'a'], { noise: { f: 1500, q: 0.8, g: 0.12, d: 0.025, at: 0 } })] },
    { id: 'en', text: '嗯', syl: [S(0.105, [150, 175, 215], ['n', 'n'])] },
    { id: 'wa', text: '哇', syl: [S(0.115, [180, 225, 300], ['u', 'a'])] }
  ];

  // 完整的“贱兮兮”台词。文本由游戏侧负责做成漫画气泡。
  const LONGS = {
    laiya: {
      text: '来呀～',
      syl: [
        S(0.15, [188, 203, 235], ['a', 'i']),
        S(0.25, [235, 285, 295, 255], ['i', 'a'], { vib: 0.024, gap: 0 })
      ]
    },
    aiyo: {
      text: '哎哟喂～',
      syl: [
        S(0.11, [205, 248], ['a', 'i'], { gap: 0.012 }),
        S(0.13, [250, 282, 240], ['i', 'o'], { gap: 0.014 }),
        S(0.23, [215, 250, 272, 222], ['u', 'e', 'i'], { vib: 0.022 })
      ]
    },
    jiuzhe: {
      text: '就这？',
      syl: [
        S(0.13, [212, 185, 162], ['i', 'u'], { gap: 0.022, noise: { f: 3000, q: 1.1, g: 0.2, d: 0.035, at: 0 } }),
        S(0.19, [160, 185, 274], ['e', 'e'], { noise: { f: 2400, q: 1.25, g: 0.2, d: 0.04, at: 0 } })
      ]
    },
    bieting: {
      text: '别停嘛～',
      syl: [
        S(0.115, [205, 224], ['i', 'e'], { gap: 0.012, noise: { f: 700, q: 0.9, g: 0.15, d: 0.025, at: 0 } }),
        S(0.145, [214, 238, 220], ['i', 'n'], { gap: 0.014, noise: { f: 4100, q: 1.0, g: 0.1, d: 0.02, at: 0 } }),
        S(0.235, [224, 270, 242], ['a', 'a'], { vib: 0.024 })
      ]
    },
    meichifan: {
      text: '没吃饭吗～',
      syl: [
        S(0.115, [185, 198, 202], ['e', 'i'], { gap: 0.012, noise: { f: 650, q: 0.8, g: 0.1, d: 0.02, at: 0 } }),
        S(0.115, [208, 190], ['i', 'i'], { gap: 0.012, noise: { f: 2900, q: 1.0, g: 0.16, d: 0.035, at: 0 } }),
        S(0.145, [188, 182, 174], ['a', 'n'], { gap: 0.012, noise: { f: 2500, q: 0.9, g: 0.09, d: 0.025, at: 0 } }),
        S(0.225, [192, 250, 272, 240], ['a', 'a'], { vib: 0.025 })
      ]
    },
    niguolai: {
      text: '你过来呀～',
      syl: [
        S(0.11, [207, 194], ['i', 'i'], { gap: 0.01, noise: { f: 500, q: 0.7, g: 0.07, d: 0.02, at: 0 } }),
        S(0.135, [199, 221], ['u', 'o'], { gap: 0.012, noise: { f: 1100, q: 0.9, g: 0.16, d: 0.028, at: 0 } }),
        S(0.165, [221, 247, 250], ['a', 'i'], { gap: 0.014 }),
        S(0.245, [255, 300, 285, 252], ['i', 'a'], { vib: 0.025 })
      ]
    },
    dawoya: {
      text: '打我呀～',
      syl: [
        S(0.11, [195, 216], ['a', 'a'], { gap: 0.012, noise: { f: 2900, q: 1.0, g: 0.13, d: 0.025, at: 0 } }),
        S(0.125, [211, 196], ['o', 'o'], { gap: 0.014 }),
        S(0.235, [230, 295, 272], ['i', 'a'], { vib: 0.024 })
      ]
    },
    hehehe: {
      text: '嘿嘿嘿～',
      syl: [
        S(0.095, [162, 190, 212], ['e', 'i'], { gap: 0.026 }),
        S(0.095, [185, 214, 234], ['e', 'i'], { gap: 0.026 }),
        S(0.17, [196, 238, 260, 226], ['e', 'i'], { vib: 0.02 })
      ]
    },
    yunle: {
      text: '晕了晕了～',
      syl: [
        S(0.105, [208, 193], ['v', 'n'], { gap: 0.01 }),
        S(0.095, [188, 176], ['e', 'e'], { gap: 0.012 }),
        S(0.105, [207, 194], ['v', 'n'], { gap: 0.01 }),
        S(0.19, [192, 232, 256, 222], ['e', 'e'], { vib: 0.025 })
      ]
    }
  };

  class JTAudio {
    constructor(options) {
      const opts = options || {};
      this.muted = !!opts.muted;
      this.ctx = null;
      this.master = null;
      this.masterInput = null;
      this.compressor = null;
      this.noiseBuffer = null;
      this._resumePromise = null;
      this._shortBag = [];
      this._shortLast = '';
      this._nextShortAt = 0;
      this._longBusyUntil = 0;
      this._voiceGain = 1.08;
      this._whipGain = 0.95;
      this._laughUri = '';
      this._laughBuffer = null;
      this._laughOnset = 0;
      this._laughEnd = 0;
      this._laughLoading = null;
      this._laughSource = null;
      this._laughGain = null;
      this._eggUri = '';
      this._eggBuffer = null;
      this._eggOnset = 0;
      this._eggEnd = 0;
      this._eggLoading = null;
      this._eggVoices = [];
      this.eggBus = null;
      this.stats = {
        cracks: 0, bonks: 0, shorts: 0, longs: 0, ends: 0, laughs: 0, laughRestarts: 0, chimes: 0,
        eggThrows: 0
      };
    }

    /** 在用户手势里调用，创建并唤醒 AudioContext。 */
    unlock() {
      if (!AC) return Promise.resolve(false);
      if (!this.ctx) this.init();
      if (!this.ctx) return Promise.resolve(false);
      if (this.ctx.state === 'suspended' && !this._resumePromise) {
        this._resumePromise = this.ctx.resume()
          .catch(() => {})
          .then(() => { this._resumePromise = null; });
      }
      return Promise.resolve(this.ctx.state === 'running');
    }

    init() {
      if (this.ctx || !AC) return;
      try {
        this.ctx = new AC({ latencyHint: 'interactive' });
      } catch (err) {
        try { this.ctx = new AC(); } catch (err2) { this.ctx = null; return; }
      }
      const c = this.ctx;

      this.masterInput = c.createGain();
      this.masterInput.gain.value = 1;

      this.compressor = c.createDynamicsCompressor();
      this.compressor.threshold.value = -13;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.16;

      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : 0.88;

      this.masterInput.connect(this.compressor);
      this.compressor.connect(this.master);
      this.master.connect(c.destination);

      // 彩蛋独立支路：只共享最终音量（静音）节点，不经过人物音效的压缩器；
      // 每条 throwEgg 还有自己的 BufferSource 与 Gain，不会覆盖正在播放的贱笑。
      this.eggBus = c.createGain();
      this.eggBus.gain.value = 1;
      this.eggBus.connect(this.master);

      // 1 秒白噪声，所有破空声 / 撞击声 / 辅音都从这里裁一段。
      const len = Math.floor(c.sampleRate);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;

      if (this._laughUri) this.preloadLaugh(this._laughUri);
      if (this._eggUri) this.preloadEgg(this._eggUri);
    }

    /**
     * 预加载用户提供的“贱笑”MP3。传入 data:audio/mpeg;base64,... 数据 URI，
     * 解码成 AudioBuffer 后即可零延迟、零网络地反复触发（断网也能用）。
     */
    preloadLaugh(uri) {
      if (!uri || typeof uri !== 'string' || uri.indexOf('data:') !== 0) return Promise.resolve(false);
      this._laughUri = uri;
      if (!this.ctx) this.init();
      if (!this.ctx) return Promise.resolve(false);
      if (this._laughBuffer) return Promise.resolve(true);
      if (this._laughLoading) return this._laughLoading;

      let bytes;
      try {
        const comma = uri.indexOf(',');
        const bin = atob(uri.slice(comma + 1));
        bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      } catch (err) {
        return Promise.resolve(false);
      }

      this._laughLoading = this.ctx.decodeAudioData(bytes.buffer).then((buffer) => {
        this._laughBuffer = buffer;
        const range = this._findVoiceRange(buffer);
        this._laughOnset = range.start;
        this._laughEnd = range.end;
        this._laughLoading = null;
        return true;
      }).catch(() => {
        this._laughLoading = null;
        return false;
      });
      return this._laughLoading;
    }

    /**
     * 预解码彩蛋用的 MP3（已裁掉首尾无效静音）。它与贱笑各自保存 Buffer，
     * 不共用 _laughSource、_laughGain 或压缩器，所以同时触发不会互相掐断。
     */
    preloadEgg(uri) {
      if (!uri || typeof uri !== 'string' || uri.indexOf('data:') !== 0) return Promise.resolve(false);
      this._eggUri = uri;
      if (!this.ctx) this.init();
      if (!this.ctx) return Promise.resolve(false);
      if (this._eggBuffer) return Promise.resolve(true);
      if (this._eggLoading) return this._eggLoading;

      let bytes;
      try {
        const comma = uri.indexOf(',');
        const bin = atob(uri.slice(comma + 1));
        bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      } catch (err) {
        return Promise.resolve(false);
      }

      this._eggLoading = this.ctx.decodeAudioData(bytes.buffer).then((buffer) => {
        this._eggBuffer = buffer;
        const range = this._findVoiceRange(buffer);
        this._eggOnset = range.start;
        this._eggEnd = range.end;
        this._eggLoading = null;
        return true;
      }).catch(() => {
        this._eggLoading = null;
        return false;
      });
      return this._eggLoading;
    }

    eggReady() {
      return !!this._eggBuffer;
    }

    eggVoiceCount() {
      return this._eggVoices.length;
    }

    /** 只淡出 / 停止彩蛋声源，绝不碰正在播放的贱笑或合成拟声。 */
    stopEggs(fade) {
      if (!this.ctx || !this._eggVoices.length) return;
      const c = this.ctx;
      const t = c.currentTime;
      const f = Math.max(0.006, fade === undefined ? 0.02 : fade);
      const voices = this._eggVoices.slice();
      this._eggVoices.length = 0;
      for (let i = 0; i < voices.length; i++) {
        const voice = voices[i];
        try {
          voice.gain.gain.cancelScheduledValues(t);
          voice.gain.gain.setTargetAtTime(0.0001, t, f / 3);
          voice.src.stop(t + f);
        } catch (err) {}
      }
    }

    /**
     * 扔出鸡蛋：每次点击都新建独立声源，从裁剪后的有效起点开始播放。
     * 返回 false 只代表没解码好 / 静音，不影响游戏侧的鸡蛋飞行动效。
     */
    throwEgg(pan, opts) {
      if (!this._ok() || this.muted || !this._eggBuffer || !this.eggBus) return false;
      const c = this.ctx;
      const o = opts || {};
      const t = c.currentTime + 0.004;
      const src = c.createBufferSource();
      src.buffer = this._eggBuffer;
      src.playbackRate.value = clamp(Number(o.rate) || 1, 0.94, 1.08);

      const gain = c.createGain();
      const level = clamp(Number(o.gain) || 1, 0.55, 1.25) * 1.35;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(level, t + 0.012);

      let out = this.eggBus;
      if (c.createStereoPanner) {
        out = c.createStereoPanner();
        out.pan.value = clamp(Number(pan) || 0, -1, 1);
        out.connect(this.eggBus);
      }
      src.connect(gain);
      gain.connect(out);

      const offset = Math.max(0, this._eggOnset);
      const duration = Math.max(0.12, this._eggEnd - offset);
      src.start(t, offset, duration);
      const voice = { src: src, gain: gain };
      this._eggVoices.push(voice);
      this.stats.eggThrows++;
      const self = this;
      src.onended = function () {
        const idx = self._eggVoices.indexOf(voice);
        if (idx >= 0) self._eggVoices.splice(idx, 1);
      };
      return true;
    }

    _findVoiceRange(buffer) {
      const data = buffer.getChannelData(0);
      const sr = buffer.sampleRate;
      const threshold = 0.018;
      let first = -1;
      let last = -1;
      for (let i = 0; i < data.length; i++) {
        if (Math.abs(data[i]) > threshold) { first = i; break; }
      }
      for (let i = data.length - 1; i >= 0; i--) {
        if (Math.abs(data[i]) > threshold) { last = i; break; }
      }
      if (first < 0 || last <= first) return { start: 0, end: buffer.duration };
      const start = Math.max(0, first - Math.floor(sr * 0.025)) / sr;
      const end = Math.min(data.length, last + Math.floor(sr * 0.06)) / sr;
      return { start: start, end: Math.max(end, start + 0.2) };
    }

    _stopLaugh(fade) {
      if (!this.ctx || !this._laughSource) return;
      const src = this._laughSource;
      const gain = this._laughGain;
      this._laughSource = null;
      this._laughGain = null;
      const t = this.ctx.currentTime;
      const f = Math.max(0.006, fade === undefined ? 0.02 : fade);
      try {
        if (gain) {
          gain.gain.cancelScheduledValues(t);
          gain.gain.setTargetAtTime(0.0001, t, f / 3);
        }
        src.stop(t + f);
      } catch (err) {}
    }

    stopLaugh(fade) {
      this._stopLaugh(fade);
    }

    /**
     * 每次落鞭调用：上一声贱笑还没放完也立刻掐掉，从去掉前导静音的位置重新播。
     * 返回 false 表示样音还没解码好，由游戏侧临时用合成拟声兜底。
     */
    restartLaugh(pan, opts) {
      if (!this._ok() || this.muted || !this._laughBuffer) return false;
      const c = this.ctx;
      const o = opts || {};
      const wasPlaying = !!this._laughSource;
      this._stopLaugh(0.012);
      const t = c.currentTime + 0.006;
      const src = c.createBufferSource();
      src.buffer = this._laughBuffer;
      src.playbackRate.value = clamp(Number(o.rate) || 1, 0.86, 1.16);
      const gain = c.createGain();
      const level = clamp(Number(o.gain) || 1, 0.45, 1.35) * 2.15;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(level, t + 0.018);
      const out = this._out(pan);
      src.connect(gain);
      gain.connect(out);
      src.start(t, this._laughOnset, Math.max(0.15, this._laughEnd - this._laughOnset));
      this._laughSource = src;
      this._laughGain = gain;
      this.stats.laughs++;
      if (wasPlaying) this.stats.laughRestarts++;
      const self = this;
      src.onended = function () {
        if (self._laughSource === src) {
          self._laughSource = null;
          self._laughGain = null;
        }
      };
      return true;
    }

    _ok() {
      return !!this.ctx && this.ctx.state !== 'closed';
    }

    _now() {
      return this.ctx ? this.ctx.currentTime : 0;
    }

    _out(pan) {
      const c = this.ctx;
      if (c.createStereoPanner) {
        const p = c.createStereoPanner();
        p.pan.value = clamp(Number(pan) || 0, -1, 1);
        p.connect(this.masterInput);
        return p;
      }
      return this.masterInput;
    }

    _noise() {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      return src;
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.master && this.ctx) {
        const t = this.ctx.currentTime;
        const g = this.master.gain;
        try { g.cancelScheduledValues(t); } catch (err) {}
        g.setTargetAtTime(this.muted ? 0 : 0.88, t, 0.014);
      }
    }

    /** 鞭梢：先“嗖”地破空，紧接着一声干脆的“啪”。delay 用来对齐视觉落点。 */
    crack(power, pan, delay) {
      if (!this._ok() || this.muted) return;
      this.stats.cracks++;
      const c = this.ctx;
      const out = this._out(pan);
      const p = clamp(Number(power) || 1, 0.45, 1.3) * this._whipGain;
      const t0 = c.currentTime + Math.max(0, Number(delay) || 0) + 0.003;

      // 破空声
      const wSrc = this._noise();
      const wF = c.createBiquadFilter();
      wF.type = 'bandpass';
      wF.Q.value = 1.12;
      wF.frequency.setValueAtTime(600 + rand(0, 120), t0);
      wF.frequency.exponentialRampToValueAtTime(2650 + rand(0, 550), t0 + 0.058);
      const wG = c.createGain();
      wG.gain.setValueAtTime(0.0001, t0);
      wG.gain.linearRampToValueAtTime(0.17 * p, t0 + 0.046);
      wG.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.084);
      wSrc.connect(wF).connect(wG).connect(out);
      wSrc.start(t0, rand(0, 0.55), 0.11);

      // 鞭梢清脆的爆点
      const tc = t0 + 0.066;
      const cSrc = this._noise();
      const hp = c.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1250;
      hp.Q.value = 0.72;
      const peak = c.createBiquadFilter();
      peak.type = 'peaking';
      peak.frequency.value = 3300 + rand(-250, 350);
      peak.Q.value = 0.9;
      peak.gain.value = 5.2;
      const cG = c.createGain();
      cG.gain.setValueAtTime(0.0001, tc);
      cG.gain.linearRampToValueAtTime(0.9 * p, tc + 0.002);
      cG.gain.exponentialRampToValueAtTime(0.0001, tc + 0.052);
      cSrc.connect(hp).connect(peak).connect(cG).connect(out);
      cSrc.start(tc, rand(0, 0.48), 0.09);

      // 中频“抽在肉上”的实体感
      const bSrc = this._noise();
      const bF = c.createBiquadFilter();
      bF.type = 'bandpass';
      bF.frequency.value = 940;
      bF.Q.value = 0.72;
      const bG = c.createGain();
      bG.gain.setValueAtTime(0.0001, tc);
      bG.gain.linearRampToValueAtTime(0.24 * p, tc + 0.003);
      bG.gain.exponentialRampToValueAtTime(0.0001, tc + 0.072);
      bSrc.connect(bF).connect(bG).connect(out);
      bSrc.start(tc, rand(0, 0.5), 0.11);

      // 一个小三角波让“啪”有音高落点，而不是单纯的噪声
      const osc = c.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(250, tc);
      osc.frequency.exponentialRampToValueAtTime(72, tc + 0.048);
      const oG = c.createGain();
      oG.gain.setValueAtTime(0.0001, tc);
      oG.gain.linearRampToValueAtTime(0.17 * p, tc + 0.002);
      oG.gain.exponentialRampToValueAtTime(0.0001, tc + 0.06);
      osc.connect(oG).connect(out);
      osc.start(tc);
      osc.stop(tc + 0.075);
    }

    /** 撞墙：低频“咚”、一点金属“哐”和短促的闷响。 */
    bonk(pan, power) {
      if (!this._ok() || this.muted) return;
      this.stats.bonks++;
      const c = this.ctx;
      const out = this._out(pan);
      const p = clamp(Number(power) || 0.5, 0.25, 1.1);
      const t = c.currentTime + 0.006;

      const osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(132, t);
      osc.frequency.exponentialRampToValueAtTime(46, t + 0.16);
      const og = c.createGain();
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(0.46 * p, t + 0.004);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      osc.connect(og).connect(out);
      osc.start(t);
      osc.stop(t + 0.22);

      const n = this._noise();
      const nf = c.createBiquadFilter();
      nf.type = 'lowpass';
      nf.frequency.value = 520;
      nf.Q.value = 0.8;
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.34 * p, t + 0.004);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      n.connect(nf).connect(ng).connect(out);
      n.start(t, rand(0, 0.6), 0.13);

      // 短短一声带金属味的“哐”
      const m = c.createOscillator();
      m.type = 'triangle';
      m.frequency.setValueAtTime(330, t);
      m.frequency.exponentialRampToValueAtTime(230, t + 0.11);
      const mg = c.createGain();
      mg.gain.setValueAtTime(0.0001, t);
      mg.gain.linearRampToValueAtTime(0.075, t + 0.003);
      mg.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      m.connect(mg).connect(out);
      m.start(t);
      m.stop(t + 0.27);
    }

    _refillShortBag() {
      const bag = SHORTS.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = bag[i]; bag[i] = bag[j]; bag[j] = tmp;
      }
      if (bag.length > 1 && SHORTS[bag[bag.length - 1]].id === this._shortLast) {
        const tmp = bag[bag.length - 1];
        bag[bag.length - 1] = bag[0];
        bag[0] = tmp;
      }
      this._shortBag = bag;
    }

    /** 每次落鞭一声短促拟声，保证“每抽一下都有反应”。 */
    shortVoice(pitch, pan, gain) {
      if (!this._ok() || this.muted) return;
      this.stats.shorts++;
      const c = this.ctx;
      if (!this._shortBag.length) this._refillShortBag();
      const idx = this._shortBag.pop();
      const line = SHORTS[idx];
      this._shortLast = line.id;

      const now = c.currentTime;
      let t = Math.max(now + 0.012, this._nextShortAt);
      if (t > now + 0.09) t = now + 0.022; // 极限手速下允许略微叠音，但不堆队列
      this._nextShortAt = t + 0.056;
      this._scheduleLine(line, t, {
        pitch: clamp((Number(pitch) || 1) * rand(0.97, 1.035), 0.68, 1.65),
        gain: (Number(gain) || 1) * 0.94,
        pan,
        short: true
      });
    }

    /**
     * 完整台词。返回 false 表示上一句还没说完（这次跳过）；
     * 静音或尚未初始化时返回 true，由游戏侧继续展示漫画气泡。
     */
    longVoice(id, opts) {
      const line = LONGS[id];
      if (!line) return false;
      const options = opts || {};
      if (!this._ok() || this.muted) return true;
      const now = this.ctx.currentTime;
      if (this._longBusyUntil > now + 0.05) return false;
      const t = now + 0.022;
      const dur = this._scheduleLine(line, t, {
        pitch: clamp(Number(options.pitch) || 1, 0.72, 1.55),
        gain: clamp(Number(options.gain) || 1, 0.5, 1.25) * 1.04,
        pan: options.pan
      });
      this._longBusyUntil = t + dur * 0.84;
      this.stats.longs++;
      return true;
    }

    longDuration(id) {
      const line = LONGS[id];
      if (!line) return 0.6;
      let total = 0;
      for (let i = 0; i < line.syl.length; i++) {
        total += line.syl[i].d + (line.syl[i].gap === undefined ? 0.012 : line.syl[i].gap);
      }
      return total;
    }

    _automate(param, values, t, dur, mode) {
      if (!values || !values.length) return;
      param.setValueAtTime(Math.max(0.0001, values[0]), t);
      if (values.length === 1) return;
      const seg = dur / (values.length - 1);
      for (let i = 1; i < values.length; i++) {
        const v = Math.max(0.0001, values[i]);
        if (mode === 'lin') param.linearRampToValueAtTime(v, t + seg * i);
        else param.exponentialRampToValueAtTime(v, t + seg * i);
      }
    }

    _scheduleLine(line, when, opts) {
      const lineGain = (opts.gain === undefined ? 1 : opts.gain) * (line.gain === undefined ? 1 : line.gain);
      let t = when;
      for (let i = 0; i < line.syl.length; i++) {
        const syl = line.syl[i];
        this._scheduleSyllable(syl, t, opts.pitch || 1, lineGain, opts.pan || 0);
        t += syl.d + (syl.gap === undefined ? 0.012 : syl.gap);
      }
      return t - when;
    }

    _scheduleSyllable(syl, t, pitch, lineGain, pan) {
      const c = this.ctx;
      const out = this._out(pan);
      const dur = syl.d;
      const f0 = syl.f0.map((v) => v * pitch);
      const amp = (syl.amp === undefined ? 1 : syl.amp) * lineGain * this._voiceGain;
      const release = Math.min(0.055, dur * 0.4);
      const attack = Math.min(0.018, dur * 0.25);

      const osc = c.createOscillator();
      osc.type = syl.wave || 'sawtooth';
      this._automate(osc.frequency, f0, t, dur, 'exp');

      const bus = c.createGain();
      bus.gain.value = 1;

      const va = VOWELS[syl.v[0]] || VOWELS.a;
      const vb = VOWELS[syl.v[syl.v.length - 1]] || VOWELS.a;
      const qs = [5.6, 8.2, 9.6];
      const levels = [1.0, 0.66, 0.34];
      for (let j = 0; j < 3; j++) {
        const f = c.createBiquadFilter();
        f.type = 'bandpass';
        f.Q.value = qs[j];
        f.frequency.setValueAtTime(va[j], t);
        f.frequency.exponentialRampToValueAtTime(Math.max(120, vb[j]), t + dur);
        const fg = c.createGain();
        fg.gain.value = levels[j];
        osc.connect(f);
        f.connect(fg);
        fg.connect(bus);
      }

      // 一点低频胸腔厚度
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320;
      lp.Q.value = 0.7;
      const dg = c.createGain();
      dg.gain.value = 0.17;
      osc.connect(lp);
      lp.connect(dg);
      dg.connect(bus);

      // 鼻子/口腔的一点“贱兮兮”的共振峰
      const twang = c.createBiquadFilter();
      twang.type = 'peaking';
      twang.frequency.value = 1180;
      twang.Q.value = 0.85;
      twang.gain.value = 4.0;

      const env = c.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(amp, t + attack);
      env.gain.setValueAtTime(amp, Math.max(t + attack, t + dur - release));
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      bus.connect(env);
      env.connect(twang);
      twang.connect(out);

      // 元音之间的颤音，让“～”真的拐起来
      if (syl.vib) {
        const lfo = c.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = syl.vibRate || 5.7;
        const lg = c.createGain();
        const mean = f0.reduce((a, b) => a + b, 0) / f0.length;
        lg.gain.value = mean * syl.vib;
        lfo.connect(lg);
        lg.connect(osc.frequency);
        lfo.start(t);
        lfo.stop(t + dur + 0.03);
      }

      // 辅音：一小截带通噪声，让“就 / 这 / 别 / 吃”更有咬字感
      if (syl.noise) {
        const n = syl.noise;
        const nSrc = this._noise();
        const nF = c.createBiquadFilter();
        nF.type = n.type || 'bandpass';
        nF.frequency.value = n.f || 2400;
        nF.Q.value = n.q === undefined ? 1 : n.q;
        const nG = c.createGain();
        nG.gain.value = n.g === undefined ? 0.18 : n.g;
        nSrc.connect(nF);
        nF.connect(nG);
        nG.connect(bus);
        const nd = Math.max(0.012, n.d || 0.032);
        nSrc.start(t + (n.at || 0) * dur, rand(0, 0.5), nd);
      }

      osc.start(t);
      osc.stop(t + dur + 0.035);
    }

    _tone(freq, t, dur, type, gain, pan) {
      const c = this.ctx;
      const out = this._out(pan || 0);
      const o = c.createOscillator();
      o.type = type || 'triangle';
      o.frequency.value = freq;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain || 0.18, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + dur + 0.04);
    }

    /** 突破 9,000 / 10,000 分解锁时的短促上行提示音。 */
    unlockChime(steps) {
      if (!this._ok() || this.muted) return;
      this.stats.chimes++;
      const t = this.ctx.currentTime + 0.025;
      const notes = steps > 1 ? [659.25, 783.99, 987.77, 1318.51] : [783.99, 1046.5, 1318.51];
      for (let i = 0; i < notes.length; i++) {
        const when = t + i * 0.085;
        this._tone(notes[i], when, 0.24, 'triangle', 0.125, 0);
        this._tone(notes[i] * 2, when, 0.14, 'sine', 0.035, 0);
      }
    }

    /** 时间到的小旋律：短短四个上行音，热闹但不抢戏。 */
    endJingle() {
      if (!this._ok() || this.muted) return;
      this.stats.ends++;
      const t = this.ctx.currentTime + 0.04;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < notes.length; i++) {
        const when = t + i * 0.11;
        const last = i === notes.length - 1;
        this._tone(notes[i], when, last ? 0.42 : 0.17, 'triangle', last ? 0.22 : 0.16, 0);
        this._tone(notes[i] * 2, when, last ? 0.28 : 0.1, 'sine', 0.055, 0);
      }
      // 结尾一声小铃
      const c = this.ctx;
      const sh = this._noise();
      const hp = c.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6200;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t + 0.33);
      g.gain.linearRampToValueAtTime(0.055, t + 0.345);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
      sh.connect(hp);
      hp.connect(g);
      g.connect(this.masterInput);
      sh.start(t + 0.33, 0.15, 0.34);
    }
  }

  JTAudio.LINES = { shorts: SHORTS, longs: LONGS };
  window.JTAudio = JTAudio;
})();
