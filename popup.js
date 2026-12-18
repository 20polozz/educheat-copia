const list = document.getElementById('list');
const sync = document.getElementById('sync');
const btnRefresh = document.getElementById('refresh');
const btnPng = document.getElementById('png');
const SITE = 'https://hockeyfantasy.eu/educheat';
const $ = (id) => document.getElementById(id);
let current = [];

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function whenText(item) {
  if (!item.due) return { text: 'Sense data', cls: '' };
  const end = EducliaParser.dueDate(item);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((new Date(end.getFullYear(), end.getMonth(), end.getDate()) - today) / 86400000);
  const [y, m, d] = item.due.split('-');
  const date = `${d}/${m}`;
  if (days < 0) return { text: `${date} · vençut`, cls: 'past' };
  if (days === 0) return { text: 'Avui', cls: 'urgent' };
  if (days === 1) return { text: 'Demà', cls: 'urgent' };
  return { text: `${date} · ${days} dies`, cls: days <= 3 ? 'urgent' : '' };
}

function render(state) {
  lastState = state || {};
  state = lastState;
  list.replaceChildren();
  current = state.items || [];

  // Sense compte: només la pantalla d'inici de sessió
  $('gate').hidden = !!state.authed;
  $('foot').hidden = !state.authed;
  $('acct').hidden = !state.authed;
  if (!state.authed) {
    tabs.style.display = 'none';
    sync.textContent = '';
    return;
  }
  $('acct-mail').textContent = (state.account && state.account.email) || '';

  if (state.loggedOut) {
    const box = el('div', 'empty', 'No tens la sessió iniciada a Educlia.');
    const a = el('a', 'btn', 'Obrir Educlia');
    a.href = 'https://educlia.com/student/dashboard';
    a.target = '_blank';
    a.style.display = 'block';
    a.style.marginTop = '10px';
    box.appendChild(a);
    list.appendChild(box);
  } else if (!current.length) {
    list.appendChild(el('div', 'empty', state.lastSync ? 'Cap exercici pendent 🎉' : 'Carregant…'));
  }

  renderTabs();
  const shown = current.filter((i) => activeTab === 'all' || subjectKey(i) === activeTab);
  const exams = shown.filter((i) => i.isExam);
  const tasks = shown.filter((i) => !i.isExam);
  if (current.length && exams.length) list.appendChild(el('div', 'section', `Exàmens (${exams.length})`));
  exams.forEach(renderItem);
  if (current.length && tasks.length) list.appendChild(el('div', 'section', `Tasques (${tasks.length})`));
  tasks.forEach(renderItem);

  sync.textContent = state.lastSync
    ? 'Actualitzat ' + new Date(state.lastSync).toLocaleTimeString('ca-ES', { hour: '2-digit', minute: '2-digit' })
    : '';
  if (state.lastError) sync.textContent = 'Error de connexió';
  if (state.failedSubjects && state.failedSubjects.length) {
    list.prepend(el('div', 'empty', 'No s\'ha pogut revisar: ' + state.failedSubjects.join(', ').replace(/ASIX_/g, '')));
  }
  btnPng.disabled = !current.length;
}

let activeTab = 'all';
let lastState = {};
const tabs = document.getElementById('tabs');

function subjectKey(i) {
  return (i.subjectCode || i.subjectName || '').replace('ASIX_', '');
}

function renderTabs() {
  tabs.replaceChildren();
  const keys = [...new Set(current.map(subjectKey))].sort();
  if (!keys.length) { tabs.style.display = 'none'; return; }
  tabs.style.display = '';
  if (activeTab !== 'all' && !keys.includes(activeTab)) activeTab = 'all';
  for (const k of ['all', ...keys]) {
    const n = k === 'all' ? current.length : current.filter((i) => subjectKey(i) === k).length;
    const b = el('button', k === activeTab ? 'on' : '', k === 'all' ? 'Totes' : k);
    b.appendChild(el('span', 'n', String(n)));
    b.onclick = () => { activeTab = k; render(lastState); };
    tabs.appendChild(b);
  }
}

function renderItem(item) {
  {
    const a = el('a', 'item' + (item.isExam ? ' exam' : ''));
    a.href = item.url;
    a.target = '_blank';
    const row = el('div', 'row');
    const title = el('div', 'title');
    if (item.isExam) title.appendChild(el('span', 'tag', 'EXAMEN'));
    title.appendChild(document.createTextNode(item.title));
    const w = whenText(item);
    row.append(title, el('div', 'when ' + w.cls, w.text));
    const meta = el('div', 'meta');
    if (item.subjectCode) meta.append(el('span', 'code', item.subjectCode.replace('ASIX_', '')), ' · ');
    meta.append((item.activityCode ? item.activityCode + ' · ' : '') + (item.activity || item.subjectName));
    a.append(row, meta);
    list.appendChild(a);
  }
}

btnRefresh.onclick = async () => {
  btnRefresh.disabled = true;
  btnRefresh.textContent = 'Actualitzant…';
  render(await chrome.runtime.sendMessage({ type: 'refresh' }));
  btnRefresh.disabled = false;
  btnRefresh.textContent = 'Actualitzar';
};

function openSite(path) {
  chrome.tabs.create({ url: `${SITE}/${path}` });
  window.close();
}
$('dash').onclick = () => openSite('dashboard');
$('login').onclick = () => openSite('compte?seguent=' + encodeURIComponent('/educheat/connectar'));
$('signup').onclick = () => openSite('compte?mode=registre&seguent=' + encodeURIComponent('/educheat/connectar'));
$('logout').onclick = async (e) => {
  e.preventDefault();
  render(await chrome.runtime.sendMessage({ type: 'logout' }));
};

btnPng.onclick = async () => {
  const canvas = drawCalendar(current);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `educlia-calendari-${new Date().toISOString().slice(0, 10)}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

chrome.runtime.sendMessage({ type: 'getState' }).then(render);
chrome.runtime.sendMessage({ type: 'refresh' }).then(render);
