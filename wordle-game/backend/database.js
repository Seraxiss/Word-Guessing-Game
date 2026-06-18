// =============================================
// database.js — JSON veri katmanı
// Tablolar: words, users, scores
// =============================================

const fs     = require('fs');
const path   = require('path');
const bcrypt = require('bcryptjs');

const WORDS_PATH  = path.join(__dirname, 'words.json');
const USERS_PATH  = path.join(__dirname, 'users.json');
const SCORES_PATH = path.join(__dirname, 'scores.json');

// -----------------------------------------------
// WORDS — Başlangıç
// Kelime havuzu fetchWords.js ile doldurulur.
// words.json yoksa boş liste oluşturulur.
// -----------------------------------------------
function initializeDatabase() {
  if (!fs.existsSync(WORDS_PATH)) {
    fs.writeFileSync(WORDS_PATH, JSON.stringify([], null, 2), 'utf-8');
    console.log('⚠️  words.json boş oluşturuldu. Kelime eklemek için: node fetchWords.js');
  }

  if (!fs.existsSync(USERS_PATH)) {
    fs.writeFileSync(USERS_PATH, JSON.stringify([], null, 2), 'utf-8');
    console.log('✅ users.json oluşturuldu.');
  }

  if (!fs.existsSync(SCORES_PATH)) {
    fs.writeFileSync(SCORES_PATH, JSON.stringify([], null, 2), 'utf-8');
    console.log('✅ scores.json oluşturuldu.');
  }
}

// -----------------------------------------------
// WORDS
// -----------------------------------------------
function getAllWords() {
  if (!fs.existsSync(WORDS_PATH)) initializeDatabase();
  return JSON.parse(fs.readFileSync(WORDS_PATH, 'utf-8'));
}

function getCategories(lang = 'tr') {
  return [...new Set(getAllWords().filter(r => r.lang === lang).map(r => r.category))];
}

function getRandomWord(category = null, length = 5, lang = 'tr') {
  let rows = getAllWords().filter(r => r.length === length && r.lang === lang);
  if (category) rows = rows.filter(r => r.category === category);
  if (rows.length === 0) return null;
  return rows[Math.floor(Math.random() * rows.length)];
}

// -----------------------------------------------
// USERS — bcrypt hash ile şifre saklama
// -----------------------------------------------
function getUsers() {
  if (!fs.existsSync(USERS_PATH)) return [];
  return JSON.parse(fs.readFileSync(USERS_PATH, 'utf-8'));
}

function saveUsers(users) {
  fs.writeFileSync(USERS_PATH, JSON.stringify(users, null, 2), 'utf-8');
}

async function registerUser(username, password) {
  const users = getUsers();
  const exists = users.find(u => u.username.toLowerCase() === username.toLowerCase());
  if (exists) return { success: false, error: 'Bu kullanıcı adı zaten alınmış.' };

  // bcrypt ile şifreyi hashle (saltRounds=10)
  const passwordHash = await bcrypt.hash(password, 10);

  const newUser = {
    id:           users.length + 1,
    username:     username.trim(),
    passwordHash,               // Artık düz metin değil, hash saklanır
    createdAt:    new Date().toISOString(),
    streak:       0,            // Üst üste kazanma sayısı
    bestStreak:   0,
    lastWonDate:  null,
  };

  users.push(newUser);
  saveUsers(users);
  return { success: true, user: { id: newUser.id, username: newUser.username } };
}

async function loginUser(username, password) {
  const users = getUsers();
  const user  = users.find(u => u.username.toLowerCase() === username.toLowerCase());
  if (!user) return { success: false, error: 'Kullanıcı adı veya şifre hatalı.' };

  // Eski düz metin şifreli hesapları da destekle (migration)
  let valid = false;
  if (user.passwordHash) {
    valid = await bcrypt.compare(password, user.passwordHash);
  } else if (user.password) {
    valid = user.password === password;
    if (valid) {
      // Anında hash'e yükselt
      user.passwordHash = await bcrypt.hash(password, 10);
      delete user.password;
      saveUsers(users);
    }
  }

  if (!valid) return { success: false, error: 'Kullanıcı adı veya şifre hatalı.' };
  return { success: true, user: { id: user.id, username: user.username } };
}

// -----------------------------------------------
// SCORES
// -----------------------------------------------
function getScores() {
  if (!fs.existsSync(SCORES_PATH)) return [];
  return JSON.parse(fs.readFileSync(SCORES_PATH, 'utf-8'));
}

