const fs = require('fs');
const path = require('path');
const { VIRAL_SOUNDS } = require('../src/gifts');
const { searchMyInstants, downloadMediaFromUrl } = require('../src/memeLibrary');

const OUT_DIR = path.join(__dirname, '..', 'assets', 'sounds', 'viral');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function isValidAudioFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < 2048) return false;
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(64);
    fs.readSync(fd, buf, 0, 64, 0);
    fs.closeSync(fd);
    const head = buf.toString('utf8').trim().toLowerCase();
    if (head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('<?xml')) {
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

async function fetchOne(entry) {
  const queries = Array.isArray(entry.queries) ? entry.queries : [entry.title];
  for (const q of queries) {
    try {
      const results = await searchMyInstants(q, 'search');
      if (!results || !results.length) {
        await sleep(250);
        continue;
      }
      // Prefer exact/close title match if available, otherwise take top result
      const qLower = q.toLowerCase();
      const chosen = results.find(r => r.title.toLowerCase().includes(qLower)) || results[0];
      if (!chosen || !chosen.audioUrl) continue;

      const tmpName = await downloadMediaFromUrl(chosen.audioUrl, OUT_DIR, 'tmp');
      const tmpFull = path.join(OUT_DIR, tmpName);
      if (!isValidAudioFile(tmpFull)) {
        try { fs.unlinkSync(tmpFull); } catch (e) {}
        continue;
      }

      const ext = path.extname(tmpName).toLowerCase() || '.mp3';
      const finalName = `${entry.code}${ext}`;
      const finalFull = path.join(OUT_DIR, finalName);
      if (fs.existsSync(finalFull)) fs.unlinkSync(finalFull);
      fs.renameSync(tmpFull, finalFull);

      return {
        code: entry.code,
        file: finalName,
        title: entry.title,
        sourceTitle: chosen.title,
        originUrl: chosen.audioUrl,
        size: fs.statSync(finalFull).size
      };
    } catch (err) {
      await sleep(300);
    }
  }
  return null;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const manifest = {};
  let okCount = 0;
  let failList = [];

  console.log(`[TikGift] ${VIRAL_SOUNDS.length} viral ses indiriliyor (MyInstants)...`);

  for (const entry of VIRAL_SOUNDS) {
    // Reuse if already downloaded
    const existingMp3 = path.join(OUT_DIR, `${entry.code}.mp3`);
    if (fs.existsSync(existingMp3) && isValidAudioFile(existingMp3)) {
      manifest[entry.code] = {
        code: entry.code,
        file: `${entry.code}.mp3`,
        title: entry.title,
        size: fs.statSync(existingMp3).size
      };
      okCount++;
      console.log(`  [CACHE] ${entry.code} - ${entry.title}`);
      continue;
    }

    const res = await fetchOne(entry);
    if (res) {
      manifest[entry.code] = res;
      okCount++;
      console.log(`  [OK]    ${entry.code} - ${entry.title} -> ${res.file} (${Math.round(res.size / 1024)} KB)`);
    } else {
      failList.push(`${entry.code} (${entry.title})`);
      console.log(`  [SKIP]  ${entry.code} - ${entry.title} (derlemede bulunamadı, uygulama içinden tekrar denenebilir)`);
    }
    await sleep(220);
  }

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`\n[TikGift] Tamamlandı: ${okCount}/${VIRAL_SOUNDS.length} viral ses EXE paketine gömüldü.`);
  if (failList.length) {
    console.log(`[TikGift] Atlananlar: ${failList.join(', ')}`);
  }
}

main().catch((err) => {
  console.error('[TikGift] Viral ses indirme uyarısı:', err.message);
  process.exit(0); // Never fail the EXE build
});
