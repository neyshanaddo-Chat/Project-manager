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
        isMain && h('p', {}, 'Its 100 days will also go from Calendar and Mini Me.'),
        h('div', { class: 'form-actions' }, btn('Delete it', () => { const undo = PM.removeProject(id); shut(); location.hash = 'projects'; toast('Deleted ' + p.title + '.', undo); }, 'solid'), btn('Keep it', shut))]);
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
      h('section', { class: 'card' }, h('div', { class: 'row' }, h('h2', {}, p.title), btn('Change', () => editProject(id))),
      p.why && h('p', {}, p.why),
      h('p', { class: 'muted' }, [t && 'Target ' + day(t), open.length && plural(open.length, 'step') + ' left, ' + minsText(open.reduce((a, x) => a + x.mins, 0))].filter(Boolean).join(' · ')),
      h('div', { class: 'segmented full', role: 'group', 'aria-label': 'Status' }, Object.keys(STATUS).map((s) =>
        h('button', { type: 'button', class: p.status === s ? 'active' : '', 'aria-pressed': String(p.status === s), onclick: () => { PM.setStatus(id, s); refresh(); } }, STATUS[s]))),
      PM.state.main === id && h('div', { class: 'form-actions' }, h('a', { class: 'btn', href: '#hundred' }, 'Open the 100 days'))));
    const list = h('ol', { class: 'steps', 'aria-label': 'Steps, first one is next' }, open.map((x, i) => stepRow(p, x, i)));
    dragging(list, (ids) => { PM.orderSteps(id, ids); refresh(); });
    el.append(h('section', { class: 'card' }, h('h2', {}, 'Steps'), open.length ? list : h('p', { class: 'muted' }, 'No steps left. Add one small thing to do next.')), addStepForm(p));
    if (done.length) {
      el.append(h('details', { class: 'card finished', open: openDone, ontoggle: (e) => { openDone = e.target.open; } }, h('summary', {}, plural(done.length, 'finished step')),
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
    return h('form', { class: 'form card add', novalidate: true, onsubmit: (e) => {
      e.preventDefault();
      const problem = !text.value.trim() ? 'Write the step first.' : !minsOk(mins) ? 'How many minutes? 1 to 600.' : badDate(due) ? 'Check the due date.' : '';
      if (problem) { error.textContent = problem; return; }
      if (!PM.addSteps(p.id, [{ text: text.value, mins: mins.value, due: due.value }])) { error.textContent = notSaved; return; }
      const big = +mins.value > 30;
      draft = { pid: p.id, text: '', mins: 10, due: '' };
      refresh();
      if (big) splitStep(p.id, PM.project(p.id).steps.slice(-1)[0].id); else $('newStep')?.focus({ preventScroll: true });
    } }, field('New step', text), h('div', { class: 'two' }, field('Minutes', mins), field('Due (optional)', due)), error, h('button', { type: 'submit', class: 'btn solid' }, 'Add step'));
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
    }, 'Save', field('Step', text), h('div', { class: 'two' }, field('Minutes', mins), field('Due (optional)', due))),
    h('div', { class: 'form-actions' }, btn('Split into smaller steps', () => splitStep(pid, sid), 'quiet'),
      btn('Delete step', () => { const undo = PM.removeStep(pid, sid); close(); toast('Step deleted.', undo); }, 'quiet'))]);
  }
  function splitStep(pid, sid) {
    const x = PM.project(pid)?.steps.find((s) => s.id === sid);
    if (!x) return;
    const count = Math.min(8, Math.max(2, Math.ceil(x.mins / 30))), box = h('div', { class: 'parts' });
    const add = (text, m) => {
      const row = h('div', { class: 'part' }, h('input', { maxLength: 200, value: text, 'aria-label': 'Step' }), Object.assign(minsInput(m), { ariaLabel: 'Minutes' }),
        h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Remove this part', onclick: () => row.remove() }, '×'));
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
      h('div', { class: 'form-actions' }, btn('Tick day ' + no, () => { PM.setDay(t, true); close(); toast('Day ' + no + ' ticked.'); }, 'solid'), btn('Not now', close),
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
      first.append(yard(n ? [h('p', { class: 'small' }, 'Our next small step'), h('h2', {}, n.text), h('p', { class: 'time' }, h('b', {}, minsText(n.mins)), n.due && h('span', { class: 'small' }, dueText(n.due))),
        h('div', { class: 'form-actions' }, btn('Done', () => finish(lead.id, n.id), 'solid big'), n.mins > 30 && btn('Split it', () => splitStep(lead.id, n.id)))]
        : [h('h2', {}, 'What\'s one small thing we could do next?'), h('div', { class: 'form-actions' }, h('a', { class: 'btn solid', href: '#project-' + lead.id }, 'Add a step'))],
      'For ' + lead.title + (lead.why ? '. ' + lead.why : '')));
      if (later.length) left.append(h('section', { class: 'card' }, h('div', { class: 'row' }, h('h3', {}, 'After that'), h('a', { class: 'more', href: '#project-' + lead.id }, 'All steps')),
        h('ol', { class: 'after' }, later.map((x) => h('li', {}, h('span', {}, x.text), h('small', {}, minsText(x.mins)))))));
    } else first.append(h('section', { class: 'card' }, h('h3', {}, 'Nothing is active right now'), h('p', {}, 'That\'s fine. Pick a project when you\'re ready.'), h('div', { class: 'form-actions' }, h('a', { class: 'btn', href: '#projects' }, 'See projects'))));
    if (p && p.start) right.append(hundredCard(p), yearCard(p));
    else right.append(h('section', { class: 'card' }, h('h3', {}, 'Your 100-day project'), h('p', {}, 'Pick one main project to work on a little each day.'), h('div', { class: 'form-actions' }, h('a', { class: 'btn', href: '#hundred' }, 'Choose it'))));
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
  // Mini Me in his backyard, saying what is next. The pictures come from his app.
  const yard = (said, below) => h('section', { class: 'yard' }, h('img', { class: 'him', src: 'art/mini-me.svg', alt: 'Mini Me' }), h('div', { class: 'say' }, said), below && h('p', { class: 'yard-for' }, below));
  const stat = (n, label) => h('div', { class: 'stat' }, h('b', {}, String(n)), h('span', {}, label));
  function hundredCard(p) {
    const t = PM.today(), n = PM.dayDiff(p.start, t) + 1, count = PM.ticked(p).length, on = !!p.ticks[t], monday = PM.addDays(t, -((PM.parseIso(t).getDay() + 6) % 7));
    return h('section', { class: 'card days' }, h('div', { class: 'row' }, h('h2', {}, p.title), p.status !== 'active' && h('span', { class: 'tag' }, STATUS[p.status])),
      n < 1 ? h('p', {}, 'Day 1 is ' + day(p.start) + ', in ' + plural(1 - n, 'day') + '.')
        : n > 100 ? h('p', {}, 'The 100 days finished ' + day(PM.lastDay(p)) + '. You ticked ' + plural(count, 'day') + '.')
          : [h('div', { class: 'cycle-head' }, ring(count), h('div', {}, h('p', { class: 'daynow' }, 'Day ' + n + ' of 100'), h('p', { class: 'muted' }, plural(100 - n, 'day') + ' left'), h('p', { class: 'muted' }, plural(count, 'day') + ' ticked'))),
            h('p', { class: 'week-label' }, 'This week'), h('div', { class: 'weeks week-now' }, WEEK.map((d) => h('span', { class: 'dow' }, d)), WEEK.map((_, i) => { const d = PM.addDays(monday, i); return PM.dayNo(p, d) ? cell(p, d) : h('span'); }))],
      h('div', { class: 'form-actions' }, n >= 1 && n <= 100 && btn(on ? 'Today is ticked ✓' : 'Tick today', () => { on ? editDay(t) : (PM.setDay(t, true), refresh(), toast('Day ' + n + ' ticked.', () => PM.setDay(t, false))); }, on ? '' : 'solid'),
        h('a', { class: 'btn', href: '#hundred' }, 'All 100 days')));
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
  function cell(p, d) {
    const t = PM.today(), n = PM.dayNo(p, d), on = !!p.ticks[d], when = d < t ? 'past' : d === t ? 'today' : 'future';
    return h('button', { type: 'button', class: 'cell ' + when + (on ? ' on' : ''), disabled: when === 'future', onclick: () => editDay(d),
      'aria-label': 'Day ' + n + ', ' + day(d) + (on ? ', ticked' : '') + (p.notes[d] ? ', has a note' : '') },
    h('b', {}, String(n)), h('small', {}, day(d, { day: 'numeric', month: 'short' })), p.notes[d] && h('i', { class: 'note-dot' }));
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
      close(); location.hash = 'home'; toast('Brought in. Now add one small step.');
    }, 'Bring it in', picks.length > 1 && h('fieldset', {}, h('legend', {}, 'Which one is right?'), picks.map((f, i) => h('label', { class: 'check' }, radios[i], h('span', {}, f.title + ', ' + (f.start ? 'day 1 on ' + day(f.start) : 'no start date') + ' (' + f.from + ')')))),
      field('Day 1', date), effect)]);
  }

  // ---- The 100 days ----
  function drawHundred(el) {
    const p = PM.main();
    if (!p || !p.start) { el.append(h('section', { class: 'card' }, h('h2', {}, '100 days'), h('p', {}, 'Pick a main project to start its 100 days.'), h('div', { class: 'form-actions' }, btn('New 100-day project', () => editProject('', { hundred: true }), 'solid'), PM.state.projects.length > 0 && h('a', { class: 'btn', href: '#settings' }, 'Pick one I have')))); return; }
    const t = PM.today(), n = PM.dayDiff(p.start, t) + 1, count = PM.ticked(p).length, view = PM.state.view;
    el.append(h('section', { class: 'card big-ring' }, h('div', { class: 'cycle-head' }, ring(count), h('div', {}, h('h2', {}, n < 1 ? 'Starts ' + day(p.start) : n > 100 ? 'Finished ' + day(PM.lastDay(p)) : 'Day ' + n + ' of 100'), h('p', {}, p.title),
      h('p', { class: 'muted' }, [n >= 1 && n <= 100 && plural(100 - n, 'day') + ' left', plural(count, 'day') + ' ticked'].filter(Boolean).join(', ')), h('p', { class: 'muted small' }, day(p.start) + ' to ' + day(PM.lastDay(p)))))));
    const box = h('section', { class: 'card' }, h('h2', {}, 'Your 100 days'), viewPicker(), h('p', { class: 'muted small' }, 'Tap today or a past day to tick it or add a note. A dot means it has a note.'));
    el.append(box);
    if (view !== 'grid') {
      const offset = (PM.parseIso(p.start).getDay() + 6) % 7; // Monday first
      box.append(h('div', { class: 'weeks' }, WEEK.map((d) => h('span', { class: 'dow' }, d)),
        Array.from({ length: offset }, () => h('span')), Array.from({ length: 100 }, (_, i) => cell(p, PM.addDays(p.start, i)))));
    }
    if (view !== 'weeks') box.append(h('div', { class: 'grid100' }, Array.from({ length: 100 }, (_, i) => cell(p, PM.addDays(p.start, i)))));
    box.append(h('h3', {}, 'Colour'), colourPicker());
    el.append(yearCard(p));
  }
  const segment = (label, value, options, pick) => h('div', { class: 'segmented', role: 'group', 'aria-label': label }, Object.entries(options).map(([v, text]) =>
    h('button', { type: 'button', class: v === value ? 'active' : '', 'aria-pressed': String(v === value), onclick: () => { pick(v); refresh(); } }, text)));
  const viewPicker = () => segment('100-day view', PM.state.view, { weeks: 'Weeks', grid: 'Grid', both: 'Both' }, (v) => PM.setOption('view', v));
  const COLOURS = { Green: '#22a155', Yellow: '#ffd43b', Orange: '#f08c2e', Red: '#d6321f', Pink: '#e0639b', Purple: '#8a63d2', Blue: '#2f6bde' };
  const colourPicker = () => h('div', { class: 'swatches', role: 'group', 'aria-label': '100-day colour' }, Object.entries(COLOURS).map(([name, c]) =>
    h('button', { type: 'button', class: 'swatch', style: 'background:' + c, 'aria-label': name, 'aria-pressed': String(PM.state.colour === c), onclick: () => { PM.setOption('colour', c); refresh(); } })),
  h('label', { class: 'swatch own', title: 'Your own colour' }, h('input', { type: 'color', value: PM.state.colour, 'aria-label': 'Your own colour', onchange: (e) => { PM.setOption('colour', e.target.value); refresh(); } }), '+'));
  function editDay(d) {
    const p = PM.main(), n = PM.dayNo(p, d), on = !!p.ticks[d], note = h('textarea', { rows: 4, maxLength: 2000, value: p.notes[d] || '', placeholder: 'What did you do or learn? (optional)' });
    const save = (tick) => { if (!PM.setDay(d, tick, note.value)) { toast(notSaved); return; } dlg.close(); };
    popup('Day ' + n + ', ' + (d === PM.today() ? 'today' : day(d)), () => h('div', { class: 'form' }, field('Note', note),
      h('div', { class: 'form-actions' }, btn(on ? 'Save note' : 'Tick this day', () => save(true), 'solid'), on ? btn('Untick', () => save(false)) : btn('Only save the note', () => save(false)))));
  }

  // ---- Things that need a decision, at the top of every screen ----
  function drawIssues() {
    const p = PM.main(), box = $('issues'), show = [];
    const card = (title, text, ...acts) => show.push(h('section', { class: 'card notice' }, h('h3', {}, title), text.map((t) => (typeof t === 'string' ? h('p', {}, t) : t)), acts.length > 0 && h('div', { class: 'form-actions' }, acts)));
    PM.issues.forEach((i) => {
      if (i.kind === 'own-bad') card('Your projects can\'t be read', ['The saved data looks damaged. Nothing has been changed or deleted. Starting again keeps the damaged copy on this device.'], btn('Start again and keep a copy', () => { PM.startFresh(); refresh(); }));
      if (i.kind === 'cycle-bad') card('The 100 days in Calendar can\'t be read', ['Nothing has been written over it. Your ticks are safe here. Put this app\'s 100 days there? The damaged copy is kept on this device.'], btn('Put mine there', () => { if (!PM.replaceCycle()) toast(notSaved); refresh(); }, 'solid'));
      if (i.kind === 'events-bad') card('Calendar\'s list can\'t be read', ['So your deadlines aren\'t being sent there, and nothing in it has been changed.'], h('a', { class: 'btn', href: '../Calander-app/' }, 'Open Calendar'));
      if (i.kind === 'cycle-extra') card(plural(i.dates.length, 'day') + ' ticked somewhere else', [i.dates.slice(0, 6).map((d) => day(d)).join(', ') + (i.dates.length > 6 ? ' and more' : '') + '. This app is in charge, so ' + (i.dates.length === 1 ? 'it isn\'t' : 'they aren\'t') + ' ticked unless you say so.'],
        btn(i.dates.length === 1 ? 'Tick it here' : 'Tick them here', () => { PM.settleExtra(true); refresh(); }, 'solid'), btn('Leave as is', () => { PM.settleExtra(false); refresh(); }));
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
    const start = p && h('input', { type: 'date', value: p.start, 'aria-label': 'Day 1', onchange: () => { if (PM.isDate(start.value)) { PM.setStart(start.value); refresh(); } } });
    $('mySettings').replaceChildren(h('h2', {}, '100 days'), row('Main project', pick), p ? row('Day 1', start) : '', row('View', viewPicker()), row('Colour'), colourPicker());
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
    return [SCREENS.includes(hash) ? hash : 'home', ''];
  }
  function draw() {
    if (dragNow) return;
    const [name, id] = where(), el = $('screen-' + name);
    document.documentElement.style.setProperty('--hundred', PM.state.colour);
    document.documentElement.style.setProperty('--on-hundred', darkText(PM.state.colour) ? '#111111' : '#ffffff');
    drawIssues();
    if (DRAW[name]) { const box = h('div', { class: 'stack' }); if (!PM.issues.some((i) => i.kind === 'own-bad')) DRAW[name](box, id); el.replaceChildren(box); }
    if (name === 'settings') drawSettings();
  }
  const darkText = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.25; };
  function refresh() { draw(); }
  // Links from the other apps, straight to one thing:  #day-YYYY-MM-DD   #edit-hundred   #edit-<project id>   #project-<project id>
  function openPart() {
    const m = /^#(day|edit)-(.+)$/.exec(location.hash);
    if (!m) return null;
    const p = PM.main(), id = m[2], go = (hash, fn) => { history.replaceState(null, '', '#' + hash); return fn; };
    if (m[1] === 'day') return go('hundred', p && PM.isDate(id) && PM.dayNo(p, id) && id <= PM.today() ? () => editDay(id) : null);
    if (id !== 'hundred') return go('project-' + id, PM.project(id) ? () => editProject(id) : null);
    if (!p && !PM.state.setup && PM.found().length) return go('home', null); // it asks about the one you already have first
    return go('hundred', () => editProject(p ? p.id : '', { hundred: true }));
  }
  function showScreen() {
    const then = openPart(), [name] = where();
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
  window.appBusy = () => dlg.open || dragNow || typing() || !!draft.text;
  PM.sync();
  showScreen();
  comeBack();
})();
