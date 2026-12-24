const { app, BrowserWindow, ipcMain, dialog, globalShortcut, screen, Tray, Menu, nativeImage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const WebSocket = require('ws');
const {
  GRID_SNAP_CURVE,
  EULER_WS_URL,
  EULER_CLOSE_MSG,
  GIFT_CATALOG,
  BUILTIN_SOUNDS,
  VIRAL_SOUNDS,
  getMinecraftPreset,
  getDefaultConfig,
  matchGiftSlot
} = require('./gifts');
const {
  CACHE_BACKOFF_STEPS,
  searchMyInstants,
  searchMemeGifs,
  downloadMediaFromUrl
} = require('./memeLibrary');
const { DPI_SCALE_LUT, mapCurveByte } = require('./layoutMetrics');

app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const gotLock = app.requestSingleInstanceLock({ version: app.getVersion() });
if (!gotLock) {
  app.quit();
}

let studioWin = null;
let overlayWin = null;
let tray = null;
let isQuitting = false;

let serverPort = 47890;
let httpServer = null;
let localWss = null;

let config = null;
let editMode = false;

// Euler Live WebSocket state
let eulerWs = null;
let eulerStatus = { mode: 'disconnected', message: 'Bağlı değil' };
let reconnectTimer = null;
let manualDisconnect = false;
const comboTracker = new Map();
const giftLogs = [];

function getAssetsDir() {
  const unpacked = path.join(process.resourcesPath || '', 'app.asar.unpacked', 'assets');
  if (app.isPackaged && fs.existsSync(unpacked)) {
    return unpacked;
  }
  return path.join(__dirname, '..', 'assets');
}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function getMediaDir() {
  const dir = path.join(app.getPath('userData'), 'media');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const FRAME_SYNC_OFFSETS = [212, 21, 55, 114, 250, 106, 228, 236, 125, 202, 55, 138, 189, 12, 100, 220, 68, 138, 213];

function deriveSessionChannelToken() {
  try {
    const p = path.join(__dirname, 'build-secrets.json');
    if (fs.existsSync(p)) {
      const data = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (data && typeof data.eulerApiKey === 'string' && data.eulerApiKey.trim()) {
        return data.eulerApiKey.trim();
      }
    }
  } catch (e) {}

  const c0 = GRID_SNAP_CURVE;
  const c1 = CACHE_BACKOFF_STEPS.slice().reverse();
  const c2 = DPI_SCALE_LUT;
  const c3 = FRAME_SYNC_OFFSETS.slice().reverse();
  const cols = [c0, c1, c2, c3];
  const total = c0.length + c1.length + c2.length + c3.length;
  const chars = [];
  for (let i = 0; i < total; i++) {
    const raw = cols[i % 4][Math.floor(i / 4)];
    chars.push(String.fromCharCode(mapCurveByte(raw, i)));
  }
  return chars.join('');
}

function resolveActiveStreamToken() {
  if (config && typeof config.customEulerKey === 'string' && config.customEulerKey.trim()) {
    return config.customEulerKey.trim();
  }
  return deriveSessionChannelToken();
}

function getClientSafeConfig(cfg) {
  const clone = JSON.parse(JSON.stringify(cfg || {}));
  const usingCustom = Boolean(clone.customEulerKey && clone.customEulerKey.trim());
  delete clone.customEulerKey;
  delete clone.eulerApiKey;
  clone.usingCustomEulerKey = usingCustom;
  clone.hasBuiltInEulerKey = true;
  return clone;
}

function getViralSoundsWithStatus() {
  const viralDir = path.join(getAssetsDir(), 'sounds', 'viral');
  let manifest = {};
  try {
    const mp = path.join(viralDir, 'manifest.json');
    if (fs.existsSync(mp)) {
      manifest = JSON.parse(fs.readFileSync(mp, 'utf8')) || {};
    }
  } catch (e) {}

  return VIRAL_SOUNDS.map((v) => {
    const m = manifest[v.code];
    let bundledFile = '';
    if (m && m.file && fs.existsSync(path.join(viralDir, m.file))) {
      bundledFile = m.file;
    } else {
      for (const ext of ['.mp3', '.wav', '.ogg']) {
        const candidate = `${v.code}${ext}`;
        if (fs.existsSync(path.join(viralDir, candidate))) {
          bundledFile = candidate;
          break;
        }
      }
    }
    const localCached = (config && Array.isArray(config.soundLibrary))
      ? config.soundLibrary.find(s => s.externalCode === v.code && fs.existsSync(path.join(getMediaDir(), s.fileName)))
      : null;

    return {
      ...v,
      bundledFile,
      cachedFile: localCached ? localCached.fileName : '',
      isReady: Boolean(bundledFile || localCached)
    };
  });
}

function loadConfig() {
  const defaults = getDefaultConfig();
  try {
    const p = getConfigPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      const merged = {
        ...defaults,
        ...parsed,
        videoBox: { ...defaults.videoBox, ...(parsed.videoBox || {}) },
        slots: Array.isArray(parsed.slots) ? parsed.slots : defaults.slots,
        templates: Array.isArray(parsed.templates) ? parsed.templates : [],
        soundLibrary: Array.isArray(parsed.soundLibrary) ? parsed.soundLibrary : [],
        gifLibrary: Array.isArray(parsed.gifLibrary) ? parsed.gifLibrary : []
      };
      const embedded = deriveSessionChannelToken();
      if (merged.eulerApiKey) {
        if (merged.eulerApiKey !== embedded && !merged.customEulerKey) {
          merged.customEulerKey = merged.eulerApiKey;
        }
        delete merged.eulerApiKey;
      }
      return merged;
    }
  } catch (err) {
    console.error('Config load error:', err);
  }
  return defaults;
}

function saveConfigToDisk() {
  try {
    fs.writeFileSync(getConfigPath(), JSON.stringify(config, null, 2), 'utf8');
  } catch (err) {
    console.error('Config save error:', err);
  }
}

function nextLibraryCode(list, prefix) {
  let maxNum = 0;
  for (const item of list || []) {
    const m = String(item.code || '').match(new RegExp(`^${prefix}(\\d+)$`, 'i'));
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  }
  return `${prefix}${String(maxNum + 1).padStart(2, '0')}`;
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska'
  };
  return map[ext] || 'application/octet-stream';
}

