// Dibuixa un calendari de 2 setmanes (dilluns-diumenge) amb els pendents, en un canvas.
// Els que no tenen data o ja han vençut van en una llista a sota.
function drawCalendar(items, now = new Date()) {
  const W = 1400, PAD = 40, HEAD = 120, CELL_H = 230, DAY_HEAD = 34;
  const COLW = (W - PAD * 2) / 7;
  const C = {
    bg: '#ffffff', ink: '#111827', muted: '#6b7280', line: '#e5e7eb', soft: '#f9fafb',
    red: '#dc2626', redSoft: '#fee2e2', today: '#fff7ed', blue: '#1d4ed8', blueSoft: '#dbeafe'
  };
  const font = (w, s) => `${w} ${s}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const key = (i) => (i.subjectCode || i.subjectName || '').replace('ASIX_', '');
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(today);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // dilluns
  const days = [];
  for (let i = 0; i < 14; i++) { const d = new Date(start); d.setDate(start.getDate() + i); days.push(d); }
  const inRange = new Set(days.map(ymd));
  const todayKey = ymd(today);

  const byDay = {};
  const other = [];
  for (const it of items) {
    if (it.due && inRange.has(it.due) && it.due >= todayKey) (byDay[it.due] = byDay[it.due] || []).push(it);
    else if (!it.due || it.due < todayKey || !inRange.has(it.due)) other.push(it);
  }
  other.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));

  const listRows = other.length;
  const LIST_H = listRows ? 60 + listRows * 34 : 0;
  const H = HEAD + DAY_HEAD + CELL_H * 2 + 16 + LIST_H + PAD;

  const cv = document.createElement('canvas');
  const scale = 2;
  cv.width = W * scale; cv.height = H * scale;
  const ctx = cv.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);

  const fit = (text, maxW) => {
    if (ctx.measureText(text).width <= maxW) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  };
  const round = (x, y, w, h, r, fill) => {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
  };

  // Capçalera
  ctx.fillStyle = C.red; ctx.beginPath(); ctx.arc(PAD + 9, 52, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.ink; ctx.font = font(800, 34); ctx.textBaseline = 'middle';
  ctx.fillText('Educlia Cheat · Calendari de pendents', PAD + 30, 52);
  ctx.fillStyle = C.muted; ctx.font = font(400, 18);
  const fmt = (d) => d.toLocaleDateString('ca-ES', { day: 'numeric', month: 'long' });
  const nEx = items.filter((i) => i.isExam).length;
  ctx.fillText(`${fmt(days[0])} – ${fmt(days[13])}  ·  ${items.length} pendents (${nEx} exàmens)  ·  generat ${now.toLocaleString('ca-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`, PAD, 92);

  // Noms dels dies
  const names = ['Dl', 'Dt', 'Dc', 'Dj', 'Dv', 'Ds', 'Dg'];
  ctx.font = font(700, 15); ctx.fillStyle = C.muted;
  names.forEach((n, i) => ctx.fillText(n.toUpperCase(), PAD + i * COLW + 12, HEAD + DAY_HEAD / 2));

  // Graella
  days.forEach((d, idx) => {
    const col = idx % 7, row = Math.floor(idx / 7);
    const x = PAD + col * COLW, y = HEAD + DAY_HEAD + row * CELL_H;
    const k = ymd(d);
    const past = k < todayKey;
    ctx.fillStyle = k === todayKey ? C.today : (col >= 5 ? C.soft : C.bg);
    ctx.fillRect(x, y, COLW, CELL_H);
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, COLW, CELL_H);

    ctx.font = font(k === todayKey ? 800 : 600, 18);
    ctx.fillStyle = past ? '#c0c4cc' : (k === todayKey ? C.red : C.ink);
    ctx.fillText(String(d.getDate()), x + 12, y + 22);
    if (k === todayKey) { ctx.font = font(700, 12); ctx.fillText('AVUI', x + 42, y + 23); }

    const list = (byDay[k] || []).sort((a, b) => Number(b.isExam) - Number(a.isExam));
    let cy = y + 44;
    const maxRows = 4;
    list.slice(0, maxRows).forEach((it) => {
      const bw = COLW - 16;
      round(x + 8, cy, bw, 40, 8, it.isExam ? C.redSoft : C.blueSoft);
      ctx.fillStyle = it.isExam ? C.red : C.blue;
      ctx.fillRect(x + 8, cy, 4, 40);
      ctx.font = font(800, 12); ctx.fillStyle = it.isExam ? C.red : C.blue;
      const tag = key(it) + (it.isExam ? ' · EXAMEN' : '');
      ctx.fillText(fit(tag, bw - 20), x + 18, cy + 12);
      ctx.font = font(600, 14); ctx.fillStyle = C.ink;
      ctx.fillText(fit(it.title, bw - 20), x + 18, cy + 29);
      cy += 46;
    });
    if (list.length > maxRows) {
      ctx.font = font(600, 13); ctx.fillStyle = C.muted;
      ctx.fillText(`+${list.length - maxRows} més`, x + 12, cy + 8);
    }
  });

  // Llista de la resta
  if (listRows) {
    let y = HEAD + DAY_HEAD + CELL_H * 2 + 40;
    ctx.font = font(800, 16); ctx.fillStyle = C.muted;
    ctx.fillText('SENSE DATA, VENÇUTS O MÉS ENDAVANT', PAD, y);
    y += 32;
    for (const it of other) {
      ctx.fillStyle = it.isExam ? C.red : C.blue;
      ctx.fillRect(PAD, y - 11, 4, 22);
      ctx.font = font(800, 14); ctx.fillStyle = it.isExam ? C.red : C.blue;
      ctx.fillText(key(it), PAD + 14, y);
      ctx.font = font(600, 16); ctx.fillStyle = C.ink;
      const label = (it.isExam ? 'EXAMEN · ' : '') + it.title + (it.activityCode ? `  (${it.activityCode})` : '');
      ctx.fillText(fit(label, W - PAD * 2 - 260), PAD + 70, y);
      ctx.font = font(600, 15); ctx.fillStyle = it.due && it.due < todayKey ? C.muted : C.ink;
      const [yy, mm, dd] = (it.due || '').split('-');
      const right = !it.due ? 'Sense data' : (it.due < todayKey ? `${dd}/${mm} · vençut` : `${dd}/${mm}/${yy}`);
      const rw = ctx.measureText(right).width;
      ctx.fillText(right, W - PAD - rw, y);
      y += 34;
    }
  }
  return cv;
}
if (typeof module !== 'undefined') module.exports = { drawCalendar };
