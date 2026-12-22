// «Проєкти»: спільна робота над одним документом. Кожен бере свою ділянку, усі бачать і можуть правити все,
// текст пишуть у Claude (claude.ai), а тут ділянку можна перехресно перевірити; наприкінці ділянки збираються в один документ.

const PJ = { list: {}, cur: null, sec: null, creating: false, preview: false, saving: null, dirty: false, conflict: false, assemble: false };
const STATUS = { todo: ['Не почато', ''], work: ['В роботі', 'amber'], review: ['На перевірці', 'violet'], done: ['Готово', 'mint'] };
const secsOf = (p) => Object.entries((p && p.sections) || {}).map(([id, s]) => ({ id, ...s, owner: s && s.owner === 'agent' ? '' : s && s.owner })).filter(s => s && s.title !== undefined).sort((a, b) => (a.order || 0) - (b.order || 0));
const ownerName = (e) => e ? nameOf(e) : 'Вільна';
const ownerAv = (e, size = 's') => e ? avatar(e, size, false) : `<div class="av ${size} free" title="Вільна ділянка">+</div>`;
const editingNow = (s) => s && s.editing && s.editing.email && s.editing.email !== me() && Date.now() - (s.editing.at || 0) < 90000 ? s.editing : null;

function renderProjects() {
  if (!chatReady()) {
    $('#main').innerHTML = `<div class="page"><h1>Проєкти</h1><p class="lead">Спільні проєкти працюють через базу команди — ту саму, що й чат. Її ще не підключено.</p>
      <div style="margin-top:20px"><button class="btn" id="pj-set">${isAdmin() ? 'Підключити в налаштуваннях' : 'Відкрити налаштування'}</button></div></div>`;
    $('#pj-set').onclick = () => hub.open('settings'); return;
  }
  if (PJ.cur && PJ.list[PJ.cur]) return renderProject();
  PJ.cur = null;
  const list = Object.entries(PJ.list).map(([id, p]) => ({ id, ...p })).filter(p => p && p.title).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  $('#main').innerHTML = `
    <div class="page">
      <div class="row" style="align-items:flex-end"><div><h1>Проєкти</h1>
        <p class="lead">Один документ — кілька людей. Кожен бере свою ділянку, пише її разом із Claude, тут же перевіряє силами GPT і Gemini, а Orbita збирає все в готовий документ. Бачити й правити можна все — і своє, і чуже.</p></div>
        <span class="grow"></span>${PJ.creating ? '' : `<button class="btn" id="pj-new">${I.plus}Новий проєкт</button>`}</div>
      ${PJ.creating ? `<div class="box form pj-form" style="margin-top:22px;max-width:none">
        <h2 style="margin:0">Новий проєкт</h2>
        <label>Назва<input id="pj-title" placeholder="Наприклад: Комерційна пропозиція для «Альфа-Буд»"></label>
        <label>Мета — що має вийти в кінці<textarea id="pj-goal" rows="3" placeholder="Для кого документ, навіщо, обсяг, тон. Це бачать усі учасники, і це підставляється в підказку для Claude."></textarea></label>
        <label>Ділянки — по одній у рядку<textarea id="pj-secs" rows="5" placeholder="Вступ і про компанію\nОпис рішення\nРозрахунок вартості\nГрафік робіт\nУмови й гарантії"></textarea></label>
        <div class="note">Хто яку ділянку робить, команда вирішує сама: кожен натискає «Взяти собі». Готовий текст із Claude вставляйте у свою ділянку.</div>
        <div class="row"><button class="btn" id="pj-create">Створити</button><button class="btn ghost" id="pj-cancel">Скасувати</button></div>
      </div>` : ''}
      ${list.length ? `<div class="pj-grid">${list.map(p => {
        const ss = secsOf(p), done = ss.filter(s => s.status === 'done').length, mine = ss.filter(s => s.owner === me()).length;
        const owners = [...new Set(ss.map(s => s.owner).filter(Boolean))];
        return `<button class="box pj-card" data-pj="${esc(p.id)}">
          <h2 style="margin:0">${esc(p.title)}</h2>
          ${p.goal ? `<div class="muted pj-goal">${esc(p.goal)}</div>` : ''}
          <div class="bar"><i style="width:${ss.length ? done / ss.length * 100 : 0}%;background:var(--mint)"></i></div>
          <div class="row" style="gap:8px"><span class="dim" style="font-size:13px">Готово ${done} з ${ss.length}${mine ? `, ваших: ${mine}` : ''}</span><span class="grow"></span>
            <span class="avs">${owners.slice(0, 5).map(e => ownerAv(e)).join('')}</span></div>
        </button>`; }).join('')}</div>`
        : PJ.creating ? '' : `<div class="empty" style="margin-top:22px">Поки жодного проєкту. Створіть перший — наприклад, комерційну пропозицію, звіт чи регламент, над яким працюють кілька людей.</div>`}
    </div>`;
  if ($('#pj-new')) $('#pj-new').onclick = () => { PJ.creating = true; renderProjects(); $('#pj-title').focus(); };
  if (PJ.creating) {
    $('#pj-cancel').onclick = () => { PJ.creating = false; renderProjects(); };
    $('#pj-create').onclick = (e) => act(e.currentTarget, async () => {
      const id = await hub.projCreate({ title: $('#pj-title').value, goal: $('#pj-goal').value, sections: $('#pj-secs').value.split('\n') });
      PJ.creating = false; PJ.cur = id; PJ.sec = null; toast('Проєкт створено. Розберіть ділянки');
      setTimeout(renderProjects, 400);
    });
  }
  $$('[data-pj]').forEach(b => b.onclick = () => { PJ.cur = b.dataset.pj; PJ.sec = null; renderProjects(); });
}

