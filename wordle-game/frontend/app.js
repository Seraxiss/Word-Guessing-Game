// =============================================
// app.js — Wordle TR/EN | Full Feature Engine
// Yeni: Ses, Zamanlayıcı, İstatistik, Streak,
//        Paylaşım, Şifre Göster, bcrypt Auth,
//        Günlük Mod, Zorluk, Toast, Kelime Tanımı
// =============================================

const API = 'http://localhost:3000/api';

let session  = { userId: null, username: null };
let settings = { lang: 'tr', length: 5, category: '', sound: true, mode: 'classic', difficulty: 'normal' };

const state = {
  targetWord: '', wordLength: 5, maxAttempts: 6, initialMaxAttempts: 6,
  currentRow: 0, currentCol: 0, currentGuess: [],
  gameOver: false, _submitting: false, bombCount: 1,
  usedLetters: new Set(), keyStatus: {},
  lang: 'tr', category: '',
  guessHistory: [],
  rawGuessHistory: [],   // [["correct","present","absent",...], ...]
  timerSec: 0,
  mode: 'classic',
  difficulty: 'normal',
  dailyDate: null,
  greenPositions: {},
  yellowLetters: new Set(),
};

// Kelime uzunluğu + zorluğa göre tahmin hakkı (tüm modlar için tek kaynak)
function calcMaxAttempts(wordLength, difficulty = 'normal') {
  let base;
  switch (wordLength) {
    case 3:  base = 5; break;
    case 4:  base = 5; break;
    case 5:  base = 6; break;
    case 6:  base = 7; break;
    case 7:  base = 8; break;
    default: base = Math.min(8, Math.max(5, wordLength + 1)); break;
  }
  return difficulty === 'easy' ? base + 2 : base;
}

function getRemainingAttempts() {
  return Math.max(0, state.maxAttempts - state.currentRow);
}

function canPlayTurn() {
  return !state.gameOver && !state._submitting && state.currentRow < state.maxAttempts;
}

function triggerGameLoss() {
  if (state.gameOver) return;
  state.gameOver = true;
  state._submitting = false;
  state.currentGuess = [];
  stopTimer();
  const usedAttempts = state.maxAttempts;
  gsap.delayedCall(0.6, () => {
    showMessage(t('lose', state.targetWord), 'error');
    SFX.lose();
    showToast('error', '😔 Kaybettin', `Kelime: ${state.targetWord}`);
    gsap.to('.tile', { scale: 0.9, opacity: 0.5, duration: 0.6, stagger: { amount: 0.4, from: 'end' }, ease: 'power2.in' });
    const sr = saveScore(false, usedAttempts);
    sr.then(r => {
      showEndPanel(false, usedAttempts, r);
      fetchWordDefinition(state.targetWord);
      if (r.xpResult) showXPSummary(r.xpResult, false, usedAttempts, r.usedBomb);
    });
  });
}

// =============================================
// GSAP CUSTOM EASE
// =============================================
CustomEase.create('elasticPop',  'M0,0 C0.14,0 0.27,0.01 0.4,0.44 0.55,0.88 0.7,1.18 0.8,1.1 0.9,1.02 1,1 1,1');
CustomEase.create('softBounce',  'M0,0 C0.22,0 0.36,1.36 0.5,1.1 0.64,0.84 0.78,1.05 0.88,1.02 0.96,1 1,1 1,1');
CustomEase.create('snappySlide', 'M0,0 C0.08,0 0.18,0.3 0.28,0.7 0.42,1.08 0.6,1.04 0.8,1.02 0.9,1.01 1,1 1,1');

// =============================================
// ÇEVİRİ
// =============================================
const T = {
  tr: {
    wordLen:'Kaç Harfli?', category:'Kategori', random:'Rastgele',
    startBtn:'Oyunu Başlat', bombLabel:'Bomba Jokeri',
    eliminated:'💣 Ele atılan harfler:',
    guessShort:(n)=>`Kelime ${n} harf olmalı!`,
    win:'🎉 Tebrikler! Doğru kelime!', lose:(w)=>`Kelime: ${w}`,
    serverErr:'Sunucu hatası.', noHint:'Elenecek harf kalmadı!',
    notInDict:(w)=>`"${w}" geçersiz kelime!`,
    lbTitle:'Skor Tablosu', lbPlayed:'Oynanan', lbWins:'Galibiyet',
    lbRate:'Oran %', lbAvg:'Ort. Deneme', lbEmpty:'Henüz kayıt yok.',
    langBadge:'TR', newGame:'Yeni Oyun',
    statsTitle:'İstatistiklerim',
    statPlayed:'Oynadı', statWins:'Kazandı', statRate:'Oran %', statAvg:'Ort.',
    distTitle:'Tahmin Dağılımı',
    streakLabel:'Mevcut Seri', bestStreakLabel:'En İyi Seri',
    recentTitle:'Son Oyunlar',
    soundLabel:'Ses Efektleri',
    shareText:(w,n)=>`Lexicon TR — ${w} — ${n} denemede!`,
    copied:'Panoya kopyalandı ✓',
    streakMsg:(n)=>`🔥 ${n} oyun serisi!`,
    newBest:'🏅 Yeni rekor seri!',
    // Mod & Zorluk
    modeLabel:'Oyun Modu', modeClassic:'🎮 Klasik', modeDaily:'📅 Günlük',
    diffLabel:'Zorluk',
    diffEasy:'😊 Kolay', diffNormal:'🎯 Normal', diffHard:'🔥 Zor',
    diffHintEasy:'Kolay: 7 tahmin hakkı, ekstra joker.',
    diffHintNormal:'Normal: 6 tahmin, standart kurallar.',
    diffHintHard:'Zor: İpuçlarını kullanmak zorundasın!',
    dailyTitle:'Bugünün Kelimesi',
    dailySub:'Her gün yeni bir kelime, herkes aynı soruyu çözüyor.',
    dailyPlayed:'✓ Bugün oynadın',
    dailyAlready:'Bugünkü kelimeyi zaten oynadın!',
    hardViolation:'Zor mod: önceki ipuçlarını kullanmalısın!',
    defTitle:(w)=>`${w} — Anlamı`,
    defLoading:'Tanım yükleniyor…',
    defNotFound:'Bu kelime için tanım bulunamadı.',
    // Yeni çeviriler
    hintLabel:'İpucu',
    shopBtn:'Joker Mağazası',
    quitBtn:'Oyunu Sonlandır',
    backToHome:'Ana Sayfaya Dön',
    playAgain:'Tekrar Oyna',
    copyBtn:'Kopyala',
    weekly:'Haftalık',
    tournament:'Turnuva',
    duel:'Düello',
    weeklyTitle:'Haftalık Challenge',
    weeklySub:'7 günlük kelime serisi',
    tournamentTitle:'Turnuva',
    tournamentSub:'Kategori yarışması',
    duelTitle:'Düello Modu',
    duelSub:'Arkadaşlarınla kelime düellosu',
    createDuel:'Düello Oluştur',
    joinDuel:'Linki Gir',
    stats:'İstatistiklerim',
    leaderboard:'Skor Tablosu',
    logout:'Çıkış',
    theme:'Tema',
    language:'Dil / Language',
    loading:'Yükleniyor…',
    loadError:'Yüklenemedi.',
  },
  en: {
    wordLen:'Word Length?', category:'Category', random:'Random',
    startBtn:'Start Game', bombLabel:'Bomb Joker',
    eliminated:'💣 Eliminated:',
    guessShort:(n)=>`Word must be ${n} letters!`,
    win:'🎉 Correct! You won!', lose:(w)=>`The word was: ${w}`,
    serverErr:'Server error.', noHint:'No letters left!',
    notInDict:(w)=>`"${w}" not in dictionary!`,
    lbTitle:'Leaderboard', lbPlayed:'Played', lbWins:'Wins',
    lbRate:'Win %', lbAvg:'Avg Tries', lbEmpty:'No records yet.',
    langBadge:'EN', newGame:'New Game',
    statsTitle:'My Stats',
    statPlayed:'Played', statWins:'Wins', statRate:'Win %', statAvg:'Avg',
    distTitle:'Guess Distribution',
    streakLabel:'Current Streak', bestStreakLabel:'Best Streak',
    recentTitle:'Recent Games',
    soundLabel:'Sound Effects',
    shareText:(w,n)=>`Lexicon EN — ${w} — solved in ${n}!`,
    copied:'Copied to clipboard ✓',
    streakMsg:(n)=>`🔥 ${n} game streak!`,
    newBest:'🏅 New best streak!',
    // Mod & Difficulty
    modeLabel:'Game Mode', modeClassic:'🎮 Classic', modeDaily:'📅 Daily',
    diffLabel:'Difficulty',
    diffEasy:'😊 Easy', diffNormal:'🎯 Normal', diffHard:'🔥 Hard',
    diffHintEasy:'Easy: 7 guesses, extra joker.',
    diffHintNormal:'Normal: 6 guesses, standard rules.',
    diffHintHard:'Hard: you must use revealed hints!',
    dailyTitle:"Today's Word",
    dailySub:'A new word every day — everyone solves the same puzzle.',
    dailyPlayed:'✓ Already played today',
    dailyAlready:"You've already played today's word!",
    hardViolation:'Hard mode: you must use previous hints!',
    defTitle:(w)=>`${w} — Definition`,
    defLoading:'Loading definition…',
    defNotFound:'No definition found for this word.',
    // New translations
    hintLabel:'Hint',
    shopBtn:'Joker Shop',
    quitBtn:'Quit Game',
    backToHome:'Back to Home',
    playAgain:'Play Again',
    copyBtn:'Copy',
    weekly:'Weekly',
    tournament:'Tournament',
    duel:'Duel',
    weeklyTitle:'Weekly Challenge',
    weeklySub:'7-day word series',
    tournamentTitle:'Tournament',
    tournamentSub:'Category competition',
    duelTitle:'Duel Mode',
    duelSub:'Word duel with friends',
    createDuel:'Create Duel',
    joinDuel:'Enter Link',
    stats:'My Statistics',
    leaderboard:'Leaderboard',
    logout:'Logout',
    theme:'Theme',
    language:'Language',
  },
};
function t(key,...args){const v=T[settings.lang][key];return typeof v==='function'?v(...args):v;}

// =============================================
// WEB AUDIO — Gerçekçi Ses Motoru
// =============================================
let _audioCtx = null;

function getAudio() {
  if (!_audioCtx) {
    _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  // Suspended ise resume et (tarayıcı autoplay politikası)
  if (_audioCtx.state === 'suspended') _audioCtx.resume();
  return _audioCtx;
}

/** Master volume düğümü — tüm sesler buradan geçer */
function getMaster() {
  const ctx = getAudio();
  if (!_audioCtx._master) {
    const master = ctx.createGain();
    master.gain.value = 0.72;
    master.connect(ctx.destination);
    _audioCtx._master = master;
  }
  return _audioCtx._master;
}

/**
 * Birden fazla osilatörü zarf (attack-decay-sustain-release) ile çalar.
 * harmonics: [{ freq, type, vol }]
 */
function playEnvelope(harmonics, { attack=0.008, decay=0.12, sustain=0.3, release=0.25, totalDur=0.5 } = {}) {
  if (!settings.sound) return;
  try {
    const ctx    = getAudio();
    const master = getMaster();

    harmonics.forEach(({ freq, type='sine', vol=0.3, detune=0 }) => {
      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(master);

      osc.type            = type;
      osc.frequency.value = freq;
      if (detune) osc.detune.value = detune;

      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(vol, now + attack);
      gain.gain.linearRampToValueAtTime(vol * sustain, now + attack + decay);
      gain.gain.setValueAtTime(vol * sustain, now + totalDur - release);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + totalDur);

      osc.start(now);
      osc.stop(now + totalDur + 0.05);
    });
  } catch(e) { /* sessiz kal */ }
}

/** Noise burst — gerçek "thud" / "click" hissi için */
function playNoise(dur=0.08, vol=0.15, highpass=800) {
  if (!settings.sound) return;
  try {
    const ctx    = getAudio();
    const master = getMaster();
    const buf    = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data   = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1);

    const src    = ctx.createBufferSource();
    src.buffer   = buf;

    const hp     = ctx.createBiquadFilter();
    hp.type      = 'highpass';
    hp.frequency.value = highpass;

    const gain   = ctx.createGain();
    const now    = ctx.currentTime;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(hp); hp.connect(gain); gain.connect(master);
    src.start(now); src.stop(now + dur + 0.01);
  } catch(e) {}
}

/** Kısa frekans kayması (pitch bend) — klavye tuşu hissi için */
function playBend(startFreq, endFreq, dur=0.1, type='sine', vol=0.18) {
  if (!settings.sound) return;
  try {
    const ctx    = getAudio();
    const master = getMaster();
    const osc    = ctx.createOscillator();
    const gain   = ctx.createGain();
    osc.connect(gain); gain.connect(master);

    osc.type = type;
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.start(now); osc.stop(now + dur + 0.02);
  } catch(e) {}
}

const SFX = {
  // ── Tuş basımı: mekanik klavye — "clack" + pitch snap
  keyPress: () => {
    // Mekanik switch "bottom out" — sert click + kısa rezonans
    playNoise(0.018, 0.22, 3500);          // sert tık
    playBend(900, 600, 0.04, 'square', 0.08); // snap tonu
    playNoise(0.008, 0.06, 8000);          // üst frekans "ping"
  },

  // ── DOĞRU (correct): zengin, neşeli "ding" — 3 harmonik, hafif vibrato hissi
  correct: () => {
    // Ana ton + oktav + beşinci → dolgun akor hissi
    playEnvelope([
      { freq: 880,  type: 'sine',     vol: 0.28, detune:  0   },
      { freq: 1320, type: 'sine',     vol: 0.14, detune:  4   },  // 5. harmonik
      { freq: 1760, type: 'sine',     vol: 0.07, detune: -4   },  // oktav
      { freq: 440,  type: 'triangle', vol: 0.10, detune:  0   },  // alt oktav body
    ], { attack:0.006, decay:0.08, sustain:0.45, release:0.3, totalDur:0.55 });
    // Parıltı için kısa noise tick
    playNoise(0.018, 0.08, 4000);
  },

  // ── YERDE VAR (present): sarı uyarı — hafif "bong", biraz kararsız
  present: () => {
    playEnvelope([
      { freq: 550,  type: 'triangle', vol: 0.22, detune:  0  },
      { freq: 825,  type: 'sine',     vol: 0.10, detune:  8  },  // minör his için biraz off
      { freq: 275,  type: 'sine',     vol: 0.08, detune:  0  },  // bas body
    ], { attack:0.01, decay:0.14, sustain:0.25, release:0.28, totalDur:0.5 });
    playBend(680, 540, 0.09, 'sine', 0.07);
  },

  // ── YOK (absent): donuk "thud" — ağır, mat
  absent: () => {
    playEnvelope([
      { freq: 180, type: 'square',   vol: 0.18, detune: 0 },
      { freq: 90,  type: 'triangle', vol: 0.12, detune: 0 },
    ], { attack:0.003, decay:0.08, sustain:0.05, release:0.12, totalDur:0.22 });
    playNoise(0.04, 0.12, 300);  // düşük gürültü → mat "thud"
  },

  // ── HATA: sert, keskin "buzz"
  error: () => {
    playEnvelope([
      { freq: 160, type: 'sawtooth', vol: 0.20, detune:  0  },
      { freq: 155, type: 'sawtooth', vol: 0.15, detune: 12  }, // biraz detuned → "dissonant"
    ], { attack:0.003, decay:0.06, sustain:0.4, release:0.18, totalDur:0.38 });
    playNoise(0.06, 0.10, 600);
  },

  // ── KAZANMA: yükselen zafer melodisi — 6 nota + bas pad
  win: () => {
    const ctx    = getAudio();
    const master = getMaster();
    const now    = ctx.currentTime;

    // Melodi: C5 E5 G5 C6 E6 G6
    [[523,0],[659,0.10],[784,0.20],[1047,0.32],[1319,0.44],[1568,0.54]].forEach(([f,t])=>{
      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(master);
      osc.type = 'sine';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0, now + t);
      gain.gain.linearRampToValueAtTime(0.22, now + t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.38);
      osc.start(now + t); osc.stop(now + t + 0.42);
    });

    // Altta zengin pad
    playEnvelope([
      { freq: 261, type: 'triangle', vol: 0.12 },
      { freq: 392, type: 'sine',     vol: 0.08 },
    ], { attack:0.05, decay:0.2, sustain:0.5, release:0.5, totalDur:1.2 });

    // Şampanya köpüğü gibi noise burst
    setTimeout(()=> playNoise(0.12, 0.14, 3000), 550);
  },

  // ── KAYBETME: yavaş alçalan "wah wah"
  lose: () => {
    const ctx    = getAudio();
    const master = getMaster();
    const now    = ctx.currentTime;

    [[220,0],[196,0.22],[174,0.44],[155,0.66]].forEach(([f,t])=>{
      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(master);
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0, now + t);
      gain.gain.linearRampToValueAtTime(0.16, now + t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.28);
      osc.start(now + t); osc.stop(now + t + 0.32);
    });

    playEnvelope([
      { freq: 110, type: 'triangle', vol: 0.10 },
    ], { attack:0.02, decay:0.3, sustain:0.2, release:0.6, totalDur:1.0 });
  },

  // ── BOMBA: alt patlama
  bomb: () => {
    // Bas "thump"
    playEnvelope([
      { freq: 80,  type: 'sine',   vol: 0.35, detune: 0 },
      { freq: 40,  type: 'sine',   vol: 0.20, detune: 0 },
    ], { attack:0.002, decay:0.15, sustain:0.05, release:0.3, totalDur:0.55 });
    // Boom noise
    playNoise(0.18, 0.30, 80);
    // Üst click
    setTimeout(()=> playBend(400, 120, 0.12, 'square', 0.12), 40);
  },
};

// ── Level Up: yükselen arpeji + fanfare
function playLevelUp() {
  if (!settings.sound) return;
  const ctx = getAudio(); const master = getMaster(); const now = ctx.currentTime;
  [523, 659, 784, 1047, 1319].forEach((freq, i) => {
    const osc = ctx.createOscillator(); const gain = ctx.createGain();
    osc.connect(gain); gain.connect(master);
    osc.type = 'sine'; osc.frequency.value = freq;
    const t = now + i * 0.12;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    osc.start(t); osc.stop(t + 0.48);
  });
  setTimeout(() => playNoise(0.4, 0.3, 2000), 700);
}

// ── Rozet kazanma
function playBadgeEarned() {
  if (!settings.sound) return;
  playEnvelope([
    {freq:880, type:'sine', vol:0.20},
    {freq:1320,type:'sine', vol:0.12},
    {freq:1760,type:'sine', vol:0.07},
  ], {attack:0.01, decay:0.08, sustain:0.7, release:0.4, totalDur:0.6});
  playNoise(0.15, 0.15, 3000);
}

// ── Buton tık sesi — UI butonları için
function playBtnClick() {
  if (!settings.sound) return;
  playBend(700, 520, 0.045, 'triangle', 0.09);
  playNoise(0.015, 0.05, 3000);
}

// ── İpucu kullanım sesi — "whoosh" + merak
function playHintUse() {
  if (!settings.sound) return;
  playBend(320, 680, 0.18, 'sine', 0.14);
  playNoise(0.06, 0.08, 1200);
}

// ── İpucu gelme / reveal sesi
function playHintReveal() {
  if (!settings.sound) return;
  playBend(440, 880, 0.22, 'sine', 0.18);
  setTimeout(() => playBend(880, 1100, 0.15, 'triangle', 0.10), 180);
  playNoise(0.08, 0.07, 5000);
}

// =============================================
// ZAMANLAYICI
// =============================================
let _timerInterval = null;
const timerChip    = document.getElementById('timerChip');

function startTimer() {
  state.timerSec = 0;
  clearInterval(_timerInterval);
  timerChip.classList.remove('urgent');
  updateTimerDisplay();
  _timerInterval = setInterval(() => {
    state.timerSec++;
    updateTimerDisplay();
  }, 1000);
  startTensionMusic(); // Gerilim müziği başlat
}

function stopTimer() {
  clearInterval(_timerInterval);
  _timerInterval = null;
  stopTensionMusic(); // Gerilim müziği durdur
}

