// Login com Google e dados no Supabase (Postgres). As permissões de verdade ficam no banco
// (supabase/schema.sql: RLS + gatilho): aqui só chamamos o Supabase; o que o banco recusar volta como erro.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
import { supabaseUrl, supabaseAnonKey, googleClientId } from './supabase-config.js';

export { googleClientId };

export const configured = Boolean(supabaseUrl && supabaseAnonKey);

// Volta do login direto do Google (#id_token=…&state=…). Lido e apagado do endereço antes de o cliente do
// Supabase olhar a URL, para ele não tentar interpretar o retorno.
const googleReturn = (() => {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has('state') || !(h.has('id_token') || h.has('error'))) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return { token: h.get('id_token'), state: h.get('state'), error: h.get('error') };
})();

const sb = configured ? createClient(supabaseUrl, supabaseAnonKey) : null;

/** "Sérgio  Roberto" -> "sergio roberto": para comparar nomes do Chat com os da conta Google. */
export const nameKey = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

const toProfile = (u) => {
  const m = u.user_metadata || {};
  return {
    uid: u.id,
    name: m.full_name || m.name || u.email.split('@')[0],
    email: u.email,
    photo: m.avatar_url || m.picture || '',
  };
};

/** Chama fn(perfil) ao entrar e fn(null) ao sair. */
export function onUser(fn) {
  if (!configured) return fn(null);
  let last;
  sb.auth.onAuthStateChange((_event, session) => {
    const uid = session?.user?.id || null;
    if (uid === last) return; // renovação de token: mesma pessoa
    last = uid;
    // fora do callback: o Supabase pede para não chamar o próprio cliente aqui dentro
    setTimeout(() => fn(session ? toProfile(session.user) : null), 0);
  });
}

/** Erro que voltou do Google no endereço (ex.: acesso negado), para mostrar na tela de login. */
export function loginErrorFromUrl() {
  const params = new URLSearchParams(location.hash.slice(1) || location.search);
  const msg = params.get('error_description');
  if (msg) history.replaceState(null, '', location.pathname);
  return msg;
}

/**
 * Login pelo botão: vai direto para a escolha de conta do Google (sem passar pela página do Supabase, então
 * o Google mostra o endereço do site) e volta com o token no endereço. Funciona também em navegadores que
 * bloqueiam o script do One Tap, como o Brave.
 */
export async function loginWithGoogleRedirect() {
  const { raw, hashed } = await makeNonce();
  const state = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem('google-login', JSON.stringify({ nonce: raw, state }));
  const params = new URLSearchParams({
    client_id: googleClientId,
    redirect_uri: `${location.origin}/`,
    response_type: 'id_token',
    scope: 'openid email profile',
    nonce: hashed,
    state,
    prompt: 'select_account',
  });
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}

/** Termina o login ao voltar do Google. Devolve uma mensagem de erro para a tela de login, ou null. */
export async function finishGoogleRedirect() {
  if (!googleReturn) return null;
  const saved = JSON.parse(sessionStorage.getItem('google-login') || 'null');
  sessionStorage.removeItem('google-login');
  if (googleReturn.error) return googleReturn.error === 'access_denied' ? 'Login cancelado.' : 'Não foi possível entrar. Tente de novo.';
  // o state confere que o retorno é do login que este navegador começou
  if (!saved || saved.state !== googleReturn.state || !googleReturn.token) return 'Não foi possível entrar. Tente de novo.';
  await loginWithGoogleToken(googleReturn.token, saved.nonce);
  return null;
}

/**
 * Nonce do login direto do Google: o Google recebe o hash e devolve dentro do token; o Supabase recebe o
 * valor original e confere. Impede que um token roubado de outro site seja reaproveitado aqui.
 */
export async function makeNonce() {
  const raw = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const hashed = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { raw, hashed };
}

/** Entra com o token que o Google devolveu (One Tap ou botão do Google), sem passar pela página do Supabase. */
export async function loginWithGoogleToken(token, nonce) {
  const { error } = await sb.auth.signInWithIdToken({ provider: 'google', token, nonce });
  if (error) throw error;
}

