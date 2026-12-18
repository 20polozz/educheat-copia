// Llegeix l'HTML del dashboard d'Educlia i en treu els exercicis pendents.
// Funciona tant al service worker (importScripts) com al content script.
(function (root) {
  function decode(s) {
    return (s || '')
      .replace(/<[^>]*>/g, '')
      .replace(/&#0?39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Mapa id d'assignatura -> codi (ASIX_M08...)
  function parseSubjects(html) {
    const map = {};
    const re = /<span class="text-sm font-bold">([^<]+)<\/span>[\s\S]*?showRankingModal\((\d+)\)/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      if (!map[m[2]]) map[m[2]] = decode(m[1]);
    }
    return map;
  }

  function parseDashboard(html) {
    const start = html.indexOf('id="pending-content"');
    if (start < 0) return null; // no és el dashboard (probablement sessió tancada)
    const end = html.indexOf('id="grades-content"', start);
    const section = html.slice(start, end > start ? end : undefined);
    const subjects = parseSubjects(html);

    // Cada exercici té una versió escriptori i una de mòbil; agafem només l'escriptori.
    const blocks = section.split('hidden sm:flex items-center justify-between w-full').slice(1);
    const items = [];
    const seen = new Set();

    for (const b of blocks) {
      const title = decode((b.match(/<p class="font-medium text-gray-900 truncate">([\s\S]*?)<\/p>/) || [])[1]);
      const context = decode((b.match(/<p class="text-sm text-gray-600 truncate">([\s\S]*?)<\/p>/) || [])[1]);
      const date = b.match(/(\d{2})\/(\d{2})\/(\d{4})/);
      const link = b.match(/href="(https:\/\/educlia\.com\/student\/subjects\/(\d+)\/activities\/(\d+)\/exercises\/(\d+))"/);
      if (!title || !date || !link) continue;

      const id = link[5] || link[4];
      if (seen.has(id)) continue;
      seen.add(id);

      const sep = context.indexOf(' - ');
      const subjectName = sep > 0 ? context.slice(0, sep) : context;
      const activity = sep > 0 ? context.slice(sep + 3) : '';

      items.push({
        id: link[4],
        title,
        subjectId: link[2],
        subjectCode: subjects[link[2]] || '',
        subjectName,
        activity,
        due: `${date[3]}-${date[2]}-${date[1]}`, // YYYY-MM-DD
        url: link[1],
        isExam: /examen/i.test(title)
      });
    }

    items.sort((a, b) => a.due.localeCompare(b.due));
    return { items };
  }

  // Pàgina d'una assignatura (/student/subjects/{id}/activities):
  // retorna les activitats (AEA). Només les obertes són enllaços; les tancades no tenen URL.
  function parseSubjectPage(html, subjectId) {
    const start = html.indexOf('Activitats d&#039;Aprenentatge');
    if (start < 0) return null;
    const section = html.slice(start);
    const re = /<h3 class="text-lg font-bold text-gray-900 truncate flex-shrink-0">([^<]*)<\/h3>[\s\S]*?<h3[^>]*>\s*([\s\S]*?)\s*<\/h3>\s*<div class="ml-2 flex-shrink-0">\s*<i class="([^"]*)"/g;
    const matches = [...section.matchAll(re)];
    const activities = [];
    matches.forEach((m, idx) => {
      const before = section.slice(Math.max(0, m.index - 1500), m.index);
      const links = [...before.matchAll(/<a href="(https:\/\/educlia\.com\/student\/subjects\/\d+\/activities\/(\d+))"/g)];
      const last = links[links.length - 1];
      // l'enllaç ha de ser el de la targeta actual (no el d'una targeta anterior)
      const linkOk = last && !before.slice(before.lastIndexOf(last[0])).includes('</a>');
      // Tot el que hi ha fins a la següent targeta pertany a aquesta activitat
      const card = section.slice(m.index, idx + 1 < matches.length ? matches[idx + 1].index : undefined);
      const ex = card.match(/>\s*(\d+)\s*<\/div>\s*<div class="text-xs text-gray-500">exercicis/);
      activities.push({
        code: decode(m[1]),
        title: decode(m[2]),
        open: /play-circle/.test(m[3]),
        id: linkOk ? last[2] : null,
        url: linkOk ? last[1] : null,
        exerciseCount: ex ? Number(ex[1]) : null,
        exercises: parseExercises(card),
        subjectId: String(subjectId || '')
      });
    });
    return { activities };
  }

  // Llista "Notes Exercicis de l'activitat" dins d'una targeta d'activitat
  function parseExercises(card) {
    const i = card.indexOf('Notes Exercicis');
    if (i < 0) return [];
    const blocks = card.slice(i).split('<div class="bg-gray-50 rounded-lg p-3">').slice(1);
    const out = [];
    for (const b of blocks) {
      const name = decode((b.match(/<span class="font-medium text-gray-800 text-sm truncate">([\s\S]*?)<\/span>/) || [])[1]);
      if (!name) continue;
      // Part abans de "Resultats d'Aprenentatge": hi ha les etiquetes i la nota
      const head = b.split('Resultats d&#039;Aprenentatge')[0];
      const text = decode(head.replace(/<span class="font-medium text-gray-800 text-sm truncate">[\s\S]*?<\/span>/, ''));
      const grade = text.match(/(?:^|\s)(\d{1,2}(?:[.,]\d{1,2})?)(?:\s|$)/);
      let status = 'unknown';
      if (/Sense lliurar/i.test(text)) status = 'pending';
      else if (grade) status = 'graded';
      else if (/Lliurat/i.test(text)) status = 'submitted';
      out.push({
        name,
        status,
        grade: grade ? Number(grade[1].replace(',', '.')) : null,
        reviewPending: /Pendent d'avaluació/i.test(text),
        isExam: /examen/i.test(name)
      });
    }
    return out;
  }

  // Combina el dashboard (dates i enllaços) amb les pàgines d'assignatura (llista completa)
  function norm(s) {
    return (s || '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
  }
  function exCode(s) {
    return (norm(s).match(/^([a-z]?\d+(?:\.\d+)*)/) || [])[1] || norm(s);
  }

  function mergeAll(dashboardItems, subjects) {
    // subjects: [{ id, code, name, activities: [...] }]
    const dash = dashboardItems || [];
    const used = new Set();
    const items = [];

    for (const s of subjects) {
      for (const a of s.activities || []) {
        for (const e of a.exercises || []) {
          if (e.status !== 'pending') continue;
          const match =
            dash.find((d) => !used.has(d.id) && d.subjectId === s.id && norm(d.title) === norm(e.name)) ||
            dash.find((d) => !used.has(d.id) && d.subjectId === s.id &&
              norm(d.activity) === norm(a.title) && exCode(d.title) === exCode(e.name));
          if (match) used.add(match.id);
          items.push({
            id: match ? match.id : `${s.id}-${a.id || a.code}-${exCode(e.name)}`,
            title: e.name,
            subjectId: s.id,
            subjectCode: s.code || (match && match.subjectCode) || '',
            subjectName: s.name || (match && match.subjectName) || '',
            activity: a.title,
            activityCode: a.code,
            due: match ? match.due : null,
            url: match ? match.url : a.url || `https://educlia.com/student/subjects/${s.id}/activities`,
            isExam: e.isExam
          });
        }
      }
    }
    // Pendents del dashboard que no hem trobat a cap assignatura (per si de cas)
    for (const d of dash) if (!used.has(d.id)) items.push(d);

    items.sort((x, y) => {
      if (x.due && y.due) return x.due.localeCompare(y.due);
      if (x.due) return -1;
      if (y.due) return 1;
      return (x.subjectCode + x.title).localeCompare(y.subjectCode + y.title);
    });
    return items;
  }

  function parseSubjectList(html) {
    // Assignatures del dashboard: id, codi i nom
    const out = [];
    const re = /<span class="text-sm font-bold">([^<]+)<\/span>[\s\S]*?showRankingModal\((\d+)\)[\s\S]*?<h3 class="text-lg font-semibold text-gray-900 mb-2">([^<]*)<\/h3>/g;
    let m;
    while ((m = re.exec(html)) !== null) {
      if (!out.some((s) => s.id === m[2])) out.push({ id: m[2], code: decode(m[1]), name: decode(m[3]) });
    }
    return out;
  }

  // Data de lliurament: el dashboard només dona el dia, suposem 23:59.
  function dueDate(item) {
    if (!item.due) return null;
    const [y, m, d] = item.due.split('-').map(Number);
    return new Date(y, m - 1, d, 23, 59, 0);
  }

  root.EducliaParser = { parseDashboard, parseSubjectPage, parseSubjectList, mergeAll, dueDate };
  if (typeof module !== 'undefined') module.exports = root.EducliaParser;
})(typeof self !== 'undefined' ? self : this);
