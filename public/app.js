import { parseChatMessage, splitTags, parseUrl, reviewerName, formatMessage } from './parse.js';
import { platform } from './platform.js';

// ---------------------------------------------------------------- constantes
// cada status do PR é uma "agenda", como no Google Calendar
const CATS = {
  review: { label: 'Aguardando revisão', color: '#8ab4f8' },
  changes: { label: 'Ajustes solicitados', color: '#fcad70' },
  approved: { label: 'Aprovados', color: '#81c995' },
  merged: { label: 'Concluídos', color: '#c58af9' },
};
const HOUR_H = 48;
const EVENT_MIN = 60;
const SNAP = 15;
const DOW = ['DOM.', 'SEG.', 'TER.', 'QUA.', 'QUI.', 'SEX.', 'SÁB.'];
const DOW_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const DOW_MINI = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const ICONS = {
  menu: 'M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z',
  chevL: 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z',
  chevR: 'M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
  search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  clock: 'M11.99 2A10 10 0 1 0 12 22a10 10 0 0 0-.01-20zM12 20a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
  repo: 'M6 3a3 3 0 0 0-1 5.83v6.34A3 3 0 1 0 7 15.17V8.83A3 3 0 0 0 6 3zm0 2a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm0 12a1 1 0 1 1 0 2 1 1 0 0 1 0-2zm12-1.83V9a4 4 0 0 0-4-4h-1.59l1.3-1.29-1.42-1.42L8.59 6l3.7 3.71 1.42-1.42L12.41 7H14a2 2 0 0 1 2 2v6.17A3 3 0 1 0 18 15.17zM17 17a1 1 0 1 1 0 2 1 1 0 0 1 0-2z',
  tag: 'M21.41 11.58l-9-9A2 2 0 0 0 11 2H4a2 2 0 0 0-2 2v7c0 .55.22 1.05.59 1.42l9 9a2 2 0 0 0 2.82 0l7-7a2 2 0 0 0 0-2.84zM5.5 7a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z',
  edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  trash: 'M6 19c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  copy: 'M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z',
  link: 'M3.9 12a3.1 3.1 0 0 1 3.1-3.1h4V7H7a5 5 0 0 0 0 10h4v-1.9H7A3.1 3.1 0 0 1 3.9 12zM8 13h8v-2H8v2zm9-6h-4v1.9h4a3.1 3.1 0 0 1 0 6.2h-4V17h4a5 5 0 0 0 0-10z',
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
const gmtLabel = () => { const o = -new Date().getTimezoneOffset() / 60; return 'GMT' + (o >= 0 ? '+' : '') + o; };
const pad = (n) => String(n).padStart(2, '0');
const toDateInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeInput = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const tagsText = (p) => (p.tags?.length ? p.tags.map((t) => `[${t}]`).join('') + ' ' : '');
const prRef = (p) => (p.number ? `!${p.number} ` : '');
function fmtWhen(d) {
  const today = new Date();
  const day = sameDay(d, today) ? 'hoje' : sameDay(d, addDays(today, -1)) ? 'ontem' : sameDay(d, addDays(today, 1)) ? 'amanhã'
    : `${DOW[d.getDay()].toLowerCase()} ${d.getDate()} de ${MONTHS[d.getMonth()].slice(0, 3)}.`;
  return `${day} às ${fmtTime(d)}`;
}

const store = {
  get(k, d) { try { const v = localStorage.getItem('pr-agenda:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem('pr-agenda:' + k, JSON.stringify(v)); },
  del(k) { localStorage.removeItem('pr-agenda:' + k); },
};

// ---------------------------------------------------------------- estado
const state = {
  profile: store.get('profile', null), // { name, email } — salvo até a pessoa clicar em Sair
  view: store.get('view', 'week'),
  cursor: startOfDay(new Date()),
  miniCursor: firstOfMonth(new Date()),
  prs: [],
  filters: { review: true, changes: true, approved: true, merged: true, ...store.get('filters', {}) },
  search: '',
  popId: null,
  editing: null,
};

// os PRs ficam separados por pessoa (pelo e-mail), no mesmo computador
const prsKey = () => `prs:${state.profile.email.toLowerCase()}`;
const loadPRs = () => { state.prs = state.profile ? store.get(prsKey(), []) : []; };
const savePRs = () => store.set(prsKey(), state.prs);
const findPR = (id) => state.prs.find((p) => p.id === id);

// ---------------------------------------------------------------- login local
function showLogin() {
  $('#loginScreen').classList.remove('hidden');
  const f = $('#loginForm');
  f.reset();
  f.name.focus();
}

function login(e) {
  e.preventDefault();
  const f = e.target;
  const name = f.name.value.trim();
  const email = f.email.value.trim();
  const err = !name ? 'Informe seu nome.' : !/^\S+@\S+\.\S+$/.test(email) ? 'Informe um e-mail válido.' : null;
  if (err) {
    $('#loginError').textContent = err;
    $('#loginError').classList.remove('hidden');
    return;
  }
  state.profile = { name, email };
  store.set('profile', state.profile);
  $('#loginScreen').classList.add('hidden');
  $('#loginError').classList.add('hidden');
  loadPRs();
  renderAll();
  toast(state.prs.length ? `Bem-vindo de volta, ${name.split(' ')[0]}!` : 'Para subir um PR, clique em Subir PR e cole a mensagem do Chat.', { timeout: 9000 });
}

function logout() {
  closeProfileMenu();
  closePopover();
  closePrDialog();
  store.del('profile');
  state.profile = null;
  state.prs = [];
  renderAll();
  showLogin();
}

function openProfileMenu() {
  const m = $('#profileMenu');
  const p = state.profile;
  const n = state.prs.length;
  m.innerHTML = `
    <div class="pm-head">
      <div class="avatar big">${esc(p.name.charAt(0).toUpperCase())}</div>
      <div><div class="pm-name">${esc(p.name)}</div><div class="muted">${esc(p.email)}</div></div>
    </div>
    <p class="muted pm-info">${n} PR${n !== 1 ? 's' : ''} na sua agenda, salvos neste computador.</p>
    <div class="pop-foot"><button class="btn text" data-act="logout">Sair</button></div>`;
  m.classList.remove('hidden');
  const r = $('#avatar').getBoundingClientRect();
  m.style.top = `${r.bottom + 8}px`;
  m.style.left = `${Math.max(8, r.right - m.offsetWidth)}px`;
}
const closeProfileMenu = () => $('#profileMenu').classList.add('hidden');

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

function focusPR(id) {
  const p = findPR(id);
  if (!p) return;
  state.filters[p.status] = true;
  setCursor(new Date(p.time));
  if (state.view === 'month') state.view = 'week';
  renderAll();
  requestAnimationFrame(() => {
    const el = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (el) { el.scrollIntoView({ block: 'center' }); openPopover(id, el); }
  });
}

// ---------------------------------------------------------------- dados derivados
function visiblePRs() {
  const q = state.search.trim().toLowerCase();
  return state.prs.filter((p) =>
    state.filters[p.status] &&
    (!q || `${p.title} ${p.repo} ${p.tags.join(' ')} ${p.reviewers.join(' ')} !${p.number}`.toLowerCase().includes(q)));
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
  const pending = state.prs.filter((p) => p.status === 'review').length;
  document.title = pending ? `(${pending}) PR Agenda` : 'PR Agenda';
  if (state.popId) {
    const el = document.querySelector(`[data-id="${CSS.escape(state.popId)}"]`);
    if (el && findPR(state.popId)) openPopover(state.popId, el); else closePopover();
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
  const p = state.profile;
  const av = $('#avatar');
  av.title = p ? `${p.name} (${p.email})` : '';
  av.textContent = p ? p.name.charAt(0).toUpperCase() : '';
}

function renderMini() {
  const mc = state.miniCursor;
  const start = startOfWeek(mc);
  const today = new Date();
  const vis = visibleDays();
  const pendingDays = new Set(state.prs.filter((p) => p.status === 'review' && state.filters.review).map((p) => dayKey(new Date(p.time))));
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
        return `<button class="mc-day ${cls}" data-goto="${d.getTime()}">${d.getDate()}${pendingDays.has(dayKey(d)) ? '<i></i>' : ''}</button>`;
      }).join('')}
    </div>`;
}

function renderCalList() {
  $('#calList').innerHTML = Object.entries(CATS).map(([k, c]) => {
    const n = state.prs.filter((p) => p.status === k).length;
    return `<li><label class="cal-item" style="--c:${c.color}" title="${n} PR${n !== 1 ? 's' : ''}">
      <input type="checkbox" data-cat="${k}" ${state.filters[k] ? 'checked' : ''}>
      <span class="cb"></span><span class="cal-label">${c.label}</span><span class="cal-count">${n || ''}</span>
    </label></li>`;
  }).join('');
}

function renderStats() {
  const s = startOfWeek(state.cursor);
  const e = addDays(s, 7);
  const inWeek = state.prs.filter((p) => { const t = new Date(p.time); return t >= s && t < e; });
  const count = (st) => inWeek.filter((p) => p.status === st).length;
  const done = count('approved') + count('merged');
  const pct = inWeek.length ? Math.round((done / inWeek.length) * 100) : 0;
  const end = addDays(s, 6);
  const ab = (d) => MONTHS[d.getMonth()].slice(0, 3).toUpperCase() + '.';
  const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  $('#stats').innerHTML = `
    <h3>Estatísticas da semana</h3>
    <div class="stats">
      <div class="stats-range">${s.getDate()}${s.getMonth() !== end.getMonth() ? ' ' + ab(s) : ''} – ${end.getDate()} ${ab(end)} ${end.getFullYear()}</div>
      <p>${pl(inWeek.length, 'PR enviado', 'PRs enviados')}</p>
      <p class="muted">${count('review')} aguardando · ${count('changes')} com ajustes · ${done} aprovados/concluídos</p>
      <div class="bar" title="${pct}% aprovados ou concluídos"><span style="width:${pct}%"></span></div>
      <p class="muted">${pct}% aprovados ou concluídos</p>
    </div>`;
}

function renderView() {
  if (state.view === 'month') renderMonth();
  else renderTimeGrid(visibleDays());
}

function eventHtml(e) {
  const { p } = e;
  const top = (e.start / 60) * HOUR_H;
  const h = Math.max(((e.end - e.start) / 60) * HOUR_H - 2, 20);
  const w = 100 / e.ncols;
  const label = `${prRef(p)}${p.title}`;
  return `<div class="ev ${p.status === 'merged' ? 'seen' : 'unseen'} draggable${state.popId === p.id ? ' active' : ''}" data-id="${esc(p.id)}"
    style="--c:${CATS[p.status].color};top:${top}px;height:${h}px;left:calc(${e.col * w}% + 1px);width:calc(${w}% - 5px)"
    title="${esc(tagsText(p) + label)}">
    <div class="ev-title">${esc(label)}</div>
    <div class="ev-sub"><span class="ev-time">${fmtTime(new Date(p.time))}</span> · ${esc(p.repo)}${p.tags.length ? ' · ' + esc(p.tags.join(' ')) : ''}</div>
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
          ${days.map((d) => `<div class="tg-col" data-day="${d.getTime()}">
              ${layoutDay(map.get(dayKey(d)) || []).map(eventHtml).join('')}
              ${sameDay(d, today) ? `<div class="now-line" style="top:${nowTop()}px"></div>` : ''}
            </div>`).join('')}
        </div>
      </div>
    </div>`;
  const body = $('#tgBody');
  body.scrollTop = prevScroll ?? Math.max(0, (Math.min(today.getHours(), 17) - 3) * HOUR_H);
  // registrado depois do scroll programático acima, para ele não fechar o popover
  requestAnimationFrame(() => body.addEventListener('scroll', closePopover, { passive: true }));
}

function chipHtml(p) {
  return `<div class="chip ${p.status === 'merged' ? 'seen' : 'unseen'}" data-id="${esc(p.id)}" style="--c:${CATS[p.status].color}" title="${esc(tagsText(p) + prRef(p) + p.title)}">
    <span class="chip-dot"></span><span class="chip-time">${fmtTime(new Date(p.time))}</span>
    <span class="chip-title">${esc(prRef(p) + p.title)}</span></div>`;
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
          return `<div class="mv-cell ${d.getMonth() !== c.getMonth() ? 'other' : ''}" data-day="${d.getTime()}">
            <button class="mv-num ${sameDay(d, today) ? 'is-today' : ''}" data-goto="${d.getTime()}">${label}</button>
            ${list.slice(0, MAX).map(chipHtml).join('')}
            ${list.length > MAX ? `<button class="mv-more" data-goto="${d.getTime()}">Mais ${list.length - MAX}</button>` : ''}
          </div>`;
        }).join('')}
      </div>
    </div>`;
}

// ---------------------------------------------------------------- popover do PR
function openPopover(id, anchor) {
  const p = findPR(id);
  if (!p) return;
  document.querySelectorAll('.ev.active').forEach((e) => e.classList.remove('active'));
  anchor.classList.add('active');
  state.popId = id;
  const d = new Date(p.time);
  const pop = $('#popover');
  pop.innerHTML = `
    <div class="pop-tools">
      <button class="icon-btn sm" data-act="copy" title="Copiar mensagem no padrão">${icon('copy')}</button>
      <button class="icon-btn sm" data-act="edit" title="Editar">${icon('edit')}</button>
      <button class="icon-btn sm" data-act="delete" title="Excluir">${icon('trash')}</button>
      <button class="icon-btn sm" data-act="close" title="Fechar">${icon('close')}</button>
    </div>
    <div class="pop-main">
      <span class="pop-sq" style="background:${CATS[p.status].color}"></span>
      <div>
        ${p.tags.length ? `<div class="pop-tags">${p.tags.map((t) => `<span class="tag-chip">${esc(t)}</span>`).join('')}</div>` : ''}
        <div class="pop-title">${esc(p.title)}</div>
        <div class="pop-when">Enviado ${DOW_LONG[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]} · ${fmtTime(d)}</div>
      </div>
    </div>
    <div class="pop-row">${icon('repo')}<span>${esc(p.repo)}${p.number ? ` <b>!${p.number}</b>` : ''}${p.project ? ` <span class="muted">· ${esc(p.project)}</span>` : ''}</span></div>
    ${p.reviewers.length ? `<div class="pop-row">${icon('person')}<span>${p.reviewers.map((r) => `<span title="${esc(r)}">${esc(reviewerName(r))}</span>`).join(', ')}</span></div>` : ''}
    <div class="pop-row">${icon('link')}<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" data-act="open" class="pop-link">${esc(p.url)}</a></div>
    <div class="status-row">
      ${Object.entries(CATS).map(([k, c]) => `<button class="status-chip ${p.status === k ? 'on' : ''}" data-act="status" data-status="${k}" style="--c:${c.color}">${c.label}</button>`).join('')}
    </div>
    <div class="pop-foot">
      <button class="btn text" data-act="copy">Copiar mensagem</button>
      <a class="btn primary" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" data-act="open">Abrir PR</a>
    </div>`;
  pop.classList.remove('hidden');
  positionPopover(anchor);
}

function positionPopover(anchor) {
  const pop = $('#popover');
  const r = anchor.getBoundingClientRect();
  const pw = pop.offsetWidth;
  const ph = pop.offsetHeight;
  let left = r.right + 8;
  if (left + pw > innerWidth - 8) left = r.left - pw - 8;
  if (left < 8) left = Math.max(8, Math.min(innerWidth - pw - 8, r.left));
  const top = Math.min(r.top, innerHeight - ph - 8);
  pop.style.left = `${left}px`;
  pop.style.top = `${Math.max(8, top)}px`;
}

function closePopover() {
  if (!state.popId) return;
  state.popId = null;
  $('#popover').classList.add('hidden');
  document.querySelectorAll('.ev.active').forEach((e) => e.classList.remove('active'));
}

function setStatus(p, status) {
  if (p.status === status) return;
  const prev = p.status;
  p.status = status;
  p.statusAt = new Date().toISOString();
  state.filters[status] = true;
  store.set('filters', state.filters);
  savePRs();
  renderAll();
  toast(`${prRef(p)}${p.title.slice(0, 40)}${p.title.length > 40 ? '…' : ''}: ${CATS[status].label.toLowerCase()}`, {
    action: 'Desfazer', onAction: () => { p.status = prev; savePRs(); renderAll(); },
  });
}

async function copyMessage(p) {
  try {
    await navigator.clipboard.writeText(formatMessage(p));
    toast('Mensagem copiada no padrão. É só colar no Chat.');
  } catch {
    toast('Não foi possível copiar para a área de transferência.', { type: 'error' });
  }
}

function deletePR(p) {
  const idx = state.prs.indexOf(p);
  state.prs = state.prs.filter((x) => x !== p);
  savePRs();
  closePopover();
  renderAll();
  toast('PR removido da agenda.', {
    action: 'Desfazer', onAction: () => { state.prs.splice(Math.max(0, idx), 0, p); savePRs(); renderAll(); },
  });
}

// ---------------------------------------------------------------- diálogo "Subir PR"
function openPrDialog(init = {}) {
  closePopover();
  closeProfileMenu();
  const f = $('#prForm');
  const existing = init.id ? findPR(init.id) : null;
  state.editing = existing ? existing.id : null;
  const t = new Date(init.time || Date.now());
  f.raw.value = init.raw || '';
  f.repo.value = init.repo || '';
  f.tags.value = (init.tags || []).join(', ');
  f.title.value = init.title || '';
  f.url.value = init.url || '';
  f.reviewers.value = (init.reviewers || []).join('; ');
  f.date.value = toDateInput(t);
  f.time.value = toTimeInput(t);
  $('#prStatus').innerHTML = Object.entries(CATS).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join('');
  f.status.value = init.status || 'review';
  $('#prModalTitle').textContent = existing ? 'Editar PR' : 'Subir PR';
  $('#prSave').textContent = existing ? 'Salvar' : 'Subir PR';
  $('#prDelete').classList.toggle('hidden', !existing);
  setPrError(null);
  if (init.raw && !existing) fillFromRaw();
  renderPreview();
  $('#prModal').classList.remove('hidden');
  (f.raw.value ? $('#prSave') : f.raw).focus();
}

function closePrDialog() {
  $('#prModal').classList.add('hidden');
  state.editing = null;
}

function setPrError(msg) {
  $('#prError').textContent = msg || '';
  $('#prError').classList.toggle('hidden', !msg);
}

/** Preenche os campos a partir da mensagem colada. */
function fillFromRaw() {
  const f = $('#prForm');
  const p = parseChatMessage(f.raw.value);
  f.repo.value = p.repo;
  f.tags.value = p.tags.join(', ');
  f.title.value = p.title;
  f.url.value = p.url;
  f.reviewers.value = p.reviewers.join('; ');
}

function readPrForm() {
  const f = $('#prForm');
  const [y, m, d] = f.date.value.split('-').map(Number);
  const [hh, mm] = f.time.value.split(':').map(Number);
  const t = new Date(y, m - 1, d, hh, mm);
  // aceita também "[BE][FEAT] - Título" digitado direto no campo de título
  const fromTitle = splitTags(f.title.value);
  const tags = [...new Set([
    ...f.tags.value.split(/[,;\s[\]]+/).map((s) => s.trim().toUpperCase()).filter(Boolean),
    ...fromTitle.tags,
  ])];
  const url = f.url.value.trim();
  const { number, project } = parseUrl(url);
  return {
    repo: f.repo.value.trim(),
    tags,
    title: fromTitle.title,
    url,
    number,
    project,
    reviewers: f.reviewers.value.split(/\s*;\s*|\n/).map((r) => r.replace(/^@+/, '').trim()).filter(Boolean),
    status: f.status.value,
    time: isNaN(t) ? '' : t.toISOString(),
    raw: f.raw.value,
  };
}

/** Prévia do evento no padrão, como vai aparecer na agenda. */
function renderPreview() {
  const d = readPrForm();
  const c = CATS[d.status] || CATS.review;
  $('#prPreview').innerHTML = d.title || d.repo || d.url
    ? `<div class="pv" style="--c:${c.color}">
        ${d.tags.length ? `<div class="pop-tags">${d.tags.map((t) => `<span class="tag-chip">${esc(t)}</span>`).join('')}</div>` : ''}
        <div class="pv-title">${esc(prRef(d) + (d.title || '(sem título)'))}</div>
        <div class="pv-sub">${esc(d.repo || 'repositório?')}${d.reviewers.length ? ' · ' + esc(d.reviewers.map(reviewerName).join(', ')) : ''}</div>
      </div>`
    : '<div class="pv empty">A prévia aparece aqui quando você colar a mensagem.</div>';
}

function validate(d) {
  if (!d.url) return 'Não encontrei o link do PR na mensagem.';
  if (!/^https?:\/\//.test(d.url)) return 'O link do PR precisa começar com http(s)://.';
  if (!d.title) return 'Não encontrei o título do PR.';
  if (!d.repo) return 'Não encontrei o repositório.';
  if (!d.time) return 'Data ou hora inválida.';
  const dup = state.prs.find((p) => p.url === d.url && p.id !== state.editing);
  if (dup) return `Esse PR já está na agenda (${fmtWhen(new Date(dup.time))}).`;
  return null;
}

function savePrDialog(e) {
  e.preventDefault();
  const data = readPrForm();
  const err = validate(data);
  if (err) return setPrError(err);
  let p = state.editing && findPR(state.editing);
  const isNew = !p;
  if (p) Object.assign(p, data);
  else {
    p = { id: newId(), ...data, createdAt: new Date().toISOString() };
    state.prs.push(p);
  }
  state.filters[p.status] = true;
  store.set('filters', state.filters);
  savePRs();
  closePrDialog();
  setCursor(new Date(p.time));
  renderAll();
  toast(isNew ? `PR enviado: ${prRef(p)}${p.repo}` : 'PR atualizado.', {
    action: isNew ? 'Ver' : undefined, onAction: () => focusPR(p.id),
  });
}

// ---------------------------------------------------------------- arrastar para mudar o horário
let suppressClick = false;
function bindDrag() {
  let drag = null;
  $('#calPanel').addEventListener('pointerdown', (e) => {
    const el = e.button === 0 && e.target.closest('.ev.draggable');
    if (!el) return;
    drag = { el, id: el.dataset.id, x: e.clientX, y: e.clientY, grab: e.clientY - el.getBoundingClientRect().top, moved: false };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.moved = true;
      closePopover();
      drag.el.classList.add('dragging');
      document.body.classList.add('is-dragging');
    }
    const cols = [...document.querySelectorAll('.tg-col')];
    const col = cols.find((c) => { const r = c.getBoundingClientRect(); return e.clientX >= r.left && e.clientX < r.right; })
      || drag.col || drag.el.parentElement;
    const r = col.getBoundingClientRect();
    const min = Math.max(0, Math.min(1440 - SNAP, Math.round((((e.clientY - drag.grab - r.top) / HOUR_H) * 60) / SNAP) * SNAP));
    if (drag.el.parentElement !== col) col.appendChild(drag.el);
    drag.col = col;
    drag.min = min;
    Object.assign(drag.el.style, { top: `${(min / 60) * HOUR_H}px`, left: '1px', width: 'calc(100% - 5px)' });
    const t = new Date(Number(col.dataset.day));
    t.setMinutes(min);
    const time = drag.el.querySelector('.ev-time');
    if (time) time.textContent = fmtTime(t);
  });
  window.addEventListener('pointerup', () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.moved) return;
    document.body.classList.remove('is-dragging');
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    const p = findPR(d.id);
    if (!p) return renderAll();
    const t = new Date(Number(d.col.dataset.day));
    t.setMinutes(d.min);
    const prev = p.time;
    p.time = t.toISOString();
    savePRs();
    renderAll();
    toast(`Movido para ${fmtWhen(t)}`, { action: 'Desfazer', onAction: () => { p.time = prev; savePRs(); renderAll(); } });
  });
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

// ---------------------------------------------------------------- eventos
function bind() {
  document.querySelectorAll('[data-icon]').forEach((el) => { el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)); });

  $('#loginForm').onsubmit = login;
  $('#menuBtn').onclick = () => $('#layout').classList.toggle('collapsed');
  $('#todayBtn').onclick = () => { setCursor(new Date()); closePopover(); renderAll(); };
  $('#prevBtn').onclick = () => shift(-1);
  $('#nextBtn').onclick = () => shift(1);
  $('#viewSelect').onchange = (e) => setView(e.target.value);
  $('#createBtn').onclick = (e) => { e.stopPropagation(); openPrDialog(); };
  $('#avatar').onclick = (e) => {
    e.stopPropagation();
    if ($('#profileMenu').classList.contains('hidden')) openProfileMenu(); else closeProfileMenu();
  };
  $('#profileMenu').onclick = (e) => {
    e.stopPropagation();
    if (e.target.closest('[data-act="logout"]')) logout();
  };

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
    if (suppressClick) return;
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
    if (!p) return closePopover();
    const act = a.dataset.act;
    if (act === 'close') closePopover();
    else if (act === 'edit') openPrDialog(p);
    else if (act === 'delete') deletePR(p);
    else if (act === 'copy') copyMessage(p);
    else if (act === 'status') setStatus(p, a.dataset.status);
    else if (act === 'open' && platform.isTauri) { e.preventDefault(); platform.openUrl(p.url); }
  };

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#popover')) closePopover();
    if (!e.target.closest('#profileMenu')) closeProfileMenu();
  });
  window.addEventListener('resize', () => { closePopover(); closeProfileMenu(); });

  // diálogo
  const pf = $('#prForm');
  pf.onsubmit = savePrDialog;
  pf.raw.oninput = () => { fillFromRaw(); renderPreview(); setPrError(null); };
  pf.oninput = (e) => { if (e.target !== pf.raw) { renderPreview(); setPrError(null); } };
  pf.status.onchange = renderPreview;
  $('#prDelete').onclick = () => { const p = findPR(state.editing); closePrDialog(); if (p) deletePR(p); };
  $('#prModal').onclick = (e) => { if (e.target.id === 'prModal' || e.target.closest('[data-close]')) closePrDialog(); };

  bindDrag();

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closePopover(); closeProfileMenu(); closePrDialog(); return; }
    if (!state.profile || !$('#prModal').classList.contains('hidden')) return;
    if (e.target.closest('input, select, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 't') $('#todayBtn').click();
    else if (k === 'j' || k === 'n') shift(1);
    else if (k === 'k' || k === 'p') shift(-1);
    else if (k === 'd') setView('day');
    else if (k === 'w' || k === 's') setView('week');
    else if (k === 'm') setView('month');
    else if (k === '/') { e.preventDefault(); $('#searchBtn').click(); }
  });

  // linha do "agora" e virada de dia
  let lastDay = dayKey(new Date());
  setInterval(() => {
    if (dayKey(new Date()) !== lastDay) { lastDay = dayKey(new Date()); renderAll(); return; }
    document.querySelectorAll('.now-line').forEach((el) => { el.style.top = `${nowTop()}px`; });
  }, 60e3);
}

function start() {
  bind();
  if (platform.isTauri) document.body.classList.add('is-desktop');
  if (state.profile) loadPRs(); else showLogin();
  renderAll();
}
start();
