// Project Manager's data, and its connections to Calendar, My Life and Mini Me.
// Everything stays on this device. The other apps' data is in the same storage, so:
//  - never clear storage, and only ever write the four keys in KEYS
//  - this app is in charge of projects: "cycle" and our own items in "events" always follow what is here
//  - re-read "events" right before every save, and change only our own items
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
  //     plan: { part: text },                          what you decided for each part of the plan (PLAN below)
  //     steps: [{ id, part, text, mins, due, done }] }],   the tasks. done = the date it was finished, or ''
  //   A day is done when a task was finished that day, or it was ticked by hand (ticks).
  //   tasks: [the same kind of task],   one-off tasks that belong to no project
  //   main: id of the project that Calendar and Mini Me show, or '',
  //   show: id of the project open on the 100 days screen,
  //   setup: true once the first-use question is answered,
  //   view: 'weeks' | 'grid' | 'both',
  //   link: { shared, leads, cycle: what we last put in "cycle", extra: [dates ticked elsewhere], sent: { eventId: { title, date } }, old: [] } }
  const blank = () => ({ v: 1, projects: [], tasks: [], main: '', setup: false, show: '', view: 'weeks', link: {} });
  const readOwn = () => read(KEYS.own, (s) => isObj(s) && s.v === 1 && Array.isArray(s.projects)
    && s.projects.every((p) => isObj(p) && p.id && Array.isArray(p.steps)));
  function tidy(s) {
    s = Object.assign(blank(), s);
    s.link = Object.assign({ shared: false, leads: false, cycle: '', extra: [], sent: {}, old: [] }, s.link);
    if (!Array.isArray(s.tasks)) s.tasks = [];
    s.projects.forEach((p) => { p.ticks = p.ticks || {}; p.notes = p.notes || {}; p.start = p.start || ''; p.plan = isObj(p.plan) ? p.plan : {}; });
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
  // Tasks live in a project, or in the list of one-off tasks, which is not a project and has no 100 days.
  const ONE_OFF = 'one-off';
  const holder = (id) => (id === ONE_OFF ? { id, title: '', start: '', steps: S.tasks } : project(id));
  const main = () => project(S.main);
  const useMain = (id) => { if (S.main !== id) S.link.extra = []; S.main = id; };
  const nextStep = (p) => p.steps.find((x) => !x.done) || null;
  const lastDay = (p) => (p.start ? addDays(p.start, 99) : '');
  const dayNo = (p, date) => { if (!p.start) return 0; const n = dayDiff(p.start, date) + 1; return n >= 1 && n <= 100 ? n : 0; };
  const doneDays = (p) => { const o = trues(p.ticks); p.steps.forEach((x) => { if (isDate(x.done)) o[x.done] = true; }); return trues(o); };
  const ticked = (p) => Object.keys(doneDays(p)).filter((d) => dayNo(p, d));
  // The project on the 100 days screen: the one you picked, or your main one.
  const shown = () => project(S.show) || main() || S.projects.find((p) => p.start && p.status === 'active') || sorted()[0] || null;
  const target = (p) => p.target || (p.id === S.main ? lastDay(p) : '');
  const percent = (p) => (p.id === S.main ? ticked(p).length
    : p.steps.length ? Math.round(100 * p.steps.filter((x) => x.done).length / p.steps.length) : p.status === 'done' ? 100 : 0);
  const lastWorked = (p) => Object.keys(doneDays(p)).pop() || '';
  const RANK = { active: 0, paused: 1, done: 2 };
  const sorted = () => S.projects.slice().sort((a, b) => (b.id === S.main) - (a.id === S.main) || RANK[a.status] - RANK[b.status]);

  // ---- 1. The 100-day project, shown by Calendar and Mini Me from "cycle" ----
  // This app is in charge of it. Whatever another app puts there is replaced with what is here.
  const readCycle = () => read(KEYS.cycle, (c) => isObj(c) && typeof c.title === 'string' && isDate(c.start) && isObj(c.days));
  const trues = (days) => { const o = {}; Object.keys(days).sort().forEach((d) => { if (days[d]) o[d] = true; }); return o; };
  const sameTitle = (a, b) => clip(a, 80) === clip(b, 80);
  const facts = (c) => JSON.stringify([clip(c.title, 80), c.start, trues(c.days)]);
  // Returns a list of what to tell you.
  function syncCycle() {
    const p = main(), L = S.link, r = readCycle();
    if (r.state === 'bad') return p && p.start ? [{ kind: 'cycle-bad' }] : [];
    const c = r.value;
    if (!p || !p.start) { // no 100-day project any more: take ours away, but leave one we were never told about
      if (L.shared && c && c.src === 'projects' && !write(KEYS.cycle, null)) return [];
      Object.assign(L, { shared: false, cycle: '', extra: [] });
      return [];
    }
    const mine = { title: clip(p.title, 80), start: p.start, days: doneDays(p), src: 'projects' }, out = [];
    // Changed by another app, not by us: say so, and offer any extra ticked days rather than lose them.
    const theirs = c ? facts(c) !== facts(mine) && facts(c) !== L.cycle : !!L.shared;
    if (theirs) {
      if (c) {
        L.old = L.old.concat(c).slice(-10); // keep a copy of what is being replaced
        if (sameTitle(c.title, p.title)) {
          const more = Object.keys(trues(c.days)).filter((d) => isDate(d) && d <= today() && dayNo(p, d) && !mine.days[d]);
          // Until version 3 days could be ticked in Calendar too, so the last of those are simply kept.
          if (L.leads) L.extra = [...new Set(L.extra.concat(more))].sort(); else more.forEach((d) => { p.ticks[d] = true; mine.days = doneDays(p); });
        }
      }
      if (L.shared && (!c || !sameTitle(c.title, p.title) || c.start !== p.start)) out.push({ kind: 'cycle-restored' });
    }
    if ((!c || !same(c, mine)) && !write(KEYS.cycle, mine)) return out;
    Object.assign(L, { shared: true, leads: true, cycle: facts(mine), extra: L.extra.filter((d) => !mine.days[d] && dayNo(p, d)) });
    if (L.extra.length) out.push({ kind: 'cycle-extra', dates: L.extra.slice() });
    return out;
  }
  // Your answer about days ticked somewhere else.
  const settleExtra = (keep) => change(() => { const p = main(); if (keep && p) S.link.extra.forEach((d) => { p.ticks[d] = true; }); S.link.extra = []; });
  // Only when you ask: replace a "cycle" that can't be read, keeping a copy of it.
  function replaceCycle() {
    try {
      localStorage.setItem(KEYS.own + '.cycle-unreadable-' + Date.now(), localStorage.getItem(KEYS.cycle));
      localStorage.removeItem(KEYS.cycle);
    } catch (_) { return false; }
    return change(() => { S.link.shared = false; });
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
    issues = syncCycle().concat(syncEvents() || []);
    if (JSON.stringify(S) !== before) write(KEYS.own, S);
    const sum = summary(), old = read(KEYS.summary, isObj);
    if (!same(old.value && old.value.projects, sum.projects)) write(KEYS.summary, sum);
    if (saveFailed) issues.push({ kind: 'full' });
    return issues;
  }

  // ---- The plan: what every project is broken down into. Add parts here, but never rename a key. ----
  const PLAN = [
    { key: 'design', name: 'Design', parts: [
      { key: 'colours', name: 'Colours', ask: 'Which colours, in light and dark?', ideas: [['Pick three main colours', 15], ['Check they are easy to read in light and dark', 10]] },
      { key: 'layout', name: 'Layout', ask: 'Which screens or sections, and what goes where?', ideas: [['List the screens or sections', 10], ['Sketch the main one on paper', 20]] },
      { key: 'images', name: 'Images', ask: 'Which pictures, and where do they come from?', ideas: [['List the pictures needed', 10], ['Check I am allowed to use each one', 15]] },
      { key: 'icon', name: 'App icon', ask: 'What should the icon show?', ideas: [['Sketch three icon ideas', 15], ['Look at the icon at phone size', 5]] }] },
    { key: 'safety', name: 'Security and backups', parts: [
      { key: 'security', name: 'Security layers', ask: 'What needs protecting, and what protects it?', ideas: [['List what is private', 10], ['Decide who can see or change it', 10], ['Check no passwords or keys are in the code', 15]] },
      { key: 'backup', name: 'Backup options', ask: 'Where is it backed up, and how often?', ideas: [['Choose where backups go', 10], ['Make a backup and test bringing it back', 25]] }] },
    { key: 'function', name: 'Functionality', parts: [
      { key: 'what', name: 'What it is', ask: 'What is this project, in a sentence or two?', ideas: [['Write what it is in one sentence', 10], ['Write who it is for', 5]] },
      { key: 'does', name: 'What it does', ask: 'What does it do or provide?', ideas: [['List the three things it must do', 10], ['Try each one and note what is missing', 25]] }] },
    { key: 'more', name: 'Everything else', parts: [{ key: 'other', name: 'Other tasks', ask: 'Anything that does not fit above.', ideas: [] }] },
  ];
  const PARTS = PLAN.flatMap((a) => a.parts.map((x) => x.key));
  const partOf = (x) => (PARTS.includes(x.part) ? x.part : 'other');
  const setPlan = (pid, part, text) => change(() => { const p = project(pid); if (!p) return; const t = clip(text, 2000); if (t) p.plan[part] = t; else delete p.plan[part]; });
  // One unfinished task on each day, in order, from today. Tasks already planned for a day to come stay there.
  function planDays(pid) {
    let was = null;
    change(() => {
      const p = project(pid);
      if (!p || !p.start) return;
      const t = today(), end = lastDay(p), days = doneDays(p), busy = new Set(p.steps.filter((x) => !x.done && x.due >= t).map((x) => x.due));
      let d = p.start > t ? p.start : days[t] ? addDays(t, 1) : t;
      was = {};
      p.steps.filter((x) => !x.done && (!x.due || x.due < t)).forEach((x) => {
        while (busy.has(d)) d = addDays(d, 1);
        if (d > end) return;
        was[x.id] = x.due; x.due = d; busy.add(d);
      });
    });
    const n = was ? Object.keys(was).length : 0;
    return n && { n, undo: () => change(() => { project(pid)?.steps.forEach((x) => { if (x.id in was) x.due = was[x.id]; }); }) };
  }

  // ---- Changes ----
  const newProject = (o) => ({ id: newId(), title: clip(o.title, 80), why: clip(o.why, 500), target: isDate(o.target) ? o.target : '',
    status: RANK[o.status] == null ? 'active' : o.status, start: '', ticks: {}, notes: {}, plan: {}, steps: [] });
  const newStep = (o) => ({ id: newId(), part: PARTS.includes(o.part) ? o.part : 'other', text: clip(o.text, 200), mins: Math.min(600, Math.max(1, Math.round(+o.mins) || 10)), due: isDate(o.due) ? o.due : '', done: '' });
  const saveProject = (id, o) => change(() => {
    let p = project(id);
    const f = newProject(o);
    if (p) Object.assign(p, { title: f.title, why: f.why, target: f.target, status: f.status });
    else { p = f; S.projects.push(p); }
    if (o.start !== undefined) p.start = isDate(o.start) ? o.start : '';
    if (o.hundred) { p.start = p.start || today(); useMain(p.id); }
    else if (S.main === p.id) useMain('');
    if (o.hundred) S.setup = true;
    return p.id;
  });
  const setMain = (id) => change(() => { const p = project(id); if (p && !p.start) p.start = today(); useMain(p ? id : ''); });
  const setStart = (id, start) => change(() => { const p = project(id); if (p && isDate(start)) p.start = start; });
  const setStatus = (id, status) => change(() => { const p = project(id); if (p) p.status = status; });
  const setOption = (key, value) => change(() => { S[key] = value; });
  // Deleting hands back what is needed for Undo.
  function removeProject(id) {
    let gone = null;
    change(() => { const i = S.projects.findIndex((p) => p.id === id); if (i < 0) return; gone = { i, main: S.main === id, p: S.projects.splice(i, 1)[0] }; if (gone.main) useMain(''); });
    return gone && (() => change(() => { S.projects.splice(gone.i, 0, gone.p); if (gone.main && !S.main) S.main = id; }));
  }
  const addSteps = (pid, list) => change(() => { holder(pid)?.steps.push(...list.map(newStep)); });
  const withStep = (pid, sid, fn) => change(() => { const p = holder(pid), i = p ? p.steps.findIndex((x) => x.id === sid) : -1; if (i >= 0) fn(p, i); });
  const saveStep = (pid, sid, o) => withStep(pid, sid, (p, i) => { const f = newStep(o); Object.assign(p.steps[i], { part: f.part, text: f.text, mins: f.mins, due: f.due }); });
  // on: the day it was finished, or nothing to put it back.
  const finishStep = (pid, sid, on) => withStep(pid, sid, (p, i) => { p.steps[i].done = isDate(on) ? on : ''; });
  const setDue = (pid, sid, due) => withStep(pid, sid, (p, i) => { p.steps[i].due = isDate(due) ? due : ''; });
  const splitStep = (pid, sid, parts) => withStep(pid, sid, (p, i) => {
    const { due, part } = p.steps[i], list = parts.map((x) => newStep(Object.assign({ part }, x)));
    if (list.length) { list[list.length - 1].due = due; p.steps.splice(i, 1, ...list); }
  });
  function removeStep(pid, sid) {
    let gone = null, at = 0;
    withStep(pid, sid, (p, i) => { at = i; gone = p.steps.splice(i, 1)[0]; });
    return gone && (() => change(() => { holder(pid)?.steps.splice(at, 0, gone); }));
  }
  const moveStep = (from, sid, to) => withStep(from, sid, (p, i) => { const q = holder(to); if (q) q.steps.push(p.steps.splice(i, 1)[0]); });
  // One-off tasks still to do: the ones with a date first, soonest at the top.
  const oneOffs = () => S.tasks.filter((x) => !x.done).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
  // ids = the unfinished steps in their new order. Finished steps keep their places.
  const orderSteps = (pid, ids) => change(() => {
    const p = project(pid);
    if (!p) return;
    const at = (x) => { const i = ids.indexOf(x.id); return i < 0 ? 1e6 : i; };
    const open = p.steps.filter((x) => !x.done).sort((a, b) => at(a) - at(b));
    p.steps = p.steps.map((x) => (x.done ? x : open.shift()));
  });
  // Ticking changes one day. A note is kept even when its day is unticked.
  const setDay = (pid, date, tick, note) => change(() => {
    const p = project(pid);
    if (!p || !dayNo(p, date) || date > today()) return;
    if (tick) p.ticks[date] = true; else delete p.ticks[date];
    if (pid === S.main) S.link.extra = S.link.extra.filter((d) => d !== date);
    if (note !== undefined) { const n = clip(note, 2000); if (n) p.notes[date] = n; else delete p.notes[date]; }
  });

  load();
  return { KEYS, iso, parseIso, isDate, today, addDays, dayDiff, clip, sameTitle, trues,
    get state() { return S; }, get issues() { return issues; }, get life() { return life; },
    ONE_OFF, holder, oneOffs, moveStep, PLAN, partOf, setPlan, planDays, shown, doneDays, setDue,
    project, main, nextStep, lastDay, dayNo, ticked, target, percent, sorted, readCycle, found,
    sync, readLife, settleExtra, replaceCycle, bringIn, startFresh, saveProject, setMain, setStart, setStatus, setOption, removeProject,
    addSteps, saveStep, finishStep, splitStep, removeStep, orderSteps, setDay };
})();
