const FIXED_EULER_KEY = 'euler_MzhjZTE2NDM2NTJhNTQ1YmU5ZjdmNGI5NzRkMmZlNTExMTFmMzU0ZjczM2Q4OGFlZmIwZDE3';
const EULER_WS_URL = 'wss://ws.eulerstream.com';

const EULER_CLOSE_MSG = {
  1000: 'Bağlantı kapatıldı.',
  1006: 'Bağlantı beklenmedik şekilde koptu.',
  4005: 'Yayın sona erdi.',
  4400: 'Geçersiz kullanıcı adı.',
  4401: 'Euler API anahtarı geçersiz.',
  4403: 'API anahtarının yetkisi yok.',
  4404: 'Bu kullanıcı şu anda canlı yayında değil.',
  4429: 'Aynı anda çok fazla bağlantı var (plan sınırı).'
};

const GIFT_CATALOG = [
  { id: 'rose', tr: 'Gül', name: 'Rose', coins: 1, file: 'rose.webp' },
  { id: 'tiktok', tr: 'TikTok', name: 'TikTok', coins: 1, file: 'tiktok.webp' },
  { id: 'gg', tr: 'GG', name: 'GG', coins: 1, file: 'gg.webp' },
  { id: 'ice-cream', tr: 'Dondurma', name: 'Ice Cream Cone', coins: 1, file: 'ice-cream.webp' },
  { id: 'heart-me', tr: 'Kalp Me', name: 'Heart Me', coins: 1, file: 'heart-me.webp' },
  { id: 'red-heart', tr: 'Kırmızı Kalp', name: 'Red Heart', coins: 1, file: 'red-heart.webp' },
  { id: 'love-hug', tr: 'Sevgi Emoji', name: 'Love Hug', coins: 1, file: 'love-hug.webp' },
  { id: 'nazar', tr: 'Nazar Boncuğu', name: 'Evil Eye', coins: 1, file: 'nazar.webp' },
  { id: 'cay', tr: 'Çay', name: 'Turkish Tea', coins: 1, file: 'cay.webp' },
  { id: 'baklava', tr: 'Baklava', name: 'Baklava', coins: 1, file: 'baklava.webp' },
  { id: 'tulip', tr: 'Pembe Lale', name: 'Tulip', coins: 1, file: 'tulip.webp' },
  { id: 'finger-heart', tr: 'Parmak Kalp', name: 'Finger Heart', coins: 5, file: 'finger-heart.webp' },
  { id: 'parliyorsun', tr: 'Parlıyorsun', name: 'Shining Heart', coins: 5, file: 'parliyorsun.webp' },
  { id: 'applause', tr: 'Alkış', name: 'Applause', coins: 9, file: 'applause.webp' },
  { id: 'rosa', tr: 'Rosa', name: 'Rosa', coins: 10, file: 'rosa.webp' },
  { id: 'glasses', tr: 'Piksel Gözlük', name: 'Sunglasses', coins: 10, file: 'glasses.webp' },
  { id: 'hat-mustache', tr: 'Şapka ve Bıyık', name: 'Perfume', coins: 20, file: 'hat-mustache.webp' },
  { id: 'doughnut', tr: 'Donut', name: 'Doughnut', coins: 30, file: 'doughnut.webp' },
  { id: 'crown', tr: 'Küçük Taç', name: 'Little Crown', coins: 99, file: 'crown.webp' },
  { id: 'cap', tr: 'TikTok Şapka', name: 'Cap', coins: 99, file: 'cap.webp' },
  { id: 'paper-crane', tr: 'Kağıt Turna', name: 'Paper Crane', coins: 99, file: 'paper-crane.webp' },
  { id: 'hand-hearts', tr: 'El Kalbi', name: 'Hand Hearts', coins: 100, file: 'hand-hearts.webp' },
  { id: 'blue-hand-hearts', tr: 'Mavi El Kalbi', name: 'Blue Hand Hearts', coins: 100, file: 'blue-hand-hearts.webp' },
  { id: 'glowing-heart', tr: 'Kalp Tutan Eller', name: 'Glowing Heart', coins: 100, file: 'glowing-heart.webp' },
  { id: 'confetti', tr: 'Konfeti', name: 'Confetti', coins: 100, file: 'confetti.webp' },
  { id: 'teddy-bear', tr: 'Kalpli Ayıcık', name: 'Mishka Bear', coins: 100, file: 'teddy-bear.webp' },
  { id: 'scepter', tr: 'Kral Asası', name: 'Royal Scepter', coins: 199, file: 'scepter.webp' },
  { id: 'corgi', tr: 'Korgi', name: 'Corgi', coins: 299, file: 'corgi.webp' },
  { id: 'diamond-ring', tr: 'Elmas Yüzük', name: 'Diamond Ring', coins: 399, file: 'diamond-ring.webp' },
  { id: 'money-gun', tr: 'Para Tabancası', name: 'Money Gun', coins: 500, file: 'money-gun.webp' },
  { id: 'swan', tr: 'Kuğu', name: 'Swan', coins: 699, file: 'swan.webp' },
  { id: 'galaxy', tr: 'Galaksi', name: 'Galaxy', coins: 1000, file: 'galaxy.webp' },
  { id: 'rocket', tr: 'Roket', name: 'Interstellar', coins: 10000, file: 'rocket.webp' },
  { id: 'lion', tr: 'Aslan', name: 'Lion', coins: 29999, file: 'lion.webp' },
  { id: 'universe', tr: 'TikTok Evreni', name: 'Universe', coins: 34999, file: 'universe.webp' }
];

