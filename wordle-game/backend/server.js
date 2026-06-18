// =============================================
// server.js — Express API
// =============================================

const express   = require('express');
const cors      = require('cors');
const path      = require('path');
const rateLimit = require('express-rate-limit');

const {
  initializeDatabase, registerUser, loginUser,
  addScore, getLeaderboard, getUserStats,
  getDailyWord, getDailyResult,
  getUserXP, addUserXP, getUserBadges,
  JOKER_SHOP, getUserJokers, buyJoker, useJoker, ensureUserJokers,
  createDuel, getDuelById, addDuelPlay, getDuels,
  getActiveWeekly, getWeeklyPlayed, saveWeeklyPlay,
  getActiveTournament, getTournamentPlayed, saveTournamentPlay, getTournamentLeaderboard,
} = require('./database');

const { fetchWord, getCategories, checkGuess, getBombHint, validateWordTDK, searchWords, getWordDefinition, calcXP, getSmartHint } = require('./gameLogic');

const { v4: uuidv4 } = require('uuid');

const app  = express();
const PORT = process.env.PORT || 3000;

// ---- Middleware ----
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// ---- Rate limiting — Auth endpointleri ----
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 dakika
  max: 20,                   // maksimum 20 istek
  message: { error: 'Çok fazla deneme. Lütfen 15 dakika bekleyin.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// ---- Rate limiting — Tahmin endpointi ----
const guessLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 dakika
  max: 60,
  message: { error: 'Çok hızlı tahmin gönderiyorsunuz.' },
});

initializeDatabase();

// =============================================
// AUTH
// =============================================
app.post('/api/register', authLimiter, async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password)          return res.status(400).json({ error: 'Kullanıcı adı ve şifre gerekli.' });
  if (username.trim().length < 3)      return res.status(400).json({ error: 'Kullanıcı adı en az 3 karakter olmalı.' });
  if (password.length < 4)             return res.status(400).json({ error: 'Şifre en az 4 karakter olmalı.' });

  const result = await registerUser(username.trim(), password);
  if (!result.success) return res.status(409).json({ error: result.error });
  res.status(201).json({ message: 'Kayıt başarılı.', user: result.user });
});

app.post('/api/login', authLimiter, async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Kullanıcı adı ve şifre gerekli.' });

  const result = await loginUser(username.trim(), password);
  if (!result.success) return res.status(401).json({ error: result.error });
  res.json({ message: 'Giriş başarılı.', user: result.user });
});

// =============================================
// OYUN
// =============================================
app.get('/api/categories', (req, res) => {
  try {
    res.json({ categories: getCategories(req.query.lang || 'tr') });
  } catch { res.status(500).json({ error: 'Kategoriler alınamadı.' }); }
});