function updateTimerDisplay() {
  const m = Math.floor(state.timerSec / 60);
  const s = state.timerSec % 60;
  timerChip.textContent = `${m}:${s.toString().padStart(2,'0')}`;
  if (state.timerSec >= 120) timerChip.classList.add('urgent');
}

// =============================================
// GERİLİM MÜZİĞİ — Sessiz ambient drone loop
// =============================================
let _tensionNodes = [];

function startTensionMusic() {
  if (!settings.sound) return;
  stopTensionMusic();
  try {
    const ctx    = getAudio();
    const master = getMaster();

    // Ana drone — çok düşük ses, arka planda hissettiren
    const droneFqs = [55, 82.5, 110]; // A1, E2, A2 — minör his
    droneFqs.forEach((freq, i) => {
      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      const lfo  = ctx.createOscillator(); // titreşim için
      const lfoGain = ctx.createGain();

      lfo.frequency.value  = 0.3 + i * 0.07; // çok yavaş LFO
      lfoGain.gain.value   = freq * 0.008;    // küçük vibrato
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      osc.type = i === 0 ? 'sawtooth' : 'sine';
      osc.frequency.value = freq;

      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.022 - i * 0.005, now + 3.0); // çok yavaş fade in

      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      lfo.start(now);
      _tensionNodes.push(osc, lfo, gain, lfoGain);
    });

    // Pulse beat — kalp atışı gibi çok hafif
    let beatCount = 0;
    function schedPulse() {
      if (!settings.sound || _tensionNodes.length === 0) return;
      try {
        const now  = ctx.currentTime;
        const osc  = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 40;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.055, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
        osc.connect(gain); gain.connect(master);
        osc.start(now); osc.stop(now + 0.3);
        beatCount++;
        // Tempo zamanla hafifçe artar (gerilim hissi)
        const interval = Math.max(600, 1400 - beatCount * 12);
        _tensionNodes._beatTimeout = setTimeout(schedPulse, interval);
      } catch {}
    }
    _tensionNodes._beatTimeout = setTimeout(schedPulse, 2000);
  } catch {}
}

function stopTensionMusic() {
  if (_tensionNodes._beatTimeout) {
    clearTimeout(_tensionNodes._beatTimeout);
  }
  try {
    const ctx = getAudio();
    const now = ctx.currentTime;
    _tensionNodes.forEach(node => {
      if (node && node.gain) {
        try { node.gain.setValueAtTime(node.gain.value, now); node.gain.linearRampToValueAtTime(0, now + 0.6); } catch {}
      }
      try { node.stop(now + 0.65); } catch {}
    });
  } catch {}
  _tensionNodes = [];
}

// =============================================
// ARKA PLAN PARTİKÜLLER
// =============================================
(function initBgParticles() {
  const canvas = document.getElementById('bgCanvas');
  const ctx    = canvas.getContext('2d');
  let W, H;
  const particles = Array.from({length:40}, () => ({
    x: Math.random()*1200, y: Math.random()*900,
    r: Math.random()*1.5+0.3,
    vx:(Math.random()-0.5)*0.3, vy:(Math.random()-0.5)*0.3,
    alpha:Math.random()*0.4+0.1,
  }));
  function resize(){ W=canvas.width=window.innerWidth; H=canvas.height=window.innerHeight; }
  resize(); window.addEventListener('resize', resize);
  gsap.ticker.add(()=>{
    ctx.clearRect(0,0,W,H);
    for(const p of particles){
      p.x+=p.vx; p.y+=p.vy;
      if(p.x<0)p.x=W; if(p.x>W)p.x=0;
      if(p.y<0)p.y=H; if(p.y>H)p.y=0;
      ctx.beginPath(); ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
      ctx.fillStyle=`rgba(139,92,246,${p.alpha * 0.7})`; ctx.fill();
    }
  });
})();

// =============================================
// CONFETTİ
// =============================================
function launchConfetti() {
  const canvas=document.getElementById('confettiCanvas'); const ctx=canvas.getContext('2d');
  canvas.width=window.innerWidth; canvas.height=window.innerHeight;
  const colors=['#6aaa64','#c9b458','#ff6b6b','#74b9ff','#a29bfe','#fd79a8','#fdcb6e'];
  const pieces=Array.from({length:160},()=>({
    x:Math.random()*canvas.width, y:-20-Math.random()*200,
    w:Math.random()*10+4, h:Math.random()*6+3,
    color:colors[Math.floor(Math.random()*colors.length)],
    angle:Math.random()*Math.PI*2, spin:(Math.random()-0.5)*0.15,
    vx:(Math.random()-0.5)*3, vy:Math.random()*4+2, alpha:1,
  }));
  let tick=0;
  const id=gsap.ticker.add(()=>{
    ctx.clearRect(0,0,canvas.width,canvas.height); tick++;
    let alive=false;
    for(const p of pieces){
      p.x+=p.vx; p.y+=p.vy; p.angle+=p.spin; p.vy+=0.08;
      if(tick>80) p.alpha-=0.012;
      if(p.alpha<=0) continue; alive=true;
      ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.angle);
      ctx.globalAlpha=Math.max(0,p.alpha); ctx.fillStyle=p.color;
      ctx.fillRect(-p.w/2,-p.h/2,p.w,p.h); ctx.restore();
    }
    if(!alive){ gsap.ticker.remove(id); ctx.clearRect(0,0,canvas.width,canvas.height); }
  });
}

// =============================================
// EKRAN GEÇİŞLERİ
// =============================================
let _currentScreen = 'screenAuth';

function showScreen(id) {
  if (_currentScreen === id) return;
  const outEl=document.getElementById(_currentScreen);
  const inEl=document.getElementById(id);
  const dir = id==='screenAuth' ? 1 : -1;
  gsap.to(outEl,{x:dir*-60,opacity:0,duration:0.28,ease:'power2.in',onComplete:()=>{
    outEl.classList.remove('active'); gsap.set(outEl,{x:0,opacity:1});
    inEl.classList.add('active');
    gsap.fromTo(inEl,{x:dir*60,opacity:0},{x:0,opacity:1,duration:0.32,ease:'snappySlide'});
  }});
  _currentScreen = id;
}

// =============================================
// EKRAN 1 — AUTH
// =============================================
const tabLogin=document.getElementById('tabLogin');
const tabReg=document.getElementById('tabReg');
const formLogin=document.getElementById('formLogin');
const formReg=document.getElementById('formRegister');
const loginErr=document.getElementById('loginError');
const registerErr=document.getElementById('registerError');

// Logo animasyonu
gsap.timeline({delay:0.1})
  .from('#logoText',{y:-30,opacity:0,duration:0.7,ease:'softBounce'})
  .from('#logoSub', {y:-10,opacity:0,duration:0.4,ease:'power2.out'},'-=0.3')
  .from('#authTabs',{y:15, opacity:0,duration:0.4,ease:'power2.out'},'-=0.2')
  .from('#formLogin .input-group,#formLogin .btn',{y:20,opacity:0,duration:0.35,stagger:0.07,ease:'power2.out'},'-=0.1');

// Şifre göster/gizle
function setupEye(eyeId, inputId) {
  const eye=document.getElementById(eyeId);
  const inp=document.getElementById(inputId);
  if (!eye||!inp) return;
  eye.addEventListener('click',()=>{
    const show = inp.type==='password';
    inp.type = show ? 'text' : 'password';
    eye.textContent = show ? '🙈' : '👁';
    gsap.from(eye,{rotate:show?180:0,duration:0.3,ease:'back.out(2)'});
  });
}
setupEye('eyeLogin','loginPassword');
setupEye('eyeReg','regPassword');

// Sekme geçişi
function switchTab(activeForm,inactiveForm,activeTab,inactiveTab){
  inactiveTab.classList.remove('active'); activeTab.classList.add('active');
  gsap.to(inactiveForm,{x:-20,opacity:0,duration:0.18,ease:'power2.in',onComplete:()=>{
    inactiveForm.classList.remove('active'); gsap.set(inactiveForm,{x:0,opacity:1});
    activeForm.classList.add('active');
    gsap.fromTo(activeForm,{x:20,opacity:0},{x:0,opacity:1,duration:0.22,ease:'power2.out'});
    gsap.from(activeForm.querySelectorAll('.input-group,.btn'),{y:14,opacity:0,duration:0.28,stagger:0.06,ease:'power2.out'});
  }});
  hideAuthErrors();
}
tabLogin.addEventListener('click',()=>switchTab(formLogin,formReg,tabLogin,tabReg));
tabReg.addEventListener('click',  ()=>switchTab(formReg,formLogin,tabReg,tabLogin));

// Hata yönetimi
function hideAuthErrors(){
  [loginErr,registerErr].forEach(el=>{
    if(!el.classList.contains('hidden'))
      gsap.to(el,{opacity:0,y:-6,duration:0.2,onComplete:()=>el.classList.add('hidden')});
  });
  stopCardWobble();
  document.querySelectorAll('.auth-form input').forEach(inp=>
    gsap.to(inp,{borderColor:'var(--border)',duration:0.3,ease:'power2.out'})
  );
}

let _wobbleTween=null;
function startCardWobble(){
  stopCardWobble();
  gsap.fromTo('#authCard',{x:0},{
    keyframes:{x:[0,-10,9,-7,6,-4,3,-2,1,0]},
    duration:0.55,ease:'none',onComplete:startWobbleLoop,
  });
}
function startWobbleLoop(){
  _wobbleTween=gsap.to('#authCard',{x:2.5,duration:0.12,yoyo:true,repeat:-1,ease:'sine.inOut'});
}
function stopCardWobble(){
  if(_wobbleTween){_wobbleTween.kill();_wobbleTween=null;}
  gsap.killTweensOf('#authCard','x'); gsap.set('#authCard',{x:0});
}

function showAuthError(el,msg){
  el.textContent=msg; el.classList.remove('hidden');
  gsap.fromTo(el,{opacity:0,y:-10,scale:0.95},{opacity:1,y:0,scale:1,duration:0.3,ease:'back.out(2)'});
  const form=el.closest('form');
  if(form) form.querySelectorAll('input').forEach((inp,i)=>
    gsap.to(inp,{borderColor:'#cc4444',duration:0.2,delay:i*0.04,ease:'power2.out'})
  );
  startCardWobble();
  SFX.error();
}

document.querySelectorAll('.auth-form input').forEach(inp=>
  inp.addEventListener('input',()=>hideAuthErrors())
);