function renderProject() {
  const p = PJ.list[PJ.cur]; const ss = secsOf(p);
  if (!PJ.sec || !ss.find(s => s.id === PJ.sec)) PJ.sec = (ss.find(s => s.owner === me()) || ss[0] || {}).id || null;
  const done = ss.filter(s => s.status === 'done').length;
  $('#main').innerHTML = `
    <div class="pjw">
      <aside class="pj-side">
        <button class="link" id="pj-back">← Усі проєкти</button>
        <h2 class="pj-title" id="pj-t" title="Двічі клацніть, щоб перейменувати">${esc(p.title)}</h2>
        <div class="muted pj-goal2" id="pj-goal" title="Двічі клацніть, щоб змінити мету">${p.goal ? esc(p.goal) : '<span class="dim">Мету не вказано — двічі клацніть, щоб додати</span>'}</div>
        <div class="bar" style="margin:12px 0 4px"><i style="width:${ss.length ? done / ss.length * 100 : 0}%;background:var(--mint)"></i></div>
        <div class="dim" style="font-size:12.5px">Готово ${done} з ${ss.length}</div>
        <div class="pj-secs" id="pj-secs">${ss.map(s => { const ed = editingNow(s); return `
          <button class="pj-sec ${PJ.sec === s.id ? 'on' : ''}" data-sec="${esc(s.id)}">${ownerAv(s.owner)}
            <span class="t"><b>${esc(s.title)}</b><span>${esc(ownerName(s.owner))}${ed ? `, ${esc(ed.name || ed.email)} пише…` : ''}</span></span>
            <span class="sdot ${STATUS[s.status || 'todo'][1]}" title="${esc(STATUS[s.status || 'todo'][0])}"></span></button>`; }).join('')}</div>
        <div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="btn ghost small" id="pj-add">${I.plus}Ділянка</button><button class="btn small" id="pj-asm">Зібрати документ</button></div>
        ${p.owner === me() || isAdmin() ? '<button class="link danger-l" id="pj-del" style="margin-top:auto">Видалити проєкт</button>' : ''}
      </aside>
      <section class="pj-main" id="pj-main"></section>
    </div>`;
  $('#pj-back').onclick = () => { leaveSection(); PJ.cur = null; renderProjects(); };
  $$('[data-sec]').forEach(b => b.onclick = () => { leaveSection(); PJ.sec = b.dataset.sec; PJ.preview = false; renderProject(); });
  $('#pj-add').onclick = (e) => { const t = prompt('Назва нової ділянки'); if (t && t.trim()) act(e.currentTarget, async () => { PJ.sec = await hub.projAddSection({ id: PJ.cur, title: t.trim() }); }); };
  $('#pj-asm').onclick = () => openAssemble();
  $('#pj-t').ondblclick = () => { const t = prompt('Назва проєкту', p.title); if (t && t.trim()) hub.projUpdate({ id: PJ.cur, patch: { title: t.trim() } }); };
  $('#pj-goal').ondblclick = () => { const t = prompt('Мета проєкту', p.goal || ''); if (t != null) hub.projUpdate({ id: PJ.cur, patch: { goal: t.trim() } }); };
  if ($('#pj-del')) $('#pj-del').onclick = () => { if (confirm(`Видалити проєкт «${p.title}» з усіма ділянками для всієї команди?`)) act(null, async () => { await hub.projDelete(PJ.cur); PJ.cur = null; renderProjects(); }); };
  renderSection();
}

