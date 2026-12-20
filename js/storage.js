/**
 * storage.js
 * Persistent localStorage manager for multi-child profiles (ages 6-9),
 * progress tracking, stars, streaks, mastery metrics, and custom curriculum words.
 */

const AGE_LEVELS = {
  1: {
    id: 1,
    nameAr: 'المستوى 1',
    gradeAr: 'الصف الأول • 6–7 سنوات',
    shortBadge: '🌱 سهل (6–7)',
    defaultRate: 0.6,
    useTimer: false,
    timerSec: 0,
    autoHintAfter: 1,
    showFirstLetterHint: true,
    missingLettersCount: 1,
    descAr: 'كلمات قصيرة (3–4 أحرف)، جمل من 3 كلمات، نطق بطيء 0.6x بدون عدّاد ضاغط وتلميح الحرف الأول.'
  },
  2: {
    id: 2,
    nameAr: 'المستوى 2',
    gradeAr: 'الصف الثاني • 8 سنوات',
    shortBadge: '🚀 متوسط (8)',
    defaultRate: 0.85,
    useTimer: false,
    timerSec: 18,
    autoHintAfter: 2,
    showFirstLetterHint: false,
    missingLettersCount: 2,
    descAr: 'كلمات 5–6 أحرف ومضادات، جمل مع is / are / has، سرعة نطق 0.85x وتلميح بعد خطأين.'
  },
  3: {
    id: 3,
    nameAr: 'المستوى 3',
    gradeAr: 'الصف الثالث • 9 سنوات',
    shortBadge: '🏆 تحدي (9)',
    defaultRate: 1.0,
    useTimer: true,
    timerSec: 15,
    autoHintAfter: 2,
    showFirstLetterHint: false,
    missingLettersCount: 2,
    descAr: 'كلمات مركبة وأزمنة بسيطة، جمل أطول، سرعة نطق 1.0x ومسابقة بعدّاد زمني لتحدّي النجوم.'
  }
};

const AVATARS = ['🦁', '🐼', '🦊', '🐰', '🦄', '🦖', '🐱', '🐶', '🦉', '🐬', '🚀', '⭐'];