const GIFT_ALIASES = {
  'rose': ['rose', 'gül', 'gul', 'red rose'],
  'tiktok': ['tiktok', 'tiktok logo'],
  'gg': ['gg', 'good game'],
  'ice-cream': ['ice cream cone', 'ice cream', 'dondurma'],
  'heart-me': ['heart me', 'team bracelet', 'kalp me'],
  'red-heart': ['red heart', 'heart', 'kalp', 'kırmızı kalp', 'love'],
  'love-hug': ['love hug', 'care', 'hug', 'sevgi', 'sevgi emoji'],
  'nazar': ['evil eye', 'nazar', 'nazar boncuğu', 'nazar boncugu'],
  'cay': ['turkish tea', 'tea', 'çay', 'cay', 'ince belli'],
  'baklava': ['baklava', 'sweet', 'tatlı'],
  'tulip': ['tulip', 'lale', 'pembe lale', 'pink rose'],
  'finger-heart': ['finger heart', 'parmak kalp'],
  'parliyorsun': ['shining heart', 'parlıyorsun', 'parliyorsun', 'you are shining'],
  'applause': ['applause', 'clap', 'alkış', 'alkis'],
  'rosa': ['rosa', 'bouquet'],
  'glasses': ['sunglasses', 'glasses', 'gözlük', 'gozluk', 'piksel gözlük'],
  'hat-mustache': ['perfume', 'hat and mustache', 'şapka ve bıyık', 'parfüm'],
  'doughnut': ['doughnut', 'donut'],
  'crown': ['little crown', 'crown', 'taç', 'tac', 'küçük taç'],
  'cap': ['cap', 'şapka', 'sapka', 'tiktok cap', 'tiktok şapka'],
  'paper-crane': ['paper crane', 'origami', 'kağıt turna'],
  'hand-hearts': ['hand hearts', 'hand heart', 'el kalbi'],
  'blue-hand-hearts': ['blue hand hearts', 'mavi el kalbi'],
  'glowing-heart': ['glowing heart', 'kalp tutan eller', 'love you'],
  'confetti': ['confetti', 'party', 'konfeti'],
  'teddy-bear': ['mishka bear', 'teddy bear', 'bear', 'ayıcık', 'kalpli ayıcık'],
  'scepter': ['royal scepter', 'scepter', 'asa', 'kral asası'],
  'corgi': ['corgi', 'korgi', 'dog'],
  'diamond-ring': ['diamond ring', 'elmas yüzük', 'yüzük', 'ring'],
  'money-gun': ['money gun', 'para tabancası', 'cash gun'],
  'swan': ['swan', 'kuğu', 'kugu', 'whale diving'],
  'galaxy': ['galaxy', 'galaksi', 'sports car'],
  'rocket': ['interstellar', 'rocket', 'roket'],
  'lion': ['lion', 'aslan'],
  'universe': ['universe', 'tiktok universe', 'tiktok evreni', 'evren']
};

function makeDefaultSlot(overrides = {}) {
  return {
    id: 'slot_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
    enabled: true,
    giftId: 'rose',
    customGiftName: '',
    customIconFile: '',
    title: '50X\nKUM',
    description: '',
    showDescription: false,
    x: 8,
    y: 35,
    iconSize: 64,
    fontSize: 20,
    textColor: '#FFFFFF',
    strokeColor: '#000000',
    strokeWidth: 4,
    cardStyle: 'none',
    animation: 'bounce',
    soundFile: '',
    soundName: '',
    soundVolume: 0.85,
    videoFile: '',
    videoName: '',
    videoVolume: 0.85,
    videoMaxSec: 0,
    useCustomVideoBox: false,
    videoX: 50,
    videoY: 50,
    videoWidth: 360,
    videoHeight: 220,
    showSenderBanner: true,
    ...overrides
  };
}