function renderSection() {
  const el = $('#pj-main'); if (!el) return;
  const p = PJ.list[PJ.cur]; const s = secsOf(p).find(x => x.id === PJ.sec);
  if (!s) { el.innerHTML = `<div class="empty" style="margin:40px">Додайте першу ділянку ліворуч.</div>`; return; }
  const ed = editingNow(s);
  const ppl = [me(), ...people()];
  const mine = s.owner === me();
  el.innerHTML = `
    <div class="pj-head">
      <input class="pj-stitle" id="sec-title" value="${esc(s.title)}" aria-label="Назва ділянки">
      <div class="row" style="flex-wrap:wrap;gap:8px">
        ${mine ? '' : `<button class="btn small" id="sec-take">${s.owner ? 'Забрати собі' : 'Взяти собі'}</button>`}
        <label class="mini-l">Хто<select class="mini-sel" id="sec-owner">
          <option value="">Вільна</option>${ppl.map(e => `<option value="${esc(e)}" ${s.owner === e ? 'selected' : ''}>${esc(e === me() ? 'Я' : nameOf(e))}</option>`).join('')}</select></label>
        <label class="mini-l">Стан<select class="mini-sel" id="sec-status">${Object.entries(STATUS).map(([k, [l]]) => `<option value="${k}" ${(s.status || 'todo') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <span class="grow"></span>
        <button class="btn ghost small" id="sec-prev">${PJ.preview ? 'Редагувати' : 'Перегляд'}</button>
        <button class="btn ghost small" id="sec-claude" title="Скопіює завдання з метою проєкту й іншими ділянками та відкриє Claude">${I.spark}Писати в Claude</button>
        <button class="btn small" id="sec-check" title="GPT і Gemini перевірять текст ділянки, а Claude виправить за їхніми зауваженнями">Перевірити ділянку</button>
      </div>
    </div>
    ${ed ? `<div class="pj-note">${esc(ed.name || ed.email)} зараз редагує цю ділянку. Ви теж можете писати — але домовтеся, щоб не перекрити одне одного.</div>` : ''}
    <div class="pj-note warn" id="sec-conflict" ${PJ.conflict ? '' : 'hidden'}>Хтось щойно змінив цю ділянку. <button class="link" id="sec-reload">Показати нову версію</button> (ваші незбережені правки пропадуть)</div>
    ${s.note ? `<div class="pj-note">${esc(s.note)}</div>` : ''}
    ${PJ.preview ? `<div class="md pj-prev">${s.text ? md(s.text) : '<p class="dim">Поки порожньо.</p>'}</div>`
      : `<textarea id="sec-text" class="pj-text" placeholder="Пишіть тут. Можна Markdown: ## заголовок, **жирний**, списки, таблиці.\n\nАбо натисніть «Писати в Claude» — завдання з контекстом проєкту скопіюється, вставте його в Claude, а готовий текст — сюди.">${esc(s.text || '')}</textarea>`}
    <div class="pj-foot dim" id="sec-foot">${s.by ? `Змінено ${esc(ago(new Date(s.updated || Date.now()).toISOString()))}, ${esc(s.by === me() ? 'вами' : nameOf(s.by))}` : ''}</div>`;
  const save = (patch) => hub.projSection({ id: PJ.cur, sid: s.id, patch }).catch(e => toast(e.message, true));
  $('#sec-title').onchange = (e) => save({ title: e.target.value.trim() || s.title });
  $('#sec-owner').onchange = (e) => save({ owner: e.target.value });
  $('#sec-status').onchange = (e) => save({ status: e.target.value });
  if ($('#sec-take')) $('#sec-take').onclick = () => save({ owner: me(), status: s.status === 'todo' ? 'work' : s.status });
  $('#sec-prev').onclick = () => { flushSection(); PJ.preview = !PJ.preview; renderSection(); };
  $('#sec-claude').onclick = () => { flushSection(); navigator.clipboard.writeText(claudeBrief(p, s)); hub.openLink('https://claude.ai/new'); toast('Завдання скопійовано — вставте його в Claude (Ctrl+V)'); };
  $('#sec-check').onclick = (e) => act(e.currentTarget, async () => { await flushSection(); const id = await hub.projCheck({ id: PJ.cur, sid: s.id, tier: AI.tier }); openCheck(id); });
  if ($('#sec-reload')) $('#sec-reload').onclick = () => { PJ.conflict = false; PJ.dirty = false; renderSection(); };
  const ta = $('#sec-text');
  if (ta) {
    PJ.base = s.text || '';
    ta.oninput = () => { PJ.dirty = true; $('#sec-foot').textContent = 'Зберігаю…'; clearTimeout(PJ.saving); PJ.saving = setTimeout(flushSection, 900); };
    ta.onfocus = () => { hub.projEditing({ id: PJ.cur, sid: s.id, on: true }); clearInterval(PJ.beat); PJ.beat = setInterval(() => hub.projEditing({ id: PJ.cur, sid: s.id, on: true }), 45000); };
    ta.onblur = () => { flushSection(); clearInterval(PJ.beat); hub.projEditing({ id: PJ.cur, sid: s.id, on: false }); };
  }
  bindLinks(el);
}
function bindLinks(root) { $$('[data-href]', root).forEach(a => a.onclick = (e) => { e.preventDefault(); hub.openLink(a.dataset.href); }); }
async function flushSection() {
  clearTimeout(PJ.saving);
  const ta = $('#sec-text'); if (!ta || !PJ.dirty || !PJ.cur || !PJ.sec) return;
  PJ.dirty = false;
  const text = ta.value; PJ.base = text;
  try { await hub.projSection({ id: PJ.cur, sid: PJ.sec, patch: { text } }); const f = $('#sec-foot'); if (f) f.textContent = 'Збережено'; }
  catch (e) { PJ.dirty = true; toast('Не вдалося зберегти: ' + e.message, true); }
}
function leaveSection() {
  flushSection(); clearInterval(PJ.beat);
  if (PJ.cur && PJ.sec && document.activeElement && document.activeElement.id === 'sec-text') hub.projEditing({ id: PJ.cur, sid: PJ.sec, on: false });
}
// зміни від колег: оновлюємо екран, не чіпаючи текст, який ви саме пишете
function onProjects(list) {
  const prevSec = PJ.cur && PJ.list[PJ.cur] && PJ.list[PJ.cur].sections && PJ.list[PJ.cur].sections[PJ.sec];
  PJ.list = list || {};
  if (S.state.current !== 'projects') return;
  if (!PJ.cur || !PJ.list[PJ.cur]) { if (!PJ.creating) renderProjects(); return; }
  const now = PJ.list[PJ.cur].sections && PJ.list[PJ.cur].sections[PJ.sec];
  const ta = $('#sec-text');
  const typing = ta && (document.activeElement === ta || PJ.dirty);
  if (typing && now && now.text !== PJ.base && now.by !== me()) PJ.conflict = true;
  // перемалювати бічну панель завжди, а редактор — лише якщо ви зараз не пишете
  const focusTitle = document.activeElement && document.activeElement.id === 'sec-title';
  if (typing || focusTitle) {
    const keep = { val: ta && ta.value, s: ta && ta.selectionStart, e: ta && ta.selectionEnd, scroll: ta && ta.scrollTop };
    renderProject();
    const t2 = $('#sec-text');
    if (t2 && keep.val != null) { t2.value = keep.val; t2.focus(); t2.setSelectionRange(keep.s, keep.e); t2.scrollTop = keep.scroll; }
    const c = $('#sec-conflict'); if (c) c.hidden = !PJ.conflict;
  } else { PJ.conflict = false; renderProject(); }
  if (PJ.assemble) renderAssemble();
  void prevSec;
}

// ---------- Claude і перевірка для ділянки ----------
function claudeBrief(p, s) {
  const others = secsOf(p).filter(x => x.id !== s.id).map(x => `- «${x.title}» (${ownerName(x.owner)}): ${String(x.text || '').replace(/\s+/g, ' ').slice(0, 400) || '(ще порожньо)'}`).join('\n');
  return `Ми з командою пишемо спільний документ «${p.title}».\nМета: ${p.goal || '(не вказано)'}\n\nМоя ділянка: «${s.title}».${s.text ? `\nМоя поточна чернетка:\n${s.text}` : ''}\n\nІнші ділянки (стисло, щоб не повторюватись і не суперечити):\n${others || '(немає)'}\n\nНапиши текст саме для моєї ділянки так, щоб його можна було вставити в спільний документ. `;
}
async function openCheck(id) { AI.conv = await hub.aiGet(id); AI.sigs.clear(); hub.open('ai'); }
// вставити відповідь ШІ в ділянку
function insertToSection(conv, text) {
  const p = PJ.list[conv.project]; const s = p && p.sections && p.sections[conv.section];
  if (!s) return toast('Ділянку не знайдено: можливо, її видалили', true);
  const apply = (mode) => hub.projSection({ id: conv.project, sid: conv.section, patch: { text: mode === 'replace' || !s.text ? text : `${s.text.replace(/\s+$/, '')}\n\n${text}`, status: s.status === 'todo' ? 'work' : s.status } })
    .then(() => toast(`Вставлено в «${s.title}»`)).catch(e => toast(e.message, true));
  return apply;
}

// ---------- збирання документа ----------
function assembledMd() {
  const p = PJ.list[PJ.cur]; const ss = secsOf(p);
  return `# ${p.title}\n\n` + ss.map(s => `## ${s.title}\n\n${(s.text || '').replace(/^#\s+.*\n+/, '').trim() || '_(ще не написано)_'}`).join('\n\n');
}
function openAssemble() { flushSection(); PJ.assemble = true; renderAssemble(); }
function renderAssemble() {
  let host = $('#pj-modal');
  if (!PJ.assemble) { if (host) host.remove(); return; }
  if (!host) { host = document.createElement('div'); host.id = 'pj-modal'; host.className = 'modal'; document.body.appendChild(host); }
  const p = PJ.list[PJ.cur]; if (!p) { PJ.assemble = false; host.remove(); return; }
  const ss = secsOf(p); const todo = ss.filter(s => s.status !== 'done');
  const text = assembledMd();
  host.innerHTML = `<div class="modal-card">
    <div class="row"><h2 style="margin:0">Документ «${esc(p.title)}»</h2><span class="grow"></span><button class="tb" id="asm-x" title="Закрити">${svg('<path d="M6 6l12 12M18 6L6 18"/>')}</button></div>
    ${todo.length ? `<div class="pj-note warn">Ще не готові: ${todo.map(s => `«${esc(s.title)}»`).join(', ')}. Зібрати можна й зараз — як чернетку.</div>` : ''}
    <div class="md asm-body">${md(text)}</div>
    <div class="row" style="flex-wrap:wrap">
      <button class="btn" data-exp="word">Зберегти як Word</button><button class="btn ghost" data-exp="pdf">PDF</button><button class="btn ghost" data-exp="md">Markdown</button>
      <button class="btn ghost" id="asm-copy">Копіювати</button><span class="grow"></span>
      <button class="btn ghost" id="asm-ai" title="GPT і Gemini перевірять увесь документ, Claude виправить">${I.spark}Перевірити документ</button>
    </div></div>`;
  $('#asm-x').onclick = () => { PJ.assemble = false; renderAssemble(); };
  host.onclick = (e) => { if (e.target === host) { PJ.assemble = false; renderAssemble(); } };
  $('#asm-copy').onclick = () => { navigator.clipboard.writeText(text); toast('Скопійовано'); };
  $$('[data-exp]', host).forEach(b => b.onclick = () => act(b, async () => {
    const f = await hub.projExport({ format: b.dataset.exp, title: p.title, markdown: text, html: md(text) });
    if (f) toast('Збережено');
  }));
  $('#asm-ai').onclick = (e) => act(e.currentTarget, async () => { const id = await hub.aiCheck({ title: `Документ «${p.title}»`, task: 'Це документ, який писали кілька людей. Перевір стиль і терміни, повтори й суперечності між розділами, факти й цифри. Нічого важливого не викидати.', text, from: 'claude', tier: AI.tier, project: PJ.cur }); PJ.assemble = false; renderAssemble(); openCheck(id); });
}