const StorageManager = (() => {
  const STORAGE_KEY = 'star_english_pwa_state_v1';

  function defaultState() {
    return {
      version: 1,
      activeProfileId: null,
      profiles: [],
      customWords: [],
      settings: {
        muted: false
      }
    };
  }

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        ...defaultState(),
        ...parsed,
        profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
        customWords: Array.isArray(parsed.customWords) ? parsed.customWords : [],
        settings: { ...defaultState().settings, ...(parsed.settings || {}) }
      };
    } catch (_) {
      return defaultState();
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('Could not save to localStorage:', err);
    }
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function getProfiles() {
    return state.profiles;
  }

  function getActiveProfile() {
    if (!state.activeProfileId) return null;
    return state.profiles.find((p) => p.id === state.activeProfileId) || null;
  }

  function setActiveProfile(profileId) {
    const exists = state.profiles.some((p) => p.id === profileId);
    state.activeProfileId = exists ? profileId : null;
    save();
    return getActiveProfile();
  }

  function createProfile({ name, avatar = '🦁', ageLevel = 1 }) {
    const level = AGE_LEVELS[ageLevel] ? Number(ageLevel) : 1;
    const profile = {
      id: uid('child'),
      name: String(name || 'بطل النجوم').trim().slice(0, 24),
      avatar: avatar || '🦁',
      ageLevel: level,
      speechRate: AGE_LEVELS[level].defaultRate,
      stars: 0,
      bestStreak: 0,
      totalCorrect: 0,
      totalAttempts: 0,
      masteredWords: {}, // wordId -> { correct, attempts, mastered, lastSeen }
      categoryStars: {}, // `${catId}_${level}` -> 0..3
      createdAt: new Date().toISOString()
    };
    state.profiles.push(profile);
    state.activeProfileId = profile.id;
    save();
    return profile;
  }

  function updateProfile(profileId, patch) {
    const idx = state.profiles.findIndex((p) => p.id === profileId);
    if (idx === -1) return null;
    const current = state.profiles[idx];
    const next = { ...current, ...patch };
    if (patch.ageLevel && AGE_LEVELS[patch.ageLevel] && patch.speechRate === undefined) {
      next.speechRate = AGE_LEVELS[patch.ageLevel].defaultRate;
    }
    state.profiles[idx] = next;
    save();
    return next;
  }

  function deleteProfile(profileId) {
    state.profiles = state.profiles.filter((p) => p.id !== profileId);
    if (state.activeProfileId === profileId) {
      state.activeProfileId = state.profiles[0] ? state.profiles[0].id : null;
    }
    save();
  }

  function resetProfileProgress(profileId) {
    const profile = state.profiles.find((p) => p.id === profileId);
    if (!profile) return;
    profile.stars = 0;
    profile.bestStreak = 0;
    profile.totalCorrect = 0;
    profile.totalAttempts = 0;
    profile.masteredWords = {};
    profile.categoryStars = {};
    save();
  }

  function recordAnswer(wordId, isCorrect, bonusStars = 0) {
    const profile = getActiveProfile();
    if (!profile) return;

    profile.totalAttempts += 1;
    if (isCorrect) {
      profile.totalCorrect += 1;
      profile.stars += Math.max(1, bonusStars);
    }

    if (wordId) {
      const entry = profile.masteredWords[wordId] || {
        correct: 0,
        attempts: 0,
        mastered: false,
        lastSeen: null
      };
      entry.attempts += 1;
      if (isCorrect) entry.correct += 1;
      // Mastered once answered correctly at least 2 times with >= 65% accuracy
      if (entry.correct >= 2 && entry.correct / entry.attempts >= 0.65) {
        entry.mastered = true;
      }
      entry.lastSeen = new Date().toISOString();
      profile.masteredWords[wordId] = entry;
    }

    save();
  }

  function recordFlashcardPractice(wordId) {
    const profile = getActiveProfile();
    if (!profile || !wordId) return;
    const entry = profile.masteredWords[wordId] || {
      correct: 0,
      attempts: 0,
      mastered: false,
      lastSeen: null
    };
    entry.lastSeen = new Date().toISOString();
    profile.masteredWords[wordId] = entry;
    save();
  }

  function recordStreak(streakValue) {
    const profile = getActiveProfile();
    if (!profile) return;
    if (streakValue > profile.bestStreak) {
      profile.bestStreak = streakValue;
      save();
    }
  }

  function recordLevelStars(categoryId, level, starsCount) {
    const profile = getActiveProfile();
    if (!profile || !categoryId) return;
    const key = `${categoryId}_${level}`;
    const prev = profile.categoryStars[key] || 0;
    if (starsCount > prev) {
      profile.categoryStars[key] = starsCount;
    }
    profile.stars += starsCount;
    save();
  }

  function getMasteredWordIds(profile) {
    if (!profile || !profile.masteredWords) return [];
    return Object.keys(profile.masteredWords).filter((id) => profile.masteredWords[id].mastered);
  }

  function getAccuracy(profile) {
    if (!profile || !profile.totalAttempts) return 0;
    return Math.round((profile.totalCorrect / profile.totalAttempts) * 100);
  }

  function getCategoryStats(profile, categoryId, allWords) {
    const catWords = allWords.filter((w) => w.category === categoryId);
    const total = catWords.length;
    if (!profile) return { total, mastered: 0, seen: 0, pct: 0 };
    let mastered = 0;
    let seen = 0;
    for (const w of catWords) {
      const rec = profile.masteredWords[w.id];
      if (rec) {
        seen += 1;
        if (rec.mastered) mastered += 1;
      }
    }
    return {
      total,
      mastered,
      seen,
      pct: total ? Math.round((mastered / total) * 100) : 0
    };
  }

  // --- Custom Curriculum Words (Parent Dashboard) ---

  function getCustomWords() {
    return state.customWords;
  }

  function addCustomWord(wordData) {
    const cleanEn = String(wordData.en || '').trim();
    const cleanAr = String(wordData.ar || '').trim();
    if (!cleanEn || !cleanAr) return null;

    const sentence =
      String(wordData.sentence || '').trim() || `I see ${cleanEn}.`;
    const sentenceAr =
      String(wordData.sentenceAr || '').trim() || `أنا أرى ${cleanAr}.`;

    const wordObj = {
      id: uid('custom'),
      category: wordData.category || 'school-items',
      level: AGE_LEVELS[wordData.level] ? Number(wordData.level) : 1,
      en: cleanEn,
      ar: cleanAr,
      emoji: String(wordData.emoji || '⭐').trim() || '⭐',
      sentence,
      sentenceAr,
      sentenceEmoji: String(wordData.sentenceEmoji || wordData.emoji || '⭐').trim(),
      isCustom: true
    };
    state.customWords.push(wordObj);
    save();
    return wordObj;
  }

  function deleteCustomWord(wordId) {
    state.customWords = state.customWords.filter((w) => w.id !== wordId);
    save();
  }

  function importCustomWords(wordsList) {
    if (!Array.isArray(wordsList)) return 0;
    let added = 0;
    for (const item of wordsList) {
      if (item && item.en && item.ar) {
        addCustomWord(item);
        added += 1;
      }
    }
    return added;
  }

  function getSettings() {
    return state.settings;
  }

  function setSetting(key, val) {
    state.settings[key] = val;
    save();
  }

  return {
    getProfiles,
    getActiveProfile,
    setActiveProfile,
    createProfile,
    updateProfile,
    deleteProfile,
    resetProfileProgress,
    recordAnswer,
    recordFlashcardPractice,
    recordStreak,
    recordLevelStars,
    getMasteredWordIds,
    getAccuracy,
    getCategoryStats,
    getCustomWords,
    addCustomWord,
    deleteCustomWord,
    importCustomWords,
    getSettings,
    setSetting
  };
})();