function getMinecraftPreset() {
  return [
    makeDefaultSlot({ id: 'preset_corgi', giftId: 'corgi', title: '+5 DK\nHAPİS', description: 'Hapis süresini 5 dakika uzatır', x: 6, y: 12, iconSize: 68, fontSize: 21 }),
    makeDefaultSlot({ id: 'preset_rose', giftId: 'rose', title: '50X\nKUM', description: '50 blok kum düşürür', x: 6, y: 38, iconSize: 66, fontSize: 20 }),
    makeDefaultSlot({ id: 'preset_nazar', giftId: 'nazar', title: '250X\nKUM', description: '250 blok kum düşürür', x: 19, y: 38, iconSize: 66, fontSize: 20 }),
    makeDefaultSlot({ id: 'preset_cay', giftId: 'cay', title: '2500X\nKUM', description: '2500 blok kum düşürür', x: 45, y: 38, iconSize: 66, fontSize: 20 }),
    makeDefaultSlot({ id: 'preset_bear', giftId: 'teddy-bear', title: '5000X\nKUM', description: '5000 blok kum düşürür', x: 58, y: 38, iconSize: 66, fontSize: 20 }),
    makeDefaultSlot({ id: 'preset_gun', giftId: 'money-gun', title: '25.000\nKUM', description: '25.000 blok kum düşürür', x: 71, y: 38, iconSize: 66, fontSize: 20 }),
    makeDefaultSlot({ id: 'preset_galaxy', giftId: 'galaxy', title: '50.000X\nKUM', description: '50.000 blok kum düşürür', x: 93, y: 38, iconSize: 68, fontSize: 20 }),
    makeDefaultSlot({ id: 'preset_gg', giftId: 'gg', title: 'HAPİS 1 SN', description: 'Hapis süresine 1 saniye ekler', x: 6, y: 63, iconSize: 62, fontSize: 18 }),
    makeDefaultSlot({ id: 'preset_rosa', giftId: 'rosa', title: '10X\nTNT', description: '10 adet TNT patlatır', x: 6, y: 84, iconSize: 62, fontSize: 19 }),
    makeDefaultSlot({ id: 'preset_ice', giftId: 'ice-cream', title: 'HAPİS\nKISALT 1 SN', description: 'Hapis süresini 1 saniye kısaltır', x: 93, y: 65, iconSize: 62, fontSize: 18 }),
    makeDefaultSlot({ id: 'preset_heartme', giftId: 'heart-me', title: '150X\nKUM', description: '150 blok kum düşürür', x: 93, y: 86, iconSize: 62, fontSize: 19 })
  ];
}

function getDefaultConfig() {
  return {
    eulerApiKey: FIXED_EULER_KEY,
    streamerUsername: '',
    autoReconnect: true,
    overlayVisible: true,
    displayId: null,
    globalScale: 1,
    fontFamily: 'Impact, "Arial Black", "Segoe UI", sans-serif',
    videoBox: {
      x: 50,
      y: 74,
      width: 360,
      height: 220,
      borderRadius: 16,
      borderColor: '#FF2D55',
      borderWidth: 3,
      queueMode: 'queue',
      showBanner: true
    },
    slots: getMinecraftPreset()
  };
}

function matchGiftSlot(slots, giftName, diamonds) {
  const raw = String(giftName || '').trim().toLowerCase();
  const activeSlots = (slots || []).filter(s => s && s.enabled !== false);

  // 1. Check explicit customGiftName first
  if (raw) {
    for (const s of activeSlots) {
      if (s.customGiftName) {
        const customs = s.customGiftName.split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
        if (customs.includes(raw)) return s;
      }
    }
  }

  // 2. Match against GIFT_CATALOG & GIFT_ALIASES
  let matchedCatalogId = null;
  if (raw) {
    for (const g of GIFT_CATALOG) {
      if (g.name.toLowerCase() === raw || g.tr.toLocaleLowerCase('tr-TR') === raw || g.id === raw) {
        matchedCatalogId = g.id;
        break;
      }
      const aliases = GIFT_ALIASES[g.id] || [];
      if (aliases.includes(raw)) {
        matchedCatalogId = g.id;
        break;
      }
    }
  }

  if (matchedCatalogId) {
    const slot = activeSlots.find(s => s.giftId === matchedCatalogId);
    if (slot) return slot;
  }

  // 3. Exact coin match only if giftName was empty
  if (!raw && Number(diamonds) > 0) {
    const d = Number(diamonds);
    for (const s of activeSlots) {
      const g = GIFT_CATALOG.find(item => item.id === s.giftId);
      if (g && g.coins === d) return s;
    }
  }

  return null;
}

module.exports = {
  FIXED_EULER_KEY,
  EULER_WS_URL,
  EULER_CLOSE_MSG,
  GIFT_CATALOG,
  GIFT_ALIASES,
  makeDefaultSlot,
  getMinecraftPreset,
  getDefaultConfig,
  matchGiftSlot
};