// Giriş
formLogin.addEventListener('submit', async (e)=>{
  e.preventDefault(); hideAuthErrors();
  const username=document.getElementById('loginUsername').value.trim();
  const password=document.getElementById('loginPassword').value;
  if(!username||!password){showAuthError(loginErr,'Tüm alanları doldurun.');return;}
  gsap.to(formLogin.querySelector('.btn'),{scale:0.95,duration:0.1,yoyo:true,repeat:1});
  try{
    const res=await fetch(`${API}/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
    const data=await res.json();
    if(!res.ok){showAuthError(loginErr,data.error||'Giriş yapılamadı.');return;}
    session.userId=data.user.id; session.username=data.user.username;
    // Session'ı localStorage'a KAYDETME (sayfa yenilendiğinde logout olsun)
    // localStorage.setItem('lexicon-session', JSON.stringify({ userId: data.user.id, username: data.user.username }));
    // Mevcut kullanıcılarda turu zaten gördü say — sadece yeni kayıtta tur açılacak
    localStorage.setItem('lexicon-onboarded', '1');
    goToSetup();
  }catch{showAuthError(loginErr,'Sunucuya bağlanılamadı.');}});

// Kayıt
formReg.addEventListener('submit', async (e)=>{
  e.preventDefault(); hideAuthErrors();
  const username=document.getElementById('regUsername').value.trim();
  const password=document.getElementById('regPassword').value;
  const password2=document.getElementById('regPassword2').value;
  if(!username||!password||!password2){showAuthError(registerErr,'Tüm alanları doldurun.');return;}
  if(password!==password2){showAuthError(registerErr,'Şifreler eşleşmiyor.');return;}
  try{
    const res=await fetch(`${API}/register`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
    const data=await res.json();
    if(!res.ok){showAuthError(registerErr,data.error||'Kayıt yapılamadı.');return;}
    session.userId=data.user.id; session.username=data.user.username;
    // Session'ı localStorage'a KAYDETME (sayfa yenilendiğinde logout olsun)
    // localStorage.setItem('lexicon-session', JSON.stringify({ userId: data.user.id, username: data.user.username }));
    goToSetup();
    // Yeni kayıtta onboarding turunu başlat
    setTimeout(()=>startOnboarding(), 900);
  }catch{showAuthError(registerErr,'Sunucuya bağlanılamadı.');}
});

// =============================================
// SETUP — Ekran 2
// =============================================
const userPill=document.getElementById('userPill');
const headerLangBadge=document.getElementById('headerLangBadge');
const langToggle=document.getElementById('langToggle');
const lengthToggle=document.getElementById('lengthToggle');
const categorySelect=document.getElementById('categorySelect');
const startBtn=document.getElementById('startBtn');
const labelWordLen=document.getElementById('labelWordLen');
const labelCategory=document.getElementById('labelCategory');
const labelSound=document.getElementById('labelSound');
const soundToggle=document.getElementById('soundToggle');

soundToggle.addEventListener('change',()=>{ settings.sound=soundToggle.checked; });

function goToSetup(){
  showScreen('screenSetup');
  userPill.textContent=`👤 ${session.username}`;
  if(window._navbarSetUser) window._navbarSetUser(session.username);
  applySetupLanguage(); loadCategories();
  updateModeUI();
  loadUserXP();
  gsap.from('#setupCard .setup-section,#setupCard .btn',{y:24,opacity:0,duration:0.4,stagger:0.1,ease:'power2.out',delay:0.35});
  // Pending düello linki varsa hemen gir
  if(window._pendingDuelId){
    setTimeout(()=> checkPendingDuel(), 600);
  }
}

function applySetupLanguage(){
  headerLangBadge.textContent=t('langBadge');
  labelWordLen.textContent=t('wordLen');
  labelCategory.textContent=t('category');
  labelSound.textContent=t('soundLabel');
  startBtn.textContent=t('startBtn');
  const firstOpt=categorySelect.querySelector('option[value=""]');
  if(firstOpt) firstOpt.textContent=t('random');
  // Mod & Zorluk etiketleri
  const lm=document.getElementById('labelMode');
  if(lm) lm.textContent=t('modeLabel');
  const ld=document.getElementById('labelDifficulty');
  if(ld) ld.textContent=t('diffLabel');
  // Günlük kart
  const di=document.getElementById('dailyInfoTitle');
  if(di) di.textContent=t('dailyTitle');
  const ds=document.getElementById('dailyInfoSub');
  if(ds) ds.textContent=t('dailySub');
  
  // Mod butonları
  const modeButtons = document.querySelectorAll('#modeToggle .toggle-btn');
  if(modeButtons[0]) modeButtons[0].textContent = t('modeClassic');
  if(modeButtons[1]) modeButtons[1].textContent = t('modeDaily');
  if(modeButtons[2]) modeButtons[2].innerHTML = settings.lang === 'tr' ? '📆 Haftalık' : '📆 Weekly';
  if(modeButtons[3]) modeButtons[3].innerHTML = settings.lang === 'tr' ? '🏆 Turnuva' : '🏆 Tournament';
  if(modeButtons[4]) modeButtons[4].innerHTML = settings.lang === 'tr' ? '⚔️ Düello' : '⚔️ Duel';
  
  // Zorluk butonları
  const diffButtons = document.querySelectorAll('#difficultyToggle .toggle-btn');
  if(diffButtons[0]) diffButtons[0].textContent = t('diffEasy');
  if(diffButtons[1]) diffButtons[1].textContent = t('diffNormal');
  if(diffButtons[2]) diffButtons[2].textContent = t('diffHard');
  
  // Haftalık/Turnuva/Düello kartları
  const weeklyTitle = document.getElementById('weeklyTitle');
  if(weeklyTitle) weeklyTitle.textContent = t('weeklyTitle');
  const weeklySub = document.getElementById('weeklySub');
  if(weeklySub) weeklySub.textContent = t('weeklySub');
  
  const tournamentTitle = document.getElementById('tournamentTitle');
  if(tournamentTitle) tournamentTitle.textContent = t('tournamentTitle');
  const tournamentSub = document.getElementById('tournamentSub');
  if(tournamentSub) tournamentSub.textContent = t('tournamentSub');
  
  const duelTitle = document.querySelector('.mode-info-card .weekly-title');
  if(duelTitle && duelTitle.textContent.includes('Düello')) {
    duelTitle.textContent = t('duelTitle');
  }
  const duelSub = document.querySelector('.mode-info-card .weekly-sub');
  if(duelSub && duelSub.textContent.includes('düello')) {
    duelSub.textContent = t('duelSub');
  }
  
  // Düello butonları
  const createDuelBtn = document.getElementById('btnCreateDuel');
  if(createDuelBtn) createDuelBtn.innerHTML = settings.lang === 'tr' ? '⚔️ Düello Oluştur' : '⚔️ Create Duel';
  const joinDuelBtn = document.getElementById('btnJoinDuel');
  if(joinDuelBtn) joinDuelBtn.innerHTML = settings.lang === 'tr' ? '🔗 Linki Gir' : '🔗 Enter Link';
  
  // Header butonları
  const btnStats = document.getElementById('btnStats');
  if(btnStats) btnStats.title = t('stats');
  const btnLeaderboard = document.getElementById('btnLeaderboard');
  if(btnLeaderboard) btnLeaderboard.title = t('leaderboard');
  const btnLogout = document.getElementById('btnLogout');
  if(btnLogout) btnLogout.title = t('logout');
  
  updateDifficultyHint();
  updateModeUI();
  
  // Oyun ekranındaki elementleri de güncelle
  applyGameLanguage();
}

function applyGameLanguage() {
  // Bomba ve ipucu butonları
  const bombLabel = document.getElementById('bombLabel');
  if(bombLabel) bombLabel.textContent = t('bombLabel');
  const hintLabel = document.getElementById('hintLabel');
  if(hintLabel) hintLabel.textContent = t('hintLabel');
  
  // Oyunu sonlandır butonu
  const quitBtn = document.getElementById('quitBtn');
  if(quitBtn) quitBtn.innerHTML = settings.lang === 'tr' ? '🚪 Oyunu Sonlandır' : '🚪 Quit Game';
  
  // Ana sayfaya dön ve tekrar oyna butonları
  const backToHomeBtnEl = document.getElementById('backToHomeBtn');
  if(backToHomeBtnEl) backToHomeBtnEl.innerHTML = `🏠 ${t('backToHome')}`;
  const restartBtnLang = document.getElementById('restartBtn');
  if(restartBtnLang) restartBtnLang.innerHTML = `🔄 ${t('playAgain')}`;
  
  // Navbar elementi
  const navLangBadge = document.getElementById('navLangBadge');
  if(navLangBadge) navLangBadge.textContent = t('langBadge');
}

function animateToggle(btn){gsap.fromTo(btn,{scale:0.88},{scale:1,duration:0.4,ease:'elasticPop'});}

langToggle.querySelectorAll('.toggle-btn').forEach(btn=>btn.addEventListener('click',()=>{
  langToggle.querySelectorAll('.toggle-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active'); animateToggle(btn);
  settings.lang=btn.dataset.val; applySetupLanguage(); loadCategories();
  if (settings.mode === 'daily') checkDailyStatus();
}));

lengthToggle.querySelectorAll('.toggle-btn').forEach(btn=>btn.addEventListener('click',()=>{
  const secLen = document.getElementById('sectionWordLen');
  if (secLen?.dataset.disabled === '1') return;
  lengthToggle.querySelectorAll('.toggle-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active'); animateToggle(btn);
  settings.length=parseInt(btn.dataset.val);
  if (settings.mode === 'daily') checkDailyStatus();
}));

function setSetupSectionEnabled(el, enabled) {
  if (!el) return;
  el.style.opacity = enabled ? '1' : '0.45';
  el.style.pointerEvents = enabled ? 'auto' : 'none';
  el.dataset.disabled = enabled ? '0' : '1';
}

// ---- Mod Toggle ----
function updateModeUI(){
  const isDaily      = settings.mode === 'daily';
  const isWeekly     = settings.mode === 'weekly';
  const isTournament = settings.mode === 'tournament';
  const isDuel       = settings.mode === 'duel';
  const isClassic    = settings.mode === 'classic';
  const dailyCard    = document.getElementById('dailyInfoCard');
  const weeklyCard   = document.getElementById('weeklyInfoCard');
  const tournCard    = document.getElementById('tournamentInfoCard');
  const duelCard     = document.getElementById('duelInfoCard');
  const secLen       = document.getElementById('sectionWordLen');
  const secCat       = document.getElementById('sectionCategory');
  const secDiff      = document.getElementById('sectionDifficulty');

  [weeklyCard, tournCard, duelCard].forEach(c => {
    if (!c) return;
    if (!c.classList.contains('hidden')) {
      gsap.to(c, {opacity:0, y:-8, duration:0.18, ease:'power2.in', onComplete:()=>c.classList.add('hidden')});
    }
  });
  if (!dailyCard?.classList.contains('hidden')) {
    gsap.to(dailyCard, {opacity:0, y:-8, duration:0.18, ease:'power2.in', onComplete:()=>dailyCard?.classList.add('hidden')});
  }

  if (isClassic) {
    setSetupSectionEnabled(secLen, true);
    setSetupSectionEnabled(secCat, true);
    startBtn.disabled = false;
    gsap.to(startBtn, {opacity:1, duration:0.2});
  } else if (isDaily) {
    dailyCard?.classList.remove('hidden');
    gsap.fromTo(dailyCard,{opacity:0,y:-10},{opacity:1,y:0,duration:0.3,ease:'back.out(1.6)'});
    setSetupSectionEnabled(secLen, true);
    setSetupSectionEnabled(secCat, false);
    checkDailyStatus();
  } else if (isWeekly) {
    weeklyCard?.classList.remove('hidden');
    gsap.fromTo(weeklyCard,{opacity:0,y:-10},{opacity:1,y:0,duration:0.3,ease:'back.out(1.6)'});
    setSetupSectionEnabled(secLen, false);
    setSetupSectionEnabled(secCat, false);
    // Önce aktif et, loadWeeklyInfo oynandıysa devre dışı yapar
    startBtn.disabled = false;
    gsap.to(startBtn, {opacity:1, duration:0.2});
    loadWeeklyInfo();
  } else if (isTournament) {
    tournCard?.classList.remove('hidden');
    gsap.fromTo(tournCard,{opacity:0,y:-10},{opacity:1,y:0,duration:0.3,ease:'back.out(1.6)'});
    setSetupSectionEnabled(secLen, false);
    setSetupSectionEnabled(secCat, false);
    // Önce aktif et, loadTournamentInfo oynandıysa devre dışı yapar
    startBtn.disabled = false;
    gsap.to(startBtn, {opacity:1, duration:0.2});
    loadTournamentInfo();
  } else if (isDuel) {
    duelCard?.classList.remove('hidden');
    gsap.fromTo(duelCard,{opacity:0,y:-10},{opacity:1,y:0,duration:0.3,ease:'back.out(1.6)'});
    setSetupSectionEnabled(secLen, false);
    setSetupSectionEnabled(secCat, false);
    startBtn.disabled = true;
    gsap.to(startBtn, {opacity:0.4, duration:0.2});
  }
}

async function checkDailyStatus(){
  if(!session.userId) return;
  const badge = document.getElementById('dailyPlayedBadge');
  try{
    const res  = await fetch(`${API}/daily/played?userId=${session.userId}&lang=${settings.lang}&length=${settings.length}`);
    const data = await res.json();
    if(badge){
      if(data.played){
        badge.textContent = t('dailyPlayed');
        badge.classList.remove('hidden');
        gsap.fromTo(badge,{scale:0.8,opacity:0},{scale:1,opacity:1,duration:0.3,ease:'back.out(2)'});
        startBtn.disabled = true;
        gsap.to(startBtn,{opacity:0.4,duration:0.2});
      } else {
        badge.classList.add('hidden');
        startBtn.disabled = false;
        gsap.to(startBtn,{opacity:1,duration:0.2});
      }
    }
  }catch{}
}

document.getElementById('modeToggle')?.querySelectorAll('.toggle-btn').forEach(btn=>btn.addEventListener('click',()=>{
  document.getElementById('modeToggle').querySelectorAll('.toggle-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active'); animateToggle(btn);
  settings.mode = btn.dataset.val;
  updateModeUI();
}));

// ---- Zorluk Toggle ----
function updateDifficultyHint(){
  const hint = document.getElementById('difficultyHint');
  if(!hint) return;
  const attempts = calcMaxAttempts(settings.length, settings.difficulty);
  if (settings.difficulty === 'hard') {
    hint.textContent = t('diffHintHard');
  } else if (settings.difficulty === 'easy') {
    hint.textContent = settings.lang === 'tr'
      ? `Kolay: ${attempts} tahmin hakkı, ekstra joker.`
      : `Easy: ${attempts} guesses, extra joker.`;
  } else {
    hint.textContent = settings.lang === 'tr'
      ? `Normal: ${attempts} tahmin, standart kurallar.`
      : `Normal: ${attempts} guesses, standard rules.`;
  }
  hint.className = `difficulty-hint ${settings.difficulty}`;
}

document.getElementById('difficultyToggle')?.querySelectorAll('.toggle-btn').forEach(btn=>btn.addEventListener('click',()=>{
  document.getElementById('difficultyToggle').querySelectorAll('.toggle-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active'); animateToggle(btn);
  settings.difficulty = btn.dataset.val;
  updateDifficultyHint();
  const sec = document.getElementById('sectionDifficulty');
  if(sec) gsap.fromTo(sec,{x:4},{x:0,duration:0.3,ease:'elasticPop'});
}));

async function loadCategories(){
  while(categorySelect.options.length>1) categorySelect.remove(1);
  try{
    const res=await fetch(`${API}/categories?lang=${settings.lang}`);
    const data=await res.json();
    (data.categories||[]).forEach(cat=>{
      const opt=document.createElement('option');
      opt.value=cat; opt.textContent=cat; categorySelect.appendChild(opt);
    });
  }catch{}
}

// Global buton hover/click
document.addEventListener('mouseover',e=>{const b=e.target.closest('.btn:not(:disabled)');if(b)gsap.to(b,{scale:1.03,duration:0.15,ease:'power2.out'});});
document.addEventListener('mouseout', e=>{const b=e.target.closest('.btn');if(b)gsap.to(b,{scale:1,duration:0.2,ease:'power2.out'});});
document.addEventListener('mousedown',e=>{const b=e.target.closest('.btn:not(:disabled)');if(b){gsap.to(b,{scale:0.93,duration:0.08,ease:'power3.in'}); playBtnClick();}});
document.addEventListener('mouseup',  e=>{const b=e.target.closest('.btn');if(b)gsap.to(b,{scale:1,duration:0.25,ease:'elasticPop'});});

startBtn.addEventListener('click',startGame);

// =============================================
// OYUN — Ekran 3
// =============================================
const gameLangBadge=document.getElementById('navLangBadge');
const categoryChip=document.getElementById('navCatPill');
const grid=document.getElementById('grid');
const keyboard=document.getElementById('keyboard');
const messageEl=document.getElementById('message');
const bombBtn=document.getElementById('bombBtn');
const bombCountEl=document.getElementById('bombCount');
const bombLabel=document.getElementById('bombLabel');
const eliminatedEl=document.getElementById('eliminatedLetters');
const endPanel=document.getElementById('endPanel');
const streakInfo=document.getElementById('streakInfo');
const shareGrid=document.getElementById('shareGrid');
const restartBtn=document.getElementById('restartBtn');
const backToHomeBtn=document.getElementById('backToHomeBtn');


async function startGame(opts={}){
  settings.category=categorySelect.value;
  try{
    startBtn.disabled=true;
    let data;

    // Düello override (enterDuelMode'dan gelir)
    if(opts._duelOverride){
      const duel = opts._duelOverride;
      // Kelimeyi backend'den almıyoruz — tahminler /duel/:id/guess'e gider
      // Kelime bilgisini istemcide tutmayız, her tahmin backend'e gider
      data = {
        word: '?'.repeat(duel.wordLength), // placeholder — revealRow backend'den gelir
        length: duel.wordLength, lang: duel.lang, category: duel.category,
        isDuel: true,
      };
      state.duelId = opts._duelOverride.duelId || state.duelId;
    } else if(settings.mode === 'daily'){
      // Günlük mod
      const res = await fetch(`${API}/daily?lang=${settings.lang}&length=${settings.length}`);
      data = await res.json();
      if(!res.ok){ showToast('error','Hata',data.error||'Günlük kelime bulunamadı.'); startBtn.disabled=false; return; }
      data.isDaily = true;
    } else if(settings.mode === 'weekly'){
      // Haftalık mod — ID henuz yüklenmemisse önce çek
      if(!settings.activeWeeklyId) {
        const wRes  = await fetch(`${API}/weekly?lang=${settings.lang}&userId=${session.userId||0}`);
        const wData = await wRes.json();
        if(!wData.active){ showToast('error','Hata','Bu hafta aktif challenge yok.'); startBtn.disabled=false; return; }
        settings.activeWeeklyId  = wData.id;
        settings.activeWeeklyDay = wData.currentDay || 1;
      }
      const res = await fetch(`${API}/weekly/day?weekId=${settings.activeWeeklyId}&day=${settings.activeWeeklyDay}&lang=${settings.lang}`);
      data = await res.json();
      if(!res.ok){ showToast('error','Hata',data.error||'Haftalık kelime bulunamadı.'); startBtn.disabled=false; return; }
      data.isWeekly = true;
    } else if(settings.mode === 'tournament'){
      // Turnuva modu — ID henuz yüklenmemisse önce çek
      if(!settings.activeTournamentId) {
        const tRes  = await fetch(`${API}/tournament/active?lang=${settings.lang}`);
        const tData = await tRes.json();
        if(!tData.active){ showToast('error','Hata','Aktif turnuva bulunamadı.'); startBtn.disabled=false; return; }
        settings.activeTournamentId = tData.id;
      }
      const res = await fetch(`${API}/tournament/${settings.activeTournamentId}/today?lang=${settings.lang}`);
      data = await res.json();
      if(!res.ok){ showToast('error','Hata',data.error||'Turnuva kelimesi bulunamadı.'); startBtn.disabled=false; return; }
      data.isTournament = true;
    } else {
      // Klasik mod
      const params=new URLSearchParams({lang:settings.lang,length:settings.length,...(settings.category?{category:settings.category}:{})});
      const res=await fetch(`${API}/new-game?${params}`);
      data=await res.json();
      if(!res.ok){ showToast('error','Hata',data.error||'Kelime bulunamadı.'); startBtn.disabled=false; return; }
    }

    // Zorluk ayarları — kelime uzunluğuna göre tahmin hakkı (tüm modlar)
    const maxAttempts = calcMaxAttempts(data.length, settings.difficulty);
    const bombCount   = settings.difficulty === 'easy' ? 2 : 1;

    Object.assign(state,{
      targetWord:data.word, wordLength:data.length, maxAttempts,
      initialMaxAttempts: maxAttempts,
      currentRow:0, currentCol:0, currentGuess:[],
      gameOver:false, _submitting:false, bombCount,
      usedLetters:new Set(), keyStatus:{},
      lang:data.lang || settings.lang, category:data.category,
      guessHistory:[], rawGuessHistory:[],
      timerSec:0,
      mode: settings.mode,
      difficulty: settings.difficulty,
      dailyDate: data.dailyDate || null,
      greenPositions: {},
      yellowLetters: new Set(),
    });

    const dataLang = data.lang || settings.lang;
    gameLangBadge.textContent=dataLang.toUpperCase();
    categoryChip.textContent=data.category ? `📂 ${data.category}` : '';
    bombCountEl.textContent=state.bombCount;
    bombLabel.textContent=t('bombLabel');
    bombBtn.disabled=false;
    eliminatedEl.classList.add('hidden');
    endPanel.classList.add('hidden');
    gsap.set(endPanel,{opacity:0,scale:0.9});
    
    // "Oyunu Sonlandır" butonunu göster (yeni oyunda)
    const quitBtnWrap = document.querySelector('.quit-btn-wrap');
    if (quitBtnWrap) {
      quitBtnWrap.style.display = 'flex';
    }

    // Günlük rozet navbar'a ekle/kaldır
    updateNavDailyBadge();
    
    // Oyun ekranı dil çevirilerini uygula
    applyGameLanguage();

    buildGrid(); buildKeyboard(); clearMessage();
    showScreen('screenGame');
    startBtn.disabled=false;
    startTimer();
    if(window._navbarAnimateIn) window._navbarAnimateIn();
    const navST = document.getElementById('navSoundToggle');
    if(navST) navST.checked = settings.sound;
    // İpucu sistemini sıfırla
    resetHints(settings.difficulty, state.maxAttempts);
    initHintBtn();
    // Pending düello kontrolü
    checkPendingDuel();

    // Zorluk toast
    if(settings.difficulty==='hard'){
      showToast('warn','🔥 Zor Mod','İpuçlarını kullanmak zorundasın!',3000);
    } else if(settings.difficulty==='easy'){
      showToast('info','😊 Kolay Mod',`${maxAttempts} tahmin hakkın ve 2 bombana var!`,2500);
    }
  }catch(e){ 
    console.error('startGame hatası:', e);
    showToast('error','Hata', e?.message ? e.message.slice(0,80) : 'Sunucuya bağlanılamadı.'); 
    startBtn.disabled=false; 
  }
}

function updateNavDailyBadge(){
  // Mevcut rozeti kaldır
  document.querySelector('.nav-daily-badge')?.remove();
  if(state.mode==='daily'){
    const badge = document.createElement('span');
    badge.className='nav-daily-badge';
    badge.textContent='DAILY';
    document.getElementById('navLeft').appendChild(badge);
    gsap.fromTo(badge,{opacity:0,scale:0.6},{opacity:1,scale:1,duration:0.4,ease:'back.out(2)'});
  }
}

// ---- Izgara ----
function buildGrid(){
  grid.innerHTML='';
  grid.style.gridTemplateColumns=`repeat(${state.wordLength},var(--tile))`;
  grid.style.gridTemplateRows=`repeat(${state.maxAttempts},var(--tile))`;
  const tiles=[];
  for(let r=0;r<state.maxAttempts;r++) for(let c=0;c<state.wordLength;c++){
    const tile=document.createElement('div');
    tile.classList.add('tile'); tile.id=`tile-${r}-${c}`;
    grid.appendChild(tile); tiles.push(tile);
  }
  gsap.from(tiles,{scale:0,opacity:0,rotateY:90,duration:0.5,stagger:{amount:0.6,from:'random',grid:[state.maxAttempts,state.wordLength]},ease:'back.out(1.6)',delay:0.3});
}

// ---- Klavye ----
const KEY_ROWS={
  tr:[['Q','W','E','R','T','Y','U','I','O','P','Ğ','Ü'],['A','S','D','F','G','H','J','K','L','Ş','İ'],['ENTER','Z','X','C','V','B','N','M','Ö','Ç','⌫']],
  en:[['Q','W','E','R','T','Y','U','I','O','P'],['A','S','D','F','G','H','J','K','L'],['ENTER','Z','X','C','V','B','N','M','⌫']],
};

function buildKeyboard(){
  keyboard.innerHTML=''; state.keyStatus={};
  const allKeys=[];
  (KEY_ROWS[state.lang]||KEY_ROWS.en).forEach(row=>{
    const rowEl=document.createElement('div'); rowEl.classList.add('keyboard-row');
    row.forEach(key=>{
      const btn=document.createElement('button'); btn.classList.add('key');
      btn.textContent=key; btn.dataset.key=key;
      if(key==='ENTER'||key==='⌫') btn.classList.add('wide');
      btn.addEventListener('click',()=>{
        handleKey(key); SFX.keyPress();
        gsap.timeline().to(btn,{scale:0.82,duration:0.07,ease:'power3.in'}).to(btn,{scale:1,duration:0.3,ease:'elasticPop'});
      });
      rowEl.appendChild(btn); allKeys.push(btn);
    });
    keyboard.appendChild(rowEl);
  });
  gsap.from(allKeys,{y:30,opacity:0,duration:0.4,stagger:{amount:0.4,from:'start'},ease:'power2.out',delay:0.6});
}

// ---- Türkçe karakter normalize ----
// JS'in default toUpperCase() Türkçe harfleri yanlış çevirir:
//   'ı' → 'I'  (olması gereken: 'I' ama oyun için sorunsuz)
//   'i' → 'I'  (oyun Türkçe'de 'İ' bekliyor olabilir)
// Bu map fiziksel klavye tuşlarından gelen değerleri doğru oyun harfine çevirir.
const TR_KEY_MAP = {
  'i':'İ', 'I':'İ',   // Türkçe 'i' büyük → İ (noktalı)
  'ı':'I',             // Türkçe 'ı' büyük → I (noktasız) — sadece tuş seviyesinde
  'ü':'Ü', 'u':'U',
  'ö':'Ö', 'o':'O',
  'ç':'Ç', 'c':'C',
  'ğ':'Ğ', 'g':'G',
  'ş':'Ş', 's':'S',
};

function toGameChar(key) {
  // Önce map'e bak, yoksa locale-aware toUpperCase
  if (TR_KEY_MAP[key]) return TR_KEY_MAP[key];
  return key.toLocaleUpperCase('tr-TR');
}

document.addEventListener('keydown',e=>{
  if(!canPlayTurn()) return;
  if(!document.getElementById('screenGame').classList.contains('active')) return;
  // Input/textarea odaklanmışsa yok say (arama kutusuna yazarken tetiklenmesin)
  const tag = document.activeElement?.tagName;
  if(tag === 'INPUT' || tag === 'TEXTAREA') return;
  if(e.key==='Enter') handleKey('ENTER');
  else if(e.key==='Backspace') handleKey('⌫');
  else {
    const ch = toGameChar(e.key);
    if(/^[A-ZÇĞİIÖŞÜ]$/.test(ch)) handleKey(ch);
  }
});

function handleKey(key){
  if(!canPlayTurn()) return;
  if(key==='⌫') deleteLetter();
  else if(key==='ENTER') submitGuess();
  else addLetter(key);
}

function addLetter(letter){
  if(!canPlayTurn()) return;
  if(state.currentCol>=state.wordLength) return;
  const tile=getTile(state.currentRow,state.currentCol);
  if(!tile) return;
  tile.textContent=letter;
  tile.classList.add('has-letter');
  gsap.set(tile,{borderColor:'rgba(139,92,246,0.45)'});
  gsap.fromTo(tile,{scale:1.18},{scale:1,duration:0.35,ease:'elasticPop'});
  state.currentGuess.push(letter); state.currentCol++;
}

function deleteLetter(){
  if(!canPlayTurn()) return;
  if(state.currentCol<=0) return;
  state.currentCol--; state.currentGuess.pop();
  const tile=getTile(state.currentRow,state.currentCol);
  gsap.to(tile,{scale:0.88,duration:0.1,yoyo:true,repeat:1,ease:'power2.inOut',onComplete:()=>{
    tile.textContent=''; tile.classList.remove('has-letter');
    gsap.set(tile,{borderColor:'rgba(90,110,200,0.2)'});
  }});
}

// =============================================
// TAHMİN GÖNDER
// =============================================
async function submitGuess(){
  if(!canPlayTurn()) return;
  if(state.currentCol<state.wordLength){
    showMessage(t('guessShort',state.wordLength),'error');
    shakeRow(state.currentRow); SFX.error(); return;
  }
  state._submitting = true;
  const guess=state.currentGuess.join('');

  // ---- ZOR MOD KONTROLÜ ----
  if(state.difficulty==='hard'){
    // Bilinen yeşil harflerin aynı konumda olması zorunlu
    for(const [col,letter] of Object.entries(state.greenPositions)){
      if(guess[col] !== letter){
        showMessage(t('hardViolation'),'error');
        shakeRow(state.currentRow); SFX.error();
        state._submitting = false;
        return;
      }
    }
    // Bilinen sarı harflerin tahmine dahil olması zorunlu
    for(const letter of state.yellowLetters){
      if(!guess.includes(letter)){
        showMessage(t('hardViolation'),'error');
        shakeRow(state.currentRow); SFX.error();
        state._submitting = false;
        return;
      }
    }
  }

  try{
    // Düello modunda farklı endpoint
    const guessEndpoint = (state.mode === 'duel' && state.duelId)
      ? `${API}/duel/${state.duelId}/guess`
      : `${API}/guess`;
    const guessBody = (state.mode === 'duel' && state.duelId)
      ? { guess, userId: session.userId, username: session.username }
      : { guess, target: state.targetWord, lang: state.lang, category: state.category };

    const res=await fetch(guessEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(guessBody)});
    const data=await res.json();
    if(!res.ok){
      if(data.notInDictionary){showMessage(t('notInDict',guess.toUpperCase()),'error');shakeRow(state.currentRow);SFX.error();}
      else showMessage(data.error,'error');
      state._submitting = false;
      return;
    }

    await revealRow(state.currentRow,data.result);
    updateKeyboard(data.result);
    guess.split('').forEach(ch=>state.usedLetters.add(ch));

    // ---- ZOR MOD: İpucu takibi ----
    if(state.difficulty==='hard'){
      data.result.forEach((item,col)=>{
        if(item.status==='correct') state.greenPositions[col]=item.letter;
        if(item.status==='present') state.yellowLetters.add(item.letter);
      });
    }

    // Emoji satırını ve ham durumları kaydet
    state.guessHistory.push(data.result.map(r=>r.status==='correct'?'🟩':r.status==='present'?'🟨':'⬛').join(''));
    state.rawGuessHistory.push(data.result.map(r=>r.status));

    if(data.isWin){
      state.gameOver=true;
      state._submitting = false;
      stopTimer();
      const attempts=state.currentRow+1;
      bounceRow(state.currentRow);
      showMessage(t('win'),'success');
      SFX.win();
      launchConfetti();
      showToast('success','🎉 Kazandın!',`${attempts} denemede buldun!`);
      showEndPanel(true, attempts, {});
      fetchWordDefinition(state.targetWord);
      saveScore(true, attempts).then(r=>{
        const { streak=0, bestStreak=0 } = r;
        let streakHtml='';
        if(streak>1){
          streakHtml=`<strong>${t('streakMsg',streak)}</strong><br>`;
          if(streak>=bestStreak) streakHtml+=`${t('newBest')}<br>`;
        }
        streakHtml+=`${t('streakLabel')}: <strong>${streak}</strong> &nbsp;|&nbsp; ${t('bestStreakLabel')}: <strong>${bestStreak}</strong>`;
        streakInfo.innerHTML=streakHtml;
        if(r.xpResult) showXPSummary(r.xpResult, true, attempts, r.usedBomb);
      });
      return;
    }
    state.currentRow++; state.currentCol=0; state.currentGuess=[];
    state._submitting = false;
    if(state.currentRow>=state.maxAttempts) triggerGameLoss();
  }catch{
    showMessage(t('serverErr'),'error');
    state._submitting = false;
  }
}

// ---- Skor kaydet ----
async function saveScore(won, attempts){
  if(!session.userId) return {};
  try{
    const usedBomb = state.bombCount < (settings.difficulty==='easy' ? 2 : 1);
    // Emoji grid oluştur
    const emojiGrid = state.guessHistory; // already built as emoji strings
    // Guesses raw array — her satır status dizisi
    const guesses = state.rawGuessHistory || [];
    let endpoint = `${API}/score`;
    let body = {
      userId:session.userId, username:session.username,
      won, attempts, wordLength:state.wordLength,
      lang:state.lang, category:state.category,
      difficulty: state.difficulty,
      word: state.targetWord !== '?????'? state.targetWord : null,
      guesses, emojiGrid,
    };
    if(state.mode==='daily'){
      endpoint = `${API}/daily/score`;
      body.dailyDate = state.dailyDate;
    } else if(state.mode==='weekly'){
      endpoint = `${API}/weekly/score`;
      body.weekId    = settings.activeWeeklyId;
      body.day       = settings.activeWeeklyDay;
    } else if(state.mode==='tournament'){
      endpoint = `${API}/tournament/${settings.activeTournamentId}/score`;
    } else if(state.mode==='duel' && state.duelId){
      endpoint = `${API}/duel/${state.duelId}/score`;
    }
    const res  = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data = await res.json();
    // XP ver
    const xpResult = await awardXP({
      won, attempts,
      isDaily:      state.mode==='daily',
      isWeekly:     state.mode==='weekly',
      isDuel:       state.mode==='duel',
      isTournament: state.mode==='tournament',
      difficulty:   state.difficulty,
      usedBomb,
    });
    return { streak:data.streak, bestStreak:data.bestStreak, xpResult, usedBomb };
  }catch{return {};}
}

// =============================================
// OYUN SONU PANELİ — streak + emoji grid + zorluk
// =============================================
function showEndPanel(won,attempts,scoreData={}){
  endPanel.classList.remove('hidden');
  
  // "Oyunu Sonlandır" butonunu gizle
  const quitBtnWrap = document.querySelector('.quit-btn-wrap');
  if (quitBtnWrap) {
    quitBtnWrap.style.display = 'none';
  }

  // Zorluk rozeti
  const diffBadge = document.getElementById('endDiffBadge');
  if(diffBadge){
    const icons={easy:'😊',normal:'🎯',hard:'🔥'};
    const labels={easy:'Kolay',normal:'Normal',hard:'Zor'};
    diffBadge.className=`end-difficulty-badge ${state.difficulty}`;
    diffBadge.textContent=`${icons[state.difficulty]} ${labels[state.difficulty]}${state.mode==='daily'?' · 📅 Daily':''}`;
    diffBadge.classList.remove('hidden');
    gsap.fromTo(diffBadge,{scale:0,opacity:0},{scale:1,opacity:1,duration:0.4,ease:'back.out(2)',delay:0.1});
  }

  // Streak bilgisi
  const {streak=0,bestStreak=0}=scoreData;
  let streakHtml='';
  if(won && streak>1){
    streakHtml=`<strong>${t('streakMsg',streak)}</strong><br>`;
    if(streak>=bestStreak) streakHtml+=`${t('newBest')}<br>`;
  }
  streakHtml+=`${t('streakLabel')}: <strong>${streak}</strong> &nbsp;|&nbsp; ${t('bestStreakLabel')}: <strong>${bestStreak}</strong>`;
  streakInfo.innerHTML=streakHtml;

  // Emoji grid
  shareGrid.textContent=state.guessHistory.join('\n');

  // Kelime tanımı — önce gizle, fetchWordDefinition gösterir
  const wordDef = document.getElementById('wordDefinition');
  const wordDefTitle = document.getElementById('wordDefTitle');
  const wordDefList  = document.getElementById('wordDefList');
  if(wordDef && state.lang==='tr'){
    wordDef.classList.remove('hidden');
    if(wordDefTitle) wordDefTitle.textContent = t('defTitle', state.targetWord.toLocaleLowerCase('tr-TR'));
    if(wordDefList)  wordDefList.innerHTML=`<div class="word-def-loading"><span class="nav-spin"></span>${t('defLoading')}</div>`;
    gsap.fromTo(wordDef,{opacity:0,y:10},{opacity:1,y:0,duration:0.4,ease:'power2.out',delay:0.3});
  } else if(wordDef){
    wordDef.classList.add('hidden');
  }

  gsap.fromTo(endPanel,{opacity:0,scale:0.88,y:20},{opacity:1,scale:1,y:0,duration:0.5,ease:'back.out(1.8)'});
}

// Ana sayfaya dön butonu
if (backToHomeBtn) {
  backToHomeBtn.addEventListener('click', () => {
    playBtnClick();
    gsap.to(endPanel,{opacity:0,scale:0.9,duration:0.2,ease:'power2.in',onComplete:()=>showScreen('screenSetup')});
  });
}

// Tekrar Oyna — aynı ayarlarla yeni oyun başlatır
if (restartBtn) {
  restartBtn.addEventListener('click', () => {
    playBtnClick();
    gsap.to(endPanel,{opacity:0,scale:0.9,duration:0.2,ease:'power2.in',onComplete:()=>startGame()});
  });
}

// =============================================
// OYUNU BIRAK — XP yok, kelime gösterilir
// =============================================
const quitBtn        = document.getElementById('quitBtn');
const modalQuit      = document.getElementById('modalQuit');
const btnQuitCancel  = document.getElementById('btnQuitCancel');
const btnQuitConfirm = document.getElementById('btnQuitConfirm');
const btnCloseQuit   = document.getElementById('btnCloseQuit');

function openQuitModal() {
  if (!modalQuit) return;
  modalQuit.classList.remove('hidden');
  gsap.fromTo(modalQuit, {backgroundColor:'rgba(0,0,0,0)'}, {backgroundColor:'rgba(0,0,0,0.72)', duration:0.25});
  gsap.fromTo('#quitBox', {scale:0.88,opacity:0}, {scale:1,opacity:1, duration:0.3, ease:'back.out(2)'});
}

function closeQuitModal() {
  if (!modalQuit) return;
  gsap.to(modalQuit, {backgroundColor:'rgba(0,0,0,0)', duration:0.2, ease:'power2.in'});
  gsap.to('#quitBox', {scale:0.9, opacity:0, duration:0.2, ease:'power2.in',
    onComplete: () => modalQuit.classList.add('hidden')});
}

quitBtn?.addEventListener('click', () => {
  if (state.gameOver) return; // oyun zaten bitmişse butonu işleme
  openQuitModal();
});

btnQuitCancel?.addEventListener('click', closeQuitModal);
btnCloseQuit?.addEventListener('click',  closeQuitModal);
modalQuit?.addEventListener('click', e => { if (e.target.id === 'modalQuit') closeQuitModal(); });

btnQuitConfirm?.addEventListener('click', () => {
  closeQuitModal();
  forfeitGame();
});

function forfeitGame() {
  if (state.gameOver) return;
  state.gameOver = true;
  stopTimer();

  // Kelimeyi göster — kaybetme mesajı gibi ama "sonlandırıldı" nüansıyla
  showMessage(`🚪 Sonlandırıldı! Kelime: ${state.targetWord}`, 'error');
  showToast('warn', '🚪 Oyun Sonlandırıldı', `Kelime: ${state.targetWord}`);
  SFX.lose();

  // Kelimeyi sesli olarak oku (Speech Synthesis)
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel(); // Mevcut sesleri durdur
      const textToSpeak = state.lang === 'tr'
        ? `Oyun sonlandırıldı. Belirlenen kelime: ${state.targetWord.toLowerCase()}`
        : `Game ended. The correct word was: ${state.targetWord.toLowerCase()}`;
      
      const utterance = new SpeechSynthesisUtterance(textToSpeak);
      utterance.lang = state.lang === 'tr' ? 'tr-TR' : 'en-US';
      utterance.rate = 0.85; // Net duyulması için hafif yavaş
      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn("Speech synthesis failed:", e);
    }
  }

  // Kareleri solar yap
  gsap.to('.tile', {scale:0.9, opacity:0.45, duration:0.6, stagger:{amount:0.4, from:'end'}, ease:'power2.in'});

  // End panel göster — skor yok, XP yok
  gsap.delayedCall(0.7, () => {
    showEndPanelQuit();
  });
}

function showEndPanelQuit() {
  endPanel.classList.remove('hidden');
  
  // "Oyunu Sonlandır" butonunu gizle
  const quitBtnWrap = document.querySelector('.quit-btn-wrap');
  if (quitBtnWrap) {
    quitBtnWrap.style.display = 'none';
  }

  // Zorluk rozeti
  const diffBadge = document.getElementById('endDiffBadge');
  if (diffBadge) {
    diffBadge.className  = `end-difficulty-badge ${state.difficulty}`;
    diffBadge.textContent = `🚪 Oyun Sonlandırıldı · Kelime: ${state.targetWord}`;
    diffBadge.classList.remove('hidden');
    gsap.fromTo(diffBadge,{scale:0,opacity:0},{scale:1,opacity:1,duration:0.4,ease:'back.out(2)',delay:0.1});
  }

  // Streak bilgisi — gösterme
  streakInfo.innerHTML = `<span style="color:var(--muted);font-size:0.85rem">Oyunu sonlandırdığın için XP kazanılmadı.</span>`;

  // Emoji grid — o ana kadar yapılan tahminler
  shareGrid.textContent = state.guessHistory.join('\n');

  // XP summary gizli kal
  const xpEl = document.getElementById('xpSummary');
  if (xpEl) xpEl.classList.add('hidden');

  // Kelime tanımı
  const wordDef      = document.getElementById('wordDefinition');
  const wordDefTitle = document.getElementById('wordDefTitle');
  const wordDefList  = document.getElementById('wordDefList');
  if (wordDef && state.lang === 'tr') {
    wordDef.classList.remove('hidden');
    if (wordDefTitle) wordDefTitle.textContent = t('defTitle', state.targetWord.toLocaleLowerCase('tr-TR'));
    if (wordDefList)  wordDefList.innerHTML = `<div class="word-def-loading"><span class="nav-spin"></span>${t('defLoading')}</div>`;
    fetchWordDefinition(state.targetWord);
    gsap.fromTo(wordDef,{opacity:0,y:10},{opacity:1,y:0,duration:0.4,ease:'power2.out',delay:0.3});
  } else if (wordDef) {
    wordDef.classList.add('hidden');
  }

  gsap.fromTo(endPanel,{opacity:0,scale:0.88,y:20},{opacity:1,scale:1,y:0,duration:0.5,ease:'back.out(1.8)'});
}

// =============================================
// FLIP (GSAP rotateX)
// =============================================
function revealRow(row,results){
  return new Promise(resolve=>{
    const tl=gsap.timeline({onComplete:resolve});
    results.forEach((item,col)=>{
      const tile=getTile(row,col);
      const delay=col*0.32;
      const bg=item.status==='correct'?'#065f46':item.status==='present'?'#78350f':'#1e2d4a';
      const borderColor=item.status==='correct'?'#10b981':item.status==='present'?'#f59e0b':'#1e2d4a';
      const textColor=item.status==='correct'?'#6ee7b7':item.status==='present'?'#fcd34d':'#4a5580';
      tl.to(tile,{rotateX:-90,duration:0.22,ease:'power2.in'},delay)
        .set(tile,{rotateX:90})
        .call(()=>{
          tile.classList.add(item.status);
          gsap.set(tile,{backgroundColor:bg, borderColor:borderColor, color:textColor});
          SFX[item.status]?.();
        })
        .to(tile,{rotateX:0,duration:0.28,ease:'back.out(1.6)'});
    });
  });
}

function bounceRow(row){
  const tiles=[]; for(let c=0;c<state.wordLength;c++) tiles.push(getTile(row,c));
  gsap.to(tiles,{y:-22,duration:0.28,stagger:0.07,ease:'power2.out',yoyo:true,repeat:1,onComplete:()=>gsap.set(tiles,{y:0})});
}

function shakeRow(row){
  const tiles=[]; for(let c=0;c<state.wordLength;c++) tiles.push(getTile(row,c));
  gsap.to(tiles,{keyframes:{x:[0,-8,7,-6,5,-3,2,0]},duration:0.45,ease:'none'});
}

// ---- Klavye renk güncelle ----
const COLOR_MAP={correct:{bg:'#4a8744',color:'#fff'},present:{bg:'#a8903a',color:'#fff'},absent:{bg:'#232325',color:'#3a3a3c'},eliminated:{bg:'#180808',color:'#400'}};
const priority={correct:3,present:2,absent:1};

function updateKeyboard(results){
  results.forEach(({letter,status})=>{const cur=state.keyStatus[letter];if(!cur||priority[status]>priority[cur])state.keyStatus[letter]=status;});
  document.querySelectorAll('.key').forEach(btn=>{
    const s=state.keyStatus[btn.dataset.key]; if(!s) return;
    btn.classList.remove('correct','present','absent','eliminated'); btn.classList.add(s);
    const c=COLOR_MAP[s];
    gsap.to(btn,{backgroundColor:c.bg,color:c.color,duration:0.35,ease:'power2.out'});
  });
}

// =============================================
// BOMBA JOKERİ
// =============================================
bombBtn.addEventListener('click',async()=>{
  if(state.bombCount<=0||state.gameOver) return;
  SFX.bomb();
  syncBombUseToServer(); // Sunucuya envanter düşüşünü bildir (best-effort)
  gsap.timeline()
    .to(bombBtn,{scale:1.25,duration:0.12,ease:'power3.out'})
    .to(bombBtn,{scale:0.9, duration:0.08,ease:'power3.in'})
    .to(bombBtn,{scale:1.08,duration:0.15,ease:'back.out(2)'})
    .to(bombBtn,{scale:1,   duration:0.2, ease:'power2.out'});
  try{
    const res=await fetch(`${API}/bomb-hint`,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({target:state.targetWord,usedLetters:Array.from(state.usedLetters),lang:state.lang})});
    const data=await res.json();
    if(!res.ok){showMessage(data.error,'error');return;}
    const letters=data.eliminatedLetters;
    if(letters.length===0){showMessage(t('noHint'),'error');return;}
    const targetBtns=[];
    letters.forEach(ch=>{
      state.keyStatus[ch]='eliminated';
      const btn=document.querySelector(`.key[data-key="${ch}"]`);
      if(btn){btn.classList.remove('correct','present','absent');btn.classList.add('eliminated');targetBtns.push(btn);}
    });
    gsap.fromTo(targetBtns,{scale:1.4,opacity:1},{scale:1,opacity:1,duration:0.5,stagger:0.12,ease:'elasticPop',
      onStart:()=>gsap.to(targetBtns,{backgroundColor:'#180808',color:'#400',duration:0.3,stagger:0.1,ease:'power2.out'})});
    gsap.timeline().to('#bombCount',{scale:1.6,duration:0.15,ease:'power2.out'}).to('#bombCount',{scale:1,duration:0.3,ease:'elasticPop'});
    eliminatedEl.textContent=`${t('eliminated')} ${letters.join('  ')}`;
    if(eliminatedEl.classList.contains('hidden')){
      eliminatedEl.classList.remove('hidden');
      gsap.fromTo(eliminatedEl,{opacity:0,y:-12,scale:0.9},{opacity:1,y:0,scale:1,duration:0.4,ease:'back.out(2)'});
    } else gsap.fromTo(eliminatedEl,{scale:1.05},{scale:1,duration:0.3,ease:'elasticPop'});
    state.bombCount--; bombCountEl.textContent=state.bombCount;
    if(state.bombCount<=0) bombBtn.disabled=true;
  }catch{showMessage(t('serverErr'),'error');}
});

// =============================================
// MESAJ
// =============================================
let _msgTween=null;
function showMessage(text,type=''){
  if(_msgTween) _msgTween.kill();
  messageEl.textContent=text; messageEl.className=`message ${type}`;
  _msgTween=gsap.timeline().fromTo(messageEl,{opacity:0,y:-8,scale:0.95},{opacity:1,y:0,scale:1,duration:0.28,ease:'back.out(2)'});
}
function clearMessage(){
  if(_msgTween) _msgTween.kill();
  gsap.to(messageEl,{opacity:0,duration:0.2});
  messageEl.className='message'; messageEl.textContent='';
}

// =============================================
// LEADERBOARD MODAL
// =============================================
const modalLb=document.getElementById('modalLeaderboard');
const modalBox=document.getElementById('modalBox');
const lbBody=document.getElementById('lbBody');
const lbTitle=document.getElementById('lbTitle');

async function openLeaderboard(){
  lbTitle.textContent=t('lbTitle'); lbBody.innerHTML='<p class="loading-text">Yükleniyor…</p>';
  modalLb.classList.remove('hidden');
  gsap.fromTo(modalLb,{backgroundColor:'rgba(0,0,0,0)'},{backgroundColor:'rgba(0,0,0,0.72)',duration:0.3,ease:'power2.out'});
  gsap.fromTo(modalBox,{scale:0.82,opacity:0,y:20},{scale:1,opacity:1,y:0,duration:0.38,ease:'back.out(2)'});
  try{
    const res=await fetch(`${API}/leaderboard`); const data=await res.json();
    renderLeaderboard(data.leaderboard||[]);
  }catch{lbBody.innerHTML='<p class="loading-text" style="color:#f55">Yüklenemedi.</p>';}
}

function closeLeaderboard(){
  gsap.to(modalLb,{backgroundColor:'rgba(0,0,0,0)',duration:0.25,ease:'power2.in'});
  gsap.to(modalBox,{scale:0.85,opacity:0,y:16,duration:0.25,ease:'power2.in',onComplete:()=>modalLb.classList.add('hidden')});
}

function renderLeaderboard(rows){
  if(rows.length===0){lbBody.innerHTML=`<p class="loading-text">${t('lbEmpty')}</p>`;return;}
  const sym=['🥇','🥈','🥉'],cls=['gold','silver','bronze'];
  let html=`<table class="lb-table"><thead><tr><th>#</th><th>${settings.lang==='en'?'Player':'Oyuncu'}</th><th>${t('lbWins')}</th><th>${t('lbPlayed')}</th><th>${t('lbRate')}</th><th>${t('lbAvg')}</th><th>🔥</th></tr></thead><tbody>`;
  rows.forEach((r,i)=>{
    html+=`<tr><td class="lb-rank ${i<3?cls[i]:''}">${i<3?sym[i]:i+1}</td><td class="lb-username">${escHtml(r.username)}</td><td class="lb-wins">${r.wins}</td><td>${r.played}</td><td class="lb-rate">%${r.winRate}</td><td>${r.avgAttempts}</td><td>${r.streak||0}</td></tr>`;
  });
  html+='</tbody></table>';
  lbBody.innerHTML=html;
  gsap.from('.lb-table tbody tr',{x:-24,opacity:0,duration:0.32,stagger:0.06,ease:'power2.out',delay:0.1});
}

document.getElementById('btnCloseLb').addEventListener('click',closeLeaderboard);
modalLb.addEventListener('click',e=>{if(e.target===modalLb)closeLeaderboard();});
document.getElementById('btnLeaderboard').addEventListener('click',openLeaderboard);
// ddLeaderboard navbar dropdown'dan da açılır (aşağıda navbar bloğunda bağlandı)

// =============================================
// İSTATİSTİK MODAL
// =============================================
const modalStats=document.getElementById('modalStats');
const statsBox=document.getElementById('statsBox');
const statsBody=document.getElementById('statsBody');
const statsTitle=document.getElementById('statsTitle');

async function openStats(){
  statsTitle.textContent=t('statsTitle');
  statsBody.innerHTML='<p class="loading-text">Yükleniyor…</p>';
  modalStats.classList.remove('hidden');
  gsap.fromTo(modalStats,{backgroundColor:'rgba(0,0,0,0)'},{backgroundColor:'rgba(0,0,0,0.72)',duration:0.3,ease:'power2.out'});
  gsap.fromTo(statsBox,{scale:0.82,opacity:0,y:20},{scale:1,opacity:1,y:0,duration:0.38,ease:'back.out(2)'});
  try{
    const res=await fetch(`${API}/stats/${session.userId}`); const data=await res.json();
    renderStats(data);
  }catch{statsBody.innerHTML='<p class="loading-text" style="color:#f55">Yüklenemedi.</p>';}
}

let _statsData = null;

function renderStats(d){
  _statsData = d;
  const maxDist=Math.max(...d.distribution,1);
  // Sekme wrapper + İstatistik sekmesi
  let html=`
    <div class="stats-tabs">
      <button class="stats-tab-btn active" id="tabStats">📊 İstatistik</button>
      <button class="stats-tab-btn" id="tabHistory">📋 Geçmiş</button>
    </div>
    <div id="statsTabContent">
    <div class="stats-grid">
      <div class="stat-box"><div class="stat-num">${d.played}</div><div class="stat-label">${t('statPlayed')}</div></div>
      <div class="stat-box"><div class="stat-num">${d.wins}</div><div class="stat-label">${t('statWins')}</div></div>
      <div class="stat-box"><div class="stat-num">%${d.winRate}</div><div class="stat-label">${t('statRate')}</div></div>
      <div class="stat-box"><div class="stat-num">${d.avgAttempts}</div><div class="stat-label">${t('statAvg')}</div></div>
    </div>
    <div class="streak-row">
      <div class="streak-box"><div class="streak-n">${d.streak}</div><div class="streak-l">${t('streakLabel')}</div></div>
      <div class="streak-box"><div class="streak-n">${d.bestStreak}</div><div class="streak-l">${t('bestStreakLabel')}</div></div>
    </div>
    <p class="dist-title" style="margin-top:20px">${t('distTitle')}</p>
  `;
  d.distribution.forEach((n,i)=>{
    const w=Math.round((n/maxDist)*100);
    html+=`<div class="dist-row"><div class="dist-num">${i+1}</div><div class="dist-bar-wrap"><div class="dist-bar" id="bar${i}" style="width:${w}%">${n>0?n:''}</div></div></div>`;
  });
  html += `</div>`; // #statsTabContent
  statsBody.innerHTML=html;

  // Sekme butonlarını bağla
  document.getElementById('tabStats')?.addEventListener('click', () => switchStatsTab('stats'));
  document.getElementById('tabHistory')?.addEventListener('click', () => switchStatsTab('history'));

  // Stat kutucukları stagger
  gsap.from('.stat-box,.streak-box',{y:20,opacity:0,duration:0.35,stagger:0.06,ease:'back.out(1.6)',delay:0.1});
  // Bar chart animasyonu
  d.distribution.forEach((_,i)=>{
    const bar=document.getElementById(`bar${i}`);
    if(!bar) return;
    const finalW=bar.style.width;
    gsap.fromTo(bar,{width:'0%'},{width:finalW,duration:0.6,ease:'power2.out',delay:0.2+i*0.05});
  });
  gsap.from('.dist-row',{x:-20,opacity:0,duration:0.3,stagger:0.07,ease:'power2.out',delay:0.3});
}

function switchStatsTab(tab) {
  const tabStatsBtn = document.getElementById('tabStats');
  const tabHistBtn  = document.getElementById('tabHistory');
  const content     = document.getElementById('statsTabContent');
  if (!content) return;

  if (tab === 'stats') {
    tabStatsBtn?.classList.add('active');
    tabHistBtn?.classList.remove('active');
    if (!_statsData) return;
    const d = _statsData;
    const maxDist = Math.max(...d.distribution, 1);
    let html = `
      <div class="stats-grid">
        <div class="stat-box"><div class="stat-num">${d.played}</div><div class="stat-label">${t('statPlayed')}</div></div>
        <div class="stat-box"><div class="stat-num">${d.wins}</div><div class="stat-label">${t('statWins')}</div></div>
        <div class="stat-box"><div class="stat-num">%${d.winRate}</div><div class="stat-label">${t('statRate')}</div></div>
        <div class="stat-box"><div class="stat-num">${d.avgAttempts}</div><div class="stat-label">${t('statAvg')}</div></div>
      </div>
      <div class="streak-row">
        <div class="streak-box"><div class="streak-n">${d.streak}</div><div class="streak-l">${t('streakLabel')}</div></div>
        <div class="streak-box"><div class="streak-n">${d.bestStreak}</div><div class="streak-l">${t('bestStreakLabel')}</div></div>
      </div>
      <p class="dist-title" style="margin-top:20px">${t('distTitle')}</p>
    `;
    d.distribution.forEach((n,i) => {
      const w = Math.round((n/maxDist)*100);
      html += `<div class="dist-row"><div class="dist-num">${i+1}</div><div class="dist-bar-wrap"><div class="dist-bar" id="bar${i}" style="width:${w}%">${n>0?n:''}</div></div></div>`;
    });
    gsap.to(content, { opacity:0, x:-20, duration:0.18, ease:'power2.in', onComplete:()=>{
      content.innerHTML = html;
      gsap.fromTo(content,{opacity:0,x:20},{opacity:1,x:0,duration:0.25,ease:'snappySlide'});
      gsap.from('.stat-box,.streak-box',{y:16,opacity:0,duration:0.3,stagger:0.05,ease:'back.out(1.6)',delay:0.05});
      d.distribution.forEach((_,i)=>{
        const bar=document.getElementById(`bar${i}`);
        if(bar){const fw=bar.style.width;gsap.fromTo(bar,{width:'0%'},{width:fw,duration:0.5,ease:'power2.out',delay:0.1+i*0.04});}
      });
    }});
  } else {
    tabStatsBtn?.classList.remove('active');
    tabHistBtn?.classList.add('active');
    renderHistoryTab(_statsData?.recent || []);
  }
}

function closeStats(){
  gsap.to(modalStats,{backgroundColor:'rgba(0,0,0,0)',duration:0.25,ease:'power2.in'});
  gsap.to(statsBox,{scale:0.85,opacity:0,y:16,duration:0.25,ease:'power2.in',onComplete:()=>modalStats.classList.add('hidden')});
}

document.getElementById('btnCloseStats').addEventListener('click',closeStats);
modalStats.addEventListener('click',e=>{if(e.target===modalStats)closeStats();});
document.getElementById('btnStats').addEventListener('click',openStats);
// ddStats navbar dropdown'dan da açılır (aşağıda navbar bloğunda bağlandı)

// =============================================
// ÇIKIŞ
// =============================================
document.getElementById('btnLogout').addEventListener('click',()=>{
  gsap.to('#setupCard',{opacity:0,y:20,duration:0.3,ease:'power2.in',onComplete:()=>{
    gsap.set('#setupCard',{opacity:1,y:0});
    session.userId=null; session.username=null;
    // LocalStorage'dan session temizlemeye gerek yok (zaten kaydetmiyoruz)
    // localStorage.removeItem('lexicon-session');
    showScreen('screenAuth');
  }});
});

// =============================================
// NAVBAR — GSAP Animasyonları + Mantık
// =============================================
(function initNavbar(){
  const navUserBtn    = document.getElementById('navUserBtn');
  const navDropdown   = document.getElementById('navDropdown');
  const navChevron    = document.getElementById('navChevron');
  const navAvatar     = document.getElementById('navAvatar');
  const navUsername   = document.getElementById('navUsername');
  const navDdAvatar   = document.getElementById('navDdAvatar');
  const navDdName     = document.getElementById('navDdName');
  const navSearchInput= document.getElementById('navSearchInput');
  const navSearchClear= document.getElementById('navSearchClear');
  const navSearchResult=document.getElementById('navSearchResult');
  const navSearchBox  = document.getElementById('navSearchBox');
  const navLogo       = document.getElementById('navLogo');

  let dropdownOpen = false;
  let searchDebounce = null;

  /* ---- Navbar giriş animasyonu (oyun başlayınca) ---- */
  function animateNavbarIn(){
    const tl = gsap.timeline();
    tl.fromTo('#gameNavbar',
      { y: -70, opacity: 0 },
      { y: 0,   opacity: 1, duration: 0.55, ease: 'back.out(1.4)' }
    )
    .fromTo('#navLogo',
      { x: -30, opacity: 0 },
      { x: 0,   opacity: 1, duration: 0.4,  ease: 'power3.out' }, '-=0.25'
    )
    .fromTo('#navCatPill',
      { x: -20, opacity: 0 },
      { x: 0,   opacity: 1, duration: 0.35, ease: 'power2.out' }, '-=0.2'
    )
    .fromTo('#navSearchWrap',
      { scaleX: 0, opacity: 0, transformOrigin: 'center' },
      { scaleX: 1, opacity: 1, duration: 0.4, ease: 'back.out(1.6)' }, '-=0.2'
    )
    .fromTo('#timerChip',
      { x: 24, opacity: 0 },
      { x: 0,  opacity: 1, duration: 0.35, ease: 'power2.out' }, '-=0.25'
    )
    .fromTo('#navUserBtn',
      { x: 30, opacity: 0 },
      { x: 0,  opacity: 1, duration: 0.4,  ease: 'back.out(1.4)' }, '-=0.25'
    );
  }

  /* Logo'ya tıklayınca setup'a dön */
  navLogo.addEventListener('click', ()=>{
    gsap.timeline()
      .to(navLogo, { scale: 0.9, duration: 0.1, ease: 'power2.in' })
      .to(navLogo, { scale: 1,   duration: 0.3, ease: 'elasticPop' });
    stopTimer();
    showScreen('screenSetup');
  });

  /* Logo hover parlaması */
  navLogo.addEventListener('mouseenter', ()=>{
    gsap.to('.nav-logo-text', { filter:'drop-shadow(0 0 18px rgba(0,212,255,0.8))', duration:0.3 });
  });
  navLogo.addEventListener('mouseleave', ()=>{
    gsap.to('.nav-logo-text', { filter:'drop-shadow(0 0 12px rgba(139,92,246,0.5))', duration:0.4 });
  });

  /* ---- Dropdown Aç/Kapat ---- */
  function openDropdown(){
    dropdownOpen = true;
    navDropdown.classList.remove('hidden');
    gsap.set(navDropdown, { display:'block', opacity:0, y:-10, scale:0.92, transformOrigin:'top right' });
    gsap.to(navDropdown, { opacity:1, y:0, scale:1, duration:0.28, ease:'back.out(2)' });
    gsap.to(navChevron,  { rotate:180, duration:0.3, ease:'power2.out' });
    navUserBtn.classList.add('open');
    // Dropdown item'larını stagger ile göster
    gsap.from('.nav-dd-item, .nav-dropdown-header', {
      y: 8, opacity: 0, duration: 0.22,
      stagger: 0.04, ease: 'power2.out', delay: 0.05
    });
  }

  function closeDropdown(){
    dropdownOpen = false;
    navUserBtn.classList.remove('open');
    gsap.to(navDropdown, {
      opacity: 0, y: -8, scale: 0.94, duration: 0.2, ease: 'power2.in',
      onComplete: ()=> navDropdown.classList.add('hidden')
    });
    gsap.to(navChevron, { rotate: 0, duration: 0.25, ease: 'power2.out' });
  }

  navUserBtn.addEventListener('click', (e)=>{
    e.stopPropagation();
    // Buton press animasyonu
    gsap.timeline()
      .to(navUserBtn, { scale:0.95, duration:0.08, ease:'power2.in' })
      .to(navUserBtn, { scale:1,    duration:0.25, ease:'back.out(2)' });
    dropdownOpen ? closeDropdown() : openDropdown();
  });

  // Dışarı tıklayınca kapat
  document.addEventListener('click', (e)=>{
    if(dropdownOpen && !navDropdown.contains(e.target) && e.target !== navUserBtn){
      closeDropdown();
    }
  });

  /* ---- Dropdown item aksiyonları ---- */
  document.getElementById('ddStats').addEventListener('click', ()=>{
    closeDropdown(); openStats();
  });
  document.getElementById('ddLeaderboard').addEventListener('click', ()=>{
    closeDropdown(); openLeaderboard();
  });
  document.getElementById('ddLogout').addEventListener('click', ()=>{
    closeDropdown();
    gsap.to('#gameNavbar',{ y:-70, opacity:0, duration:0.35, ease:'power2.in' });
    stopTimer();
    gsap.delayedCall(0.3, ()=>{
      session.userId=null; session.username=null;
      // LocalStorage'dan session temizlemeye gerek yok (zaten kaydetmiyoruz)
      // localStorage.removeItem('lexicon-session');
      showScreen('screenAuth');
      gsap.set('#gameNavbar', { y:0, opacity:1 });
    });
  });

  /* Ses toggle senkronizasyonu */
  const navSoundToggle = document.getElementById('navSoundToggle');
  navSoundToggle.addEventListener('change', ()=>{
    settings.sound = navSoundToggle.checked;
    const st = document.getElementById('soundToggle');
    if(st) st.checked = navSoundToggle.checked;
  });

  /* ---- Arama Kutusu ---- */
  navSearchInput.addEventListener('input', ()=>{
    const val = navSearchInput.value.trim();
    if(val.length > 0){
      navSearchClear.classList.remove('hidden');
      gsap.fromTo(navSearchClear, { opacity:0, scale:0.7 }, { opacity:1, scale:1, duration:0.2, ease:'back.out(2)' });
    } else {
      navSearchClear.classList.add('hidden');
      hideSearchResult();
    }
    clearTimeout(searchDebounce);
    if(val.length >= 2){
      searchDebounce = setTimeout(()=> doSearch(val), 320);
    } else {
      hideSearchResult();
    }
  });

  navSearchInput.addEventListener('focus', ()=>{
    gsap.to(navSearchBox, {
      borderColor:'rgba(139,92,246,0.5)',
      boxShadow:'0 0 0 3px rgba(139,92,246,0.1), 0 0 20px rgba(139,92,246,0.08)',
      duration:0.25
    });
  });

  navSearchInput.addEventListener('blur', ()=>{
    gsap.to(navSearchBox, {
      borderColor:'rgba(90,110,200,0.18)',
      boxShadow:'none',
      duration:0.3
    });
    setTimeout(hideSearchResult, 200);
  });

  navSearchClear.addEventListener('click', ()=>{
    navSearchInput.value = '';
    navSearchClear.classList.add('hidden');
    hideSearchResult();
    gsap.timeline()
      .to(navSearchClear, { scale:1.3, opacity:0, duration:0.15, ease:'power2.in' })
      .set(navSearchClear, { scale:1, opacity:1 });
    navSearchInput.focus();
  });

  async function doSearch(query){
    try{
      const res  = await fetch(`${API}/search?q=${encodeURIComponent(query)}&lang=${state.lang||settings.lang}`);
      const data = await res.json();
      renderSearchResult(data.results || [], query);
    }catch{
      renderSearchResult([], query, true);
    }
  }

  function renderSearchResult(results, query, isError=false){
    if(isError){
      navSearchResult.innerHTML=`<div class="nav-search-empty">Bağlantı hatası</div>`;
    } else if(results.length === 0){
      navSearchResult.innerHTML=`<div class="nav-search-empty">Sonuç bulunamadı: <em>${escHtml(query)}</em></div>`;
    } else {
      navSearchResult.innerHTML = results.slice(0,8).map(w=>
        `<div class="nav-search-item" data-word="${escHtml(w.word)}">
          <span class="nav-si-word">${escHtml(w.word)}</span>
          ${w.category ? `<span class="nav-si-cat">${escHtml(w.category)}</span>` : ''}
        </div>`
      ).join('');
      navSearchResult.querySelectorAll('.nav-search-item').forEach(item=>{
        item.addEventListener('click', ()=>{
          navSearchInput.value = item.dataset.word;
          hideSearchResult();
          gsap.fromTo(navSearchBox, { scale:1.03 }, { scale:1, duration:0.3, ease:'elasticPop' });
        });
      });
    }
    navSearchResult.classList.remove('hidden');
    gsap.fromTo(navSearchResult,
      { opacity:0, y:-8, scale:0.97 },
      { opacity:1, y:0,  scale:1,   duration:0.22, ease:'back.out(1.8)' }
    );
    // Sonuç satırlarını stagger
    gsap.from('.nav-search-item, .nav-search-empty', {
      x: -12, opacity: 0, duration: 0.2, stagger: 0.05, ease:'power2.out', delay:0.05
    });
  }

  function hideSearchResult(){
    if(navSearchResult.classList.contains('hidden')) return;
    gsap.to(navSearchResult, {
      opacity:0, y:-6, scale:0.97, duration:0.18, ease:'power2.in',
      onComplete: ()=> navSearchResult.classList.add('hidden')
    });
  }

  /* ---- Navbar'ı dışarıdan tetikleyebilmek için export ---- */
  window._navbarAnimateIn = animateNavbarIn;
  window._closeDropdown   = closeDropdown;
  window._navbarSetUser   = function(username){
    const initial = (username||'?')[0].toUpperCase();
    if(navAvatar)    navAvatar.textContent   = initial;
    if(navUsername)  navUsername.textContent = username;
    if(navDdAvatar)  navDdAvatar.textContent = initial;
    if(navDdName)    navDdName.textContent   = username;
    // Avatar renk animasyonu
    gsap.fromTo(navAvatar, { scale:0, rotate:-45 }, { scale:1, rotate:0, duration:0.5, ease:'back.out(2)', delay:0.1 });
  };
})();

// =============================================
// KELİME TANIMI
// =============================================
// ASCII olarak saklanan Türkçe kelimeleri TDK için doğru Türkçe karakterlere çevirir
// Ör: BALIK → balık, YUZME → yüzme, SELIM → selim (değişmez)
function turkishNormalize(word) {
  return word.toLocaleLowerCase('tr-TR');
}

async function fetchWordDefinition(word){
  const wordDefList  = document.getElementById('wordDefList');
  const wordDef      = document.getElementById('wordDefinition');
  if(!wordDef || !wordDefList) return;

  // Türkçe için TDK, İngilizce için basit açıklama
  if(state.lang === 'en') {
    wordDefList.innerHTML = `<div class="word-def-item">
      <span class="word-def-text">${escHtml(word.toUpperCase())} - ${settings.category || 'General category'}</span>
    </div>`;
    return;
  }

  try{
    // Türkçe normalize ile TDK'ya sorgula
    const normalized = turkishNormalize(word);
    const res  = await fetch(`${API}/definition?word=${encodeURIComponent(normalized)}`);
    const data = await res.json();
    const defs = data.definitions || [];

    if(defs.length===0){
      wordDef.classList.add('hidden');
      return;
    }

    wordDefList.innerHTML = defs.map(d=>`
      <div class="word-def-item">
        <span class="word-def-num">${d.num}.</span>
        ${d.type ? `<span class="word-def-type">${escHtml(d.type)}</span>` : ''}
        <span class="word-def-text">${escHtml(d.text)}</span>
      </div>
    `).join('');

    // Stagger animasyonu
    gsap.from('.word-def-item',{
      x:-16, opacity:0, duration:0.3,
      stagger:0.07, ease:'power2.out', delay:0.1
    });
  }catch{
    // Bağlantı hatası — tanım bölümünü gizle
    if(wordDef) wordDef.classList.add('hidden');
  }
}

// =============================================
// TOAST BİLDİRİM SİSTEMİ
// =============================================
const toastContainer = document.getElementById('toastContainer');

/**
 * @param {'success'|'error'|'info'|'warn'} type
 * @param {string} title
 * @param {string} [sub]
 * @param {number} [duration=4000]
 */
function showToast(type, title, sub='', duration=4000){
  const icons={success:'✅',error:'❌',info:'ℹ️',warn:'⚠️'};
  const el = document.createElement('div');
  el.className=`toast toast-${type}`;
  el.innerHTML=`
    <span class="toast-icon">${icons[type]||'💬'}</span>
    <div class="toast-body">
      <div class="toast-title">${escHtml(title)}</div>
      ${sub?`<div class="toast-sub">${escHtml(sub)}</div>`:''}
    </div>
    <button class="toast-close" type="button">✕</button>
    <div class="toast-progress"></div>
  `;
  toastContainer.appendChild(el);

  // Giriş animasyonu
  gsap.fromTo(el,
    {x:80, opacity:0, scale:0.92},
    {x:0,  opacity:1, scale:1, duration:0.35, ease:'back.out(1.8)'}
  );

  // Progress bar
  const bar=el.querySelector('.toast-progress');
  if(bar) gsap.fromTo(bar,{width:'100%'},{width:'0%',duration:duration/1000,ease:'none'});

  // Otomatik kapat
  const timer = setTimeout(()=>dismissToast(el), duration);

  // Manuel kapat
  el.querySelector('.toast-close').addEventListener('click',()=>{
    clearTimeout(timer); dismissToast(el);
  });
  el.addEventListener('click',()=>{ clearTimeout(timer); dismissToast(el); });

  return el;
}

function dismissToast(el){
  if(!el.parentNode) return;
  gsap.to(el,{
    x:60, opacity:0, scale:0.9, duration:0.22, ease:'power2.in',
    onComplete:()=>el.remove()
  });
}

// =============================================
// YARDIMCI
// =============================================
function getTile(row,col){return document.getElementById(`tile-${row}-${col}`);}
function escHtml(str){return str.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

// =============================================
// TEMA SİSTEMİ — Dark / Light
// =============================================
(function initTheme(){
  // Kayıtlı temayı oku, yoksa dark
  let currentTheme = localStorage.getItem('lexicon-theme') || 'dark';

  // Tüm toggle butonlarının thumb ve icon referansları
  const toggles = [
    { btn:'themeToggleAuth',  thumb:'themeThumbAuth',  icon:'themeIconAuth',  label:'themeLabelAuth' },
    { btn:'themeToggleSetup', thumb:'themeThumbSetup',  icon:'themeIconSetup', label:null },
    { btn:'themeToggleNav',   thumb:'themeThumbNav',    icon:'themeIconNav',   label:null },
  ];

  function applyTheme(theme, animate = false){
    currentTheme = theme;
    localStorage.setItem('lexicon-theme', theme);
    document.documentElement.setAttribute('data-theme', theme);

    const isLight  = theme === 'light';
    const icon     = isLight ? '☀️' : '🌙';
    const labelTxt = isLight ? 'Açık'  : 'Koyu';
    const thumbX   = isLight ? 16 : 0;

    // Dropdown tema etiketi
    const ddThemeEl = document.getElementById('ddThemeLabel');
    if(ddThemeEl) ddThemeEl.textContent = isLight ? 'Açık Tema' : 'Koyu Tema';

    toggles.forEach(({ btn, thumb, icon: iconId, label }) => {
      const thumbEl = document.getElementById(thumb);
      const iconEl  = document.getElementById(iconId);
      const labelEl = label ? document.getElementById(label) : null;

      if(iconEl)  iconEl.textContent  = icon;
      if(labelEl) labelEl.textContent = labelTxt;

      if(thumbEl){
        if(animate){
          gsap.to(thumbEl, {
            x: thumbX,
            duration: 0.35,
            ease: 'back.out(2)',
          });
          // Thumb rengi
          gsap.to(thumbEl, {
            background: isLight
              ? 'linear-gradient(135deg, #f59e0b, #f97316)'
              : 'linear-gradient(135deg, #8b5cf6, #00d4ff)',
            duration: 0.3,
          });
        } else {
          gsap.set(thumbEl, {
            x: thumbX,
            background: isLight
              ? 'linear-gradient(135deg, #f59e0b, #f97316)'
              : 'linear-gradient(135deg, #8b5cf6, #00d4ff)',
          });
        }
      }
    });

    // Sayfa geçiş flash efekti (animasyonlu değişimde)
    if(animate){
      const flash = document.createElement('div');
      flash.style.cssText = `
        position:fixed;inset:0;z-index:9999;pointer-events:none;
        background:${isLight ? 'rgba(240,242,250,0.35)' : 'rgba(8,11,20,0.35)'};
      `;
      document.body.appendChild(flash);
      gsap.fromTo(flash,
        { opacity: 1 },
        { opacity: 0, duration: 0.45, ease: 'power2.out',
          onComplete: () => flash.remove()
        }
      );

      // Buton scale animasyonu
      toggles.forEach(({ btn }) => {
        const el = document.getElementById(btn);
        if(el) gsap.timeline()
          .to(el, { scale: 0.88, duration: 0.1, ease: 'power2.in' })
          .to(el, { scale: 1,    duration: 0.4, ease: 'back.out(2)' });
      });
    }
  }

  // Her butona tıklama bağla
  toggles.forEach(({ btn }) => {
    const el = document.getElementById(btn);
    if(!el) return;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      applyTheme(currentTheme === 'dark' ? 'light' : 'dark', true);
    });
  });

  // Sayfa yüklenince uygula (animasyonsuz)
  applyTheme(currentTheme, false);

  // Dışarıdan erişim için
  window._applyTheme  = applyTheme;
  window._getTheme    = () => currentTheme;
})();

// =============================================
// PWA SERVICE WORKER KAYDI
// =============================================
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

// =============================================
// XP & SEVİYE SİSTEMİ — Frontend
// =============================================
const LEVEL_DATA = [
  {level:1,minXp:0,title:'Acemi',icon:'🌱'},
  {level:2,minXp:100,title:'Öğrenci',icon:'📖'},
  {level:3,minXp:250,title:'Kelimeci',icon:'✏️'},
  {level:4,minXp:500,title:'Sözcük Ustası',icon:'🔤'},
  {level:5,minXp:900,title:'Dil Uzmanı',icon:'🧠'},
  {level:6,minXp:1400,title:'Leksikon',icon:'📚'},
  {level:7,minXp:2000,title:'Filolog',icon:'🏛️'},
  {level:8,minXp:2800,title:'Dil Filozofu',icon:'🌟'},
  {level:9,minXp:3800,title:'Grand Master',icon:'👑'},
  {level:10,minXp:5000,title:'LEXICON Efsanesi',icon:'🔱'},
];

function calcLevelFE(totalXp) {
  return [...LEVEL_DATA].reverse().find(l => totalXp >= l.minXp) || LEVEL_DATA[0];
}

async function loadUserXP() {
  if (!session.userId) return;
  try {
    const res  = await fetch(`${API}/user/${session.userId}/xp`);
    const data = await res.json();
    if (!res.ok) return;
    updateXPChip(data);
  } catch {}
}

function updateXPChip(data) {
  const icon  = document.getElementById('navXpIcon');
  const level = document.getElementById('navXpLevel');
  const bar   = document.getElementById('navXpBar');
  const pct   = document.getElementById('navXpPct');
  const ddSub = document.getElementById('navDdLevelSub');
  const ddBar = document.getElementById('navDdXpBar');
  const ddLbl = document.getElementById('navDdXpLabel');

  if (icon)  icon.textContent  = data.levelIcon || '🌱';
  if (level) level.textContent = `Lv.${data.level || 1}`;
  if (bar)   bar.style.width   = `${data.progress || 0}%`;
  if (pct)   pct.textContent   = `${data.progress || 0}%`;
  if (ddSub) ddSub.textContent = `${data.levelIcon} ${data.levelTitle} · Lv.${data.level}`;
  if (ddBar) ddBar.style.width = `${data.progress || 0}%`;
  if (ddLbl) {
    const cur = data.currentLevelXp || 0;
    const nxt = data.nextLevelXp;
    ddLbl.textContent = nxt ? `${cur} / ${nxt} XP` : `${data.totalXp} XP (Max)`;
  }
}

async function awardXP({ won, attempts, isDaily=false, isWeekly=false, isDuel=false,
                          isTournament=false, difficulty='normal', usedBomb=false }) {
  if (!session.userId) return null;
  // XP miktarını frontend'de hesapla (backend de hesaplar ama görsel için lazım)
  let xp = 10;
  if (won) {
    const ab = [0,150,100,70,50,35,20];
    xp += (ab[Math.min(attempts,6)] || 10) + 30;
    if (isDaily)      xp += 50;
    if (isWeekly)     xp += 200;
    if (isDuel)       xp += 60;
    if (isTournament) xp += 100;
    if (!usedBomb)    xp += 20;
    if (difficulty === 'hard') xp = Math.floor(xp * 1.5);
  }
  try {
    const res  = await fetch(`${API}/user/${session.userId}/xp`, {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ xpEarned: xp }),
    });
    const data = await res.json();
    if (!res.ok) return { xpEarned: xp };
    updateXPChip(data);
    if (data.leveledUp) animateLevelUp(data);
    if (data.newBadges?.length) {
      data.newBadges.forEach(b => {
        setTimeout(() => showToast('success', `🏅 Rozet Kazandın!`, `${b.icon} ${b.name}`), 800);
        playBadgeEarned();
      });
    }
    return { xpEarned: xp, ...data };
  } catch { return { xpEarned: xp }; }
}