export async function logout() {
  const { error } = await sb.auth.signOut();
  if (error) throw error;
}

const check = ({ data, error }) => { if (error) throw error; return data; };

/** Registra (ou atualiza) a pessoa na lista de usuários, usada para encontrar os revisores. */
export async function saveProfile(p) {
  check(await sb.from('profiles').upsert({
    id: p.uid, name: p.name, email: p.email, name_key: nameKey(p.name), photo: p.photo, updated_at: new Date().toISOString(),
  }));
}

/** Busca agora e de novo sempre que a tabela mudar (Realtime). Devolve a função para parar. */
function watch(table, load, fn, onError) {
  let timer;
  const run = () => load().then(fn, onError);
  const soon = () => { clearTimeout(timer); timer = setTimeout(run, 150); };
  const channel = sb.channel(`${table}-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table }, soon)
    .subscribe();
  run();
  return { stop: () => { clearTimeout(timer); sb.removeChannel(channel); }, refresh: soon };
}

export function watchUsers(fn, onError) {
  const load = async () => check(await sb.from('profiles').select('id, name, email, name_key, photo'))
    .map((u) => ({ uid: u.id, name: u.name, email: u.email, nameKey: u.name_key, photo: u.photo }));
  return watch('profiles', load, fn, onError).stop;
}

const toPR = (r) => ({
  id: r.id,
  authorUid: r.author_id,
  authorName: r.author_name,
  authorEmail: r.author_email,
  kind: r.kind || 'pr',
  repo: r.repo,
  tags: r.tags || [],
  title: r.title,
  url: r.url,
  number: r.number,
  project: r.project,
  reviewers: r.reviewers || [],
  reviewerLinks: (r.reviewer_links || []).map((x) => x || ''),
  reviewerUids: r.reviewer_ids || [],
  status: r.status,
  statusAt: r.status_at,
  statusBy: r.status_by,
  approvedBy: r.approved_by,
  approvedByName: r.approved_by_name,
  approvedAt: r.approved_at,
  time: r.sent_at,
  raw: r.raw,
  createdAt: r.created_at,
});

/** Só os campos que o autor edita. Autor e aprovação o banco preenche sozinho. */
const fromPR = (p) => ({
  kind: p.kind || 'pr',
  repo: p.repo,
  tags: p.tags,
  title: p.title,
  url: p.url,
  number: p.number,
  project: p.project,
  reviewers: p.reviewers,
  reviewer_links: (p.reviewerLinks || []).map((x) => x || null),
  reviewer_ids: p.reviewerUids,
  status: p.status,
  sent_at: p.time,
  raw: p.raw || '',
});

let refreshPRs = () => {};

/** PRs que a pessoa pode ver: o banco (RLS) só devolve os que ela subiu e os em que foi marcada. */
export function watchPRs(_uid, fn, onError) {
  const load = async () => check(await sb.from('prs').select('*').order('sent_at')).map(toPR);
  const w = watch('prs', load, fn, onError);
  refreshPRs = w.refresh;
  return () => { refreshPRs = () => {}; w.stop(); };
}

/**
 * Grava e atualiza a lista. Quando a RLS barra um update/delete, o Supabase não dá erro: só não
 * mexe em nenhuma linha. Por isso pedimos a linha de volta e tratamos "nenhuma" como sem permissão.
 */
async function write(q) {
  try {
    const rows = check(await q.select('id'));
    if (!rows?.length) throw Object.assign(new Error('Sem permissão'), { code: '42501' });
  } finally {
    refreshPRs();
  }
}

export const newPrId = () => crypto.randomUUID();
export const insertPR = (p) => write(sb.from('prs').insert({ id: p.id, ...fromPR(p) }));
export const updatePR = (p) => write(sb.from('prs').update(fromPR(p)).eq('id', p.id));
export const deletePR = (p) => write(sb.from('prs').delete().eq('id', p.id));

/** Muda só o status. Ao aprovar, o banco grava quem aprovou e quando. */
export const setPRStatus = (p, status) => write(sb.from('prs').update({ status }).eq('id', p.id));
