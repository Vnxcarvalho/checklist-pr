import { loadFromGitHub } from './github.js';
import { demoData } from './demo.js';
import { platform } from './platform.js';

// ---------------------------------------------------------------- constantes
const CATS = {
  review: { label: 'Aguardando minha revisão', color: '#f28b82' },
  changes: { label: 'Mudanças solicitadas', color: '#fcad70' },
  approved: { label: 'Meus PRs aprovados', color: '#81c995' },
  waiting: { label: 'Meus PRs aguardando revisão', color: '#8ab4f8' },
};
// categorias que geram notificação e contam como "não vistos"
const NOTIFY_CATS = new Set(['review', 'approved', 'changes']);
const NOTIFY_TITLES = {
  review: 'Novo PR para revisar',
  approved: 'Seu PR foi aprovado ✅',
  changes: 'Mudanças solicitadas no seu PR',
};
const HOUR_H = 48;
const EVENT_MIN = 60;
const DOW = ['DOM.', 'SEG.', 'TER.', 'QUA.', 'QUI.', 'SEX.', 'SÁB.'];
const DOW_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const DOW_MINI = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const ICONS = {
  menu: 'M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z',
  chevL: 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z',
  chevR: 'M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
  search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  refresh: 'M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z',
  settings: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  eye: 'M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeOff: 'M12 7a5 5 0 0 1 5 5c0 .65-.13 1.26-.36 1.83l2.92 2.92A11.82 11.82 0 0 0 23 12c-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46A11.8 11.8 0 0 0 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55A2.99 2.99 0 0 0 12 15c.22 0 .44-.03.65-.08l1.55 1.55A4.97 4.97 0 0 1 7 12c0-.79.2-1.53.53-2.2zm4.31-.78 3.15 3.15.02-.16a3 3 0 0 0-3-3l-.17.01z',
  clock: 'M11.99 2A10 10 0 1 0 12 22a10 10 0 0 0-.01-20zM12 20a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  repo: 'M6 3a3 3 0 0 0-1 5.83v6.34A3 3 0 1 0 7 15.17V8.83A3 3 0 0 0 6 3zm0 2a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm0 12a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm12-1.83V9a4 4 0 0 0-4-4h-1.59l1.3-1.29-1.42-1.42L8.59 6l3.7 3.71 1.42-1.42L12.41 7H14a2 2 0 0 1 2 2v6.17A3 3 0 1 0 18 15.17zM17 17a1 1 0 1 1 0 2 1 1 0 0 1 0-2z',
  tag: 'M21.41 11.58l-9-9A2 2 0 0 0 11 2H4a2 2 0 0 0-2 2v7c0 .55.22 1.05.59 1.42l9 9a2 2 0 0 0 2.82 0l7-7a2 2 0 0 0 0-2.84zM5.5 7a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z',
  check: 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
};
const icon = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

// ---------------------------------------------------------------- utilidades
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfWeek = (d) => addDays(startOfDay(d), -new Date(d).getDay());
const firstOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const fmtTime = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const fmtDate = (d) => `${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}, ${fmtTime(d)}`;
const gmtLabel = () => { const o = -new Date().getTimezoneOffset() / 60; return 'GMT' + (o >= 0 ? '+' : '') + o; };
const shortRepo = (r) => r.split('/')[1] || r;