function animateLevelUp(data) {
  const chip = document.getElementById('navXpChip');
  if (chip) {
    chip.classList.add('leveled-up');
    setTimeout(() => chip.classList.remove('leveled-up'), 2800);
    gsap.timeline()
      .to(chip, {scale:1.18, duration:0.2, ease:'power2.out'})
      .to(chip, {scale:1,   duration:0.4, ease:'back.out(2)'});
  }
  showToast('success', `🎉 Seviye Atladın!`,
    `${data.levelIcon || '⭐'} ${data.levelTitle} — Lv.${data.level}`, 5000);
  launchConfetti();
  if (typeof playLevelUp === 'function') playLevelUp();
}

function showXPSummary(xpResult, won, attempts, usedBomb) {
  const el    = document.getElementById('xpSummary');
  const title = document.getElementById('xpSummaryTitle');
  const rows  = document.getElementById('xpSummaryRows');
  const bar   = document.getElementById('xpBarFill');
  const lbl   = document.getElementById('xpBarLabel');
  if (!el) return;

  const xp = xpResult?.xpEarned || 0;
  if (title) title.textContent = `⚡ +${xp} XP KAZANDIN!`;

  const parts = [];
  if (won) {
    parts.push(['Oyun tamamlama', '+10']);
    parts.push(['Kazanma', '+30']);
    const ab = [null,'+150','+100','+70','+50','+35','+20'];
    if (ab[attempts]) parts.push([`${attempts}. tahminde`, ab[attempts]]);
    if (!usedBomb) parts.push(['Bombasız', '+20']);
    if (state.mode==='daily')      parts.push(['Günlük mod', '+50']);
    if (state.mode==='weekly')     parts.push(['Haftalık', '+200']);
    if (state.mode==='duel')       parts.push(['Düello', '+60']);
    if (state.mode==='tournament') parts.push(['Turnuva', '+100']);
    if (state.difficulty==='hard') parts.push(['Zor mod (×1.5)', '']);
  } else {
    parts.push(['Tamamlama', '+10']);
  }

  if (rows) rows.innerHTML = parts.map(([k,v]) =>
    `<div class="xp-summary-row"><span>${escHtml(k)}</span><span class="xp-row-val">${escHtml(v)}</span></div>`
  ).join('');

  const prog = xpResult?.progress || 0;
  if (bar) { bar.style.width = '0%'; gsap.to(bar, {width:`${prog}%`, duration:1.2, ease:'power2.out', delay:0.3}); }
  if (lbl) {
    const cur = xpResult?.currentLevelXp || 0;
    const nxt = xpResult?.nextLevelXp;
    lbl.textContent = `Lv.${xpResult?.level||1} — ${nxt ? `${cur}/${nxt} XP` : 'Max Seviye'}`;
  }

  el.classList.remove('hidden');
  gsap.fromTo(el, {opacity:0,y:12}, {opacity:1,y:0, duration:0.4, ease:'power2.out', delay:0.5});
}

