# Wordle TR 🟩🟨⬛

Node.js + SQLite tabanlı, Dark Mode arayüzlü Türkçe Wordle oyunu.

## Kurulum

### 1. Bağımlılıkları yükle
```
cd backend
npm install
```

### 2. Sunucuyu başlat
```
npm start
```

### 3. Tarayıcıda aç
```
http://localhost:3000
```

## Proje Yapısı

```
wordle-game/
├── backend/
│   ├── server.js       → Express API (kategoriler, tahmin, joker)
│   ├── database.js     → SQLite kurulum + örnek kelimeler
│   ├── gameLogic.js    → Algoritma (eşleşme, joker, kelime seçimi)
│   └── package.json
└── frontend/
    ├── index.html      → Oyun arayüzü
    ├── style.css       → Dark mode tasarım + animasyonlar
    └── app.js          → Oyun motoru
```

## API Uç Noktaları

| Method | Endpoint            | Açıklama                        |
|--------|---------------------|---------------------------------|
| GET    | /api/categories     | Mevcut kategorileri döndürür    |
| GET    | /api/new-game       | Rastgele/kategoriye göre kelime |
| POST   | /api/guess          | Tahmini karşılaştırır           |
| POST   | /api/bomb-hint      | 3 harf eleme jokeri             |

## Özellikler

- ✅ 5x6 tahmin ızgarası
- ✅ 3D flip animasyonu (yeşil/sarı/gri)
- ✅ Sanal Türkçe klavye + renk güncelleme
- ✅ Kategori seçimi (Genel / Tarih / Yazılım)
- ✅ Bomba Jokeri (3 harf ele atma)
- ✅ Çoklu harf doğru işleme (TARAK/KAPPA senaryosu)
- ✅ Dark Mode
- ✅ Responsive tasarım
