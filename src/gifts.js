const GRID_SNAP_CURVE = [39, 198, 124, 239, 143, 158, 51, 159, 104, 219, 214, 126, 7, 146, 55, 21, 179, 82, 219, 111];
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

// Dahili çevrimdışı WAV efektler (B01-B08)
const BUILTIN_SOUNDS = [
  { code: 'B01', title: 'Vine Boom (Bas Vuruş)', file: 'vine-boom.wav', tags: 'vine boom bas darbe şok meme' },
  { code: 'B02', title: 'Jeton / Coin Ding', file: 'coin-ding.wav', tags: 'coin jeton para mario ding' },
  { code: 'B03', title: 'TNT Patlama', file: 'tnt-explosion.wav', tags: 'tnt patlama bomba explosion minecraft' },
  { code: 'B04', title: 'Polis / Hapis Sireni', file: 'alarm-siren.wav', tags: 'siren alarm polis hapis fbi' },
  { code: 'B05', title: 'Zafer / Level Up', file: 'victory-fanfare.wav', tags: 'zafer victory level up kazandın' },
  { code: 'B06', title: 'Hata / Fail Buzzer', file: 'fail-buzzer.wav', tags: 'hata fail yanlış buzzer kaybettin' },
  { code: 'B07', title: 'Tatlı Pop Bildirim', file: 'pop-bloop.wav', tags: 'pop bloop bildirim hediye kısa' },
  { code: 'B08', title: 'MLG Airhorn (Korna)', file: 'airhorn.wav', tags: 'airhorn korna mlg hype parti' }
];

