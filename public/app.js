import { parseChatMessage, splitTags, parseUrl, reviewerName, formatMessage, splitSqlScript, detectSqlDialect, extractSqlObjects } from './parse.js';
import * as db from './db.js';
import { createAdmin } from './admin.js';

// ---------------------------------------------------------------- constantes
// cada status do PR é uma "agenda", como no Google Calendar
const CATS = {
  review: { label: 'Aguardando revisão', color: '#8ab4f8' },
  changes: { label: 'Ajustes solicitados', color: '#fcad70' },
  approved: { label: 'Aprovados', color: '#81c995' },
  rejected: { label: 'Reprovados', color: '#f28b82' },
  merged: { label: 'Concluídos', color: '#c58af9' },
};
// tipos de item que dá para criar; todos seguem a mesma regra: só quem foi marcado aprova ou reprova
const KINDS = {
  pr: {
    label: 'PRs', short: 'PR', create: 'Pull Request', edit: 'Editar PR', color: '#a8c7fa',
    sent: 'PR enviado', updated: 'PR atualizado.', removed: 'PR removido da agenda.',
    repo: 'Repositório', title: 'Título', url: 'Link do PR', urlRequired: true, reviewers: 'Revisores', open: 'Abrir PR',
    placeholder: 'Repositório\n\nFEAT/FIX - FE/BE - Título do PR\n\nhttps://dev.azure.com/.../pullrequest/00000\n\n@Nome do revisor',
  },
  release: {
    label: 'Releases PRD', short: 'Release', create: 'Release PRD', edit: 'Editar release de PRD', color: '#fdd663',
    sent: 'Release de PRD enviada', updated: 'Release de PRD atualizada.', removed: 'Release de PRD removida da agenda.',
    repo: 'Sistema / repositório', title: 'O que vai para produção', noTitle: true, url: 'Link da release (opcional)', reviewers: 'Aprovadores', open: 'Abrir link',
    placeholder: 'Sistema\n\nhttps://dev.azure.com/.../_release (opcional)\n\n@Nome de quem aprova',
  },
  dba: {
    label: 'Requisição DBA', short: 'DBA', create: 'Requisição DBA', edit: 'Editar requisição DBA', color: '#78d9ec',
    sent: 'Requisição para o DBA enviada', updated: 'Requisição atualizada.', removed: 'Requisição removida da agenda.',
    repo: 'Banco / servidor', title: 'O que precisa ser feito', url: 'Link do chamado ou script (opcional)', reviewers: 'Revisores', titleOptional: true, open: 'Abrir link', sql: true,
    placeholder: 'Cole aqui o script SQL completo que deve ser executado. O tipo de banco (PostgreSQL ou SQL Server) é identificado automaticamente.', rawLabel: 'Script SQL a ser executado pelo DBA',
  },
};
const kindOf = (p) => KINDS[p?.kind] || KINDS.pr;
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
  chevD: 'M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z',
  search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z',
  chat: 'M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm0 14H5.17L4 17.17V4h16v12zM6 12h12v2H6zm0-3h12v2H6zm0-3h12v2H6z',
  smile: 'M11.99 2A10 10 0 1 0 12 22a10 10 0 0 0-.01-20zM12 20a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm3.5-9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm-7 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm3.5 6.5a5.5 5.5 0 0 0 5.11-3.5H6.89A5.5 5.5 0 0 0 12 17.5z',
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
const firstName = (s) => String(s || '').split(' ')[0];
const DIALECT_NAME = { POSTGRES: 'PostgreSQL', 'SQL SERVER': 'SQL Server' };
// só endereços http(s) viram link clicável (texto livre ou "javascript:" nunca vão para um href)
const isHttp = (u) => /^https?:\/\//i.test(String(u || ''));
const tagsText = (p) => (p.tags?.length ? p.tags.map((t) => `[${t}]`).join('') + ' ' : '');
const prRef = (p) => (p.number && (p.kind || 'pr') === 'pr' ? `!${p.number} ` : '');
const kindBadge = (p) => ((p.kind || 'pr') === 'pr' ? '' : `<span class="kind-badge" style="--k:${kindOf(p).color}">${kindOf(p).short}</span>`);
function fmtWhen(d) {
  const today = new Date();
  const day = sameDay(d, today) ? 'hoje' : sameDay(d, addDays(today, -1)) ? 'ontem' : sameDay(d, addDays(today, 1)) ? 'amanhã'
    : `${DOW[d.getDay()].toLowerCase()} ${d.getDate()} de ${MONTHS[d.getMonth()].slice(0, 3)}.`;
  return `${day} às ${fmtTime(d)}`;
}

const initial = (name) => esc(String(name || '?').charAt(0).toUpperCase());
const avatarHtml = (p, cls = '') => (p.photo
  ? `<img class="avatar ${cls}" src="${esc(p.photo)}" alt="" referrerpolicy="no-referrer">`
  : `<div class="avatar ${cls}">${initial(p.name)}</div>`);

