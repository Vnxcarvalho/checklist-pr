// Painel "Configurações", aberto pela engrenagem do topo (super admin e admins): usuários, equipes, regras, relatórios e histórico.
// A tela só mostra as opções; quem garante cada permissão é o banco (supabase/schema.sql).
import * as db from './db.js';

export const ROLES = {
  superadmin: { label: 'Super admin' },
  admin: { label: 'Admin', hint: 'vê tudo e administra' },
  member: { label: 'Membro', hint: 'cria e revisa' },
  reviewer: { label: 'Revisor', hint: 'só revisa' },
  viewer: { label: 'Somente leitura', hint: 'vê tudo, não muda nada' },
};
const TABS = { users: 'Usuários', teams: 'Equipes', rules: 'Regras', reports: 'Relatórios', log: 'Histórico' };
const LOG_PAGE = 50;

/** Recebe da tela principal (app.js) o estado e os utilitários de lá. */
export function createAdmin({ state, $, esc, toast, failed, avatarHtml, fmtWhen, KINDS, CATS, kindOf, ruleOf, isOverdue }) {
  const modal = $('#adminModal');
  const body = $('#adminBody');
  let tab = 'users';
  let members = null;
  let log = null;
  let logEnd = false;
  let teamEdit = null; // equipe aberta no formulário ({} = nova)
  let days = 30;

  const byName = (a, b) => a.name.localeCompare(b.name);
  const userOf = (uid) => state.users.find((u) => u.uid === uid);
  const reviewers = () => state.users.filter((u) => u.active && u.canReview).sort(byName);
  const manages = (role) => (state.role === 'superadmin' ? role !== 'superadmin' : ['member', 'reviewer', 'viewer'].includes(role));
  const roleOptions = (cur) => Object.entries(ROLES).filter(([k]) => manages(k))
    .map(([k, r]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${r.label}</option>`).join('');
  const userOptions = (list) => list.map((u) => `<option value="${esc(u.uid)}">${esc(u.name)}${u.active ? '' : ' (sem acesso)'}</option>`).join('');
  const error = (msg) => { const el = $('#adminError'); el.textContent = msg || ''; el.classList.toggle('hidden', !msg); };
  const isOpen = () => !modal.classList.contains('hidden');

  function open() {
    modal.classList.remove('hidden');
    show('users');
  }
  function close() { modal.classList.add('hidden'); }
  function reset() { close(); members = null; log = null; logEnd = false; teamEdit = null; body.innerHTML = ''; }

  function show(t) {
    tab = t;
    teamEdit = null;
    error(null);
    render();
    if (t === 'users') loadMembers();
    if (t === 'log') { log = null; logEnd = false; loadLog(); }
  }

  /** Dados da agenda mudaram: atualiza a aba, sem apagar o que a pessoa está digitando. */
  function refresh() {
    if (!isOpen()) return;
    if (tab === 'users') renderMembers();
    else if (tab === 'reports') renderReport();
    else if (tab === 'teams' && !teamEdit) render();
  }

  function render() {
    $('#adminTabs').innerHTML = Object.entries(TABS).map(([k, l]) =>
      `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === tab}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('');
    body.innerHTML = { users: usersHtml, teams: teamsHtml, rules: rulesHtml, reports: reportsHtml, log: () => '<ul class="um-list" id="logList"></ul>' }[tab]();
    if (tab === 'users') renderMembers();
    if (tab === 'reports') renderReport();
    if (tab === 'log') renderLog();
  }

  /** Roda uma gravação com o botão travado. Devolve true se deu certo. */
  async function run(btn, fn) {
    if (btn) btn.disabled = true;
    try { await fn(); return true; } catch (err) { failed(err); return false; } finally { if (btn) btn.disabled = false; }
  }

  // ---------------------------------------------------------------- usuários
  const usersHtml = () => `
    <form class="um-add" data-form="user" autocomplete="off" novalidate>
      <label class="field"><span>E-mail da conta Google (separe vários por vírgula)</span><input name="emails" inputmode="email" spellcheck="false" placeholder="nome@empresa.com" /></label>
      <label class="field um-role-field"><span>Papel</span><select name="role">${roleOptions('member')}</select></label>
      <button class="btn primary">Adicionar</button>
    </form>
    <p class="muted um-note">Nenhum e-mail é enviado: avise a pessoa para entrar com essa conta Google.<br>
      ${Object.values(ROLES).filter((r) => r.hint).map((r) => `<b>${r.label}</b>: ${r.hint}`).join(' · ')}</p>
    <ul class="um-list" id="userList"></ul>
    <h3>Transferir revisões pendentes</h3>
    <p class="muted um-note">Para férias ou saída de alguém: passa para outra pessoa tudo o que ainda aguarda decisão.</p>
    <form class="um-add" data-form="transfer">
      <label class="field"><span>De</span><select name="from"></select></label>
      <label class="field"><span>Para</span><select name="to"></select></label>
      <button class="btn primary">Transferir</button>
    </form>`;

  async function loadMembers() {
    const user = state.profile;
    try {
      const list = await db.listMembers();
      if (state.profile !== user) return;
      members = list;
      if (tab === 'users') renderMembers();
    } catch (err) { failed(err); }
  }

  function renderMembers() {
    const list = $('#userList');
    if (!list) return;
    for (const [name, people] of [['from', [...state.users].sort(byName)], ['to', reviewers()]]) {
      const sel = $(`[data-form="transfer"] [name="${name}"]`, body);
      const cur = sel.value;
      sel.innerHTML = `<option value="">Escolha…</option>${userOptions(people)}`;
      sel.value = people.some((u) => u.uid === cur) ? cur : '';
    }
    if (!members) { list.innerHTML = '<li class="um-row muted">Carregando…</li>'; return; }
    const order = Object.keys(ROLES);
    const rows = members.map((m) => ({ ...m, user: state.users.find((u) => u.email.toLowerCase() === m.email) }));
    rows.sort((a, b) => (order.indexOf(a.role) > 1 ? 2 : order.indexOf(a.role)) - (order.indexOf(b.role) > 1 ? 2 : order.indexOf(b.role))
      || (a.user?.name || a.email).localeCompare(b.user?.name || b.email));
    list.innerHTML = rows.map(({ email, role, user }) => {
      const name = esc(user?.name || email);
      return `<li class="um-row">
        ${avatarHtml(user || { name: email })}
        <div class="um-who">
          <div title="${name}">${name}</div>
          <div class="muted" title="${esc(email)}">${user ? `${esc(email)} · último acesso ${fmtWhen(new Date(user.seenAt))}` : 'Ainda não entrou'}</div>
        </div>
        ${manages(role)
          ? `<select data-role="${esc(email)}" aria-label="Papel de ${name}">${roleOptions(role)}</select>
             <button type="button" class="btn text danger" data-remove="${esc(email)}" aria-label="Remover ${name}">Remover</button>`
          : `<span class="um-role">${ROLES[role]?.label || esc(role)}</span>`}
      </li>`;
    }).join('');
  }

  async function addUsers(f, btn) {
    const emails = [...new Set(f.emails.value.toLowerCase().split(/[\s,;]+/).filter(Boolean))];
    if (!emails.length) return error('Digite o e-mail de quem vai ter acesso.');
    const bad = emails.find((x) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
    if (bad) return error(`"${bad}" não parece um e-mail.`);
    await run(btn, async () => {
      const added = await db.addMembers(emails, f.role.value);
      f.reset();
      toast(!added.length ? 'Já estava na lista. Para mudar o papel, use a lista abaixo.'
        : added.length === 1 ? `${added[0]} agora tem acesso.` : `${added.length} pessoas agora têm acesso.`);
      await loadMembers();
    });
  }

  const removeUser = (email, btn) => run(btn, async () => {
    const { role } = members.find((m) => m.email === email);
    await db.removeMember(email);
    toast(`${email} não tem mais acesso.`, {
      action: 'Desfazer', onAction: () => db.addMembers([email], role).then(loadMembers).catch(failed),
    });
    await loadMembers();
  });

  const transfer = (f, btn) => {
    const [from, to] = [f.from.value, f.to.value];
    if (!from || !to || from === to) return error('Escolha duas pessoas diferentes.');
    return run(btn, async () => {
      const n = await db.swapReviewer(from, to);
      toast(n ? `${n} ${n === 1 ? 'item passou' : 'itens passaram'} para ${userOf(to)?.name}.` : 'Nenhuma revisão pendente para transferir.');
    });
  };

  // ---------------------------------------------------------------- equipes
  const names = (uids) => uids.map((id) => userOf(id)?.name).filter(Boolean).join(', ') || 'ninguém';
  function teamsHtml() {
    if (teamEdit) {
      const t = teamEdit;
      const people = state.users.filter((u) => u.active).sort(byName);
      const box = (name, u, list) => `<input type="checkbox" name="${name}" value="${esc(u.uid)}" ${list?.includes(u.uid) ? 'checked' : ''} aria-label="${name === 'members' ? 'Membro' : 'Revisor padrão'}: ${esc(u.name)}">`;
      return `<form data-form="team" autocomplete="off">
        <label class="field"><span>Nome da equipe ou projeto</span><input name="name" maxlength="80" value="${esc(t.name || '')}" /></label>
        <label class="field"><span>Repositórios, projetos ou sistemas (separe por vírgula)</span><input name="repos" spellcheck="false" value="${esc((t.repos || []).join(', '))}" /></label>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Pessoa</th><th>Membro</th><th>Revisor padrão</th></tr></thead><tbody>
          ${people.map((u) => `<tr><td>${esc(u.name)}</td><td>${box('members', u, t.members)}</td><td>${u.canReview ? box('reviewers', u, t.reviewers) : '—'}</td></tr>`).join('')}
        </tbody></table></div>
        <div class="modal-actions"><div class="spacer"></div><button type="button" class="btn text" data-act="team-cancel">Cancelar</button><button class="btn primary">Salvar</button></div>
      </form>`;
    }
    return `<p class="muted um-note">Ao criar um item, os revisores padrão entram sozinhos: pela equipe dona do repositório ou, sem uma, pela equipe de quem cria.</p>
      <ul class="um-list">${state.teams.map((t) => `<li class="um-row"><div class="um-who"><div>${esc(t.name)}</div>
        <div class="muted">${esc(t.repos.join(', ') || 'sem repositórios')} · revisores: ${esc(names(t.reviewers))}</div></div>
        <button type="button" class="btn text" data-act="team-edit" data-id="${esc(t.id)}">Editar</button>
        <button type="button" class="btn text danger" data-act="team-remove" data-id="${esc(t.id)}">Excluir</button></li>`).join('') || '<li class="um-row muted">Nenhuma equipe ainda.</li>'}</ul>
      <div class="modal-actions"><button type="button" class="btn primary" data-act="team-new">Nova equipe</button></div>`;
  }

  async function saveTeam(f, btn) {
    const checked = (n) => [...f.querySelectorAll(`[name="${n}"]:checked`)].map((x) => x.value);
    const t = {
      id: teamEdit.id, name: f.name.value.trim(), members: checked('members'), reviewers: checked('reviewers'),
      repos: [...new Set(f.repos.value.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean))],
    };
    // f.name é o campo (o formulário não tem atributo name próprio)
    if (!t.name) return error('Dê um nome para a equipe.');
    if (await run(btn, async () => { await db.saveTeam(t); await reloadConfig(); })) { teamEdit = null; render(); toast('Equipe salva.'); }
  }

  async function reloadConfig() {
    [state.teams, state.rules] = await Promise.all([db.listTeams(), db.listRules()]);
  }

  // ---------------------------------------------------------------- regras
  const rulesHtml = () => `<form data-form="rules">
      <p class="muted um-note">O prazo conta a partir da criação do item. Vazio = sem prazo. Itens novos precisam ter ao menos esse número de revisores com conta.</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Tipo</th><th>Mínimo de aprovadores</th><th>Prazo (horas)</th></tr></thead><tbody>
        ${Object.entries(KINDS).map(([k, c]) => { const r = ruleOf(k); return `<tr><td>${c.create}</td>
          <td><input type="number" name="min-${k}" min="1" max="10" required value="${r.min}" aria-label="Mínimo de aprovadores: ${c.create}"></td>
          <td><input type="number" name="hours-${k}" min="1" max="2160" value="${r.hours ?? ''}" placeholder="sem prazo" aria-label="Prazo em horas: ${c.create}"></td></tr>`; }).join('')}
      </tbody></table></div>
      <div class="modal-actions"><div class="spacer"></div><button class="btn primary">Salvar regras</button></div>
    </form>`;

  const saveRules = (f, btn) => run(btn, async () => {
    for (const k of Object.keys(KINDS)) {
      const next = { min: Number(f[`min-${k}`].value), hours: f[`hours-${k}`].value ? Number(f[`hours-${k}`].value) : null };
      const cur = ruleOf(k);
      if (next.min !== cur.min || next.hours !== cur.hours) await db.saveRule(k, next);
    }
    await reloadConfig();
    toast('Regras salvas.');
  });

  // ---------------------------------------------------------------- relatórios
  const reportsHtml = () => `<div class="rp-bar"><label>Criados nos últimos <select id="rpDays">
      ${[[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [0, 'todos os dias']].map(([v, l]) => `<option value="${v}" ${v === days ? 'selected' : ''}>${l}</option>`).join('')}
    </select></label><div class="spacer"></div><button type="button" class="btn text" data-act="csv">Exportar CSV</button></div><div id="report"></div>`;

  const inPeriod = () => state.prs.filter((p) => !days || Date.now() - new Date(p.createdAt) <= days * 864e5);
  const isApproved = (p) => p.approvedAt && (p.status === 'approved' || p.status === 'merged');
  const approvalHours = (p) => (isApproved(p) ? (new Date(p.approvedAt) - new Date(p.createdAt)) / 36e5 : null);
  const approvers = (p) => (!isApproved(p) ? [] : p.approvals.length ? p.approvals.map((a) => a.id) : [p.approvedBy]);
  const fmtHours = (h) => (h == null ? '—' : h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(1).replace('.', ',')} h` : `${(h / 24).toFixed(1).replace('.', ',')} dias`);
  function summary(list) {
    const hours = list.map(approvalHours).filter((h) => h != null);
    const rejected = list.filter((p) => p.status === 'rejected').length;
    return {
      total: list.length, approved: hours.length, rejected,
      pending: list.filter((p) => p.status === 'review' || p.status === 'changes').length,
      late: list.filter(isOverdue).length,
      avg: hours.length ? hours.reduce((a, b) => a + b, 0) / hours.length : null,
      rate: hours.length + rejected ? Math.round((rejected / (hours.length + rejected)) * 100) : null,
    };
  }

  function renderReport() {
    const el = $('#report');
    if (!el) return;
    const list = inPeriod();
    const row = (label, l) => { const s = summary(l); return `<tr><td>${label}</td><td>${s.total}</td><td>${s.pending}</td><td>${s.late}</td><td>${s.approved}</td><td>${s.rejected}</td><td>${s.rate == null ? '—' : s.rate + '%'}</td><td>${fmtHours(s.avg)}</td></tr>`; };
    const people = state.users.map((u) => ({
      u,
      created: list.filter((p) => p.authorUid === u.uid).length,
      approved: list.filter((p) => approvers(p).includes(u.uid)).length,
      rejected: list.filter((p) => p.status === 'rejected' && p.statusBy === u.uid).length,
      pending: list.filter((p) => p.status === 'review' && p.reviewerUids.includes(u.uid) && !p.approvals.some((a) => a.id === u.uid)).length,
    })).filter((x) => x.created || x.approved || x.rejected || x.pending).sort((a, b) => byName(a.u, b.u));
    el.innerHTML = `<h3>Por tipo</h3><div class="tbl-wrap"><table class="tbl num"><thead><tr><th>Tipo</th><th>Itens</th><th>Pendentes</th><th>Atrasados</th><th>Aprovados</th><th>Reprovados</th><th>Taxa de reprovação</th><th>Tempo médio até aprovar</th></tr></thead>
        <tbody>${Object.entries(KINDS).map(([k, c]) => row(c.label, list.filter((p) => p.kind === k))).join('')}</tbody><tfoot>${row('Total', list)}</tfoot></table></div>
      <h3>Por pessoa</h3><div class="tbl-wrap"><table class="tbl num"><thead><tr><th>Pessoa</th><th>Criou</th><th>Aprovou</th><th>Reprovou</th><th>Falta revisar</th></tr></thead>
        <tbody>${people.map((x) => `<tr><td>${esc(x.u.name)}</td><td>${x.created}</td><td>${x.approved}</td><td>${x.rejected}</td><td>${x.pending}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nada no período.</td></tr>'}</tbody></table></div>
      <p class="muted um-note">Conta a situação atual de cada item: um item reprovado que voltou para revisão deixa de contar como reprovado.</p>`;
  }

  function exportCsv() {
    // apóstrofo na frente de = + - @: impede que a planilha execute o texto como fórmula
    const cell = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
    const date = (d) => (d ? new Date(d).toLocaleString('pt-BR') : '');
    const rows = [['Tipo', 'Repositório/sistema', 'Título', 'Número', 'Status', 'Autor', 'Revisores', 'Aprovado por', 'Criado em', 'Aprovado em', 'Horas até aprovar', 'Atrasado', 'Link'],
      ...inPeriod().map((p) => [kindOf(p).create, p.repo, p.title, p.number, CATS[p.status].label, p.authorName, p.reviewers.join(', '),
        isApproved(p) ? p.approvals.map((a) => a.name).join(', ') || p.approvedByName : '', date(p.createdAt), isApproved(p) ? date(p.approvedAt) : '',
        approvalHours(p)?.toFixed(1).replace('.', ','), isOverdue(p) ? 'Sim' : 'Não', p.url])];
    const a = document.createElement('a');
    // ";" e BOM: abre certo no Excel em português
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `pr-agenda-${new Date().toLocaleDateString('sv')}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------------------------------------------------------------- histórico
  async function loadLog() {
    const user = state.profile;
    const before = log?.at(-1)?.id;
    try {
      const page = await db.listAudit(before, LOG_PAGE);
      if (state.profile !== user || (before && log?.at(-1)?.id !== before)) return;
      log = [...(before ? log : []), ...page];
      logEnd = page.length < LOG_PAGE;
      if (tab === 'log') renderLog();
    } catch (err) { failed(err); }
  }

  function logText({ action, target, detail: d }) {
    const t = `<b>${esc(target)}</b>`;
    const st = (s) => esc((CATS[s]?.label || s || '').toLowerCase());
    const role = (r) => esc((ROLES[r]?.label || r || '').toLowerCase());
    const kind = KINDS[d.kind]?.short || 'Item';
    const list = (x) => esc((x || []).join(', ') || 'ninguém');
    return ({
      pr_create: () => `criou ${kind} ${t}`,
      pr_edit: () => `editou ${kind} ${t}`,
      pr_delete: () => `excluiu ${kind} ${t}`,
      pr_approval: () => `aprovou ${kind} ${t} (faltam outras aprovações)`,
      pr_status: () => `mudou ${kind} ${t} de ${st(d.from)} para <b>${st(d.to)}</b>${d.note ? `: “${esc(d.note)}”` : ''}`,
      pr_reviewers: () => `trocou os revisores de ${kind} ${t}: ${list(d.from)} → ${list(d.to)}`,
      member_add: () => `deu acesso a ${t} como ${role(d.to)}`,
      member_remove: () => `tirou o acesso de ${t}`,
      member_role: () => `mudou o papel de ${t} de ${role(d.from)} para ${role(d.to)}`,
      team_add: () => `criou a equipe ${t}`,
      team_edit: () => `editou a equipe ${t}`,
      team_remove: () => `excluiu a equipe ${t}`,
      rule_edit: () => `mudou a regra de <b>${esc(KINDS[target]?.create || target)}</b>: ${Number(d.min)} aprovador(es), ${d.hours ? `prazo de ${Number(d.hours)} h` : 'sem prazo'}`,
    }[action] || (() => `${esc(action)} ${t}`))();
  }

  function renderLog() {
    const el = $('#logList');
    if (!el) return;
    if (!log) { el.innerHTML = '<li class="um-row muted">Carregando…</li>'; return; }
    el.innerHTML = log.map((x) => `<li class="log-row"><div>${esc(x.actor)} ${logText(x)}</div><div class="muted">${fmtWhen(new Date(x.at))}</div></li>`).join('')
      + (!log.length ? '<li class="um-row muted">Nada registrado ainda. O histórico começa a contar agora.</li>'
        : logEnd ? '' : '<li><button type="button" class="btn text" data-act="log-more">Mostrar mais</button></li>');
  }

  // ---------------------------------------------------------------- eventos
  modal.onclick = async (e) => {
    if (e.target === modal || e.target.closest('[data-close]')) return close();
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tab) return show(b.dataset.tab);
    if (b.dataset.remove) return removeUser(b.dataset.remove, b);
    const act = b.dataset.act;
    const team = state.teams.find((t) => t.id === b.dataset.id);
    if (act === 'team-new') { teamEdit = {}; render(); } else if (act === 'team-edit' && team) { teamEdit = team; render(); }
    else if (act === 'team-cancel') { teamEdit = null; error(null); render(); }
    else if (act === 'team-remove' && team) {
      if (await run(b, async () => { await db.removeTeam(team.id); await reloadConfig(); })) {
        refresh();
        toast(`Equipe ${team.name} excluída.`, { action: 'Desfazer', onAction: () => db.saveTeam(team, true).then(reloadConfig).then(refresh).catch(failed) });
      }
    } else if (act === 'csv') exportCsv();
    else if (act === 'log-more') { b.disabled = true; loadLog(); }
  };
  modal.onsubmit = (e) => {
    e.preventDefault();
    error(null);
    const f = e.target;
    ({ user: addUsers, transfer, team: saveTeam, rules: saveRules })[f.dataset.form]?.(f, e.submitter);
  };
  modal.oninput = () => error(null);
  modal.onchange = (e) => {
    if (e.target.id === 'rpDays') { days = Number(e.target.value); renderReport(); }
    const email = e.target.dataset.role;
    if (email) run(e.target, () => db.setMemberRole(email, e.target.value).then(() => toast(`${email} agora é ${ROLES[e.target.value].label.toLowerCase()}.`))).then(loadMembers);
  };

  return { open, close, reset, refresh, isOpen };
}
