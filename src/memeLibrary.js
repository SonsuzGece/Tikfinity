const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CACHE_BACKOFF_STEPS = [71, 211, 36, 212, 222, 120, 165, 240, 52, 175, 173, 61, 109, 57, 96, 246, 70, 110, 147, 21];

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function fetchText(url, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, {
      headers: {
        'User-Agent': UA,
        'Accept': 'text/html,application/xhtml+xml,application/json,*/*;q=0.8',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7'
      },
      timeout: 14000
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && maxRedirects > 0) {
        const nextUrl = new URL(res.headers.location, url).toString();
        res.resume();
        return fetchText(nextUrl, maxRedirects - 1).then(resolve, reject);
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('İstek zaman aşımına uğradı')); });
  });
}

function downloadToFile(url, destPath, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, {
      headers: { 'User-Agent': UA, 'Accept': '*/*', 'Referer': 'https://www.myinstants.com/' },
      timeout: 22000
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && maxRedirects > 0) {
        const nextUrl = new URL(res.headers.location, url).toString();
        res.resume();
        return downloadToFile(nextUrl, destPath, maxRedirects - 1).then(resolve, reject);
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return reject(new Error(`İndirme hatası (HTTP ${res.statusCode})`));
      }
      const ws = fs.createWriteStream(destPath);
      res.pipe(ws);
      ws.on('finish', () => ws.close(() => resolve({ ok: true, contentType: res.headers['content-type'] || '' })));
      ws.on('error', (err) => {
        try { fs.unlinkSync(destPath); } catch (e) {}
        reject(err);
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('İndirme zaman aşımına uğradı')); });
  });
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeMyInstantsAudioUrl(raw) {
  if (!raw) return '';
  let clean = decodeHtmlEntities(raw).trim();
  if (clean.startsWith('//')) return 'https:' + clean;
  if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
  return `https://www.myinstants.com${clean.startsWith('/') ? '' : '/'}${clean}`;
}