function saveScores(scores) {
  fs.writeFileSync(SCORES_PATH, JSON.stringify(scores, null, 2), 'utf-8');
}

function addScore({ userId, username, won, attempts, wordLength, lang, category,
                   dailyDate = null, guesses = [], emojiGrid = [],
                   word = null, difficulty = 'normal' }) {
  const scores = getScores();
  const users  = getUsers();
  const user   = users.find(u => u.id === userId);
  const isDaily = !!dailyDate;

  // Streak hesapla
  let streak = 0, bestStreak = 0;
  if (user) {
    const today     = new Date().toDateString();
    const yesterday = new Date(Date.now() - 86400000).toDateString();
    const lastWon   = user.lastWonDate ? new Date(user.lastWonDate).toDateString() : null;

    if (won) {
      if (lastWon === yesterday || lastWon === today) {
        streak = (user.streak || 0) + 1;
      } else {
        streak = 1;
      }
      bestStreak = Math.max(streak, user.bestStreak || 0);
      user.streak      = streak;
      user.bestStreak  = bestStreak;
      user.lastWonDate = new Date().toISOString();
    } else {
      // Gün atlandıysa streak sıfırla
      if (lastWon !== yesterday && lastWon !== today) {
        user.streak = 0;
      }
      streak     = user.streak || 0;
      bestStreak = user.bestStreak || 0;
    }
    saveUsers(users);
  }

  scores.push({
    id: scores.length + 1,
    userId, username, won, attempts,
    wordLength, lang, category,
    word: word || null,
    difficulty: difficulty || 'normal',
    guesses:   guesses   || [],
    emojiGrid: emojiGrid || [],
    streak,
    isDaily,
    dailyDate: dailyDate || null,
    date: new Date().toISOString(),
  });
  saveScores(scores);
  return { streak, bestStreak };
}

function getLeaderboard(limit = 20) {
  const scores = getScores();
  const users  = getUsers();
  const map    = {};

  for (const s of scores) {
    if (!map[s.userId]) {
      map[s.userId] = { userId: s.userId, username: s.username, played: 0, wins: 0, totalAttempts: 0 };
    }
    map[s.userId].played++;
    if (s.won) { map[s.userId].wins++; map[s.userId].totalAttempts += s.attempts; }
  }

  return Object.values(map).map(r => {
    const u = users.find(u => u.id === r.userId);
    return {
      username:    r.username,
      played:      r.played,
      wins:        r.wins,
      winRate:     r.played > 0 ? Math.round((r.wins / r.played) * 100) : 0,
      avgAttempts: r.wins > 0   ? (r.totalAttempts / r.wins).toFixed(2) : '-',
      streak:      u ? (u.streak || 0) : 0,
      bestStreak:  u ? (u.bestStreak || 0) : 0,
    };
  })
  .sort((a, b) => b.wins - a.wins || a.avgAttempts - b.avgAttempts)
  .slice(0, limit);
}

/**
 * Kullanıcının kişisel istatistiklerini döndürür.
 * Deneme dağılımı: kaç oyunda 1'inci denemede, 2'nci denemede... kazandı
 */
function getUserStats(userId) {
  const scores = getScores().filter(s => s.userId === userId);
  const users  = getUsers();
  const user   = users.find(u => u.id === userId);

  const played     = scores.length;
  const wins       = scores.filter(s => s.won).length;
  const winRate    = played > 0 ? Math.round((wins / played) * 100) : 0;
  const wonScores  = scores.filter(s => s.won);
  const avgAttempts= wonScores.length > 0
    ? (wonScores.reduce((a, s) => a + s.attempts, 0) / wonScores.length).toFixed(2)
    : '-';

  // Deneme dağılımı (1-6)
  const distribution = [0, 0, 0, 0, 0, 0];
  wonScores.forEach(s => {
    const idx = Math.min(s.attempts - 1, 5);
    distribution[idx]++;
  });

  // Son 5 oyun — emojiGrid ve guesses dahil
  const recent = scores.slice(-5).reverse().map(s => ({
    won: s.won, attempts: s.attempts, category: s.category,
    lang: s.lang, date: s.date,
    word: s.word || null,
    difficulty: s.difficulty || 'normal',
    mode: s.isDaily ? 'daily' : s.isWeekly ? 'weekly' : s.isDuel ? 'duel' : s.isTournament ? 'tournament' : 'classic',
    guesses:   s.guesses   || [],
    emojiGrid: s.emojiGrid || [],
  }));

  return {
    played, wins, winRate, avgAttempts,
    distribution,
    streak:     user ? (user.streak     || 0) : 0,
    bestStreak: user ? (user.bestStreak || 0) : 0,
    recent,
  };
}

