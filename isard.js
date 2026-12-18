// Content script a IsardVDI: rep la llista d'escriptoris que ha capturat isard-page.js
// (nom, estat i descripció) i la passa a l'extensió. Cap token surt d'Isard.
(function () {
  let last = '';
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__educheat !== 'isard-desktops') return;
    const desktops = (e.data.list || []).map((d) => ({
      id: String(d.id || ''),
      name: String(d.name || ''),
      status: String(d.status || ''),
      description: String(d.description || '')
    })).filter((d) => d.name);
    const sig = JSON.stringify(desktops);
    if (sig === last) return;
    last = sig;
    chrome.runtime.sendMessage({ type: 'isardData', desktops });
  });
})();