const store = {
  get(k, d) { try { const v = localStorage.getItem('pr-agenda:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem('pr-agenda:' + k, JSON.stringify(v)); },
  del(k) { localStorage.removeItem('pr-agenda:' + k); },
};

// ---------------------------------------------------------------- estado
let popScroll = null; // rolagem da agenda quando o card abriu: ele só fecha se ela mudar depois disso
let gridPad = 0; // folga (px) depois das 24h, para o card de um item do fim do dia também caber embaixo dele
let pendingStatus = null; // { id, status, timers }: escolha de status feita, card ainda sumindo
/** "Assinatura" do que o card mostra, para só redesenhá-lo quando algo mudou. */
const popSig = (p) => JSON.stringify([p, state.users.length, state.role, ruleOf(p.kind), isOverdue(p), state.reactions.get(p.id)]);

const state = {
  profile: null, // { uid, name, email, photo } — vem do login com Google
  role: null, // ver ROLES em admin.js (o banco é quem garante)
  teams: [], // { id, name, repos, members, reviewers }
  rules: {}, // por tipo: { min, hours }
  who: '', // filtro de quem vê tudo: 'u:<uid>' ou 't:<id da equipe>'
  autoReviewers: '', // revisores que o site preencheu pela equipe, no diálogo
  users: [], // todas as pessoas que já entraram no site (para achar os revisores)
  view: store.get('view', 'week'),
  cursor: startOfDay(new Date()),
  miniCursor: firstOfMonth(new Date()),
  prs: [],
  dismissed: store.get('dismissed', []), // avisos ao autor que a pessoa já fechou (ver noticeKey)
  reactions: new Map(), // id do item -> [{ uid, emoji }]
  filters: { review: true, changes: true, approved: true, rejected: true, merged: true, ...store.get('filters', {}) },
  origin: { mine: true, toReview: true, ...store.get('origin', {}) },
  kinds: { pr: true, release: true, dba: true, ...store.get('kinds', {}) },
  editKind: 'pr', // tipo do item aberto no diálogo
  search: '',
  popId: null,
  editing: null,
  reviewerPick: new Map(), // no diálogo: revisor (texto) -> uid escolhido à mão
  unsub: [],
};

const findPR = (id) => state.prs.find((p) => p.id === id);
const isAuthor = (p) => p.authorUid === state.profile?.uid;
const isReviewer = (p) => (p.reviewerUids || []).includes(state.profile?.uid);
const isAdmin = () => state.role === 'superadmin' || state.role === 'admin';
const seesAll = () => isAdmin() || state.role === 'viewer';
const canCreate = () => isAdmin() || state.role === 'member';
/** Pode editar, mover e excluir: quem criou, menos com acesso somente leitura. */
const canEdit = (p) => isAuthor(p) && state.role !== 'viewer';
/** Itens dos outros aparecem? Só para quem vê tudo; de início, ligado apenas para somente leitura. */
const showsOthers = () => seesAll() && (state.origin.others ?? state.role === 'viewer');
/** Itens que contam na lateral: os meus e, se ligado, os de todo mundo. */
const scopedPRs = () => state.prs.filter((p) => showsOthers() || isAuthor(p) || isReviewer(p));
const ruleOf = (kind) => state.rules[kind || 'pr'] || { min: 1, hours: null };
/** Aprovações que contam: só as de quem ainda é revisor do item. */
const approvalsOf = (p) => (p.approvals || []).filter((a) => p.reviewerUids.includes(a.id));
const deadlineOf = (p) => { const h = ruleOf(p.kind).hours; return h ? new Date(new Date(p.createdAt).getTime() + h * 36e5) : null; };
const isOverdue = (p) => (p.status === 'review' || p.status === 'changes') && !!deadlineOf(p) && deadlineOf(p) < new Date();
const lateBadge = (p) => (isOverdue(p) ? '<span class="late-badge">Atrasado</span>' : '');
const userByUid = (uid) => state.users.find((u) => u.uid === uid);

/** O banco recusou por permissão (RLS ou as regras do gatilho em supabase/schema.sql). */
const denied = (err) => err?.code === '42501';

/** Mensagem amigável para erros do Supabase. As regras do banco já mandam o motivo em português. */
function failed(err) {
  console.error(err);
  const msg = denied(err)
    ? (err.message && err.message !== 'Sem permissão' ? err.message : 'Você não tem permissão para fazer isso.')
    : err instanceof TypeError ? 'Sem conexão com o servidor. Tente de novo.' : 'Algo deu errado. Tente de novo.';
  toast(msg, { type: 'error' });
}

// ---------------------------------------------------------------- login com Google
function showLogin(msg) {
  $('#loginScreen').classList.remove('hidden');
  $('#loginError').textContent = msg || '';
  $('#loginError').classList.toggle('hidden', !msg);
  $('#loginBtn').disabled = !db.configured;
  startGoogleSignIn();
}

// One Tap: caixinha do Google no canto da tela de login. Se o navegador bloquear o script (ex.: Brave),
// só ela não aparece; o botão "Entrar com Google" vai direto ao Google por redirecionamento.
let gisScript = null;
function loadGoogleScript() {
  gisScript ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve(window.google);
    s.onerror = () => { gisScript = null; reject(new Error('Não carregou o login do Google')); };
    document.head.appendChild(s);
  });
  return gisScript;
}

async function startGoogleSignIn() {
  if (!db.configured || !db.googleClientId) return;
  try {
    const google = await loadGoogleScript();
    if ($('#loginScreen').classList.contains('hidden')) return; // entrou enquanto carregava
    const nonce = await db.makeNonce(); // novo a cada abertura da tela de login
    google.accounts.id.initialize({
      client_id: db.googleClientId,
      nonce: nonce.hashed,
      context: 'signin',
      ux_mode: 'popup',
      use_fedcm_for_prompt: true,
      itp_support: true,
      cancel_on_tap_outside: false,
      callback: async ({ credential }) => {
        try {
          await db.loginWithGoogleToken(credential, nonce.raw); // onUser cuida do resto
        } catch (err) {
          console.error(err);
          showLogin('Não foi possível entrar. Tente de novo.');
        }
      },
    });
    google.accounts.id.prompt(); // caixinha "Fazer login em … com google.com"
  } catch (err) {
    console.warn(err); // sem One Tap (ex.: Brave bloqueia o script): o botão continua funcionando
  }
}

async function login() {
  $('#loginBtn').disabled = true;
  try {
    await db.loginWithGoogleRedirect(); // vai para a escolha de conta do Google e volta já logado
  } catch (err) {
    console.error(err);
    showLogin('Não foi possível entrar. Tente de novo.');
  }
}

let blockedMsg = ''; // por que a pessoa foi desconectada, para a tela de login mostrar
let loginSeq = 0;

/** Fora da lista de acesso: sai da conta e explica na tela de login. */
function blockAccess(user) {
  blockedMsg = `A conta ${user.email} não tem acesso. Peça ao administrador para adicionar você.`;
  logout();
}

/** Confere se a pessoa continua com acesso (ao voltar para a aba). */
async function recheckAccess() {
  const user = state.profile;
  if (!user) return;
  try {
    const role = await db.myRole();
    if (state.profile !== user) return;
    if (!role) return blockAccess(user);
    if (role !== state.role) { state.role = role; admin.reset(); renderAll(); }
  } catch (err) {
    console.warn(err); // sem conexão: tenta de novo na próxima vez
  }
}

async function onUser(user) {
  const seq = ++loginSeq;
  state.unsub.forEach((u) => u());
  state.unsub = [];
  closeProfileMenu();
  closePopover();
  closePrDialog();
  closeRaw();
  closeChanges();
  admin.reset();
  state.prs = [];
  state.reactions = new Map();
  state.users = [];
  state.profile = null;
  state.role = null;
  state.teams = [];
  state.rules = {};
  state.who = '';
  if (!user) {
    renderAll();
    const blocked = blockedMsg;
    blockedMsg = '';
    return showLogin(db.configured
      ? blocked || db.loginErrorFromUrl() || ''
      : 'O Supabase ainda não foi configurado (public/supabase-config.js).');
  }
  let role = 'member';
  try {
    role = await db.myRole();
  } catch (err) {
    if (seq === loginSeq) failed(err); // segue como pessoa comum: quem barra de verdade é o banco
  }
  if (seq !== loginSeq) return; // saiu ou trocou de conta enquanto conferia
  if (!role) return blockAccess(user);
  state.role = role;
  state.profile = user;
  $('#loginScreen').classList.add('hidden');
  renderAll();
  db.saveProfile(user).catch(failed);
  state.unsub.push(
    db.watchUsers((users) => { state.users = users; renderAll(); admin.refresh(); }, failed),
    db.watchTeams((teams) => { state.teams = teams; renderAll(); admin.refresh(); }, failed),
    db.watchRules((rules) => { state.rules = rules; renderAll(); admin.refresh(); }, failed),
    db.watchReactions((map) => { state.reactions = map; renderAll(); }, failed),
    db.watchPRs(user.uid, (prs) => { state.prs = prs; renderAll(); admin.refresh(); }, failed),
  );
}

function logout() {
  window.google?.accounts?.id?.disableAutoSelect(); // não entra sozinho de novo logo depois de sair
  db.logout().catch(failed);
}

function openProfileMenu() {
  const m = $('#profileMenu');
  const p = state.profile;
  const mine = state.prs.filter(isAuthor).length;
  const toReview = state.prs.filter((x) => isReviewer(x) && x.status === 'review').length;
  m.innerHTML = `
    <div class="pm-head">
      ${avatarHtml(p, 'big')}
      <div><div class="pm-name">${esc(p.name)}</div><div class="muted">${esc(p.email)}</div></div>
    </div>
    <ul class="muted pm-info">
      <li>${mine} ${mine !== 1 ? 'itens criados' : 'item criado'} por você</li>
      <li>${toReview} aguardando a sua revisão</li>
      <li>Salvos na sua conta Google</li>
    </ul>
    <div class="pm-theme"><span>Tema</span><div class="seg" role="group" aria-label="Tema">${
      [['system', 'Sistema'], ['light', 'Claro'], ['dark', 'Escuro']].map(([v, l]) =>
        `<button type="button" data-theme-set="${v}" class="${window.getThemePref() === v ? 'on' : ''}" aria-pressed="${window.getThemePref() === v}">${l}</button>`).join('')
    }</div></div>
    <div class="pop-foot"><button class="btn text" data-act="logout">Sair</button></div>
    <p class="login-credit pm-credit">Authored by Alan Carvalho ·
      <a href="https://github.com/vnxcarvalho" target="_blank" rel="noopener"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg> vnxcarvalho</a></p>`;
  m.classList.remove('hidden');
  const r = $('#avatar').getBoundingClientRect();
  m.style.top = `${r.bottom + 8}px`;
  m.style.left = `${Math.max(8, r.right - m.offsetWidth)}px`;
}
const closeProfileMenu = () => $('#profileMenu').classList.add('hidden');

// menu do botão "Criar": PR, Release de PRD ou Requisição para o DBA
function openCreateMenu() {
  closePopover();
  closeProfileMenu();
  const m = $('#createMenu');
  m.innerHTML = Object.entries(KINDS).map(([k, c]) =>
    `<button class="cm-item" role="menuitem" data-kind="${k}"><span class="cm-dot" style="--k:${c.color}"></span>${c.create}</button>`).join('');
  m.classList.remove('hidden');
  const r = $('#createBtn').getBoundingClientRect();
  m.style.top = `${r.bottom + 6}px`;
  m.style.left = `${r.left}px`;
  m.querySelector('button')?.focus();
}
const closeCreateMenu = () => $('#createMenu').classList.add('hidden');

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
  state.kinds[p.kind || 'pr'] = true;
  setCursor(new Date(p.time));
  if (state.view === 'month') state.view = 'week';
  renderAll();
  requestAnimationFrame(() => {
    const el = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (!el) return;
    // centraliza rolando só a agenda: scrollIntoView rolaria também a página, escondendo a barra do topo
    const body = $('#tgBody');
    body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - (body.clientHeight - el.offsetHeight) / 2;
    openPopover(id, el);
  });
}

// ---------------------------------------------------------------- aviso ao autor
const noticeKey = (p) => `${p.id}|${p.status}|${p.statusAt}`;
const NOTICE_DAYS = 14; // reprovado há mais tempo que isso não avisa mais

/** Itens da pessoa que outro devolveu: com ajustes a fazer, ou reprovados há pouco. Some quando ela fecha o aviso. */
function returnedItems() {
  const since = Date.now() - NOTICE_DAYS * 864e5;
  return state.prs.filter((p) => isAuthor(p) && p.statusBy !== state.profile.uid && !state.dismissed.includes(noticeKey(p))
    && (p.status === 'changes' || (p.status === 'rejected' && new Date(p.statusAt) > since)))
    .sort((a, b) => new Date(b.statusAt) - new Date(a.statusAt));
}

/** Faixa acima da agenda com os itens devolvidos. Retorna quantos são. */
function renderNotice() {
  const list = state.profile ? returnedItems() : [];
  const el = $('#notice');
  el.classList.toggle('hidden', !list.length);
  const n = (status) => list.filter((p) => p.status === status).length;
  const c = n('changes');
  const r = n('rejected');
  const text = [c && `${c} ${c > 1 ? 'itens seus precisam' : 'item seu precisa'} de ajustes`,
    r && `${r} ${r > 1 ? 'itens seus foram reprovados' : 'item seu foi reprovado'}`].filter(Boolean).join(' · ');
  const html = list.length ? `<b>${text}</b>
    <div class="notice-items">${list.map((p) => `<button data-notice="${esc(p.id)}" style="--c:${CATS[p.status].color}" title="${esc(CATS[p.status].label + ': ' + prRef(p) + p.title)}"><span>${esc(prRef(p) + p.title)}</span></button>`).join('')}</div>
    <button class="icon-btn sm" data-notice-close title="Fechar aviso" aria-label="Fechar aviso">${icon('close')}</button>` : '';
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } // sem mudança, não redesenha (nem relê em voz alta)
  return list.length;
}