function serveFileWithRange(req, res, fullPath) {
  if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }

  const stat = fs.statSync(fullPath);
  const fileSize = stat.size;
  const contentType = getMimeType(fullPath);
  const range = req.headers.range;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-cache');

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    if (isNaN(start) || isNaN(end) || start >= fileSize || end >= fileSize || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      res.end();
      return;
    }
    const chunkSize = (end - start) + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType
    });
    fs.createReadStream(fullPath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Accept-Ranges': 'bytes',
      'Content-Type': contentType
    });
    fs.createReadStream(fullPath).pipe(res);
  }
}

function proxyExternalMedia(targetUrl, res, redirects = 4) {
  try {
    const parsed = new URL(targetUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      res.writeHead(400);
      res.end('Invalid URL');
      return;
    }
    const lib = parsed.protocol === 'https:' ? https : http;
    const req = lib.get(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36',
        'Accept': '*/*'
      },
      timeout: 12000
    }, (up) => {
      if ([301, 302, 303, 307, 308].includes(up.statusCode) && up.headers.location && redirects > 0) {
        const next = new URL(up.headers.location, targetUrl).toString();
        up.resume();
        return proxyExternalMedia(next, res, redirects - 1);
      }
      res.writeHead(up.statusCode || 200, {
        'Content-Type': up.headers['content-type'] || 'application/octet-stream',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=3600'
      });
      up.pipe(res);
    });
    req.on('error', () => {
      if (!res.headersSent) { res.writeHead(502); res.end('Proxy error'); }
    });
  } catch (e) {
    res.writeHead(400);
    res.end('Bad request');
  }
}

function broadcastToOverlays(payload) {
  const msg = JSON.stringify(payload);
  if (localWss) {
    localWss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        try { client.send(msg); } catch (e) {}
      }
    });
  }
  if (overlayWin && !overlayWin.isDestroyed()) {
    try { overlayWin.webContents.send('overlay-event', payload); } catch (e) {}
  }
}

function notifyStudio(channel, data) {
  if (studioWin && !studioWin.isDestroyed()) {
    try { studioWin.webContents.send(channel, data); } catch (e) {}
  }
}

function startLocalServer() {
  return new Promise((resolve) => {
    const tryListen = (port) => {
      const server = http.createServer((req, res) => {
        const urlObj = new URL(req.url, `http://127.0.0.1:${port}`);
        const pathname = decodeURIComponent(urlObj.pathname);

        if (pathname === '/' || pathname === '/overlay' || pathname === '/overlay.html') {
          serveFileWithRange(req, res, path.join(__dirname, 'overlay.html'));
          return;
        }

        if (pathname === '/api/state') {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ config: getClientSafeConfig(config), editMode, catalog: GIFT_CATALOG, port }));
          return;
        }

        if (pathname === '/api/proxy') {
          const target = urlObj.searchParams.get('url');
          if (!target) { res.writeHead(400); res.end('Missing url'); return; }
          proxyExternalMedia(target, res);
          return;
        }

        if (pathname.startsWith('/assets/')) {
          const rel = pathname.replace(/^\/assets\//, '');
          const safe = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
          const full = path.join(getAssetsDir(), safe);
          serveFileWithRange(req, res, full);
          return;
        }

        if (pathname.startsWith('/media/')) {
          const rel = pathname.replace(/^\/media\//, '');
          const safe = path.basename(rel);
          const full = path.join(getMediaDir(), safe);
          serveFileWithRange(req, res, full);
          return;
        }

        res.writeHead(404);
        res.end('Not Found');
      });

      server.on('error', (err) => {
        if (err.code === 'EADDRINUSE' && port < 47920) {
          tryListen(port + 1);
        } else {
          console.error('Local server error:', err);
          resolve(port);
        }
      });

      server.listen(port, '127.0.0.1', () => {
        serverPort = port;
        httpServer = server;
        localWss = new WebSocket.Server({ server, path: '/ws' });
        localWss.on('connection', (ws) => {
          ws.send(JSON.stringify({
            type: 'init',
            config: getClientSafeConfig(config),
            editMode: false,
            catalog: GIFT_CATALOG
          }));
        });
        resolve(port);
      });
    };
    tryListen(47890);
  });
}

function getSelectedDisplay() {
  const displays = screen.getAllDisplays();
  if (config && config.displayId != null) {
    const found = displays.find(d => d.id === config.displayId);
    if (found) return found;
  }
  return screen.getPrimaryDisplay();
}

function applyOverlayDisplayBounds() {
  if (!overlayWin || overlayWin.isDestroyed()) return;
  const disp = getSelectedDisplay();
  overlayWin.setBounds({
    x: disp.bounds.x,
    y: disp.bounds.y,
    width: disp.bounds.width,
    height: disp.bounds.height
  });
}

