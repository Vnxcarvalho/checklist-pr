// Integração com a API do GitHub (funciona também com GitHub Enterprise via apiBase).
// Cada PR vira um "evento" com uma categoria e um horário:
//   review   -> PR aguardando sua revisão (horário = quando pediram sua revisão)
//   approved -> seu PR aprovado              (horário = quando foi aprovado)
//   changes  -> mudanças solicitadas no seu PR (horário = quando foi solicitado)
//   waiting  -> seu PR aguardando revisão    (horário = quando foi aberto)

export async function loadFromGitHub(settings) {
  const base = (settings.apiBase || 'https://api.github.com').replace(/\/+$/, '');

  const raw = async (pathOrUrl) => {
    const url = pathOrUrl.startsWith('http') ? pathOrUrl : base + pathOrUrl;
    const r = await fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${settings.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
    if (!r.ok) {
      if (r.status === 401) throw new Error('Token inválido ou expirado (401).');
      let msg = '';
      try { msg = (await r.json()).message || ''; } catch { /* ignore */ }
      if (r.status === 403 && /rate limit/i.test(msg)) throw new Error('Limite de requisições do GitHub atingido. Aumente o intervalo de sincronização.');
      throw new Error(`GitHub respondeu ${r.status}${msg ? ': ' + msg : ''}`);
    }
    return r;
  };
  const gh = async (p) => (await raw(p)).json();

  // Busca a primeira página e, se houver, a última (onde estão os eventos mais recentes).
  const firstAndLast = async (p) => {
    const r = await raw(p + (p.includes('?') ? '&' : '?') + 'per_page=100');
    const items = await r.json();
    const m = (r.headers.get('link') || '').match(/<([^>]+)>;\s*rel="last"/);
    if (!m) return items;
    return items.concat(await gh(m[1]));
  };

  const me = await gh('/user');
  const login = me.login;
  const extra = settings.qualifier ? ' ' + settings.qualifier.trim() : '';

  const queries = {
    review: `is:pr is:open archived:false review-requested:${login}`,
    approved: `is:pr is:open archived:false author:${login} review:approved`,
    changes: `is:pr is:open archived:false author:${login} review:changes_requested`,
    waiting: `is:pr is:open archived:false author:${login} review:required`,
  };

  const lists = await Promise.all(
    Object.entries(queries).map(async ([cat, q]) => {
      const data = await gh(`/search/issues?q=${encodeURIComponent(q + extra)}&per_page=50&sort=updated&order=desc`);
      return data.items.map((it) => toPR(it, cat));
    })
  );
  const prs = lists.flat();

  const enrich = async (pr) => {
    const [owner, repo] = pr.repo.split('/');
    try {
      if (pr.category === 'review') {
        const events = await firstAndLast(`/repos/${owner}/${repo}/issues/${pr.number}/timeline`);
        const req = events
          .filter((e) => e.event === 'review_requested' && (e.requested_reviewer?.login === login || e.requested_team))
          .pop();
        if (req) {
          pr.time = req.created_at;
          pr.requestedBy = req.review_requester?.login || req.actor?.login || null;
          if (req.requested_team) pr.team = req.requested_team.name;
        }
      } else if (pr.category === 'approved' || pr.category === 'changes') {
        const state = pr.category === 'approved' ? 'APPROVED' : 'CHANGES_REQUESTED';
        const reviews = await firstAndLast(`/repos/${owner}/${repo}/pulls/${pr.number}/reviews`);
        const rv = reviews.filter((r) => r.state === state).pop();
        if (rv) {
          pr.time = rv.submitted_at;
          pr.reviewer = rv.user?.login;
        }
      }
    } catch {
      /* mantém o horário de fallback */
    }
  };
  await pool(prs, 6, enrich);

  return { user: { login, name: me.name || login, avatar: me.avatar_url }, prs };
}

function toPR(it, category) {
  const repo = it.repository_url.split('/repos/')[1];
  return {
    uid: `${category}:${repo}#${it.number}`,
    key: `${repo}#${it.number}`,
    number: it.number,
    title: it.title,
    repo,
    url: it.html_url,
    author: it.user?.login,
    authorAvatar: it.user?.avatar_url,
    draft: !!it.draft,
    category,
    createdAt: it.created_at,
    // fallback até o enriquecimento descobrir o horário exato
    time: category === 'waiting' ? it.created_at : it.updated_at,
    labels: (it.labels || []).map((l) => ({ name: l.name, color: l.color })),
  };
}

async function pool(items, size, fn) {
  let i = 0;
  const worker = async () => {
    while (i < items.length) await fn(items[i++]);
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
}
