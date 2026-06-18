// =============================================
// gameLogic.js - Oyun algoritmaları
// =============================================

const https     = require('https');
const { getCategories, getRandomWord } = require('./database');

// Türkçe karakter normalizasyonu
// Node.js'de toUpperCase() locale-aware DEĞİL:
//   'ı'.toUpperCase() → 'I'  ✓ doğru
//   'i'.toUpperCase() → 'I'  ✗ Türkçe'de 'İ' olmalı
// toLocaleUpperCase('tr-TR') bunu düzeltir.
function trUpper(str) {
  return str.toLocaleUpperCase('tr-TR');
}

// -----------------------------------------------
// TDK GTS DOĞRULAMA
// Kelimeyi TDK Güncel Türkçe Sözlük API'sine sorar.
// Sonuçları kısa süreyle önbellekte tutar (cache),
// böylece aynı kelime tekrar sorulmaz.
//
// API: https://sozluk.gov.tr/gts?ara=<kelime>
// Var    → dizi döner  (length > 0)
// Yoksa  → { "error": "Sonuç bulunamadı" } döner
// -----------------------------------------------

const tdkCache = new Map(); // kelime → { valid: bool, ts: Date.now() }
const CACHE_TTL = 60 * 60 * 1000; // 1 saat

/**
 * Verilen Türkçe kelimenin TDK'da var olup olmadığını kontrol eder.
 * @param {string} word - Küçük harf kelime (ör: "kalem")
 * @returns {Promise<boolean>}
 */
function validateWordTDK(word) {
  const key = word.toLowerCase();

  // Önbellekte taze veri varsa kullan
  const cached = tdkCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return Promise.resolve(cached.valid);
  }

  return new Promise((resolve) => {
    const url = `https://sozluk.gov.tr/gts?ara=${encodeURIComponent(key)}`;

    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Wordle-TR-Game)',
        'Accept':     'application/json',
      },
      timeout: 5000,
    }, (res) => {
      let raw = '';
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        try {
          const data = JSON.parse(raw);
          // Dizi ve dolu → kelime var; nesne ya da boş dizi → yok
          const valid = Array.isArray(data) && data.length > 0;
          tdkCache.set(key, { valid, ts: Date.now() });
          resolve(valid);
        } catch {
          // JSON parse hatası → TDK'ya ulaşılamadı, geçerli say
          resolve(true);
        }
      });
    });

    req.on('error',   () => resolve(true)); // Ağ hatası → geçerli say (oyun durmasın)
    req.on('timeout', () => { req.destroy(); resolve(true); }); // Timeout → geçerli say
  });
}

/**
 * Kategoriye, uzunluğa ve dile göre kelime çeker.
 */
function fetchWord(category, length = 5, lang = 'tr') {
  return getRandomWord(category, length, lang);
}

/**
 * Tahmini hedef kelimeyle karşılaştırır.
 *
 * YEŞİL (correct) : Harf doğru, konum doğru
 * SARI  (present) : Harf var ama konum yanlış
 * GRİ   (absent)  : Harf hiç yok
 *
 * Çoklu harf güvenliği (TARAK / KAPPA):
 *   1. Önce tüm yeşiller işaretlenir, kotası düşülür.
 *   2. Kalan kotaya göre sarı/gri atanır.
 */
function checkGuess(guess, target) {
  // Türkçe locale-aware büyük harf dönüşümü (ı→I, i→İ karışıklığını önler)
  const guessArr  = trUpper(guess).split('');
  const targetArr = trUpper(target).split('');
  const result    = Array(guessArr.length).fill(null);

  const letterPool = {};
  for (const ch of targetArr) {
    letterPool[ch] = (letterPool[ch] || 0) + 1;
  }

  // Aşama 1 — Yeşil
  for (let i = 0; i < guessArr.length; i++) {
    if (guessArr[i] === targetArr[i]) {
      result[i] = { letter: guessArr[i], status: 'correct' };
      letterPool[guessArr[i]]--;
    }
  }

  // Aşama 2 — Sarı / Gri
  for (let i = 0; i < guessArr.length; i++) {
    if (result[i] !== null) continue;
    const ch = guessArr[i];
    if (letterPool[ch] && letterPool[ch] > 0) {
      result[i] = { letter: ch, status: 'present' };
      letterPool[ch]--;
    } else {
      result[i] = { letter: ch, status: 'absent' };
    }
  }

  return result;
}