if (require.main === module) { initializeDatabase(); }

// -----------------------------------------------
// GÜNLÜK KELİME
// Her gün aynı seed'den deterministik kelime seçer.
// -----------------------------------------------

/**
 * Bugünün tarihini "YYYY-MM-DD" formatında döner (UTC).
 */
function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Verilen seed'den basit hash sayısı üretir.
 */
function simpleHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h) ^ str.charCodeAt(i);
    h = h >>> 0; // unsigned 32-bit
  }
  return h;
}

/**
 * Bugüne ait sabit kelimeyi döner (lang + length bazında).
 * Her gün seed = "YYYY-MM-DD-lang-length" → hash → index
 */
function getDailyWord(lang = 'tr', length = 5) {
  const words = getAllWords().filter(w => w.lang === lang && w.length === length);
  if (words.length === 0) return null;
  const today = getTodayStr();
  const seed  = `${today}-${lang}-${length}`;
  const idx   = simpleHash(seed) % words.length;
  return { ...words[idx], dailyDate: today };
}

/**
 * Kullanıcının bugün zaten bu modu oynayıp oynamadığını kontrol eder.
 */
function getDailyResult(userId, lang = 'tr', length = 5) {
  const today  = getTodayStr();
  const scores = getScores();
  const entry  = scores.find(s =>
    s.userId === userId &&
    s.dailyDate === today &&
    s.lang === lang &&
    s.wordLength === length &&
    s.isDaily === true
  );
  if (!entry) return { played: false };
  return { played: true, won: entry.won, attempts: entry.attempts };
}

// -----------------------------------------------
// XP & SEVİYE & ROZET
// -----------------------------------------------
const LEVELS = [
  { level:1,  minXp:0,    title:'Acemi',           icon:'🌱' },
  { level:2,  minXp:100,  title:'Öğrenci',          icon:'📖' },
  { level:3,  minXp:250,  title:'Kelimeci',         icon:'✏️' },
  { level:4,  minXp:500,  title:'Sözcük Ustası',    icon:'🔤' },
  { level:5,  minXp:900,  title:'Dil Uzmanı',       icon:'🧠' },
  { level:6,  minXp:1400, title:'Leksikon',         icon:'📚' },
  { level:7,  minXp:2000, title:'Filolog',          icon:'🏛️' },
  { level:8,  minXp:2800, title:'Dil Filozofu',     icon:'🌟' },
  { level:9,  minXp:3800, title:'Grand Master',     icon:'👑' },
  { level:10, minXp:5000, title:'LEXICON Efsanesi', icon:'🔱' },
];

function calcLevel(totalXp) {
  return [...LEVELS].reverse().find(l => totalXp >= l.minXp) || LEVELS[0];
}

function xpToNext(totalXp) {
  const cur  = calcLevel(totalXp);
  const next = LEVELS.find(l => l.level === cur.level + 1);
  if (!next) return { current: totalXp - cur.minXp, next: null, progress: 100 };
  return {
    current:  totalXp - cur.minXp,
    next:     next.minXp - cur.minXp,
    progress: Math.floor(((totalXp - cur.minXp) / (next.minXp - cur.minXp)) * 100),
  };
}

const BADGES = [
  { id:'first_win',   name:'İlk Zafer',         icon:'🎯', check:(s)=> s.wins >= 1 },
  { id:'streak_3',    name:'Üçlü Seri',          icon:'⚡', check:(s)=> s.bestStreak >= 3 },
  { id:'streak_7',    name:'Hafta Ustası',       icon:'🔥', check:(s)=> s.bestStreak >= 7 },
  { id:'streak_30',   name:'Aylık Efsane',       icon:'💎', check:(s)=> s.bestStreak >= 30 },
  { id:'perfect_1',   name:'Tek Hamlede',        icon:'⭐', check:(s)=> s.perfect1 >= 1 },
  { id:'no_bomb',     name:'Bombasız Kahraman',  icon:'🛡️', check:(s)=> s.noBombWins >= 10 },
  { id:'hard_winner', name:'Zorlu Ruh',          icon:'💀', check:(s)=> s.hardWins >= 5 },
  { id:'weekly_done', name:'Haftalık Şampiyon',  icon:'🏆', check:(s)=> s.weeklyCompleted >= 1 },
  { id:'duel_master', name:'Düello Ustası',      icon:'⚔️', check:(s)=> s.duelWins >= 10 },
  { id:'lexicon_10',  name:'LEXICON Efsanesi',   icon:'🔱', check:(s)=> s.level >= 10 },
];