function dismissNotice(items) {
  state.dismissed = [...state.dismissed, ...items.map(noticeKey)].slice(-300);
  store.set('dismissed', state.dismissed);
  renderAll();
}

/** Abre o item do aviso, mesmo que os filtros ou a pesquisa o estejam escondendo. */
function openFromNotice(id) {
  const p = findPR(id);
  if (!p) return;
  state.origin.mine = true;
  state.who = '';
  state.search = '';
  $('#searchInput').value = '';
  if (p.status === 'rejected') dismissNotice([p]); // visto: não há mais o que fazer
  focusPR(id);
}

// ---------------------------------------------------------------- dados derivados
function visiblePRs() {
  const q = state.search.trim().toLowerCase();
  return state.prs.filter((p) =>
    state.filters[p.status] &&
    state.kinds[p.kind || 'pr'] !== false &&
    ((state.origin.mine && isAuthor(p)) || (state.origin.toReview && isReviewer(p))
      || (showsOthers() && !isAuthor(p) && !isReviewer(p))) &&
    inWho(p) &&
    (!q || `${kindOf(p).create} ${p.title} ${p.repo} ${p.tags.join(' ')} ${p.reviewers.join(' ')} !${p.number}`.toLowerCase().includes(q)));
}
/** Filtro por pessoa ou equipe: itens que alguma delas criou ou revisa. */
function inWho(p) {
  if (!state.who || !showsOthers()) return true;
  const id = state.who.slice(2);
  const team = state.who[0] === 't' && state.teams.find((t) => t.id === id);
  if (state.who[0] === 't' && !team) return true; // equipe excluída
  const uids = team ? team.members : [id];
  return uids.includes(p.authorUid) || p.reviewerUids.some((u) => uids.includes(u))
    || (!!team && teamOwns(team, p));
}
const teamOwns = (t, p) => t.repos.some((r) => [p.repo, p.project].some((x) => x && x.toLowerCase() === r.toLowerCase()));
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
  $('#createBtn').classList.toggle('hidden', !!state.profile && !canCreate());
  $('#settingsBtn').classList.toggle('hidden', !state.profile || !isAdmin());
  renderHeader();
  renderMini();
  renderCalList();
  renderStats();
  renderView();
  const pending = state.prs.filter((p) => p.status === 'review' && (isAuthor(p) || isReviewer(p))).length;
  const count = pending + renderNotice();
  document.title = count ? `(${count}) PR Agenda` : 'PR Agenda';
  // card aberto: com uma escolha de status em andamento, não mexe (ele já está sumindo). Senão só
  // redesenha se o PR mudou, e sem mudar o card de lugar, para ele não pular embaixo do mouse.
  if (state.popId && !pendingStatus) {
    const el = document.querySelector(`[data-id="${CSS.escape(state.popId)}"]`);
    const p = findPR(state.popId);
    if (!el || !p) closePopover();
    else if (popSig(p) !== state.popSig) openPopover(state.popId, el, { keepPos: true });
    else el.classList.add('active');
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
  av.innerHTML = !p ? '' : p.photo ? `<img src="${esc(p.photo)}" alt="" referrerpolicy="no-referrer">` : initial(p.name);
}

function renderMini() {
  const mc = state.miniCursor;
  const start = startOfWeek(mc);
  const today = new Date();
  const vis = visibleDays();
  const pendingDays = new Set(visiblePRs().filter((p) => p.status === 'review').map((p) => dayKey(new Date(p.time))));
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
  const mine = state.prs.filter(isAuthor).length;
  const toReview = state.prs.filter((p) => isReviewer(p) && p.status === 'review').length;
  const item = (key, label, n, color, title) => `<li><label class="cal-item" style="--c:${color}" title="${title}">
      <input type="checkbox" data-origin="${key}" ${(key === 'others' ? showsOthers() : state.origin[key]) ? 'checked' : ''}>
      <span class="cb"></span><span class="cal-label">${label}</span><span class="cal-count">${n || ''}</span>
    </label></li>`;
  $('#originList').innerHTML =
    item('mine', 'Criados por mim', mine, '#a8c7fa', `${mine} ${mine !== 1 ? 'itens' : 'item'}`) +
    item('toReview', 'Para eu revisar', toReview, '#f28b82', `${toReview} aguardando a sua revisão`) +
    (seesAll() ? item('others', 'De outras pessoas', state.prs.filter((p) => !isAuthor(p) && !isReviewer(p)).length, '#9aa0a6', 'Itens em que você não participa') : '');
  renderWhoFilter();
  const scoped = scopedPRs();
  $('#kindList').innerHTML = Object.entries(KINDS).map(([k, c]) => {
    const n = scoped.filter((p) => (p.kind || 'pr') === k).length;
    return `<li><label class="cal-item" style="--c:${c.color}" title="${n} ${n !== 1 ? 'itens' : 'item'}">
      <input type="checkbox" data-kind="${k}" ${state.kinds[k] ? 'checked' : ''}>
      <span class="cb"></span><span class="cal-label">${c.label}</span><span class="cal-count">${n || ''}</span>
    </label></li>`;
  }).join('');
  $('#calList').innerHTML = Object.entries(CATS).map(([k, c]) => {
    const n = scoped.filter((p) => p.status === k).length;
    return `<li><label class="cal-item" style="--c:${c.color}" title="${n} ${n !== 1 ? 'itens' : 'item'}">
      <input type="checkbox" data-cat="${k}" ${state.filters[k] ? 'checked' : ''}>
      <span class="cb"></span><span class="cal-label">${c.label}</span><span class="cal-count">${n || ''}</span>
    </label></li>`;
  }).join('');
}

function renderWhoFilter() {
  const sel = $('#whoFilter');
  sel.classList.toggle('hidden', !showsOthers());
  const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
  const people = state.users.filter((u) => u.active).sort((a, b) => a.name.localeCompare(b.name));
  const html = opt('', 'Todas as pessoas')
    + (state.teams.length ? `<optgroup label="Equipes">${state.teams.map((t) => opt('t:' + t.id, t.name)).join('')}</optgroup>` : '')
    + `<optgroup label="Pessoas">${people.map((u) => opt('u:' + u.uid, u.name)).join('')}</optgroup>`;
  // só recria se mudou, para não fechar a lista aberta
  if (sel.dataset.sig !== html) { sel.innerHTML = html; sel.dataset.sig = html; }
  sel.value = state.who;
  if (sel.selectedIndex < 0) { state.who = ''; sel.value = ''; }
}

