// S'executa a hockeyfantasy.eu/educheat: avisa la web que l'extensió hi és
// i, a la pàgina de connexió, passa el token del compte a l'extensió.
(function () {
  document.documentElement.setAttribute('data-educheat-ext', chrome.runtime.getManifest().version);
  // Diagnòstic per a la targeta d'Isard del dashboard
  chrome.runtime.sendMessage({ type: 'getIsardDebug' }, (d) => {
    if (!chrome.runtime.lastError) document.documentElement.setAttribute('data-educheat-isard', JSON.stringify(d || {}));
  });
  const box = document.getElementById('ec-connect');
  if (!box) return;
  const token = box.getAttribute('data-token');
  chrome.runtime.sendMessage({ type: 'connectToken', token }, (r) => {
    if (chrome.runtime.lastError && !r) r = { ok: false, reason: chrome.runtime.lastError.message };
    if (r && !r.ok && r.reason) box.setAttribute('data-motiu', r.reason);
    box.setAttribute('data-estat', r && r.ok ? 'ok' : 'error');
  });
})();