// =============================================
// ROZET MODALI
// =============================================
document.getElementById('ddBadges')?.addEventListener('click', () => {
  if (typeof window._closeDropdown === 'function') window._closeDropdown();
  openBadges();
});

async function openBadges() {
  const modal = document.getElementById('modalBadges');
  const body  = document.getElementById('badgesBody');
  if (!modal || !body) return;
  modal.classList.remove('hidden');
  body.innerHTML = '<p class="loading-text">Yükleniyor…</p>';
  gsap.fromTo(modal, {backgroundColor:'rgba(0,0,0,0)'}, {backgroundColor:'rgba(0,0,0,0.72)', duration:0.3});
  gsap.fromTo('#badgesBox', {scale:0.82,opacity:0,y:20}, {scale:1,opacity:1,y:0, duration:0.38, ease:'back.out(2)'});
  try {
    const res  = await fetch(`${API}/user/${session.userId}/badges`);
    const data = await res.json();
    renderBadges(data.badges || []);
  } catch { body.innerHTML = '<p class="loading-text" style="color:#f55">Yüklenemedi.</p>'; }
}

function renderBadges(badges) {
  const body = document.getElementById('badgesBody');
  if (!body) return;
  const BADGE_COND = {
    first_win:'İlk oyunu kazan', streak_3:'3 gün üst üste kazan',
    streak_7:'7 gün serisi yap', streak_30:'30 gün serisi yap',
    perfect_1:'1. denemede kelimeyi bul', no_bomb:'10 kez bombasız kazan',
    hard_winner:'Zor modda 5 kez kazan', weekly_done:'Haftalık challenge tamamla',
    duel_master:'10 düello kazan', lexicon_10:'Lv.10\'a ulaş',
  };
  const html = '<div class="badges-grid">' +
    badges.map(b => `
      <div class="badge-item ${b.earned ? 'earned' : 'locked'}">
        <span class="badge-icon">${b.icon}</span>
        <div>
          <div class="badge-name">${escHtml(b.name)}</div>
          ${b.earned
            ? `<div class="badge-date">✓ ${new Date(b.earnedAt).toLocaleDateString('tr-TR')}</div>`
            : `<div class="badge-cond">🔒 ${escHtml(BADGE_COND[b.id]||'')}</div>`
          }
        </div>
      </div>`
    ).join('') + '</div>';
  body.innerHTML = html;
  gsap.from('.badge-item', {scale:0.8, opacity:0, duration:0.3, stagger:0.05, ease:'back.out(1.6)', delay:0.1});
}

