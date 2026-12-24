const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tikgift', {
  // Studio APIs
  getInitialState: () => ipcRenderer.invoke('get-initial-state'),
  saveConfig: (cfg) => ipcRenderer.invoke('save-config', cfg),
  toggleEditMode: (forced) => ipcRenderer.invoke('toggle-edit-mode', forced),
  toggleOverlayVisible: (forced) => ipcRenderer.invoke('toggle-overlay-visible', forced),
  stopAllMedia: () => ipcRenderer.invoke('stop-all-media'),
  minimizeToTray: () => ipcRenderer.invoke('minimize-to-tray'),
  connectEuler: (payload) => ipcRenderer.invoke('connect-euler', payload),
  disconnectEuler: () => ipcRenderer.invoke('disconnect-euler'),
  setCustomEulerKey: (key) => ipcRenderer.invoke('set-custom-euler-key', key),
  pickMedia: (kind) => ipcRenderer.invoke('pick-media', kind),
  testSlot: (payload) => ipcRenderer.invoke('test-slot', payload),
  testMediaOnly: (payload) => ipcRenderer.invoke('test-media-only', payload),
  simulateEulerGift: (payload) => ipcRenderer.invoke('simulate-euler-gift', payload),
  loadPreset: () => ipcRenderer.invoke('load-preset'),
  exportConfig: () => ipcRenderer.invoke('export-config'),
  importConfig: () => ipcRenderer.invoke('import-config'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  // Template APIs
  saveTemplate: (payload) => ipcRenderer.invoke('save-template', payload),
  updateTemplate: (payload) => ipcRenderer.invoke('update-template', payload),
  loadTemplate: (payload) => ipcRenderer.invoke('load-template', payload),
  deleteTemplate: (payload) => ipcRenderer.invoke('delete-template', payload),

  // Meme Sound & GIF Library APIs
  searchMemeSounds: (payload) => ipcRenderer.invoke('search-meme-sounds', payload),
  assignMemeSound: (payload) => ipcRenderer.invoke('assign-meme-sound', payload),
  downloadMissingViralSounds: () => ipcRenderer.invoke('download-missing-viral-sounds'),
  searchMemeGifs: (payload) => ipcRenderer.invoke('search-meme-gifs', payload),
  assignMemeGif: (payload) => ipcRenderer.invoke('assign-meme-gif', payload),
  deleteLibraryItem: (payload) => ipcRenderer.invoke('delete-library-item', payload),

  // Studio listeners
  onEulerStatus: (cb) => ipcRenderer.on('euler-status', (_e, data) => cb(data)),
  onGiftLog: (cb) => ipcRenderer.on('gift-log', (_e, data) => cb(data)),
  onConfigUpdated: (cb) => ipcRenderer.on('config-updated', (_e, data) => cb(data)),
  onEditModeChanged: (cb) => ipcRenderer.on('edit-mode-changed', (_e, val) => cb(val)),
  onSlotSelectedFromOverlay: (cb) => ipcRenderer.on('slot-selected-from-overlay', (_e, id) => cb(id)),

  // Overlay APIs
  onOverlayEvent: (cb) => ipcRenderer.on('overlay-event', (_e, payload) => cb(payload)),
  updateSlotPos: (slotId, x, y) => ipcRenderer.send('overlay-update-slot-pos', { slotId, x, y }),
  updateSlotFields: (slotId, fields) => ipcRenderer.send('overlay-update-slot-fields', { slotId, fields }),
  deleteSlotFromOverlay: (slotId) => ipcRenderer.send('overlay-delete-slot', slotId),
  updateVideoBox: (box) => ipcRenderer.send('overlay-update-video-box', box),
  selectSlotFromOverlay: (slotId) => ipcRenderer.send('overlay-select-slot', slotId),
  exitEditMode: () => ipcRenderer.send('overlay-exit-edit-mode')
});
