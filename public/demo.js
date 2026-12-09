// Dados de demonstração (usados quando não há token configurado).
// A cada sincronização após a primeira, chega um novo pedido de revisão, para testar notificações.

const REPOS = ['acme/api-gateway', 'acme/web-app', 'acme/mobile', 'acme/infra', 'acme/design-system', 'acme/payments'];
const PEOPLE = ['marina.souza', 'joao.pedro', 'lucas-dev', 'carol.lima', 'rafa-ops', 'bia.santos'];
const TITLES = [
  'Ajusta validação do formulário de cadastro',
  'Adiciona cache no endpoint de vagas',
  'Corrige paginação na listagem de candidatos',
  'Migra pipeline de CI para runners próprios',
  'Atualiza dependências de segurança',
  'Cria componente de DatePicker',
  'Refatora serviço de autenticação',
  'Remove feature flag antiga de onboarding',
  'Melhora logs do worker de notificações',
  'Adiciona testes de integração do checkout',
  'Corrige timezone nos relatórios',
  'Implementa filtro por status na agenda',
  'Otimiza query de busca de vagas',
  'Ajusta layout mobile do perfil',
  'Adiciona métricas no Grafana',
  'Corrige crash ao abrir notificação push',
  'Documenta contrato da API v2',
  'Configura retry com backoff no client HTTP',
];
const CATS = [
  ['review', 7],
  ['approved', 4],
  ['changes', 2],
  ['waiting', 4],
];
const ME = 'voce';

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pr(n, title, repo, category, time, rnd, created) {
  const other = PEOPLE[Math.floor(rnd() * PEOPLE.length)];
  const mine = category !== 'review';
  return {
    uid: `${category}:${repo}#${n}`,
    key: `${repo}#${n}`,
    number: n,
    title,
    repo,
    url: `https://github.com/${repo}/pull/${n}`,
    author: mine ? ME : other,
    authorAvatar: null,
    draft: false,
    category,
    createdAt: (created || time).toISOString(),
    time: time.toISOString(),
    reviewer: category === 'approved' || category === 'changes' ? other : undefined,
    requestedBy: category === 'review' ? other : undefined,
    labels: [],
  };
}

export function demoData(tick = 0) {
  const rnd = mulberry32(20261209);
  const now = new Date();
  const total = CATS.reduce((s, [, w]) => s + w, 0);
  const prs = [];

  for (let i = 0; i < 20; i++) {
    let r = rnd() * total;
    const category = CATS.find(([, w]) => (r -= w) < 0)[0];
    const d = new Date(now);
    d.setDate(d.getDate() - Math.floor(rnd() * 12));
    d.setHours(8 + Math.floor(rnd() * 10), [0, 15, 30, 45][Math.floor(rnd() * 4)], 0, 0);
    if (d > now) d.setDate(d.getDate() - 1);
    const created = new Date(d.getTime() - (1 + Math.floor(rnd() * 48)) * 3600e3);
    prs.push(pr(480 + i * 3, TITLES[i % TITLES.length], REPOS[Math.floor(rnd() * REPOS.length)], category, d, rnd, created));
  }

  for (let t = 1; t <= tick; t++) {
    const d = new Date(now.getTime() - (tick - t) * 60e3);
    prs.push(pr(600 + t, `Novo pedido de revisão #${t}: ${TITLES[(t * 5) % TITLES.length]}`, REPOS[t % REPOS.length], 'review', d, rnd));
  }

  return { user: { login: ME, name: 'Você (demo)', avatar: null }, prs };
}