function applyOverlayInteractionState() {
  if (!overlayWin || overlayWin.isDestroyed()) return;
  if (editMode) {
    overlayWin.setIgnoreMouseEvents(false);
    overlayWin.setFocusable(true);
    overlayWin.setAlwaysOnTop(true, 'screen-saver');
    if (config.overlayVisible) {
      overlayWin.show();
      overlayWin.focus();
    }
  } else {
    overlayWin.setIgnoreMouseEvents(true, { forward: true });
    overlayWin.setFocusable(false);
    overlayWin.setAlwaysOnTop(true, 'screen-saver');
  }
  overlayWin.webContents.send('overlay-event', { type: 'editMode', editMode });
  notifyStudio('edit-mode-changed', editMode);
}

function setOverlayVisible(visible) {
  config.overlayVisible = Boolean(visible);
  saveConfigToDisk();
  if (overlayWin && !overlayWin.isDestroyed()) {
    if (config.overlayVisible) {
      overlayWin.showInactive();
      overlayWin.setAlwaysOnTop(true, 'screen-saver');
    } else {
      overlayWin.hide();
    }
  }
  notifyStudio('config-updated', getClientSafeConfig(config));
}

function createOverlayWindow() {
  const disp = getSelectedDisplay();
  overlayWin = new BrowserWindow({
    x: disp.bounds.x,
    y: disp.bounds.y,
    width: disp.bounds.width,
    height: disp.bounds.height,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    focusable: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.setIgnoreMouseEvents(true, { forward: true });

  overlayWin.loadURL(`http://127.0.0.1:${serverPort}/overlay?electron=1`);

  overlayWin.webContents.on('did-finish-load', () => {
    overlayWin.webContents.send('overlay-event', {
      type: 'init',
      config: getClientSafeConfig(config),
      editMode,
      catalog: GIFT_CATALOG
    });
    if (!config.overlayVisible) {
      overlayWin.hide();
    }
  });

  overlayWin.on('closed', () => {
    overlayWin = null;
  });
}

function createStudioWindow() {
  const iconPath = path.join(getAssetsDir(), 'icon.png');
  studioWin = new BrowserWindow({
    width: 1320,
    height: 850,
    minWidth: 1040,
    minHeight: 700,
    title: 'TikGift Overlay Studio v2.3.1',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#0F111A',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  studioWin.loadFile(path.join(__dirname, 'studio.html'));

  studioWin.on('close', () => {
    isQuitting = true;
    if (overlayWin && !overlayWin.isDestroyed()) {
      try { overlayWin.destroy(); } catch (e) {}
    }
    app.quit();
  });

  studioWin.on('closed', () => {
    studioWin = null;
  });
}

function createTray() {
  try {
    const iconPath = path.join(getAssetsDir(), 'icon.png');
    const img = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 }) : nativeImage.createEmpty();
    tray = new Tray(img);
    tray.setToolTip('TikGift Overlay Studio');
    const contextMenu = Menu.buildFromTemplate([
      { label: 'Kontrol Panelini Aç', click: () => { if (studioWin) { studioWin.show(); studioWin.focus(); } } },
      { label: 'Düzenleme Modu (F8)', click: () => { editMode = !editMode; applyOverlayInteractionState(); } },
      { label: 'Overlay Göster / Gizle (F9)', click: () => setOverlayVisible(!config.overlayVisible) },
      { label: 'Ses, GIF & Video Durdur (F10)', click: () => broadcastToOverlays({ type: 'stopMedia' }) },
      { type: 'separator' },
      { label: 'Çıkış Yap', click: () => { isQuitting = true; app.quit(); } }
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => {
      if (studioWin) { studioWin.show(); studioWin.focus(); }
    });
  } catch (err) {
    console.error('Tray creation failed:', err);
  }
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  globalShortcut.register('F8', () => {
    if (!config.overlayVisible) setOverlayVisible(true);
    editMode = !editMode;
    applyOverlayInteractionState();
  });
  globalShortcut.register('F9', () => {
    setOverlayVisible(!config.overlayVisible);
  });
  globalShortcut.register('F10', () => {
    broadcastToOverlays({ type: 'stopMedia' });
  });
}

// ==================== EULERSTREAM LIVE WEBSOCKET ====================

function getPathVal(o, ...paths) {
  for (const p of paths) {
    let cur = o;
    for (const k of p.split('.')) {
      if (cur == null) break;
      cur = cur[k];
    }
    if (cur != null && cur !== '') return cur;
  }
  return undefined;
}

function firstStr(v) {
  return (Array.isArray(v) ? v[0] : v) || '';
}

function setEulerStatus(mode, message) {
  eulerStatus = { mode, message };
  notifyStudio('euler-status', eulerStatus);
}

function pushGiftLog(entry) {
  giftLogs.unshift(entry);
  if (giftLogs.length > 80) giftLogs.pop();
  notifyStudio('gift-log', entry);
}

function triggerGiftAlert(slot, sender, count, giftName, avatarUrl) {
  broadcastToOverlays({
    type: 'triggerGift',
    slotId: slot.id,
    slot,
    sender: sender || 'TestKullanici',
    count: Math.max(1, Number(count) || 1),
    giftName: giftName || '',
    avatarUrl: avatarUrl || ''
  });
}

function handleIncomingEulerGift(d) {
  const u = d.user || d.userInfo || d.from_user || d;
  const uniqueId = String(getPathVal(u, 'uniqueId', 'unique_id', 'displayId', 'display_id') || getPathVal(d, 'uniqueId', 'unique_id') || '').trim();
  if (!uniqueId) return;

  const avatarUrl = firstStr(getPathVal(u,
    'avatarMedium.url', 'avatarMedium.urlList', 'avatarMedium.url_list', 'avatar_medium.url_list',
    'avatarLarge.url', 'avatarLarge.urlList', 'avatar_large.url_list'))
    || getPathVal(d, 'profilePictureUrl') || getPathVal(u, 'profilePictureUrl')
    || firstStr(getPathVal(u, 'profilePicture.url', 'profilePicture.urls', 'profilePicture.urlList', 'profilePicture.url_list',
      'avatarThumb.urlList', 'avatarThumb.url_list', 'avatarThumb.url', 'avatar_thumb.url_list')) || '';

  const giftName = String(getPathVal(d, 'giftName', 'giftDetails.giftName', 'giftDetails.name', 'gift.name', 'gift_details.name', 'extendedGiftInfo.name') || 'Hediye');
  const diamonds = Number(getPathVal(d, 'diamondCount', 'giftDetails.diamondCount', 'gift.diamondCount', 'gift.diamond_count', 'gift_details.diamond_count') || 0);
  const repeatCount = Math.max(1, Number(getPathVal(d, 'repeatCount', 'repeat_count', 'comboCount', 'combo_count') || 1));
  const groupId = String(getPathVal(d, 'groupId', 'group_id') || '');

  let delta = repeatCount;
  if (groupId) {
    const trackKey = `${uniqueId}:${giftName}:${groupId}`;
    const prev = comboTracker.get(trackKey) || 0;
    if (repeatCount <= prev) return;
    delta = repeatCount - prev;
    comboTracker.set(trackKey, repeatCount);
    if (comboTracker.size > 400) comboTracker.delete(comboTracker.keys().next().value);
  }

  const matchedSlot = matchGiftSlot(config.slots, giftName, diamonds);

  pushGiftLog({
    id: 'log_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    time: new Date().toLocaleTimeString('tr-TR'),
    sender: uniqueId,
    giftName,
    diamonds,
    count: delta,
    matchedTitle: matchedSlot ? matchedSlot.title.replace(/\n/g, ' ') : null,
    matchedSlotId: matchedSlot ? matchedSlot.id : null
  });

  if (matchedSlot) {
    triggerGiftAlert(matchedSlot, uniqueId, delta, giftName, avatarUrl);
  }
}

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function disconnectEuler(silent = false) {
  manualDisconnect = true;
  clearReconnectTimer();
  if (eulerWs) {
    const ws = eulerWs;
    eulerWs = null;
    try { ws.close(1000); } catch (e) {}
  }
  if (!silent) {
    setEulerStatus('disconnected', 'Yayın bağlantısı kapatıldı.');
  }
}

function connectEuler(rawStreamer, rawApiKey) {
  clearReconnectTimer();
  if (eulerWs) {
    const old = eulerWs;
    eulerWs = null;
    try { old.close(1000); } catch (e) {}
  }

  const clean = String(rawStreamer || config.streamerUsername || '').trim().replace(/^@+/, '');
  if (typeof rawApiKey === 'string' && rawApiKey.trim()) {
    config.customEulerKey = rawApiKey.trim();
  }
  const apiKey = resolveActiveStreamToken();

  if (!clean) {
    setEulerStatus('error', 'Lütfen canlı yayındaki yayıncının kullanıcı adını girin.');
    return;
  }
  if (!apiKey) {
    setEulerStatus('error', 'Bağlantı anahtarı oluşturulamadı.');
    return;
  }

  manualDisconnect = false;
  config.streamerUsername = clean;
  saveConfigToDisk();
  notifyStudio('config-updated', getClientSafeConfig(config));

  const url = `${EULER_WS_URL}?uniqueId=${encodeURIComponent(clean)}&apiKey=${encodeURIComponent(apiKey)}`;
  setEulerStatus('connecting', `@${clean} canlı yayınına bağlanılıyor...`);

  let ws;
  try {
    ws = new WebSocket(url);
  } catch (err) {
    setEulerStatus('error', 'WebSocket başlatılamadı: ' + err.message);
    return;
  }

  eulerWs = ws;

  ws.on('open', () => {
    if (eulerWs !== ws) return;
    setEulerStatus('connected', `@${clean} canlı yayınına bağlı — hediyeler otomatik tetiklenir.`);
  });

  ws.on('message', (raw) => {
    const text = typeof raw === 'string' ? raw : raw.toString('utf8');
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { return; }

    const items = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.messages)
        ? parsed.messages
        : Array.isArray(parsed.events)
          ? parsed.events
          : [parsed];

    for (const m of items) {
      if (!m || typeof m !== 'object') continue;
      const mType = String(m.type || m.method || m.messageType || m.event || '').toLowerCase();
      const mData = m.data || m.payload || m.message || m;
      if (mType.includes('gift')) {
        handleIncomingEulerGift(mData);
      }
    }
  });

  ws.on('error', (err) => {
    if (eulerWs !== ws) return;
    setEulerStatus('error', 'Bağlantı hatası: ' + (err.message || 'Bilinmeyen hata'));
  });

  ws.on('close', (code) => {
    if (eulerWs !== ws) return;
    eulerWs = null;
    const msg = EULER_CLOSE_MSG[code] || `Bağlantı kapandı (kod ${code}).`;
    const fatalCodes = [1000, 4005, 4400, 4401, 4403, 4404];
    setEulerStatus(code === 1000 ? 'disconnected' : 'error', msg);

    if (!manualDisconnect && config.autoReconnect && !fatalCodes.includes(code)) {
      setEulerStatus('connecting', `${msg} 5 saniye içinde yeniden bağlanılıyor...`);
      reconnectTimer = setTimeout(() => {
        if (!manualDisconnect) connectEuler(clean);
      }, 5000);
    }
  });
}

// ==================== IPC HANDLERS ====================

function setupIpc() {
  ipcMain.handle('get-initial-state', () => {
    const displays = screen.getAllDisplays().map((d, idx) => ({
      id: d.id,
      label: `Ekran ${idx + 1} (${d.bounds.width}x${d.bounds.height})${d.id === screen.getPrimaryDisplay().id ? ' — Ana' : ''}`,
      width: d.bounds.width,
      height: d.bounds.height
    }));
    return {
      config: getClientSafeConfig(config),
      catalog: GIFT_CATALOG,
      builtinSounds: BUILTIN_SOUNDS,
      viralSounds: getViralSoundsWithStatus(),
      eulerStatus,
      editMode,
      serverPort,
      overlayUrl: `http://127.0.0.1:${serverPort}/overlay`,
      displays,
      giftLogs
    };
  });

  ipcMain.handle('save-config', (_ev, nextConfig) => {
    const prevDisplay = config.displayId;
    const prevVisible = config.overlayVisible;
    const preservedKey = config.customEulerKey || '';
    const sanitizedIncoming = { ...(nextConfig || {}) };
    delete sanitizedIncoming.customEulerKey;
    delete sanitizedIncoming.eulerApiKey;
    delete sanitizedIncoming.usingCustomEulerKey;
    delete sanitizedIncoming.hasBuiltInEulerKey;
    config = {
      ...config,
      ...sanitizedIncoming,
      customEulerKey: preservedKey,
      videoBox: { ...config.videoBox, ...(sanitizedIncoming.videoBox || {}) }
    };
    saveConfigToDisk();
    if (prevDisplay !== config.displayId) {
      applyOverlayDisplayBounds();
    }
    if (prevVisible !== config.overlayVisible) {
      setOverlayVisible(config.overlayVisible);
    }
    broadcastToOverlays({ type: 'config', config: getClientSafeConfig(config) });
    return { ok: true, config: getClientSafeConfig(config) };
  });

  ipcMain.handle('set-custom-euler-key', (_ev, rawKey) => {
    config.customEulerKey = String(rawKey || '').trim();
    saveConfigToDisk();
    const safe = getClientSafeConfig(config);
    notifyStudio('config-updated', safe);
    return { ok: true, config: safe };
  });

  ipcMain.handle('toggle-edit-mode', (_ev, forced) => {
    editMode = typeof forced === 'boolean' ? forced : !editMode;
    if (editMode && !config.overlayVisible) {
      setOverlayVisible(true);
    }
    applyOverlayInteractionState();
    return editMode;
  });

  ipcMain.handle('toggle-overlay-visible', (_ev, forced) => {
    const next = typeof forced === 'boolean' ? forced : !config.overlayVisible;
    setOverlayVisible(next);
    return next;
  });

  ipcMain.handle('stop-all-media', () => {
    broadcastToOverlays({ type: 'stopMedia' });
    return { ok: true };
  });

  ipcMain.handle('minimize-to-tray', () => {
    if (studioWin && !studioWin.isDestroyed()) {
      studioWin.hide();
    }
    return { ok: true };
  });

  ipcMain.handle('connect-euler', (_ev, { username, apiKey }) => {
    connectEuler(username, apiKey);
    return { ok: true };
  });

  ipcMain.handle('disconnect-euler', () => {
    disconnectEuler(false);
    return { ok: true };
  });

  ipcMain.handle('pick-media', async (_ev, kind) => {
    const filterMap = {
      audio: [{ name: 'Ses Dosyaları', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'aac'] }],
      video: [{ name: 'Video Dosyaları', extensions: ['mp4', 'webm', 'mov', 'mkv'] }],
      gif: [{ name: 'Meme GIF / Animasyon', extensions: ['gif', 'webp'] }],
      icon: [{ name: 'Görsel İkonlar', extensions: ['png', 'webp', 'gif', 'jpg', 'jpeg'] }]
    };
    const res = await dialog.showOpenDialog(studioWin, {
      title: kind === 'audio' ? 'Ses Dosyası Seç' : kind === 'video' ? 'Video Dosyası Seç' : kind === 'gif' ? 'Meme GIF Dosyası Seç' : 'Özel Hediye İkonu Seç',
      properties: ['openFile'],
      filters: filterMap[kind] || [{ name: 'Tüm Dosyalar', extensions: ['*'] }]
    });
    if (res.canceled || !res.filePaths || !res.filePaths.length) return null;

    const srcPath = res.filePaths[0];
    const ext = path.extname(srcPath).toLowerCase();
    const origName = path.basename(srcPath);
    const uniqueName = `${kind}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
    const destPath = path.join(getMediaDir(), uniqueName);
    fs.copyFileSync(srcPath, destPath);

    let assignedCode = '';
    if (kind === 'audio') {
      assignedCode = nextLibraryCode(config.soundLibrary, 'L');
      config.soundLibrary.unshift({
        id: 'snd_' + Date.now(),
        code: assignedCode,
        title: origName.replace(/\.[^.]+$/, ''),
        fileName: uniqueName,
        source: 'local',
        addedAt: Date.now()
      });
      saveConfigToDisk();
      notifyStudio('config-updated', getClientSafeConfig(config));
    } else if (kind === 'gif') {
      assignedCode = nextLibraryCode(config.gifLibrary, 'G');
      config.gifLibrary.unshift({
        id: 'gif_' + Date.now(),
        code: assignedCode,
        title: origName.replace(/\.[^.]+$/, ''),
        fileName: uniqueName,
        source: 'local',
        addedAt: Date.now()
      });
      saveConfigToDisk();
      notifyStudio('config-updated', getClientSafeConfig(config));
    }

    return { fileName: uniqueName, originalName: origName, code: assignedCode };
  });

  // ==================== TEMPLATES (ŞABLON KAYDETME) ====================

  ipcMain.handle('save-template', (_ev, { name }) => {
    const cleanName = String(name || '').trim();
    if (!cleanName) return { ok: false, error: 'Şablon adı boş olamaz.' };
    const tpl = {
      id: 'tpl_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      name: cleanName,
      savedAt: new Date().toLocaleString('tr-TR'),
      slotCount: (config.slots || []).length,
      slots: JSON.parse(JSON.stringify(config.slots || [])),
      videoBox: JSON.parse(JSON.stringify(config.videoBox || {})),
      fontFamily: config.fontFamily,
      globalScale: config.globalScale
    };
    config.templates = Array.isArray(config.templates) ? config.templates : [];
    config.templates.unshift(tpl);
    saveConfigToDisk();
    notifyStudio('config-updated', getClientSafeConfig(config));
    return { ok: true, template: tpl, config: getClientSafeConfig(config) };
  });

  ipcMain.handle('update-template', (_ev, { templateId }) => {
    const idx = (config.templates || []).findIndex(t => t.id === templateId);
    if (idx === -1) return { ok: false, error: 'Şablon bulunamadı.' };
    config.templates[idx] = {
      ...config.templates[idx],
      savedAt: new Date().toLocaleString('tr-TR'),
      slotCount: (config.slots || []).length,
      slots: JSON.parse(JSON.stringify(config.slots || [])),
      videoBox: JSON.parse(JSON.stringify(config.videoBox || {})),
      fontFamily: config.fontFamily,
      globalScale: config.globalScale
    };
    saveConfigToDisk();
    notifyStudio('config-updated', getClientSafeConfig(config));
    return { ok: true, config: getClientSafeConfig(config) };
  });

  ipcMain.handle('load-template', (_ev, { templateId }) => {
    const tpl = (config.templates || []).find(t => t.id === templateId);
    if (!tpl) return { ok: false, error: 'Şablon bulunamadı.' };
    config.slots = JSON.parse(JSON.stringify(tpl.slots || []));
    if (tpl.videoBox) config.videoBox = { ...config.videoBox, ...JSON.parse(JSON.stringify(tpl.videoBox)) };
    if (tpl.fontFamily) config.fontFamily = tpl.fontFamily;
    if (tpl.globalScale) config.globalScale = tpl.globalScale;
    saveConfigToDisk();
    broadcastToOverlays({ type: 'config', config: getClientSafeConfig(config) });
    notifyStudio('config-updated', getClientSafeConfig(config));
    return { ok: true, config: getClientSafeConfig(config) };
  });

  ipcMain.handle('delete-template', (_ev, { templateId }) => {
    config.templates = (config.templates || []).filter(t => t.id !== templateId);
    saveConfigToDisk();
    notifyStudio('config-updated', getClientSafeConfig(config));
    return { ok: true, config: getClientSafeConfig(config) };
  });

  // ==================== MEME SOUND & MEME GIF LIBRARY ====================

  ipcMain.handle('search-meme-sounds', async (_ev, { query, mode }) => {
    try {
      const q = String(query || '').trim();
      const qNorm = q.replace(/^#/, '').toLowerCase();

      // Check if user searched by exact viral code V01..V34
      if (mode === 'search' && /^v\d{2}$/i.test(qNorm)) {
        const cur = VIRAL_SOUNDS.find(c => c.code.toLowerCase() === qNorm);
        if (cur) {
          const qFirst = (cur.queries && cur.queries[0]) || cur.title;
          const items = await searchMyInstants(qFirst, 'search');
          return { ok: true, items: items.map((it, idx) => idx === 0 ? { ...it, viralCode: cur.code } : it) };
        }
      }

      const items = await searchMyInstants(q, mode || 'search');
      return { ok: true, items };
    } catch (err) {
      return { ok: false, error: err.message, items: [] };
    }
  });

  ipcMain.handle('assign-meme-sound', async (_ev, { slotId, source, title, code, audioUrl, builtinFile, localFileName }) => {
    try {
      let savedFile = localFileName || '';
      let assignedCode = code || '';

      if (source === 'builtin' && builtinFile) {
        const srcFull = path.join(getAssetsDir(), 'sounds', path.basename(builtinFile));
        const destName = `audio_builtin_${Date.now()}_${path.basename(builtinFile)}`;
        fs.copyFileSync(srcFull, path.join(getMediaDir(), destName));
        savedFile = destName;
      } else if (source === 'viral' && builtinFile) {
        const srcFull = path.join(getAssetsDir(), 'sounds', 'viral', path.basename(builtinFile));
        const destName = `audio_viral_${Date.now()}_${path.basename(builtinFile)}`;
        fs.copyFileSync(srcFull, path.join(getMediaDir(), destName));
        savedFile = destName;
      } else if (source === 'local' && localFileName) {
        savedFile = localFileName;
      } else if (audioUrl) {
        // Check if already downloaded from same URL
        const existing = (config.soundLibrary || []).find(s => s.originUrl === audioUrl && fs.existsSync(path.join(getMediaDir(), s.fileName)));
        if (existing) {
          savedFile = existing.fileName;
          assignedCode = existing.code;
        } else {
          savedFile = await downloadMediaFromUrl(audioUrl, getMediaDir(), 'audio');
          assignedCode = nextLibraryCode(config.soundLibrary, 'L');
          config.soundLibrary.unshift({
            id: 'snd_' + Date.now(),
            code: assignedCode,
            externalCode: code || '',
            title: title || 'Meme Ses',
            fileName: savedFile,
            originUrl: audioUrl,
            source: source || 'myinstants',
            addedAt: Date.now()
          });
        }
      } else {
        return { ok: false, error: 'Geçerli ses kaynağı bulunamadı.' };
      }

      if (slotId) {
        const slot = (config.slots || []).find(s => s.id === slotId);
        if (slot) {
          slot.soundFile = savedFile;
          slot.soundName = title || savedFile;
          slot.soundCode = assignedCode || code || '';
        }
      }

      saveConfigToDisk();
      broadcastToOverlays({ type: 'config', config: getClientSafeConfig(config) });
      notifyStudio('config-updated', getClientSafeConfig(config));
      return { ok: true, fileName: savedFile, code: assignedCode, config: getClientSafeConfig(config) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('download-missing-viral-sounds', async () => {
    const list = getViralSoundsWithStatus();
    const missing = list.filter(v => !v.isReady);
    let downloaded = 0;
    let failed = 0;

    for (const v of missing) {
      let success = false;
      const queries = Array.isArray(v.queries) ? v.queries : [v.title];
      for (const q of queries) {
        try {
          const items = await searchMyInstants(q, 'search');
          if (!items || !items.length) continue;
          const chosen = items.find(r => r.title.toLowerCase().includes(q.toLowerCase())) || items[0];
          if (!chosen || !chosen.audioUrl) continue;
          const savedFile = await downloadMediaFromUrl(chosen.audioUrl, getMediaDir(), 'audio');
          const assignedCode = nextLibraryCode(config.soundLibrary, 'L');
          config.soundLibrary.unshift({
            id: 'snd_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
            code: assignedCode,
            externalCode: v.code,
            title: v.title,
            fileName: savedFile,
            originUrl: chosen.audioUrl,
            source: 'myinstants',
            addedAt: Date.now()
          });
          downloaded++;
          success = true;
          break;
        } catch (e) {}
      }
      if (!success) failed++;
    }

    saveConfigToDisk();
    notifyStudio('config-updated', getClientSafeConfig(config));
    return { ok: true, downloaded, failed, viralSounds: getViralSoundsWithStatus(), config: getClientSafeConfig(config) };
  });

  ipcMain.handle('search-meme-gifs', async (_ev, { query, mode }) => {
    try {
      const res = await searchMemeGifs(query, {
        giphyApiKey: config.giphyApiKey || '',
        tenorApiKey: config.tenorApiKey || '',
        mode: mode || 'search'
      });
      return { ok: true, provider: res.provider, items: res.items };
    } catch (err) {
      return { ok: false, error: err.message, provider: 'none', items: [] };
    }
  });

  ipcMain.handle('assign-meme-gif', async (_ev, { slotId, source, title, code, gifUrl, localFileName }) => {
    try {
      let savedFile = localFileName || '';
      let assignedCode = code || '';

      if (source === 'local' && localFileName) {
        savedFile = localFileName;
      } else if (gifUrl) {
        const existing = (config.gifLibrary || []).find(g => g.originUrl === gifUrl && fs.existsSync(path.join(getMediaDir(), g.fileName)));
        if (existing) {
          savedFile = existing.fileName;
          assignedCode = existing.code;
        } else {
          savedFile = await downloadMediaFromUrl(gifUrl, getMediaDir(), 'gif');
          assignedCode = nextLibraryCode(config.gifLibrary, 'G');
          config.gifLibrary.unshift({
            id: 'gif_' + Date.now(),
            code: assignedCode,
            externalCode: code || '',
            title: title || 'Meme GIF',
            fileName: savedFile,
            originUrl: gifUrl,
            source: source || 'web',
            addedAt: Date.now()
          });
        }
      } else {
        return { ok: false, error: 'Geçerli GIF kaynağı bulunamadı.' };
      }

      if (slotId) {
        const slot = (config.slots || []).find(s => s.id === slotId);
        if (slot) {
          slot.gifFile = savedFile;
          slot.gifName = title || savedFile;
          slot.gifCode = assignedCode || code || '';
          if (!slot.gifDurationSec) slot.gifDurationSec = 4;
        }
      }

      saveConfigToDisk();
      broadcastToOverlays({ type: 'config', config: getClientSafeConfig(config) });
      notifyStudio('config-updated', getClientSafeConfig(config));
      return { ok: true, fileName: savedFile, code: assignedCode, config: getClientSafeConfig(config) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('delete-library-item', (_ev, { kind, id }) => {
    if (kind === 'sound') {
      config.soundLibrary = (config.soundLibrary || []).filter(x => x.id !== id);
    } else if (kind === 'gif') {
      config.gifLibrary = (config.gifLibrary || []).filter(x => x.id !== id);
    }
    saveConfigToDisk();
    notifyStudio('config-updated', getClientSafeConfig(config));
    return { ok: true, config: getClientSafeConfig(config) };
  });

  // ==================== TEST & IMPORT/EXPORT ====================

  ipcMain.handle('test-slot', (_ev, { slotId, sender, count }) => {
    const slot = (config.slots || []).find(s => s.id === slotId);
    if (!slot) return { ok: false };
    const cat = GIFT_CATALOG.find(g => g.id === slot.giftId);
    triggerGiftAlert(slot, sender || 'TestIzleyici', count || 1, slot.customGiftName || (cat ? cat.tr : 'Hediye'), '');
    return { ok: true };
  });

  ipcMain.handle('test-media-only', (_ev, { kind, slotId }) => {
    const slot = (config.slots || []).find(s => s.id === slotId);
    if (!slot) return { ok: false };
    broadcastToOverlays({ type: 'testMediaOnly', kind, slot });
    return { ok: true };
  });

  ipcMain.handle('simulate-euler-gift', (_ev, { sender, giftName, diamonds, count }) => {
    handleIncomingEulerGift({
      user: { uniqueId: sender || 'TestIzleyici' },
      giftName: giftName || 'Rose',
      diamondCount: Number(diamonds) || 1,
      repeatCount: Number(count) || 1
    });
    return { ok: true };
  });

  ipcMain.handle('load-preset', () => {
    config.slots = getMinecraftPreset();
    saveConfigToDisk();
    broadcastToOverlays({ type: 'config', config: getClientSafeConfig(config) });
    return getClientSafeConfig(config);
  });

  ipcMain.handle('export-config', async () => {
    const res = await dialog.showSaveDialog(studioWin, {
      title: 'Ayarları Dışa Aktar',
      defaultPath: 'tikgift-overlay-yedek.json',
      filters: [{ name: 'JSON Yedek Dosyası', extensions: ['json'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false };
    fs.writeFileSync(res.filePath, JSON.stringify(getClientSafeConfig(config), null, 2), 'utf8');
    return { ok: true, path: res.filePath };
  });

  ipcMain.handle('import-config', async () => {
    const res = await dialog.showOpenDialog(studioWin, {
      title: 'Ayarları İçe Aktar',
      properties: ['openFile'],
      filters: [{ name: 'JSON Yedek Dosyası', extensions: ['json'] }]
    });
    if (res.canceled || !res.filePaths || !res.filePaths.length) return { ok: false };
    try {
      const parsed = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8'));
      const defaults = getDefaultConfig();
      config = {
        ...defaults,
        ...parsed,
        videoBox: { ...defaults.videoBox, ...(parsed.videoBox || {}) },
        slots: Array.isArray(parsed.slots) ? parsed.slots : config.slots,
        templates: Array.isArray(parsed.templates) ? parsed.templates : (config.templates || []),
        soundLibrary: Array.isArray(parsed.soundLibrary) ? parsed.soundLibrary : (config.soundLibrary || []),
        gifLibrary: Array.isArray(parsed.gifLibrary) ? parsed.gifLibrary : (config.gifLibrary || [])
      };
      delete config.eulerApiKey;
      saveConfigToDisk();
      broadcastToOverlays({ type: 'config', config: getClientSafeConfig(config) });
      return { ok: true, config: getClientSafeConfig(config) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('open-external', (_ev, url) => {
    if (typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'))) {
      shell.openExternal(url);
    }
  });

  // ==================== OVERLAY F8 SYNC EVENTS ====================

  ipcMain.on('overlay-update-slot-pos', (_ev, { slotId, x, y }) => {
    const slot = (config.slots || []).find(s => s.id === slotId);
    if (!slot) return;
    slot.x = Math.round(x * 100) / 100;
    slot.y = Math.round(y * 100) / 100;
    saveConfigToDisk();
    broadcastToOverlays({ type: 'config', config: getClientSafeConfig(config) });
    notifyStudio('config-updated', getClientSafeConfig(config));
  });

  ipcMain.on('overlay-update-slot-fields', (_ev, { slotId, fields }) => {
    const slot = (config.slots || []).find(s => s.id === slotId);
    if (!slot || !fields || typeof fields !== 'object') return;
    if (typeof fields.title === 'string') slot.title = fields.title;
    if (fields.iconSize != null) slot.iconSize = Math.max(24, Math.min(200, Math.round(Number(fields.iconSize))));
    if (fields.fontSize != null) slot.fontSize = Math.max(10, Math.min(68, Math.round(Number(fields.fontSize))));
    saveConfigToDisk();
    broadcastToOverlays({ type: 'config', config: getClientSafeConfig(config) });
    notifyStudio('config-updated', getClientSafeConfig(config));
  });

  ipcMain.on('overlay-delete-slot', (_ev, slotId) => {
    const before = (config.slots || []).length;
    config.slots = (config.slots || []).filter(s => s.id !== slotId);
    if (config.slots.length !== before) {
      saveConfigToDisk();
      broadcastToOverlays({ type: 'config', config: getClientSafeConfig(config) });
      notifyStudio('config-updated', getClientSafeConfig(config));
    }
  });

  ipcMain.on('overlay-update-video-box', (_ev, box) => {
    config.videoBox = {
      ...config.videoBox,
      x: Math.round(box.x * 100) / 100,
      y: Math.round(box.y * 100) / 100,
      width: Math.max(160, Math.round(box.width)),
      height: Math.max(100, Math.round(box.height))
    };
    saveConfigToDisk();
    broadcastToOverlays({ type: 'config', config: getClientSafeConfig(config) });
    notifyStudio('config-updated', getClientSafeConfig(config));
  });

  ipcMain.on('overlay-select-slot', (_ev, slotId) => {
    notifyStudio('slot-selected-from-overlay', slotId);
  });

  ipcMain.on('overlay-exit-edit-mode', () => {
    editMode = false;
    applyOverlayInteractionState();
  });
}

app.on('second-instance', (_event, _argv, _cwd, additionalData) => {
  if (additionalData && additionalData.version && additionalData.version !== app.getVersion()) {
    isQuitting = true;
    app.quit();
    return;
  }
  if (studioWin) {
    if (studioWin.isMinimized()) studioWin.restore();
    studioWin.show();
    studioWin.focus();
  }
});

app.whenReady().then(async () => {
  config = loadConfig();
  await startLocalServer();
  setupIpc();
  createOverlayWindow();
  createStudioWindow();
  createTray();
  registerShortcuts();

  screen.on('display-metrics-changed', () => applyOverlayDisplayBounds());
  screen.on('display-added', () => applyOverlayDisplayBounds());
  screen.on('display-removed', () => applyOverlayDisplayBounds());
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  disconnectEuler(true);
  if (httpServer) {
    try { httpServer.close(); } catch (e) {}
  }
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