function renderStats() {
  const s = startOfWeek(state.cursor);
  const e = addDays(s, 7);
  const inWeek = scopedPRs().filter((p) => { const t = new Date(p.time); return t >= s && t < e; });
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
      <p>${pl(inWeek.length, 'item enviado', 'itens enviados')}</p>
      ${inWeek.length ? `<p class="muted">${Object.entries(KINDS).map(([k, c]) => [inWeek.filter((p) => (p.kind || 'pr') === k).length, c.short])
        .filter(([n]) => n).map(([n, short]) => `${n} ${short}`).join(' · ')}</p>` : ''}
      <p class="muted">${count('review')} aguardando · ${count('changes')} com ajustes · ${done} aprovados/concluídos${count('rejected') ? ` · ${count('rejected')} reprovado${count('rejected') !== 1 ? 's' : ''}` : ''}</p>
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
  return `<div class="ev ${p.status === 'merged' ? 'seen' : 'unseen'}${canEdit(p) ? ' draggable' : isReviewer(p) ? ' to-review' : ''}${state.popId === p.id ? ' active' : ''}" data-id="${esc(p.id)}"
    style="--c:${CATS[p.status].color};top:${top}px;height:${h}px;left:calc(${e.col * w}% + 1px);width:calc(${w}% - 5px)"
    title="${esc(((p.kind || 'pr') === 'pr' ? '' : kindOf(p).create + ': ') + tagsText(p) + label)}">
    <div class="ev-title">${lateBadge(p)}${kindBadge(p)}${esc(label)}</div>
    <div class="ev-sub"><span class="ev-time">${fmtTime(new Date(p.time))}</span>${reactionsOf(p).map((r) => ` ${r.emoji}${r.uids.length}`).join('')} · ${isAuthor(p) ? '' : esc(firstName(p.authorName)) + ' · '}${esc(p.repo)}${p.tags.length ? ' · ' + esc(p.tags.join(' ')) : ''}</div>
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
  setGridPad(gridPad);
  body.scrollTop = prevScroll ?? Math.max(0, (Math.min(today.getHours(), 17) - 3) * HOUR_H);
  // registrado depois do scroll programático acima, para ele não fechar o popover
  requestAnimationFrame(() => body.addEventListener('scroll', () => {
    if (body.scrollTop === popScroll) return;
    closePopover();
    // a folga só sai quando não está mais à vista, para a agenda não pular
    if (gridPad && body.isConnected && body.scrollTop + body.clientHeight <= 24 * HOUR_H) setGridPad(0);
  }, { passive: true }));
}

function setGridPad(px) {
  gridPad = px;
  $('#tgBody').style.paddingBottom = px ? `${px}px` : '';
}

function chipHtml(p) {
  return `<div class="chip ${p.status === 'merged' ? 'seen' : 'unseen'}" data-id="${esc(p.id)}" style="--c:${CATS[p.status].color}" title="${esc(tagsText(p) + prRef(p) + p.title)}">
    <span class="chip-dot"></span><span class="chip-time">${fmtTime(new Date(p.time))}</span>
    <span class="chip-title">${lateBadge(p)}${kindBadge(p)}${esc(prRef(p) + p.title)}</span></div>`;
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
function openPopover(id, anchor, { keepPos = false } = {}) {
  // outro PR aberto enquanto o anterior ainda some: grava a escolha dele já e abre este por inteiro
  if (pendingStatus && pendingStatus.id !== id) {
    finishPendingStatus();
    // gravar redesenha a agenda: o bloco clicado foi trocado por um novo, que pode ter mudado de lugar
    anchor = document.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (!anchor) return;
  }
  const p = findPR(id);
  if (!p) return;
  state.popSig = popSig(p);
  document.querySelectorAll('.ev.active').forEach((e) => e.classList.remove('active'));
  anchor.classList.add('active');
  state.popId = id;
  const d = new Date(p.time);
  const mine = canEdit(p);
  const K = kindOf(p);
  const links = p.reviewerLinks || [];
  const reviewersHtml = p.reviewers.map((r, i) => {
    const u = links[i] && userByUid(links[i]);
    const mark = links[i] ? '' : mine ? ' <span class="warn" title="Sem conta ligada: essa pessoa não consegue ver nem aprovar. Edite para ligar.">(sem conta)</span>' : '';
    return `<span title="${esc(u ? `${r} · ${u.email}` : r)}">${esc(reviewerName(r))}${mark}</span>`;
  }).join(', ');
  const approved = (p.status === 'approved' || p.status === 'merged') && p.approvedByName;
  const approvedNames = p.approvals?.length > 1 ? p.approvals.map((a) => a.name).join(', ') : p.approvedByName;
  const pending = p.status === 'review' || p.status === 'changes';
  const min = ruleOf(p.kind).min;
  const partial = approvalsOf(p);
  const deadline = pending && deadlineOf(p);
  const linked = [...new Set(p.reviewerUids)].map((uid) => userByUid(uid) || { uid, name: p.reviewers[links.indexOf(uid)] || 'Revisor' });
  const newOnes = state.users.filter((u) => u.active && u.canReview && u.uid !== p.authorUid && !p.reviewerUids.includes(u.uid));
  const canSwap = isAdmin() && pending && linked.length && newOnes.length;
  const options = (l) => l.map((u) => `<option value="${esc(u.uid)}">${esc(u.name)}</option>`).join('');
  const rejected = p.status === 'rejected' && (userByUid(p.statusBy) || { name: 'um revisor' });
  const pop = $('#popover');
  pop.innerHTML = `
    <div class="pop-tools">
      <button class="icon-btn sm" data-act="copy" title="Copiar mensagem no padrão">${icon('copy')}</button>
      ${mine ? `<button class="icon-btn sm" data-act="edit" title="Editar">${icon('edit')}</button>
      <button class="icon-btn sm" data-act="delete" title="Excluir">${icon('trash')}</button>` : ''}
      <button class="icon-btn sm" data-act="close" title="Fechar">${icon('close')}</button>
    </div>
    <div class="pop-main">
      <span class="pop-sq" style="background:${CATS[p.status].color}"></span>
      <div>
        <div class="pop-kind" style="--k:${K.color}">${K.create}</div>
        ${p.tags.length ? `<div class="pop-tags">${p.tags.map((t) => `<span class="tag-chip">${esc(t)}</span>`).join('')}</div>` : ''}
        <div class="pop-title">${esc(p.title)}</div>
        <div class="pop-when">Enviado ${DOW_LONG[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]} · ${fmtTime(d)}</div>
      </div>
    </div>
    <div class="pop-row">${icon('repo')}<span>${esc(p.repo)}${p.number ? ` <b>!${p.number}</b>` : ''}${p.project ? ` <span class="muted">· ${esc(p.project)}</span>` : ''}</span></div>
    ${mine ? '' : `<div class="pop-row">${icon('person')}<span>Enviado por <b>${esc(p.authorName || '?')}</b></span></div>`}
    ${p.reviewers.length ? `<div class="pop-row">${icon('person')}<span>${K.reviewers}: ${reviewersHtml}${canSwap ? ' <button class="link-btn" data-act="swap-toggle">Trocar</button>' : ''}</span></div>` : ''}
    ${canSwap ? `<div class="swap-row hidden"><select aria-label="Quem sai">${options(linked)}</select> por <select aria-label="Quem entra">${options(newOnes)}</select><button class="btn text" data-act="swap">Trocar</button></div>` : ''}
    ${pending && min > 1 ? `<div class="pop-row">${icon('person')}<span>${partial.length} de ${min} aprovações${partial.length ? `: ${esc(partial.map((a) => a.name).join(', '))}` : ''}</span></div>` : ''}
    ${deadline ? `<div class="pop-row${isOverdue(p) ? ' late' : ''}">${icon('clock')}<span>${isOverdue(p) ? 'Atrasado: o prazo era' : 'Prazo:'} ${fmtWhen(deadline)}</span></div>` : ''}
    ${rejected ? `<div class="pop-row rejected-by">${icon('person')}<span>Reprovado por <b>${esc(rejected.name)}</b>${p.statusAt ? ` · ${fmtWhen(new Date(p.statusAt))}` : ''}</span></div>` : ''}
    ${approved ? `<div class="pop-row approved-by">${icon('person')}<span>Aprovado por <b>${esc(approvedNames)}</b>${p.approvedAt ? ` · ${fmtWhen(new Date(p.approvedAt))}` : ''}</span></div>` : ''}
    ${p.changesNote && (pending || rejected) ? `<div class="pop-row pop-changes">${icon('chat')}<div><b>${rejected ? 'Motivo da reprovação' : p.status === 'changes' ? `Ajustes solicitados${userByUid(p.statusBy) ? ` por ${esc(userByUid(p.statusBy).name)}` : ''}` : 'Último retorno da revisão'}</b><p>${esc(p.changesNote)}</p></div></div>` : ''}
    ${p.url ? `<div class="pop-row">${icon('link')}${isHttp(p.url)
      ? `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" data-act="open" class="pop-link">${esc(p.url)}</a>`
      : `<span>${esc(p.url)}</span>`}</div>` : ''}
    ${reactionsHtml(p)}
    ${statusActionsHtml(p)}
    <div class="pop-foot">
      ${K.sql && p.raw?.trim() ? '<button class="btn text" data-act="raw">Ver script completo</button>' : '<button class="btn text" data-act="copy">Copiar mensagem</button>'}
      ${isHttp(p.url) ? `<a class="btn primary" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer" data-act="open">${K.open}</a>` : ''}
    </div>`;
  pop.classList.remove('hidden');
  if (keepPos) keepPopoverInView(); else positionPopover(anchor);
}

/** Mantém o card onde está, só puxando para dentro da tela se o conteúdo novo tiver crescido. */
function keepPopoverInView() {
  const pop = $('#popover');
  const top = parseFloat(pop.style.top) || 8;
  pop.style.top = `${Math.max(8, Math.min(top, innerHeight - pop.offsetHeight - 8))}px`;
}

/**
 * Põe o card logo abaixo do item clicado, alinhado à esquerda dele. Sem espaço embaixo, rola a agenda o
 * necessário; se nem assim couber (visão de mês, que não rola), abre logo acima. Em telas muito baixas,
 * usa o lado com mais espaço e o conteúdo do card rola.
 */
function positionPopover(anchor) {
  const GAP = 6, M = 8;
  const pop = $('#popover');
  pop.style.maxHeight = '';
  pop.scrollTop = 0;
  const ph = pop.offsetHeight;
  const body = $('#tgBody');
  let r = anchor.getBoundingClientRect();
  const missing = r.bottom + GAP + ph + M - innerHeight;
  if (body && missing > 0) {
    // sem esconder o próprio item atrás do cabeçalho dos dias
    const room = r.top - body.getBoundingClientRect().top - M;
    if (room > 0) {
      const to = body.scrollTop + Math.ceil(Math.min(missing, room));
      setGridPad(Math.max(gridPad, Math.ceil(to + body.clientHeight - 24 * HOUR_H)));
      body.scrollTop = to;
    }
    r = anchor.getBoundingClientRect();
  }
  popScroll = body ? body.scrollTop : null;
  const below = innerHeight - r.bottom - GAP - M;
  const above = r.top - GAP - M;
  const under = ph <= below || (ph > above && below >= above);
  const h = Math.min(ph, under ? below : above);
  if (h < ph) pop.style.maxHeight = `${h}px`;
  pop.style.top = `${under ? r.bottom + GAP : r.top - GAP - h}px`;
  pop.style.left = `${Math.max(M, Math.min(r.left, innerWidth - pop.offsetWidth - M))}px`;
}

/**
 * Escolha de status no card: marca o botão, deixa o card sumir devagar e só então grava o status,
 * para a agenda não mudar por baixo do card enquanto ele fecha.
 */
function pickStatus(p, btn) {
  if (btn.disabled || pendingStatus) return; // clique duplo no Aprovar: o segundo é ignorado
  btn.classList.add('picked');
  const pop = $('#popover');
  const ps = { id: p.id, status: btn.dataset.status, timers: [] };
  pendingStatus = ps;
  ps.timers.push(setTimeout(() => {
    pop.classList.add('closing');
    ps.timers.push(setTimeout(finishPendingStatus, 220));
  }, 120));
}

/** Fecha o card da escolha em andamento e grava o status. Pode ser chamado antes da animação acabar. */
function finishPendingStatus() {
  const ps = pendingStatus;
  if (!ps) return;
  pendingStatus = null;
  ps.timers.forEach(clearTimeout);
  $('#popover').classList.remove('closing');
  if (state.popId === ps.id) closePopover();
  const p = findPR(ps.id);
  if (p) setStatus(p, ps.status);
}

function closePopover() {
  if (pendingStatus) return finishPendingStatus();
  if (!state.popId) return;
  state.popId = null;
  $('#popover').classList.add('hidden');
  document.querySelectorAll('.ev.active').forEach((e) => e.classList.remove('active'));
}

/**
 * Motivo para a pessoa NÃO poder pôr o PR nesse status (ou null se pode).
 * Espelha as regras do banco (supabase/schema.sql), que é quem garante de verdade.
 */
function statusBlock(p, status) {
  if (state.role === 'viewer') return 'Seu acesso é somente leitura.';
  if (isAuthor(p)) {
    if (status === p.status) return null;
    if (status === 'approved') return 'Só quem foi marcado para revisar pode aprovar.';
    if (status === 'rejected') return 'Só quem foi marcado para revisar pode reprovar.';
    return null;
  }
  if (isReviewer(p)) {
    if (status === 'approved' && p.status === 'review' && approvalsOf(p).length < ruleOf(p.kind).min
      && approvalsOf(p).some((a) => a.id === state.profile.uid)) return 'Você já aprovou. Faltam outras aprovações.';
    return status === 'merged' ? 'Só quem criou marca como concluído.' : null;
  }
  return 'Você não está marcado neste item.';
}

function setStatus(p, status, note) {
  if (p.status === status) return;
  const why = statusBlock(p, status);
  if (why) return toast(why, { type: 'error' });
  const { min } = ruleOf(p.kind);
  const count = approvalsOf(p).filter((a) => a.id !== state.profile.uid).length + 1;
  if (status === 'approved' && count < min) {
    // o banco guarda a aprovação e mantém em revisão até completar o mínimo
    changeStatus(p, status, { status: 'review', approvals: [...approvalsOf(p), { id: state.profile.uid, name: state.profile.name }] });
    return toast(`Aprovação registrada (${count} de ${min}).`);
  }
  const prev = p.status;
  const prevNote = p.changesNote;
  changeStatus(p, status, undefined, note);
  // com mais de um aprovador, voltar zeraria também a aprovação dos outros
  const undo = !(status === 'approved' && min > 1) && !statusBlock({ ...p, status }, prev);
  const hidden = state.filters[status] ? '' : ' (oculto pelo filtro)';
  toast(`${prRef(p)}${p.title.slice(0, 40)}${p.title.length > 40 ? '…' : ''}: ${CATS[status].label.toLowerCase()}${hidden}`, {
    action: undo ? 'Desfazer' : undefined,
    onAction: () => { const cur = findPR(p.id); if (cur) changeStatus(cur, prev, undefined, prevNote || ''); },
  });
}

/**
 * Grava o status e já mostra na agenda, sem esperar a volta do banco. Assim a agenda se rearruma no
 * momento do clique, e não meio segundo depois, quando a pessoa já está mirando o próximo PR.
 * Se o banco recusar, a recarga que vem depois da gravação desfaz a mudança local.
 * note = os ajustes pedidos ou o motivo da reprovação; sem ele, o texto que já existe fica como está.
 */
function changeStatus(p, status, local = { status, statusBy: state.profile.uid, statusAt: new Date().toISOString() }, note) {
  if (note !== undefined) local = { ...local, changesNote: note };
  state.prs = state.prs.map((x) => (x.id === p.id ? { ...x, ...local } : x));
  renderAll();
  db.setPRStatus(p, status, note).catch(failed);
}

// "Solicitar ajustes" e "Reprovar": janela para escrever o que precisa mudar ou o motivo
const NOTE_DIALOG = {
  changes: { label: 'Quais ajustes são necessários? (opcional)', hint: 'Escreva o que precisa mudar', already: 'Outra pessoa já solicitou ajustes neste item.' },
  rejected: { label: 'Por que está reprovando? (opcional)', hint: 'Escreva o motivo', already: 'Outra pessoa já reprovou este item.' },
};
let changesFor = null; // { id, status }
function openChanges(p, status) {
  changesFor = { id: p.id, status };
  $('#changesTitle').textContent = $('#changesSend').textContent = STATUS_ACTION[status];
  $('#changesLabel').textContent = NOTE_DIALOG[status].label;
  $('#changesForm').note.placeholder = NOTE_DIALOG[status].hint;
  $('#changesItem').textContent = prRef(p) + p.title;
  $('#changesForm').reset();
  $('#changesModal').classList.remove('hidden');
  $('#changesForm').note.focus();
}
function closeChanges() {
  changesFor = null;
  $('#changesModal').classList.add('hidden');
}
function sendChanges() {
  const { id, status } = changesFor;
  const p = findPR(id);
  const note = $('#changesForm').note.value.trim();
  if (p?.status === status) return toast(NOTE_DIALOG[status].already, { type: 'error' });
  closeChanges();
  closePopover();
  if (p) setStatus(p, status, note);
  else toast('Este item não está mais na agenda.', { type: 'error' });
}

// ---------------------------------------------------------------- reações (como no Google Chat)
const EMOJIS = { '👍': 'Joinha', '🍅': 'Tomate' };

/** Reações do item, por emoji: [{ emoji, uids }], só os que alguém usou. */
function reactionsOf(p) {
  const list = state.reactions.get(p.id) || [];
  return Object.keys(EMOJIS).map((emoji) => ({ emoji, uids: list.filter((r) => r.emoji === emoji).map((r) => r.uid) }))
    .filter((r) => r.uids.length);
}

/** Linha do card: contador de cada emoji e a carinha que abre as opções. */
function reactionsHtml(p) {
  const me = state.profile.uid;
  const canReact = state.role !== 'viewer';
  const chips = reactionsOf(p).map(({ emoji, uids }) => {
    const mine = uids.includes(me);
    const names = uids.map((u) => (u === me ? 'Você' : userByUid(u)?.name || 'Alguém')).join(', ');
    return `<button class="react-chip${mine ? ' on' : ''}" data-act="react" data-emoji="${emoji}" aria-pressed="${mine}" title="${esc(names)}" aria-label="${EMOJIS[emoji]}: ${uids.length} (${esc(names)})" ${canReact ? '' : 'disabled'}>${emoji} <span>${uids.length}</span></button>`;
  }).join('');
  if (!chips && !canReact) return '';
  return `<div class="react-row">${chips}${canReact ? `<div class="react-add">
      <button class="icon-btn sm" data-act="react-toggle" title="Reagir" aria-label="Reagir" aria-expanded="false">${icon('smile')}</button>
      <div class="react-menu hidden" role="group" aria-label="Reações">${Object.entries(EMOJIS).map(([e, l]) => `<button data-act="react" data-emoji="${e}" title="${l}" aria-label="${l}">${e}</button>`).join('')}</div>
    </div>` : ''}</div>`;
}

/** Põe a reação, ou tira se a pessoa já reagiu com esse emoji. Aparece na hora, sem esperar o banco. */
function toggleReaction(p, emoji) {
  const me = state.profile.uid;
  const list = state.reactions.get(p.id) || [];
  const mine = (r) => r.uid === me && r.emoji === emoji;
  const on = !list.some(mine);
  state.reactions = new Map(state.reactions).set(p.id, on ? [...list, { uid: me, emoji }] : list.filter((r) => !mine(r)));
  renderAll();
  db.setReaction(p.id, me, emoji, on).catch(failed);
}

/** Admin troca um revisor direto no card. */
async function swapReviewer(p, btn) {
  const [from, to] = [...btn.parentElement.querySelectorAll('select')].map((s) => s.value);
  btn.disabled = true;
  try {
    const n = await db.swapReviewer(from, to, p.id);
    if (n) toast(`Agora quem revisa é ${userByUid(to)?.name}.`);
    else toast('Nada mudou: o item já foi decidido ou o revisor já saiu.', { type: 'error' });
  } catch (err) {
    failed(err);
  } finally {
    btn.disabled = false;
  }
}

async function copyText(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    toast('Não foi possível copiar para a área de transferência.', { type: 'error' });
  }
}
const copyMessage = (p) => copyText(formatMessage(p), 'Mensagem copiada no padrão. É só colar no Chat.');

/** Uma caixa por objeto: "Tabela: dbo.Pessoa (colunas: Email)" vira tipo, nome e colunas. Linha escrita à mão entra como está. */
function objectBoxesHtml(objects) {
  const boxes = objects.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const [, type, name, cols] = line.match(/^([^:]{1,20}):\s+(.+?)(?:\s+\(colunas: (.+)\))?$/) || [null, 'Objeto', line];
    return `<li><small>${esc(type)}</small><b>${esc(name)}</b>${cols ? `<span>Colunas: ${esc(cols)}</span>` : ''}</li>`;
  });
  return boxes.length ? `<h3>Nome do Objeto</h3><ul>${boxes.join('')}</ul>` : '';
}

// Requisição DBA: mostra o texto exatamente como foi colado. Não separa o script do resto (splitSqlScript),
// para nenhuma linha faltar no que vai ser executado.
function openRaw(p) {
  $('#rawObjects').innerHTML = objectBoxesHtml(p.objects || objectsOf(p.raw)); // itens antigos não têm o campo salvo
  $('#rawText').textContent = p.raw;
  $('#rawModal').classList.remove('hidden');
  $('#rawText').scrollTop = 0;
  $('#rawCopy').focus();
}
function closeRaw() {
  $('#rawModal').classList.add('hidden');
  $('#rawText').textContent = '';
}

function deletePR(p) {
  if (!canEdit(p)) return toast('Só quem criou pode excluir.', { type: 'error' });
  closePopover();
  db.deletePR(p).catch(failed);
  // um PR aprovado ou reprovado não pode ser recriado pelo autor (o banco não deixa), então não há como desfazer
  const canUndo = p.status !== 'approved' && p.status !== 'rejected';
  toast(kindOf(p).removed, {
    action: canUndo ? 'Desfazer' : undefined, onAction: () => db.insertPR(p).catch(failed),
  });
}

// ---------------------------------------------------------------- diálogo "Subir PR"
/**
 * Acha a conta de quem foi marcado no Chat ("@Sergio Roberto - Líder...") entre as pessoas que já
 * entraram no site. Só devolve alguém se não houver dúvida; senão, quem sobe o PR escolhe na lista.
 */
function matchUser(reviewer) {
  const key = db.nameKey(reviewerName(reviewer));
  if (!key) return '';
  const others = state.users.filter((u) => u.active && u.canReview && u.uid !== state.profile.uid);
  const exact = others.filter((u) => u.nameKey === key);
  if (exact.length === 1) return exact[0].uid;
  const tokens = key.split(' ');
  const partial = others.filter((u) => { const t = (u.nameKey || '').split(' '); return tokens.every((x) => t.includes(x)); });
  if (partial.length) return partial.length === 1 ? partial[0].uid : '';
  // nome ainda sendo digitado ("Ser" → Sergio Roberto): liga se só uma conta começar assim
  const prefix = usersByPrefix(key);
  return prefix.length === 1 ? prefix[0].uid : '';
}

/** Contas (menos a sua) em que cada palavra digitada é o começo de uma palavra do nome. */
function usersByPrefix(key) {
  const tokens = key.split(' ').filter(Boolean);
  if (!tokens.length) return [];
  return state.users
    .filter((u) => u.active && u.canReview && u.uid !== state.profile.uid)
    .filter((u) => { const t = (u.nameKey || '').split(' '); return tokens.every((x) => t.some((w) => w.startsWith(x))); })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---- sugestões enquanto digita no campo de revisores / aprovadores
/** Trecho do campo onde está o cursor (os nomes são separados por ";" ou quebra de linha). */
function reviewerSegment(input) {
  const v = input.value;
  const caret = input.selectionStart ?? v.length;
  const start = Math.max(v.lastIndexOf(';', caret - 1), v.lastIndexOf('\n', caret - 1)) + 1;
  const ends = [v.indexOf(';', caret), v.indexOf('\n', caret)].filter((i) => i >= 0);
  const end = ends.length ? Math.min(...ends) : v.length;
  return { start, end, text: v.slice(start, end) };
}

function renderReviewerSuggest() {
  const input = $('#prForm').reviewers;
  const box = $('#revSuggest');
  const seg = reviewerSegment(input);
  const key = db.nameKey(reviewerName(seg.text.replace(/^\s*@+/, '')));
  const list = document.activeElement === input && key
    ? usersByPrefix(key).filter((u) => u.nameKey !== key).slice(0, 6) : [];
  state.revSuggest = { list, active: 0 };
  box.classList.toggle('hidden', !list.length);
  box.innerHTML = list.map((u, i) => `<button type="button" class="rs-item${i ? '' : ' active'}" data-uid="${esc(u.uid)}">
      <span class="rs-name">${esc(u.name)}</span><span class="rs-mail">${esc(u.email)}</span></button>`).join('');
}

function pickReviewerSuggest(uid) {
  const u = state.users.find((x) => x.uid === uid);
  if (!u) return;
  const input = $('#prForm').reviewers;
  const { start, end } = reviewerSegment(input);
  const v = input.value;
  const before = v.slice(0, start).replace(/\s*$/, start ? ' ' : '');
  const after = v.slice(end);
  const insert = after.trim() ? u.name : `${u.name}; `;
  input.value = before + insert + after;
  const pos = (before + insert).length;
  input.setSelectionRange(pos, pos);
  state.reviewerPick.set(u.name, u.uid);
  $('#revSuggest').classList.add('hidden');
  renderPreview();
  renderReviewerMatch();
}

/** Conta escolhida para cada revisor: a escolha manual, se houver; senão, a encontrada pelo nome. */
const reviewerUid = (r) => (state.reviewerPick.has(r) ? state.reviewerPick.get(r) : matchUser(r));

function renderReviewerMatch() {
  const { reviewers } = readPrForm();
  const box = $('#reviewerMatch');
  if (!reviewers.length) { box.innerHTML = ''; return; }
  const others = state.users.filter((u) => u.uid !== state.profile.uid).sort((a, b) => a.name.localeCompare(b.name));
  box.innerHTML = `
    <div class="rm-head">Quem pode aprovar</div>
    ${reviewers.map((r, i) => {
      const uid = reviewerUid(r);
      return `<label class="rm-row ${uid ? 'ok' : 'missing'}">
        <span class="rm-name" title="${esc(r)}">${esc(reviewerName(r))}</span>
        <select data-rev="${i}">
          <option value="">— sem conta —</option>
          ${others.filter((u) => (u.active && u.canReview) || u.uid === uid).map((u) => `<option value="${esc(u.uid)}" ${u.uid === uid ? 'selected' : ''}>${esc(u.name)} (${!u.active ? 'sem acesso' : u.canReview ? esc(u.email) : 'somente leitura'})</option>`).join('')}
        </select>
      </label>`;
    }).join('')}
    ${reviewers.some((r) => !reviewerUid(r))
      ? '<small class="muted">Quem está "sem conta" não vê nem aprova. A pessoa precisa entrar no site uma vez para aparecer na lista.</small>'
      : ''}`;
}

/**
 * Revisores padrão num item novo: da equipe dona do repositório (ou projeto) ou, sem uma, da equipe de quem
 * cria. Só preenche o campo vazio ou o que o próprio site tinha preenchido.
 */
function applyTeamReviewers() {
  const f = $('#prForm');
  if (state.editing || (f.reviewers.value.trim() && f.reviewers.value !== state.autoReviewers)) return;
  const d = readPrForm();
  const me = state.profile.uid;
  const team = state.teams.find((t) => teamOwns(t, d)) || state.teams.find((t) => t.members.includes(me));
  const users = (team?.reviewers || []).map(userByUid).filter((u) => u?.active && u.canReview && u.uid !== me);
  for (const u of users) state.reviewerPick.set(u.name, u.uid);
  f.reviewers.value = state.autoReviewers = users.map((u) => u.name).join('; ');
}

function openPrDialog(init = {}) {
  closePopover();
  closeProfileMenu();
  const f = $('#prForm');
  const existing = init.id ? findPR(init.id) : null;
  if (existing && !canEdit(existing)) return toast('Só quem criou pode editar.', { type: 'error' });
  if (!existing && !canCreate()) return toast('Seu acesso não permite criar itens.', { type: 'error' });
  state.autoReviewers = '';
  state.editing = existing ? existing.id : null;
  state.editKind = KINDS[init.kind] ? init.kind : 'pr';
  const K = KINDS[state.editKind];
  $('#lblRepo').textContent = K.repo;
  $('#lblTitle').textContent = K.title;
  // Release PRD não tem campo de título: o item usa o nome do sistema
  $('#lblTitle').closest('label').classList.toggle('hidden', !!K.noTitle);
  f.title.required = !K.noTitle;
  // Requisição DBA: escolha do banco (vem do script colado, mas dá para trocar)
  // na Requisição DBA o "Banco / servidor" é a lista PostgreSQL / SQL Server, no lugar do texto
  $('#dbField').classList.toggle('hidden', !K.sql);
  $('#lblRepo').closest('label').classList.toggle('hidden', !!K.sql);
  f.repo.required = !K.sql;
  f.db.value = (init.tags || []).find((t) => DIALECT_NAME[t]) || '';
  // nome dos objetos: sai do script, mas o que a pessoa ajustar à mão não é trocado
  $('#objField').classList.toggle('hidden', !K.sql);
  f.objects.value = init.objects || '';
  state.autoObjects = K.sql && existing ? objectsOf(init.raw) : '';
  $('#lblUrl').textContent = K.url;
  $('#lblReviewers').textContent = K.reviewers;
  // Requisição DBA não tem DBA responsável marcado
  $('#lblReviewers').closest('label').classList.toggle('hidden', !!K.noReviewers);
  $('#lblTitle').textContent = K.title + (K.titleOptional ? ' (opcional)' : '');
  if (K.titleOptional) f.title.required = false;
  f.raw.placeholder = K.placeholder;
  $('#lblRaw').textContent = K.rawLabel || 'Cole aqui a mensagem que você mandou no Google Chat';
  state.reviewerPick = new Map((existing?.reviewers || []).map((r, i) => [r, existing.reviewerLinks?.[i] || '']));
  const t = new Date(init.time || Date.now());
  f.raw.value = init.raw || '';
  f.repo.value = init.repo || '';
  f.title.value = tagsText({ tags: (init.tags || []).filter((t) => !(K.sql && DIALECT_NAME[t])) }) + (init.title || '');
  f.url.value = init.url || '';
  f.reviewers.value = (init.reviewers || []).join('; ');
  f.date.value = toDateInput(t);
  f.time.value = toTimeInput(t);
  // o autor não aprova: "Aprovados" só aparece se o PR já estiver aprovado
  const status = init.status || 'review';
  $('#prStatus').innerHTML = Object.entries(CATS)
    .filter(([k]) => (k !== 'approved' && k !== 'rejected') || status === k)
    .map(([k, c]) => `<option value="${k}">${c.label}</option>`).join('');
  f.status.value = status;
  $('#prModalTitle').textContent = existing ? K.edit : K.create;
  $('#prSave').textContent = existing ? 'Salvar' : 'Enviar';
  $('#prDelete').classList.toggle('hidden', !existing);
  setPrError(null);
  if (init.raw && !existing) fillFromRaw();
  applyTeamReviewers();
  renderPreview();
  renderReviewerMatch();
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

/** Objetos do script colado (sem o texto em volta, quando dá para separar). */
const objectsOf = (raw) => extractSqlObjects(splitSqlScript(raw).script || raw);

/** Preenche os campos a partir da mensagem colada. */

function fillFromRaw() {
  const f = $('#prForm');
  const K = KINDS[state.editKind];
  // Requisição DBA: o script colado não entra no título; dele só sai o tipo do banco
  const { message, script } = K?.sql ? splitSqlScript(f.raw.value) : { message: f.raw.value, script: '' };
  const p = parseChatMessage(message);
  if (script) {
    const dialect = detectSqlDialect(script);
    if (dialect) f.db.value = dialect;
  }
  if (K?.sql) {
    // Requisição DBA: do colado saem o banco, o link e os @revisores; "O que precisa ser feito" quem preenche é a pessoa
    const typed = p.tags.find((t) => DIALECT_NAME[t]);
    if (typed && !script) f.db.value = typed;
    const objects = objectsOf(f.raw.value);
    if (!f.objects.value.trim() || f.objects.value === state.autoObjects) f.objects.value = objects;
    state.autoObjects = objects;
    f.url.value = p.url;
    f.reviewers.value = p.reviewers.join('; ');
    return;
  }
  if (KINDS[state.editKind]?.noTitle) {
    // sem campo de título: a linha que o leitor tomaria por título é o próprio sistema
    f.repo.value = p.repo || p.title;
    f.title.value = '';
  } else {
    f.repo.value = p.repo;
    f.title.value = tagsText(p) + p.title;
  }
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
  const isSql = !!KINDS[state.editKind]?.sql;
  // o banco escolhido vira etiqueta [POSTGRES] / [SQL SERVER] no item
  const tags = isSql ? [...fromTitle.tags.filter((t) => !DIALECT_NAME[t]), ...(f.db.value ? [f.db.value] : [])] : fromTitle.tags;
  // link sem http(s):// mas com cara de endereço (ex.: jira.empresa.com/123) ganha o https:// na frente;
  // texto solto (ex.: número do chamado) fica como está e aparece no card sem virar link
  const urlText = f.url.value.trim();
  const url = !urlText || isHttp(urlText) || !/^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(urlText) ? urlText : `https://${urlText}`;
  const isPR = state.editKind === 'pr';
  const { number, project } = isPR ? parseUrl(url) : { number: null, project: '' };
  return {
    kind: state.editKind,
    repo: isSql ? DIALECT_NAME[f.db.value] || '' : f.repo.value.trim(),
    tags,
    // sem título: Release PRD usa o sistema; Requisição DBA usa "Script <banco>"
    title: fromTitle.title || (KINDS[state.editKind]?.noTitle ? f.repo.value.trim()
      : isSql && f.db.value ? `Script ${DIALECT_NAME[f.db.value]}` : ''),
    url,
    number,
    project,
    reviewers: KINDS[state.editKind]?.noReviewers ? [] : f.reviewers.value.split(/\s*;\s*|\n/).map((r) => r.replace(/^@+/, '').trim()).filter(Boolean),
    status: f.status.value,
    time: isNaN(t) ? '' : t.toISOString(),
    raw: f.raw.value,
    objects: isSql ? f.objects.value.trim() : '',
  };
}

