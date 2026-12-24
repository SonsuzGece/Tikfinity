const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CACHE_BACKOFF_STEPS = [71, 211, 36, 212, 222, 120, 165, 240, 52, 175, 173, 61, 109, 57, 96, 246, 70, 110, 147, 21];

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

function fetchText(url, maxRedirects = 4) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, {
      headers: {
        'User-Agent': UA,
        'Accept': 'text/html,application/json,*/*;q=0.8',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7'
      },
      timeout: 12000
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
      headers: { 'User-Agent': UA, 'Accept': '*/*' },
      timeout: 20000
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
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseMyInstantsHtml(html) {
  const results = [];
  const seen = new Set();

  // Pattern 1: instant blocks containing play('/media/sounds/...') and instant-link
  const blockRe = /<div[^>]+class="[^"]*\binstant\b[^"]*"[^>]*>([\s\S]*?)<\/div>\s*(?=<div[^>]+class="[^"]*\binstant\b|<\/div>|<nav|$)/gi;
  let m;
  while ((m = blockRe.exec(html)) !== null) {
    const chunk = m[1];
    const audioMatch = chunk.match(/play\(['"]([^'"]+\.(?:mp3|wav|ogg))['"]/i);
    if (!audioMatch) continue;
    const rawAudio = audioMatch[1];
    const audioUrl = rawAudio.startsWith('http') ? rawAudio : `https://www.myinstants.com${rawAudio.startsWith('/') ? '' : '/'}${rawAudio}`;
    if (seen.has(audioUrl)) continue;
    seen.add(audioUrl);

    const linkMatch = chunk.match(/<a[^>]+href="([^"]*\/instant\/([^/"?]+)\/?[^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
    const titleMatch = chunk.match(/title="Play ([^"]+) sound"/i) || chunk.match(/aria-label="Play ([^"]+) sound"/i);
    const rawTitle = linkMatch ? linkMatch[3].replace(/<[^>]+>/g, '') : (titleMatch ? titleMatch[1] : path.basename(rawAudio, path.extname(rawAudio)));
    const title = decodeHtmlEntities(rawTitle) || 'Meme Ses';
    const slug = linkMatch ? linkMatch[2] : path.basename(rawAudio, path.extname(rawAudio));

    results.push({
      source: 'myinstants',
      code: slug,
      title,
      audioUrl,
      pageUrl: linkMatch ? `https://www.myinstants.com${linkMatch[1]}` : ''
    });
    if (results.length >= 40) break;
  }

  // Fallback pattern if HTML layout changes
  if (results.length === 0) {
    const fallbackRe = /play\(['"]([^'"]+\.(?:mp3|wav|ogg))['"][^)]*\)[\s\S]{0,400}?title="([^"]+)"/gi;
    while ((m = fallbackRe.exec(html)) !== null) {
      const rawAudio = m[1];
      const audioUrl = rawAudio.startsWith('http') ? rawAudio : `https://www.myinstants.com${rawAudio.startsWith('/') ? '' : '/'}${rawAudio}`;
      if (seen.has(audioUrl)) continue;
      seen.add(audioUrl);
      const title = decodeHtmlEntities(m[2].replace(/^Play\s+/i, '').replace(/\s+sound$/i, ''));
      const slug = path.basename(rawAudio, path.extname(rawAudio));
      results.push({ source: 'myinstants', code: slug, title, audioUrl, pageUrl: '' });
      if (results.length >= 40) break;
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

  // Direct MyInstants instant page URL or slug
  const urlSlugMatch = q.match(/myinstants\.com\/(?:[a-z]{2}\/)?instant\/([^/?#]+)/i);
  if (urlSlugMatch) {
    const slug = urlSlugMatch[1];
    try {
      const html = await fetchText(`https://www.myinstants.com/en/instant/${encodeURIComponent(slug)}/`);
      const audioMatch = html.match(/(\/media\/sounds\/[^'"\s]+\.(?:mp3|wav|ogg))/i);
      const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
      if (audioMatch) {
        return [{
          source: 'myinstants',
          code: slug,
          title: decodeHtmlEntities(h1Match ? h1Match[1].replace(/<[^>]+>/g, '') : slug),
          audioUrl: `https://www.myinstants.com${audioMatch[1]}`,
          pageUrl: `https://www.myinstants.com/en/instant/${slug}/`
        }];
      }
    } catch (e) {}
  }

  let targetUrl = 'https://www.myinstants.com/tr/index/tr/';
  if (mode === 'trending_global') {
    targetUrl = 'https://www.myinstants.com/en/index/us/';
  } else if (mode === 'trending_tr' || !q) {
    targetUrl = 'https://www.myinstants.com/tr/index/tr/';
  } else {
    targetUrl = `https://www.myinstants.com/en/search/?name=${encodeURIComponent(q)}`;
  }

  const html = await fetchText(targetUrl);
  let items = parseMyInstantsHtml(html);

  // If slug-like query returned nothing, try direct instant page lookup
  if (items.length === 0 && q && /^[a-z0-9-]+$/i.test(q)) {
    try {
      const pHtml = await fetchText(`https://www.myinstants.com/en/instant/${encodeURIComponent(q)}/`);
      const audioMatch = pHtml.match(/(\/media\/sounds\/[^'"\s]+\.(?:mp3|wav|ogg))/i);
      const h1Match = pHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
      if (audioMatch) {
        items = [{
          source: 'myinstants',
          code: q,
          title: decodeHtmlEntities(h1Match ? h1Match[1].replace(/<[^>]+>/g, '') : q),
          audioUrl: `https://www.myinstants.com${audioMatch[1]}`,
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

  // Direct GIF/WEBP URL pasted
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

  // 1. GIPHY Official API (if API key set)
  if (giphyApiKey) {
    // Check if query looks like a GIPHY ID (alphanumeric, no spaces, length 10-24)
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

  // 2. Tenor v2 Official API (if API key set)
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

  // 3. Zero-API-Key Web Fallback (Tenor public web page parser)
  const slugQuery = (q || 'meme').toLowerCase().replace(/[^a-z0-9çğıöşü\s-]/gi, '').trim().replace(/\s+/g, '-') || 'meme';
  const webUrl = (!q || mode === 'trending')
    ? 'https://tenor.com/search/meme-gifs'
    : `https://tenor.com/search/${encodeURIComponent(slugQuery)}-gifs`;

  const html = await fetchText(webUrl);
  const items = [];
  const seen = new Set();

  // Extract media.tenor.com GIF URLs from embedded JSON / HTML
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

  // Fallback pattern for media.tenor.com/<id>/<slug>.gif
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
