// S'executa dins de la pàgina d'IsardVDI (món MAIN) des de l'inici.
// Quan la mateixa web d'Isard demana la llista d'escriptoris, en copia la resposta
// i l'envia al content script de l'extensió. No llegeix ni toca cap token.
(function () {
  const PATH = '/api/v4/item/user/desktops';
  console.info('[Educlia Cheat] Escoltant la llista d\'escriptoris d\'Isard');
  const emit = (text) => {
    try {
      const list = JSON.parse(text);
      if (Array.isArray(list)) {
        console.info('[Educlia Cheat] Llista d\'escriptoris llegida:', list.length);
        window.postMessage({ __educheat: 'isard-desktops', list }, window.location.origin);
      }
    } catch (e) { /* no és JSON */ }
  };
  const isTarget = (url) => { try { return new URL(url, location.href).pathname.endsWith(PATH); } catch (e) { return false; } };

  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__ecTarget = isTarget(url);
    return open.apply(this, arguments);
  };
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function () {
    if (this.__ecTarget) {
      this.addEventListener('load', () => {
        if (this.status === 200) {
          if (this.responseType === '' || this.responseType === 'text') emit(this.responseText);
          else if (this.responseType === 'json') emit(JSON.stringify(this.response));
        }
      });
    }
    return send.apply(this, arguments);
  };

  const f = window.fetch;
  window.fetch = function (input) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const p = f.apply(this, arguments);
    if (isTarget(url)) p.then((r) => { if (r.ok) r.clone().text().then(emit).catch(() => {}); }).catch(() => {});
    return p;
  };
})();
