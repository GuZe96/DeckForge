const { contextBridge, ipcRenderer, webUtils } = require('electron');

const handlers = {};
ipcRenderer.on('emit', (_e, ch, data) => (handlers[ch] || []).forEach((f) => f(data)));

// "Error invoking remote method 'x': Error: message" → "message"
const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a).catch((e) => { throw new Error(e.message.replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, '')); });

contextBridge.exposeInMainWorld('deck', {
  init: call('init'),
  saveConfig: call('cfg:save'),
  applySettings: call('settings:apply'),
  runKey: call('key:run'),
  pickFile: call('dialog:pick'),
  importFile: call('file:import'),
  listSounds: call('sounds:list'),
  deleteSound: call('sounds:delete'),
  resetConfig: call('cfg:reset'),
  listApps: call('apps:list'),
  ytStatus: call('yt:status'),
  ytInstall: call('yt:install'),
  ytImport: call('yt:import'),
  iconFile: call('icon:file'),
  iconApp: call('icon:app'),
  statsStart: call('stats:start'),
  statsStop: call('stats:stop'),
  displays: call('win:displays'),
  fullscreen: call('win:fullscreen'),
  popup: call('popup'),
  ruleTest: call('rules:test'),
  usageReport: call('usage:report'),
  usageEdit: call('usage:edit'),
  usageClear: call('usage:clear'),
  spotifyStart: call('spotify:start'),
  spotifyCmd: call('spotify:cmd'),
  miniToggle: call('mini:toggle'),
  miniClose: call('mini:close'),
  miniState: call('mini:state'),
  backupList: call('backup:list'),
  backupRestore: call('backup:restore'),
  ytUpdate: call('yt:update'),
  openData: call('data:open'),
  obsTest: call('obs:test'),
  openUpdate: call('update:open'),
  restart: call('app:restart'),
  applyLang: call('lang:apply'),
  exportProfile: call('profile:export'),
  importProfile: call('profile:import'),
  pathFor: (file) => webUtils.getPathForFile(file),
  on: (ch, fn) => { (handlers[ch] = handlers[ch] || []).push(fn); },
});