app.get('/api/new-game', (req, res) => {
  try {
    const category = req.query.category || null;
    const length   = parseInt(req.query.length) || 5;
    const lang     = req.query.lang || 'tr';
    const wordRow  = fetchWord(category, length, lang);
    if (!wordRow) return res.status(404).json({ error: `"${category || 'Genel'}" kategorisinde ${length} harfli kelime bulunamadı.` });
    res.json({ word: wordRow.word, length: wordRow.length, category: wordRow.category, lang: wordRow.lang });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Yeni oyun başlatılamadı.' }); }
});

app.post('/api/guess', guessLimiter, async (req, res) => {
  try {
    const { guess, target, lang = 'tr', category = '' } = req.body;
    if (!guess || !target)          return res.status(400).json({ error: 'guess ve target gerekli.' });
    if (guess.length !== target.length) return res.status(400).json({ error: `Tahmin ${target.length} harf olmalı.` });

    // ---- TDK Doğrulaması DEVRE DIŞI ----
    // Oyun kendi kelime listesini kullanır, TDK kontrolü yapılmaz.
    // const TDK_ONLY_CATEGORIES = new Set(['genel', '']); // küçük harf
    // const shouldCheckTDK = lang === 'tr' && TDK_ONLY_CATEGORIES.has(category.toLowerCase());

    // if (shouldCheckTDK) {
    //   const isValid = await validateWordTDK(guess);
    //   if (!isValid) return res.status(422).json({
    //     error: `"${guess.toUpperCase()}" TDK sözlüğünde bulunamadı.`,
    //     notInDictionary: true,
    //   });
    // }

    const result = checkGuess(guess, target);
    const isWin  = result.every(r => r.status === 'correct');
    res.json({ result, isWin });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Tahmin işlenemedi.' }); }
});

app.post('/api/bomb-hint', (req, res) => {
  try {
    const { target, usedLetters = [], lang = 'tr' } = req.body;
    if (!target) return res.status(400).json({ error: 'target gerekli.' });
    res.json({ eliminatedLetters: getBombHint(target, usedLetters, lang) });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Joker ipucu alınamadı.' }); }
});

// =============================================
// SKOR
// =============================================
app.post('/api/score', async (req, res) => {
  try {
    const { userId, username, won, attempts, wordLength, lang, category,
            guesses, emojiGrid, word, difficulty } = req.body;
    if (!userId || !username) return res.status(400).json({ error: 'userId ve username gerekli.' });
    ensureUserJokers(userId);
    const result = addScore({ userId, username, won, attempts, wordLength, lang, category,
                              guesses: guesses || [], emojiGrid: emojiGrid || [],
                              word: word || null, difficulty: difficulty || 'normal' });
    res.json({ message: 'Skor kaydedildi.', streak: result.streak, bestStreak: result.bestStreak });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Skor kaydedilemedi.' }); }
});

app.get('/api/leaderboard', (req, res) => {
  try {
    res.json({ leaderboard: getLeaderboard(parseInt(req.query.limit) || 20) });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Skor tablosu alınamadı.' }); }
});

// GET /api/search?q=<query>&lang=<tr|en> — Kelime arama
app.get('/api/search', (req, res) => {
  try {
    const q    = (req.query.q || '').trim().toUpperCase().replace(/\s+/g, '');
    const lang = req.query.lang || 'tr';
    if (q.length < 2) return res.json({ results: [] });

    const { searchWords } = require('./gameLogic');
    const results = searchWords(q, lang).slice(0, 8);
    res.json({ results });
  } catch (err) {
    console.error(err);
    res.status(500).json({ results: [] });
  }
});

// GET /api/stats/:userId — Kişisel istatistikler
app.get('/api/stats/:userId', (req, res) => {
  try {
    const userId = parseInt(req.params.userId);
    if (!userId) return res.status(400).json({ error: 'Geçersiz userId.' });
    res.json(getUserStats(userId));
  } catch (err) { console.error(err); res.status(500).json({ error: 'İstatistikler alınamadı.' }); }
});

// =============================================
// GÜNLÜK KELİME MODU
// =============================================
app.get('/api/daily', (req, res) => {
  try {
    const lang   = req.query.lang   || 'tr';
    const length = parseInt(req.query.length) || 5;
    const word   = getDailyWord(lang, length);
    if (!word) return res.status(404).json({ error: 'Günlük kelime bulunamadı.' });
    res.json(word);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Günlük kelime alınamadı.' }); }
});

app.get('/api/daily/played', (req, res) => {
  try {
    const userId = parseInt(req.query.userId);
    const lang   = req.query.lang   || 'tr';
    const length = parseInt(req.query.length) || 5;
    if (!userId) return res.json({ played: false });
    const result = getDailyResult(userId, lang, length);
    res.json(result);
  } catch (err) { res.json({ played: false }); }
});

app.post('/api/daily/score', async (req, res) => {
  try {
    const { userId, username, won, attempts, wordLength, lang, category, dailyDate,
            guesses, emojiGrid, word, difficulty } = req.body;
    if (!userId || !username) return res.status(400).json({ error: 'userId ve username gerekli.' });
    ensureUserJokers(userId);
    const result = addScore({ userId, username, won, attempts, wordLength, lang, category, dailyDate,
                              guesses: guesses || [], emojiGrid: emojiGrid || [],
                              word: word || null, difficulty: difficulty || 'normal' });
    res.json({ message: 'Günlük skor kaydedildi.', streak: result.streak, bestStreak: result.bestStreak });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Skor kaydedilemedi.' }); }
});

// =============================================
// KELİME TANIMI (TDK)
// =============================================
app.get('/api/definition', async (req, res) => {
  try {
    const word = (req.query.word || '').toLowerCase().trim();
    if (!word) return res.json({ definitions: [] });
    const defs = await getWordDefinition(word);
    res.json({ definitions: defs });
  } catch (err) { console.error(err); res.json({ definitions: [] }); }
});

// =============================================
// XP & SEVİYE
// =============================================
app.get('/api/user/:userId/xp', (req, res) => {
  try {
    const data = getUserXP(parseInt(req.params.userId));
    if (!data) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    res.json(data);
  } catch (err) { res.status(500).json({ error: 'XP alınamadı.' }); }
});

app.post('/api/user/:userId/xp', (req, res) => {
  try {
    const { xpEarned } = req.body;
    const result = addUserXP(parseInt(req.params.userId), xpEarned || 0);
    if (!result) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    res.json(result);
  } catch (err) { res.status(500).json({ error: 'XP güncellenemedi.' }); }
});

app.get('/api/user/:userId/badges', (req, res) => {
  try {
    res.json({ badges: getUserBadges(parseInt(req.params.userId)) });
  } catch (err) { res.status(500).json({ error: 'Rozetler alınamadı.' }); }
});

// =============================================
// JOKER MAĞAZASI
// =============================================
const jokerLimiter = rateLimit({ windowMs: 60*1000, max: 30 });

// GET /api/joker/shop — Sabit fiyat listesi
app.get('/api/joker/shop', (req, res) => {
  res.json({ items: JOKER_SHOP });
});

// POST /api/joker/buy
app.post('/api/joker/buy', jokerLimiter, (req, res) => {
  try {
    const { userId, type, cost } = req.body;
    if (!userId || !type || cost === undefined)
      return res.status(400).json({ error: 'userId, type ve cost gerekli.' });
    const validItem = JOKER_SHOP.find(i => i.type === type);
    if (!validItem) return res.status(400).json({ error: 'Geçersiz joker türü.' });
    const result = buyJoker(parseInt(userId), type, cost);
    if (!result.success) return res.status(400).json({ error: result.error });
    res.json({ xp: result.xp, jokers: result.jokers });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Satın alma başarısız.' }); }
});

// POST /api/joker/use
app.post('/api/joker/use', jokerLimiter, (req, res) => {
  try {
    const { userId, type } = req.body;
    if (!userId || !type)
      return res.status(400).json({ error: 'userId ve type gerekli.' });
    const result = useJoker(parseInt(userId), type);
    if (!result.success) return res.status(400).json({ error: result.error });
    res.json({ jokers: result.jokers });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Joker kullanılamadı.' }); }
});

// =============================================
// AKILLI İPUCU
// =============================================
const hintLimiter = rateLimit({ windowMs: 60*1000, max: 30 });

app.post('/api/smart-hint', hintLimiter, async (req, res) => {
  try {
    const { target, hintIndex, lang = 'tr', usedHints = [] } = req.body;
    if (!target) return res.status(400).json({ error: 'target gerekli.' });
    if (usedHints.includes(hintIndex)) return res.status(400).json({ error: 'Bu ipucu zaten kullanıldı.' });
    const hint = await getSmartHint(target, hintIndex, lang);
    if (!hint) return res.status(400).json({ error: 'Geçersiz ipucu indeksi.' });
    res.json({ hint, cost: '1 ipucu hakkı' });
  } catch (err) { res.status(500).json({ error: 'İpucu alınamadı.' }); }
});

// =============================================
// DÜELLO MODU
// =============================================
const duelCreateLimiter = rateLimit({ windowMs: 60*60*1000, max: 5 });

app.post('/api/duel/create', duelCreateLimiter, async (req, res) => {
  try {
    const { userId, username, word, wordLength, lang = 'tr', category = '' } = req.body;
    if (!word || !userId) return res.status(400).json({ error: 'word ve userId gerekli.' });
    const duelId = uuidv4();
    const duel   = createDuel({ id: duelId, creatorId: userId, creatorUsername: username, word: word.toLocaleUpperCase('tr-TR'), wordLength: wordLength || word.length, lang, category });
    res.json({ duelId, expiresAt: duel.expiresAt, link: `#duel/${duelId}` });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Düello oluşturulamadı.' }); }
});

app.get('/api/duel/:duelId', (req, res) => {
  try {
    const duel = getDuelById(req.params.duelId);
    if (!duel) return res.status(404).json({ error: 'Düello bulunamadı.' });
    if (new Date(duel.expiresAt) < new Date()) return res.status(410).json({ error: 'Düello süresi doldu.' });
    const userId = parseInt(req.query.userId) || 0;
    const alreadyPlayed = duel.plays.some(p => p.userId === userId);
    // Kelimeyi gizle
    res.json({ wordLength: duel.wordLength, lang: duel.lang, category: duel.category, creatorUsername: duel.creatorUsername, expiresAt: duel.expiresAt, playCount: duel.plays.length, maxPlays: duel.maxPlays, alreadyPlayed });
  } catch (err) { res.status(500).json({ error: 'Düello alınamadı.' }); }
});

app.post('/api/duel/:duelId/guess', async (req, res) => {
  try {
    const duel = getDuelById(req.params.duelId);
    if (!duel) return res.status(404).json({ error: 'Düello bulunamadı.' });
    if (new Date(duel.expiresAt) < new Date()) return res.status(410).json({ error: 'Süre doldu.' });
    const { guess } = req.body;
    if (!guess) return res.status(400).json({ error: 'guess gerekli.' });
    const result = checkGuess(guess, duel.word);
    const isWin  = result.every(r => r.status === 'correct');
    res.json({ result, isWin });
  } catch (err) { res.status(500).json({ error: 'Tahmin işlenemedi.' }); }
});

app.post('/api/duel/:duelId/score', (req, res) => {
  try {
    const duel = getDuelById(req.params.duelId);
    if (!duel) return res.status(404).json({ error: 'Düello bulunamadı.' });
    const { userId, username, won, attempts, difficulty = 'normal', usedBomb = false } = req.body;
    addDuelPlay(req.params.duelId, { userId: parseInt(userId), username, won, attempts });
    const xpEarned = calcXP({ won, attempts, isDuel: true, difficulty, usedBomb });
    const xpResult = addUserXP(parseInt(userId), xpEarned);
    const scoreResult = addScore({ userId: parseInt(userId), username, won, attempts, wordLength: duel.wordLength, lang: duel.lang, category: duel.category });
    res.json({ xpEarned, ...xpResult, streak: scoreResult.streak });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Skor kaydedilemedi.' }); }
});

app.get('/api/duel/:duelId/leaderboard', (req, res) => {
  try {
    const duel = getDuelById(req.params.duelId);
    if (!duel) return res.status(404).json({ error: 'Düello bulunamadı.' });
    const sorted = [...duel.plays].sort((a, b) => {
      if (a.won && !b.won) return -1;
      if (!a.won && b.won) return 1;
      return a.attempts - b.attempts;
    });
    res.json({ plays: sorted });
  } catch (err) { res.status(500).json({ error: 'Leaderboard alınamadı.' }); }
});

// =============================================
// HAFTALIK CHALLENGE
// =============================================
app.get('/api/weekly', (req, res) => {
  try {
    const lang    = req.query.lang || 'tr';
    const weekly  = getActiveWeekly(lang);
    if (!weekly) return res.json({ active: false });
    const userId  = parseInt(req.query.userId) || 0;
    const today   = new Date();
    const startDay = new Date(weekly.startDate);
    const dayIndex = Math.floor((today - startDay) / (24*60*60*1000));
    const completedDays = weekly.words.map((_,i) => {
      const r = getWeeklyPlayed(userId, weekly.id, i+1);
      return r.played ? { day: i+1, won: r.won } : null;
    }).filter(Boolean);
    res.json({ ...weekly, words: weekly.words.map(w => ({ day: w.day, length: w.length, category: w.category })), currentDay: dayIndex + 1, completedDays });
  } catch (err) { res.status(500).json({ error: 'Haftalık challenge alınamadı.' }); }
});

app.get('/api/weekly/day', (req, res) => {
  try {
    const { weekId, lang = 'tr' } = req.query;
    const day = parseInt(req.query.day);
    const weekly = getActiveWeekly(lang);
    if (!weekly || weekly.id !== weekId) return res.status(404).json({ error: 'Challenge bulunamadı.' });
    const today    = new Date();
    const startDay = new Date(weekly.startDate);
    const currentDay = Math.floor((today - startDay) / (24*60*60*1000)) + 1;
    if (day > currentDay) return res.status(403).json({ error: 'Bu güne henüz erişilemiyor.' });
    const wordData = weekly.words.find(w => w.day === day);
    if (!wordData) return res.status(404).json({ error: 'Kelime bulunamadı.' });
    res.json({ word: wordData.word, length: wordData.length, category: wordData.category, lang });
  } catch (err) { res.status(500).json({ error: 'Haftalık kelime alınamadı.' }); }
});

app.post('/api/weekly/score', (req, res) => {
  try {
    const { userId, username, weekId, day, won, attempts, wordLength, lang, category, difficulty = 'normal', usedBomb = false } = req.body;
    if (!userId || !weekId) return res.status(400).json({ error: 'userId ve weekId gerekli.' });
    const xpEarned = calcXP({ won, attempts, isWeekly: true, difficulty, usedBomb });
    saveWeeklyPlay({ userId: parseInt(userId), username, weekId, day: parseInt(day), won, attempts, wordLength, lang, category, xpEarned });
    const xpResult = addUserXP(parseInt(userId), xpEarned);
    res.json({ xpEarned, ...xpResult });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Haftalık skor kaydedilemedi.' }); }
});

app.get('/api/weekly/played', (req, res) => {
  try {
    const { userId, weekId, day } = req.query;
    res.json(getWeeklyPlayed(parseInt(userId), weekId, parseInt(day)));
  } catch (err) { res.json({ played: false }); }
});

// =============================================
// TURNUVA
// =============================================
app.get('/api/tournament/active', (req, res) => {
  try {
    const lang = req.query.lang || 'tr';
    const t    = getActiveTournament(lang);
    if (!t) return res.json({ active: false });
    res.json({ id: t.id, title: t.title, category: t.category, lang: t.lang, wordLength: t.wordLength, startDate: t.startDate, endDate: t.endDate, wordCount: t.words.length, active: true });
  } catch (err) { res.status(500).json({ error: 'Turnuva alınamadı.' }); }
});

app.get('/api/tournament/:id/today', (req, res) => {
  try {
    const lang  = req.query.lang || 'tr';
    const t     = getActiveTournament(lang);
    if (!t || t.id !== req.params.id) return res.status(404).json({ error: 'Turnuva bulunamadı.' });
    const today     = new Date();
    const startDay  = new Date(t.startDate);
    const dayIndex  = Math.floor((today - startDay) / (24*60*60*1000));
    const wordData  = t.words[dayIndex % t.words.length];
    const todayStr  = today.toISOString().slice(0, 10);
    // Yeni format: {word, length, category} — Eski format: string
    const word     = typeof wordData === 'object' ? wordData.word     : wordData;
    const length   = typeof wordData === 'object' ? wordData.length   : (t.wordLength || 5);
    const category = typeof wordData === 'object' ? wordData.category : (t.category || 'Genel');
    res.json({ word, length, category, lang, date: todayStr });
  } catch (err) { res.status(500).json({ error: 'Turnuva kelimesi alınamadı.' }); }
});

app.post('/api/tournament/:id/score', (req, res) => {
  try {
    const { userId, username, won, attempts, wordLength, lang, category, difficulty = 'normal', usedBomb = false } = req.body;
    const date = new Date().toISOString().slice(0, 10);
    const xpEarned = calcXP({ won, attempts, isTournament: true, difficulty, usedBomb });
    saveTournamentPlay({ userId: parseInt(userId), username, tournamentId: req.params.id, won, attempts, wordLength, lang, category, xpEarned, date });
    const xpResult = addUserXP(parseInt(userId), xpEarned);
    res.json({ xpEarned, ...xpResult });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Turnuva skoru kaydedilemedi.' }); }
});

app.get('/api/tournament/:id/leaderboard', (req, res) => {
  try {
    res.json({ leaderboard: getTournamentLeaderboard(req.params.id, parseInt(req.query.limit) || 20) });
  } catch (err) { res.status(500).json({ error: 'Leaderboard alınamadı.' }); }
});

app.get('/api/tournament/played', (req, res) => {
  try {
    const { userId, tournamentId, date } = req.query;
    res.json(getTournamentPlayed(parseInt(userId), tournamentId, date));
  } catch (err) { res.json({ played: false }); }
});

app.listen(PORT, () => {
  console.log(`🟢 Wordle sunucusu çalışıyor → http://localhost:${PORT}`);
});
