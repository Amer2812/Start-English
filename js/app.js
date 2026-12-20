/**
 * app.js
 * Core interactive learning engine for نجوم الإنجليزية (Star English PWA)
 */

(() => {
  'use strict';

  // --- Global App State ---
  let baseData = { categories: [], words: [] };
  let currentView = 'profiles';
  let selectedCategoryId = null;
  let selectedLevel = 1; // 1, 2, or 3
  let deferredInstallPrompt = null;

  // Profile form state
  let formAvatar = AVATARS[0];
  let formAgeLevel = 1;

  // Flashcards state
  let fcWords = [];
  let fcIndex = 0;

  // Game Arena state
  let game = null;
  let timerInterval = null;
  let gameTimeouts = [];

  // Parent Dashboard state
  let parentUnlocked = false;
  let gateExpected = 42;
  let parentSelectedChildId = null;

  // --- DOM Helpers ---
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  let toastTimer = null;
  function showToast(msg, ms = 2400) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
  }

  function getAllWords() {
    return [...baseData.words, ...StorageManager.getCustomWords()];
  }

  function getWordsFor(categoryId, level) {
    const all = getAllWords();
    let list = all.filter((w) => (!categoryId || w.category === categoryId) && w.level === level);
    if (!list.length && categoryId) {
      list = all.filter((w) => w.category === categoryId);
    }
    return list;
  }

  function getCategoryById(catId) {
    return baseData.categories.find((c) => c.id === catId) || baseData.categories[0];
  }

  // --- View Router ---
  function showView(name) {
    clearGameTimer();
    AudioEngine.stopSpeech();
    currentView = name;

    $$('.view').forEach((v) => v.classList.add('hidden'));
    const target = $(`#view-${name}`);
    if (target) target.classList.remove('hidden');

    const header = $('#app-header');
    const profile = StorageManager.getActiveProfile();
    if (name === 'profiles' || !profile) {
      header.classList.add('hidden');
    } else {
      header.classList.remove('hidden');
      updateHeader();
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // --- Header & Audio Speed Controls ---
  const SPEED_STEPS = [
    { rate: 0.6, emoji: '🐢', label: '0.6x' },
    { rate: 0.85, emoji: '🐇', label: '0.85x' },
    { rate: 1.0, emoji: '🚀', label: '1.0x' }
  ];

  function nearestSpeedStep(rate) {
    return SPEED_STEPS.reduce((best, cur) =>
      Math.abs(cur.rate - rate) < Math.abs(best.rate - rate) ? cur : best
    );
  }

  function updateHeader() {
    const profile = StorageManager.getActiveProfile();
    if (!profile) return;

    const lvlCfg = AGE_LEVELS[profile.ageLevel] || AGE_LEVELS[1];
    $('#header-avatar').textContent = profile.avatar;
    $('#header-name').textContent = profile.name;
    $('#header-level').textContent = lvlCfg.nameAr;
    $('#header-stars').textContent = profile.stars;

    const step = nearestSpeedStep(profile.speechRate || lvlCfg.defaultRate);
    AudioEngine.setRate(step.rate);
    $('#speed-emoji').textContent = step.emoji;
    $('#speed-label').textContent = step.label;

    const muted = AudioEngine.isMuted();
    $('#btn-sound-toggle').textContent = muted ? '🔇' : '🔊';
  }

  function cycleSpeechSpeed() {
    const profile = StorageManager.getActiveProfile();
    if (!profile) return;
    const cur = nearestSpeedStep(profile.speechRate || 0.6);
    const nextIdx = (SPEED_STEPS.indexOf(cur) + 1) % SPEED_STEPS.length;
    const next = SPEED_STEPS[nextIdx];
    StorageManager.updateProfile(profile.id, { speechRate: next.rate });
    AudioEngine.setRate(next.rate);
    AudioEngine.playTap();
    updateHeader();
    showToast(`سرعة النطق: ${next.emoji} ${next.label}`);
  }

  // =========================================================================
  // VIEW 1: PROFILES & WELCOME
  // =========================================================================
  function renderProfilesView(autoShowFormIfEmpty = true) {
    showView('profiles');
    const profiles = StorageManager.getProfiles();
    const listWrap = $('#profiles-list-wrap');
    const grid = $('#profiles-grid');
    const form = $('#create-profile-form');

    if (profiles.length > 0) {
      listWrap.classList.remove('hidden');
      grid.innerHTML = profiles
        .map((p) => {
          const lvl = AGE_LEVELS[p.ageLevel] || AGE_LEVELS[1];
          return `
            <button class="profile-card" data-profile-id="${escapeHtml(p.id)}" type="button">
              <span class="profile-card-avatar">${escapeHtml(p.avatar)}</span>
              <span class="profile-card-name">${escapeHtml(p.name)}</span>
              <span class="profile-card-badge">${lvl.shortBadge}</span>
              <div class="profile-card-stars">⭐ <span class="en-text">${p.stars}</span></div>
            </button>
          `;
        })
        .join('');

      grid.querySelectorAll('.profile-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          AudioEngine.unlock();
          AudioEngine.playPop();
          const p = StorageManager.setActiveProfile(btn.dataset.profileId);
          if (p) {
            selectedLevel = p.ageLevel;
            AudioEngine.setRate(p.speechRate || AGE_LEVELS[p.ageLevel].defaultRate);
            renderHomeView();
          }
        });
      });

      form.classList.add('hidden');
    } else {
      listWrap.classList.add('hidden');
      if (autoShowFormIfEmpty) {
        openCreateProfileForm();
      }
    }
  }

  function openCreateProfileForm() {
    const form = $('#create-profile-form');
    form.classList.remove('hidden');
    $('#input-child-name').value = '';
    formAvatar = AVATARS[Math.floor(Math.random() * 6)];
    formAgeLevel = 1;
    renderProfileFormPickers();
    $('#input-child-name').focus();
  }

  function renderProfileFormPickers() {
    const avatarWrap = $('#avatar-picker');
    avatarWrap.innerHTML = AVATARS.map(
      (av) => `
      <button type="button" class="avatar-opt ${av === formAvatar ? 'selected' : ''}" data-avatar="${av}" aria-pressed="${av === formAvatar}">
        ${av}
      </button>
    `
    ).join('');

    avatarWrap.querySelectorAll('.avatar-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        AudioEngine.playTap();
        formAvatar = btn.dataset.avatar;
        renderProfileFormPickers();
      });
    });

    const ageWrap = $('#age-level-picker');
    ageWrap.innerHTML = [1, 2, 3]
      .map((lvlId) => {
        const cfg = AGE_LEVELS[lvlId];
        return `
          <button type="button" class="age-opt ${lvlId === formAgeLevel ? 'selected' : ''}" data-level="${lvlId}" aria-pressed="${lvlId === formAgeLevel}">
            <div class="age-opt-head">
              <span>${cfg.shortBadge} — ${cfg.gradeAr}</span>
              <span>${lvlId === formAgeLevel ? '✅' : '⭕'}</span>
            </div>
            <div class="age-opt-desc">${cfg.descAr}</div>
          </button>
        `;
      })
      .join('');

    ageWrap.querySelectorAll('.age-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        AudioEngine.playTap();
        formAgeLevel = Number(btn.dataset.level);
        renderProfileFormPickers();
      });
    });
  }

  // =========================================================================
  // VIEW 2: HOME HUB
  // =========================================================================
  function renderHomeView() {
    const profile = StorageManager.getActiveProfile();
    if (!profile) {
      renderProfilesView();
      return;
    }

    showView('home');
    const allWords = getAllWords();
    const masteredIds = StorageManager.getMasteredWordIds(profile);
    const lvlCfg = AGE_LEVELS[selectedLevel] || AGE_LEVELS[profile.ageLevel];

    $('#home-greeting-badge').textContent = `أهلاً يا ${profile.name}! ${profile.avatar}`;
    $('#home-mastered-count').textContent = masteredIds.length;
    $('#home-best-streak').textContent = profile.bestStreak;
    $('#total-words-badge').textContent = `${allWords.length} كلمة وجملة`;
    $('#active-level-desc').textContent = lvlCfg.gradeAr;

    // Level segmented tabs
    const tabsWrap = $('#home-level-tabs');
    tabsWrap.innerHTML = [1, 2, 3]
      .map((id) => {
        const c = AGE_LEVELS[id];
        return `<button class="seg-tab ${id === selectedLevel ? 'active' : ''}" data-level="${id}" type="button">${c.shortBadge}</button>`;
      })
      .join('');

    tabsWrap.querySelectorAll('.seg-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        AudioEngine.playTap();
        selectedLevel = Number(btn.dataset.level);
        StorageManager.updateProfile(profile.id, {
          ageLevel: selectedLevel,
          speechRate: AGE_LEVELS[selectedLevel].defaultRate
        });
        updateHeader();
        renderHomeView();
      });
    });

    // 8 Category Cards
    const grid = $('#categories-grid');
    grid.innerHTML = baseData.categories
      .map((cat) => {
        const stats = StorageManager.getCategoryStats(profile, cat.id, allWords);
        const levelStarKey = `${cat.id}_${selectedLevel}`;
        const stars = profile.categoryStars[levelStarKey] || 0;
        const starStr = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);

        return `
          <button class="cat-card" data-cat-id="${cat.id}" type="button">
            <div class="cat-card-icon" style="background:${cat.bgSoft}; border-bottom: 4px solid ${cat.color};">
              ${cat.icon}
            </div>
            <span class="cat-card-ar">${cat.nameAr}</span>
            <span class="cat-card-en en-text" dir="ltr" lang="en">${cat.nameEn}</span>
            <div class="cat-progress-bar">
              <div class="cat-progress-fill" style="width:${stats.pct}%; background:${cat.color};"></div>
            </div>
            <div class="cat-card-foot">
              <span>${stats.mastered}/${stats.total} متقنة</span>
              <span>${starStr}</span>
            </div>
          </button>
        `;
      })
      .join('');

    grid.querySelectorAll('.cat-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        AudioEngine.unlock();
        AudioEngine.playPop();
        selectedCategoryId = btn.dataset.catId;
        renderCategoryView();
      });
    });
  }

  // =========================================================================
  // VIEW 3: CATEGORY STUDIO
  // =========================================================================
  function renderCategoryView() {
    const profile = StorageManager.getActiveProfile();
    const cat = getCategoryById(selectedCategoryId);
    if (!profile || !cat) {
      renderHomeView();
      return;
    }

    showView('category');
    const allWords = getAllWords();
    const stats = StorageManager.getCategoryStats(profile, cat.id, allWords);

    $('#cat-progress-pill').textContent = `${stats.mastered} / ${stats.total} متقنة`;
    const hero = $('#cat-hero');
    hero.style.background = `linear-gradient(135deg, ${cat.color} 0%, ${cat.colorDark} 100%)`;
    $('#cat-hero-icon').textContent = cat.icon;
    $('#cat-hero-title-ar').textContent = cat.nameAr;
    $('#cat-hero-title-en').textContent = cat.nameEn;

    // Level tabs inside category
    const tabsWrap = $('#cat-level-tabs');
    tabsWrap.innerHTML = [1, 2, 3]
      .map((id) => {
        const c = AGE_LEVELS[id];
        return `<button class="seg-tab ${id === selectedLevel ? 'active' : ''}" data-level="${id}" type="button">${c.shortBadge}</button>`;
      })
      .join('');

    tabsWrap.querySelectorAll('.seg-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        AudioEngine.playTap();
        selectedLevel = Number(btn.dataset.level);
        renderCategoryView();
      });
    });

    // Stars for Star Challenge in this category + level
    const starKey = `${cat.id}_${selectedLevel}`;
    const earned = profile.categoryStars[starKey] || 0;
    $('#cat-challenge-stars').textContent = '⭐'.repeat(earned) + '☆'.repeat(3 - earned);

    // Word preview strip
    const levelWords = getWordsFor(cat.id, selectedLevel);
    const strip = $('#cat-words-strip');
    strip.innerHTML = levelWords
      .map((w) => {
        const isMastered = Boolean(profile.masteredWords[w.id]?.mastered);
        return `
          <button class="word-preview-chip ${isMastered ? 'mastered' : ''}" data-word-id="${escapeHtml(w.id)}" type="button">
            ${isMastered ? '<span class="wpc-check">✅</span>' : ''}
            <span class="wpc-emoji">${escapeHtml(w.emoji)}</span>
            <span class="wpc-en en-text" dir="ltr" lang="en">${escapeHtml(w.en)}</span>
            <span class="wpc-ar">${escapeHtml(w.ar)}</span>
          </button>
        `;
      })
      .join('');

    strip.querySelectorAll('.word-preview-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const w = levelWords.find((x) => x.id === chip.dataset.wordId);
        if (w) {
          AudioEngine.unlock();
          AudioEngine.playTap();
          AudioEngine.speak(w.en);
        }
      });
    });
  }

  // =========================================================================
  // VIEW 4: FLASHCARDS (MEANING + PRONUNCIATION + LETTERS + SENTENCE)
  // =========================================================================
  function startFlashcards(categoryId, level) {
    fcWords = getWordsFor(categoryId, level);
    if (!fcWords.length) {
      showToast('لا توجد كلمات في هذا المستوى بعد!');
      return;
    }
    fcIndex = 0;
    showView('flashcards');
    renderFlashcard(true);
  }

  function renderFlashcard(autoSpeak = false) {
    const w = fcWords[fcIndex];
    const profile = StorageManager.getActiveProfile();
    if (!w) return;

    StorageManager.recordFlashcardPractice(w.id);

    $('#fc-counter').textContent = `${fcIndex + 1} / ${fcWords.length}`;
    $('#fc-level-badge').textContent = AGE_LEVELS[w.level]?.shortBadge || `المستوى ${w.level}`;

    const isMastered = Boolean(profile?.masteredWords[w.id]?.mastered);
    $('#fc-mastered-badge').classList.toggle('hidden', !isMastered);

    $('#fc-emoji').textContent = w.emoji;
    $('#fc-ar').textContent = w.ar;
    $('#fc-sent-emoji').textContent = w.sentenceEmoji || w.emoji;
    $('#fc-sent-en').textContent = w.sentence;
    $('#fc-sent-ar').textContent = w.sentenceAr;

    // Interactive tappable letters
    const lettersBox = $('#fc-word-letters');
    lettersBox.innerHTML = Array.from(w.en)
      .map(
        (ch, i) =>
          `<button class="fc-letter-btn" data-ch="${escapeHtml(ch)}" data-idx="${i}" type="button">${escapeHtml(ch)}</button>`
      )
      .join('');

    lettersBox.querySelectorAll('.fc-letter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        AudioEngine.unlock();
        AudioEngine.playTap();
        AudioEngine.speakLetter(btn.dataset.ch);
      });
    });

    $('#btn-fc-prev').disabled = fcIndex === 0;
    $('#btn-fc-next').textContent = fcIndex === fcWords.length - 1 ? 'أنهيت الكلمات 🎉' : 'التالي ←';

    if (autoSpeak) {
      AudioEngine.speak(w.en);
    }
  }

  // =========================================================================
  // VIEW 5: GAME ARENA (LISTENING, SPELLING, SENTENCE, STAR CHALLENGE)
  // =========================================================================
  function clearGameTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (gameTimeouts.length) {
      gameTimeouts.forEach((id) => clearTimeout(id));
      gameTimeouts = [];
    }
  }

  function scheduleGameTimeout(fn, ms) {
    const id = setTimeout(() => {
      gameTimeouts = gameTimeouts.filter((t) => t !== id);
      fn();
    }, ms);
    gameTimeouts.push(id);
    return id;
  }

  /**
   * Launch any game mode: 'listening' | 'spelling' | 'sentence' | 'challenge'
   */
  function startGame(mode, categoryId, level, opts = {}) {
    const lvlCfg = AGE_LEVELS[level] || AGE_LEVELS[1];
    let pool = getWordsFor(categoryId, level);
    if (pool.length < 4) {
      // Supplement gently from all words in same level if custom/small set
      const extra = getWordsFor(null, level).filter((w) => !pool.some((p) => p.id === w.id));
      pool = [...pool, ...shuffle(extra)];
    }

    const questions = buildQuestions(mode, pool, level, opts.spellSubMode || 'unscramble');
    if (!questions.length) {
      showToast('لا توجد كلمات كافية لبدء اللعب.');
      return;
    }

    const useTimer =
      opts.useTimer !== undefined
        ? opts.useTimer
        : mode === 'challenge'
          ? lvlCfg.useTimer
          : false;

    game = {
      mode,
      categoryId,
      level,
      spellSubMode: opts.spellSubMode || 'unscramble',
      useTimer,
      questions,
      index: 0,
      correctCount: 0,
      streak: 0,
      bestStreak: 0,
      locked: false,
      mistakesOnCurrent: 0
    };

    showView('game');
    renderGameSubbar();
    renderCurrentQuestion();
  }

  function buildQuestions(mode, pool, level, spellSubMode) {
    const shuffled = shuffle(pool);

    if (mode === 'listening') {
      return shuffled.slice(0, Math.min(8, shuffled.length)).map((w) => ({
        type: 'listening',
        word: w
      }));
    }

    if (mode === 'spelling') {
      return shuffled.slice(0, Math.min(6, shuffled.length)).map((w) => ({
        type: spellSubMode === 'missing' ? 'missing' : 'unscramble',
        word: w
      }));
    }

    if (mode === 'sentence') {
      return shuffled.slice(0, Math.min(6, shuffled.length)).map((w) => ({
        type: 'sentence',
        word: w
      }));
    }

    // Star Challenge: 10 varied questions!
    const total = 10;
    const expanded = [];
    while (expanded.length < total) {
      expanded.push(...shuffle(pool));
    }
    const pattern = [
      'listening',
      'unscramble',
      'sentence',
      'listening',
      'missing',
      'sentence',
      'listening',
      'unscramble',
      'missing',
      'sentence'
    ];
    return expanded.slice(0, total).map((w, idx) => ({
      type: pattern[idx % pattern.length],
      word: w
    }));
  }

  function renderGameSubbar() {
    const bar = $('#game-subbar');
    if (!game) return;

    const buttons = [];

    if (game.mode === 'spelling') {
      buttons.push(`
        <button class="sub-pill-btn ${game.spellSubMode === 'unscramble' ? 'active' : ''}" data-spell-sub="unscramble" type="button">
          🔤 رتّب الحروف
        </button>
        <button class="sub-pill-btn ${game.spellSubMode === 'missing' ? 'active' : ''}" data-spell-sub="missing" type="button">
          ✏️ أكمل الحرف الناقص
        </button>
      `);
    }

    if (game.mode === 'listening' || game.mode === 'challenge') {
      buttons.push(`
        <button class="sub-pill-btn ${game.useTimer ? 'active' : ''}" id="btn-toggle-timer" type="button">
          ⏱️ المؤقّت: ${game.useTimer ? 'مفعّل' : 'إيقاف'}
        </button>
      `);
    }

    if (!buttons.length) {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      return;
    }

    bar.classList.remove('hidden');
    bar.innerHTML = buttons.join('');

    bar.querySelectorAll('[data-spell-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        AudioEngine.playTap();
        const sub = btn.dataset.spellSub;
        startGame('spelling', game.categoryId, game.level, { spellSubMode: sub });
      });
    });

    const timerBtn = $('#btn-toggle-timer');
    if (timerBtn) {
      timerBtn.addEventListener('click', () => {
        AudioEngine.playTap();
        game.useTimer = !game.useTimer;
        renderGameSubbar();
        setupQuestionTimer();
      });
    }
  }

  function updateGameHud() {
    if (!game) return;
    const total = game.questions.length;
    const pct = Math.round((game.index / total) * 100);
    $('#game-progress-fill').style.width = `${pct}%`;
    $('#game-progress-text').textContent = `${Math.min(game.index + 1, total)} / ${total}`;
    $('#game-streak-num').textContent = game.streak;

    const streakPill = $('#game-streak-pill');
    streakPill.classList.toggle('hot', game.streak >= 3);
  }

  function setupQuestionTimer() {
    clearGameTimer();
    const row = $('#game-timer-row');
    if (!game || !game.useTimer) {
      row.classList.add('hidden');
      return;
    }

    const q = game.questions[game.index];
    const baseSec = q.type === 'listening' ? 15 : 26;
    let remaining = baseSec;

    row.classList.remove('hidden');
    const fill = $('#game-timer-fill');
    const secEl = $('#game-timer-sec');

    function paint() {
      const pct = Math.max(0, (remaining / baseSec) * 100);
      fill.style.width = `${pct}%`;
      fill.classList.toggle('warn', remaining <= 5);
      secEl.textContent = `${remaining}s`;
    }

    paint();
    timerInterval = setInterval(() => {
      if (!game || game.locked) return;
      remaining -= 1;
      paint();
      if (remaining <= 0) {
        clearGameTimer();
        handleTimeUp(q);
      }
    }, 1000);
  }

  function handleTimeUp(q) {
    if (!game || game.locked) return;
    game.locked = true;
    game.streak = 0;
    StorageManager.recordAnswer(q.word.id, false, 0);
    AudioEngine.playWrong();
    showFeedback(false, `انتهى الوقت! الإجابة هي: ${q.word.en} (${q.word.ar})`);
    AudioEngine.speak(q.type === 'sentence' ? q.word.sentence : q.word.en);
    scheduleGameTimeout(nextQuestion, 1900);
  }

  function showFeedback(isOk, text) {
    const el = $('#game-feedback');
    el.className = `game-feedback ${isOk ? 'ok' : 'bad'}`;
    el.textContent = text;
    el.classList.remove('hidden');
  }

  function hideFeedback() {
    $('#game-feedback').classList.add('hidden');
  }

  function handleQuestionSuccess(word, speakText, message) {
    if (!game || game.locked) return;
    game.locked = true;
    clearGameTimer();

    game.correctCount += 1;
    game.streak += 1;
    if (game.streak > game.bestStreak) {
      game.bestStreak = game.streak;
    }

    const bonusStars = game.streak >= 3 ? 2 : 1;
    StorageManager.recordAnswer(word.id, true, bonusStars);
    StorageManager.recordStreak(game.streak);
    updateHeader();
    updateGameHud();

    if (game.streak >= 3 && game.streak % 2 === 1) {
      AudioEngine.playStreak(game.streak);
      Confetti.burst(34, 0.35);
    } else {
      AudioEngine.playCorrect();
      Confetti.burst(18, 0.45);
    }

    const cheers = ['رائع جداً! 🌟', 'ممتاز يا بطل! 🎉', 'إجابة ذكية! ⭐', 'أحسنت! 🥳'];
    const defaultMsg = cheers[Math.floor(Math.random() * cheers.length)];
    showFeedback(true, message || `${defaultMsg} ${game.streak >= 3 ? `🔥 سلسلة ${game.streak}!` : ''}`);

    if (speakText) {
      scheduleGameTimeout(() => AudioEngine.speak(speakText), 280);
    }

    const delay = speakText && speakText.split(' ').length > 2 ? 2200 : 1450;
    scheduleGameTimeout(nextQuestion, delay);
  }

  function nextQuestion() {
    if (!game) return;
    game.index += 1;
    if (game.index >= game.questions.length) {
      finishGame();
    } else {
      renderCurrentQuestion();
    }
  }

  function finishGame() {
    clearGameTimer();
    const total = game.questions.length;
    const acc = Math.round((game.correctCount / total) * 100);
    const stars = acc >= 85 ? 3 : acc >= 60 ? 2 : 1;

    if (game.categoryId) {
      StorageManager.recordLevelStars(game.categoryId, game.level, stars);
    } else {
      const p = StorageManager.getActiveProfile();
      if (p) StorageManager.updateProfile(p.id, { stars: p.stars + stars * 2 });
    }
    updateHeader();

    showView('result');
    $('#result-stars').textContent = '⭐'.repeat(stars) + '☆'.repeat(3 - stars);
    $('#result-title').textContent =
      stars === 3 ? 'مذهل يا نجم الإنجليزية! 🏆' : stars === 2 ? 'عمل رائع يا بطل! 🌟' : 'محاولة جميلة! استمر 💪';
    $('#result-subtitle').textContent =
      stars === 3
        ? 'أجبت ببراعة وحصلت على 3 نجوم كاملة!'
        : 'كل تمرين يجعلك أقوى في اللغة الإنجليزية!';

    $('#res-score').textContent = `${game.correctCount} / ${total}`;
    $('#res-accuracy').textContent = `${acc}%`;
    $('#res-streak').textContent = `🔥 ${game.bestStreak}`;

    AudioEngine.playWin(stars);
    Confetti.burst(stars === 3 ? 75 : 42, 0.3);
  }

  function renderCurrentQuestion() {
    if (!game) return;
    game.locked = false;
    game.mistakesOnCurrent = 0;
    hideFeedback();
    updateGameHud();

    const q = game.questions[game.index];
    if (q.type === 'listening') {
      renderListeningQuestion(q);
    } else if (q.type === 'unscramble') {
      renderUnscrambleQuestion(q);
    } else if (q.type === 'missing') {
      renderMissingLettersQuestion(q);
    } else if (q.type === 'sentence') {
      renderSentenceQuestion(q);
    }

    setupQuestionTimer();
  }

  // -------------------------------------------------------------------------
  // GAME 1: LISTENING QUIZ (اسمع واختر)
  // -------------------------------------------------------------------------
  function renderListeningQuestion(q) {
    const stage = $('#game-stage');
    const target = q.word;
    const allPool = getAllWords().filter((w) => w.id !== target.id && w.en.toLowerCase() !== target.en.toLowerCase());
    const sameCat = allPool.filter((w) => w.category === target.category);
    const distractors = shuffle(sameCat.length >= 3 ? sameCat : allPool).slice(0, 3);
    const options = shuffle([target, ...distractors]);

    stage.innerHTML = `
      <span class="q-badge">👂 اسمع واختر الصورة الصحيحة</span>
      <div class="big-speaker-wrap">
        <button id="btn-q-speak" class="btn-big-speaker" type="button" aria-label="استمع للكلمة">🔊</button>
        <button id="btn-q-slow" class="btn-slow-circle" type="button" title="نطق بطيء" aria-label="نطق بطيء">🐢</button>
      </div>
      <div class="quiz-options-grid">
        ${options
          .map(
            (opt) => `
          <button class="quiz-opt-card" data-opt-id="${escapeHtml(opt.id)}" type="button">
            <span class="quiz-opt-emoji">${escapeHtml(opt.emoji)}</span>
            <span class="quiz-opt-ar">${escapeHtml(opt.ar)}</span>
          </button>
        `
          )
          .join('')}
      </div>
    `;

    const speakBtn = $('#btn-q-speak');
    AudioEngine.setSpeakingListener((speaking) => {
      if (speakBtn) speakBtn.classList.toggle('speaking', speaking);
    });

    speakBtn.addEventListener('click', () => {
      AudioEngine.unlock();
      AudioEngine.speak(target.en);
    });
    $('#btn-q-slow').addEventListener('click', () => {
      AudioEngine.unlock();
      AudioEngine.speakSlow(target.en);
    });

    // Auto-speak word
    AudioEngine.speak(target.en);

    stage.querySelectorAll('.quiz-opt-card').forEach((card) => {
      card.addEventListener('click', () => {
        if (game.locked) return;
        const chosenId = card.dataset.optId;
        if (chosenId === target.id) {
          card.classList.add('correct');
          handleQuestionSuccess(target, null, `ممتاز! ${target.en} = ${target.ar} ⭐`);
        } else {
          card.classList.add('wrong');
          game.streak = 0;
          game.mistakesOnCurrent += 1;
          StorageManager.recordAnswer(target.id, false, 0);
          updateGameHud();
          AudioEngine.playWrong();
          showFeedback(false, 'حاول مرة أخرى! استمع للكلمة ببطء 🐢');
          scheduleGameTimeout(() => {
            card.classList.remove('wrong');
            AudioEngine.speakSlow(target.en);
          }, 420);
        }
      });
    });
  }

  // -------------------------------------------------------------------------
  // GAME 2A: SPELL IT — UNSCRAMBLE (رتّب الحروف — Tap + Touch Drag-and-Drop)
  // -------------------------------------------------------------------------
  function renderUnscrambleQuestion(q) {
    const stage = $('#game-stage');
    const target = q.word;
    const lvlCfg = AGE_LEVELS[game.level] || AGE_LEVELS[1];
    const targetLetters = Array.from(target.en);
    const tileObjects = shuffle(
      targetLetters.map((ch, idx) => ({ id: `t_${idx}`, ch }))
    );

    // Ensure scrambled order differs from answer when word has > 2 distinct chars
    if (
      targetLetters.length > 2 &&
      tileObjects.map((t) => t.ch).join('') === target.en &&
      new Set(targetLetters).size > 1
    ) {
      [tileObjects[0], tileObjects[1]] = [tileObjects[1], tileObjects[0]];
    }

    const placed = new Array(targetLetters.length).fill(null); // stores tileObject or null
    let hintTileId = null;

    function nextEmptyIndex() {
      return placed.findIndex((x) => x === null);
    }

    function renderBoard() {
      stage.innerHTML = `
        <span class="q-badge">🔤 رتّب الحروف لتكتب الكلمة</span>
        <div class="spell-prompt-box">
          <div class="spell-emoji">${escapeHtml(target.emoji)}</div>
          <div class="spell-ar">${escapeHtml(target.ar)}</div>
          <div class="spell-audio-btns">
            <button id="btn-sp-speak" class="btn btn-sky btn-sm" type="button">🔊 استمع</button>
            <button id="btn-sp-slow" class="btn btn-amber btn-sm" type="button">🐢 بطيء</button>
          </div>
        </div>

        <div class="letter-slots" id="spell-slots">
          ${placed
            .map((tile, i) => {
              const showFirstGhost = !tile && i === 0 && lvlCfg.showFirstLetterHint;
              const isNext = i === nextEmptyIndex();
              return `
                <button
                  type="button"
                  class="letter-slot ${tile ? 'filled' : ''} ${isNext ? 'active-blank' : ''} ${showFirstGhost ? 'hint-ghost' : ''}"
                  data-slot-idx="${i}"
                  aria-label="حرف رقم ${i + 1}"
                >
                  ${tile ? escapeHtml(tile.ch) : showFirstGhost ? escapeHtml(targetLetters[0]) : ''}
                </button>
              `;
            })
            .join('')}
        </div>

        <div class="letter-bank" id="spell-bank">
          ${tileObjects
            .map((t) => {
              const isUsed = placed.some((p) => p && p.id === t.id);
              const isHint = hintTileId === t.id && !isUsed;
              return `
                <button
                  type="button"
                  class="letter-tile ${isUsed ? 'used' : ''} ${isHint ? 'hint-glow' : ''}"
                  data-tile-id="${t.id}"
                >
                  ${escapeHtml(t.ch)}
                </button>
              `;
            })
            .join('')}
        </div>

        <div class="spell-helper-row">
          <button id="btn-sp-hint" class="btn btn-teal btn-sm" type="button">💡 تلميح الحرف التالي</button>
          <button id="btn-sp-clear" class="btn btn-neutral btn-sm" type="button">↩️ مسح</button>
        </div>
      `;

      $('#btn-sp-speak').addEventListener('click', () => AudioEngine.speak(target.en));
      $('#btn-sp-slow').addEventListener('click', () => AudioEngine.speakSlow(target.en));
      $('#btn-sp-hint').addEventListener('click', () => triggerSpellHint());
      $('#btn-sp-clear').addEventListener('click', () => {
        if (game.locked) return;
        AudioEngine.playTap();
        placed.fill(null);
        hintTileId = null;
        renderBoard();
      });

      // Tap filled slot to remove letter
      stage.querySelectorAll('.letter-slot').forEach((slotEl) => {
        slotEl.addEventListener('click', () => {
          if (game.locked) return;
          const idx = Number(slotEl.dataset.slotIdx);
          if (placed[idx]) {
            AudioEngine.playTap();
            placed[idx] = null;
            hintTileId = null;
            renderBoard();
          }
        });
      });

      // Tap OR Touch-Drag tiles to slots
      stage.querySelectorAll('.letter-tile').forEach((tileEl) => {
        attachTapAndDragTile(tileEl, (droppedSlotIdx) => {
          if (game.locked) return;
          const tile = tileObjects.find((x) => x.id === tileEl.dataset.tileId);
          if (!tile || placed.some((p) => p && p.id === tile.id)) return;

          const targetSlot =
            droppedSlotIdx !== null && placed[droppedSlotIdx] === null
              ? droppedSlotIdx
              : nextEmptyIndex();
          if (targetSlot === -1) return;

          AudioEngine.playPop();
          placed[targetSlot] = tile;
          hintTileId = null;
          renderBoard();

          if (nextEmptyIndex() === -1) {
            checkUnscrambleAnswer();
          }
        });
      });
    }

    function triggerSpellHint() {
      if (game.locked) return;
      // Find first slot that is empty OR has wrong letter
      let wrongOrEmptyIdx = placed.findIndex(
        (t, i) => !t || t.ch.toLowerCase() !== targetLetters[i].toLowerCase()
      );
      if (wrongOrEmptyIdx === -1) return;

      // Clear wrong letters from wrongOrEmptyIdx onwards so hint aligns cleanly
      for (let i = wrongOrEmptyIdx; i < placed.length; i++) {
        placed[i] = null;
      }

      const neededChar = targetLetters[wrongOrEmptyIdx].toLowerCase();
      const candidate = tileObjects.find(
        (t) =>
          t.ch.toLowerCase() === neededChar &&
          !placed.some((p) => p && p.id === t.id)
      );
      if (candidate) {
        hintTileId = candidate.id;
        AudioEngine.playHint();
        AudioEngine.speakLetter(candidate.ch);
        renderBoard();
      }
    }

    function checkUnscrambleAnswer() {
      const attempt = placed.map((t) => t.ch).join('');
      if (attempt.toLowerCase() === target.en.toLowerCase()) {
        stage.querySelectorAll('.letter-slot').forEach((s) => s.classList.add('correct'));
        handleQuestionSuccess(target, target.en, `تهجئة ممتازة! ${target.en} 🌟`);
      } else {
        game.mistakesOnCurrent += 1;
        game.streak = 0;
        StorageManager.recordAnswer(target.id, false, 0);
        updateGameHud();
        AudioEngine.playWrong();
        stage.querySelectorAll('.letter-slot').forEach((s) => s.classList.add('wrong'));
        showFeedback(false, 'قريب جداً! جرّب ترتيب الحروف مرة أخرى 💪');

        scheduleGameTimeout(() => {
          if (game.locked) return;
          // Auto-trigger progressive hint after threshold mistakes
          if (game.mistakesOnCurrent >= lvlCfg.autoHintAfter) {
            triggerSpellHint();
            showFeedback(false, '💡 إليك تلميح للحرف التالي باللون الأخضر!');
          } else {
            placed.fill(null);
            renderBoard();
          }
        }, 700);
      }
    }

    renderBoard();
    AudioEngine.speak(target.en);
  }

  /**
   * Unified Tap + Touch/Mouse Drag helper for Android Chrome & Desktop
   */
  function attachTapAndDragTile(tileEl, onPlace) {
    let startX = 0;
    let startY = 0;
    let dragging = false;
    let ghost = null;

    tileEl.addEventListener('pointerdown', (e) => {
      if (tileEl.classList.contains('used')) return;
      startX = e.clientX;
      startY = e.clientY;
      dragging = false;
      tileEl.setPointerCapture(e.pointerId);
    });

    tileEl.addEventListener('pointermove', (e) => {
      if (!tileEl.hasPointerCapture(e.pointerId)) return;
      const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (!dragging && dist > 10) {
        dragging = true;
        ghost = tileEl.cloneNode(true);
        ghost.classList.add('drag-ghost');
        document.body.appendChild(ghost);
      }
      if (dragging && ghost) {
        ghost.style.left = `${e.clientX}px`;
        ghost.style.top = `${e.clientY}px`;
      }
    });

    function cleanup(e) {
      if (tileEl.hasPointerCapture(e.pointerId)) {
        tileEl.releasePointerCapture(e.pointerId);
      }
      if (ghost) {
        ghost.remove();
        ghost = null;
      }
    }

    tileEl.addEventListener('pointerup', (e) => {
      if (!tileEl.hasPointerCapture(e.pointerId)) return;
      const wasDragging = dragging;
      cleanup(e);

      if (!wasDragging) {
        // Quick tap!
        onPlace(null);
      } else {
        // Check if dropped over a letter slot
        const elBelow = document.elementFromPoint(e.clientX, e.clientY);
        const slot = elBelow ? elBelow.closest('.letter-slot') : null;
        if (slot && slot.dataset.slotIdx !== undefined) {
          onPlace(Number(slot.dataset.slotIdx));
        } else {
          onPlace(null);
        }
      }
    });

    tileEl.addEventListener('pointercancel', cleanup);
  }

  // -------------------------------------------------------------------------
  // GAME 2B: SPELL IT — FILL MISSING LETTERS (أكمل الحروف الناقصة)
  // -------------------------------------------------------------------------
  function renderMissingLettersQuestion(q) {
    const stage = $('#game-stage');
    const target = q.word;
    const lvlCfg = AGE_LEVELS[game.level] || AGE_LEVELS[1];
    const chars = Array.from(target.en);

    // Choose 1 or 2 positions to hide (avoid hiding index 0 on Level 1!)
    const blankCount = Math.min(lvlCfg.missingLettersCount, Math.max(1, chars.length - 2));
    const candidateIndices = chars
      .map((_, i) => i)
      .filter((i) => (lvlCfg.showFirstLetterHint ? i > 0 : true));
    const blankIndices = shuffle(candidateIndices).slice(0, blankCount).sort((a, b) => a - b);

    const answers = {}; // idx -> char
    const neededChars = blankIndices.map((i) => chars[i]);
    const alphabet = 'aeiourstnlmdcpbgfhwy';
    const distractorChars = shuffle(
      Array.from(alphabet).filter((c) => !neededChars.map((x) => x.toLowerCase()).includes(c))
    ).slice(0, 4);

    const choices = shuffle(
      [...neededChars, ...distractorChars].map((ch, idx) => ({ id: `m_${idx}`, ch }))
    );

    let hintChoiceId = null;

    function nextBlankIdx() {
      return blankIndices.find((i) => !answers[i]);
    }

    function renderMissingBoard() {
      const activeBlank = nextBlankIdx();
      stage.innerHTML = `
        <span class="q-badge">✏️ أكمل الحرف الناقص</span>
        <div class="spell-prompt-box">
          <div class="spell-emoji">${escapeHtml(target.emoji)}</div>
          <div class="spell-ar">${escapeHtml(target.ar)}</div>
          <div class="spell-audio-btns">
            <button id="btn-ms-speak" class="btn btn-sky btn-sm" type="button">🔊 استمع</button>
            <button id="btn-ms-slow" class="btn btn-amber btn-sm" type="button">🐢 بطيء</button>
          </div>
        </div>

        <div class="letter-slots">
          ${chars
            .map((ch, i) => {
              const isBlank = blankIndices.includes(i);
              if (!isBlank) {
                return `<div class="letter-slot fixed">${escapeHtml(ch)}</div>`;
              }
              const filled = answers[i];
              return `
                <button
                  type="button"
                  class="letter-slot ${filled ? 'filled' : ''} ${i === activeBlank ? 'active-blank' : ''}"
                  data-blank-idx="${i}"
                >
                  ${filled ? escapeHtml(filled.ch) : '?'}
                </button>
              `;
            })
            .join('')}
        </div>

        <div class="letter-bank">
          ${choices
            .map((c) => {
              const isUsed = Object.values(answers).some((a) => a && a.id === c.id);
              const isHint = hintChoiceId === c.id && !isUsed;
              return `
                <button
                  type="button"
                  class="letter-tile ${isUsed ? 'used' : ''} ${isHint ? 'hint-glow' : ''}"
                  data-choice-id="${c.id}"
                >
                  ${escapeHtml(c.ch)}
                </button>
              `;
            })
            .join('')}
        </div>

        <div class="spell-helper-row">
          <button id="btn-ms-hint" class="btn btn-teal btn-sm" type="button">💡 تلميح</button>
        </div>
      `;

      $('#btn-ms-speak').addEventListener('click', () => AudioEngine.speak(target.en));
      $('#btn-ms-slow').addEventListener('click', () => AudioEngine.speakSlow(target.en));
      $('#btn-ms-hint').addEventListener('click', triggerMissingHint);

      stage.querySelectorAll('[data-blank-idx]').forEach((el) => {
        el.addEventListener('click', () => {
          if (game.locked) return;
          const bIdx = Number(el.dataset.blankIdx);
          if (answers[bIdx]) {
            AudioEngine.playTap();
            delete answers[bIdx];
            renderMissingBoard();
          }
        });
      });

      stage.querySelectorAll('[data-choice-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (game.locked) return;
          const bIdx = nextBlankIdx();
          if (bIdx === undefined) return;
          const choice = choices.find((x) => x.id === btn.dataset.choiceId);
          if (!choice) return;

          AudioEngine.playPop();
          answers[bIdx] = choice;
          hintChoiceId = null;
          renderMissingBoard();

          if (nextBlankIdx() === undefined) {
            checkMissingAnswer();
          }
        });
      });
    }

    function triggerMissingHint() {
      if (game.locked) return;
      const bIdx = blankIndices.find(
        (i) => !answers[i] || answers[i].ch.toLowerCase() !== chars[i].toLowerCase()
      );
      if (bIdx === undefined) return;
      delete answers[bIdx];
      const needed = chars[bIdx].toLowerCase();
      const cand = choices.find(
        (c) => c.ch.toLowerCase() === needed && !Object.values(answers).some((a) => a && a.id === c.id)
      );
      if (cand) {
        hintChoiceId = cand.id;
        AudioEngine.playHint();
        AudioEngine.speakLetter(cand.ch);
        renderMissingBoard();
      }
    }

    function checkMissingAnswer() {
      const allRight = blankIndices.every(
        (i) => answers[i] && answers[i].ch.toLowerCase() === chars[i].toLowerCase()
      );
      if (allRight) {
        stage.querySelectorAll('.letter-slot').forEach((s) => s.classList.add('correct'));
        handleQuestionSuccess(target, target.en, `أحسنت! الكلمة هي ${target.en} ⭐`);
      } else {
        game.mistakesOnCurrent += 1;
        game.streak = 0;
        StorageManager.recordAnswer(target.id, false, 0);
        updateGameHud();
        AudioEngine.playWrong();
        stage.querySelectorAll('.letter-slot.filled').forEach((s) => s.classList.add('wrong'));
        showFeedback(false, 'حاول مرة أخرى! استمع للصوت جيداً 👂');

        scheduleGameTimeout(() => {
          if (game.locked) return;
          for (const i of blankIndices) delete answers[i];
          if (game.mistakesOnCurrent >= lvlCfg.autoHintAfter) {
            triggerMissingHint();
          } else {
            renderMissingBoard();
          }
        }, 680);
      }
    }

    renderMissingBoard();
    AudioEngine.speak(target.en);
  }

  // -------------------------------------------------------------------------
  // GAME 3: BUILD A SENTENCE (اصنع جملة)
  // -------------------------------------------------------------------------
  function renderSentenceQuestion(q) {
    const stage = $('#game-stage');
    const target = q.word;
    const lvlCfg = AGE_LEVELS[game.level] || AGE_LEVELS[1];

    // Strip final punctuation from chips so it doesn't give away the last word
    const cleanSentence = target.sentence.replace(/[.!?]+$/, '').trim();
    const correctTokens = cleanSentence.split(/\s+/);
    let bankTokens = shuffle(correctTokens.map((text, idx) => ({ id: `w_${idx}`, text })));

    if (
      correctTokens.length > 1 &&
      bankTokens.map((t) => t.text).join(' ') === correctTokens.join(' ')
    ) {
      [bankTokens[0], bankTokens[1]] = [bankTokens[1], bankTokens[0]];
    }

    const tray = [];
    let hintTokenId = null;

    function renderSentenceBoard() {
      stage.innerHTML = `
        <span class="q-badge">🧩 رتّب الكلمات لتكوين جملة صحيحة</span>
        <div class="sentence-visual-box">
          <div class="sentence-visual-emoji">${escapeHtml(target.sentenceEmoji || target.emoji)}</div>
          <div class="sentence-visual-ar">${escapeHtml(target.sentenceAr)}</div>
        </div>

        <div class="sentence-tray" id="sentence-tray">
          ${
            tray.length === 0
              ? '<span class="sentence-tray-placeholder">اضغط على الكلمات الإنجليزية بالترتيب الصحيح 👇</span>'
              : tray
                  .map(
                    (tok, idx) => `
                  <button class="word-chip-btn placed" data-tray-idx="${idx}" type="button">
                    ${escapeHtml(tok.text)}
                  </button>
                `
                  )
                  .join('')
          }
        </div>

        <div class="word-bank" id="sentence-bank">
          ${bankTokens
            .map((tok) => {
              const isUsed = tray.some((t) => t.id === tok.id);
              const isHint = hintTokenId === tok.id && !isUsed;
              return `
                <button class="word-chip-btn ${isUsed ? 'used' : ''} ${isHint ? 'hint-glow' : ''}" data-tok-id="${tok.id}" type="button">
                  ${escapeHtml(tok.text)}
                </button>
              `;
            })
            .join('')}
        </div>

        <div class="spell-helper-row">
          <button id="btn-sent-listen" class="btn btn-sky btn-sm" type="button">🔊 استمع للجملة</button>
          <button id="btn-sent-hint" class="btn btn-teal btn-sm" type="button">💡 الكلمة التالية</button>
          <button id="btn-sent-clear" class="btn btn-neutral btn-sm" type="button">↩️ مسح</button>
        </div>
      `;

      $('#btn-sent-listen').addEventListener('click', () => AudioEngine.speakSlow(target.sentence));
      $('#btn-sent-hint').addEventListener('click', triggerSentenceHint);
      $('#btn-sent-clear').addEventListener('click', () => {
        if (game.locked) return;
        AudioEngine.playTap();
        tray.length = 0;
        hintTokenId = null;
        renderSentenceBoard();
      });

      // Remove placed word on tap
      stage.querySelectorAll('[data-tray-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (game.locked) return;
          AudioEngine.playTap();
          tray.splice(Number(btn.dataset.trayIdx), 1);
          hintTokenId = null;
          renderSentenceBoard();
        });
      });

      // Add word chip to tray
      stage.querySelectorAll('[data-tok-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (game.locked) return;
          const tok = bankTokens.find((x) => x.id === btn.dataset.tokId);
          if (!tok || tray.some((t) => t.id === tok.id)) return;

          AudioEngine.playPop();
          tray.push(tok);
          hintTokenId = null;
          renderSentenceBoard();

          if (tray.length === correctTokens.length) {
            checkSentenceAnswer();
          }
        });
      });
    }

    function triggerSentenceHint() {
      if (game.locked) return;
      // Keep matching prefix, drop first mismatch
      let mismatchIdx = tray.findIndex(
        (t, i) => t.text.toLowerCase() !== correctTokens[i].toLowerCase()
      );
      if (mismatchIdx !== -1) {
        tray.splice(mismatchIdx);
      }
      const nextPos = tray.length;
      if (nextPos >= correctTokens.length) return;

      const needed = correctTokens[nextPos].toLowerCase();
      const cand = bankTokens.find(
        (t) => t.text.toLowerCase() === needed && !tray.some((x) => x.id === t.id)
      );
      if (cand) {
        hintTokenId = cand.id;
        AudioEngine.playHint();
        AudioEngine.speak(cand.text);
        renderSentenceBoard();
      }
    }

    function checkSentenceAnswer() {
      const built = tray.map((t) => t.text).join(' ').toLowerCase();
      const expected = correctTokens.join(' ').toLowerCase();
      const trayEl = $('#sentence-tray');

      if (built === expected) {
        trayEl.classList.add('correct');
        handleQuestionSuccess(
          target,
          target.sentence,
          `جملة رائعة! "${target.sentence}" 🎉`
        );
      } else {
        game.mistakesOnCurrent += 1;
        game.streak = 0;
        StorageManager.recordAnswer(target.id, false, 0);
        updateGameHud();
        AudioEngine.playWrong();
        trayEl.classList.add('wrong');
        showFeedback(false, 'رتّب الكلمات مرة أخرى! يمكنك الاستماع للجملة 🔊');

        scheduleGameTimeout(() => {
          if (game.locked) return;
          if (game.mistakesOnCurrent >= lvlCfg.autoHintAfter) {
            triggerSentenceHint();
          } else {
            tray.length = 0;
            renderSentenceBoard();
          }
        }, 780);
      }
    }

    renderSentenceBoard();
  }

  // =========================================================================
  // VIEW 7: PARENT DASHBOARD
  // =========================================================================
  function openParentDashboard() {
    showView('parent');
    if (parentUnlocked) {
      $('#parent-gate').classList.add('hidden');
      $('#parent-content').classList.remove('hidden');
      renderParentDashboardContent();
    } else {
      const a = 5 + Math.floor(Math.random() * 5); // 5..9
      const b = 5 + Math.floor(Math.random() * 5); // 5..9
      gateExpected = a * b;
      $('#gate-question').textContent = `${a} × ${b} = ?`;
      $('#gate-answer').value = '';
      $('#gate-error').classList.add('hidden');
      $('#parent-gate').classList.remove('hidden');
      $('#parent-content').classList.add('hidden');
    }
  }

  function renderParentDashboardContent() {
    const profiles = StorageManager.getProfiles();
    const active = StorageManager.getActiveProfile();
    if (!parentSelectedChildId || !profiles.some((p) => p.id === parentSelectedChildId)) {
      parentSelectedChildId = active ? active.id : profiles[0]?.id || null;
    }

    // Populate child selector
    const sel = $('#parent-child-select');
    sel.innerHTML = profiles
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}" ${p.id === parentSelectedChildId ? 'selected' : ''}>${p.avatar} ${escapeHtml(p.name)} (${AGE_LEVELS[p.ageLevel]?.nameAr})</option>`
      )
      .join('');

    // Populate category dropdown in custom word form
    const catSel = $('#cw-cat');
    if (!catSel.options.length) {
      catSel.innerHTML = baseData.categories
        .map((c) => `<option value="${c.id}">${c.icon} ${c.nameAr}</option>`)
        .join('');
    }

    renderParentStats();
    renderCustomWordsList();
    renderParentProfilesList();
  }

  function renderParentStats() {
    const profiles = StorageManager.getProfiles();
    const child = profiles.find((p) => p.id === parentSelectedChildId) || profiles[0];
    if (!child) return;

    const allWords = getAllWords();
    const masteredIds = StorageManager.getMasteredWordIds(child);
    const accuracy = StorageManager.getAccuracy(child);

    $('#p-kpi-mastered').textContent = `${masteredIds.length} / ${allWords.length}`;
    $('#p-kpi-accuracy').textContent = `${accuracy}%`;
    $('#p-kpi-stars').textContent = child.stars;
    $('#p-kpi-streak').textContent = child.bestStreak;

    // Category progress bars
    const barsWrap = $('#parent-cat-bars');
    barsWrap.innerHTML = baseData.categories
      .map((cat) => {
        const st = StorageManager.getCategoryStats(child, cat.id, allWords);
        return `
          <div class="p-bar-row">
            <div class="p-bar-head">
              <span>${cat.icon} ${cat.nameAr}</span>
              <span class="en-text">${st.mastered} / ${st.total} (${st.pct}%)</span>
            </div>
            <div class="p-bar-track">
              <div class="p-bar-fill" style="width:${st.pct}%; background:${cat.color};"></div>
            </div>
          </div>
        `;
      })
      .join('');

    // Mastered words list
    const listEl = $('#parent-mastered-list');
    if (!masteredIds.length) {
      listEl.innerHTML = '<p style="color:var(--ink-muted);margin:0;">لم يُتقن الطفل كلمات بعد — سيظهر هنا كل ما يتقنه بعد الإجابة الصحيحة مرتين!</p>';
    } else {
      const masteredObjs = masteredIds
        .map((id) => allWords.find((w) => w.id === id))
        .filter(Boolean);
      listEl.innerHTML = masteredObjs
        .map(
          (w) =>
            `<span class="p-word-tag">${escapeHtml(w.emoji)} <span class="en-text" dir="ltr">${escapeHtml(w.en)}</span> — ${escapeHtml(w.ar)}</span>`
        )
        .join('');
    }
  }

  function renderCustomWordsList() {
    const custom = StorageManager.getCustomWords();
    $('#custom-words-count').textContent = custom.length;
    const list = $('#custom-words-list');

    if (!custom.length) {
      list.innerHTML = '<p style="color:var(--ink-muted);margin:0;">لا توجد كلمات مخصصة بعد. يمكنك إضافة كلمات المنهج المدرسي من النموذج أعلاه!</p>';
      return;
    }

    list.innerHTML = custom
      .map((w) => {
        const cat = getCategoryById(w.category);
        return `
          <div class="custom-word-item">
            <div class="cwi-main">
              <span class="cwi-emoji">${escapeHtml(w.emoji)}</span>
              <div class="cwi-text">
                <strong><span class="en-text" dir="ltr">${escapeHtml(w.en)}</span> — ${escapeHtml(w.ar)}</strong>
                <small>${cat ? cat.nameAr : w.category} • المستوى ${w.level}</small>
                <small class="en-text" dir="ltr">${escapeHtml(w.sentence)}</small>
              </div>
            </div>
            <div class="cwi-actions">
              <button class="btn btn-sky btn-sm" data-cw-speak="${escapeHtml(w.id)}" type="button" aria-label="نطق">🔊</button>
              <button class="btn btn-danger btn-sm" data-cw-del="${escapeHtml(w.id)}" type="button" aria-label="حذف">🗑️</button>
            </div>
          </div>
        `;
      })
      .join('');

    list.querySelectorAll('[data-cw-speak]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = custom.find((x) => x.id === btn.dataset.cwSpeak);
        if (w) AudioEngine.speak(`${w.en}. ${w.sentence}`);
      });
    });

    list.querySelectorAll('[data-cw-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        StorageManager.deleteCustomWord(btn.dataset.cwDel);
        renderCustomWordsList();
        showToast('تم حذف الكلمة المخصصة.');
      });
    });
  }

  function renderParentProfilesList() {
    const profiles = StorageManager.getProfiles();
    const wrap = $('#parent-profiles-list');
    wrap.innerHTML = profiles
      .map((p) => {
        const lvl = AGE_LEVELS[p.ageLevel] || AGE_LEVELS[1];
        return `
          <div class="parent-profile-row">
            <div class="cwi-main">
              <span class="cwi-emoji">${escapeHtml(p.avatar)}</span>
              <div class="cwi-text">
                <strong>${escapeHtml(p.name)}</strong>
                <small>${lvl.gradeAr} • ⭐ ${p.stars}</small>
              </div>
            </div>
            <div class="cwi-actions">
              <button class="btn btn-neutral btn-sm" data-reset-prof="${escapeHtml(p.id)}" type="button">🔄 تصفير</button>
              <button class="btn btn-danger btn-sm" data-del-prof="${escapeHtml(p.id)}" type="button">حذف</button>
            </div>
          </div>
        `;
      })
      .join('');

    wrap.querySelectorAll('[data-reset-prof]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (confirm('هل تريد تصفير نجوم وتقدّم هذا الطفل؟')) {
          StorageManager.resetProfileProgress(btn.dataset.resetProf);
          renderParentDashboardContent();
          updateHeader();
          showToast('تم تصفير التقدّم بنجاح.');
        }
      });
    });

    wrap.querySelectorAll('[data-del-prof]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (confirm('هل أنت متأكد من حذف ملف هذا الطفل نهائياً؟')) {
          StorageManager.deleteProfile(btn.dataset.delProf);
          if (!StorageManager.getProfiles().length) {
            renderProfilesView();
          } else {
            renderParentDashboardContent();
            updateHeader();
          }
        }
      });
    });
  }

  // =========================================================================
  // EVENT BINDINGS & BOOTSTRAP
  // =========================================================================
  function bindEvents() {
    // Unlock audio on very first user touch/click anywhere
    const firstGesture = () => {
      AudioEngine.unlock();
      window.removeEventListener('pointerdown', firstGesture);
    };
    window.addEventListener('pointerdown', firstGesture, { passive: true });

    // Header buttons
    $('#btn-switch-profile').addEventListener('click', () => {
      AudioEngine.playTap();
      renderProfilesView(false);
    });
    $('#btn-speed-cycle').addEventListener('click', cycleSpeechSpeed);
    $('#btn-sound-toggle').addEventListener('click', () => {
      const next = !AudioEngine.isMuted();
      AudioEngine.setMuted(next);
      StorageManager.setSetting('muted', next);
      updateHeader();
      showToast(next ? 'تم كتم الصوت 🔇' : 'تم تشغيل الصوت 🔊');
    });
    $('#btn-open-parent').addEventListener('click', () => {
      AudioEngine.playTap();
      openParentDashboard();
    });

    // Profiles view
    $('#btn-show-create-profile').addEventListener('click', () => {
      AudioEngine.playTap();
      openCreateProfileForm();
    });
    $('#btn-cancel-profile').addEventListener('click', () => {
      if (StorageManager.getProfiles().length > 0) {
        $('#create-profile-form').classList.add('hidden');
      }
    });
    $('#create-profile-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('#input-child-name').value.trim();
      if (!name) {
        showToast('اكتب اسم الطفل أولاً 😊');
        $('#input-child-name').focus();
        return;
      }
      AudioEngine.unlock();
      const created = StorageManager.createProfile({
        name,
        avatar: formAvatar,
        ageLevel: formAgeLevel
      });
      selectedLevel = created.ageLevel;
      AudioEngine.setRate(created.speechRate);
      AudioEngine.playCorrect();
      Confetti.burst(35, 0.35);
      renderHomeView();
    });

    // Home quick actions
    $('#btn-quick-challenge').addEventListener('click', () => {
      AudioEngine.unlock();
      AudioEngine.playPop();
      startGame('challenge', null, selectedLevel);
    });
    $('#btn-daily-review').addEventListener('click', () => {
      AudioEngine.unlock();
      AudioEngine.playPop();
      selectedCategoryId = null;
      startFlashcards(null, selectedLevel);
    });

    // Category studio
    $('#btn-cat-back').addEventListener('click', () => {
      AudioEngine.playTap();
      renderHomeView();
    });
    $$('#view-category .mode-card').forEach((card) => {
      card.addEventListener('click', () => {
        AudioEngine.unlock();
        AudioEngine.playPop();
        const mode = card.dataset.mode;
        if (mode === 'flashcards') {
          startFlashcards(selectedCategoryId, selectedLevel);
        } else {
          startGame(mode, selectedCategoryId, selectedLevel);
        }
      });
    });

    // Flashcards controls
    $('#btn-fc-back').addEventListener('click', () => {
      AudioEngine.playTap();
      if (selectedCategoryId) renderCategoryView();
      else renderHomeView();
    });
    $('#fc-emoji-btn').addEventListener('click', () => {
      const w = fcWords[fcIndex];
      if (w) AudioEngine.speak(w.en);
    });
    $('#btn-fc-speak').addEventListener('click', () => {
      const w = fcWords[fcIndex];
      if (w) AudioEngine.speak(w.en);
    });
    $('#btn-fc-slow').addEventListener('click', () => {
      const w = fcWords[fcIndex];
      if (w) AudioEngine.speakSlow(w.en);
    });
    $('#btn-fc-speak-sent').addEventListener('click', () => {
      const w = fcWords[fcIndex];
      if (w) AudioEngine.speak(w.sentence);
    });
    $('#btn-fc-prev').addEventListener('click', () => {
      if (fcIndex > 0) {
        AudioEngine.playTap();
        fcIndex -= 1;
        renderFlashcard(true);
      }
    });
    $('#btn-fc-next').addEventListener('click', () => {
      AudioEngine.playTap();
      if (fcIndex < fcWords.length - 1) {
        fcIndex += 1;
        renderFlashcard(true);
      } else {
        AudioEngine.playCorrect();
        Confetti.burst(28, 0.4);
        showToast('أحسنت! أتممت مراجعة البطاقات 🌟');
        if (selectedCategoryId) renderCategoryView();
        else renderHomeView();
      }
    });
    $('#btn-fc-go-play').addEventListener('click', () => {
      AudioEngine.playPop();
      startGame('listening', selectedCategoryId, selectedLevel);
    });

    // Game & Result controls
    $('#btn-game-exit').addEventListener('click', () => {
      AudioEngine.playTap();
      if (game && game.categoryId) renderCategoryView();
      else renderHomeView();
    });
    $('#btn-res-replay').addEventListener('click', () => {
      AudioEngine.playPop();
      if (game) {
        startGame(game.mode, game.categoryId, game.level, {
          spellSubMode: game.spellSubMode,
          useTimer: game.useTimer
        });
      }
    });
    $('#btn-res-back-cat').addEventListener('click', () => {
      AudioEngine.playTap();
      if (game && game.categoryId) renderCategoryView();
      else renderHomeView();
    });
    $('#btn-res-home').addEventListener('click', () => {
      AudioEngine.playTap();
      renderHomeView();
    });

    // Parent Dashboard controls
    $('#btn-parent-back').addEventListener('click', () => {
      parentUnlocked = false;
      renderHomeView();
    });

    $('#parent-gate-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = Number($('#gate-answer').value);
      if (val === gateExpected) {
        parentUnlocked = true;
        AudioEngine.playCorrect();
        $('#parent-gate').classList.add('hidden');
        $('#parent-content').classList.remove('hidden');
        renderParentDashboardContent();
      } else {
        AudioEngine.playWrong();
        $('#gate-error').classList.remove('hidden');
      }
    });

    $$('.parent-tabs .seg-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        AudioEngine.playTap();
        $$('.parent-tabs .seg-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        $$('.ptab-panel').forEach((p) => p.classList.add('hidden'));
        $(`#ptab-${tab.dataset.ptab}`).classList.remove('hidden');
      });
    });

    $('#parent-child-select').addEventListener('change', (e) => {
      parentSelectedChildId = e.target.value;
      renderParentStats();
    });

    $('#btn-cw-preview-audio').addEventListener('click', () => {
      const en = $('#cw-en').value.trim();
      const sent = $('#cw-sent-en').value.trim();
      if (!en && !sent) {
        showToast('اكتب كلمة أو جملة إنجليزية لتجربة النطق.');
        return;
      }
      AudioEngine.speak([en, sent].filter(Boolean).join('. '));
    });

    $('#custom-word-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const added = StorageManager.addCustomWord({
        en: $('#cw-en').value,
        ar: $('#cw-ar').value,
        emoji: $('#cw-emoji').value || '⭐',
        category: $('#cw-cat').value,
        level: Number($('#cw-level').value),
        sentence: $('#cw-sent-en').value,
        sentenceAr: $('#cw-sent-ar').value
      });
      if (!added) {
        showToast('يرجى إدخال الكلمة بالإنجليزية والمعنى بالعربية.');
        return;
      }
      AudioEngine.playCorrect();
      $('#cw-en').value = '';
      $('#cw-ar').value = '';
      $('#cw-emoji').value = '⭐';
      $('#cw-sent-en').value = '';
      $('#cw-sent-ar').value = '';
      renderCustomWordsList();
      renderParentStats();
      showToast(`تمت إضافة "${added.en}" بنجاح إلى بنك الكلمات! ✅`);
    });

    // Export / Import JSON
    $('#btn-export-json').addEventListener('click', () => {
      const data = StorageManager.getCustomWords();
      const blob = new Blob([JSON.stringify({ customWords: data }, null, 2)], {
        type: 'application/json'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'star-english-custom-words.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('تم تصدير ملف JSON للكلمات المخصصة.');
    });

    $('#input-import-json').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const list = Array.isArray(parsed) ? parsed : parsed.customWords || parsed.words || [];
          const count = StorageManager.importCustomWords(list);
          renderCustomWordsList();
          renderParentStats();
          showToast(`تم استيراد ${count} كلمة بنجاح! 🎉`);
        } catch (_) {
          showToast('صيغة ملف JSON غير صحيحة.');
        }
        e.target.value = '';
      };
      reader.readAsText(file);
    });

    // PWA Install Prompt (Android Chrome)
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      $('#install-banner').classList.remove('hidden');
    });

    $('#btn-install-app').addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const res = await deferredInstallPrompt.userChoice;
      if (res.outcome === 'accepted') {
        showToast('جاري تثبيت نجوم الإنجليزية على الشاشة الرئيسية! 🌟');
      }
      deferredInstallPrompt = null;
      $('#install-banner').classList.add('hidden');
    });

    $('#btn-dismiss-install').addEventListener('click', () => {
      $('#install-banner').classList.add('hidden');
    });
  }

  async function init() {
    // Restore mute setting
    const settings = StorageManager.getSettings();
    AudioEngine.setMuted(Boolean(settings.muted));

    bindEvents();

    // Load 144-word JSON bank via relative path (GitHub Pages compatible)
    try {
      const res = await fetch('./data/wordbank.json');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      baseData = await res.json();
    } catch (err) {
      console.error('Failed to load wordbank.json:', err);
      showToast('تعذّر تحميل بنك الكلمات. تأكد من فتح التطبيق عبر رابط ويب.');
    }

    // Register Service Worker for offline PWA support (relative path!)
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
          console.warn('SW registration skipped:', err);
        });
      });
    }

    // Open active profile or welcome screen
    const active = StorageManager.getActiveProfile();
    if (active) {
      selectedLevel = active.ageLevel;
      AudioEngine.setRate(active.speechRate || AGE_LEVELS[active.ageLevel].defaultRate);
      renderHomeView();
    } else {
      renderProfilesView(true);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