// verbo de cada status, para os botões de ação do card
const STATUS_ACTION = { review: 'Voltar para revisão', changes: 'Solicitar ajustes', approved: 'Aprovar', rejected: 'Reprovar', merged: 'Concluir' };

/**
 * Ações de status no card: botão dividido "[Aprovar | ⌄]". Aprovar fica sempre na frente (apagado para
 * quem não pode aprovar, como o autor); Reprovar e os outros status ficam na setinha.
 */
function statusActionsHtml(p) {
  const cur = CATS[p.status] || CATS.review;
  const why = (k) => (k === p.status ? `Já está em "${CATS[k].label}".` : statusBlock(p, k));
  const off = (k) => (why(k) ? `disabled title="${esc(why(k))}"` : '');
  const rest = ['rejected', 'changes', 'review', 'merged'].filter((k) => k !== p.status);
  return `<div class="status-row">
      <span class="status-now" style="--c:${cur.color}"><span class="sd-dot"></span>${cur.label}</span>
      <div class="split">
        <button class="sa-btn primary" data-act="status" data-status="approved" ${off('approved')}>${STATUS_ACTION.approved}</button>
        <button class="sa-btn primary sa-caret" data-act="status-toggle" aria-haspopup="menu" aria-expanded="false" title="Mais opções">${icon('chevD')}</button>
        <div class="status-menu hidden" role="menu">
          ${rest.map((k) => `<button class="sm-item" role="menuitem" data-act="status" data-status="${k}" ${off(k)}>${STATUS_ACTION[k]}</button>`).join('')}
        </div>
      </div>
    </div>`;
}

