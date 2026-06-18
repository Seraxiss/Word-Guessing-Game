// =============================================
// fetchWords.js — Kelime havuzunu genişletme
//
// Çalıştırma: node fetchWords.js
//
// Kaynaklar:
//  • Türkçe: TDK autocomplete.json (~90k madde → filtre → ~23k kelime)
//  • İngilizce: yaygın kelime listesi + kategori tohumları
//  • Kategoriler: tohum kelimeler TDK GTS ile doğrulanır (tematik modlar)
// =============================================

const https = require('https');
const fs    = require('fs');
const path  = require('path');

const WORDS_PATH = path.join(__dirname, 'words.json');
const MIN_LEN = 3;
const MAX_LEN = 7;
const TR_LETTERS = /^[a-zçğıiöşü]+$/i;
const EN_LETTERS = /^[a-z]+$/;

const TDK_AUTOCOMPLETE = 'https://sozluk.gov.tr/autocomplete.json';
const EN_COMMON_URL    = 'https://raw.githubusercontent.com/first20hours/google-10000-english/master/google-10000-english-no-swears.txt';

// -----------------------------------------------
// HTTP yardımcıları
// -----------------------------------------------
function fetchText(url, timeout = 120000) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Wordle-TR/1.0)', Accept: '*/*' },
      timeout,
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        fetchText(res.headers.location, timeout).then(resolve).catch(reject);
        return;
      }
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode} — ${url}`));
        return;
      }
      let raw = '';
      res.on('data', c => { raw += c; });
      res.on('end', () => resolve(raw));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error(`Timeout — ${url}`)); });
  });
}

function trUpper(str) {
  return str.toLocaleUpperCase('tr-TR');
}

function charLen(str) {
  return [...str].length;
}

function isGameWord(word, lang) {
  const w = lang === 'tr' ? word.toLocaleLowerCase('tr-TR') : word.toLowerCase();
  if (!w || w.includes(' ') || w.includes('-') || w.includes('.') || w.includes(',')) return false;
  const len = charLen(w);
  if (len < MIN_LEN || len > MAX_LEN) return false;
  return lang === 'tr' ? TR_LETTERS.test(w) : EN_LETTERS.test(w);
}

// -----------------------------------------------
// TDK GTS — tekil kelime doğrulama (kategori tohumları)
// -----------------------------------------------
function queryTDK(word) {
  return new Promise((resolve) => {
    const url = `https://sozluk.gov.tr/gts?ara=${encodeURIComponent(word.toLocaleLowerCase('tr-TR'))}`;
    const req = https.get(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Wordle-TR)', Accept: 'application/json' },
      timeout: 8000,
    }, (res) => {
      let raw = '';
      res.on('data', c => { raw += c; });
      res.on('end', () => {
        try {
          const data = JSON.parse(raw);
          if (!Array.isArray(data) || data.length === 0) return resolve(null);
          const entry = data[0];
          if (entry.ozel_mi === '1' || entry.cogul_mu === '1') return resolve(null);
          const madde = entry.madde_duz || entry.madde;
          if (!madde || !TR_LETTERS.test(madde)) return resolve(null);
          resolve({ madde: madde.toLocaleLowerCase('tr-TR'), length: charLen(madde) });
        } catch { resolve(null); }
      });
    });
    req.on('error',   () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

async function batchQuery(words, concurrency = 5) {
  const results = [];
  for (let i = 0; i < words.length; i += concurrency) {
    const chunk = words.slice(i, i + concurrency);
    const res = await Promise.all(chunk.map(w => queryTDK(w)));
    results.push(...res);
    await new Promise(r => setTimeout(r, 250));
    process.stdout.write(`\r  TDK doğrulama: ${Math.min(i + concurrency, words.length)}/${words.length}`);
  }
  console.log();
  return results;
}

// -----------------------------------------------
// TDK autocomplete — toplu Türkçe kelime
// -----------------------------------------------
async function loadTDKBulkWords() {
  console.log('📥 TDK autocomplete.json indiriliyor...');
  const raw = await fetchText(TDK_AUTOCOMPLETE);
  const entries = JSON.parse(raw);
  if (!Array.isArray(entries)) throw new Error('TDK autocomplete beklenmeyen format');

  const words = new Map();
  for (const entry of entries) {
    const w = (entry.madde || '').trim().toLocaleLowerCase('tr-TR');
    if (!isGameWord(w, 'tr')) continue;
    words.set(trUpper(w), charLen(w));
  }
  console.log(`   ✅ ${words.size} uygun Türkçe kelime (TDK)`);
  return words;
}

// -----------------------------------------------
// İngilizce — yaygın kelimeler
// -----------------------------------------------
async function loadEnglishCommonWords() {
  console.log('📥 İngilizce yaygın kelime listesi indiriliyor...');
  try {
    const raw = await fetchText(EN_COMMON_URL, 60000);
    const words = new Map();
    for (const line of raw.split(/\r?\n/)) {
      const w = line.trim().toLowerCase();
      if (!isGameWord(w, 'en')) continue;
      words.set(w.toUpperCase(), charLen(w));
    }
    console.log(`   ✅ ${words.size} uygun İngilizce kelime`);
    return words;
  } catch (err) {
    console.warn(`   ⚠️  İngilizce liste indirilemedi (${err.message}), yerel tohumlar kullanılacak.`);
    return new Map();
  }
}

// -----------------------------------------------
// Kategori tohum kelimeleri (tematik modlar)
// -----------------------------------------------
const CATEGORIES = {
  'Genel': [
    'elmas','kalem','tarak','balık','kadın','araba','bulut','deniz','kitap','resim',
    'masa','kapı','pencere','yağmur','güneş','yıldız','toprak','nehir','orman','dağ',
    'taş','çiçek','ağaç','yaprak','yürek','sokak','köprü','liman','şehir','kasaba',
    'kıyı','sandal','fener','bahçe','meyve','sebze','ekmek','peynir','şeker','tatlı',
    'kahve','çorba','bardak','tabak','kaşık','çatal','bıçak','elbise','gömlek','pantolon',
    'ayakkabı','çanta','yüzük','kolye','saat','ayna','halı','perde','dolap','sandalye',
    'mektup','defter','silgi','cetvel','uçak','gemi','tren','otobüs','motor','bisiklet',
    'köpek','kedi','kuş','at','inek','tavuk','koyun','aslan','kaplan','kurt','ayı','tilki',
    'tavşan','fare','yılan','kaplumbağa','papağan','gözlük','şemsiye','eldiven','kravat',
    'çorap','sandalet','parfüm','sabun','havlu','duman','alev','buzul','fırtına','deprem',
    'yangın','gökyüzü','ufuk','kuzey','güney','doğu','batı','dünya','gezegen','evren','meteor','uzay',
    'anne','baba','evlat','kardeş','dede','nine','amca','dayı','teyze','hala','komşu','arkadaş',
    'okul','ders','sınav','not','ödev','kalem','silgi','tahta','sınıf','öğrenci','öğretmen',
    'hastane','ilaç','ağrı','sağlık','mutluluk','umut','sevgi','barış','adalet','özgürlük',
  ],

  'Tarih': [
    'fatih','orhan','selim','murat','beylik','devlet','sultan','vezir','sancak','tüfek',
    'kılıç','kalkan','zırh','mızrak','kale','hisar','burç','kümbet','türbe','cami',
    'medrese','tekke','imaret','kervansaray','pazar','çarşı','han','hamam','saltanat','hüküm',
    'bey','paşa','ağa','kadı','müftü','ulema','yeniçeri','sipahi','akıncı','ordu','sefer','fetih',
    'zafer','barış','antlaşma','sınır','eyalet','vilayet','kaza','köy','millet','halk','meclis',
    'anayasa','kanun','mahkeme','adalet','ticaret','zanaat','tarım','vergi','para','altın',
    'gümüş','maden','harita','pusula','seyahat','keşif','coğrafya','atlas','körfez','boğaz',
    'yarımada','ada','imparatorluk','cumhuriyet','osmanlı','selçuk','göktürk','hun','türk','turan',
  ],

  'Yazılım': [
    'linux','react','array','class','token','fetch','stack','queue','proxy','async',
    'browser','network','server','client','socket','router','module','object','string','number',
    'boolean','function','method','variable','pointer','memory','cache','buffer','stream','process',
    'thread','kernel','driver','compiler','runtime','library','framework','package','version',
    'branch','commit','merge','clone','deploy','build','debug','error','warning','exception',
    'database','table','query','index','schema','column','record','backup','restore','migrate',
    'password','session','cookie','header','request','response','status','payload','encoding','protocol',
    'binary','decimal','algorithm','recursion','iteration','sorting','searching','hashing','encrypt',
    'decrypt','signature','firewall','sandbox','virtual','container','cluster','pipeline','script',
  ],

  'Doğa': [
    'orman','dağ','nehir','göl','deniz','okyanus','körfez','boğaz','yarımada','ada',
    'şelale','kaynak','pınar','bataklık','çöl','bozkır','tropik','kutup','buzul','mercan',
    'çiçek','bitki','ağaç','yosun','mantar','bambu','kök','gövde','dal','yaprak','tohum',
    'meyve','kabuk','güneş','ay','yıldız','gezegen','meteor','nebula','galaksi','evren',
    'rüzgar','fırtına','kasırga','sel','don','kar','yağmur','dolu','sis','bulut','gökkuşağı',
    'şimşek','gök','gürültü','deprem','yanardağ','magma','kaya','mineral','kristal','mermer',
    'fosil','erozyon','toprak','humus','kil','kum','çakıl','taş','ırmak','dere','vadi','tepe',
  ],

  'Spor': [
    'futbol','basketbol','voleybol','tenis','yüzme','koşu','atlama','atma','bisiklet','jimnastik',
    'boks','güreş','judo','karate','tekvando','eskrim','okçuluk','binicilik','yelken','kürek',
    'kano','kayak','paten','hokey','halter','pilates','yoga','fitness','antrenman','egzersiz',
    'top','raket','kale','saha','pist','havuz','stadyum','arena','salon','gol','sayı','puan',
    'skor','maç','yarış','turnuva','kupa','şampiyona','oyuncu','sporcu','atlet','antrenör',
    'hakem','takım','kulüp','federasyon','birlik','lig','forvet','defans','kaptan','kadro',
    'yedek','sakatlık','kart','penaltı','pota','dribling','pas','blok','ribaund','faul',
  ],

  'Bilim': [
    'fizik','kimya','biyoloji','matematik','astronomi','jeoloji','meteoroloji','ekoloji','genetik',
    'atom','molekül','element','bileşik','reaksiyon','denge','çözelti','asit','baz','elektron',
    'proton','nötron','çekirdek','hücre','doku','organ','sistem','evrim','mutasyon','gen',
    'protein','enzim','foton','dalga','frekans','kütle','kuvvet','ivme','hız','enerji','güç',
    'ısı','sıcaklık','manyetik','elektrik','devre','direnç','gerilim','akım','logaritma','türev',
    'integral','limit','fonksiyon','matris','vektör','olasılık','istatistik','geometri','hipotez',
    'teori','deney','gözlem','ölçüm','veri','grafik','tablo','formül','denklem','teleskop','mikroskop',
  ],

  'Sanat': [
    'resim','heykel','müzik','dans','tiyatro','sinema','fotoğraf','mimari','seramik','tekstil',
    'boya','tuval','fırça','palet','çerçeve','sergi','galeri','müze','koleksiyon','eser','desen',
    'eskiz','taslak','renk','ışık','gölge','nota','akor','melodi','ritim','tempo','armoni',
    'senfoni','konçerto','opera','keman','piyano','gitar','davul','flüt','klarnet','trompet',
    'bale','folklor','tango','vals','perde','sahne','oyuncu','rejisör','senaryo','dekor','kostüm',
    'yönetmen','kamera','kurgu','animasyon','kaligraf','grafik','illüstrasyon','poster','logo',
    'edebiyat','şiir','roman','hikaye','deneme','makale','eleştiri','biyografi','anı','gezi',
  ],

  'Mutfak': [
    'çorba','pilav','kebap','börek','baklava','köfte','döner','lahmacun','pide','gözleme',
    'mantı','sarma','dolma','mercimek','nohut','fasulye','patates','domates','biber','soğan',
    'sarımsak','salça','peynir','yoğurt','ayran','sütlaç','kaymak','tarhana','erişte','bulgur',
    'irmik','yufka','hamur','fırın','tandır','mangal','kavurma','haşlama','ızgara','sote',
    'tuz','karabiber','kimyon','kekik','nane','dereotu','maydanoz','reyhan','elma','armut',
    'kiraz','çilek','vişne','incir','üzüm','karpuz','kavun','portakal','çikolata','bal','reçel',
    'pasta','kek','simit','poğaça','kahve','çay','limonata','tencere','tava','güveç','çaydanlık',
  ],

  'Coğrafya': [
    'istanbul','ankara','izmir','bursa','antalya','adana','konya','gaziantep','kayseri','mersin',
    'avrupa','asya','afrika','amerika','anadolu','balkanlar','kafkasya','boğaz','körfez','yarımada',
    'ada','koy','burun','menderes','kıyı','falez','everest','ağrı','kaçkar','toros','alpler',
    'nil','amazon','volga','fırat','dicle','kuzey','güney','kutup','ekvator','tropikal','ılıman',
    'nüfus','yoğunluk','kentsel','kırsal','göç','yerleşim','liman','sanayi','tarım','iklim',
    'yağış','sıcaklık','kuraklık','nem','erozyon','volkanik','meridyen','paralel','enlem','boylam',
    'harita','ölçek','atlas','küre','ülke','başkent','sınır','kıta','ova','plato','yayla','delta',
  ],

  'Hayvanlar': [
    'aslan','kaplan','leopar','çita','jaguar','puma','vaşak','fil','gergedan','hipopotam',
    'zürafa','zebra','antilop','ceylan','geyik','gorilla','şempanze','orangutan','lemur','gibbon',
    'kartal','şahin','atmaca','doğan','baykuş','pelikan','flamingo','leylek','balıkçıl','martı',
    'kaplumbağa','kertenkele','kamele','timsah','gekon','bukalemun','yılan','köpekbalığı','balina',
    'yunus','ahtapot','kalamar','yengeç','ıstakoz','karides','fok','karınca','arı','kelebek',
    'uğurböceği','çekirge','kirpi','çakal','sırtlan','kurt','kanguru','koala','penguen','kutup',
    'ayısı','tavuk','horoz','ördek','kaz','guine','papağan','sincap','kokarca','samur','suaygırı',
  ],

  'Meslekler': [
    'doktor','hemşire','eczacı','mühendis','mimar','öğretmen','avukat','hakim','savcı','noter',
    'muhasebeci','ekonomist','bankacı','gazeteci','editör','yazar','şair','ressam','müzisyen',
    'şef','aşçı','pastacı','fırıncı','kasap','terzi','kuaför','berber','diyetisyen','fizyoterapist',
    'pilot','kaptan','makinist','sürücü','kurye','turizm','rehberi','çiftçi','bahçıvan','veteriner',
    'biyolog','astronot','fizikçi','kimyager','jeolog','arkeolog','tarihçi','sosyolog','psikolog',
    'psikiyatrist','pedagog','akademisyen','araştırmacı','yazılımcı','programcı','elektrikçi',
    'tesisatçı','boyacı','mobilyacı','demirci','kaynakçı','tamirci','garson','aşçıbaşı','berber',
  ],

  'General': [
    'apple','brain','crane','drive','earth','flame','gloom','house','light','money',
    'night','ocean','plane','queen','river','stone','tiger','voice','water','youth',
    'planet','bridge','castle','flower','garden','hunter','jungle','mirror','silver','purple',
    'desert','forest','island','meadow','valley','summit','canyon','tunnel','harbor','temple',
    'winter','spring','summer','autumn','cloudy','stormy','breezy','frozen','heated','brave',
    'smart','quick','happy','angry','tired','bored','proud','lucky','funny','black','white',
    'brown','green','blue','pink','orange','violet','yellow','table','chair','phone','watch',
    'radio','piano','brush','knife','spoon','glass','bread','pasta','salad','pizza','steak',
    'soup','cream','sauce','train','yacht','truck','metro','ferry','kayak','rocket','heart',
    'world','music','dance','movie','photo','story','dream','power','peace','truth','faith',
    'grace','honor','glory','mercy','spirit','nature','animal','people','family','friend',
  ],

  'Coding': [
    'array','class','token','fetch','stack','queue','proxy','async','linux','react',
    'browser','network','server','client','socket','router','module','object','string','number',
    'boolean','pointer','memory','cache','buffer','stream','process','thread','kernel','driver',
    'compiler','runtime','library','framework','package','branch','commit','merge','clone','deploy',
    'build','debug','error','warning','exception','database','table','query','index','schema',
    'column','record','backup','restore','migrate','encrypt','decrypt','session','cookie','header',
    'binary','decimal','algorithm','recursion','iteration','sorting','hashing','interface','abstract',
    'lambda','closure','callback','promise','await','event','listener','emitter','docker','pipeline',
  ],

  'Science': [
    'atom','cell','gene','wave','force','energy','power','speed','light','sound','mass','orbit',
    'laser','radar','sonar','fiber','optic','solar','lunar','cosmic','virus','bacteria','fungus',
    'enzyme','protein','lipid','sugar','amino','proton','neutron','electron','photon','quark',
    'fossil','magma','basalt','granite','quartz','galaxy','nebula','pulsar','comet','meteor',
    'matrix','vector','scalar','tensor','gradient','integral','partial','series','climate','weather',
    'season','drought','flood','erosion','glacier','neuron','synapse','cortex','hormone','plasma',
    'vacuum','friction','pressure','tension','elastic','thermal','kinetic','nuclear','chemical','organic',
  ],

  'Sports': [
    'soccer','tennis','rugby','cricket','hockey','boxing','rowing','skiing','diving','cycling',
    'sprint','hurdle','relay','discus','javelin','hammer','triple','vault','tackle','dribble',
    'offside','penalty','corner','header','volley','smash','serve','deuce','rebound','assist',
    'turnover','layup','dunk','block','steal','stroke','crawl','sparring','trophy','medal',
    'podium','champion','runner','finalist','athlete','coach','referee','umpire','stadium','arena',
    'court','track','pool','slope','course','league','season','roster','fitness','workout',
  ],
};

const EN_CATEGORIES = new Set(['General', 'Coding', 'Science', 'Sports']);

// -----------------------------------------------
// Ana fonksiyon
// -----------------------------------------------
async function main() {
  console.log('🔄 Kelime havuzu genişletiliyor...\n');

  let existingWords = [];
  if (fs.existsSync(WORDS_PATH)) {
    existingWords = JSON.parse(fs.readFileSync(WORDS_PATH, 'utf-8'));
  }

  const existingSet = new Set(existingWords.map(w => `${w.word}|${w.category}|${w.lang}`));
  const newWords = [...existingWords];
  let nextId = existingWords.length > 0 ? Math.max(...existingWords.map(w => w.id)) + 1 : 1;
  let addedTotal = 0;

  function addWord(word, length, category, lang) {
    const key = `${word}|${category}|${lang}`;
    if (existingSet.has(key)) return false;
    newWords.push({ id: nextId++, word, length, category, lang });
    existingSet.add(key);
    addedTotal++;
    return true;
  }

  // ── 1) TDK toplu kelimeler → Genel (TR) ──
  try {
    const tdkWords = await loadTDKBulkWords();
    let tdkAdded = 0;
    for (const [word, length] of tdkWords) {
      if (addWord(word, length, 'Genel', 'tr')) tdkAdded++;
    }
    console.log(`   ➕ ${tdkAdded} yeni Türkçe kelime (Genel / TDK)\n`);
  } catch (err) {
    console.error(`   ❌ TDK indirilemedi: ${err.message}\n`);
  }

  // ── 2) İngilizce yaygın kelimeler → General ──
  const enCommon = await loadEnglishCommonWords();
  let enAdded = 0;
  for (const [word, length] of enCommon) {
    if (addWord(word, length, 'General', 'en')) enAdded++;
  }
  console.log(`   ➕ ${enAdded} yeni İngilizce kelime (General)\n`);

  // ── 3) Kategori tohumları ──
  for (const [category, seeds] of Object.entries(CATEGORIES)) {
    const lang = EN_CATEGORIES.has(category) ? 'en' : 'tr';
    const uniqueSeeds = [...new Set(seeds.map(s => s.trim()).filter(Boolean))];
    console.log(`📂 ${category} (${lang.toUpperCase()}) — ${uniqueSeeds.length} tohum`);

    let catAdded = 0;

    if (lang === 'tr') {
      const results = await batchQuery(uniqueSeeds);
      uniqueSeeds.forEach((seed, i) => {
        const result = results[i];
        if (!result) return;
        const word = trUpper(result.madde);
        const len  = result.length;
        if (len < MIN_LEN || len > MAX_LEN) return;
        if (addWord(word, len, category, lang)) catAdded++;
      });
    } else {
      uniqueSeeds.forEach(seed => {
        const word = seed.toUpperCase();
        const len  = charLen(seed);
        if (!isGameWord(seed, 'en')) return;
        if (addWord(word, len, category, lang)) catAdded++;
      });
    }

    console.log(`   ✅ ${catAdded} yeni kelime (${category})\n`);
  }

  fs.writeFileSync(WORDS_PATH, JSON.stringify(newWords, null, 2), 'utf-8');

  console.log('🎉 Tamamlandı!');
  console.log(`   Toplam kelime : ${newWords.length}`);
  console.log(`   Bu çalışmada  : +${addedTotal} yeni`);

  const stats = {};
  for (const w of newWords) {
    const k = `${w.category} (${w.lang}, ${w.length}h)`;
    stats[k] = (stats[k] || 0) + 1;
  }
  console.log('\n📊 Özet (kategori · dil · harf):');
  Object.entries(stats)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .forEach(([k, v]) => console.log(`   ${k.padEnd(32)} ${v}`));
  if (Object.keys(stats).length > 25) console.log(`   ... ve ${Object.keys(stats).length - 25} grup daha`);
}

main().catch(err => {
  console.error('Hata:', err);
  process.exit(1);
});
