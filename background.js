importScripts('parser.js');

const DASHBOARD = 'https://educlia.com/student/dashboard';
const SITE = 'https://hockeyfantasy.eu/educheat';
const ISARD = 'https://elmeuescriptori.gestioeducativa.gencat.cat';
const DAY = 24 * 60 * 60 * 1000;

// Recordatoris: 3 dies abans, 1 dia abans i el mateix dia, sempre a les 9:00.
const REMINDERS = [
  { key: '3d', days: 3, label: 'Queden 3 dies' },
  { key: '1d', days: 1, label: 'És demà' },
  { key: '0d', days: 0, label: 'És avui' }
];

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('refresh', { periodInMinutes: 60 });
  chrome.alarms.create('check', { periodInMinutes: 15 });
  refresh();
});

chrome.runtime.onStartup.addListener(refresh);

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'refresh') refresh();
  if (a.name === 'check') checkReminders().then(updateBadge);
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === 'connectToken') {
    // Només acceptem tokens que vinguin de la nostra web
    const from = (sender && sender.url) || '';
    if (!from.startsWith(SITE + '/')) { reply({ ok: false, reason: 'origen' }); return; }
    connect(msg.token).then(reply);
    return true;
  } else if (msg.type === 'isardData') {
    const from = (sender && sender.url) || '';
    if (from.startsWith(ISARD + '/')) saveIsard(msg.desktops);
  } else if (msg.type === 'getIsardDebug') {
    chrome.storage.local.get('isardDebug').then((r) => reply(r.isardDebug || {}));
    return true;
  } else if (msg.type === 'logout') {
    logout().then(getState).then(reply);
    return true;
  } else if (msg.type === 'pageData') {
    // Has obert el dashboard: aprofitem per fer una revisió completa
    refresh();
  } else if (msg.type === 'refresh') {
    refresh().then(getState).then(reply);
    return true;
  } else if (msg.type === 'getState') {
    getState().then(reply);
    return true;
  }
});

chrome.notifications.onClicked.addListener(async (notifId) => {
  const { notifUrls = {} } = await chrome.storage.local.get('notifUrls');
  if (notifUrls[notifId]) chrome.tabs.create({ url: notifUrls[notifId] });
  chrome.notifications.clear(notifId);
});

async function getState() {
  const st = await chrome.storage.local.get(['items', 'lastSync', 'loggedOut', 'lastError', 'failedSubjects', 'authToken', 'account', 'desktops', 'desktopsAt', 'isardAllowed']);
  const authed = !!st.authToken;
  return {
    authed,
    account: authed ? st.account || null : null,
    items: authed ? st.items || [] : [],
    lastSync: authed ? st.lastSync : null,
    loggedOut: st.loggedOut,
    lastError: st.lastError,
    failedSubjects: st.failedSubjects,
    desktops: authed && st.isardAllowed !== false ? st.desktops || null : null,
    desktopsAt: authed ? st.desktopsAt || null : null
  };
}

/* ---------- Compte d'Educlia Cheat ---------- */

async function api(path, opts = {}) {
  const { authToken } = await chrome.storage.local.get('authToken');
  if (!authToken) return { status: 401 };
  const res = await fetch(`${SITE}/api?a=${path}`, {
    method: opts.method || 'GET',
    headers: { 'Authorization': `Bearer ${authToken}`, 'X-Educheat-Token': authToken, 'Content-Type': 'application/json' },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    cache: 'no-store'
  });
  let data = null;
  try { data = await res.json(); } catch (e) { /* res sense JSON */ }
  if (res.status === 401) await clearAccount();
  return { status: res.status, data };
}

async function connect(token) {
  if (!/^[a-f0-9]{64}$/.test(token || '')) return { ok: false, reason: 'token' };
  await chrome.storage.local.set({ authToken: token });
  try {
    const r = await api('me');
    if (r.status !== 200 || !r.data || !r.data.ok) {
      await clearAccount();
      return { ok: false, reason: `servidor ${r.status}` };
    }
    await chrome.storage.local.set({ account: { email: r.data.email } });
  } catch (e) {
    await clearAccount();
    return { ok: false, reason: 'xarxa: ' + String(e && e.message || e).slice(0, 80) };
  }
  refresh();
  return { ok: true };
}

async function logout() {
  try { await api('desconnectar', { method: 'POST' }); } catch (e) { /* sense connexió: igualment sortim */ }
  await clearAccount();
}

async function clearAccount() {
  await chrome.storage.local.remove(['authToken', 'account', 'items', 'lastSync', 'notified', 'failedSubjects', 'desktops', 'desktopsAt', 'isardAllowed']);
  await updateBadge();
}

async function pushToServer(body) {
  try {
    const r = await api('sync', { method: 'POST', body });
    if (body.isard) {
      const isard = r.data && r.data.isard;
      await chrome.storage.local.set({ isardDebug: { at: Date.now(), count: body.isard.length, server: r.status === 200 ? (isard ? 'desat' : 'Isard no connectat al dashboard') : 'error ' + r.status } });
    }
    // El servidor ens diu si l'usuari té IsardVDI connectat al dashboard
    if (r.status === 200 && r.data && typeof r.data.isard === 'boolean') {
      await chrome.storage.local.set({ isardAllowed: r.data.isard });
      if (!r.data.isard) await chrome.storage.local.remove(['desktops', 'desktopsAt']);
    }
  } catch (e) {
    if (body.isard) await chrome.storage.local.set({ isardDebug: { at: Date.now(), count: body.isard.length, server: 'sense connexió' } });
  }
}