/**
 * Posiciona o menu do status sempre dentro da tela, onde quer que o card esteja: abre embaixo do botão
 * se couber, senão em cima; se não couber inteiro em nenhum lado, usa o lado com mais espaço e rola.
 */
function placeStatusMenu(menu, anchor) {
  const GAP = 6, M = 8;
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
  Object.assign(menu.style, { position: 'fixed', top: '', bottom: 'auto', left: '', right: 'auto', maxHeight: '' });
  const a = anchor.getBoundingClientRect();
  const w = menu.offsetWidth, h = menu.scrollHeight;
  const below = vh - a.bottom - GAP - M, above = a.top - GAP - M;
  let top;
  if (h <= below || below >= above) {
    top = a.bottom + GAP;
    if (h > below) menu.style.maxHeight = `${below}px`;
    menu.classList.remove('up');
  } else {
    const mh = Math.min(h, above);
    if (h > above) menu.style.maxHeight = `${above}px`;
    top = a.top - GAP - mh;
    menu.classList.add('up');
  }
  const left = Math.min(Math.max(a.right - w, M), vw - w - M);
  Object.assign(menu.style, { top: `${top}px`, left: `${left}px` });
}

/** Prévia do evento no padrão, como vai aparecer na agenda. */
function renderPreview() {
  const d = readPrForm();
  const c = CATS[d.status] || CATS.review;
  // Requisição DBA: o cartão aparece desde o início, só com a etiqueta DBA, até colar o script
  const sqlEmpty = KINDS[d.kind]?.sql && !d.title && !d.repo && !d.url;
  $('#prPreview').innerHTML = d.title || d.repo || d.url || sqlEmpty
    ? `<div class="pv" style="--c:${c.color}">
        ${d.tags.length ? `<div class="pop-tags">${d.tags.map((t) => `<span class="tag-chip">${esc(t)}</span>`).join('')}</div>` : ''}
        <div class="pv-title">${kindBadge(d)}${sqlEmpty ? '' : esc(prRef(d) + (d.title || '(sem título)'))}</div>
        ${sqlEmpty ? '' : `<div class="pv-sub">${esc(d.repo || 'repositório?')}${d.reviewers.length ? ' · ' + esc(d.reviewers.map(reviewerName).join(', ')) : ''}</div>`}
      </div>`
    : '<div class="pv empty">A prévia aparece aqui quando você colar a mensagem.</div>';
}

