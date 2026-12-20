/**
 * audio.js
 * Android-Chrome-safe Web Speech API (SpeechSynthesis),
 * Web Audio API cheerful sound effects, and lightweight Confetti engine.
 */

const AudioEngine = (() => {
  let audioCtx = null;
  let muted = false;
  let preferredVoice = null;
  let activeUtterance = null; // Prevent Android Chrome GC cutting speech short
  let speakTimer = null;
  let currentRate = 0.6;
  let onSpeakingChange = null;

  function ensureAudioContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        audioCtx = new Ctx();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function pickEnglishVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;

    const enVoices = voices.filter((v) => /^en(-|_)/i.test(v.lang));
    if (!enVoices.length) return voices[0] || null;

    // Prefer clear child-friendly US/GB voices on Android Chrome, iOS, and Desktop
    const priorityMatchers = [
      (v) => /google us english/i.test(v.name),
      (v) => /en[-_]US/i.test(v.lang) && /female|samantha|aria|jenny|zira|natural|google/i.test(v.name),
      (v) => /en[-_]US/i.test(v.lang) && v.localService,
      (v) => /en[-_]US/i.test(v.lang),
      (v) => /en[-_]GB/i.test(v.lang),
      () => true
    ];

    for (const matcher of priorityMatchers) {
      const found = enVoices.find(matcher);
      if (found) return found;
    }
    return enVoices[0];
  }

  function initVoices() {
    if (!('speechSynthesis' in window)) return;
    preferredVoice = pickEnglishVoice();
    window.speechSynthesis.onvoiceschanged = () => {
      preferredVoice = pickEnglishVoice();
    };
  }

  // Unlock audio & warm up TTS on first user interaction (essential for Android Chrome)
  function unlock() {
    ensureAudioContext();
    if ('speechSynthesis' in window && !preferredVoice) {
      preferredVoice = pickEnglishVoice();
    }
  }

  function setRate(rate) {
    currentRate = Number(rate) || 0.75;
  }

  function getRate() {
    return currentRate;
  }

  function setMuted(isMuted) {
    muted = Boolean(isMuted);
    if (muted && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  function isMuted() {
    return muted;
  }

  function setSpeakingListener(cb) {
    onSpeakingChange = cb;
  }

  function notifySpeaking(state) {
    if (typeof onSpeakingChange === 'function') {
      onSpeakingChange(state);
    }
  }

  function stopSpeech() {
    if (speakTimer) {
      clearTimeout(speakTimer);
      speakTimer = null;
    }
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (_) {}
    }
    activeUtterance = null;
    notifySpeaking(false);
  }

  /**
   * Speak English text smoothly on Android Chrome & all modern browsers.
   * @param {string} text
   * @param {{ rate?: number, pitch?: number, onEnd?: Function }} opts
   */
  function speak(text, opts = {}) {
    if (!text || muted) {
      if (opts.onEnd) opts.onEnd();
      return;
    }
    if (!('speechSynthesis' in window)) {
      if (opts.onEnd) opts.onEnd();
      return;
    }

    stopSpeech();

    const rate = opts.rate !== undefined ? opts.rate : currentRate;
    const pitch = opts.pitch !== undefined ? opts.pitch : 1.05;

    // 45ms delay after cancel() avoids Android Chrome dropping the next utterance
    speakTimer = setTimeout(() => {
      try {
        if (!preferredVoice) {
          preferredVoice = pickEnglishVoice();
        }
        const utter = new SpeechSynthesisUtterance(String(text));
        utter.lang = preferredVoice ? preferredVoice.lang : 'en-US';
        if (preferredVoice) utter.voice = preferredVoice;
        utter.rate = Math.max(0.45, Math.min(1.2, rate));
        utter.pitch = pitch;
        utter.volume = 1.0;

        utter.onstart = () => notifySpeaking(true);
        utter.onend = () => {
          activeUtterance = null;
          notifySpeaking(false);
          if (opts.onEnd) opts.onEnd();
        };
        utter.onerror = () => {
          activeUtterance = null;
          notifySpeaking(false);
          if (opts.onEnd) opts.onEnd();
        };

        activeUtterance = utter;
        window.speechSynthesis.speak(utter);
      } catch (_) {
        notifySpeaking(false);
        if (opts.onEnd) opts.onEnd();
      }
    }, 45);
  }

  function speakSlow(text, opts = {}) {
    speak(text, { ...opts, rate: 0.52, pitch: 1.02 });
  }

  function speakLetter(letter) {
    if (!letter) return;
    speak(letter.toLowerCase(), { rate: 0.72, pitch: 1.12 });
  }

  // --- Synthesized Cheerful Web Audio API Sound Effects ---

  function playTone(freq, duration, type = 'sine', startOffset = 0, peakGain = 0.16) {
    if (muted) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playTap() {
    playTone(540, 0.075, 'triangle', 0, 0.11);
  }

  function playPop() {
    playTone(680, 0.08, 'sine', 0, 0.12);
    playTone(860, 0.07, 'sine', 0.04, 0.09);
  }

  function playCorrect() {
    playTone(523.25, 0.14, 'triangle', 0, 0.17);     // C5
    playTone(659.25, 0.14, 'triangle', 0.09, 0.17);  // E5
    playTone(783.99, 0.24, 'triangle', 0.18, 0.2);   // G5
  }

  function playWrong() {
    // Gentle, encouraging low marimba tone (never harsh)
    playTone(260, 0.14, 'sine', 0, 0.14);
    playTone(215, 0.2, 'sine', 0.11, 0.12);
  }

  function playHint() {
    playTone(740, 0.1, 'sine', 0, 0.11);
    playTone(987.77, 0.18, 'sine', 0.08, 0.12);
  }

  function playStreak(streakCount = 3) {
    const base = [523.25, 587.33, 659.25, 783.99, 1046.5];
    const notes = streakCount >= 5 ? base : base.slice(0, 4);
    notes.forEach((f, i) => {
      playTone(f, 0.14, 'triangle', i * 0.065, 0.16);
    });
  }

  function playWin(stars = 3) {
    const fanfare =
      stars >= 3
        ? [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5]
        : [523.25, 659.25, 783.99, 1046.5];
    const times = [0, 0.1, 0.2, 0.32, 0.48, 0.58];
    fanfare.forEach((f, i) => {
      playTone(f, i === fanfare.length - 1 ? 0.42 : 0.15, 'triangle', times[i], 0.18);
    });
  }

  initVoices();

  return {
    unlock,
    speak,
    speakSlow,
    speakLetter,
    stopSpeech,
    setRate,
    getRate,
    setMuted,
    isMuted,
    setSpeakingListener,
    playTap,
    playPop,
    playCorrect,
    playWrong,
    playHint,
    playStreak,
    playWin
  };
})();

/**
 * Lightweight Confetti & Star Celebration Engine on Canvas
 */
const Confetti = (() => {
  let canvas = null;
  let ctx = null;
  let particles = [];
  let rafId = null;

  const COLORS = ['#FFBA08', '#FF6B4A', '#2B9AF3', '#38B000', '#EF476F', '#2EC4B6'];

  function ensureCanvas() {
    if (!canvas) {
      canvas = document.getElementById('confetti-canvas');
      if (canvas) {
        ctx = canvas.getContext('2d');
      }
    }
    if (canvas) {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    return Boolean(canvas && ctx);
  }

  function burst(count = 42, originY = 0.38) {
    if (!ensureCanvas()) return;
    const cx = canvas.width / 2;
    const cy = canvas.height * originY;

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 8;
      particles.push({
        x: cx + (Math.random() - 0.5) * 90,
        y: cy + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 4.5,
        size: 6 + Math.random() * 7,
        color: COLORS[i % COLORS.length],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.25,
        shape: i % 3 === 0 ? 'star' : i % 3 === 1 ? 'circle' : 'rect',
        alpha: 1,
        life: 65 + Math.random() * 45
      });
    }

    if (!rafId) {
      loop();
    }
  }

  function drawStar(c, x, y, r) {
    c.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * 4 * Math.PI) / 5 - Math.PI / 2;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
    c.fill();
  }

  function loop() {
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    particles = particles.filter((p) => p.life > 0 && p.alpha > 0.02);

    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.22; // gravity
      p.vx *= 0.985;
      p.rot += p.vrot;
      p.life -= 1;
      if (p.life < 22) {
        p.alpha = Math.max(0, p.life / 22);
      }

      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;

      if (p.shape === 'star') {
        drawStar(ctx, 0, 0, p.size);
      } else if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
      }
      ctx.restore();
    }

    if (particles.length > 0) {
      rafId = requestAnimationFrame(loop);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      rafId = null;
    }
  }

  return { burst };
})();
