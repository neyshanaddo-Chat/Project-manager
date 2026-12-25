// Project Manager's data, and its connections to Calendar, My Life and Mini Me.
// Everything stays on this device. The other apps' data is in the same storage, so:
//  - never clear storage, and only ever write the four keys in KEYS
//  - re-read "cycle" and "events" right before every save, and change only our own part
//  - if one of them can't be read properly, leave it alone and say so
window.PM = (() => {
  const KEYS = { own: 'projects.v1', cycle: 'cycle', events: 'events', summary: 'projects.summary.v1' };

  // ---- Dates (local time, YYYY-MM-DD) ----
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parseIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(parseIso(s)) === s;
  const today = () => iso(new Date());
  const addDays = (s, n) => { const d = parseIso(s); d.setDate(d.getDate() + n); return iso(d); };
  const dayDiff = (a, b) => Math.round((parseIso(b) - parseIso(a)) / 864e5);

  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---- Storage ----
  // Returns { state: 'none' | 'ok' | 'bad', value }
  function read(key, valid) {
    let raw;
    try { raw = localStorage.getItem(key); } catch (_) { return { state: 'bad' }; }
    if (raw == null) return { state: 'none' };
    let value;
    try { value = JSON.parse(raw); } catch (_) { return { state: 'bad' }; }
    if (value === null) return { state: 'none' };
    return valid(value) ? { state: 'ok', value } : { state: 'bad' };
  }
  let saveFailed = false;
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (_) { saveFailed = true; return false; }
  }

  // ---- This app's own data ----
  // { v, projects: [{ id, title, why, target, status, start, ticks: { date: true }, notes: { date: text },
  //     steps: [{ id, text, mins, due, done }] }],     done = the date it was finished, or ''
  //   main: id of the 100-day project, or '',
  //   setup: true once the first-use question is answered,
  //   colour, view: 'weeks' | 'grid' | 'both',
  //   link: { shared, off, unshared: { date: true|false }, sent: { eventId: { title, date } }, old: [] } }
  const blank = () => ({ v: 1, projects: [], main: '', setup: false, colour: '#0f9d8a', view: 'weeks', link: {} });
  const readOwn = () => read(KEYS.own, (s) => isObj(s) && s.v === 1 && Array.isArray(s.projects)
    && s.projects.every((p) => isObj(p) && p.id && Array.isArray(p.steps)));
  function tidy(s) {
    s = Object.assign(blank(), s);
    s.link = Object.assign({ shared: false, off: false, unshared: {}, sent: {}, old: [] }, s.link);
    s.projects.forEach((p) => { p.ticks = p.ticks || {}; p.notes = p.notes || {}; p.start = p.start || ''; });
    return s;
  }
  let broken = false; // this app's own data can't be read, so nothing is saved over it
  let S = tidy({});
  function load() {
    const r = readOwn();
    broken = r.state === 'bad';
    S = tidy(r.state === 'ok' ? r.value : {});
    return S;
  }
  // Every change starts from what is saved right now, so two open copies can't undo each other.
  function change(fn) {
    load();
    if (broken) return false;
    const out = fn(S);
    if (!write(KEYS.own, S)) { load(); return false; }
    sync();
    return out === undefined ? true : out;
  }
  // Keep the unreadable copy under another name, then start again.
  function startFresh() {
    try {
      localStorage.setItem(KEYS.own + '.unreadable-' + Date.now(), localStorage.getItem(KEYS.own));
      localStorage.removeItem(KEYS.own);
    } catch (_) { return false; }
    load(); sync();
    return true;
  }

  // ---- Looking things up ----
  const project = (id) => S.projects.find((p) => p.id === id);
  const main = () => project(S.main);
  // Days tapped but not yet in Calendar belong to one project only.
  const useMain = (id) => { if (S.main !== id) S.link.unshared = {}; S.main = id; };
  const nextStep = (p) => p.steps.find((x) => !x.done) || null;
  const lastDay = (p) => (p.start ? addDays(p.start, 99) : '');
  const dayNo = (p, date) => { if (!p.start) return 0; const n = dayDiff(p.start, date) + 1; return n >= 1 && n <= 100 ? n : 0; };
  const ticked = (p) => Object.keys(p.ticks).filter((d) => p.ticks[d] && isDate(d) && dayNo(p, d));
  const target = (p) => p.target || (p.id === S.main ? lastDay(p) : '');
  const percent = (p) => (p.id === S.main ? ticked(p).length
    : p.steps.length ? Math.round(100 * p.steps.filter((x) => x.done).length / p.steps.length) : p.status === 'done' ? 100 : 0);
  const lastWorked = (p) => ticked(p).concat(p.steps.map((x) => x.done)).filter(Boolean).sort().pop() || '';
  const RANK = { active: 0, paused: 1, done: 2 };
  const sorted = () => S.projects.slice().sort((a, b) => (b.id === S.main) - (a.id === S.main) || RANK[a.status] - RANK[b.status]);

  // ---- 1. The 100-day project, shared with Calendar as "cycle" ----
  const readCycle = () => read(KEYS.cycle, (c) => isObj(c) && typeof c.title === 'string' && isDate(c.start) && isObj(c.days));
  const trues = (days) => { const o = {}; Object.keys(days).sort().forEach((d) => { if (days[d]) o[d] = true; }); return o; };
  const sameTitle = (a, b) => clip(a, 80) === clip(b, 80);
  // Only called when Calendar has nothing, or after you have been shown both and picked.
  function putCycle(p) {
    const now = readCycle();
    if (now.state === 'bad') return;
    if (now.state === 'ok' && !(sameTitle(now.value.title, p.title) && now.value.start === p.start)) {
      S.link.old = S.link.old.concat(now.value).slice(-10); // keep a copy of what is being replaced
    }
    if (write(KEYS.cycle, { title: clip(p.title, 80), start: p.start, days: trues(p.ticks), src: 'projects' })) {
      Object.assign(S.link, { shared: true, off: false, unshared: {} });
    }
  }
  // Returns what needs your attention, or null.
  function syncCycle() {
    const p = main(), L = S.link, r = readCycle();
    if (r.state === 'bad') return { kind: 'cycle-bad' };
    if (!p || !p.start) return null;
    if (r.state === 'none') {
      if (L.shared) return { kind: 'cycle-stopped' };
      if (p.status === 'active' && !L.off) putCycle(p);
      return null;
    }
    const c = r.value;
    if (!sameTitle(c.title, p.title) || c.start !== p.start) return { kind: 'cycle-differs', cycle: c };
    // Restarting the cycle in Calendar empties its ticks and changes src. Don't lose yours over that.
    const missing = Object.keys(trues(p.ticks)).filter((d) => !c.days[d] && !(d in L.unshared));
    if (c.src !== 'projects' && missing.length) return { kind: 'cycle-ticks', cycle: c, missing };
    // Same project: put in only the days tapped here, then take Calendar's ticks as they are.
    const days = Object.assign({}, c.days);
    Object.keys(L.unshared).forEach((d) => { if (L.unshared[d]) days[d] = true; else delete days[d]; });
    const next = Object.assign({}, c, { days, src: 'projects' });
    if (!same(next, c) && !write(KEYS.cycle, next)) return null;
    p.ticks = trues(days);
    Object.assign(L, { shared: true, off: false, unshared: {} });
    return null;
  }
  // Your answer when Calendar and this app differ. pick = 'here' or 'calendar'.
  function settleCycle(pick) {
    return change(() => {
      const p = main(), r = readCycle();
      if (!p || r.state === 'bad') return;
      if (r.state === 'none') {
        if (pick === 'here') putCycle(p); else Object.assign(S.link, { shared: false, off: true });
        return;
      }
      const c = r.value, sameName = sameTitle(c.title, p.title);
      const differs = !sameName || c.start !== p.start;
      if (!differs) { // only the ticks differ
        if (pick === 'here') Object.assign(p.ticks, trues(c.days)); else p.ticks = trues(c.days);
        putCycle(p);
        return;
      }
      if (sameName) Object.assign(p.ticks, trues(c.days)); // one project, two dates: ticks from both are real days
      if (pick === 'here') { putCycle(p); return; }
      if (sameName || c.start === p.start) {
        Object.assign(p.ticks, trues(c.days));
        p.title = clip(c.title, 80) || p.title; p.start = c.start;
        putCycle(p);
        return;
      }
      // A different project altogether: it becomes the main one, and this one stays in your list.
      let q = S.projects.find((x) => sameTitle(x.title, c.title));
      if (!q) { q = newProject({ title: c.title }); S.projects.push(q); }
      q.status = 'active'; q.start = c.start; Object.assign(q.ticks, trues(c.days));
      useMain(q.id);
      putCycle(q);
    });
  }

  // ---- 2. My Life (read only) ----
  let life = { state: 'none' };
  async function readLife() {
    life = await lookInLife();
    return life;
  }
  async function lookInLife() {
    try {
      // Opening a database that isn't there would create an empty one and stop My Life setting itself up.
      if (!indexedDB.databases) return { state: 'unsure' };
      if (!(await indexedDB.databases()).some((d) => d.name === 'life-manager')) return { state: 'none' };
      const db = await new Promise((resolve, reject) => {
        const q = indexedDB.open('life-manager');
        q.onupgradeneeded = () => q.transaction.abort(); // it vanished since we looked: leave nothing behind
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => reject(q.error);
      });
      db.onversionchange = () => db.close(); // never hold up a My Life update
      try {
        if (!db.objectStoreNames.contains('goals')) return { state: 'bad' };
        const goals = await new Promise((resolve, reject) => {
          const q = db.transaction('goals', 'readonly').objectStore('goals').getAll();
          q.onsuccess = () => resolve(q.result);
          q.onerror = () => reject(q.error);
        });
        const mine = goals.filter((g) => g && g.kind === 'hundred_day' && !g.deleted_at);
        const g = mine.find((x) => isDate(x.start_date)) || mine[0]; // the same pick Mini Me makes
        if (!g) return { state: 'none' };
        const ticks = {}, notes = {};
        Object.entries(isObj(g.days) ? g.days : {}).forEach(([d, x]) => {
          if (!isDate(d) || !x) return;
          if (x.done) ticks[d] = true;
          if (x.note) notes[d] = clip(x.note, 2000);
        });
        return { state: 'ok', title: clip(g.title, 80) || '100-day project', why: clip(g.why, 500),
          start: isDate(g.start_date) ? g.start_date : '', ticks, notes };
      } finally { db.close(); }
    } catch (_) { return { state: 'bad' }; }
  }
  // What there is to bring in. Nothing is changed by looking.
  function found() {
    const out = [], c = readCycle();
    if (life.state === 'ok') out.push({ from: 'My Life', title: life.title, why: life.why, start: life.start, ticks: life.ticks, notes: life.notes });
    if (c.state === 'ok') out.push({ from: 'Calendar', title: clip(c.value.title, 80) || '100-day project', why: '', start: c.value.start, ticks: trues(c.value.days), notes: {} });
    return out;
  }
  // Bring in one source's name and date. Ticks and notes come from every source with the same name.
  function bringIn(source, start) {
    return change(() => {
      const list = found().filter((f) => sameTitle(f.title, source.title));
      let p = main();
      if (!p) p = S.projects.find((x) => sameTitle(x.title, source.title));
      if (!p) { p = newProject({ title: source.title, why: source.why }); S.projects.push(p); }
      if (!p.why) p.why = source.why || '';
      p.start = start; useMain(p.id); S.setup = true;
      list.forEach((f) => {
        Object.assign(p.ticks, f.ticks);
        Object.keys(f.notes).forEach((d) => { if (!p.notes[d]) p.notes[d] = f.notes[d]; });
      });
      putCycle(p);
    });
  }

  // ---- 3. Deadlines, sent to Calendar's "events" ----
  function syncEvents() {
    const r = read(KEYS.events, Array.isArray);
    if (r.state === 'bad') return { kind: 'events-bad' };
    const list = r.value || [], want = new Map(), L = S.link, undone = [];
    S.projects.filter((p) => p.status !== 'done' && target(p)).forEach((p) => {
      const id = 'projects-' + p.id;
      want.set(id, { id, title: clip('Deadline: ' + p.title, 120), date: target(p), time: '', end: '', notes: '', src: 'projects', kind: 'event' });
    });
    const isMine = (e) => isObj(e) && typeof e.id === 'string' && e.id.startsWith('projects-');
    want.forEach((w, id) => {
      const was = L.sent[id], now = list.find((e) => isMine(e) && e.id === id);
      if (was && (!now || now.date !== was.date || now.title !== was.title)) undone.push(w.title.replace('Deadline: ', ''));
    });
    const left = new Map(want), next = [];
    list.forEach((e) => {
      if (!isMine(e)) { next.push(e); return; }
      if (left.has(e.id)) { next.push(left.get(e.id)); left.delete(e.id); }
    });
    next.push(...left.values());
    if (!same(next, list) && !write(KEYS.events, next)) return null;
    L.sent = {};
    want.forEach((w, id) => { L.sent[id] = { title: w.title, date: w.date }; });
    return undone.length ? { kind: 'events-restored', titles: undone } : null;
  }

  // ---- 4. The summary for Mini Me ----
  function summary() {
    return { v: 1, updated: today(), projects: sorted().map((p) => {
      const n = p.status === 'done' ? null : nextStep(p);
      return { id: p.id, title: p.title, hundred: p.id === S.main, status: p.status, target: target(p), percent: percent(p),
        lastWorked: lastWorked(p), next: n ? { id: n.id, text: n.text, mins: n.mins, due: n.due || '' } : null };
    }) };
  }

  // ---- All connections, after every change and whenever the app comes back into view ----
  let issues = [];
  function sync() {
    load();
    issues = [];
    if (broken) { issues.push({ kind: 'own-bad' }); return issues; }
    saveFailed = false;
    const before = JSON.stringify(S);
    issues = [syncCycle(), syncEvents()].filter(Boolean);
    if (JSON.stringify(S) !== before) write(KEYS.own, S);
    const sum = summary(), old = read(KEYS.summary, isObj);
    if (!same(old.value && old.value.projects, sum.projects)) write(KEYS.summary, sum);
    const p = main();
    if (life.state === 'bad') issues.push({ kind: 'life-bad' });
    if (p && p.start && life.state === 'ok' && life.start && life.start !== p.start) issues.push({ kind: 'life-differs', start: life.start });
    if (saveFailed) issues.push({ kind: 'full' });
    return issues;
  }

  // ---- Changes ----
  const newProject = (o) => ({ id: newId(), title: clip(o.title, 80), why: clip(o.why, 500), target: isDate(o.target) ? o.target : '',
    status: RANK[o.status] == null ? 'active' : o.status, start: '', ticks: {}, notes: {}, steps: [] });
  const newStep = (o) => ({ id: newId(), text: clip(o.text, 200), mins: Math.min(600, Math.max(1, Math.round(+o.mins) || 10)), due: isDate(o.due) ? o.due : '', done: '' });
  const saveProject = (id, o) => change(() => {
    let p = project(id);
    const f = newProject(o);
    if (p) Object.assign(p, { title: f.title, why: f.why, target: f.target, status: f.status });
    else { p = f; S.projects.push(p); }
    if (o.hundred) { p.start = isDate(o.start) ? o.start : p.start || today(); useMain(p.id); }
    else if (S.main === p.id) useMain('');
    if (o.hundred) S.setup = true;
    return p.id;
  });
  const setMain = (id) => change(() => { const p = project(id); if (p && !p.start) p.start = today(); useMain(p ? id : ''); });
  const setStart = (start) => change(() => { const p = main(); if (p && isDate(start)) p.start = start; });
  const setStatus = (id, status) => change(() => { const p = project(id); if (p) p.status = status; });
  const setOption = (key, value) => change(() => { S[key] = value; });
  // Deleting hands back what is needed for Undo.
  function removeProject(id) {
    let gone = null;
    change(() => { const i = S.projects.findIndex((p) => p.id === id); if (i < 0) return; gone = { i, main: S.main === id, p: S.projects.splice(i, 1)[0] }; if (gone.main) useMain(''); });
    return gone && (() => change(() => { S.projects.splice(gone.i, 0, gone.p); if (gone.main && !S.main) S.main = id; }));
  }
  const addSteps = (pid, list) => change(() => { project(pid)?.steps.push(...list.map(newStep)); });
  const withStep = (pid, sid, fn) => change(() => { const p = project(pid), i = p ? p.steps.findIndex((x) => x.id === sid) : -1; if (i >= 0) fn(p, i); });
  const saveStep = (pid, sid, o) => withStep(pid, sid, (p, i) => { const f = newStep(o); Object.assign(p.steps[i], { text: f.text, mins: f.mins, due: f.due }); });
  const finishStep = (pid, sid, done) => withStep(pid, sid, (p, i) => { p.steps[i].done = done ? today() : ''; });
  const splitStep = (pid, sid, parts) => withStep(pid, sid, (p, i) => {
    const due = p.steps[i].due, list = parts.map(newStep);
    if (list.length) { list[list.length - 1].due = due; p.steps.splice(i, 1, ...list); }
  });
  function removeStep(pid, sid) {
    let gone = null, at = 0;
    withStep(pid, sid, (p, i) => { at = i; gone = p.steps.splice(i, 1)[0]; });
    return gone && (() => change(() => { project(pid)?.steps.splice(at, 0, gone); }));
  }
  // ids = the unfinished steps in their new order. Finished steps keep their places.
  const orderSteps = (pid, ids) => change(() => {
    const p = project(pid);
    if (!p) return;
    const at = (x) => { const i = ids.indexOf(x.id); return i < 0 ? 1e6 : i; };
    const open = p.steps.filter((x) => !x.done).sort((a, b) => at(a) - at(b));
    p.steps = p.steps.map((x) => (x.done ? x : open.shift()));
  });
  // Ticking changes one day. A note is kept even when its day is unticked.
  const setDay = (date, tick, note) => change(() => {
    const p = main();
    if (!p || !dayNo(p, date) || date > today()) return;
    if (tick !== !!p.ticks[date]) {
      if (tick) p.ticks[date] = true; else delete p.ticks[date];
      S.link.unshared[date] = tick;
    }
    if (note !== undefined) { const n = clip(note, 2000); if (n) p.notes[date] = n; else delete p.notes[date]; }
  });

  load();
  return { KEYS, iso, parseIso, isDate, today, addDays, dayDiff, clip, sameTitle, trues,
    get state() { return S; }, get issues() { return issues; }, get life() { return life; },
    project, main, nextStep, lastDay, dayNo, ticked, target, percent, sorted, readCycle, found,
    sync, summary, readLife, settleCycle, bringIn, startFresh, saveProject, setMain, setStart, setStatus, setOption, removeProject,
    addSteps, saveStep, finishStep, splitStep, removeStep, orderSteps, setDay };
})();