function validate(d) {
  const K = kindOf(d);
  if (!d.url && K.urlRequired) return 'Não encontrei o link do PR na mensagem.';
  if (d.url && K.urlRequired && !isHttp(d.url)) return 'O link precisa começar com http(s)://.';
  if (!d.title && !K.titleOptional) return `Preencha "${K.title}".`;
  if (K.sql && !d.tags.some((t) => DIALECT_NAME[t])) return `Escolha "${K.repo}": PostgreSQL ou SQL Server.`;
  if (!d.repo) return `Preencha "${K.repo}".`;
  if (!d.time) return 'Data ou hora inválida.';
  const { min } = ruleOf(d.kind);
  if (!state.editing && min > 1 && new Set(d.reviewers.map(reviewerUid).filter(Boolean)).size < min) {
    return `Este tipo de item exige pelo menos ${min} revisores com conta.`;
  }
  const dup = isHttp(d.url) && state.prs.find((p) => p.url === d.url && (p.kind || 'pr') === d.kind && p.id !== state.editing);
  if (dup) return `Esse link já está na agenda (${fmtWhen(new Date(dup.time))}).`;
  return null;
}

async function savePrDialog(e) {
  e.preventDefault();
  const data = readPrForm();
  const err = validate(data);
  if (err) return setPrError(err);
  const old = state.editing && findPR(state.editing);
  const isNew = !old;
  const reviewerLinks = data.reviewers.map(reviewerUid);
  const p = {
    ...(old || { createdAt: new Date().toISOString() }),
    ...data,
    id: old ? old.id : db.newPrId(),
    authorUid: old ? old.authorUid : state.profile.uid,
    authorName: old ? old.authorName : state.profile.name,
    authorEmail: old ? old.authorEmail : state.profile.email,
    reviewerLinks,
    reviewerUids: [...new Set(reviewerLinks.filter(Boolean))],
  };
  $('#prSave').disabled = true;
  try {
    await (isNew ? db.insertPR(p) : db.updatePR(p));
  } catch (err2) {
    console.error(err2);
    return setPrError(denied(err2) ? `O servidor recusou: ${err2.message || 'sem permissão para salvar este PR.'}` : 'Não foi possível salvar. Tente de novo.');
  } finally {
    $('#prSave').disabled = false;
  }
  state.filters[p.status] = true;
  state.origin.mine = true;
  state.kinds[p.kind] = true;
  store.set('kinds', state.kinds);
  store.set('filters', state.filters);
  store.set('origin', state.origin);
  closePrDialog();
  setCursor(new Date(p.time));
  renderAll();
  const missing = reviewerLinks.filter((x) => !x).length;
  toast(isNew ? `${kindOf(p).sent}: ${prRef(p)}${p.repo}${missing ? ` · ${missing} revisor(es) sem conta` : ''}` : kindOf(p).updated, {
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
    if (!p || !canEdit(p)) return renderAll();
    const t = new Date(Number(d.col.dataset.day));
    t.setMinutes(d.min);
    const prev = p.time;
    db.updatePR({ ...p, time: t.toISOString() }).catch((err) => { failed(err); renderAll(); });
    toast(`Movido para ${fmtWhen(t)}`, { action: 'Desfazer', onAction: () => db.updatePR({ ...p, time: prev }).catch(failed) });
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

  $('#loginBtn').onclick = login;
  $('#menuBtn').onclick = () => $('#layout').classList.toggle('collapsed');
  $('#todayBtn').onclick = () => { setCursor(new Date()); closePopover(); renderAll(); };
  $('#prevBtn').onclick = () => shift(-1);
  $('#nextBtn').onclick = () => shift(1);
  $('#viewSelect').onchange = (e) => setView(e.target.value);
  $('#createBtn').onclick = (e) => {
    e.stopPropagation();
    if (!state.profile) return;
    if ($('#createMenu').classList.contains('hidden')) openCreateMenu(); else closeCreateMenu();
  };
  $('#createMenu').onclick = (e) => {
    e.stopPropagation();
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    closeCreateMenu();
    openPrDialog({ kind: b.dataset.kind });
  };
  $('#settingsBtn').onclick = () => { closePopover(); closeProfileMenu(); closeCreateMenu(); admin.open(); };
  $('#avatar').onclick = (e) => {
    e.stopPropagation();
    if ($('#profileMenu').classList.contains('hidden')) openProfileMenu(); else closeProfileMenu();
  };
  $('#profileMenu').onclick = (e) => {
    e.stopPropagation();
    if (e.target.closest('[data-act="logout"]')) logout();
    const t = e.target.closest('[data-theme-set]');
    if (t) {
      window.setThemePref(t.dataset.themeSet);
      for (const b of t.parentElement.children) {
        b.classList.toggle('on', b === t);
        b.setAttribute('aria-pressed', String(b === t));
      }
    }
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

  $('#originList').onchange = (e) => {
    const k = e.target.dataset.origin;
    if (!k) return;
    state.origin[k] = e.target.checked;
    store.set('origin', state.origin);
    closePopover();
    renderAll();
  };

  $('#kindList').onchange = (e) => {
    const k = e.target.dataset.kind;
    if (!k) return;
    state.kinds[k] = e.target.checked;
    store.set('kinds', state.kinds);
    closePopover();
    renderAll();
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
    else if (act === 'raw') openRaw(p);
    else if (act === 'swap-toggle') $('#popover .swap-row').classList.toggle('hidden');
    else if (act === 'swap') swapReviewer(p, a);
    else if (act === 'status-toggle') {
      const menu = a.nextElementSibling;
      const open = menu.classList.toggle('hidden') === false;
      a.setAttribute('aria-expanded', String(open));
      if (open) placeStatusMenu(menu, a.parentElement);
    } else if (act === 'react-toggle') a.setAttribute('aria-expanded', String(!a.nextElementSibling.classList.toggle('hidden')));
    else if (act === 'react') toggleReaction(p, a.dataset.emoji);
    else if (act === 'status' && NOTE_DIALOG[a.dataset.status]) openChanges(p, a.dataset.status);
    else if (act === 'status') pickStatus(p, a);
  };

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#popover')) closePopover();
    if (!e.target.closest('#profileMenu')) closeProfileMenu();
    if (!e.target.closest('#createMenu')) closeCreateMenu();
  });
  window.addEventListener('resize', () => { closePopover(); closeProfileMenu(); closeCreateMenu(); });

  // diálogo
  const pf = $('#prForm');
  pf.onsubmit = savePrDialog;
  pf.raw.oninput = () => { fillFromRaw(); applyTeamReviewers(); renderPreview(); renderReviewerMatch(); setPrError(null); };
  pf.repo.onchange = pf.url.onchange = () => { applyTeamReviewers(); renderPreview(); renderReviewerMatch(); };
  pf.oninput = (e) => {
    if (e.target === pf.raw || e.target.dataset.rev) return;
    renderPreview();
    if (e.target === pf.reviewers) { renderReviewerMatch(); renderReviewerSuggest(); }
    setPrError(null);
  };
  pf.reviewers.onfocus = renderReviewerSuggest;
  pf.reviewers.onclick = renderReviewerSuggest;
  pf.reviewers.onblur = () => $('#revSuggest').classList.add('hidden');
  pf.reviewers.onkeydown = (e) => {
    const box = $('#revSuggest');
    const sg = state.revSuggest;
    if (box.classList.contains('hidden') || !sg?.list.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sg.active = (sg.active + (e.key === 'ArrowDown' ? 1 : -1) + sg.list.length) % sg.list.length;
      box.querySelectorAll('.rs-item').forEach((b, i) => b.classList.toggle('active', i === sg.active));
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      pickReviewerSuggest(sg.list[sg.active].uid);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      box.classList.add('hidden');
    }
  };
  // mousedown para não tirar o foco do campo antes do clique
  $('#revSuggest').onmousedown = (e) => {
    const b = e.target.closest('.rs-item');
    if (!b) return;
    e.preventDefault();
    pickReviewerSuggest(b.dataset.uid);
  };
  pf.status.onchange = renderPreview;
  $('#reviewerMatch').onchange = (e) => {
    const i = e.target.dataset.rev;
    if (i == null) return;
    state.reviewerPick.set(readPrForm().reviewers[Number(i)], e.target.value);
    renderReviewerMatch();
  };
  $('#prDelete').onclick = () => { const p = findPR(state.editing); closePrDialog(); if (p) deletePR(p); };
  $('#prModal').onclick = (e) => { if (e.target.id === 'prModal' || e.target.closest('[data-close]')) closePrDialog(); };

  $('#notice').onclick = (e) => {
    const item = e.target.closest('[data-notice]');
    if (item) openFromNotice(item.dataset.notice);
    else if (e.target.closest('[data-notice-close]')) dismissNotice(returnedItems());
  };
  $('#changesModal').onclick = (e) => {
    e.stopPropagation();
    if (e.target.closest('[data-close]')) closeChanges(); // clicar fora não fecha, para não perder o texto
  };
  $('#changesForm').onsubmit = (e) => { e.preventDefault(); sendChanges(); };
  $('#changesForm').note.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendChanges(); } };
  $('#rawModal').onclick = (e) => {
    e.stopPropagation(); // o card continua aberto por baixo, para aprovar ou reprovar em seguida
    if (e.target.id === 'rawModal' || e.target.closest('[data-close]')) closeRaw();
  };
  $('#rawCopy').onclick = () => copyText($('#rawText').textContent, 'Script copiado.');

  $('#whoFilter').onchange = (e) => { state.who = e.target.value; closePopover(); renderAll(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) recheckAccess(); });

  bindDrag();

  document.addEventListener('keydown', (e) => {
    const rawOpen = !$('#rawModal').classList.contains('hidden');
    if (e.key === 'Escape' && changesFor) return closeChanges();
    if (e.key === 'Escape' && rawOpen) return closeRaw();
    if (e.key === 'Escape') { closePopover(); closeProfileMenu(); closeCreateMenu(); closePrDialog(); admin.close(); return; }
    if (!state.profile || !$('#prModal').classList.contains('hidden') || admin.isOpen() || rawOpen || changesFor) return;
    if (e.target.closest('input, select, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 't') $('#todayBtn').click();
    else if (k === 'j' || k === 'n') shift(1);
    else if (k === 'k' || k === 'p') shift(-1);
    else if (k === 'd') setView('day');
    else if (k === 'w' || k === 's') setView('week');
    else if (k === 'm') setView('month');
    else if (k === '/') { e.preventDefault(); $('#searchBtn').click(); }
    else if (k === 'c') { e.preventDefault(); openPrDialog({ kind: 'pr' }); }
  });

  // linha do "agora" e virada de dia
  let lastDay = dayKey(new Date());
  setInterval(() => {
    if (dayKey(new Date()) !== lastDay) { lastDay = dayKey(new Date()); renderAll(); return; }
    document.querySelectorAll('.now-line').forEach((el) => { el.style.top = `${nowTop()}px`; });
  }, 60e3);
}

const admin = createAdmin({ state, $, esc, toast, failed, avatarHtml, fmtWhen, KINDS, CATS, kindOf, ruleOf, isOverdue });

function start() {
  bind();
  renderAll();
  db.onUser(onUser);
  db.finishGoogleRedirect()
    .then((msg) => { if (msg) showLogin(msg); })
    .catch((err) => { console.error(err); showLogin('Não foi possível entrar. Tente de novo.'); });
}
start();