function getUserXP(userId) {
  const users = getUsers();
  const user  = users.find(u => u.id === userId);
  if (!user) return null;
  const totalXp = user.totalXp || 0;
  const lvlData = calcLevel(totalXp);
  const prog    = xpToNext(totalXp);
  return {
    xp: user.xp || 0, totalXp,
    level: lvlData.level, levelTitle: lvlData.title, levelIcon: lvlData.icon,
    progress: prog.progress, nextLevelXp: prog.next, currentLevelXp: prog.current,
    badges: user.badges || [],
  };
}

function addUserXP(userId, xpEarned) {
  const users   = getUsers();
  const user    = users.find(u => u.id === userId);
  if (!user) return null;

  const prevTotal   = user.totalXp || 0;
  const prevLevel   = calcLevel(prevTotal).level;
  user.xp           = (user.xp || 0) + xpEarned;
  user.totalXp      = prevTotal + xpEarned;
  const newLvlData  = calcLevel(user.totalXp);
  user.level        = newLvlData.level;

  // Rozet kontrolü
  const scores  = getScores().filter(s => s.userId === userId);
  const wins    = scores.filter(s => s.won).length;
  const userBadges = user.badges || [];
  const earnedIds  = new Set(userBadges.map(b => b.id));

  const statsForBadge = {
    wins, bestStreak: user.bestStreak || 0,
    perfect1:       scores.filter(s => s.won && s.attempts === 1).length,
    noBombWins:     scores.filter(s => s.won && s.usedBomb === false).length,
    hardWins:       scores.filter(s => s.won && s.difficulty === 'hard').length,
    weeklyCompleted:scores.filter(s => s.isWeekly && s.won).length,
    duelWins:       scores.filter(s => s.isDuel && s.won).length,
    level:          newLvlData.level,
  };

  const newBadges = [];
  BADGES.forEach(b => {
    if (!earnedIds.has(b.id) && b.check(statsForBadge)) {
      const earned = { id: b.id, name: b.name, icon: b.icon, earnedAt: new Date().toISOString() };
      userBadges.push(earned);
      newBadges.push(earned);
    }
  });
  user.badges = userBadges;

  saveUsers(users);

  const leveledUp = newLvlData.level > prevLevel;
  return {
    totalXp: user.totalXp, level: newLvlData.level,
    levelTitle: newLvlData.title, levelIcon: newLvlData.icon,
    leveledUp, newBadges,
    progress: xpToNext(user.totalXp).progress,
    nextLevelXp: xpToNext(user.totalXp).next,
  };
}

function getUserBadges(userId) {
  const users = getUsers();
  const user  = users.find(u => u.id === userId);
  if (!user) return [];
  const earned = new Set((user.badges || []).map(b => b.id));
  return BADGES.map(b => ({
    ...b,
    earned:   earned.has(b.id),
    earnedAt: (user.badges || []).find(ub => ub.id === b.id)?.earnedAt || null,
  }));
}

// -----------------------------------------------
// DÜELLO
// -----------------------------------------------
const DUELS_PATH = path.join(__dirname, 'duels.json');

function getDuels() {
  if (!fs.existsSync(DUELS_PATH)) { fs.writeFileSync(DUELS_PATH, '[]', 'utf-8'); }
  return JSON.parse(fs.readFileSync(DUELS_PATH, 'utf-8'));
}
function saveDuels(d) { fs.writeFileSync(DUELS_PATH, JSON.stringify(d, null, 2), 'utf-8'); }

function createDuel({ id, creatorId, creatorUsername, word, wordLength, lang, category }) {
  const duels = getDuels();
  const now   = new Date();
  const duel  = {
    id, creatorId, creatorUsername, word, wordLength, lang, category,
    createdAt:  now.toISOString(),
    expiresAt:  new Date(now.getTime() + 24*60*60*1000).toISOString(),
    plays: [], maxPlays: 10,
  };
  duels.push(duel);
  saveDuels(duels);
  return duel;
}