/**
 * Bomba Jokeri: hedefte olmayan, henüz denenmemiş 3 harf döner.
 * @param {string}   target
 * @param {string[]} usedLetters
 * @param {string}   lang         - 'tr' veya 'en'
 */
function getBombHint(target, usedLetters = [], lang = 'tr') {
  const targetSet = new Set(trUpper(target).split(''));
  const usedSet   = new Set(usedLetters.map(l => trUpper(l)));

  const alphabet = lang === 'en'
    ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
    : 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ'.split('');

  const candidates = alphabet.filter(ch => !targetSet.has(ch) && !usedSet.has(ch));

  // Fisher-Yates karıştır
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  return candidates.slice(0, 3);
}

/**
 * Kelime arama: prefix veya içerik eşleşmesine göre sonuç döner.
 * @param {string} query  - Büyük harf sorgu (örn: "KAL")
 * @param {string} lang   - 'tr' | 'en'
 * @returns {{ word: string, category: string, length: number }[]}
 */
function searchWords(query, lang = 'tr') {
  const { getAllWords } = require('./database');
  const q = trUpper(query);
  const allWords = getAllWords();

  const seen = new Set();
  const results = [];

  for (const row of allWords) {
    if (row.lang !== lang) continue;
    const w = trUpper(row.word);
    if (w.startsWith(q) && !seen.has(w)) {
      seen.add(w);
      results.push({ word: trUpper(row.word), category: row.category, length: row.length });
    }
  }

  for (const row of allWords) {
    if (row.lang !== lang) continue;
    const w = trUpper(row.word);
    if (w.includes(q) && !seen.has(w)) {
      seen.add(w);
      results.push({ word: trUpper(row.word), category: row.category, length: row.length });
    }
  }

  return results.slice(0, 12);
}

/**
 * TDK GTS API'den kelimenin tanımlarını çeker.
 * @param {string} word — küçük harf kelime
 * @returns {Promise<string[]>} — anlamlar dizisi (max 5)
 */
const defCache = new Map();

function getWordDefinition(word) {
  const key = word.toLowerCase();
  const cached = defCache.get(key);
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return Promise.resolve(cached.defs);
  }

  return new Promise((resolve) => {
    const url = `https://sozluk.gov.tr/gts?ara=${encodeURIComponent(key)}`;
    const req = https.get(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Wordle-TR-Game)', 'Accept': 'application/json' },
      timeout: 5000,
    }, (res) => {
      let raw = '';
      res.on('data', c => { raw += c; });
      res.on('end', () => {
        try {
          const data = JSON.parse(raw);
          if (!Array.isArray(data) || data.length === 0) { resolve([]); return; }
          const anlamlar = data[0].anlamlarListe || [];
          const defs = anlamlar.slice(0, 5).map((a, i) => ({
            num:  i + 1,
            text: a.anlam || '',
            type: a.ozelliklerListe?.[0]?.tam_adi || '',
          })).filter(d => d.text);
          defCache.set(key, { defs, ts: Date.now() });
          resolve(defs);
        } catch { resolve([]); }
      });
    });
    req.on('error',   () => resolve([]));
    req.on('timeout', () => { req.destroy(); resolve([]); });
  });
}

/**
 * XP hesaplama
 */
function calcXP({ won, attempts, isDaily, isWeekly, isDuel, isTournament, difficulty, usedBomb }) {
  let xp = 10;
  if (!won) return xp;
  const attemptBonus = [0, 150, 100, 70, 50, 35, 20];
  xp += attemptBonus[Math.min(attempts, 6)] || 10;
  xp += 30;
  if (isDaily)      xp += 50;
  if (isWeekly)     xp += 200;
  if (isDuel)       xp += 60;
  if (isTournament) xp += 100;
  if (!usedBomb)    xp += 20;
  if (difficulty === 'hard') xp = Math.floor(xp * 1.5);
  return xp;
}

