const { app, BrowserWindow, ipcMain, dialog, globalShortcut, screen, Tray, Menu, nativeImage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const WebSocket = require('ws');
const {
  FIXED_EULER_KEY,
  EULER_WS_URL,
  EULER_CLOSE_MSG,
  GIFT_CATALOG,
  getMinecraftPreset,
  getDefaultConfig,
  matchGiftSlot
} = require('./gifts');

// Improve transparent overlay rendering on Windows
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const gotLock = app.requestSingleInstanceLock();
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
        slots: Array.isArray(parsed.slots) ? parsed.slots : defaults.slots
      };
      if (!merged.eulerApiKey) merged.eulerApiKey = FIXED_EULER_KEY;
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
          const overlayHtmlPath = path.join(__dirname, 'overlay.html');
          serveFileWithRange(req, res, overlayHtmlPath);
          return;
        }

        if (pathname === '/api/state') {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ config, editMode, catalog: GIFT_CATALOG, port }));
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
            config,
            editMode: false, // external browser sources (OBS/LIVE Studio) stay clean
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
  notifyStudio('config-updated', config);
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
      config,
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
    width: 1280,
    height: 820,
    minWidth: 1020,
    minHeight: 680,
    title: 'TikGift Overlay Studio',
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

  studioWin.on('close', (e) => {
    if (!isQuitting && tray) {
      e.preventDefault();
      studioWin.hide();
    }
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
      { label: 'Ses & Video Durdur (F10)', click: () => broadcastToOverlays({ type: 'stopMedia' }) },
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

  // Combo deduplication: only process delta when same groupId streaks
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
  const apiKey = String(rawApiKey || config.eulerApiKey || FIXED_EULER_KEY).trim();

  if (!clean) {
    setEulerStatus('error', 'Lütfen canlı yayındaki yayıncının kullanıcı adını girin.');
    return;
  }
  if (!apiKey) {
    setEulerStatus('error', 'Önce geçerli bir Euler API anahtarı gerekli.');
    return;
  }

  manualDisconnect = false;
  config.streamerUsername = clean;
  config.eulerApiKey = apiKey;
  saveConfigToDisk();
  notifyStudio('config-updated', config);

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
        if (!manualDisconnect) connectEuler(clean, apiKey);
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
      config,
      catalog: GIFT_CATALOG,
      fixedEulerKey: FIXED_EULER_KEY,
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
    config = {
      ...config,
      ...nextConfig,
      videoBox: { ...config.videoBox, ...(nextConfig.videoBox || {}) }
    };
    saveConfigToDisk();
    if (prevDisplay !== config.displayId) {
      applyOverlayDisplayBounds();
    }
    if (prevVisible !== config.overlayVisible) {
      setOverlayVisible(config.overlayVisible);
    }
    broadcastToOverlays({ type: 'config', config });
    return { ok: true, config };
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
      icon: [{ name: 'Görsel İkonlar', extensions: ['png', 'webp', 'gif', 'jpg', 'jpeg'] }]
    };
    const res = await dialog.showOpenDialog(studioWin, {
      title: kind === 'audio' ? 'Ses Dosyası Seç' : kind === 'video' ? 'Video Dosyası Seç' : 'Özel Hediye İkonu Seç',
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
    return { fileName: uniqueName, originalName: origName };
  });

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
    broadcastToOverlays({ type: 'config', config });
    return config;
  });

  ipcMain.handle('export-config', async () => {
    const res = await dialog.showSaveDialog(studioWin, {
      title: 'Ayarları Dışa Aktar',
      defaultPath: 'tikgift-overlay-yedek.json',
      filters: [{ name: 'JSON Yedek Dosyası', extensions: ['json'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false };
    fs.writeFileSync(res.filePath, JSON.stringify(config, null, 2), 'utf8');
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
        slots: Array.isArray(parsed.slots) ? parsed.slots : config.slots
      };
      if (!config.eulerApiKey) config.eulerApiKey = FIXED_EULER_KEY;
      saveConfigToDisk();
      broadcastToOverlays({ type: 'config', config });
      return { ok: true, config };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('open-external', (_ev, url) => {
    if (typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'))) {
      shell.openExternal(url);
    }
  });

  // Overlay drag/resize sync back to main + studio
  ipcMain.on('overlay-update-slot-pos', (_ev, { slotId, x, y }) => {
    const slot = (config.slots || []).find(s => s.id === slotId);
    if (!slot) return;
    slot.x = Math.round(x * 100) / 100;
    slot.y = Math.round(y * 100) / 100;
    saveConfigToDisk();
    broadcastToOverlays({ type: 'config', config });
    notifyStudio('config-updated', config);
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
    broadcastToOverlays({ type: 'config', config });
    notifyStudio('config-updated', config);
  });

  ipcMain.on('overlay-select-slot', (_ev, slotId) => {
    notifyStudio('slot-selected-from-overlay', slotId);
  });

  ipcMain.on('overlay-exit-edit-mode', () => {
    editMode = false;
    applyOverlayInteractionState();
  });
}

app.on('second-instance', () => {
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