function getDuelById(duelId) {
  return getDuels().find(d => d.id === duelId) || null;
}

function addDuelPlay(duelId, { userId, username, won, attempts }) {
  const duels = getDuels();
  const duel  = duels.find(d => d.id === duelId);
  if (!duel) return null;
  duel.plays.push({ userId, username, won, attempts, playedAt: new Date().toISOString() });
  saveDuels(duels);
  return duel;
}

// -----------------------------------------------
// HAFTALIK CHALLENGE
// -----------------------------------------------
const WEEKLY_PATH = path.join(__dirname, 'weekly_challenges.json');

function getWeeklyChallenges() {
  if (!fs.existsSync(WEEKLY_PATH)) { fs.writeFileSync(WEEKLY_PATH, '[]', 'utf-8'); }
  return JSON.parse(fs.readFileSync(WEEKLY_PATH, 'utf-8'));
}
function saveWeeklyChallenges(d) { fs.writeFileSync(WEEKLY_PATH, JSON.stringify(d, null, 2), 'utf-8'); }

function getActiveWeekly(lang = 'tr') {
  const now = new Date();
  return getWeeklyChallenges().find(w =>
    w.lang === lang && w.active &&
    new Date(w.startDate) <= now && new Date(w.endDate) >= now
  ) || null;
}

function getWeeklyPlayed(userId, weekId, day) {
  const scores = getScores();
  const entry  = scores.find(s => s.userId === userId && s.weeklyId === weekId && s.weeklyDay === day && s.isWeekly);
  if (!entry) return { played: false };
  return { played: true, won: entry.won, attempts: entry.attempts };
}

function saveWeeklyPlay({ userId, username, weekId, day, won, attempts, wordLength, lang, category, xpEarned }) {
  const scores = getScores();
  scores.push({
    id: scores.length + 1,
    userId, username, won, attempts, wordLength, lang, category,
    isWeekly: true, weeklyId: weekId, weeklyDay: day,
    isDaily: false, isDuel: false, isTournament: false,
    xpEarned, date: new Date().toISOString(),
  });
  saveScores(scores);
}

// -----------------------------------------------
// TURNUVA
// -----------------------------------------------
const TOURNAMENTS_PATH = path.join(__dirname, 'tournaments.json');

function getTournaments() {
  if (!fs.existsSync(TOURNAMENTS_PATH)) { fs.writeFileSync(TOURNAMENTS_PATH, '[]', 'utf-8'); }
  return JSON.parse(fs.readFileSync(TOURNAMENTS_PATH, 'utf-8'));
}
function saveTournaments(d) { fs.writeFileSync(TOURNAMENTS_PATH, JSON.stringify(d, null, 2), 'utf-8'); }

function getActiveTournament(lang = 'tr') {
  const now = new Date();
  return getTournaments().find(t =>
    t.lang === lang && t.active &&
    new Date(t.startDate) <= now && new Date(t.endDate) >= now
  ) || null;
}

function getTournamentPlayed(userId, tournamentId, date) {
  const scores = getScores();
  const entry  = scores.find(s =>
    s.userId === userId && s.tournamentId === tournamentId &&
    s.isTournament && s.dailyDate === date
  );
  if (!entry) return { played: false };
  return { played: true, won: entry.won, attempts: entry.attempts };
}

function saveTournamentPlay({ userId, username, tournamentId, won, attempts, wordLength, lang, category, xpEarned, date }) {
  const scores = getScores();
  scores.push({
    id: scores.length + 1,
    userId, username, won, attempts, wordLength, lang, category,
    isTournament: true, tournamentId, dailyDate: date,
    isDaily: false, isDuel: false, isWeekly: false,
    xpEarned, date: new Date().toISOString(),
  });
  saveScores(scores);
  // Turnuva leaderboard güncelle
  const tournaments = getTournaments();
  const t = tournaments.find(t => t.id === tournamentId);
  if (t) {
    if (!t.leaderboard) t.leaderboard = [];
    const existing = t.leaderboard.find(e => e.userId === userId);
    if (existing) {
      existing.wins         += won ? 1 : 0;
      existing.totalAttempts += won ? attempts : 0;
      existing.played       += 1;
    } else {
      t.leaderboard.push({ userId, username, wins: won ? 1 : 0, played: 1, totalAttempts: won ? attempts : 0 });
    }
    saveTournaments(tournaments);
  }
}