const store = {
  get(k, d) { try { const v = localStorage.getItem('pr-agenda:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem('pr-agenda:' + k, JSON.stringify(v)); },
};

// ---------------------------------------------------------------- estado
const DEFAULTS = { token: '', apiBase: 'https://api.github.com', qualifier: '', interval: 5, notify: true, demo: false };
const state = {
  settings: { ...DEFAULTS, ...store.get('settings', {}) },
  view: store.get('view', 'week'),
  cursor: startOfDay(new Date()),
  miniCursor: firstOfMonth(new Date()),
  prs: [],
  user: null,
  filters: { review: true, changes: true, approved: true, waiting: true, ...store.get('filters', {}) },
  seen: new Set(store.get('seen', [])),
  notified: new Set(store.get('notified', [])),
  search: '',
  syncing: false,
  lastSync: null,
  error: null,
  popId: null,
};
let demoTick = 0;
let pollTimer = null;

// No app desktop o token nunca vai para o localStorage (fica no cofre do Windows)
function saveSettings() {
  store.set('settings', platform.isTauri ? { ...state.settings, token: '' } : state.settings);
}

const isDemo = () => state.settings.demo || !state.settings.token;
// assinatura: se o PR for re-solicitado/re-aprovado em outro horário, volta a ser "não visto"
const sig = (p) => `${p.category}:${p.key}@${p.time}`;
const isSeen = (p) => state.seen.has(sig(p));
const findPR = (id) => state.prs.find((p) => p.uid === id);

function setSeen(p, value) {
  if (value) state.seen.add(sig(p)); else state.seen.delete(sig(p));
  // mantém só assinaturas de PRs ainda existentes + um histórico limitado
  store.set('seen', [...state.seen].slice(-2000));
}

// ---------------------------------------------------------------- sincronização
async function sync() {
  if (state.syncing) return;
  state.syncing = true;
  renderStatus();
  try {
    const res = isDemo() ? demoData(demoTick++) : await loadFromGitHub(state.settings);
    state.user = res.user;
    state.prs = res.prs;
    state.error = null;
    state.lastSync = new Date();
    handleNotifications();
  } catch (e) {
    state.error = e.message || String(e);
    toast(`Erro ao sincronizar: ${state.error}`, { type: 'error' });
  } finally {
    state.syncing = false;
    renderAll();
  }
}

function schedulePolling() {
  clearInterval(pollTimer);
  const min = Math.max(1, Number(state.settings.interval) || 5);
  pollTimer = setInterval(sync, min * 60e3);
}

function handleNotifications() {
  const mode = isDemo() ? 'demo' : 'gh';
  const firstKey = `firstSync:${mode}`;
  const fresh = state.prs.filter((p) => NOTIFY_CATS.has(p.category) && !isSeen(p) && !state.notified.has(sig(p)));
  fresh.forEach((p) => state.notified.add(sig(p)));
  store.set('notified', [...state.notified].slice(-2000));

  // na primeira sincronização não dispara uma notificação por PR, só um resumo
  if (!store.get(firstKey, false)) {
    store.set(firstKey, true);
    const n = state.prs.filter((p) => NOTIFY_CATS.has(p.category) && !isSeen(p)).length;
    if (n) toast(`Você tem ${n} PR${n > 1 ? 's' : ''} não visto${n > 1 ? 's' : ''}.`);
    return;
  }
  fresh.slice(0, 5).forEach(notifyPR);
  if (fresh.length > 5) toast(`+${fresh.length - 5} outras atualizações de PRs`);
}

function notifyPR(p) {
  const title = NOTIFY_TITLES[p.category];
  toast(`${title}: #${p.number} ${p.title}`, { action: 'Ver', onAction: () => focusPR(p.uid) });
  if (state.settings.notify) {
    platform.notify(title, `${p.repo} #${p.number}\n${p.title}`, () => focusPR(p.uid)).catch(() => {});
  }
}

function focusPR(id) {
  const p = findPR(id);
  if (!p) return;
  state.filters[p.category] = true;
  setCursor(new Date(p.time));
  if (state.view === 'month') state.view = 'week';
  renderAll();
  requestAnimationFrame(() => {
    const el = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (el) { el.scrollIntoView({ block: 'center' }); openPopover(id, el); }
  });
}

// ---------------------------------------------------------------- navegação
function setCursor(d) {
  state.cursor = startOfDay(d);
  state.miniCursor = firstOfMonth(state.cursor);
}
function setView(v) {
  state.view = v;
  store.set('view', v);
  closePopover();
  renderAll();
}
function shift(dir) {
  const c = new Date(state.cursor);
  if (state.view === 'day') c.setDate(c.getDate() + dir);
  else if (state.view === 'week') c.setDate(c.getDate() + 7 * dir);
  else { c.setDate(1); c.setMonth(c.getMonth() + dir); }
  setCursor(c);
  closePopover();
  renderAll();
}
function visibleDays() {
  if (state.view === 'day') return [state.cursor];
  if (state.view === 'week') { const s = startOfWeek(state.cursor); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); }
  return [];
}

// ---------------------------------------------------------------- dados derivados
function visiblePRs() {
  const q = state.search.trim().toLowerCase();
  return state.prs.filter((p) =>
    state.filters[p.category] &&
    (!q || `${p.title} ${p.repo} ${p.author} #${p.number}`.toLowerCase().includes(q)));
}
function byDay(list) {
  const m = new Map();
  for (const p of list) {
    const k = dayKey(new Date(p.time));
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(p);
  }
  for (const arr of m.values()) arr.sort((a, b) => new Date(a.time) - new Date(b.time));
  return m;
}
// distribui eventos sobrepostos em colunas (como numa agenda)
function layoutDay(prs) {
  const evs = prs.map((p) => {
    const d = new Date(p.time);
    const start = d.getHours() * 60 + d.getMinutes();
    return { p, start, end: Math.min(start + EVENT_MIN, 1440) };
  });
  const out = [];
  let cluster = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = [];
    for (const e of cluster) {
      let i = cols.findIndex((end) => end <= e.start);
      if (i < 0) { i = cols.length; cols.push(0); }
      cols[i] = e.end;
      e.col = i;
    }
    cluster.forEach((e) => { e.ncols = cols.length; });
    out.push(...cluster);
    cluster = [];
  };
  for (const e of evs) {
    if (cluster.length && e.start >= clusterEnd) { flush(); clusterEnd = -1; }
    cluster.push(e);
    clusterEnd = Math.max(clusterEnd, e.end);
  }
  if (cluster.length) flush();
  return out;
}

// ---------------------------------------------------------------- render
function renderAll() {
  renderHeader();
  renderMini();
  renderCalList();
  renderStats();
  renderView();
  renderStatus();
  const unseen = state.prs.filter((p) => NOTIFY_CATS.has(p.category) && !isSeen(p)).length;
  document.title = unseen ? `(${unseen}) PR Agenda` : 'PR Agenda';
  platform.setUnseenCount(unseen);
  if (state.popId) {
    const el = document.querySelector(`[data-id="${CSS.escape(state.popId)}"]`);
    if (el) openPopover(state.popId, el); else closePopover();
  }
}

function periodTitle() {
  const c = state.cursor;
  if (state.view === 'day') return `${c.getDate()} de ${MONTHS[c.getMonth()]} de ${c.getFullYear()}`;
  if (state.view === 'month') return `${cap(MONTHS[c.getMonth()])} de ${c.getFullYear()}`;
  const s = startOfWeek(c);
  const e = addDays(s, 6);
  if (s.getMonth() === e.getMonth()) return `${cap(MONTHS[s.getMonth()])} de ${s.getFullYear()}`;
  const ab = (d) => MONTHS[d.getMonth()].slice(0, 3) + '.';
  if (s.getFullYear() === e.getFullYear()) return `${cap(ab(s))} – ${ab(e)} de ${e.getFullYear()}`;
  return `${cap(ab(s))} de ${s.getFullYear()} – ${ab(e)} de ${e.getFullYear()}`;
}

function renderHeader() {
  $('#periodTitle').textContent = periodTitle();
  $('#viewSelect').value = state.view;
  const av = $('#avatar');
  const u = state.user;
  av.title = u ? `${u.name} (@${u.login})` : '';
  av.innerHTML = u?.avatar ? `<img src="${esc(u.avatar)}" alt="">` : esc((u?.name || '?').charAt(0).toUpperCase());
  $('#syncBtn').classList.toggle('spinning', state.syncing);
  $('#syncBtn2').classList.toggle('spinning', state.syncing);
}

function renderMini() {
  const mc = state.miniCursor;
  const start = startOfWeek(mc);
  const today = new Date();
  const vis = visibleDays();
  const unseenDays = new Set(
    state.prs.filter((p) => NOTIFY_CATS.has(p.category) && state.filters[p.category] && !isSeen(p)).map((p) => dayKey(new Date(p.time))));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  $('#miniCal').innerHTML = `
    <div class="mc-head">
      <span>${cap(MONTHS[mc.getMonth()])} de ${mc.getFullYear()}</span>
      <div>
        <button class="icon-btn sm" data-mc="-1" title="Mês anterior">${icon('chevL')}</button>
        <button class="icon-btn sm" data-mc="1" title="Próximo mês">${icon('chevR')}</button>
      </div>
    </div>
    <div class="mc-grid">
      ${DOW_MINI.map((d) => `<div class="mc-dow">${d}</div>`).join('')}
      ${days.map((d) => {
        const cls = [
          d.getMonth() !== mc.getMonth() && 'other',
          sameDay(d, today) && 'is-today',
          vis.some((v) => sameDay(v, d)) && 'in-range',
        ].filter(Boolean).join(' ');
        return `<button class="mc-day ${cls}" data-goto="${d.getTime()}">${d.getDate()}${unseenDays.has(dayKey(d)) ? '<i></i>' : ''}</button>`;
      }).join('')}
    </div>`;
}

function renderCalList() {
  $('#calList').innerHTML = Object.entries(CATS).map(([k, c]) => {
    const list = state.prs.filter((p) => p.category === k);
    const n = NOTIFY_CATS.has(k) ? list.filter((p) => !isSeen(p)).length : list.length;
    return `<li><label class="cal-item" style="--c:${c.color}" title="${NOTIFY_CATS.has(k) ? 'Não vistos' : 'Total'}: ${n}">
      <input type="checkbox" data-cat="${k}" ${state.filters[k] ? 'checked' : ''}>
      <span class="cb"></span><span class="cal-label">${c.label}</span><span class="cal-count">${n || ''}</span>
    </label></li>`;
  }).join('');
}

function renderStats() {
  const s = startOfWeek(state.cursor);
  const e = addDays(s, 7);
  const inWeek = state.prs.filter((p) => { const t = new Date(p.time); return t >= s && t < e; });
  const review = inWeek.filter((p) => p.category === 'review');
  const reviewUnseen = review.filter((p) => !isSeen(p)).length;
  const approved = inWeek.filter((p) => p.category === 'approved').length;
  const notifiable = inWeek.filter((p) => NOTIFY_CATS.has(p.category));
  const seenPct = notifiable.length ? Math.round((notifiable.filter(isSeen).length / notifiable.length) * 100) : 100;
  const pending = state.prs.filter((p) => p.category === 'review');
  const avgH = pending.length ? pending.reduce((a, p) => a + (Date.now() - new Date(p.time)) / 3600e3, 0) / pending.length : 0;
  const end = addDays(s, 6);
  const ab = (d) => MONTHS[d.getMonth()].slice(0, 3).toUpperCase() + '.';
  $('#stats').innerHTML = `
    <h3>Estatísticas da semana</h3>
    <div class="stats">
      <div class="stats-range">${s.getDate()}${s.getMonth() !== end.getMonth() ? ' ' + ab(s) : ''} – ${end.getDate()} ${ab(end)} ${end.getFullYear()}</div>
      <p>${review.length} pedido${review.length !== 1 ? 's' : ''} de revisão <span class="muted">(${reviewUnseen} não visto${reviewUnseen !== 1 ? 's' : ''})</span></p>
      <p>${approved} PR${approved !== 1 ? 's' : ''} seu${approved !== 1 ? 's' : ''} aprovado${approved !== 1 ? 's' : ''}</p>
      <p class="muted">Espera média das revisões pendentes: ${avgH < 24 ? Math.round(avgH) + ' h' : (avgH / 24).toFixed(1) + ' dias'}</p>
      <div class="bar" title="${seenPct}% vistos"><span style="width:${seenPct}%"></span></div>
      <p class="muted">${seenPct}% das atualizações da semana vistas</p>
    </div>`;
}

function renderStatus() {
  const el = $('#syncStatus');
  const parts = [];
  if (isDemo()) parts.push(`<div class="demo-badge">Modo demonstração</div><div>Dados fictícios. <button data-open-settings>Configurar token do GitHub</button></div>`);
  if (state.syncing) parts.push('<div>Sincronizando…</div>');
  else if (state.error) parts.push(`<div class="err">${esc(state.error)}</div>`);
  else if (state.lastSync) parts.push(`<div>Atualizado às ${fmtTime(state.lastSync)} · a cada ${Math.max(1, Number(state.settings.interval) || 5)} min</div>`);
  el.innerHTML = parts.join('');
  $('#syncBtn').classList.toggle('spinning', state.syncing);
  $('#syncBtn2').classList.toggle('spinning', state.syncing);
}

function renderView() {
  if (state.view === 'month') renderMonth();
  else renderTimeGrid(visibleDays());
}

function eventHtml(e) {
  const { p } = e;
  const seen = isSeen(p);
  const top = (e.start / 60) * HOUR_H;
  const h = Math.max(((e.end - e.start) / 60) * HOUR_H - 2, 20);
  const w = 100 / e.ncols;
  return `<div class="ev ${seen ? 'seen' : 'unseen'}${state.popId === p.uid ? ' active' : ''}" data-id="${esc(p.uid)}"
    style="--c:${CATS[p.category].color};top:${top}px;height:${h}px;left:calc(${e.col * w}% + 1px);width:calc(${w}% - 5px)"
    title="#${p.number} ${esc(p.title)}">
    <div class="ev-title">${seen ? '' : '<span class="ev-dot"></span>'}#${p.number} ${esc(p.title)}</div>
    <div class="ev-sub">${fmtTime(new Date(p.time))} · ${esc(shortRepo(p.repo))}</div>
  </div>`;
}

const nowTop = () => { const n = new Date(); return ((n.getHours() * 60 + n.getMinutes()) / 60) * HOUR_H; };

function renderTimeGrid(days) {
  const panel = $('#calPanel');
  const prev = $('#tgBody');
  const prevScroll = prev ? prev.scrollTop : null;
  const today = new Date();
  const map = byDay(visiblePRs());
  const cols = `64px repeat(${days.length}, minmax(0, 1fr))`;
  const hours = Array.from({ length: 24 }, (_, h) =>
    h === 0 ? '' : `<div class="hour-label" style="top:${h * HOUR_H}px">${String(h).padStart(2, '0')}:00</div>`).join('');

  panel.innerHTML = `
    <div class="tg">
      <div class="tg-head" style="grid-template-columns:${cols}">
        <div class="tz">${gmtLabel()}</div>
        ${days.map((d) => `<div class="tg-day ${sameDay(d, today) ? 'is-today' : ''}">
            <div class="dow">${DOW[d.getDay()]}</div>
            <button class="dnum" data-goto="${d.getTime()}" title="Ver dia">${d.getDate()}</button>
          </div>`).join('')}
      </div>
      <div class="tg-body" id="tgBody">
        <div class="tg-grid" style="grid-template-columns:${cols};height:${24 * HOUR_H}px">
          <div class="tg-gutter">${hours}</div>
          ${days.map((d) => `<div class="tg-col">
              ${layoutDay(map.get(dayKey(d)) || []).map(eventHtml).join('')}
              ${sameDay(d, today) ? `<div class="now-line" style="top:${nowTop()}px"></div>` : ''}
            </div>`).join('')}
        </div>
      </div>
    </div>`;
  const body = $('#tgBody');
  body.scrollTop = prevScroll ?? Math.max(0, (Math.min(today.getHours(), 17) - 3) * HOUR_H);
  body.addEventListener('scroll', closePopover, { passive: true });
}

function chipHtml(p) {
  const seen = isSeen(p);
  return `<div class="chip ${seen ? 'seen' : 'unseen'}" data-id="${esc(p.uid)}" style="--c:${CATS[p.category].color}" title="#${p.number} ${esc(p.title)}">
    <span class="chip-dot"></span><span class="chip-time">${fmtTime(new Date(p.time))}</span>
    <span class="chip-title">#${p.number} ${esc(p.title)}</span></div>`;
}

function renderMonth() {
  const c = state.cursor;
  const start = startOfWeek(firstOfMonth(c));
  const today = new Date();
  const map = byDay(visiblePRs());
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const MAX = 3;
  $('#calPanel').innerHTML = `
    <div class="mv">
      <div class="mv-head">${DOW.map((d) => `<div>${d}</div>`).join('')}</div>
      <div class="mv-grid">
        ${days.map((d) => {
          const list = map.get(dayKey(d)) || [];
          const label = d.getDate() === 1 ? `${d.getDate()} de ${MONTHS[d.getMonth()].slice(0, 3)}.` : d.getDate();
          return `<div class="mv-cell ${d.getMonth() !== c.getMonth() ? 'other' : ''}">
            <button class="mv-num ${sameDay(d, today) ? 'is-today' : ''}" data-goto="${d.getTime()}">${label}</button>
            ${list.slice(0, MAX).map(chipHtml).join('')}
            ${list.length > MAX ? `<button class="mv-more" data-goto="${d.getTime()}">Mais ${list.length - MAX}</button>` : ''}
          </div>`;
        }).join('')}
      </div>
    </div>`;
}

// ---------------------------------------------------------------- popover
function openPopover(id, anchor) {
  const p = findPR(id);
  if (!p) return;
  document.querySelectorAll('.ev.active').forEach((e) => e.classList.remove('active'));
  anchor.classList.add('active');
  state.popId = id;
  const seen = isSeen(p);
  const cat = CATS[p.category];
  const d = new Date(p.time);
  const who = p.category === 'review'
    ? (p.requestedBy ? `Solicitado por ${esc(p.requestedBy)}${p.team ? ` (time ${esc(p.team)})` : ''}` : '')
    : (p.reviewer ? `Por ${esc(p.reviewer)}` : '');
  const pop = $('#popover');
  pop.innerHTML = `
    <div class="pop-tools">
      <button class="icon-btn sm" data-act="toggle-seen" title="${seen ? 'Marcar como não visto' : 'Marcar como visto'}">${icon(seen ? 'eyeOff' : 'eye')}</button>
      <button class="icon-btn sm" data-act="close" title="Fechar">${icon('close')}</button>
    </div>
    <div class="pop-main">
      <span class="pop-sq" style="background:${cat.color}"></span>
      <div>
        <div class="pop-title">${esc(p.title)}</div>
        <div class="pop-when">${cap(DOW_LONG[d.getDay()])}, ${d.getDate()} de ${MONTHS[d.getMonth()]} · ${fmtTime(d)}</div>
      </div>
    </div>
    <div class="pop-row">${icon('repo')}<span>${esc(p.repo)} <b>#${p.number}</b>${p.draft ? ' · rascunho' : ''}</span></div>
    <div class="pop-row">${icon('tag')}<span>${cat.label}${who ? ' · ' + who : ''}</span></div>
    <div class="pop-row">${p.authorAvatar ? `<img class="av" src="${esc(p.authorAvatar)}" alt="">` : icon('person')}<span>Autor: ${esc(p.author)}</span></div>
    <div class="pop-row">${icon('clock')}<span>Aberto em ${fmtDate(new Date(p.createdAt))}</span></div>
    ${p.labels?.length ? `<div class="pop-row">${icon('tag')}<span>${p.labels.map((l) => `<span class="label-chip" style="border-color:#${esc(l.color)}">${esc(l.name)}</span>`).join('')}</span></div>` : ''}
    <div class="pop-row">${icon(seen ? 'check' : 'eye')}<span>${seen ? 'Visto' : 'Não visto'}</span></div>
    <div class="pop-foot">
      <button class="btn text" data-act="toggle-seen">${seen ? 'Marcar como não visto' : 'Marcar como visto'}</button>
      <a class="btn primary" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" data-act="open">Abrir PR</a>
    </div>`;
  pop.classList.remove('hidden');

  const r = anchor.getBoundingClientRect();
  const pw = pop.offsetWidth;
  const ph = pop.offsetHeight;
  let left = r.right + 8;
  if (left + pw > innerWidth - 8) left = r.left - pw - 8;
  if (left < 8) left = Math.max(8, Math.min(innerWidth - pw - 8, r.left));
  let top = Math.min(r.top, innerHeight - ph - 8);
  pop.style.left = `${left}px`;
  pop.style.top = `${Math.max(8, top)}px`;
}

function closePopover() {
  if (!state.popId) return;
  state.popId = null;
  $('#popover').classList.add('hidden');
  document.querySelectorAll('.ev.active').forEach((e) => e.classList.remove('active'));
}

// ---------------------------------------------------------------- toasts
function toast(msg, { type = '', action, onAction, timeout = 6000 } = {}) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button data-a>${esc(action)}</button>` : ''}<button data-x title="Fechar">✕</button>`;
  const remove = () => el.remove();
  el.querySelector('[data-x]').onclick = remove;
  if (action) el.querySelector('[data-a]').onclick = () => { onAction?.(); remove(); };
  $('#toasts').appendChild(el);
  const all = $('#toasts').children;
  if (all.length > 4) all[0].remove();
  setTimeout(remove, timeout);
}

