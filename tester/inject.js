// Injected into every page/frame before the page's own scripts run.
// 1. Fake microphone: getUserMedia({audio}) returns a stream we control, so Python can "speak" WAV/MP3 answers.
// 2. Bot audio tap: copies whatever the page plays (WebRTC tracks, <audio>/<video>, Web Audio graphs) into
//    our own AudioContext, measures loudness and records each bot turn as 16 kHz mono WAV.
(() => {
  if (window.__tester) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const T = {
    version: 2, hooked: [], errors: [], micRequests: 0, pcs: 0,
    threshold: 0.015, level: 0, peak: 0, playing: false, playedAt: 0,
    turnStart: 0, firstVoiceAt: 0, lastVoiceAt: 0, voiceMs: 0, recording: false,
  };
  window.__tester = T;
  const origConnect = AudioNode.prototype.connect;
  let ctx = null, bus = null, analyser = null, micDest = null, proc = null;
  let chunks = [];
  const tapped = new Set();
  const micTrackIds = new Set();
  const keepEls = [];

  function err(where, e) { T.errors.push(where + ': ' + (e && e.message ? e.message : e)); if (T.errors.length > 50) T.errors.shift(); }

  function setup() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
    ctx = new AC();
    bus = ctx.createGain();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    origConnect.call(bus, analyser);
    // Recorder: ScriptProcessor copies samples while a turn is being recorded; its output is silent.
    proc = ctx.createScriptProcessor(4096, 1, 1);
    proc.onaudioprocess = (ev) => {
      if (T.recording) chunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
      ev.outputBuffer.getChannelData(0).fill(0);
    };
    origConnect.call(bus, proc);
    origConnect.call(proc, ctx.destination);
    // Fake mic: a MediaStreamDestination fed with a silent source so the track always carries samples.
    micDest = ctx.createMediaStreamDestination();
    const silent = ctx.createConstantSource();
    const g = ctx.createGain(); g.gain.value = 0;
    origConnect.call(silent, g); origConnect.call(g, micDest); silent.start();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    setInterval(tick, 40);
    return ctx;
  }

  const buf = new Float32Array(2048);
  function tick() {
    analyser.getFloatTimeDomainData(buf);
    let s = 0;
    for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    const rms = Math.sqrt(s / buf.length);
    T.level = rms;
    const now = Date.now();
    // Ignore sound while we are speaking (in case the page loops the mic back to its output).
    if (T.playing || now - T.playedAt < 150) return;
    if (rms > T.peak) T.peak = rms;
    if (rms > T.threshold) {
      if (!T.firstVoiceAt) T.firstVoiceAt = now;
      T.lastVoiceAt = now;
      T.voiceMs += 40;
    }
  }

  function tapStream(stream, how) {
    try {
      setup();
      for (const tr of stream.getAudioTracks()) {
        if (tapped.has(tr.id) || micTrackIds.has(tr.id)) continue;
        tapped.add(tr.id);
        const ms = new MediaStream([tr]);
        origConnect.call(ctx.createMediaStreamSource(ms), bus);
        if (how === 'rtc') {
          // Chrome only pulls remote WebRTC audio into Web Audio if a media element also consumes it.
          const a = new Audio(); a.muted = true; a.__vbtOwn = true;
          descSrcObject.set.call(a, ms); a.play().catch(() => {}); keepEls.push(a);
        }
        T.hooked.push(how);
      }
    } catch (e) { err('tap ' + how, e); }
  }

  // --- getUserMedia -> fake mic
  try {
    const md = navigator.mediaDevices;
    if (md && md.getUserMedia) {
      const orig = md.getUserMedia.bind(md);
      md.getUserMedia = async function (c) {
        if (c && c.audio) {
          setup();
          T.micRequests++;
          const tr = micDest.stream.getAudioTracks()[0].clone();
          micTrackIds.add(tr.id);
          const s = new MediaStream([tr]);
          if (c.video) { try { (await orig({ video: c.video })).getVideoTracks().forEach((v) => s.addTrack(v)); } catch (e) { err('video', e); } }
          return s;
        }
        return orig(c);
      };
    }
  } catch (e) { err('gum', e); }

  // --- WebRTC remote tracks
  try {
    const RPC = window.RTCPeerConnection;
    if (RPC) {
      const P = function (...a) {
        const pc = new RPC(...a);
        T.pcs++;
        pc.addEventListener('track', (e) => { if (e.track.kind === 'audio') tapStream(e.streams[0] || new MediaStream([e.track]), 'rtc'); });
        return pc;
      };
      P.prototype = RPC.prototype;
      Object.setPrototypeOf(P, RPC);
      window.RTCPeerConnection = P;
      window.webkitRTCPeerConnection = P;
    }
  } catch (e) { err('rtc', e); }

  // --- <audio>/<video> with srcObject
  const descSrcObject = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'srcObject');
  try {
    Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', {
      configurable: true, enumerable: true,
      get() { return descSrcObject.get.call(this); },
      set(v) {
        descSrcObject.set.call(this, v);
        try { if (!this.__vbtOwn && v && v.getAudioTracks && v.getAudioTracks().length) tapStream(v, 'el'); } catch (e) { err('srcObject', e); }
      },
    });
  } catch (e) { err('srcObject def', e); }

  // --- <audio src=...>.play()
  try {
    const origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const p = origPlay.apply(this, arguments);
      try {
        const el = this;
        if (!el.__vbtOwn && !el.__vbtCap && !descSrcObject.get.call(el) && el.captureStream) {
          el.__vbtCap = true;
          const doTap = () => {
            try {
              const s = el.captureStream();
              tapStream(s, 'media');
              s.addEventListener('addtrack', () => tapStream(s, 'media'));
            } catch (e) { err('capture', e); }
          };
          if (el.readyState >= 1) doTap(); else el.addEventListener('loadedmetadata', doTap, { once: true });
        }
      } catch (e) { err('play', e); }
      return p;
    };
  } catch (e) { err('play def', e); }

  // --- Web Audio graphs that end in the page's own speakers
  try {
    const ctxTaps = new WeakMap();
    AudioNode.prototype.connect = function (dest, ...rest) {
      const r = origConnect.call(this, dest, ...rest);
      try {
        if (dest instanceof AudioDestinationNode && this.context !== ctx) {
          let t = ctxTaps.get(this.context);
          if (!t) { t = this.context.createMediaStreamDestination(); ctxTaps.set(this.context, t); tapStream(t.stream, 'webaudio'); }
          origConnect.call(this, t);
        }
      } catch (e) { err('connect', e); }
      return r;
    };
  } catch (e) { err('connect def', e); }

  // --- API used by Python
  T.setThreshold = (v) => { T.threshold = v; };
  T.init = () => { setup(); return ctx.state; };

  T.playAnswer = async (b64) => {
    setup();
    const bin = atob(b64);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const audio = await ctx.decodeAudioData(u.buffer);
    return await new Promise((res) => {
      const s = ctx.createBufferSource();
      s.buffer = audio;
      origConnect.call(s, micDest);
      T.playing = true;
      s.onended = () => { T.playing = false; T.playedAt = Date.now(); res(audio.duration); };
      s.start();
    });
  };

  T.beginTurn = () => {
    setup();
    chunks = [];
    T.turnStart = Date.now(); T.firstVoiceAt = 0; T.lastVoiceAt = 0; T.voiceMs = 0; T.peak = 0;
    T.recording = true;
    return T.turnStart;
  };

  function encodeWav(parts, inRate) {
    const outRate = 16000;
    let len = 0; for (const c of parts) len += c.length;
    const all = new Float32Array(len);
    let o = 0; for (const c of parts) { all.set(c, o); o += c.length; }
    const ratio = inRate / outRate;
    const n = Math.floor(len / ratio);
    const out = new ArrayBuffer(44 + n * 2);
    const dv = new DataView(out);
    const w = (off, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(off + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, outRate, true); dv.setUint32(28, outRate * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
      const st = Math.floor(i * ratio), en = Math.min(len, Math.floor((i + 1) * ratio));
      let s = 0; for (let j = st; j < en; j++) s += all[j];
      const v = Math.max(-1, Math.min(1, s / Math.max(1, en - st)));
      dv.setInt16(44 + i * 2, v * 0x7fff, true);
    }
    return new Uint8Array(out);
  }

  T.endTurn = () => {
    T.recording = false;
    const parts = chunks; chunks = [];
    if (!ctx || !parts.length) return { b64: '', voiceMs: T.voiceMs, peak: T.peak };
    const b = encodeWav(parts, ctx.sampleRate);
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return { b64: btoa(s), voiceMs: T.voiceMs, peak: T.peak, seconds: (b.length - 44) / 32000 };
  };

  T.state = () => ({
    now: Date.now(), turnStart: T.turnStart, firstVoiceAt: T.firstVoiceAt, lastVoiceAt: T.lastVoiceAt,
    voiceMs: T.voiceMs, level: T.level, peak: T.peak, playing: T.playing, hooked: T.hooked.slice(),
    micRequests: T.micRequests, pcs: T.pcs, errors: T.errors.slice(-5), ctxState: ctx ? ctx.state : 'none',
  });
})();