function getTournamentLeaderboard(tournamentId, limit = 20) {
  const t = getTournaments().find(t => t.id === tournamentId);
  if (!t || !t.leaderboard) return [];
  return [...t.leaderboard]
    .sort((a, b) => b.wins - a.wins || a.totalAttempts - b.totalAttempts)
    .slice(0, limit)
    .map(e => ({
      ...e,
      avgAttempts: e.wins > 0 ? (e.totalAttempts / e.wins).toFixed(2) : '-',
    }));
}

// -----------------------------------------------
// JOKER — Satın alma & Kullanma
// -----------------------------------------------

const JOKER_SHOP = [
  { type: 'bomb', cost: 80,  icon: '💣', label: 'Bomba Jokeri' },
  { type: 'hint', cost: 50,  icon: '💡', label: 'Akıllı İpucu' },
];

/** Varsayılan joker envanteri */
function defaultJokers() {
  return { bomb: 1, hint: 2 };
}

/**
 * Kullanıcının joker envanterini ve XP'sini döner.
 */
function getUserJokers(userId) {
  const users = getUsers();
  const user  = users.find(u => u.id === userId);
  if (!user) return null;
  return {
    xp:     user.totalXp || 0,
    jokers: user.jokers || defaultJokers(),
  };
}

/**
 * Joker satın alır.
 * @returns {{ success, xp, jokers, error }}
 */
function buyJoker(userId, type, cost) {
  const users = getUsers();
  const user  = users.find(u => u.id === userId);
  if (!user) return { success: false, error: 'Kullanıcı bulunamadı.' };

  const xp = user.totalXp || 0;
  if (xp < cost) return { success: false, error: 'Yetersiz XP.' };

  if (!user.jokers) user.jokers = defaultJokers();
  if (!(type in user.jokers)) return { success: false, error: 'Geçersiz joker türü.' };

  user.totalXp = xp - cost;
  // xp alanını da senkronize tut
  user.xp = Math.max(0, (user.xp || 0) - cost);
  user.jokers[type] = (user.jokers[type] || 0) + 1;

  saveUsers(users);
  return { success: true, xp: user.totalXp, jokers: user.jokers };
}

/**
 * Joker kullanır (sayısını 1 azaltır).
 */
function useJoker(userId, type) {
  const users = getUsers();
  const user  = users.find(u => u.id === userId);
  if (!user) return { success: false, error: 'Kullanıcı bulunamadı.' };

  if (!user.jokers) user.jokers = defaultJokers();
  const count = user.jokers[type] || 0;
  if (count <= 0) return { success: false, error: `${type} jokeri kalmadı.` };

  user.jokers[type] = count - 1;
  saveUsers(users);
  return { success: true, jokers: user.jokers };
}

/**
 * addScore içinde jokerler kaydedilirken de envanter kontrol edilebilsin diye
 * kullanıcıya yeni kayıtta varsayılan joker verelim (migration).
 */
function ensureUserJokers(userId) {
  const users = getUsers();
  const user  = users.find(u => u.id === userId);
  if (!user) return;
  if (!user.jokers) {
    user.jokers = defaultJokers();
    saveUsers(users);
  }
}

// -----------------------------------------------
// SKOR — guesses alanı ile genişletilmiş addScore
// -----------------------------------------------
/**
 * Önceki addScore'u override etmek yerine yeni alan ekliyoruz.
 * guesses: [["correct","present","absent",...], ...] — her satır bir tahmin
 * emojiGrid: ["🟩🟨⬛🟩🟩", ...] — paylaşım formatı
 */

module.exports = {
  initializeDatabase, getCategories, getRandomWord, getAllWords,
  registerUser, loginUser,
  addScore, getLeaderboard, getUserStats,
  getDailyWord, getDailyResult,
  // XP & Level
  getUserXP, addUserXP, getUserBadges,
  // Joker
  JOKER_SHOP, getUserJokers, buyJoker, useJoker, ensureUserJokers,
  // Düello
  getDuels, saveDuels, createDuel, getDuelById, addDuelPlay,
  // Haftalık
  getWeeklyChallenges, saveWeeklyChallenges, getActiveWeekly,
  getWeeklyPlayed, saveWeeklyPlay,
  // Turnuva
  getTournaments, saveTournaments, getActiveTournament,
  getTournamentPlayed, saveTournamentPlay, getTournamentLeaderboard,
};