// ---------------------------------------------------------------- configurações
function openSettings() {
  const f = $('#settingsForm');
  const s = state.settings;
  f.token.value = s.token;
  f.apiBase.value = s.apiBase;
  f.qualifier.value = s.qualifier;
  f.interval.value = s.interval;
  f.notify.checked = s.notify;
  f.demo.checked = s.demo;
  if (platform.isTauri) {
    platform.getAutostart().then((on) => { f.autostart.checked = !!on; }).catch(() => {});
  }
  $('#settingsModal').classList.remove('hidden');
  f.token.focus();
}
function closeSettings() { $('#settingsModal').classList.add('hidden'); }

async function ensureNotificationPermission() {
  let ok = false;
  try { ok = await platform.ensureNotificationPermission(); } catch { /* ignore */ }
  if (!ok) toast('Notificações bloqueadas ou indisponíveis. Libere nas configurações do sistema/navegador.', { type: 'error' });
  return ok;
}

// ---------------------------------------------------------------- eventos
function bind() {
  document.querySelectorAll('[data-icon]').forEach((el) => { el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)); });

  $('#menuBtn').onclick = () => $('#layout').classList.toggle('collapsed');
  $('#todayBtn').onclick = () => { setCursor(new Date()); closePopover(); renderAll(); };
  $('#prevBtn').onclick = () => shift(-1);
  $('#nextBtn').onclick = () => shift(1);
  $('#viewSelect').onchange = (e) => setView(e.target.value);
  $('#syncBtn').onclick = sync;
  $('#syncBtn2').onclick = sync;
  $('#settingsBtn').onclick = openSettings;

  const box = $('#searchBox');
  const input = $('#searchInput');
  $('#searchBtn').onclick = () => { box.classList.add('open'); input.focus(); };
  input.oninput = () => { state.search = input.value; closePopover(); renderView(); };
  input.onblur = () => { if (!input.value) box.classList.remove('open'); };

  $('#miniCal').onclick = (e) => {
    const nav = e.target.closest('[data-mc]');
    if (nav) {
      const m = state.miniCursor;
      state.miniCursor = new Date(m.getFullYear(), m.getMonth() + Number(nav.dataset.mc), 1);
      return renderMini();
    }
    const g = e.target.closest('[data-goto]');
    if (g) { setCursor(new Date(Number(g.dataset.goto))); closePopover(); renderAll(); }
  };

  $('#calList').onchange = (e) => {
    const k = e.target.dataset.cat;
    if (!k) return;
    state.filters[k] = e.target.checked;
    store.set('filters', state.filters);
    closePopover();
    renderAll();
  };

  $('#calPanel').onclick = (e) => {
    const ev = e.target.closest('[data-id]');
    if (ev) {
      e.stopPropagation();
      if (state.popId === ev.dataset.id) return closePopover();
      return openPopover(ev.dataset.id, ev);
    }
    const g = e.target.closest('[data-goto]');
    if (g) { setCursor(new Date(Number(g.dataset.goto))); setView('day'); }
  };

  $('#popover').onclick = (e) => {
    e.stopPropagation();
    const a = e.target.closest('[data-act]');
    if (!a || !state.popId) return;
    const p = findPR(state.popId);
    if (a.dataset.act === 'close') return closePopover();
    if (a.dataset.act === 'toggle-seen') { setSeen(p, !isSeen(p)); renderAll(); }
    if (a.dataset.act === 'open') {
      if (platform.isTauri) { e.preventDefault(); platform.openUrl(p.url); }
      setSeen(p, true);
      setTimeout(renderAll, 0);
    }
  };

  $('#syncStatus').onclick = (e) => { if (e.target.closest('[data-open-settings]')) openSettings(); };

  document.addEventListener('click', (e) => { if (!e.target.closest('#popover')) closePopover(); });
  window.addEventListener('resize', closePopover);

  $('#cancelSettings').onclick = closeSettings;
  $('#settingsModal').onclick = (e) => { if (e.target.id === 'settingsModal') closeSettings(); };
  $('#testNotifyBtn').onclick = async () => {
    if (await ensureNotificationPermission()) {
      await platform.notify('PR Agenda', 'As notificações estão funcionando 🎉');
    }
  };
  $('#settingsForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const before = JSON.stringify([state.settings.token, state.settings.apiBase, state.settings.qualifier, isDemo()]);
    state.settings = {
      token: f.token.value.trim(),
      apiBase: f.apiBase.value.trim() || DEFAULTS.apiBase,
      qualifier: f.qualifier.value.trim(),
      interval: Math.min(120, Math.max(1, Number(f.interval.value) || 5)),
      notify: f.notify.checked,
      demo: f.demo.checked,
    };
    try {
      await platform.setToken(state.settings.token);
      if (platform.isTauri) await platform.setAutostart(f.autostart.checked);
    } catch (err) {
      toast(`Erro ao salvar: ${err}`, { type: 'error' });
    }
    saveSettings();
    if (state.settings.notify) await ensureNotificationPermission();
    closeSettings();
    schedulePolling();
    const after = JSON.stringify([state.settings.token, state.settings.apiBase, state.settings.qualifier, isDemo()]);
    if (before !== after) { state.prs = []; demoTick = 0; sync(); } else renderAll();
    toast('Configurações salvas.');
  };

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closePopover(); closeSettings(); return; }
    if (e.target.closest('input, select, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 't') $('#todayBtn').click();
    else if (k === 'j' || k === 'n') shift(1);
    else if (k === 'k' || k === 'p') shift(-1);
    else if (k === 'd') setView('day');
    else if (k === 'w' || k === 's') setView('week');
    else if (k === 'm') setView('month');
    else if (k === 'r') sync();
    else if (k === '/') { e.preventDefault(); $('#searchBtn').click(); }
  });

  // linha do "agora" e virada de dia
  let lastDay = dayKey(new Date());
  setInterval(() => {
    if (dayKey(new Date()) !== lastDay) { lastDay = dayKey(new Date()); renderAll(); return; }
    document.querySelectorAll('.now-line').forEach((el) => { el.style.top = `${nowTop()}px`; });
  }, 60e3);

  // ao voltar para a aba, sincroniza se estiver desatualizado
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !state.lastSync) return;
    if (Date.now() - state.lastSync > Math.max(1, Number(state.settings.interval) || 5) * 60e3) sync();
  });
}

async function start() {
  bind();
  if (platform.isTauri) {
    document.body.classList.add('is-desktop');
    try { state.settings.token = (await platform.getToken()) || ''; } catch { /* sem token */ }
    platform.onTraySync(sync);
  }
  renderAll();
  sync();
  schedulePolling();
}
start();