/**
 * Akıllı İpucu — kelimeye özgü, gerçekten yol gösterici ipuçları
 *
 * Her kelime için farklı ipuçları üretir:
 *   - hintIndex 0: İlk harf + kategori ipucu (kategoriden anlamlı bilgi)
 *   - hintIndex 1: Sesli harflerin pozisyonları (sayı değil, tam yerler)
 *   - hintIndex 2: Kelimenin ikinci harfi + kelime uzunluğundan az 1 harf açıklaması
 *   - hintIndex 3: Harf tekrarı varsa hangisi, yoksa ünsüz yapı
 */
async function getSmartHint(target, hintIndex, lang) {
  const word    = target.toLocaleUpperCase('tr-TR');
  const letters = [...word];
  const len     = letters.length;
  const isTR    = lang !== 'en';

  const VOWELS_TR = new Set(['A','E','I','İ','O','Ö','U','Ü']);
  const VOWELS_EN = new Set(['A','E','I','O','U']);
  const vowelSet  = isTR ? VOWELS_TR : VOWELS_EN;

  // ── Yardımcılar ──────────────────────────────────────────
  const isVowel = ch => vowelSet.has(ch);

  // Harflerin frekans haritası
  const freq = {};
  for (const ch of letters) freq[ch] = (freq[ch] || 0) + 1;

  // Tekrarlanan harf varsa hangisi?
  const dupLetters = Object.entries(freq).filter(([,c]) => c > 1).map(([ch]) => ch);
  const hasDup     = dupLetters.length > 0;

  // Sesli harflerin index'leri (1-tabanlı, okunabilir)
  const vowelPositions = letters
    .map((ch, i) => isVowel(ch) ? i + 1 : null)
    .filter(p => p !== null);

  // Ünsüz harfler
  const consonants = letters.filter(ch => !isVowel(ch));

  // ── İpucu seçimi ──────────────────────────────────────────
  switch (hintIndex) {

    case 0: {
      // İpucu 1: Sadece ilk ve son harf — kelime uzunluğu söylenmiyor
      const first = letters[0];
      const last  = letters[len - 1];
      return {
        type: 'first_last',
        answer: { first, last },
        question: `Kelimenin ilk ve son harfi nedir?`,
      };
    }

    case 1: {
      // İpucu 2: Seslilerin pozisyonları — sadece hangi sırada olduğu
      if (vowelPositions.length > 0) {
        return {
          type: 'vowel_positions',
          answer: { positions: vowelPositions },
          question: `Sesli harfler hangi pozisyonlarda?`,
        };
      } else {
        const midIdx = Math.floor(len / 2);
        return {
          type: 'middle_letter',
          answer: { letter: letters[midIdx], pos: midIdx + 1 },
          question: `Ortadaki harf nedir?`,
        };
      }
    }

    case 2: {
      // İpucu 3: Tekrarlanan harf varsa hangisi ve kaç kez, yoksa 2. harf
      if (hasDup) {
        const dupCh    = dupLetters[0];
        const dupCount = freq[dupCh];
        return {
          type: 'duplicate_reveal',
          answer: { letter: dupCh, count: dupCount },
          question: `Tekrarlanan harf var mı?`,
        };
      } else {
        return {
          type: 'second_letter',
          answer: { letter: letters[1], pos: 2 },
          question: `2. harf nedir?`,
        };
      }
    }

    case 3: {
      // İpucu 4: Son iki harf
      const secondLast = letters[len - 2];
      const last       = letters[len - 1];
      return {
        type: 'last_two',
        answer: { secondLast, last },
        question: `Kelimenin son iki harfi nedir?`,
      };
    }

    default:
      return null;
  }
}

module.exports = { fetchWord, getCategories, checkGuess, getBombHint, validateWordTDK, searchWords, getWordDefinition, calcXP, getSmartHint };

