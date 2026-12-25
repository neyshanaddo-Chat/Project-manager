// Project Manager's screens. All text is set with textContent, never as HTML.
(() => {
  const $ = (id) => document.getElementById(id);
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e && k !== 'list') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    });
    e.append(...kids.flat(9).filter((x) => x != null && x !== false));
    return e;
  }
  const btn = (label, onclick, cls, more) => h('button', Object.assign({ type: 'button', class: 'btn ' + (cls || ''), onclick }, more), label);

  // ---- Words ----
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const day = (s, o) => PM.parseIso(s).toLocaleDateString(undefined, o || { weekday: 'short', day: 'numeric', month: 'short', year: s.slice(0, 4) === PM.today().slice(0, 4) ? undefined : 'numeric' });
  const minsText = (m) => (m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''));
  function dueText(s) {
    if (!s) return '';
    const n = PM.dayDiff(PM.today(), s);
    return n === 0 ? 'due today' : n === 1 ? 'due tomorrow' : n < 0 ? 'was due ' + day(s) : 'due ' + day(s);
  }
  const stepMeta = (x) => [minsText(x.mins), dueText(x.due)].filter(Boolean).join(' · ');
  const STATUS = { active: 'Active', paused: 'Paused', done: 'Done' };

  const partName = (key) => PM.PLAN.flatMap((a) => a.parts).find((x) => x.key === key)?.name || 'Other tasks';

  // ---- Message at the bottom, with Undo ----
  let toastTimer = 0;
  function toast(text, undo) {
    $('toast').replaceChildren(h('span', {}, text), undo ? btn('Undo', () => { $('toast').hidden = true; undo(); refresh(); }) : '');
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, undo ? 10000 : 5000);
  }

  // ---- Pop-ups: one at a time. The screen behind stays still (html.locked in the styles). ----
  const dlg = $('dlg');
  function popup(title, build) {
    const close = () => dlg.close();
    dlg.replaceChildren(h('div', { class: 'sheet-head' }, h('h2', { id: 'dlgTitle' }, title),
      btn('Close', close)), h('div', { class: 'sheet-body' }, build(close)));
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    document.documentElement.classList.add('locked');
  }
  dlg.addEventListener('close', () => { document.documentElement.classList.remove('locked'); refresh(); });
  dlg.addEventListener('click', (e) => { // a tap outside closes it, unless there is typing to lose
    if (e.target !== dlg || dlg.querySelector('form')) return;
    const b = dlg.getBoundingClientRect();
    if (e.clientY < b.top || e.clientY > b.bottom || e.clientX < b.left || e.clientX > b.right) dlg.close();
  });

  const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', { class: 'muted' }, hint));
  // A form in a pop-up. save() returns a problem to show, or nothing when it worked.
  function form(save, label, ...kids) {
    const error = h('p', { class: 'error', role: 'alert' });
    return h('form', { class: 'form', novalidate: true, onsubmit: (e) => { e.preventDefault(); error.textContent = save() || ''; } },
      kids, error, h('button', { type: 'submit', class: 'btn solid wide' }, label));
  }
  const badDate = (i) => i.validity.badInput || (i.value && !PM.isDate(i.value));
  const notSaved = 'That could not be saved. This device\'s storage may be full.';

  // ---- Projects ----
  function editProject(id, preset) {
    const p = id ? PM.project(id) : null, isMain = p ? PM.state.main === id : !!(preset && preset.hundred), other = PM.main();
    const title = h('input', { maxLength: 80, value: p ? p.title : '', autocomplete: 'off' });
    const why = h('textarea', { maxLength: 500, rows: 2, value: p ? p.why : '' });
    const target = h('input', { type: 'date', value: p ? p.target : '' });
    const status = h('select', {}, Object.keys(STATUS).map((s) => h('option', { value: s, selected: p ? p.status === s : s === 'active' }, STATUS[s])));
    const hundred = h('input', { type: 'checkbox', checked: isMain, onchange: () => { if (hundred.checked && !start.value) start.value = PM.today(); show(); } });
    const start = h('input', { type: 'date', value: p ? p.start : isMain ? PM.today() : '' });
    const swap = h('p', { class: 'muted small' }, other && other.id !== id ? other.title + ' is your main project now. It keeps its own 100 days, and Calendar and Mini Me will show this one instead.' : '');
    const targetHint = h('small', { class: 'muted' });
    const show = () => { swap.hidden = !hundred.checked; targetHint.textContent = hundred.checked ? 'Leave this empty to use Day 100.' : 'Optional. It also shows in Calendar.'; };
    show();
    popup(p ? 'Change project' : 'New project', (close) => [form(() => {
      if (!title.value.trim()) return 'Give it a name.';
      if (badDate(target)) return 'Check the target date.';
      if (badDate(start) || (hundred.checked && !start.value)) return 'Pick the date of day 1.';
      const saved = PM.saveProject(id, { title: title.value, why: why.value, target: target.value, status: status.value, hundred: hundred.checked, start: start.value });
      if (!saved) return notSaved;
      close();
      if (!p) location.hash = 'project-' + saved;
    }, 'Save', field('Name', title), field('Why it matters', why), field('Day 1 of its 100 days (optional)', start, 'Leave it empty if this project doesn\'t need 100 days. Changing it keeps every day and note on its own date.'), field('Target date', target), targetHint, field('Status', status),
      h('label', { class: 'check' }, hundred, h('span', {}, 'Main project, shown in Calendar and Mini Me')), swap),
    p && btn('Delete project', () => {
      popup('Delete this project?', (shut) => [h('p', {}, p.title + ', its plan, tasks' + (PM.ticked(p).length ? ', done days' : '') + ' and notes will be deleted here. To keep them, mark it done or paused instead.'),
        isMain && h('p', {}, 'Its 100 days will also go from Calendar and Mini Me.'),
        h('div', { class: 'form-actions' }, btn('Delete it', () => { const undo = PM.removeProject(id); shut(); location.hash = 'projects'; toast('Deleted ' + p.title + '.', undo); }, 'solid'), btn('Keep it', shut))]);
    }, 'quiet')]);
  }

  const taskCount = (p) => p.steps.length ? p.steps.filter((x) => x.done).length + ' of ' + plural(p.steps.length, 'task') + ' done' : 'No tasks yet';
  const share = (list) => (list.length ? Math.round(100 * list.filter((x) => x.done).length / list.length) : 0);
  const bar = (n, label) => h('div', { class: 'meter', role: 'img', 'aria-label': label }, h('i', { style: 'width:' + n + '%' }));
  function projectCard(p) {
    const n = PM.nextStep(p), t = PM.target(p), no = PM.dayNo(p, PM.today());
    return h('a', { class: 'card link', href: '#project-' + p.id },
      h('div', { class: 'row' }, h('h3', {}, p.title), p.id === PM.state.main && h('span', { class: 'tag on' }, 'Main')),
      p.status !== 'done' && h('p', {}, n ? ['Next: ' + n.text + ' ', h('b', {}, '(' + minsText(n.mins) + ')')] : 'No next task yet'),
      bar(share(p.steps), taskCount(p)),
      h('p', { class: 'muted small' }, [taskCount(p), no && 'day ' + no + ' of 100', t && 'target ' + day(t)].filter(Boolean).join(' · ')));
  }
  function drawProjects(el) {
    const list = PM.sorted();
    el.append(h('h2', {}, 'Project planner'),
      h('div', { class: 'adds' }, btn('+ Add project', () => editProject(), 'solid'), btn('+ Add task', () => editStep(PM.ONE_OFF, ''), 'solid')),
      oneOffCard(5),
      h('p', { class: 'muted' }, 'Open a project to break it down into design, security, backups and what it does.'));
    if (!list.length) el.append(h('p', { class: 'muted' }, 'No projects yet. Add one, big or small.'));
    Object.keys(STATUS).forEach((s) => {
      const some = list.filter((p) => p.status === s);
      if (some.length) el.append(h('h3', { class: 'sub-heading' }, STATUS[s]), ...some.map(projectCard));
    });
  }

  // ---- One-off tasks: small things that belong to no project and have no 100 days ----
  let moreOneOffs = false, doneOneOffs = false;
  function oneOffCard(max, adds) {
    const open = PM.oneOffs(), done = PM.state.tasks.filter((x) => x.done).reverse(), p = PM.holder(PM.ONE_OFF), row = (x) => planRow(p, x);
    return h('section', { class: 'card one-off' }, h('div', { class: 'row' }, h('h2', {}, 'One-off tasks'), adds ? btn('+ Task', () => editStep(PM.ONE_OFF, ''), '', { 'aria-label': 'Add a one-off task' }) : open.length > 0 && h('span', { class: 'tag' }, open.length + ' to do')),
      open.length ? h('ul', { class: 'steps' }, open.slice(0, max).map(row)) : h('p', { class: 'muted' }, done.length ? 'All done.' : 'For things that don\'t need a project or 100 days.'),
      open.length > max && h('details', { open: moreOneOffs, ontoggle: (e) => { moreOneOffs = e.target.open; } }, h('summary', {}, plural(open.length - max, 'more task')), h('ul', { class: 'steps' }, open.slice(max).map(row))),
      !adds && done.length > 0 && h('details', { open: doneOneOffs, ontoggle: (e) => { doneOneOffs = e.target.open; } }, h('summary', {}, plural(done.length, 'finished task')), h('ul', { class: 'steps' }, done.map((x) => doneRow(p, x)))));
  }

  // ---- One project: its plan by part, or its tasks in the order to do them ----
  let tab = 'plan';
  function drawProject(el, id) {
    const p = PM.project(id);
    if (!p) { el.append(h('p', {}, 'This project isn\'t here any more.'), h('a', { class: 'btn', href: '#projects' }, 'All projects')); return; }
    const open = p.steps.filter((x) => !x.done), done = p.steps.filter((x) => x.done), t = PM.target(p);
    el.append(h('a', { class: 'back', href: '#projects' }, '‹ Projects'),
      h('section', { class: 'card' }, h('div', { class: 'row' }, h('h2', {}, p.title), btn('Change', () => editProject(id))),
        p.why && h('p', {}, p.why), bar(share(p.steps), taskCount(p)),
        h('p', { class: 'muted' }, [taskCount(p), open.length && minsText(open.reduce((a, x) => a + x.mins, 0)) + ' left', t && 'target ' + day(t)].filter(Boolean).join(' · ')),
        h('div', { class: 'segmented full', role: 'group', 'aria-label': 'Status' }, Object.keys(STATUS).map((s) =>
          h('button', { type: 'button', class: p.status === s ? 'active' : '', 'aria-pressed': String(p.status === s), onclick: () => { PM.setStatus(id, s); refresh(); } }, STATUS[s]))),
        h('div', { class: 'form-actions' }, h('a', { class: 'btn', href: '#hundred-' + id }, p.start ? 'See its 100 days' : 'Start its 100 days'))),
      segment('Show', tab, { plan: 'Plan', order: 'Order to do' }, (v) => { tab = v; }, 'full'));
    if (tab === 'plan') { el.append(...PM.PLAN.map((a) => areaCard(p, a))); return; }
    const list = h('ol', { class: 'steps', 'aria-label': 'Tasks, first one is next' }, open.map((x, i) => stepRow(p, x, i)));
    dragging(list, (ids) => { PM.orderSteps(id, ids); refresh(); });
    el.append(h('section', { class: 'card' }, h('h2', {}, 'Order to do'), h('p', { class: 'muted small' }, 'Drag the dots to change the order. The first one is your next small step.'),
      open.length ? list : h('p', { class: 'muted' }, 'No tasks left. Add one small thing to do next.'), h('div', { class: 'form-actions' }, btn('+ Task', () => editStep(id, ''), 'solid'))));
    if (done.length) {
      el.append(h('details', { class: 'card finished', open: openDone, ontoggle: (e) => { openDone = e.target.open; } }, h('summary', {}, plural(done.length, 'finished task')),
        h('ul', { class: 'steps' }, done.map((x) => doneRow(p, x)))));
    }
  }
  const doneRow = (p, x) => h('li', { class: 'step did' }, h('div', { class: 'step-main' }, h('span', { class: 'step-text' }, '✓ ' + x.text), h('small', { class: 'muted' }, 'Finished ' + day(x.done))),
    btn('Put back', () => { PM.finishStep(p.id, x.id, ''); refresh(); }, '', { 'aria-label': 'Put back: ' + x.text }));

  // Which parts are open is remembered while the app is open. At first, the one with your next task is.
  const openParts = {};
  function areaCard(p, a) {
    const mine = p.steps.filter((x) => a.parts.some((q) => q.key === PM.partOf(x))), n = PM.nextStep(p);
    return h('section', { class: 'card area' }, h('div', { class: 'row' }, h('h2', {}, a.name), mine.length > 0 && h('span', { class: 'tag' + (mine.every((x) => x.done) ? ' on' : '') }, mine.filter((x) => x.done).length + ' of ' + mine.length + ' done')),
      a.parts.map((q) => {
        const key = p.id + q.key, tasks = mine.filter((x) => PM.partOf(x) === q.key), left = tasks.filter((x) => !x.done).length, note = p.plan[q.key] || '';
        const isOpen = key in openParts ? openParts[key] : !!n && PM.partOf(n) === q.key, ideas = q.ideas.filter(([text]) => !tasks.some((x) => x.text === text));
        return h('details', { class: 'bit', open: isOpen, 'data-part': q.key, ontoggle: (e) => { openParts[key] = e.target.open; } },
          h('summary', {}, h('span', { class: 'bit-head' }, h('b', {}, q.name), h('small', {}, note || q.ask)), h('span', { class: 'count' }, tasks.length ? (left ? left + ' to do' : 'Done ✓') : note ? 'Written' : 'Empty')),
          h('div', { class: 'bit-body' },
            q.key !== 'other' && h('button', { type: 'button', class: 'decision', onclick: () => editPlan(p.id, q) }, note ? [h('span', {}, note), h('small', {}, 'Tap to change')] : h('span', { class: 'muted' }, q.ask + ' Tap to write it down.')),
            tasks.length > 0 && h('ul', { class: 'steps' }, tasks.map((x) => (x.done ? doneRow(p, x) : planRow(p, x, x === n)))),
            ideas.length > 0 && h('div', { class: 'ideas' }, h('small', { class: 'muted' }, 'Ideas to add'), ideas.map(([text, mins]) => btn('+ ' + text + ', ' + mins + ' min', () => { openParts[key] = true; if (!PM.addSteps(p.id, [{ text, mins, part: q.key }])) toast(notSaved); refresh(); }, 'small idea'))),
            h('div', { class: 'form-actions' }, btn('+ Task', () => { openParts[key] = true; editStep(p.id, '', { part: q.key }); }, 'solid', { 'aria-label': 'Add a task to ' + q.name }))));
      }));
  }
  function editPlan(pid, q) {
    const text = h('textarea', { rows: 5, maxLength: 2000, value: PM.project(pid).plan[q.key] || '' });
    popup(q.name, (close) => form(() => { if (!PM.setPlan(pid, q.key, text.value)) return notSaved; close(); }, 'Save', field(q.ask, text)));
  }
  const taskButton = (p, x, extra) => h('button', { type: 'button', class: 'plain', onclick: () => editStep(p.id, x.id), 'aria-label': 'Change ' + x.text }, extra, h('span', { class: 'step-text' }, x.text), h('small', { class: 'muted' }, stepMeta(x)));
  const splitBtn = (p, x) => x.mins > 30 && btn('Over 30 min. Split it?', () => splitStep(p.id, x.id), 'small');
  const planRow = (p, x, next) => h('li', { class: 'step' + (next ? ' next' : '') }, h('div', { class: 'step-main' }, taskButton(p, x, next && h('small', { class: 'next-label' }, 'Next')), splitBtn(p, x)),
    btn('Done', () => finish(p.id, x.id), next ? 'solid' : '', { 'aria-label': 'Done: ' + x.text }));
  let openDone = false;
  function stepRow(p, x, i) {
    return h('li', { class: 'step' + (i ? '' : ' next'), 'data-id': x.id },
      h('button', { type: 'button', class: 'handle', 'aria-label': 'Move ' + x.text + '. Drag, or use the up and down arrow keys.' }, '⠿'),
      h('div', { class: 'step-main' },
        taskButton(p, x, h('small', { class: i ? 'muted' : 'next-label' }, (i ? '' : 'Next · ') + partName(PM.partOf(x)))), splitBtn(p, x)),
      btn('Done', () => finish(p.id, x.id), i ? '' : 'solid', { 'aria-label': 'Done: ' + x.text }));
  }
  const minsInput = (v) => h('input', { type: 'number', min: 1, max: 600, inputMode: 'numeric', value: v });
  const minsOk = (i) => +i.value >= 1 && +i.value <= 600;
  // A new task when sid is empty. preset: { part, due }
  function editStep(pid, sid, preset) {
    const x = sid ? PM.holder(pid)?.steps.find((s) => s.id === sid) : Object.assign({ text: '', mins: 10, due: '', part: 'other' }, preset);
    if (!x) return;
    const text = h('textarea', { maxLength: 200, rows: 2, value: x.text }), mins = minsInput(x.mins), due = h('input', { type: 'date', value: x.due });
    const part = h('select', {}, PM.PLAN.map((a) => h('optgroup', { label: a.name }, a.parts.map((q) => h('option', { value: q.key, selected: q.key === PM.partOf(x) }, q.name)))));
    // A one-off task can go to a project instead, now or later.
    const single = pid === PM.ONE_OFF, home = h('select', {}, h('option', { value: pid }, 'Just a one-off task'), PM.sorted().filter((p) => p.status !== 'done').map((p) => h('option', { value: p.id }, p.title)));
    popup(sid ? 'Change task' : 'New task', (close) => [form(() => {
      if (!text.value.trim()) return 'Write the task first.';
      if (!minsOk(mins)) return 'How many minutes? 1 to 600.';
      if (badDate(due)) return 'Check the date.';
      const o = { text: text.value, mins: mins.value, due: due.value, part: part.value }, to = single ? home.value : pid;
      if (!(sid ? PM.saveStep(pid, sid, o) && (to === pid || PM.moveStep(pid, sid, to)) : PM.addSteps(to, [o]))) return notSaved;
      if (!sid && +mins.value > 30) splitStep(to, PM.holder(to).steps.slice(-1)[0].id); else close();
      if (single && to !== pid) toast((sid ? 'Moved' : 'Added') + ' to ' + PM.project(to).title + '.');
    }, sid ? 'Save' : 'Add task', field('Task', text), h('div', { class: 'two' }, field('Minutes', mins), field('Day to do it (optional)', due)), single ? PM.state.projects.length > 0 && field('Belongs to', home) : field('Part of the plan', part)),
    sid && h('div', { class: 'form-actions' }, btn('Split into smaller tasks', () => splitStep(pid, sid), 'quiet'),
      btn('Delete task', () => { const undo = PM.removeStep(pid, sid); close(); toast('Task deleted.', undo); }, 'quiet'))]);
  }
  function splitStep(pid, sid) {
    const x = PM.holder(pid)?.steps.find((s) => s.id === sid);
    if (!x) return;
    const count = Math.min(8, Math.max(2, Math.ceil(x.mins / 30))), box = h('div', { class: 'parts' });
    const add = (text, m) => {
      const row = h('div', { class: 'part' }, h('input', { maxLength: 200, value: text, 'aria-label': 'Task' }), Object.assign(minsInput(m), { ariaLabel: 'Minutes' }),
        h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Remove this part', onclick: () => row.remove() }, '×'));
      box.append(row);
    };
    for (let i = 0; i < count; i++) add(PM.clip(x.text, 185) + ', part ' + (i + 1), Math.max(1, Math.round(x.mins / count)));
    popup('Split into smaller tasks', (close) => [h('p', {}, 'Small tasks are easier to start. ' + x.text + ' is ' + minsText(x.mins) + '. Reword these so each one is a clear thing to do.'), form(() => {
      const parts = [...box.children].map((r) => ({ text: r.children[0].value, mins: r.children[1].value })).filter((r) => r.text.trim());
      if (!parts.length) return 'Write at least one task.';
      if (parts.some((r) => !(+r.mins >= 1 && +r.mins <= 600))) return 'Each task needs its minutes, 1 to 600.';
      if (!PM.splitStep(pid, sid, parts)) return notSaved;
      close();
    }, 'Split it', box, btn('+ Another part', () => add('', 10), 'small'))]);
  }

  // Finishing a task makes that day green on its project's 100 days.
  function finish(pid, sid, on) {
    const d = on || PM.today();
    if (!PM.finishStep(pid, sid, d)) { toast(notSaved); return; }
    if (pid === PM.ONE_OFF) { refresh(); toast('Done.', () => PM.finishStep(pid, sid, '')); return; }
    const p = PM.project(pid), n = PM.nextStep(p), no = PM.dayNo(p, d);
    refresh();
    toast('Done.' + (no ? ' Day ' + no + ' is green.' : '') + (n ? ' Next: ' + n.text + ' (' + minsText(n.mins) + ')' : ' That was the last task.'), () => PM.finishStep(pid, sid, ''));
  }

  // ---- Drag to reorder (touch, mouse or arrow keys on the handle) ----
  let dragNow = false;
  function dragging(list, onOrder) {
    const ids = () => [...list.children].map((li) => li.dataset.id);
    list.addEventListener('keydown', (e) => {
      const li = e.target.closest('.handle')?.parentNode, up = e.key === 'ArrowUp';
      if (!li || !(up || e.key === 'ArrowDown')) return;
      e.preventDefault();
      const to = up ? li.previousElementSibling : li.nextElementSibling;
      if (!to) return;
      if (up) to.before(li); else to.after(li);
      const id = li.dataset.id;
      onOrder(ids());
      document.querySelector('[data-id="' + id + '"] .handle')?.focus();
    });
    list.addEventListener('pointerdown', (e) => {
      const handle = e.target.closest('.handle');
      if (!handle || e.button) return;
      e.preventDefault();
      const li = handle.parentNode, before = ids().join();
      let grab = e.clientY - li.getBoundingClientRect().top, y = e.clientY, frame = 0;
      dragNow = true;
      handle.setPointerCapture(e.pointerId);
      li.classList.add('dragging');
      const place = () => {
        li.style.transform = '';
        const mid = y - grab + li.offsetHeight / 2;
        for (let o = li.previousElementSibling; o; o = li.previousElementSibling) { const b = o.getBoundingClientRect(); if (mid < b.top + b.height / 2) o.before(li); else break; }
        for (let o = li.nextElementSibling; o; o = li.nextElementSibling) { const b = o.getBoundingClientRect(); if (mid > b.top + b.height / 2) o.after(li); else break; }
        li.style.transform = 'translateY(' + (y - grab - li.getBoundingClientRect().top) + 'px)';
      };
      const edge = () => { // scroll when held near the top or bottom
        const by = y < 110 ? -8 : y > innerHeight - 70 ? 8 : 0;
        if (by) { scrollBy(0, by); place(); }
        frame = requestAnimationFrame(edge);
      };
      const move = (ev) => { y = ev.clientY; place(); };
      const end = () => {
        if (!dragNow) return;
        dragNow = false;
        cancelAnimationFrame(frame);
        handle.removeEventListener('pointermove', move);
        li.style.transform = ''; li.classList.remove('dragging');
        if (ids().join() !== before) onOrder(ids()); else refresh();
      };
      handle.addEventListener('pointermove', move);
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => handle.addEventListener(n, end, { once: true }));
      frame = requestAnimationFrame(edge);
    });
  }

  // ---- Home: the next small step first, then the 100 days, then where that sits in your year ----
  function drawHome(el) {
    const p = PM.main(), active = PM.sorted().filter((x) => x.status === 'active');
    if (!PM.state.projects.length) { el.append(...welcome(), oneOffCard(3, true)); return; }
    if (!PM.state.setup && !p && PM.found().length) el.append(...welcome());
    const lead = active.find((x) => PM.nextStep(x)) || active[0], first = h('div', { class: 'col-first' }), left = h('div', { class: 'col-rest' }), right = h('div', { class: 'col-days' });
    if (lead) {
      const n = PM.nextStep(lead), later = lead.steps.filter((x) => !x.done && x !== n).slice(0, 2);
      first.append(yard(n ? [h('p', { class: 'small' }, 'Our next small step'), h('h2', {}, n.text), h('p', { class: 'time' }, h('b', {}, minsText(n.mins)), n.due && h('span', { class: 'small' }, dueText(n.due))),
        h('div', { class: 'form-actions' }, btn('Done', () => finish(lead.id, n.id), 'solid big'), n.mins > 30 && btn('Split it', () => splitStep(lead.id, n.id)))]
        : [h('h2', {}, 'What\'s one small thing we could do next?'), h('div', { class: 'form-actions' }, h('a', { class: 'btn solid', href: '#project-' + lead.id }, 'Add a task'))],
      'For ' + lead.title + (lead.why ? '. ' + lead.why : '')));
      if (later.length) left.append(h('section', { class: 'card' }, h('div', { class: 'row' }, h('h3', {}, 'After that'), h('a', { class: 'more', href: '#project-' + lead.id }, 'All tasks')),
        h('ol', { class: 'after' }, later.map((x) => h('li', {}, h('span', {}, x.text), h('small', {}, minsText(x.mins)))))));
    } else first.append(h('section', { class: 'card' }, h('h3', {}, 'Nothing is active right now'), h('p', {}, 'That\'s fine. Pick a project when you\'re ready.'), h('div', { class: 'form-actions' }, h('a', { class: 'btn', href: '#projects' }, 'See projects'))));
    first.append(oneOffCard(3, true));
    if (p && p.start) right.append(hundredCard(p), yearCard(p));
    else right.append(h('section', { class: 'card' }, h('h3', {}, 'Your 100-day project'), h('p', {}, 'Pick one main project to work on a little each day.'), h('div', { class: 'form-actions' }, h('a', { class: 'btn', href: '#hundred' }, 'Choose it'))));
    const rest = active.filter((x) => x !== lead);
    if (rest.length) {
      left.append(h('h3', { class: 'sub-heading' }, 'Smaller projects'), ...rest.map((x) => {
        const n = PM.nextStep(x);
        return h('div', { class: 'card row' }, h('a', { class: 'step-main plain', href: '#project-' + x.id }, h('small', { class: 'muted' }, x.title), h('b', {}, n ? n.text : 'Add a next task'), n && h('small', {}, stepMeta(n))),
          n && btn('Done', () => finish(x.id, n.id), '', { 'aria-label': 'Done: ' + n.text }));
      }));
    }
    el.append(h('div', { class: 'cols' }, first, right, left));
  }
  // Mini Me in his backyard, saying what is next. The pictures come from his app.
  const yard = (said, below) => h('section', { class: 'yard' }, h('img', { class: 'him', src: 'art/mini-me.svg', alt: 'Mini Me' }), h('div', { class: 'say' }, said), below && h('p', { class: 'yard-for' }, below));
  function hundredCard(p) {
    const t = PM.today(), n = PM.dayDiff(p.start, t) + 1, count = PM.ticked(p).length, on = !!PM.doneDays(p)[t], monday = PM.addDays(t, -((PM.parseIso(t).getDay() + 6) % 7));
    return h('section', { class: 'card days' }, h('div', { class: 'row' }, h('h2', {}, p.title), p.status !== 'active' && h('span', { class: 'tag' }, STATUS[p.status])),
      n < 1 ? h('p', {}, 'Day 1 is ' + day(p.start) + ', in ' + plural(1 - n, 'day') + '.')
        : n > 100 ? h('p', {}, 'The 100 days finished ' + day(PM.lastDay(p)) + '. ' + plural(count, 'day') + ' done.')
          : [h('div', { class: 'cycle-head' }, ring(count), h('div', {}, h('p', { class: 'daynow' }, 'Day ' + n + ' of 100'), h('p', { class: 'muted' }, plural(100 - n, 'day') + ' left'), h('p', { class: 'muted' }, count + ' of 100 days done'))),
            h('p', { class: 'week-label' }, 'This week'), h('div', { class: 'weeks week-now' }, WEEK.map((d) => h('span', { class: 'dow' }, d)), WEEK.map((_, i) => { const d = PM.addDays(monday, i); return PM.dayNo(p, d) ? cell(p, d) : h('span'); }))],
      h('div', { class: 'form-actions' }, n >= 1 && n <= 100 && btn(on ? 'Today is done ✓' : 'Open today', () => editDay(p.id, t), on ? '' : 'solid'),
        h('a', { class: 'btn', href: '#hundred-' + p.id }, 'All 100 days')));
  }
  const ring = (n) => h('div', { class: 'cycle-ring', style: '--done:' + n + '%', role: 'img', 'aria-label': n + '% complete' }, h('b', {}, n + '%'));
  // Three 100-day projects with a break of up to 14 days after the first two, and the rest of the year free.
  function yearCard(p) {
    const at = PM.dayDiff(p.start, PM.today()), gap = () => h('i', { class: 'gap', style: 'flex:14' }), big = (now) => h('i', { class: now ? 'now' : '', style: 'flex:100' }, '100');
    return h('section', { class: 'card' }, h('h2', {}, 'Your year in three big projects'),
      h('div', { class: 'yr', 'aria-hidden': 'true' }, big(true), gap(), big(), gap(), big(), h('i', { class: 'free', style: 'flex:65' }, 'Yours'), at >= 0 && at < 365 && h('u', { style: 'left:' + (at / 3.93) + '%' })),
      h('dl', { class: 'plan' }, h('dt', {}, 'Now'), h('dd', {}, p.title + ', until ' + day(PM.lastDay(p))), h('dt', {}, 'Then'), h('dd', {}, 'A 1 to 2 week break to reflect and pick the next one'), h('dt', {}, 'After three'), h('dd', {}, 'Holiday and family, once your money and project goals are met')));
  }
  const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  // Green: a task was done. Yellow: the day has gone and nothing was. Today is outlined until something is done.
  function cell(p, d, done = PM.doneDays(p)) {
    const t = PM.today(), n = PM.dayNo(p, d), on = !!done[d], when = d < t ? 'past' : d === t ? 'today' : 'future', plan = p.steps.filter((x) => !x.done && x.due === d).length;
    return h('button', { type: 'button', class: 'cell ' + when + (on ? ' on' : ''), onclick: () => editDay(p.id, d),
      'aria-label': 'Day ' + n + ', ' + day(d) + (on ? ', task done' : when === 'past' ? ', nothing done' : '') + (plan ? ', ' + plural(plan, 'task') + ' planned' : '') + (p.notes[d] ? ', has a note' : '') },
    h('b', {}, String(n)), h('small', {}, day(d, { day: 'numeric', month: 'short' })), plan > 0 && h('i', { class: 'plan-dot' }), p.notes[d] && h('i', { class: 'note-dot' }));
  }
  function welcome() {
    const list = PM.found();
    return [yard([h('h2', {}, list.length ? 'You already have a 100-day project' : 'What are you working on?'),
      list.length ? [foundList(list), h('p', {}, 'Nothing has been changed. Bring it in here?'),
        h('div', { class: 'form-actions' }, btn('Take a look', bringIn, 'solid'), btn('Not now', () => { PM.setOption('setup', true); refresh(); }))]
        : [h('p', {}, 'Add your main 100-day project, or start with something smaller.'), lifeNote(),
          h('div', { class: 'form-actions' }, btn('100-day project', () => editProject('', { hundred: true }), 'solid'), btn('Smaller project', () => editProject()))]])];
  }
  const lifeNote = () => PM.life.state === 'unsure' && h('p', { class: 'muted small' }, 'This browser can\'t safely check My Life, so nothing from there is shown.');

  // ---- Bringing in what My Life and Calendar already have ----
  const foundList = (list) => h('ul', { class: 'found' }, list.map((f) => h('li', {}, h('b', {}, f.from), h('span', {}, f.title),
    h('span', { class: 'small' }, [f.start ? 'Day 1: ' + day(f.start) : 'No start date yet', plural(Object.keys(f.ticks).length, 'ticked day'), Object.keys(f.notes).length && plural(Object.keys(f.notes).length, 'note')].filter(Boolean).join(' · ')))));
  async function bringIn() {
    await PM.readLife();
    const list = PM.found(), mine = PM.main();
    if (!list.length) { popup('Nothing to bring in', (close) => [h('p', {}, 'There\'s no 100-day project in My Life or Calendar on this phone and browser.'), lifeNote(), btn('OK', close, 'solid')]); return; }
    // One choice for each different name and start date.
    const picks = [];
    list.forEach((f) => { const o = picks.find((x) => PM.sameTitle(x.title, f.title) && x.start === f.start); if (o) o.from += ' and ' + f.from; else picks.push(Object.assign({}, f)); });
    picks.sort((a, b) => !!b.start - !!a.start);
    const date = h('input', { type: 'date', value: picks[0].start || PM.today() });
    const effect = h('p', {}), radios = picks.map((f, i) => h('input', { type: 'radio', name: 'pick', value: i, checked: !i, onchange: () => { date.value = f.start || PM.today(); show(); } }));
    const picked = () => picks[Math.max(0, radios.findIndex((r) => r.checked))];
    const show = () => {
      const f = picked(), from = list.filter((x) => PM.sameTitle(x.title, f.title)), ticks = new Set(from.flatMap((x) => Object.keys(x.ticks))), notes = from.reduce((a, x) => a + Object.keys(x.notes).length, 0);
      effect.textContent = 'This brings in ' + plural(ticks.size, 'ticked day') + ' and ' + plural(notes, 'note') + (from.length > 1 ? ' from both apps' : '')
        + (mine ? ', added to what is already here' : '') + '. Calendar will then show the same name, start date and ticks. My Life is only read, never changed.';
    };
    show();
    popup('Bring in your 100-day project', (close) => [foundList(list), form(() => {
      if (!date.value || badDate(date)) return 'Pick the date of day 1.';
      if (!PM.bringIn(picked(), date.value)) return notSaved;
      close(); location.hash = 'home'; toast('Brought in. Now add one small task.');
    }, 'Bring it in', picks.length > 1 && h('fieldset', {}, h('legend', {}, 'Which one is right?'), picks.map((f, i) => h('label', { class: 'check' }, radios[i], h('span', {}, f.title + ', ' + (f.start ? 'day 1 on ' + day(f.start) : 'no start date') + ' (' + f.from + ')')))),
      field('Day 1', date), effect)]);
  }

  // ---- The 100 days, for whichever project you pick ----
  const picker = (now) => h('nav', { class: 'picker', 'aria-label': 'Project' }, PM.sorted().filter((x) => x.status !== 'done' || x.start).map((x) =>
    h('a', { class: 'btn' + (x.id === now ? ' solid' : ''), href: '#hundred-' + x.id, 'aria-current': x.id === now ? 'true' : null }, x.title)));
  function drawHundred(el) {
    const p = PM.shown();
    if (!p) { el.append(h('section', { class: 'card' }, h('h2', {}, '100 days'), h('p', {}, 'Every project can have its own 100 days. Add your first one.'), h('div', { class: 'form-actions' }, btn('New project', () => editProject('', { hundred: true }), 'solid')))); return; }
    el.append(h('div', { class: 'stack' }, h('h2', {}, '100 days'), picker(p.id)));
    if (!p.start) {
      const start = h('input', { type: 'date', value: PM.today() });
      el.append(h('section', { class: 'card' }, h('h2', {}, p.title), form(() => {
        if (!start.value || badDate(start)) return 'Pick the date of day 1.';
        if (!PM.setStart(p.id, start.value)) return notSaved;
        refresh();
      }, 'Start its 100 days', field('Day 1', start))), tasksCard(p));
      return;
    }
    const t = PM.today(), n = PM.dayDiff(p.start, t) + 1, done = PM.doneDays(p), count = PM.ticked(p).length, view = PM.state.view, isMain = p.id === PM.state.main;
    el.append(h('section', { class: 'card' }, h('div', { class: 'cycle-head' }, ring(count), h('div', {}, h('h2', {}, n < 1 ? 'Starts ' + day(p.start) : n > 100 ? 'Finished ' + day(PM.lastDay(p)) : 'Day ' + n + ' of 100'), h('p', {}, p.title),
      h('p', { class: 'muted' }, [n >= 1 && n <= 100 && plural(100 - n, 'day') + ' left', count + ' of 100 days done'].filter(Boolean).join(', ')), h('p', { class: 'muted small' }, day(p.start) + ' to ' + day(PM.lastDay(p)))))));
    el.append(tasksCard(p));
    const key = (cls, text) => h('span', {}, h('i', { class: 'key ' + cls }), text);
    const box = h('section', { class: 'card' }, h('h2', {}, 'Its 100 days'), viewPicker(), h('div', { class: 'keys' }, key('done', 'Task done'), key('none', 'Nothing done'), key('now', 'Today'), key('come', 'To come'), key('has', 'Task planned')),
      h('p', { class: 'muted small' }, 'Tap any day to see its tasks, finish one or write a note.'));
    el.append(box);
    if (view !== 'grid') {
      const offset = (PM.parseIso(p.start).getDay() + 6) % 7; // Monday first
      box.append(h('div', { class: 'weeks' }, WEEK.map((d) => h('span', { class: 'dow' }, d)),
        Array.from({ length: offset }, () => h('span')), Array.from({ length: 100 }, (_, i) => cell(p, PM.addDays(p.start, i), done))));
    }
    if (view !== 'weeks') box.append(h('div', { class: 'grid100' }, Array.from({ length: 100 }, (_, i) => cell(p, PM.addDays(p.start, i), done))));
    if (isMain) el.append(yearCard(p));
    else el.append(h('section', { class: 'card' }, h('p', {}, 'Calendar and Mini Me show one project\'s 100 days: ' + (PM.main() ? PM.main().title + '.' : 'none yet.')), h('div', { class: 'form-actions' }, btn('Show this one instead', () => { PM.setMain(p.id); refresh(); toast('Calendar and Mini Me now show ' + p.title + '.'); }))));
  }
  // What the planner still has to do, by part, beside the days.
  function tasksCard(p) {
    const open = p.steps.filter((x) => !x.done), t = PM.today(), n = PM.nextStep(p), loose = open.filter((x) => !x.due || x.due < t).length;
    const row = (x) => h('li', { class: 'step' + (x === n ? ' next' : '') }, h('div', { class: 'step-main' }, taskButton(p, x, h('small', { class: x === n ? 'next-label' : 'muted' }, (x === n ? 'Next · ' : '') + partName(PM.partOf(x)))), splitBtn(p, x)),
      btn('Done', () => finish(p.id, x.id), x === n ? 'solid' : '', { 'aria-label': 'Done: ' + x.text }));
    return h('section', { class: 'card' }, h('div', { class: 'row' }, h('h2', {}, 'Tasks to do'), h('a', { class: 'more', href: '#project-' + p.id }, 'Open the planner')),
      !open.length && h('p', { class: 'muted' }, p.steps.length ? 'Everything in the plan is done.' : 'Nothing yet. Break this project down in the planner and its tasks show here.'),
      p.start && PM.lastDay(p) >= t && loose > 0 && [h('p', { class: 'muted small' }, plural(loose, 'task') + (loose === 1 ? ' has' : ' have') + ' no day to come.'), h('div', { class: 'form-actions' }, btn('Plan one task a day', () => { const r = PM.planDays(p.id); refresh(); if (r) toast(plural(r.n, 'task') + ' planned, one a day.', r.undo); }, 'solid'))],
      h('ul', { class: 'steps' }, open.slice(0, 3).map(row)),
      open.length > 3 && h('details', { open: moreTasks, ontoggle: (e) => { moreTasks = e.target.open; } }, h('summary', {}, plural(open.length - 3, 'more task')), h('ul', { class: 'steps' }, open.slice(3).map(row))));
  }
  let moreTasks = false;
  const segment = (label, value, options, pick, cls) => h('div', { class: 'segmented ' + (cls || ''), role: 'group', 'aria-label': label }, Object.entries(options).map(([v, text]) =>
    h('button', { type: 'button', class: v === value ? 'active' : '', 'aria-pressed': String(v === value), onclick: () => { pick(v); refresh(); } }, text)));
  const viewPicker = () => segment('100-day view', PM.state.view, { weeks: 'Weeks', grid: 'Grid', both: 'Both' }, (v) => PM.setOption('view', v));
  // One day: what was done, what is planned, and a note.
  function editDay(pid, d) {
    const p = PM.project(pid), t = PM.today(), n = PM.dayNo(p, d), soon = d > t, ticked = !!p.ticks[d], open = p.steps.filter((x) => !x.done), done = p.steps.filter((x) => x.done === d), plan = open.filter((x) => x.due === d), rest = open.filter((x) => x.due !== d);
    const note = h('textarea', { rows: 3, maxLength: 2000, value: p.notes[d] || '', placeholder: 'What did you do or learn? (optional)' });
    const keep = (tick = ticked) => soon || PM.setDay(pid, d, tick, note.value); // a half-written note is saved with whatever you tap
    const act = (fn) => () => { if (!keep() || fn() === false) { toast(notSaved); return; } editDay(pid, d); };
    const line = (x, text, ...b) => h('li', { class: 'step' }, h('div', { class: 'step-main' }, h('span', { class: 'step-text' }, text), h('small', { class: 'muted' }, partName(PM.partOf(x)) + ' · ' + minsText(x.mins))), b);
    const pick = h('select', { 'aria-label': soon ? 'Task to plan for this day' : 'Task finished on this day' }, rest.map((x) => h('option', { value: x.id }, x.text)));
    popup('Day ' + n + ', ' + (d === t ? 'today' : day(d)), () => [
      h('p', { class: 'day-state ' + (done.length || ticked ? 'done' : soon ? 'come' : d === t ? 'now' : 'none') }, done.length ? plural(done.length, 'task') + ' done' : ticked ? 'Worked on it' : soon ? 'Still to come' : d === t ? 'Nothing done yet' : 'Nothing done'),
      done.length > 0 && h('ul', { class: 'steps' }, done.map((x) => line(x, '✓ ' + x.text, btn('Put back', act(() => PM.finishStep(pid, x.id, '')))))),
      plan.length > 0 && [h('h3', {}, 'Planned for this day'), h('ul', { class: 'steps' }, plan.map((x) => line(x, x.text, soon ? btn('Take off', act(() => PM.setDue(pid, x.id, ''))) : btn('Done', act(() => PM.finishStep(pid, x.id, d)), 'solid'))))],
      rest.length > 0 ? h('div', { class: 'field' }, h('span', {}, soon ? 'Plan a task for this day' : 'Finished something else?'), h('div', { class: 'pick' }, pick, btn(soon ? 'Plan it' : 'Done', act(() => (soon ? PM.setDue(pid, pick.value, d) : PM.finishStep(pid, pick.value, d))))))
        : !open.length && h('p', { class: 'muted' }, 'No tasks left in the plan.'),
      !soon && [field('Note', note), h('div', { class: 'form-actions' }, btn('Save', () => { if (!keep()) { toast(notSaved); return; } dlg.close(); }, 'solid'),
        !done.length && btn(ticked ? 'Clear this day' : 'I worked on it, no task', act(() => PM.setDay(pid, d, !ticked, note.value))))]]);
  }

  // ---- Things that need a decision, at the top of every screen ----
  function drawIssues() {
    const p = PM.main(), box = $('issues'), show = [];
    const card = (title, text, ...acts) => show.push(h('section', { class: 'card notice' }, h('h3', {}, title), text.map((t) => (typeof t === 'string' ? h('p', {}, t) : t)), acts.length > 0 && h('div', { class: 'form-actions' }, acts)));
    PM.issues.forEach((i) => {
      if (i.kind === 'own-bad') card('Your projects can\'t be read', ['The saved data looks damaged. Nothing has been changed or deleted. Starting again keeps the damaged copy on this device.'], btn('Start again and keep a copy', () => { PM.startFresh(); refresh(); }));
      if (i.kind === 'cycle-bad') card('The 100 days in Calendar can\'t be read', ['Nothing has been written over it. Your ticks are safe here. Put this app\'s 100 days there? The damaged copy is kept on this device.'], btn('Put mine there', () => { if (!PM.replaceCycle()) toast(notSaved); refresh(); }, 'solid'));
      if (i.kind === 'events-bad') card('Calendar\'s list can\'t be read', ['So your deadlines aren\'t being sent there, and nothing in it has been changed.'], h('a', { class: 'btn', href: '../Calander-app/' }, 'Open Calendar'));
      if (i.kind === 'cycle-extra') card(plural(i.dates.length, 'day') + ' done somewhere else', [i.dates.slice(0, 6).map((d) => day(d)).join(', ') + (i.dates.length > 6 ? ' and more' : '') + '. This app is in charge, so ' + (i.dates.length === 1 ? 'it isn\'t' : 'they aren\'t') + ' counted unless you say so.'],
        btn(i.dates.length === 1 ? 'Count it here' : 'Count them here', () => { PM.settleExtra(true); refresh(); }, 'solid'), btn('Leave as is', () => { PM.settleExtra(false); refresh(); }));
      if (i.kind === 'cycle-restored') toast('Another app had changed ' + p.title + '. This app\'s name and dates were put back.');
      if (i.kind === 'full') card('Something could not be saved', ['This device\'s storage may be full.']);
      if (i.kind === 'events-restored') toast('Calendar had a different deadline for ' + i.titles.join(', ') + '. Deadlines are changed here, so this app\'s date was put back.');
    });
    box.replaceChildren(...show);
  }

  // ---- Settings. Every setting found on another screen is here too. ----
  function drawSettings() {
    const p = PM.main(), row = (label, ...x) => h('div', { class: 'setting-row' }, h('span', { class: 'setting-label' }, label), ...x);
    const pick = h('select', { 'aria-label': 'Main 100-day project', onchange: () => { PM.setMain(pick.value); refresh(); } }, h('option', { value: '' }, 'None'), PM.sorted().map((x) => h('option', { value: x.id, selected: x.id === PM.state.main }, x.title)));
    const start = p && h('input', { type: 'date', value: p.start, 'aria-label': 'Day 1', onchange: () => { if (PM.isDate(start.value)) { PM.setStart(p.id, start.value); refresh(); } } });
    $('mySettings').replaceChildren(h('h2', {}, '100 days'), row('Main project', pick), p ? row('Day 1', start) : '', row('View', viewPicker()), h('p', { class: 'muted small' }, 'Calendar and Mini Me show the main project. Every project has its own 100 days here. Green days had a task done, yellow days had nothing done.'));
    $('yourApps').replaceChildren(h('h2', {}, 'Your apps'), h('p', {}, 'This app is in charge of your projects. The others show what is here, and send you here to change it.'),
      ...links().map((x) => h('div', { class: 'item' }, h('div', { class: 'row' }, h('b', {}, x.name), h('span', { class: 'tag' + (x.ok ? ' on' : '') }, x.ok ? 'Connected' : x.off)), h('p', { class: 'muted small' }, x.text))),
      h('div', { class: 'form-actions' }, btn('Look for older 100-day notes', bringIn)));
  }
  // What each connection is doing, shown in Settings.
  function links() {
    const kinds = PM.issues.map((i) => i.kind), p = PM.main(), ask = kinds.some((k) => k.endsWith('-bad'));
    const due = PM.state.projects.filter((x) => x.status !== 'done' && PM.target(x)).length;
    return [
      { name: 'Calendar', ok: !ask && !!p, off: ask ? 'Needs you' : 'Not yet', text: ask ? 'Needs your answer above.' : !p ? 'No 100-day project to share yet.' : 'It shows your 100 days and ' + plural(due, 'deadline') + '. Your shifts and other events are never touched.' },
      { name: 'Mini Me', ok: true, text: 'He shows your next step and your 100 days, and does the reminders.' },
    ];
  }
  // ---- Screens (must match the screen-<name> ids and menu links) ----
  const DRAW = { home: drawHome, projects: drawProjects, project: drawProject, hundred: drawHundred };
  const SCREENS = ['home', 'projects', 'project', 'hundred', 'settings'];
  function where() {
    const hash = location.hash.slice(1);
    if (hash === 'apps' || hash === 'about') return ['settings', ''];
    if (hash.startsWith('project-')) return ['project', hash.slice(8)];
    if (hash.startsWith('hundred-')) return ['hundred', hash.slice(8)];
    return [SCREENS.includes(hash) ? hash : 'home', ''];
  }
  function draw() {
    if (dragNow) return;
    const [name, id] = where(), el = $('screen-' + name);
    drawIssues();
    if (DRAW[name]) { const box = h('div', { class: 'stack' }); if (!PM.issues.some((i) => i.kind === 'own-bad')) DRAW[name](box, id); el.replaceChildren(box); }
    if (name === 'settings') drawSettings();
  }
  function refresh() { draw(); }
  // Links from the other apps, straight to one thing:  #day-YYYY-MM-DD   #edit-hundred   #edit-<project id>   #project-<project id>   #hundred-<project id>
  function openPart() {
    const m = /^#(day|edit)-(.+)$/.exec(location.hash);
    if (!m) return null;
    const p = PM.main(), id = m[2], go = (hash, fn) => { history.replaceState(null, '', '#' + hash); return fn; };
    if (id === 'hundred' || m[1] === 'day') PM.setOption('show', ''); // these are about the main project
    if (m[1] === 'day') return go('hundred', p && PM.isDate(id) && PM.dayNo(p, id) && id <= PM.today() ? () => editDay(p.id, id) : null);
    if (id !== 'hundred') return go('project-' + id, PM.project(id) ? () => editProject(id) : null);
    if (!p && !PM.state.setup && PM.found().length) return go('home', null); // it asks about the one you already have first
    return go('hundred', () => editProject(p ? p.id : '', { hundred: true }));
  }
  function showScreen() {
    const then = openPart(), [name, id] = where();
    if (name === 'hundred' && id && PM.state.show !== id && PM.project(id)) PM.setOption('show', id);
    SCREENS.forEach((s) => $('screen-' + s).classList.toggle('active', s === name));
    document.querySelectorAll('[data-screen]').forEach((a) => { if (a.dataset.screen === (name === 'project' ? 'projects' : name)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (dlg.open) dlg.close();
    draw();
    window.scrollTo(0, 0);
    if (then) then();
  }
  window.addEventListener('hashchange', showScreen);

  // Look again whenever the app comes back, another app saves something, or the day changes.
  // Typing in a field on the page is left alone until you are finished with it.
  const typing = () => !dlg.open && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !!document.activeElement.closest('.screen');
  function again() { PM.sync(); if (!typing()) refresh(); else drawIssues(); }
  const comeBack = () => (PM.main() ? Promise.resolve() : PM.readLife()).then(again); // the old My Life app only matters until you have a 100-day project
  document.addEventListener('visibilitychange', () => { if (!document.hidden) comeBack(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) comeBack(); });
  // A short wait lets the other app finish saving first, so two saves can't cross.
  let settle = 0;
  window.addEventListener('storage', (e) => { if (e.key === null || [PM.KEYS.own, PM.KEYS.cycle, PM.KEYS.events].includes(e.key)) { clearTimeout(settle); settle = setTimeout(again, 80); } });
  let lastDay = PM.today();
  setInterval(() => { if (PM.today() !== lastDay) { lastDay = PM.today(); again(); } }, 30000);

  // The app may only reload itself when there is nothing half-typed.
  window.appBusy = () => dlg.open || dragNow || typing();
  PM.sync();
  showScreen();
  comeBack();
})();
