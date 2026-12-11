// Runs before the Team Desk page in the desktop app. It answers the page's
// claude.use(...) calls the way the Claude version does, but with records
// saved as files in Documents\team desk\data on this PC.
(function () {
  const N = window.tdNative;
  if (!N) return;
  const DIR = '~/Documents/team desk/data';
  const file = (p) => DIR + '/' + String(p).replace(/\//g, '__') + '.json';

  const db = {
    doc(p) {
      return {
        async get() {
          let text;
          try { text = await N.read(file(p), 'utf8'); }
          catch (e) { if (/^ENOENT/.test(e.message)) return { exists: false, data: () => undefined }; throw e; }
          const d = JSON.parse(text);
          return { exists: true, data: () => d };
        },
        async set(obj) {
          const f = file(p);
          await N.mkdir(DIR, { recursive: true });
          await N.write(f + '.tmp', JSON.stringify(obj), 'utf8');
          await N.rename(f + '.tmp', f);
        }
      };
    }
  };

  const downloads = {
    async save({ filename, data }) {
      const bytes = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : (typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data));
      const r = await N.saveFile(filename, bytes);
      if (r === 'cancelled') { const e = new Error('cancelled'); e.code = 'declined'; throw e; }
    }
  };

  const ALL = { 'full-access': 'granted', overlay: 'unavailable', shortcuts: 'unavailable', notifications: 'unavailable', 'menu-bar': 'unavailable' };
  const desktop = {
    install: { state: async () => 'unavailable', request: async () => 'unavailable' },
    permissions: { state: async (n) => (n ? ALL[n] || 'unavailable' : { ...ALL }), request: async () => ({ ...ALL }), manage: async () => {} },
    fs: {
      readFile: (p, enc) => N.read(p, enc),
      writeFile: (p, d, enc) => N.write(p, d, enc),
      appendFile: (p, d, enc) => N.append(p, d, enc),
      readdir: (p) => N.readdir(p),
      stat: (p) => N.stat(p),
      exists: (p) => N.exists(p),
      mkdir: (p, o) => N.mkdir(p, o),
      rename: (a, b) => N.rename(a, b),
      copyFile: (a, b) => N.copy(a, b)
    },
    shell: { showItemInFolder: (p) => N.show(p), openPath: (p) => N.openPath(p) },
    app: { dock: { setIcon: async () => ({ written: false }) } }
  };

  const caps = { db, downloads, desktop };
  window.claude = Object.freeze({ use: async (name) => caps[name] || null });
})();