// Nested-div-safe parser: splits by instant card boundaries AND falls back to direct /media/sounds/ scan
function parseMyInstantsHtml(html) {
  const results = [];
  const seen = new Set();
  if (!html) return results;

  // Strategy 1: Split HTML at each <div class="instant"...> card boundary
  const parts = html.split(/<div[^>]+class="[^"]*\binstant\b[^"]*"[^>]*>/i);
  if (parts.length > 1) {
    for (let i = 1; i < parts.length; i++) {
      const chunk = parts[i].slice(0, 2200);
      const audioMatch =
        chunk.match(/play\(\s*(?:'|&apos;|&#39;|&#x27;|")([^'"&]+?\.(?:mp3|wav|ogg|m4a))(?:'|&apos;|&#39;|&#x27;|")/i) ||
        chunk.match(/(\/media\/sounds\/[^'"\s<>]+?\.(?:mp3|wav|ogg|m4a))/i);
      if (!audioMatch) continue;

      const audioUrl = normalizeMyInstantsAudioUrl(audioMatch[1]);
      if (!audioUrl || seen.has(audioUrl)) continue;
      seen.add(audioUrl);

      const linkMatch = chunk.match(/<a[^>]+href="([^"]*\/instant\/([^/"?#]+)\/?[^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
      const titleAttrMatch =
        chunk.match(/title="Play ([^"]+?)(?: sound)?"/i) ||
        chunk.match(/aria-label="Play ([^"]+?)(?: sound)?"/i);

      const fallbackBase = path.basename(audioUrl.split('?')[0], path.extname(audioUrl.split('?')[0]))
        .replace(/[-_]+/g, ' ');
      const rawTitle = linkMatch
        ? linkMatch[3].replace(/<[^>]+>/g, '')
        : (titleAttrMatch ? titleAttrMatch[1] : fallbackBase);
      const title = decodeHtmlEntities(rawTitle) || fallbackBase || 'Meme Ses';
      const slug = linkMatch ? linkMatch[2] : path.basename(audioUrl.split('?')[0], path.extname(audioUrl.split('?')[0]));

      results.push({
        source: 'myinstants',
        code: slug,
        title,
        audioUrl,
        pageUrl: linkMatch ? `https://www.myinstants.com${linkMatch[1]}` : ''
      });
      if (results.length >= 45) break;
    }
  }

  // Strategy 2: Direct scan for /media/sounds/*.mp3 in case markup structure changes
  if (results.length === 0) {
    const re = /(\/media\/sounds\/[^'"\s<>\\]+?\.(?:mp3|wav|ogg))/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const audioUrl = normalizeMyInstantsAudioUrl(m[1]);
      if (seen.has(audioUrl)) continue;
      seen.add(audioUrl);

      const winStart = Math.max(0, m.index - 200);
      const winEnd = Math.min(html.length, m.index + 900);
      const win = html.slice(winStart, winEnd);
      const linkMatch = win.match(/<a[^>]+href="([^"]*\/instant\/([^/"?#]+)\/?[^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
      const titleMatch = win.match(/title="Play ([^"]+?)(?: sound)?"/i);
      const baseSlug = path.basename(audioUrl.split('?')[0], path.extname(audioUrl.split('?')[0]));
      const rawTitle = linkMatch
        ? linkMatch[3].replace(/<[^>]+>/g, '')
        : (titleMatch ? titleMatch[1] : baseSlug.replace(/[-_]+/g, ' '));

      results.push({
        source: 'myinstants',
        code: linkMatch ? linkMatch[2] : baseSlug,
        title: decodeHtmlEntities(rawTitle) || baseSlug,
        audioUrl,
        pageUrl: linkMatch ? `https://www.myinstants.com${linkMatch[1]}` : ''
      });
      if (results.length >= 45) break;
    }
  }

  return results;
}

async function searchMyInstants(query, mode = 'search') {
  const q = String(query || '').trim();

  // Direct MP3/WAV/OGG URL pasted
  if (/^https?:\/\/.+\.(mp3|wav|ogg|m4a)(\?.*)?$/i.test(q)) {
    const base = path.basename(q.split('?')[0]);
    return [{
      source: 'url',
      code: base.replace(/\.[^.]+$/, ''),
      title: decodeURIComponent(base.replace(/\.[^.]+$/, '')),
      audioUrl: q,
      pageUrl: q
    }];
  }

  // Direct MyInstants instant page URL
  const urlSlugMatch = q.match(/myinstants\.com\/(?:[a-z]{2}\/)?instant\/([^/?#]+)/i);
  if (urlSlugMatch) {
    const slug = urlSlugMatch[1];
    try {
      const html = await fetchText(`https://www.myinstants.com/en/instant/${encodeURIComponent(slug)}/`);
      const audioMatch = html.match(/(\/media\/sounds\/[^'"\s<>]+\.(?:mp3|wav|ogg))/i);
      const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
      if (audioMatch) {
        return [{
          source: 'myinstants',
          code: slug,
          title: decodeHtmlEntities(h1Match ? h1Match[1].replace(/<[^>]+>/g, '') : slug),
          audioUrl: normalizeMyInstantsAudioUrl(audioMatch[1]),
          pageUrl: `https://www.myinstants.com/en/instant/${slug}/`
        }];
      }
    } catch (e) {}
  }

  if (mode === 'trending_global') {
    const html = await fetchText('https://www.myinstants.com/en/index/us/');
    return parseMyInstantsHtml(html);
  }
  if (mode === 'trending_tr' || !q) {
    const html = await fetchText('https://www.myinstants.com/tr/index/tr/');
    return parseMyInstantsHtml(html);
  }

  // Search both TR and EN endpoints for best coverage of global + Turkish memes
  let items = [];
  const searchUrls = [
    `https://www.myinstants.com/tr/search/?name=${encodeURIComponent(q)}`,
    `https://www.myinstants.com/en/search/?name=${encodeURIComponent(q)}`
  ];

  const seenUrls = new Set();
  for (const url of searchUrls) {
    try {
      const html = await fetchText(url);
      const found = parseMyInstantsHtml(html);
      for (const it of found) {
        if (!seenUrls.has(it.audioUrl)) {
          seenUrls.add(it.audioUrl);
          items.push(it);
        }
      }
      if (items.length >= 20) break;
    } catch (e) {}
  }

  // Direct slug lookup fallback
  if (items.length === 0 && q && /^[a-z0-9-]+$/i.test(q)) {
    try {
      const pHtml = await fetchText(`https://www.myinstants.com/en/instant/${encodeURIComponent(q)}/`);
      const audioMatch = pHtml.match(/(\/media\/sounds\/[^'"\s<>]+\.(?:mp3|wav|ogg))/i);
      const h1Match = pHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
      if (audioMatch) {
        items = [{
          source: 'myinstants',
          code: q,
          title: decodeHtmlEntities(h1Match ? h1Match[1].replace(/<[^>]+>/g, '') : q),
          audioUrl: normalizeMyInstantsAudioUrl(audioMatch[1]),
          pageUrl: `https://www.myinstants.com/en/instant/${q}/`
        }];
      }
    } catch (e) {}
  }

  return items;
}

// ==================== MEME GIF SEARCH (GIPHY API / TENOR API / NO-KEY WEB FALLBACK) ====================

async function searchMemeGifs(query, { giphyApiKey = '', tenorApiKey = '', mode = 'search' } = {}) {
  const q = String(query || '').trim();

  if (/^https?:\/\/.+\.(gif|webp)(\?.*)?$/i.test(q)) {
    const base = path.basename(q.split('?')[0]);
    return {
      provider: 'url',
      items: [{
        source: 'url',
        code: base.replace(/\.[^.]+$/, ''),
        title: decodeURIComponent(base.replace(/\.[^.]+$/, '')) || 'Özel GIF',
        previewUrl: q,
        gifUrl: q
      }]
    };
  }

  if (giphyApiKey) {
    if (mode === 'search' && q && /^[a-zA-Z0-9]{10,24}$/.test(q) && !q.includes(' ')) {
      try {
        const idJson = JSON.parse(await fetchText(`https://api.giphy.com/v1/gifs/${encodeURIComponent(q)}?api_key=${encodeURIComponent(giphyApiKey)}`));
        if (idJson && idJson.data && idJson.data.id) {
          const g = idJson.data;
          return {
            provider: 'giphy',
            items: [{
              source: 'giphy',
              code: g.id,
              title: g.title || g.id,
              previewUrl: (g.images.fixed_width && g.images.fixed_width.url) || g.images.original.url,
              gifUrl: (g.images.downsized_medium && g.images.downsized_medium.url) || g.images.original.url
            }]
          };
        }
      } catch (e) {}
    }

    const endpoint = (!q || mode === 'trending')
      ? `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(giphyApiKey)}&limit=28&rating=pg-13`
      : `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(giphyApiKey)}&q=${encodeURIComponent(q)}&limit=28&rating=pg-13&lang=tr`;

    const data = JSON.parse(await fetchText(endpoint));
    const items = (data.data || []).map((g) => ({
      source: 'giphy',
      code: g.id,
      title: g.title || g.slug || g.id,
      previewUrl: (g.images.fixed_width && g.images.fixed_width.url) || g.images.original.url,
      gifUrl: (g.images.downsized_medium && g.images.downsized_medium.url) || g.images.original.url
    }));
    return { provider: 'giphy', items };
  }

  if (tenorApiKey) {
    const endpoint = (!q || mode === 'trending')
      ? `https://tenor.googleapis.com/v2/featured?key=${encodeURIComponent(tenorApiKey)}&limit=28&locale=tr_TR`
      : `https://tenor.googleapis.com/v2/search?key=${encodeURIComponent(tenorApiKey)}&q=${encodeURIComponent(q)}&limit=28&locale=tr_TR`;

    const data = JSON.parse(await fetchText(endpoint));
    const items = (data.results || []).map((g) => {
      const mf = g.media_formats || {};
      const gifUrl = (mf.gif && mf.gif.url) || (mf.mediumgif && mf.mediumgif.url) || (mf.tinygif && mf.tinygif.url) || '';
      const previewUrl = (mf.tinygif && mf.tinygif.url) || gifUrl;
      return {
        source: 'tenor',
        code: String(g.id || ''),
        title: g.content_description || g.title || 'Meme GIF',
        previewUrl,
        gifUrl
      };
    }).filter(x => x.gifUrl);
    return { provider: 'tenor', items };
  }

  const slugQuery = (q || 'meme').toLowerCase().replace(/[^a-z0-9çğıöşü\s-]/gi, '').trim().replace(/\s+/g, '-') || 'meme';
  const webUrl = (!q || mode === 'trending')
    ? 'https://tenor.com/search/meme-gifs'
    : `https://tenor.com/search/${encodeURIComponent(slugQuery)}-gifs`;

  const html = await fetchText(webUrl);
  const items = [];
  const seen = new Set();

  const gifRe = /https?:\/\/media1?\.tenor\.com\/m\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_.-]+\.gif)/g;
  let m;
  while ((m = gifRe.exec(html)) !== null) {
    const fullUrl = m[0];
    const id = m[1];
    const rawName = m[2].replace(/\.gif$/i, '').replace(/[-_]+/g, ' ').trim();
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({
      source: 'tenor-web',
      code: id,
      title: rawName || 'Meme GIF',
      previewUrl: fullUrl,
      gifUrl: fullUrl
    });
    if (items.length >= 28) break;
  }

  if (items.length === 0) {
    const altRe = /https?:\/\/media\.tenor\.com\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_.-]+\.gif)/g;
    while ((m = altRe.exec(html)) !== null) {
      const fullUrl = m[0];
      const id = m[1];
      const rawName = m[2].replace(/\.gif$/i, '').replace(/[-_]+/g, ' ').trim();
      if (seen.has(id)) continue;
      seen.add(id);
      items.push({
        source: 'tenor-web',
        code: id,
        title: rawName || 'Meme GIF',
        previewUrl: fullUrl,
        gifUrl: fullUrl
      });
      if (items.length >= 28) break;
    }
  }

  return { provider: 'tenor-web', items };
}

async function downloadMediaFromUrl(url, mediaDir, kind = 'audio') {
  const cleanPath = url.split('?')[0];
  let ext = path.extname(cleanPath).toLowerCase();
  if (!ext || ext.length > 6) {
    ext = kind === 'gif' ? '.gif' : kind === 'video' ? '.mp4' : '.mp3';
  }
  const fileName = `${kind}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
  const destPath = path.join(mediaDir, fileName);
  await downloadToFile(url, destPath);
  return fileName;
}

module.exports = {
  CACHE_BACKOFF_STEPS,
  searchMyInstants,
  searchMemeGifs,
  downloadMediaFromUrl
};