function closeBadges() {
  const modal = document.getElementById('modalBadges');
  if (!modal) return;
  gsap.to(modal, {backgroundColor:'rgba(0,0,0,0)', duration:0.25, ease:'power2.in'});
  gsap.to('#badgesBox', {scale:0.85,opacity:0,y:16, duration:0.25, ease:'power2.in',
    onComplete: () => modal.classList.add('hidden')});
}
document.getElementById('btnCloseBadges')?.addEventListener('click', closeBadges);
document.getElementById('modalBadges')?.addEventListener('click', e => { if (e.target.id==='modalBadges') closeBadges(); });

// =============================================
// AKILLI İPUCU
// =============================================
let hintState = { used: [], count: 3 };

function initHintBtn() {
  const btn = document.getElementById('hintBtn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    if (state.gameOver) return;
    if (state.difficulty === 'hard') {
      showToast('warn','🔥 Zor Mod','Zor modda ipucu kullanılamaz!'); return;
    }
    if (hintState.used.length >= hintState.count) {
      showToast('info','İpucu','Tüm ipuçlarını kullandın.'); return;
    }
    // Onay modalını aç
    const modal = document.getElementById('modalHint');
    if (!modal) return;
    modal.classList.remove('hidden');
    gsap.fromTo(modal, {backgroundColor:'rgba(0,0,0,0)'}, {backgroundColor:'rgba(0,0,0,0.72)', duration:0.25});
    gsap.fromTo('#hintBox', {scale:0.88,opacity:0}, {scale:1,opacity:1, duration:0.3, ease:'back.out(2)'});
    const rem = hintState.count - hintState.used.length;
    const btn2 = document.getElementById('btnHintConfirm');
    if (btn2) btn2.textContent = `Kullan (${rem}/${hintState.count})`;
  });
}

document.getElementById('btnHintCancel')?.addEventListener('click', closeHintModal);
document.getElementById('modalHint')?.addEventListener('click', e => { if (e.target.id==='modalHint') closeHintModal(); });
document.getElementById('btnCloseHint')?.addEventListener('click', closeHintModal);

function closeHintModal() {
  const modal = document.getElementById('modalHint');
  if (!modal) return;
  gsap.to(modal, {backgroundColor:'rgba(0,0,0,0)', duration:0.2, ease:'power2.in'});
  gsap.to('#hintBox', {scale:0.9,opacity:0, duration:0.2, ease:'power2.in',
    onComplete: () => modal.classList.add('hidden')});
}

document.getElementById('btnHintConfirm')?.addEventListener('click', async () => {
  closeHintModal();
  playHintUse(); // ipucu kullanım sesi
  await useSmartHint();
});

