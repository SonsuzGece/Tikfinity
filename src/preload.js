const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tikgift', {
  // Studio APIs
  getInitialState: () => ipcRenderer.invoke('get-initial-state'),
  saveConfig: (cfg) => ipcRenderer.invoke('save-config', cfg),
  toggleEditMode: (forced) => ipcRenderer.invoke('toggle-edit-mode', forced),
  toggleOverlayVisible: (forced) => ipcRenderer.invoke('toggle-overlay-visible', forced),
  stopAllMedia: () => ipcRenderer.invoke('stop-all-media'),
  connectEuler: (payload) => ipcRenderer.invoke('connect-euler', payload),
  disconnectEuler: () => ipcRenderer.invoke('disconnect-euler'),
  pickMedia: (kind) => ipcRenderer.invoke('pick-media', kind),
  testSlot: (payload) => ipcRenderer.invoke('test-slot', payload),
  testMediaOnly: (payload) => ipcRenderer.invoke('test-media-only', payload),
  simulateEulerGift: (payload) => ipcRenderer.invoke('simulate-euler-gift', payload),
  loadPreset: () => ipcRenderer.invoke('load-preset'),
  exportConfig: () => ipcRenderer.invoke('export-config'),
  importConfig: () => ipcRenderer.invoke('import-config'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  // Studio listeners
  onEulerStatus: (cb) => ipcRenderer.on('euler-status', (_e, data) => cb(data)),
  onGiftLog: (cb) => ipcRenderer.on('gift-log', (_e, data) => cb(data)),
  onConfigUpdated: (cb) => ipcRenderer.on('config-updated', (_e, data) => cb(data)),
  onEditModeChanged: (cb) => ipcRenderer.on('edit-mode-changed', (_e, val) => cb(val)),
  onSlotSelectedFromOverlay: (cb) => ipcRenderer.on('slot-selected-from-overlay', (_e, id) => cb(id)),

  // Overlay APIs
  onOverlayEvent: (cb) => ipcRenderer.on('overlay-event', (_e, payload) => cb(payload)),
  updateSlotPos: (slotId, x, y) => ipcRenderer.send('overlay-update-slot-pos', { slotId, x, y }),
  updateVideoBox: (box) => ipcRenderer.send('overlay-update-video-box', box),
  selectSlotFromOverlay: (slotId) => ipcRenderer.send('overlay-select-slot', slotId),
  exitEditMode: () => ipcRenderer.send('overlay-exit-edit-mode')
});
