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
      h('button', { type: 'button', class: 'close-btn', 'aria-label': 'Close', onclick: close }, '×')), h('div', { class: 'sheet-body' }, build(close)));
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
      kids, error, h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn solid' }, label), btn('Cancel', () => dlg.close())));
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
    const hundred = h('input', { type: 'checkbox', checked: isMain, onchange: () => show() });
    const start = h('input', { type: 'date', value: (p && p.start) || PM.today() });
    const startRow = field('Day 1', start, 'Changing this keeps every tick and note on its own date.');
    const swap = h('p', { class: 'muted small' }, other && other.id !== id ? other.title + ' is your main project now. It will stay in your list with its ticks and notes.' : '');
    const targetHint = h('small', { class: 'muted' });
    const show = () => { startRow.hidden = !hundred.checked; swap.hidden = !hundred.checked; targetHint.textContent = hundred.checked ? 'Leave this empty to use Day 100.' : 'Optional. It also shows in Calendar.'; };
    show();
    popup(p ? 'Change project' : 'New project', (close) => [form(() => {
      if (!title.value.trim()) return 'Give it a name.';
      if (badDate(target)) return 'Check the target date.';
      if (hundred.checked && (!start.value || badDate(start))) return 'Pick the date of day 1.';
      const saved = PM.saveProject(id, { title: title.value, why: why.value, target: target.value, status: status.value, hundred: hundred.checked, start: start.value });
      if (!saved) return notSaved;
      close();
      if (!p) location.hash = 'project-' + saved;
    }, 'Save', field('Name', title), field('Why it matters', why), field('Target date', target), targetHint, field('Status', status),
      h('label', { class: 'check' }, hundred, h('span', {}, 'This is my main 100-day project')), startRow, swap),
    p && btn('Delete project', () => {
      popup('Delete this project?', (shut) => [h('p', {}, p.title + ', its steps' + (PM.ticked(p).length ? ', ticked days' : '') + ' and notes will be deleted here. To keep them, mark it done or paused instead.'),
        isMain && h('p', {}, 'The 100 days in Calendar will stay there.'),
        h('div', { class: 'actions' }, btn('Delete it', () => { const undo = PM.removeProject(id); shut(); location.hash = 'projects'; toast('Deleted ' + p.title + '.', undo); }, 'solid'), btn('Keep it', shut))]);
    }, 'quiet')]);
  }

  function projectCard(p) {
    const n = PM.nextStep(p), t = PM.target(p);
    return h('a', { class: 'card link', href: '#project-' + p.id },
      h('div', { class: 'row' }, h('h3', {}, p.title), p.id === PM.state.main && h('span', { class: 'tag hundred' }, '100 days')),
      p.status !== 'done' && h('p', {}, n ? ['Next: ' + n.text + ' ', h('b', {}, '(' + minsText(n.mins) + ')')] : 'No next step yet'),
      h('p', { class: 'muted small' }, [PM.percent(p) + '%', t && 'target ' + day(t)].filter(Boolean).join(' · ')));
  }
  function drawProjects(el) {
    const list = PM.sorted();
    el.append(h('div', { class: 'row head' }, h('h2', {}, 'Projects'), btn('+ Project', () => editProject(), 'solid')));
    if (!list.length) el.append(h('p', { class: 'muted' }, 'No projects yet. Add one, big or small.'));
    Object.keys(STATUS).forEach((s) => {
      const some = list.filter((p) => p.status === s);
      if (some.length) el.append(h('h3', { class: 'sub-heading' }, STATUS[s]), ...some.map(projectCard));
    });
  }

  // ---- One project and its steps ----
  function drawProject(el, id) {
    const p = PM.project(id);
    if (!p) { el.append(h('p', {}, 'This project isn\'t here any more.'), h('a', { class: 'btn', href: '#projects' }, 'All projects')); return; }
    const open = p.steps.filter((x) => !x.done), done = p.steps.filter((x) => x.done), t = PM.target(p);
    el.append(h('a', { class: 'back', href: '#projects' }, '‹ Projects'),
      h('div', { class: 'row head' }, h('h2', {}, p.title), btn('Change', () => editProject(id))),
      p.why && h('p', { class: 'why' }, p.why),
      h('p', { class: 'muted' }, [t && 'Target ' + day(t), open.length && plural(open.length, 'step') + ' left, ' + minsText(open.reduce((a, x) => a + x.mins, 0))].filter(Boolean).join(' · ')),
      h('div', { class: 'segmented wide', role: 'group', 'aria-label': 'Status' }, Object.keys(STATUS).map((s) =>
        h('button', { type: 'button', class: p.status === s ? 'active' : '', 'aria-pressed': String(p.status === s), onclick: () => { PM.setStatus(id, s); refresh(); } }, STATUS[s]))),
      PM.state.main === id && h('p', {}, h('a', { class: 'btn', href: '#hundred' }, 'Open the 100 days')),
      h('h3', { class: 'sub-heading' }, 'Steps'));
    const list = h('ol', { class: 'steps', 'aria-label': 'Steps, first one is next' }, open.map((x, i) => stepRow(p, x, i)));
    dragging(list, (ids) => { PM.orderSteps(id, ids); refresh(); });
    el.append(list, addStepForm(p));
    if (done.length) {
      el.append(h('details', { class: 'finished', open: openDone, ontoggle: (e) => { openDone = e.target.open; } }, h('summary', {}, plural(done.length, 'finished step')),
        h('ul', { class: 'steps' }, done.map((x) => h('li', { class: 'step' }, h('div', { class: 'step-main' }, h('span', { class: 'step-text' }, x.text), h('small', { class: 'muted' }, 'Finished ' + day(x.done))),
          btn('Put back', () => { PM.finishStep(id, x.id, false); refresh(); }))))));
    }
  }
  let openDone = false;
  function stepRow(p, x, i) {
    return h('li', { class: 'step' + (i ? '' : ' next'), 'data-id': x.id },
      h('button', { type: 'button', class: 'handle', 'aria-label': 'Move ' + x.text + '. Drag, or use the up and down arrow keys.' }, '⠿'),
      h('div', { class: 'step-main' },
        h('button', { type: 'button', class: 'plain', onclick: () => editStep(p.id, x.id), 'aria-label': 'Change ' + x.text }, i === 0 && h('small', { class: 'next-label' }, 'Next'), h('span', { class: 'step-text' }, x.text), h('small', { class: 'muted' }, stepMeta(x))),
        x.mins > 30 && btn('Over 30 min. Split it?', () => splitStep(p.id, x.id), 'small')),
      btn('Done', () => finish(p.id, x.id), i ? '' : 'solid', { 'aria-label': 'Done: ' + x.text }));
  }
  const minsInput = (v) => h('input', { type: 'number', min: 1, max: 600, inputMode: 'numeric', value: v });
  const minsOk = (i) => +i.value >= 1 && +i.value <= 600;
  let draft = { pid: '', text: '', mins: 10, due: '' }; // a half-typed step survives the screen redrawing
  function addStepForm(p) {
    if (draft.pid !== p.id) draft = { pid: p.id, text: '', mins: 10, due: '' };
    const text = h('input', { id: 'newStep', maxLength: 200, value: draft.text, placeholder: 'A small step', autocomplete: 'off', oninput: () => { draft.text = text.value; } });
    const mins = minsInput(draft.mins), due = h('input', { type: 'date', value: draft.due, oninput: () => { draft.due = due.value; } });
    mins.addEventListener('input', () => { draft.mins = mins.value; });
    const error = h('p', { class: 'error', role: 'alert' });
    return h('form', { class: 'form add', novalidate: true, onsubmit: (e) => {
      e.preventDefault();
      const problem = !text.value.trim() ? 'Write the step first.' : !minsOk(mins) ? 'How many minutes? 1 to 600.' : badDate(due) ? 'Check the due date.' : '';
      if (problem) { error.textContent = problem; return; }
      if (!PM.addSteps(p.id, [{ text: text.value, mins: mins.value, due: due.value }])) { error.textContent = notSaved; return; }
      const big = +mins.value > 30;
      draft = { pid: p.id, text: '', mins: 10, due: '' };
      refresh();
      if (big) splitStep(p.id, PM.project(p.id).steps.slice(-1)[0].id); else $('newStep')?.focus({ preventScroll: true });
    } }, field('New step', text), h('div', { class: 'pair' }, field('Minutes', mins), field('Due (optional)', due)), error, h('button', { type: 'submit', class: 'btn solid' }, 'Add step'));
  }
  function editStep(pid, sid) {
    const x = PM.project(pid)?.steps.find((s) => s.id === sid);
    if (!x) return;
    const text = h('textarea', { maxLength: 200, rows: 2, value: x.text }), mins = minsInput(x.mins), due = h('input', { type: 'date', value: x.due });
    popup('Change step', (close) => [form(() => {
      if (!text.value.trim()) return 'Write the step first.';
      if (!minsOk(mins)) return 'How many minutes? 1 to 600.';
      if (badDate(due)) return 'Check the due date.';
      if (!PM.saveStep(pid, sid, { text: text.value, mins: mins.value, due: due.value })) return notSaved;
      close();
    }, 'Save', field('Step', text), h('div', { class: 'pair' }, field('Minutes', mins), field('Due (optional)', due))),
    h('div', { class: 'actions' }, btn('Split into smaller steps', () => splitStep(pid, sid), 'quiet'),
      btn('Delete step', () => { const undo = PM.removeStep(pid, sid); close(); toast('Step deleted.', undo); }, 'quiet'))]);
  }
  function splitStep(pid, sid) {
    const x = PM.project(pid)?.steps.find((s) => s.id === sid);
    if (!x) return;
    const count = Math.min(8, Math.max(2, Math.ceil(x.mins / 30))), box = h('div', { class: 'parts' });
    const add = (text, m) => {
      const row = h('div', { class: 'part' }, h('input', { maxLength: 200, value: text, 'aria-label': 'Step' }), Object.assign(minsInput(m), { ariaLabel: 'Minutes' }),
        h('button', { type: 'button', class: 'close-btn', 'aria-label': 'Remove this part', onclick: () => row.remove() }, '×'));
      box.append(row);
    };
    for (let i = 0; i < count; i++) add(PM.clip(x.text, 185) + ', part ' + (i + 1), Math.max(1, Math.round(x.mins / count)));
    popup('Split into smaller steps', (close) => [h('p', {}, 'Small steps are easier to start. ' + x.text + ' is ' + minsText(x.mins) + '. Reword these so each one is a clear thing to do.'), form(() => {
      const parts = [...box.children].map((r) => ({ text: r.children[0].value, mins: r.children[1].value })).filter((r) => r.text.trim());
      if (!parts.length) return 'Write at least one step.';
      if (parts.some((r) => !(+r.mins >= 1 && +r.mins <= 600))) return 'Each step needs its minutes, 1 to 600.';
      if (!PM.splitStep(pid, sid, parts)) return notSaved;
      close();
    }, 'Split it', box, btn('+ Another part', () => add('', 10), 'small'))]);
  }

  // Finishing a step. On the 100-day project it offers to tick today, and never does it by itself.
  function finish(pid, sid) {
    if (!PM.finishStep(pid, sid, true)) { toast(notSaved); return; }
    const p = PM.project(pid), t = PM.today(), n = PM.nextStep(p), no = pid === PM.state.main ? PM.dayNo(p, t) : 0;
    refresh();
    const undo = () => PM.finishStep(pid, sid, false);
    if (!no || p.ticks[t]) { toast(n ? 'Done. Next: ' + n.text + ' (' + minsText(n.mins) + ')' : 'Done. That was the last step.', undo); return; }
    popup('Step done', (close) => [h('p', {}, 'Tick today too? It\'s day ' + no + ' of 100.'),
      h('div', { class: 'actions' }, btn('Tick day ' + no, () => { PM.setDay(t, true); close(); toast('Day ' + no + ' ticked.'); }, 'solid'), btn('Not now', close),
        btn('Undo the step', () => { undo(); close(); }, 'quiet')),
      n && h('p', { class: 'muted' }, 'Next small step: ' + n.text + ' (' + minsText(n.mins) + ')')]);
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
    if (!PM.state.projects.length) { el.append(...welcome()); return; }
    if (!PM.state.setup && !p && PM.found().length) el.append(...welcome());
    const lead = active.find((x) => PM.nextStep(x)) || active[0], first = h('div', { class: 'col-first' }), left = h('div', { class: 'col-rest' }), right = h('div', { class: 'col-days' });
    if (lead) {
      const n = PM.nextStep(lead), later = lead.steps.filter((x) => !x.done && x !== n).slice(0, 2);
      first.append(h('section', { class: 'hero' }, h('p', { class: 'hero-label' }, 'Your next small step'),
        n ? [h('h2', {}, n.text), h('p', { class: 'hero-time' }, h('b', {}, minsText(n.mins)), n.due && h('span', {}, dueText(n.due))),
          h('div', { class: 'actions' }, btn('Done', () => finish(lead.id, n.id), 'big'), n.mins > 30 && btn('Split it', () => splitStep(lead.id, n.id), 'clear')),
          h('p', { class: 'hero-from' }, 'For ' + lead.title + (lead.why ? '. ' + lead.why : ''))]
          : [h('h2', {}, 'What\'s one small thing you could do next?'), h('p', {}, 'For ' + lead.title), h('div', { class: 'actions' }, h('a', { class: 'btn big', href: '#project-' + lead.id }, 'Add a step'))]));
      if (later.length) left.append(h('section', { class: 'card' }, h('div', { class: 'row' }, h('h3', {}, 'After that'), h('a', { class: 'more', href: '#project-' + lead.id }, 'All steps')),
        h('ol', { class: 'after' }, later.map((x) => h('li', {}, h('span', {}, x.text), h('small', {}, minsText(x.mins)))))));
    } else first.append(h('section', { class: 'card' }, h('h3', {}, 'Nothing is active right now'), h('p', {}, 'That\'s fine. Pick a project when you\'re ready.'), h('div', { class: 'actions' }, h('a', { class: 'btn', href: '#projects' }, 'See projects'))));
    if (p && p.start) right.append(hundredCard(p), yearCard(p));
    else right.append(h('section', { class: 'card' }, h('h3', {}, 'Your 100-day project'), h('p', {}, 'Pick one main project to work on a little each day.'), h('div', { class: 'actions' }, h('a', { class: 'btn', href: '#hundred' }, 'Choose it'))));
    const rest = active.filter((x) => x !== lead);
    if (rest.length) {
      left.append(h('h3', { class: 'sub-heading' }, 'Smaller projects'), ...rest.map((x) => {
        const n = PM.nextStep(x);
        return h('div', { class: 'card row' }, h('a', { class: 'step-main plain', href: '#project-' + x.id }, h('small', { class: 'muted' }, x.title), h('b', {}, n ? n.text : 'Add a next step'), n && h('small', {}, stepMeta(n))),
          n && btn('Done', () => finish(x.id, n.id), '', { 'aria-label': 'Done: ' + n.text }));
      }));
    }
    el.append(h('div', { class: 'cols' }, first, right, left));
  }
  const stat = (n, label) => h('div', { class: 'stat' }, h('b', {}, String(n)), h('span', {}, label));
  function hundredCard(p) {
    const t = PM.today(), n = PM.dayDiff(p.start, t) + 1, count = PM.ticked(p).length, on = !!p.ticks[t], monday = PM.addDays(t, -((PM.parseIso(t).getDay() + 6) % 7));
    return h('section', { class: 'card days' }, h('div', { class: 'row' }, h('h3', {}, p.title), p.status !== 'active' && h('span', { class: 'tag' }, STATUS[p.status])),
      n < 1 ? h('p', {}, 'Day 1 is ' + day(p.start) + ', in ' + plural(1 - n, 'day') + '.')
        : n > 100 ? h('p', {}, 'The 100 days finished ' + day(PM.lastDay(p)) + '. You ticked ' + plural(count, 'day') + '.')
          : [h('p', { class: 'daynow' }, 'Day ', h('b', {}, String(n)), ' of 100'),
            h('div', { class: 'stats' }, stat(100 - n, 100 - n === 1 ? 'day left' : 'days left'), stat(count, count === 1 ? 'day ticked' : 'days ticked')),
            h('p', { class: 'week-label' }, 'This week'), h('div', { class: 'weeks week-now' }, WEEK.map((d) => h('span', { class: 'dow' }, d)), WEEK.map((_, i) => { const d = PM.addDays(monday, i); return PM.dayNo(p, d) ? cell(p, d) : h('span'); }))],
      h('div', { class: 'actions' }, n >= 1 && n <= 100 && btn(on ? 'Today is ticked ✓' : 'Tick today', () => { on ? editDay(t) : (PM.setDay(t, true), refresh(), toast('Day ' + n + ' ticked.', () => PM.setDay(t, false))); }, 'hundred-on'),
        h('a', { class: 'btn', href: '#hundred' }, 'All 100 days')));
  }
  // Three 100-day projects with a break of up to 14 days after the first two, and the rest of the year free.
  function yearCard(p) {
    const parts = [['This project', 100, 'p'], ['Break', 14, 'b'], ['Second', 100, 'p'], ['Break', 14, 'b'], ['Third', 100, 'p'], ['Yours', 37, 'f']];
    const at = PM.dayDiff(p.start, PM.today()), end = PM.lastDay(p);
    return h('section', { class: 'card year' }, h('h3', {}, 'Your year: three big projects'),
      h('div', { class: 'yearbar', 'aria-hidden': 'true' }, parts.map(([, n, c], i) => h('i', { class: c + (i ? '' : ' now'), style: 'flex:' + n }, c === 'p' ? String(i / 2 + 1) : '')), at >= 0 && at < 365 && h('u', { style: 'left:' + (at / 3.65) + '%' })),
      h('dl', {}, h('dt', {}, 'Now'), h('dd', {}, p.title + ', until ' + day(end)), h('dt', {}, 'Then'), h('dd', {}, 'A 1 to 2 week break to reflect and pick the next one'), h('dt', {}, 'After three'), h('dd', {}, 'Holiday and family, once your money and project goals are met')));
  }
  const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  function cell(p, d) {
    const t = PM.today(), n = PM.dayNo(p, d), on = !!p.ticks[d], when = d < t ? 'past' : d === t ? 'today' : 'future';
    return h('button', { type: 'button', class: 'cell ' + when + (on ? ' on' : ''), disabled: when === 'future', onclick: () => editDay(d),
      'aria-label': 'Day ' + n + ', ' + day(d) + (on ? ', ticked' : '') + (p.notes[d] ? ', has a note' : '') },
    h('b', {}, String(n)), h('small', {}, day(d, { day: 'numeric', month: 'short' })), p.notes[d] && h('i', { class: 'note-dot' }));
  }
  const bar = (n) => h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Days ticked', 'aria-valuenow': n, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: 'width:' + n + '%' }));
  function welcome() {
    const list = PM.found();
    return [h('section', { class: 'card hero' }, h('h2', {}, list.length ? 'You already have a 100-day project' : 'What are you working on?'),
      list.length ? [foundList(list), h('p', {}, 'Nothing has been changed. Bring it in here?'),
        h('div', { class: 'actions' }, btn('Take a look', bringIn, 'solid'), btn('Not now', () => { PM.setOption('setup', true); refresh(); }))]
        : [h('p', {}, 'Add your main 100-day project, or start with something smaller.'), lifeNote(),
          h('div', { class: 'actions' }, btn('100-day project', () => editProject('', { hundred: true }), 'solid'), btn('Smaller project', () => editProject()))])];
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
      close(); location.hash = 'home'; toast('Brought in. Now add one small step.');
    }, 'Bring it in', picks.length > 1 && h('fieldset', {}, h('legend', {}, 'Which one is right?'), picks.map((f, i) => h('label', { class: 'check' }, radios[i], h('span', {}, f.title + ', ' + (f.start ? 'day 1 on ' + day(f.start) : 'no start date') + ' (' + f.from + ')')))),
      field('Day 1', date), effect)]);
  }

  // ---- The 100 days ----
  function drawHundred(el) {
    const p = PM.main();
    if (!p || !p.start) { el.append(h('h2', {}, '100 days'), h('p', {}, 'Pick a main project to start its 100 days.'), h('div', { class: 'actions' }, btn('New 100-day project', () => editProject('', { hundred: true }), 'solid'), PM.state.projects.length > 0 && h('a', { class: 'btn', href: '#settings' }, 'Pick one I have'))); return; }
    const t = PM.today(), n = PM.dayDiff(p.start, t) + 1, count = PM.ticked(p).length, view = PM.state.view;
    el.append(h('h2', {}, p.title), p.why && h('p', { class: 'why' }, p.why),
      h('div', { class: 'stats four' }, n >= 1 && n <= 100 && stat(n, 'day of 100'), stat(count + '%', 'complete'), n >= 1 && n <= 100 && stat(100 - n, 'days left'), stat(count, 'ticked')), bar(count),
      h('p', { class: 'muted small' }, 'Day 1: ' + day(p.start) + '. Day 100: ' + day(PM.lastDay(p)) + '. Tap today or a past day to tick it or add a note.'), viewPicker());
    if (view !== 'grid') {
      const offset = (PM.parseIso(p.start).getDay() + 6) % 7; // Monday first
      el.append(h('div', { class: 'weeks' }, WEEK.map((d) => h('span', { class: 'dow' }, d)),
        Array.from({ length: offset }, () => h('span')), Array.from({ length: 100 }, (_, i) => cell(p, PM.addDays(p.start, i)))));
    }
    if (view !== 'weeks') el.append(h('div', { class: 'grid100' }, Array.from({ length: 100 }, (_, i) => cell(p, PM.addDays(p.start, i)))));
    el.append(h('p', { class: 'muted small' }, 'A dot means the day has a note.'), h('h3', { class: 'sub-heading' }, 'Colour'), colourPicker());
  }
  const segment = (label, value, options, pick) => h('div', { class: 'segmented', role: 'group', 'aria-label': label }, Object.entries(options).map(([v, text]) =>
    h('button', { type: 'button', class: v === value ? 'active' : '', 'aria-pressed': String(v === value), onclick: () => { pick(v); refresh(); } }, text)));
  const viewPicker = () => segment('100-day view', PM.state.view, { weeks: 'Weeks', grid: 'Grid', both: 'Both' }, (v) => PM.setOption('view', v));
  const COLOURS = { Teal: '#0f9d8a', Green: '#2e9e44', Orange: '#e8710a', Red: '#d93a3a', Pink: '#d6408f', Purple: '#7c4ddb', Blue: '#2563eb' };
  const colourPicker = () => h('div', { class: 'swatches', role: 'group', 'aria-label': '100-day colour' }, Object.entries(COLOURS).map(([name, c]) =>
    h('button', { type: 'button', class: 'swatch', style: 'background:' + c, 'aria-label': name, 'aria-pressed': String(PM.state.colour === c), onclick: () => { PM.setOption('colour', c); refresh(); } })),
  h('label', { class: 'swatch own', title: 'Your own colour' }, h('input', { type: 'color', value: PM.state.colour, 'aria-label': 'Your own colour', onchange: (e) => { PM.setOption('colour', e.target.value); refresh(); } }), '+'));
  function editDay(d) {
    const p = PM.main(), n = PM.dayNo(p, d), on = !!p.ticks[d], note = h('textarea', { rows: 4, maxLength: 2000, value: p.notes[d] || '', placeholder: 'What did you do or learn? (optional)' });
    const save = (tick) => { if (!PM.setDay(d, tick, note.value)) { toast(notSaved); return; } dlg.close(); };
    popup('Day ' + n + ', ' + (d === PM.today() ? 'today' : day(d)), () => h('div', { class: 'form' }, field('Note', note),
      h('div', { class: 'actions' }, btn(on ? 'Save note' : 'Tick this day', () => save(true), 'solid'), on ? btn('Untick', () => save(false)) : btn('Only save the note', () => save(false)))));
  }

  // ---- Things that need a decision, at the top of every screen ----
  const URLS = { life: '../My-Life/#goals', calendar: '../Calander-app/' };
  function drawIssues() {
    const p = PM.main(), box = $('issues'), show = [];
    const card = (title, text, ...acts) => show.push(h('section', { class: 'card notice' }, h('h3', {}, title), text.map((t) => (typeof t === 'string' ? h('p', {}, t) : t)), acts.length > 0 && h('div', { class: 'actions' }, acts)));
    const settle = (pick) => () => { PM.settleCycle(pick); refresh(); };
    const pair = (a, b) => h('ul', { class: 'found' }, [a, b].map((x) => h('li', {}, h('b', {}, x[0]), h('span', {}, x[1]), h('span', { class: 'small' }, 'Day 1: ' + day(x[2]) + ' · ' + plural(x[3], 'ticked day')))));
    PM.issues.forEach((i) => {
      if (i.kind === 'own-bad') card('Your projects can\'t be read', ['The saved data looks damaged. Nothing has been changed or deleted. Starting again keeps the damaged copy on this device.'], btn('Start again and keep a copy', () => { PM.startFresh(); refresh(); }));
      if (i.kind === 'cycle-bad') card('Calendar\'s 100 days can\'t be read', ['So nothing is being written there. Your ticks are still saved here. Opening Calendar and setting its 100-day cycle again should fix it.'], h('a', { class: 'btn', href: URLS.calendar }, 'Open Calendar'));
      if (i.kind === 'events-bad') card('Calendar\'s list can\'t be read', ['So your deadlines aren\'t being sent there, and nothing in it has been changed.'], h('a', { class: 'btn', href: URLS.calendar }, 'Open Calendar'));
      if (i.kind === 'cycle-stopped') card('Calendar has no 100-day cycle now', ['It may have been stopped there. Your days are safe here. Put ' + p.title + ' back in Calendar?'], btn('Put it back', settle('here'), 'solid'), btn('Leave it off', settle('calendar')));
      if (i.kind === 'cycle-differs') {
        const c = i.cycle, name = PM.sameTitle(c.title, p.title), other = !name && c.start !== p.start;
        card('Which one is right?', ['Calendar and this app have different 100-day projects.', pair(['This app', p.title, p.start, PM.ticked(p).length], ['Calendar', c.title, c.start, Object.keys(PM.trues(c.days)).length]),
          name ? 'Ticks from both are kept, whichever you pick.' : other ? 'If you pick Calendar\'s, ' + p.title + ' stays in your list with its ticks and notes.' : 'Your notes are kept, whichever you pick.'],
        btn('Use this app\'s', settle('here'), 'solid'), btn('Use Calendar\'s', settle('calendar')));
      }
      if (i.kind === 'cycle-ticks') card('Calendar is missing some ticks', [plural(i.missing.length, 'day') + ' ticked here ' + (i.missing.length === 1 ? 'isn\'t' : 'aren\'t') + ' ticked in Calendar. The cycle may have been started again there.'], btn('Keep all my ticks', settle('here'), 'solid'), btn('Use Calendar\'s ticks', settle('calendar')));
      if (i.kind === 'life-bad' && location.hash === '#settings') card('My Life can\'t be read', ['Nothing in it has been changed. Open My Life to check it\'s working.'], h('a', { class: 'btn', href: URLS.life }, 'Open My Life'));
      if (i.kind === 'life-differs' && hideLife !== i.start + p.start) card('My Life has a different start date', ['My Life says day 1 is ' + day(i.start) + '. This app says ' + day(p.start) + '. Mini Me uses My Life\'s date first, so he may show a different day number.', 'To keep this app\'s date, change it in My Life.'],
        h('a', { class: 'btn', href: URLS.life }, 'Open My Life'), btn('Use My Life\'s date', () => { PM.setStart(i.start); refresh(); }), btn('Not now', () => { hideLife = i.start + p.start; refresh(); }, 'quiet'));
      if (i.kind === 'full') card('Something could not be saved', ['This device\'s storage may be full.']);
      if (i.kind === 'events-restored') toast('Calendar had a different deadline for ' + i.titles.join(', ') + '. Deadlines are changed here, so this app\'s date was put back.');
    });
    box.replaceChildren(...show);
  }
  let hideLife = '';

  // ---- Settings. Every setting found on another screen is here too. ----
  function drawSettings() {
    const p = PM.main(), row = (label, ...x) => h('div', { class: 'setting-row' }, h('span', { class: 'setting-label' }, label), ...x);
    const pick = h('select', { 'aria-label': 'Main 100-day project', onchange: () => { PM.setMain(pick.value); refresh(); } }, h('option', { value: '' }, 'None'), PM.sorted().map((x) => h('option', { value: x.id, selected: x.id === PM.state.main }, x.title)));
    const start = p && h('input', { type: 'date', value: p.start, 'aria-label': 'Day 1', onchange: () => { if (PM.isDate(start.value)) { PM.setStart(start.value); refresh(); } } });
    $('mySettings').replaceChildren(h('h3', { class: 'sub-heading' }, '100 days'), row('Main project', pick), p ? row('Day 1', start) : '', row('View', viewPicker()), row('Colour'), colourPicker(),
      h('h3', { class: 'sub-heading' }, 'Your other apps'), ...linkList(),
      h('div', { class: 'actions' }, btn('Look in My Life and Calendar', bringIn), p && PM.state.link.off && btn('Put the 100 days in Calendar', () => { PM.settleCycle('here'); refresh(); })));
  }
  // What each connection is doing, in Settings and on the Your apps screen.
  function links() {
    const kinds = PM.issues.map((i) => i.kind), p = PM.main(), c = PM.readCycle(), ask = kinds.some((k) => k.startsWith('cycle') || k === 'events-bad');
    const due = PM.state.projects.filter((x) => x.status !== 'done' && PM.target(x)).length;
    return [
      { name: 'Calendar', ok: !ask && !!p, url: URLS.calendar, text: ask ? 'Needs your answer above.' : !p ? 'No 100-day project to share yet.' : PM.state.link.off && c.state === 'none' ? 'The 100 days are switched off there.' : 'Tick a day in either app and it shows in both. ' + plural(due, 'deadline') + ' sent there. Your shifts and other events are never touched.' },
      { name: 'My Life', ok: PM.life.state === 'ok' && !kinds.includes('life-differs'), url: URLS.life, text: ({ ok: PM.life.start ? 'Day 1 there is ' + day(PM.life.start) + (kinds.includes('life-differs') ? ', which is different from here.' : ', the same as here.') : 'Its 100-day project has no start date yet.', none: 'Not set up on this phone and browser.', unsure: 'This browser can\'t check it safely.', bad: 'It can\'t be read, and nothing in it was changed.' })[PM.life.state].replace(', the same as here.', p && p.start === PM.life.start ? ', the same as here.' : '.') + ' It is only read, never changed.' },
      { name: 'Mini Me', ok: true, url: '../My-Life/mini-me/', text: 'Your projects, next steps and days are saved for him after every change. Once he is updated he can say them. He does the reminders.' },
    ];
  }
  const linkList = () => links().map((x) => h('p', { class: 'small' }, h('b', {}, x.name + ': '), x.text));
  function drawApps(el) {
    const p = PM.main(), sum = PM.summary().projects;
    el.append(h('h2', {}, 'Your apps, together'), h('p', { class: 'muted' }, 'Projects, steps and dates are changed here. The others keep up by themselves on this phone and browser.'),
      ...links().map((x) => h('section', { class: 'card' }, h('div', { class: 'row' }, h('h3', {}, x.name), h('span', { class: 'tag' + (x.ok ? ' good' : '') }, x.ok ? 'Working' : 'Look')), h('p', {}, x.text),
        x.name === 'Mini Me' && sum.length > 0 && h('ul', { class: 'found' }, sum.filter((s) => s.status === 'active').map((s) => h('li', {}, h('b', {}, s.title), h('span', {}, s.next ? 'Next: ' + s.next.text + ', ' + minsText(s.next.mins) : 'No next step'), h('span', { class: 'small' }, s.percent + '%' + (s.lastWorked ? ' · last worked ' + day(s.lastWorked) : '')))))
      )),
      h('div', { class: 'actions' }, btn('Look in My Life and Calendar', bringIn), p && PM.state.link.off && btn('Put the 100 days in Calendar', () => { PM.settleCycle('here'); refresh(); })));
  }

  // ---- Screens (must match the screen-<name> ids and menu links) ----
  const DRAW = { home: drawHome, projects: drawProjects, project: drawProject, hundred: drawHundred, apps: drawApps };
  const SCREENS = ['home', 'projects', 'project', 'hundred', 'apps', 'gallery', 'values', 'contact', 'settings', 'about'];
  function where() {
    const hash = location.hash.slice(1);
    if (hash.startsWith('project-')) return ['project', hash.slice(8)];
    return [SCREENS.includes(hash) ? hash : 'home', ''];
  }
  function draw() {
    if (dragNow) return;
    const [name, id] = where(), el = $('screen-' + name);
    document.documentElement.style.setProperty('--hundred', PM.state.colour);
    document.documentElement.style.setProperty('--on-hundred', darkText(PM.state.colour) ? '#111111' : '#ffffff');
    drawIssues();
    if (DRAW[name]) { const box = h('div'); if (!PM.issues.some((i) => i.kind === 'own-bad')) DRAW[name](box, id); el.replaceChildren(box); }
    if (name === 'settings') drawSettings();
  }
  const darkText = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.25; };
  function refresh() { draw(); }
  function showScreen() {
    const [name] = where();
    SCREENS.forEach((s) => $('screen-' + s).classList.toggle('active', s === name));
    document.querySelectorAll('.nav-link, .tab').forEach((a) => { const on = a.dataset.screen === (name === 'project' ? 'projects' : name); a.classList.toggle('active', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    window.setMenu(false);
    if (dlg.open) dlg.close();
    draw();
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', showScreen);

  // Look again whenever the app comes back, another app saves something, or the day changes.
  // Typing in a field on the page is left alone until you are finished with it.
  const typing = () => !dlg.open && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !!document.activeElement.closest('.screen');
  function again() { PM.sync(); if (!typing()) refresh(); else drawIssues(); }
  const comeBack = () => PM.readLife().then(again);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) comeBack(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) comeBack(); });
  window.addEventListener('storage', (e) => { if (e.key === null || [PM.KEYS.own, PM.KEYS.cycle, PM.KEYS.events].includes(e.key)) again(); });
  let lastDay = PM.today();
  setInterval(() => { if (PM.today() !== lastDay) { lastDay = PM.today(); again(); } }, 30000);

  // The app may only reload itself when there is nothing half-typed.
  window.appBusy = () => dlg.open || dragNow || typing() || !!draft.text;
  PM.sync();
  showScreen();
  comeBack();
})();