async function useSmartHint() {
  const idx = hintState.used.length;
  if (idx >= hintState.count) return;

  // Önce kullanıldı olarak işaretle — tekrar tetiklemeyi önle
  hintState.used.push(idx);
  updateHintDots();

  // Sunucuya envanter düşüşünü bildir
  if (session.userId) {
    try {
      await fetch(`${API}/joker/use`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: session.userId, type: 'hint' }),
      });
    } catch { /* ağ hatası → devam et */ }
  }

  try {
    const res = await fetch(`${API}/smart-hint`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      // usedHints olarak push'tan önceki listeyi gönder (idx zaten parametrede)
      body: JSON.stringify({
        target: state.targetWord,
        hintIndex: idx,
        lang: state.lang,
        usedHints: hintState.used.filter(i => i !== idx), // idx hariç geçmişler
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      // Hata durumunda geri al
      hintState.used.pop();
      updateHintDots();
      showToast('error', 'İpucu', data.error || 'Alınamadı.');
      return;
    }
    displayHintCard(data.hint, idx);
    playHintReveal();
  } catch {
    hintState.used.pop();
    updateHintDots();
    showToast('error', 'İpucu', 'Sunucu hatası.');
  }
}

function displayHintCard(hint, idx) {
  const card = document.getElementById('hintCard');
  const text = document.getElementById('hintCardText');
  if (!card || !text) return;

  if (!hint) {
    text.innerHTML = `💡 İpucu alınamadı.`;
    card.classList.remove('hidden');
    return;
  }

  let msg = '';
  const type = hint.type || '';
  const answer = hint.answer;

  // Her ipucu tipini Türkçe ve İngilizce dillerine göre düzgünce açıkla
  const isTR = state.lang === 'tr';

  if (type === 'first_last' && answer && typeof answer === 'object') {
    const first = answer.first || '';
    const last = answer.last || '';
    msg = isTR
      ? `🔡 Kelimenin ilk harfi <strong>"${first}"</strong>, son harfi ise <strong>"${last}"</strong>.`
      : `🔡 The first letter of the word is <strong>"${first}"</strong>, and the last letter is <strong>"${last}"</strong>.`;
  }
  else if (type === 'vowel_positions' && answer && typeof answer === 'object') {
    const positions = answer.positions || [];
    if (!Array.isArray(positions) || positions.length === 0) {
      msg = isTR
        ? `🔤 Bu kelimede hiç sesli harf bulunmuyor.`
        : `🔤 There are no vowels in this word.`;
    } else {
      const formatted = positions.map(p => `<strong>${p}.</strong>`).join(' ve ');
      msg = isTR
        ? `🔤 Kelimedeki sesli harfler <strong>${formatted}</strong> sırada yer alıyor.`
        : `🔤 The vowels are located at positions <strong>${formatted.replace('ve', 'and')}</strong>.`;
    }
  }
  else if (type === 'duplicate_reveal' && answer && typeof answer === 'object') {
    const letter = answer.letter || '';
    const count = answer.count || 0;
    msg = isTR
      ? `🔁 Kelimede <strong>"${letter}"</strong> harfi tekrarlanıyor ve toplamda <strong>${count} kez</strong> geçiyor.`
      : `🔁 The letter <strong>"${letter}"</strong> is repeated and appears <strong>${count} times</strong> in the word.`;
  }
  else if ((type === 'second_letter' || type === 'middle_letter') && answer && typeof answer === 'object') {
    const letter = answer.letter || '';
    const pos = answer.pos || 0;
    msg = isTR
      ? `📍 Kelimenin <strong>${pos}.</strong> sırasındaki harfi: <strong>"${letter}"</strong>.`
      : `📍 The letter at position <strong>${pos}</strong> is: <strong>"${letter}"</strong>.`;
  }
  else if (type === 'last_two' && answer && typeof answer === 'object') {
    const secondLast = answer.secondLast || '';
    const last = answer.last || '';
    msg = isTR
      ? `🔚 Kelimenin son iki harfi sırasıyla <strong>"${secondLast}"</strong> ve <strong>"${last}"</strong>.`
      : `🔚 The last two letters of the word are <strong>"${secondLast}"</strong> and <strong>"${last}"</strong>.`;
  }
  else if (type === 'vowel_count') {
    const count = answer && typeof answer === 'object' ? (answer.vowelCount || answer.count || JSON.stringify(answer)) : answer;
    msg = isTR
      ? `💬 Kelimede toplam <strong>${count}</strong> adet sesli harf bulunuyor.`
      : `💬 There are a total of <strong>${count}</strong> vowels in the word.`;
  }
  else if (type === 'word_type') {
    const val = answer && typeof answer === 'object' ? (answer.type || answer.word_type || JSON.stringify(answer)) : answer;
    const wordType = val && val !== 'bilinmiyor' ? val : (isTR ? 'belirlenemedi' : 'unknown');
    msg = isTR
      ? `📖 Kelimenin türü: <strong>${wordType}</strong>.`
      : `📖 Word type: <strong>${wordType}</strong>.`;
  }
  else if (type === 'structure' && answer && typeof answer === 'object') {
    const vowelCount = answer.vowelCount || 0;
    const consCount = answer.consCount || 0;
    const hasDup = answer.hasDup;
    msg = isTR
      ? `🔢 Harf dağılımı: <strong>${vowelCount}</strong> sesli ve <strong>${consCount}</strong> ünsüz harf ${hasDup ? ' (tekrarlanan harf var)' : ' (tekrarlanan harf yok)'}.`
      : `🔢 Letter structure: <strong>${vowelCount}</strong> vowels and <strong>${consCount}</strong> consonants ${hasDup ? ' (contains repeated letters)' : ' (no repeated letters)'}.`;
  }
  else if (type === 'first_letter_group') {
    const letter = answer && typeof answer === 'object' ? (answer.letter || JSON.stringify(answer)) : answer;
    msg = isTR
      ? `🔤 Kelime <strong>"${letter}"</strong> harfiyle başlıyor.`
      : `🔤 The word starts with the letter <strong>"${letter}"</strong>.`;
  }
  else if (type === 'duplicate_letter') {
    const hasDup = answer && typeof answer === 'object' ? (answer.hasDup !== false) : !!answer;
    msg = isTR
      ? (hasDup ? `🔁 Kelimede <strong>tekrarlanan harf bulunuyor</strong>.` : `🔁 Kelimede tekrarlanan harf <strong>bulunmuyor</strong>.`)
      : (hasDup ? `🔁 The word <strong>contains repeated letters</strong>.` : `🔁 The word <strong>does not contain repeated letters</strong>.`);
  }
  else {
    // Güvenli Geri Dönüş (Fallback): Eğer ipucu bir nesneyse properties listele, değilse düz yazdır
    if (answer && typeof answer === 'object') {
      const details = Object.entries(answer)
        .map(([k, v]) => `${k}: <strong>${v}</strong>`)
        .join(', ');
      msg = `💡 ${isTR ? 'İpucu Detayları' : 'Hint Details'}: ${details}`;
    } else {
      msg = `💡 ${isTR ? 'İpucu' : 'Hint'}: <strong>${answer || hint.question || ''}</strong>`;
    }
  }

  // Hint numarası göster
  const hintLabels = isTR ? ['1. İpucu', '2. İpucu', '3. İpucu'] : ['1st Hint', '2nd Hint', '3rd Hint'];
  text.innerHTML = `<span style="font-size:0.7rem;color:var(--muted);display:block;margin-bottom:4px">${hintLabels[idx] || (isTR ? 'İpucu' : 'Hint')}</span>${msg}`;

  card.classList.remove('hidden');
  gsap.timeline()
    .to(card,  { rotateY: 90,  duration: 0.18, ease: 'power2.in' })
    .set(card,  { rotateY: -90 })
    .to(card,  { rotateY: 0,   duration: 0.28, ease: 'back.out(1.6)' });
}

function updateHintDots() {
  const el = document.getElementById('hintDots');
  if (!el) return;
  const used  = hintState.used.length;
  const total = hintState.count;
  el.textContent = '🟦'.repeat(used) + '⬜'.repeat(Math.max(0, total - used));
}

function resetHints(difficulty, maxAttempts) {
  hintState.used  = [];
  hintState.count = difficulty === 'easy' ? 3 : difficulty === 'normal' ? 2 : 0;
  const btn = document.getElementById('hintBtn');
  if (btn) {
    btn.disabled = difficulty === 'hard';
    btn.title    = difficulty === 'hard' ? 'Zor modda ipucu yok' : 'Akıllı ipucu';
  }
  const card = document.getElementById('hintCard');
  if (card) card.classList.add('hidden');
  updateHintDots();
}

// =============================================
// HAFTALIK CHALLENGE
// =============================================
async function loadWeeklyInfo() {
  const card = document.getElementById('weeklyInfoCard');
  if (!card) return;
  // Yükleme sırasında buton aktif olsun
  startBtn.disabled = false;
  gsap.to(startBtn, {opacity:1, duration:0.2});
  try {
    const res  = await fetch(`${API}/weekly?lang=${settings.lang}&userId=${session.userId||0}`);
    const data = await res.json();
    if (!data.active) {
      card.innerHTML = `<div style="text-align:center;color:var(--muted);font-size:0.85rem;padding:8px">Bu hafta aktif challenge yok.</div>`;
      startBtn.disabled = true;
      gsap.to(startBtn, {opacity:0.4, duration:0.2});
      return;
    }
    document.getElementById('weeklyTitle').textContent = `📆 ${data.weekLabel || 'Haftalık Challenge'}`;
    document.getElementById('weeklySub').textContent   = `${new Date(data.startDate).toLocaleDateString('tr-TR')} — ${new Date(data.endDate).toLocaleDateString('tr-TR')}`;
    const completed = data.completedDays || [];
    const wonDays   = new Set(completed.filter(d=>d.won).map(d=>d.day));
    const lostDays  = new Set(completed.filter(d=>!d.won).map(d=>d.day));
    const today     = data.currentDay || 1;
    const days      = document.getElementById('weeklyDays');
    const dayNames  = ['Pzt','Sal','Çar','Per','Cum','Cmt','Paz'];
    if (days) {
      days.innerHTML = Array.from({length:7},(_,i)=>{
        const d = i+1;
        const cls = wonDays.has(d)?'won': lostDays.has(d)?'lost': d===today?'today': d>today?'future':'';
        const ico = wonDays.has(d)?'✅': lostDays.has(d)?'❌': d===today?'🎯':'⬜';
        return `<div class="weekly-day ${cls}" data-day="${d}">
          <span>${ico}</span>
          <span class="weekly-day-label">${dayNames[i]}</span>
        </div>`;
      }).join('');
      gsap.from('.weekly-day',{scale:0,opacity:0,duration:0.3,stagger:0.06,ease:'back.out(1.8)',delay:0.1});
    }
    const done = completed.length;
    document.getElementById('weeklyProgress').textContent = `${done}/7 gün tamamlandı · ${done*130} XP`;
    // Bugün oynanmış mı kontrol
    const played = await fetch(`${API}/weekly/played?userId=${session.userId||0}&weekId=${data.id}&day=${today}`);
    const pdata  = await played.json();
    if (pdata.played) {
      startBtn.disabled = true;
      gsap.to(startBtn, {opacity:0.4, duration:0.2});
    } else {
      startBtn.disabled = false;
      gsap.to(startBtn, {opacity:1, duration:0.2});
    }
    // State'e haftalık bilgiyi kaydet
    settings.activeWeeklyId = data.id;
    settings.activeWeeklyDay = today;
  } catch {}
}

// =============================================
// TURNUVA
// =============================================
async function loadTournamentInfo() {
  const card = document.getElementById('tournamentInfoCard');
  if (!card) return;
  // Yükleme sırasında buton aktif olsun
  startBtn.disabled = false;
  gsap.to(startBtn, {opacity:1, duration:0.2});
  try {
    const res  = await fetch(`${API}/tournament/active?lang=${settings.lang}`);
    const data = await res.json();
    if (!data.active) {
      document.getElementById('tournamentTitle').textContent = 'Aktif Turnuva Yok';
      document.getElementById('tournamentSub').textContent   = 'Yakında yeni turnuva gelecek.';
      startBtn.disabled = true;
      gsap.to(startBtn, {opacity:0.4, duration:0.2});
      return;
    }
    document.getElementById('tournamentTitle').textContent = `🏆 ${data.title}`;
    document.getElementById('tournamentSub').textContent   = `${data.category} · ${data.wordLength} harf`;
    const today = new Date().toISOString().slice(0,10);
    const pr    = document.getElementById('tournamentProgress');
    if (pr) pr.textContent = `${new Date(data.startDate).toLocaleDateString('tr-TR')} — ${new Date(data.endDate).toLocaleDateString('tr-TR')}`;
    const played = await fetch(`${API}/tournament/played?userId=${session.userId||0}&tournamentId=${data.id}&date=${today}`);
    const pdata  = await played.json();
    const badge  = document.getElementById('tournamentPlayedBadge');
    if (pdata.played) {
      if (badge) badge.classList.remove('hidden');
      startBtn.disabled = true;
      gsap.to(startBtn, {opacity:0.4, duration:0.2});
    } else {
      if (badge) badge.classList.add('hidden');
      startBtn.disabled = false;
      gsap.to(startBtn, {opacity:1, duration:0.2});
    }
    settings.activeTournamentId = data.id;
  } catch {}
}

// =============================================
// DÜELLO MODU
// =============================================

// Sayfa yüklenince hash kontrol
(function checkDuelHash() {
  const hash = window.location.hash;
  if (hash.startsWith('#duel/')) {
    const duelId = hash.replace('#duel/','').trim();
    // Auth tamamlandıktan sonra tetikle
    window._pendingDuelId = duelId;
  }
})();

// Auth sonrası bekleyen düello varsa başlat
function checkPendingDuel() {
  if (window._pendingDuelId) {
    const id = window._pendingDuelId;
    window._pendingDuelId = null;
    enterDuelMode(id);
  }
}

async function enterDuelMode(duelId) {
  try {
    const res = await fetch(`${API}/duel/${duelId}?userId=${session.userId||0}`);
    if (res.status === 410) { showToast('error','Süre Doldu','Bu düello sona erdi.'); return; }
    if (!res.ok) { showToast('error','Hata','Düello bulunamadı.'); return; }
    const duel = await res.json();
    if (duel.alreadyPlayed) {
      showToast('info','Oynadın','Bu düelloyu zaten oynadın.');
      showDuelLeaderboard(duelId);
      return;
    }
    // Düello oyununu başlat
    settings.mode      = 'duel';
    settings.length    = duel.wordLength;
    settings.lang      = duel.lang;
    settings.category  = duel.category;
    state.duelId       = duelId;
    state.duelWord     = null; // kelime backend'de
    showToast('info','⚔️ Düello', `${duel.creatorUsername} seni düelloya davet etti!`, 4000);
    // Oyunu normal API üzerinden yönet — tahminler /duel/:id/guess'e gider
    await startGame({ _duelOverride: duel });
  } catch { showToast('error','Hata','Düello yüklenemedi.'); }
}

async function showDuelLeaderboard(duelId) {
  try {
    const res  = await fetch(`${API}/duel/${duelId}/leaderboard`);
    const data = await res.json();
    const rows = (data.plays||[]).map((p,i) =>
      `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border)">
        <span>${i+1}. ${escHtml(p.username)}</span>
        <span style="color:${p.won?'var(--correct)':'var(--red)'}">${p.won?`${p.attempts} deneme`:'Kaybetti'}</span>
      </div>`
    ).join('');
    showToast('info','⚔️ Düello Sonuçları', '');
    // Mini modal gibi toast'a yaz — basit gösterim
    const el = document.createElement('div');
    el.style.cssText='position:fixed;inset:0;z-index:8000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.6)';
    el.innerHTML = `<div style="background:var(--card);border:1px solid var(--border-l);border-radius:18px;padding:24px;max-width:360px;width:90%">
      <h3 style="font-family:var(--font-mono);color:var(--violet-l);margin-bottom:16px">⚔️ Düello Sonuçları</h3>
      ${rows || '<p style="color:var(--muted)">Henüz kimse oynamadı.</p>'}
      <button onclick="this.closest('div[style]').remove()" style="margin-top:16px;width:100%" class="btn btn-secondary">Kapat</button>
    </div>`;
    document.body.appendChild(el);
    gsap.fromTo(el, {opacity:0}, {opacity:1, duration:0.25});
  } catch {}
}

// Düello oluştur butonu
document.getElementById('btnCreateDuel')?.addEventListener('click', () => {
  const modal = document.getElementById('modalDuelCreate');
  if (!modal) return;
  // Kategori select'i doldur
  const catSel = document.getElementById('duelCatSelect');
  if (catSel && catSel.options.length <= 1) {
    fetch(`${API}/categories?lang=${settings.lang}`)
      .then(r=>r.json())
      .then(d=>{(d.categories||[]).forEach(c=>{const o=document.createElement('option');o.value=c;o.textContent=c;catSel.appendChild(o);});})
      .catch(()=>{});
  }
  modal.classList.remove('hidden');
  gsap.fromTo(modal, {backgroundColor:'rgba(0,0,0,0)'}, {backgroundColor:'rgba(0,0,0,0.72)', duration:0.25});
  gsap.fromTo('#duelCreateBox', {scale:0.88,opacity:0}, {scale:1,opacity:1, duration:0.32, ease:'back.out(2)'});
});

document.getElementById('btnCloseDuelCreate')?.addEventListener('click', () => closeDuelCreateModal());
document.getElementById('modalDuelCreate')?.addEventListener('click', e => { if(e.target.id==='modalDuelCreate') closeDuelCreateModal(); });
function closeDuelCreateModal() {
  const m = document.getElementById('modalDuelCreate');
  if (!m) return;
  gsap.to(m, {backgroundColor:'rgba(0,0,0,0)', duration:0.2, onComplete:()=>m.classList.add('hidden')});
}

document.getElementById('btnDuelGenerate')?.addEventListener('click', async () => {
  const word = (document.getElementById('duelWordInput')?.value||'').trim().toLocaleUpperCase('tr-TR');
  const lang = document.getElementById('duelLangSelect')?.value || 'tr';
  const cat  = document.getElementById('duelCatSelect')?.value  || '';
  const err  = document.getElementById('duelCreateError');
  if (word.length < 3) { if(err){err.textContent='En az 3 harfli kelime gir.';err.classList.remove('hidden');} return; }
  if(err) err.classList.add('hidden');
  try {
    const res  = await fetch(`${API}/duel/create`, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ userId: session.userId, username: session.username, word, wordLength: word.length, lang, category: cat }),
    });
    const data = await res.json();
    if (!res.ok) { if(err){err.textContent=data.error||'Hata.';err.classList.remove('hidden');} return; }
    closeDuelCreateModal();
    const link = `${location.origin}${location.pathname}#duel/${data.duelId}`;
    const ldisp = document.getElementById('duelLinkDisplay');
    if (ldisp) ldisp.textContent = link;
    const linkModal = document.getElementById('modalDuelLink');
    if (linkModal) {
      linkModal.classList.remove('hidden');
      gsap.fromTo(linkModal, {backgroundColor:'rgba(0,0,0,0)'}, {backgroundColor:'rgba(0,0,0,0.72)', duration:0.25});
      gsap.fromTo('#duelLinkBox', {scale:0.88,opacity:0}, {scale:1,opacity:1, duration:0.32, ease:'back.out(2)'});
    }
    // Kopyala butonu
    document.getElementById('btnCopyDuelLink').__duelLink = link;
    document.getElementById('btnWhatsApp').__duelLink = link;
  } catch { if(err){err.textContent='Sunucu hatası.';err.classList.remove('hidden');} }
});

document.getElementById('btnCopyDuelLink')?.addEventListener('click', function() {
  navigator.clipboard.writeText(this.__duelLink||'').then(()=>{
    const orig = this.textContent;
    this.textContent = '✓ Kopyalandı!';
    gsap.fromTo(this,{scale:0.95},{scale:1,duration:0.3,ease:'back.out(2)'});
    setTimeout(()=>this.textContent=orig,2000);
  }).catch(()=>{});
});

document.getElementById('btnWhatsApp')?.addEventListener('click', function() {
  const link = this.__duelLink||'';
  window.open(`https://wa.me/?text=${encodeURIComponent('⚔️ LEXICON Düello! '+link)}`, '_blank');
});

document.getElementById('btnCloseDuelLink')?.addEventListener('click', () => {
  const m = document.getElementById('modalDuelLink');
  if(m){gsap.to(m,{backgroundColor:'rgba(0,0,0,0)',duration:0.2,onComplete:()=>m.classList.add('hidden')});}
});

