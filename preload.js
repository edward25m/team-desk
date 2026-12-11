// Gives the Team Desk page a small, fixed set of file functions. The page
// itself never gets Node or Electron.
const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, ...args) {
  const r = await ipcRenderer.invoke(channel, ...args);
  if (r && r.__err) throw new Error(`${r.code}: ${r.message}`);
  return r ? r.v : undefined;
}

contextBridge.exposeInMainWorld('tdNative', {
  read: (p, enc) => call('fs:read', p, enc),
  write: (p, data, enc) => call('fs:write', p, data, enc),
  append: (p, data, enc) => call('fs:append', p, data, enc),
  readdir: (p) => call('fs:readdir', p),
  stat: (p) => call('fs:stat', p),
  exists: (p) => call('fs:exists', p),
  mkdir: (p, o) => call('fs:mkdir', p, o),
  rename: (a, b) => call('fs:rename', a, b),
  copy: (a, b) => call('fs:copy', a, b),
  show: (p) => call('shell:show', p),
  openPath: (p) => call('shell:open', p),
  saveFile: (name, bytes) => call('dl:save', name, bytes)
});

contextBridge.exposeInMainWorld('TD_APP', { version: ipcRenderer.sendSync('app:version') });