async function saveIsard(list) {
  const { authToken } = await chrome.storage.local.get('authToken');
  if (!authToken || !Array.isArray(list)) return;
  const desktops = list.slice(0, 100).map((d) => ({
    id: String(d.id || '').slice(0, 64),
    name: String(d.name || '').slice(0, 120),
    status: String(d.status || '').slice(0, 30),
    description: String(d.description || '').slice(0, 200)
  }));
  // Primer ho enviem: si al dashboard Isard està desconnectat, el servidor no ho desa i ens ho diu
  await pushToServer({ isard: desktops });
  const { isardAllowed } = await chrome.storage.local.get('isardAllowed');
  if (isardAllowed !== false) await chrome.storage.local.set({ desktops, desktopsAt: Date.now() });
}

async function refresh() {
  // Sense compte no llegim res d'Educlia ni avisem de res
  const { authToken } = await chrome.storage.local.get('authToken');
  if (!authToken) {
    await updateBadge();
    return;
  }
  try {
    const res = await fetch(DASHBOARD, { credentials: 'include', cache: 'no-store' });
    const html = await res.text();
    const P = self.EducliaParser;
    const data = P.parseDashboard(html);
    if (!data) {
      await chrome.storage.local.set({ loggedOut: true, lastError: null });
    } else {
      // Revisa la pàgina de cada assignatura per tenir tots els exercicis, no només els 5 del dashboard
      const subjects = P.parseSubjectList(html);
      const failed = [];
      await Promise.all(subjects.map(async (s) => {
        try {
          const r = await fetch(`https://educlia.com/student/subjects/${s.id}/activities`, { credentials: 'include', cache: 'no-store' });
          const page = P.parseSubjectPage(await r.text(), s.id);
          s.activities = page ? page.activities : [];
          if (!page) failed.push(s.code);
        } catch (e) {
          s.activities = [];
          failed.push(s.code);
        }
      }));
      await saveItems(P.mergeAll(data.items, subjects), failed);
      return;
    }
  } catch (e) {
    await chrome.storage.local.set({ lastError: String(e) });
  }
  await updateBadge();
}

async function saveItems(items, failedSubjects = []) {
  const { authToken } = await chrome.storage.local.get('authToken');
  if (!authToken) return;
  await chrome.storage.local.set({ items, failedSubjects, lastSync: Date.now(), loggedOut: false, lastError: null });
  await checkReminders();
  await updateBadge();
  await pushToServer({ items });
}

function reminderTime(item, days) {
  const [y, m, d] = item.due.split('-').map(Number);
  return new Date(y, m - 1, d - days, 9, 0, 0).getTime();
}

async function checkReminders() {
  const { items = [], notified = {}, notifUrls = {}, authToken } =
    await chrome.storage.local.get(['items', 'notified', 'notifUrls', 'authToken']);
  if (!authToken) return; // sense compte, cap avís
  const now = Date.now();
  const ids = new Set(items.map((i) => i.id));

  for (const item of items) {
    if (!item.due) continue; // sense data: no hi ha recordatori possible
    const end = self.EducliaParser.dueDate(item).getTime();
    if (now > end) continue;

    // Només avisem del recordatori més recent que ja toca; els anteriors es marquen com a fets.
    const due = REMINDERS.filter((r) => now >= reminderTime(item, r.days));
    if (!due.length) continue;
    const latest = due[due.length - 1];
    const k = `${item.id}:${latest.key}`;
    if (!notified[k]) {
      const notifId = `educlia-${k}-${now}`;
      notifUrls[notifId] = item.url;
      chrome.notifications.create(notifId, {
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: `${item.isExam ? '🔴 EXAMEN · ' : ''}${latest.label}`,
        message: `${item.title}\n${item.subjectCode || item.subjectName}`,
        priority: 2
      });
    }
    for (const r of due) notified[`${item.id}:${r.key}`] = true;
  }

  // Neteja d'exercicis que ja no estan pendents
  for (const k of Object.keys(notified)) {
    if (!ids.has(k.split(':')[0])) delete notified[k];
  }
  const urlKeys = Object.keys(notifUrls);
  if (urlKeys.length > 50) for (const k of urlKeys.slice(0, urlKeys.length - 50)) delete notifUrls[k];

  await chrome.storage.local.set({ notified, notifUrls });
}

async function updateBadge() {
  const { items = [], loggedOut, authToken } = await chrome.storage.local.get(['items', 'loggedOut', 'authToken']);
  if (!authToken) {
    chrome.action.setBadgeText({ text: '' });
    return;
  }
  if (loggedOut) {
    chrome.action.setBadgeText({ text: '!' });
    chrome.action.setBadgeBackgroundColor({ color: '#6b7280' });
    return;
  }
  const now = Date.now();
  const soon = items.filter((i) => {
    if (!i.due) return false;
    const end = self.EducliaParser.dueDate(i).getTime();
    return end >= now && end - now <= 3 * DAY;
  }).length;
  chrome.action.setBadgeText({ text: soon ? String(soon) : '' });
  chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
}