// Düelloya katıl butonu
document.getElementById('btnJoinDuel')?.addEventListener('click', () => {
  const m = document.getElementById('modalDuelJoin');
  if(m){m.classList.remove('hidden');gsap.fromTo(m,{backgroundColor:'rgba(0,0,0,0)'},{backgroundColor:'rgba(0,0,0,0.72)',duration:0.25});gsap.fromTo('#duelJoinBox',{scale:0.88,opacity:0},{scale:1,opacity:1,duration:0.3,ease:'back.out(2)'});}
});
document.getElementById('btnCloseDuelJoin')?.addEventListener('click', ()=>{const m=document.getElementById('modalDuelJoin');if(m){gsap.to(m,{backgroundColor:'rgba(0,0,0,0)',duration:0.2,onComplete:()=>m.classList.add('hidden')});}});
document.getElementById('btnDuelJoin')?.addEventListener('click', () => {
  let val = document.getElementById('duelJoinInput')?.value.trim() || '';
  const match = val.match(/#duel\/([^/?#\s]+)/);
  if (match) val = match[1];
  if (!val) { showToast('warn','','Geçerli bir link veya ID gir.'); return; }
  const m = document.getElementById('modalDuelJoin');
  if(m){gsap.to(m,{backgroundColor:'rgba(0,0,0,0)',duration:0.2,onComplete:()=>m.classList.add('hidden')});}
  enterDuelMode(val);
});


// =============================================
// ÖZELLIK 1 — XP MAĞAZASI (Joker Economy)
// =============================================
let _shopData = { xp: 0, jokers: { bomb: 1, hint: 2 }, items: [] };

async function openShop() {
  const modal = document.getElementById('modalShop');
  const body  = document.getElementById('shopBody');
  if (!modal || !body) return;

  modal.classList.remove('hidden');
  gsap.fromTo(modal, { backgroundColor: 'rgba(0,0,0,0)' }, { backgroundColor: 'rgba(0,0,0,0.72)', duration: 0.28 });
  gsap.fromTo('#shopBox', { scale: 0.84, opacity: 0, y: 20 }, { scale: 1, opacity: 1, y: 0, duration: 0.38, ease: 'back.out(2)' });

  // XP ve joker durumunu çek
  try {
    const [xpRes, shopRes] = await Promise.all([
      fetch(`${API}/user/${session.userId}/xp`),
      fetch(`${API}/joker/shop`),
    ]);
    const xpData   = await xpRes.json();
    const shopData = await shopRes.json();
    _shopData.xp    = xpData.totalXp || 0;
    _shopData.items = shopData.items || [];

    // Joker envanterini de çek
    const jRes  = await fetch(`${API}/user/${session.userId}/xp`);
    const jData = await jRes.json();
    // server'dan joker gelmiyor ama XP güncel
    _shopData.xp = xpData.totalXp || 0;
    renderShop();
  } catch {
    body.innerHTML = '<p class="loading-text" style="color:#f55">Yüklenemedi.</p>';
  }
}

function renderShop() {
  const xpEl   = document.getElementById('shopXpVal');
  const listEl = document.getElementById('shopItemList');
  if (!xpEl || !listEl) return;

  xpEl.textContent = `${_shopData.xp} XP`;

  const inv = {
    bomb: state.bombCount,
    hint: state.gameOver ? 0 : Math.max(0, hintState.count - hintState.used.length),
  };

  listEl.innerHTML = '';
  (_shopData.items || []).forEach(item => {
    const canAfford = _shopData.xp >= item.cost;
    const div = document.createElement('div');
    div.className = `shop-item${canAfford ? '' : ' disabled'}`;
    if (!canAfford) div.dataset.tooltip = 'Yetersiz XP';
    div.innerHTML = `
      <span class="shop-item-icon">${item.icon}</span>
      <div class="shop-item-info">
        <div class="shop-item-name">${escHtml(item.label)}</div>
        <div class="shop-item-cost">Fiyat: <span>${item.cost} XP</span></div>
      </div>
      <span class="shop-item-inv">×${inv[item.type] !== undefined ? inv[item.type] : '—'}</span>
      <button class="shop-buy-btn" data-type="${item.type}" data-cost="${item.cost}"
        ${canAfford ? '' : 'disabled'}>Satın Al</button>
    `;
    listEl.appendChild(div);
  });

  // Satın alma butonları
  listEl.querySelectorAll('.shop-buy-btn:not(:disabled)').forEach(btn => {
    btn.addEventListener('click', () => handleShopBuy(btn.dataset.type, parseInt(btn.dataset.cost)));
  });

  gsap.from('.shop-item', { y: 16, opacity: 0, duration: 0.32, stagger: 0.08, ease: 'back.out(1.6)', delay: 0.05 });
}

async function handleShopBuy(type, cost) {
  try {
    const res  = await fetch(`${API}/joker/buy`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: session.userId, type, cost }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', 'Satın Alma Başarısız', data.error || 'Yeterli XP yok.');
      return;
    }

    _shopData.xp = data.xp;

    // Oyun state'ini güncelle
    if (type === 'bomb') {
      state.bombCount = (state.bombCount || 0) + 1;
      const bombCountEl = document.getElementById('bombCount');
      if (bombCountEl) {
        gsap.timeline()
          .to(bombCountEl, { scale: 1.4, duration: 0.18, ease: 'back.out(2)' })
          .to(bombCountEl, { scale: 1,   duration: 0.28, ease: 'elasticPop' });
        bombCountEl.textContent = state.bombCount;
        const bombBtn = document.getElementById('bombBtn');
        if (bombBtn) bombBtn.disabled = false;
      }
    } else if (type === 'hint') {
      if (typeof hintState !== 'undefined') {
        hintState.count = (hintState.count || 0) + 1;
        updateHintDots();
      }
    }

    // XP chip'i güncelle
    const xpRes  = await fetch(`${API}/user/${session.userId}/xp`);
    const xpData = await xpRes.json();
    updateXPChip(xpData);

    // XP bar animasyonlu düşüş
    gsap.to('#navXpBar', { width: `${xpData.progress || 0}%`, duration: 0.8, ease: 'power2.out' });

    const icons = { bomb: '💣', hint: '💡' };
    const labels = { bomb: 'Bomba Jokeri', hint: 'Akıllı İpucu' };
    showToast('success', `${icons[type]} ${labels[type]} satın alındı!`, `−${cost} XP`);

    renderShop(); // listeyi yenile
  } catch {
    showToast('error', 'Hata', 'Sunucuya bağlanılamadı.');
  }
}

function closeShop() {
  const modal = document.getElementById('modalShop');
  if (!modal) return;
  gsap.to(modal, { backgroundColor: 'rgba(0,0,0,0)', duration: 0.22, ease: 'power2.in' });
  gsap.to('#shopBox', { scale: 0.88, opacity: 0, y: 16, duration: 0.22, ease: 'power2.in',
    onComplete: () => modal.classList.add('hidden') });
}

document.getElementById('btnCloseShop')?.addEventListener('click', closeShop);
document.getElementById('modalShop')?.addEventListener('click', e => { if (e.target.id === 'modalShop') closeShop(); });
document.getElementById('shopBtn')?.addEventListener('click', () => openShop());

// Bomba kullanımında joker envanteri API'ye bildir (best-effort)
async function syncBombUseToServer() {
  if (!session.userId) return;
  try {
    await fetch(`${API}/joker/use`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: session.userId, type: 'bomb' }),
    });
  } catch { /* ağ hatası → yoksay, local state zaten düştü */ }
}

// goToSetup'a onboarding entegrasyonu yukarıda login/register event'lerinde yapıldı.

// =============================================
// ÖZELLIK 2 — ONBOARDING TURU
// =============================================
const ONBOARDING_STEPS = [
  {
    title: '🟩 Tile Mantığı',
    render: () => `
      <p class="onboarding-sub">Her tahmin sonrası renkler sana ipucu verir:</p>
      <div class="ob-tile-row" id="obTileRow">
        <div class="ob-tile" id="obT0">E</div>
        <div class="ob-tile" id="obT1">L</div>
        <div class="ob-tile" id="obT2">M</div>
        <div class="ob-tile" id="obT3">A</div>
        <div class="ob-tile" id="obT4">S</div>
      </div>
      <div class="ob-legend" id="obLegend">
        <div class="ob-legend-item" id="obL0">
          <div class="ob-legend-dot correct"></div>
          <span><strong style="color:var(--correct)">Yeşil:</strong> Doğru harf, doğru konum</span>
        </div>
        <div class="ob-legend-item" id="obL1">
          <div class="ob-legend-dot present"></div>
          <span><strong style="color:var(--present)">Sarı:</strong> Doğru harf, yanlış konum</span>
        </div>
        <div class="ob-legend-item" id="obL2">
          <div class="ob-legend-dot absent"></div>
          <span><strong style="color:var(--muted)">Gri:</strong> Bu harf kelimede yok</span>
        </div>
      </div>
    `,
    afterRender: () => {
      const tiles = [
        { id: 'obT0', cls: 'correct' },
        { id: 'obT1', cls: 'present' },
        { id: 'obT2', cls: 'absent'  },
        { id: 'obT3', cls: 'absent'  },
        { id: 'obT4', cls: 'correct' },
      ];
      tiles.forEach(({ id, cls }, i) => {
        const el = document.getElementById(id);
        if (!el) return;
        gsap.timeline({ delay: 0.3 + i * 0.3 })
          .to(el, { rotateX: -90, duration: 0.22, ease: 'power2.in' })
          .set(el, { rotateX: 90 })
          .call(() => el.classList.add(cls))
          .to(el, { rotateX: 0,  duration: 0.28, ease: 'back.out(1.6)' });
      });
      gsap.from(['#obL0', '#obL1', '#obL2'], {
        x: -16, opacity: 0, duration: 0.3, stagger: 0.12, ease: 'power2.out', delay: 2.2,
      });
    },
  },
  {
    title: '🃏 Joker Sistemi',
    render: () => `
      <p class="onboarding-sub">Zor anlarda jokerler işine yarar:</p>
      <div class="ob-joker-list">
        <div class="ob-joker-item pulse-anim" id="obJoker0">
          <span class="ob-joker-icon">💣</span>
          <div>
            <div class="ob-joker-name">Bomba Jokeri</div>
            <div class="ob-joker-desc">3 harfi birden eler — dikkatli kullan!</div>
          </div>
        </div>
        <div class="ob-joker-item" id="obJoker1">
          <span class="ob-joker-icon">💡</span>
          <div>
            <div class="ob-joker-name">Akıllı İpucu</div>
            <div class="ob-joker-desc">Evet/Hayır soruları ile kelimeyi daralt.</div>
          </div>
        </div>
        <div class="ob-joker-item" id="obJoker2">
          <span class="ob-joker-icon">🛒</span>
          <div>
            <div class="ob-joker-name">Joker Mağazası</div>
            <div class="ob-joker-desc">XP kazanarak mağazadan joker satın alabilirsin.</div>
          </div>
        </div>
      </div>
    `,
    afterRender: () => {
      gsap.from(['#obJoker0', '#obJoker1', '#obJoker2'], {
        y: 20, opacity: 0, duration: 0.35, stagger: 0.15, ease: 'back.out(1.6)', delay: 0.2,
      });
      setTimeout(() => {
        const j1 = document.getElementById('obJoker1');
        if (j1) j1.classList.add('pulse-anim');
      }, 1200);
    },
  },
  {
    title: '⚙️ Zorluk & Mod',
    render: () => `
      <div class="ob-badge-row" id="obBadges">
        <span class="ob-badge easy">😊 Kolay</span>
        <span class="ob-badge normal">🎯 Normal</span>
        <span class="ob-badge hard">🔥 Zor</span>
      </div>
      <div class="ob-info-box" id="obInfo1">
        📅 <strong>Günlük modda</strong> tüm oyuncular aynı kelimeyi çözer.
      </div>
      <div class="ob-info-box" id="obInfo2">
        ⚡ Her oyun seni <strong>XP</strong> ile ödüllendirir. Seviye atla, <strong>rozet</strong> kazan!
      </div>
    `,
    afterRender: () => {
      gsap.from('.ob-badge', { scale: 0.7, opacity: 0, duration: 0.35, stagger: 0.12, ease: 'back.out(2)', delay: 0.2 });
      gsap.from(['#obInfo1', '#obInfo2'], { y: 12, opacity: 0, duration: 0.35, stagger: 0.18, ease: 'power2.out', delay: 0.6 });
    },
  },
];

let _onboardingStep = 0;

function startOnboarding() {
  if (localStorage.getItem('lexicon-onboarded')) return;
  _onboardingStep = 0;
  const overlay = document.getElementById('onboardingOverlay');
  if (!overlay) return;

  // Önce içeriği render et, SONRA göster
  renderOnboardingStep(_onboardingStep);

  overlay.classList.remove('hidden');
  gsap.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'power2.out' });
  gsap.fromTo('#onboardingCard',
    { scale: 0.88, y: 30, opacity: 0 },
    { scale: 1, y: 0, opacity: 1, duration: 0.4, ease: 'back.out(1.8)', delay: 0.1 }
  );
}

function renderOnboardingStep(step) {
  const body    = document.getElementById('onboardingBody');
  const dotsEl  = document.getElementById('onboardingDots');
  const nextBtn = document.getElementById('onboardingNext');
  if (!body || !dotsEl || !nextBtn) return;

  const s = ONBOARDING_STEPS[step];

  // Başlık + içerik
  body.innerHTML = `<div class="onboarding-title">${s.title}</div>${s.render()}`;

  // Dot indikatörler
  dotsEl.innerHTML = ONBOARDING_STEPS.map((_, i) =>
    `<div class="ob-dot${i === step ? ' active' : ''}"></div>`
  ).join('');

  // Son adımda "Oyuna Başla"
  const isLast = step === ONBOARDING_STEPS.length - 1;
  nextBtn.textContent = isLast ? '🚀 Oyuna Başla' : 'İleri →';

  // İlk adım dışında kart giriş animasyonu (ilk adımda startOnboarding halleder)
  if (step > 0) {
    gsap.fromTo('#onboardingCard',
      { x: 40, opacity: 0 },
      { x: 0, opacity: 1, duration: 0.3, ease: 'snappySlide' }
    );
  }

  // Adım sonrası animasyonlar
  if (s.afterRender) setTimeout(() => s.afterRender(), 80);
}

function advanceOnboarding() {
  const isLast = _onboardingStep === ONBOARDING_STEPS.length - 1;
  if (isLast) {
    closeOnboarding();
    return;
  }
  gsap.to('#onboardingCard', {
    x: -40, opacity: 0, duration: 0.2, ease: 'power2.in',
    onComplete: () => {
      _onboardingStep++;
      renderOnboardingStep(_onboardingStep);
    },
  });
}

function closeOnboarding() {
  const overlay = document.getElementById('onboardingOverlay');
  if (!overlay) return;
  gsap.to(overlay, {
    opacity: 0, duration: 0.28, ease: 'power2.in',
    onComplete: () => {
      overlay.classList.add('hidden');
      localStorage.setItem('lexicon-onboarded', '1');
    },
  });
}

document.getElementById('onboardingNext')?.addEventListener('click', advanceOnboarding);
document.getElementById('onboardingSkip')?.addEventListener('click', closeOnboarding);

// goToSetup'a onboarding entegrasyonu yukarıda login/register event'lerinde yapıldı.


// =============================================
// ÖZELLIK 3 — ANİMASYONLU SONUÇ GEÇMİŞİ
// =============================================
function renderHistoryTab(recent) {
  const content = document.getElementById('statsTabContent');
  if (!content) return;

  if (!recent || recent.length === 0) {
    gsap.to(content, { opacity:0, duration:0.18, onComplete:()=>{
      content.innerHTML = `<div class="history-empty">
        📋 Henüz oyun geçmişin yok.<br>
        <span style="font-size:0.78rem">Oynadıkça burada görünecek.</span>
      </div>`;
      gsap.fromTo(content,{opacity:0},{opacity:1,duration:0.25});
    }});
    return;
  }

  const modeLabels = { daily:'Daily', weekly:'Haftalık', duel:'Düello', tournament:'Turnuva', classic:'Klasik' };

  function relativeDate(dateStr) {
    const now   = Date.now();
    const diff  = Math.floor((now - new Date(dateStr)) / 1000);
    if (diff < 60)         return 'az önce';
    if (diff < 3600)       return `${Math.floor(diff/60)} dakika önce`;
    if (diff < 86400)      return `${Math.floor(diff/3600)} saat önce`;
    if (diff < 86400*2)    return '1 gün önce';
    if (diff < 86400*7)    return `${Math.floor(diff/86400)} gün önce`;
    return new Date(dateStr).toLocaleDateString(settings.lang==='tr'?'tr-TR':'en-US');
  }

  let html = '<div class="history-list">';
  recent.forEach((r, idx) => {
    const wonCls = r.won ? 'won' : 'lost';
    const maxA = calcMaxAttempts(r.wordLength || 5, r.difficulty || 'normal');
    const resultLabel = r.won ? `✅ ${r.attempts}/${maxA}` : `❌ —/${maxA}`;
    const modeLbl = modeLabels[r.mode] || 'Klasik';
    const langLbl = (r.lang||'TR').toLocaleUpperCase('tr-TR');

    // emojiGrid render
    let emojiHtml = '';
    if (r.emojiGrid && r.emojiGrid.length > 0) {
      emojiHtml = r.emojiGrid.map((row, ri) =>
        `<span class="history-emoji-row" id="hrow-${idx}-${ri}">${
          [...row].map((ch, ci) =>
            `<span class="history-emoji-char" id="hch-${idx}-${ri}-${ci}">${ch}</span>`
          ).join('')
        }</span>`
      ).join('\n');
    } else {
      // emojiGrid yoksa sadece sonucu göster
      emojiHtml = `<span style="color:var(--muted);font-size:0.78rem">Detay yok</span>`;
    }

    html += `
      <div class="history-card ${wonCls}" id="hcard-${idx}">
        <div class="history-emoji-grid">${emojiHtml}</div>
        <div class="history-meta">
          <div class="history-meta-left">
            <span class="history-result-badge ${wonCls}">${resultLabel}</span>
            ${r.word ? `<span class="history-word">${escHtml(r.word)}</span>` : ''}
            <span class="history-info">
              ${escHtml(r.category||'')}
              <span class="history-info-sep">·</span>
              ${escHtml(modeLbl)}
              <span class="history-info-sep">·</span>
              ${langLbl}
            </span>
          </div>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="history-date">${relativeDate(r.date)}</span>
            <button class="history-share-btn" data-idx="${idx}">📋 Paylaş</button>
          </div>
        </div>
      </div>
    `;
  });
  html += '</div>';

  gsap.to(content, { opacity:0, x:20, duration:0.18, ease:'power2.in', onComplete:()=>{
    content.innerHTML = html;
    gsap.fromTo(content,{opacity:0,x:-20},{opacity:1,x:0,duration:0.25,ease:'snappySlide'});

    // Kartları stagger ile göster
    const cards = content.querySelectorAll('.history-card');
    gsap.from(cards, { y: 20, opacity: 0, duration: 0.32, stagger: 0.08, ease: 'back.out(1.4)', delay: 0.05 });

    // Emoji karakterlerini satır satır, char char belirt
    recent.forEach((r, idx) => {
      if (!r.emojiGrid || r.emojiGrid.length === 0) return;
      r.emojiGrid.forEach((row, ri) => {
        const rowDelay = 0.1 + idx * 0.08 + ri * 0.05;
        const chars = content.querySelectorAll(`[id^="hch-${idx}-${ri}-"]`);
        gsap.from(chars, { opacity: 0, scale: 0.5, duration: 0.2, stagger: 0.04, ease: 'back.out(2)', delay: rowDelay });
      });
    });

    // Paylaş butonları
    content.querySelectorAll('.history-share-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.idx);
        const r   = recent[idx];
        if (!r) return;
        const grid = (r.emojiGrid || []).join('\n');
        const modeL = modeLabels[r.mode] || 'Klasik';
        const maxA = calcMaxAttempts(r.wordLength || 5, r.difficulty || 'normal');
        const text = `LEXICON ${(r.lang||'TR').toLocaleUpperCase('tr-TR')} · ${modeL}\n${r.won?`${r.attempts}/${maxA} denemede!`:'Kaybettim'}\n\n${grid}`;
        navigator.clipboard.writeText(text).then(()=>{
          showToast('success','📋 Kopyalandı','Emoji grid panoya kopyalandı!');
          gsap.fromTo(btn,{scale:0.9},{scale:1,duration:0.3,ease:'back.out(2)'});
        }).catch(()=>showToast('error','Hata','Kopyalanamadı.'));
      });
    });
  }});
}


// =============================================
// OTOM ATİK GİRİŞ (Sayfa yüklendiğinde)
// =============================================
// =============================================
// SAYFA YENİLENDİĞİNDE OTOMATİK GİRİŞ DEVRE DIŞI
// Kullanıcı her zaman login sayfasından başlar
// =============================================
// (function autoLogin() {
//   try {
//     const saved = localStorage.getItem('lexicon-session');
//     if (saved) {
//       const sessionData = JSON.parse(saved);
//       if (sessionData.userId && sessionData.username) {
//         session.userId = sessionData.userId;
//         session.username = sessionData.username;
//         // Auth ekranı yerine doğrudan setup'a git
//         goToSetup();
//       }
//     }
//   } catch (e) {
//     // localStorage hatası - sessizce geç
//     console.error('Auto-login failed:', e);
//   }
// })();