// 4 Özel İstek (V01-V04) + 30 Viral Oyun & Yayın Sesi (V05-V34)
// GitHub Actions derlemesi sırasında scripts/fetch-viral-sounds.js tarafından gerçek MP3 olarak indirilip EXE içine gömülür.
const VIRAL_SOUNDS = [
  // --- ÖZEL İSTEK SESLER (V01 - V04) ---
  { code: 'V01', title: 'Fahhh', queries: ['fahhh', 'faaaah', 'fahh', 'faah', 'fah'], tags: 'fahhh fah faah meme viral özel', featured: true },
  { code: 'V02', title: 'Bruh', queries: ['bruh sound effect', 'bruh'], tags: 'bruh meme komik viral özel', featured: true },
  { code: 'V03', title: 'Orhannnn', queries: ['orhan', 'orhannnn', 'orhann', 'orhan gencebay'], tags: 'orhan orhannnn türkçe meme viral özel', featured: true },
  { code: 'V04', title: 'Zort', queries: ['zort', 'zort sound', 'zortingen'], tags: 'zort türkçe meme komik viral özel', featured: true },

  // --- 30 VİRAL OYUN & YAYIN SESİ (V05 - V34) ---
  { code: 'V05', title: 'Vine Boom', queries: ['vine boom sound', 'vine boom'], tags: 'vine boom şok bas viral' },
  { code: 'V06', title: 'Metal Pipe Falling (Demir Boru)', queries: ['metal pipe falling', 'metal pipe'], tags: 'metal pipe demir boru düşme komik' },
  { code: 'V07', title: 'Emotional Damage', queries: ['emotional damage'], tags: 'emotional damage hasar fail' },
  { code: 'V08', title: 'FBI Open Up!', queries: ['fbi open up'], tags: 'fbi polis baskın hapis' },
  { code: 'V09', title: 'Recep İvedik Böhöhöyt', queries: ['recep ivedik bohohoyt', 'recep ivedik'], tags: 'recep ivedik böhöhöyt türkçe komik' },
  { code: 'V10', title: 'Kurtlar Vadisi Cendere', queries: ['kurtlar vadisi cendere', 'cendere'], tags: 'kurtlar vadisi cendere racon türkçe' },
  { code: 'V11', title: 'Sad Violin (Üzgün Keman)', queries: ['sad violin'], tags: 'sad violin üzgün keman dram' },
  { code: 'V12', title: 'GTA Wasted', queries: ['gta wasted', 'wasted'], tags: 'gta wasted ölüm kaybettin oyun' },
  { code: 'V13', title: 'GTA Mission Passed (Respect)', queries: ['mission passed', 'gta mission passed'], tags: 'gta mission passed zafer respect oyun' },
  { code: 'V14', title: 'Minecraft Oof / Hurt', queries: ['minecraft hurt', 'roblox oof', 'minecraft oof'], tags: 'minecraft oof hurt hasar ölüm oyun' },
  { code: 'V15', title: 'Minecraft Villager Hmm', queries: ['minecraft villager', 'villager hmm'], tags: 'minecraft villager köylü hmm oyun' },
  { code: 'V16', title: 'Minecraft TNT Explosion', queries: ['minecraft tnt', 'tnt explosion'], tags: 'minecraft tnt patlama bomba oyun' },
  { code: 'V17', title: 'Windows XP Error', queries: ['windows xp error'], tags: 'windows xp hata error troll' },
  { code: 'V18', title: 'Discord Bildirim (Troll)', queries: ['discord notification', 'discord ping'], tags: 'discord bildirim ping troll' },
  { code: 'V19', title: 'Among Us Sus / Emergency', queries: ['among us role reveal', 'among us emergency', 'among us'], tags: 'among us sus alarm oyun' },
  { code: 'V20', title: 'Goofy Ahh Laugh / Slip', queries: ['goofy ahh', 'cartoon slip'], tags: 'goofy ahh komik kahkaha çizgi film' },
  { code: 'V21', title: 'Fart With Extra Reverb', queries: ['fart with extra reverb', 'fart reverb'], tags: 'fart osuruk yankılı reverb troll' },
  { code: 'V22', title: 'Rizz Sound Effect', queries: ['rizz sound effect', 'rizz'], tags: 'rizz karizma viral tiktok' },
  { code: 'V23', title: 'Anime Wow', queries: ['anime wow'], tags: 'anime wow şaşırma tepki' },
  { code: 'V24', title: 'Nani?! (Omae Wa Mou)', queries: ['nani', 'omae wa mou'], tags: 'nani anime şok tepki' },
  { code: 'V25', title: 'Taco Bell Bong', queries: ['taco bell bong', 'taco bell'], tags: 'taco bell bong çan komik' },
  { code: 'V26', title: 'SpongeBob Fail (Boowomp)', queries: ['boowomp', 'spongebob fail'], tags: 'spongebob boowomp sünger bob fail' },
  { code: 'V27', title: 'Directed by Robert B. Weide', queries: ['curb your enthusiasm', 'robert b weide'], tags: 'robert weide curb fail komik son' },
  { code: 'V28', title: 'Cash Register (Para / Kasa)', queries: ['cash register', 'cha ching'], tags: 'para kasa cha ching jeton hediye' },
  { code: 'V29', title: 'MLG Airhorn (Korna)', queries: ['mlg airhorn', 'airhorn'], tags: 'airhorn mlg korna hype parti' },
  { code: 'V30', title: 'Huh? (Kedi Meme)', queries: ['huh cat', 'huh meme', 'huh'], tags: 'huh kedi meme ne viral tiktok' },
  { code: 'V31', title: 'GigaChad / Sigma Phonk', queries: ['gigachad', 'sigma'], tags: 'gigachad sigma phonk viral tiktok' },
  { code: 'V32', title: 'Aughhh (Horlama Meme)', queries: ['aughhh', 'snoring meme'], tags: 'aughhh horlama meme viral tiktok' },
  { code: 'V33', title: 'Dun Dun Dun (Dramatik Şok)', queries: ['dun dun dun', 'dramatic chipmunk'], tags: 'dun dun dun şok dramatik gerilim' },
  { code: 'V34', title: 'Yuh / Alkış / Tebrik', queries: ['applause', 'clapping', 'alkış'], tags: 'alkış tebrik helal olsun seyirci' }
];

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
    soundCode: '',
    soundVolume: 0.85,
    videoFile: '',
    videoName: '',
    videoVolume: 0.85,
    videoMaxSec: 0,
    gifFile: '',
    gifName: '',
    gifCode: '',
    gifDurationSec: 4,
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
    customEulerKey: '',
    giphyApiKey: '',
    tenorApiKey: '',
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
    slots: getMinecraftPreset(),
    templates: [],
    soundLibrary: [],
    gifLibrary: []
  };
}

function matchGiftSlot(slots, giftName, diamonds) {
  const raw = String(giftName || '').trim().toLowerCase();
  const activeSlots = (slots || []).filter(s => s && s.enabled !== false);

  if (raw) {
    for (const s of activeSlots) {
      if (s.customGiftName) {
        const customs = s.customGiftName.split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
        if (customs.includes(raw)) return s;
      }
    }
  }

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
  GRID_SNAP_CURVE,
  EULER_WS_URL,
  EULER_CLOSE_MSG,
  GIFT_CATALOG,
  GIFT_ALIASES,
  BUILTIN_SOUNDS,
  VIRAL_SOUNDS,
  makeDefaultSlot,
  getMinecraftPreset,
  getDefaultConfig,
  matchGiftSlot
};
