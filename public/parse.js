// Lê a mensagem que a pessoa manda no Google Chat e extrai os dados do PR.
//
// Formato esperado (a ordem das linhas pode variar, linhas em branco são ignoradas):
//   HiveControl.API                                   <- repositório
//   [BE][FEAT] - Saúde em 5 níveis, ...               <- tags + título
//   https://dev.azure.com/org/projeto/_git/repo/pullrequest/41700
//   @Sergio Roberto - Líder Escola de TI - BNE        <- revisor(es)

const URL_RE = /https?:\/\/[^\s<>"]+/;
const TAGS_RE = /^((?:\s*\[[^\]]+\])+)\s*[-–—:]?\s*(.*)$/;

export function parseChatMessage(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out = { repo: '', tags: [], title: '', url: '', number: null, project: '', reviewers: [] };
  const rest = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(URL_RE);
    if (m && !out.url) {
      out.url = m[0].replace(/[).,;>]+$/, '');
      // o que sobrar na linha do link (ex.: "@ana @bia") volta para ser lido como linha própria
      const leftover = line.replace(m[0], '').trim();
      if (leftover) lines.splice(i + 1, 0, leftover);
      continue;
    }
    if (line.startsWith('@')) {
      out.reviewers.push(...line.split(/\s*(?=@)/).map((s) => s.replace(/^@+/, '').trim()).filter(Boolean));
      continue;
    }
    rest.push(line);
  }

  Object.assign(out, parseUrl(out.url));

  // título: a linha com [TAGS]; sem tags, a linha mais longa que não pareça nome de repositório
  let ti = rest.findIndex((l) => TAGS_RE.test(l));
  if (ti < 0) {
    const candidates = rest.map((l, i) => ({ l, i })).filter(({ l }) => !looksLikeRepo(l));
    if (candidates.length) ti = candidates.sort((a, b) => b.l.length - a.l.length)[0].i;
  }
  if (ti >= 0) {
    const { tags, title } = splitTags(rest[ti]);
    out.tags = tags;
    out.title = title;
  }

  // repositório: primeira linha que sobrou; se não houver, o nome que está no link
  const repoLine = rest.find((l, i) => i !== ti);
  out.repo = repoLine || out.urlRepo || '';
  delete out.urlRepo;
  return out;
}

/** "[BE][FEAT] - Título" -> { tags: ['BE', 'FEAT'], title: 'Título' } */
export function splitTags(line) {
  const m = String(line || '').match(TAGS_RE);
  if (!m) return { tags: [], title: String(line || '').trim() };
  const tags = [...m[1].matchAll(/\[([^\]]+)\]/g)].map((t) => t[1].trim().toUpperCase()).filter(Boolean);
  return { tags, title: m[2].trim() };
}

/** Número do PR, projeto e repositório a partir do link (Azure DevOps ou GitHub). */
export function parseUrl(url) {
  const r = { number: null, project: '', urlRepo: '' };
  if (!url) return r;
  let u;
  try { u = new URL(url); } catch { return r; }
  const parts = u.pathname.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });

  const pr = parts.indexOf('pullrequest');
  const git = parts.indexOf('_git');
  if (pr >= 0 || git >= 0) {
    // dev.azure.com/{org}/{projeto}/_git/{repo}/pullrequest/{n}  ou  {org}.visualstudio.com/{projeto}/_git/...
    if (pr >= 0 && /^\d+$/.test(parts[pr + 1] || '')) r.number = Number(parts[pr + 1]);
    if (git >= 0) { r.urlRepo = parts[git + 1] || ''; r.project = parts[git - 1] || ''; }
    return r;
  }
  const pull = parts.findIndex((p) => p === 'pull' || p === 'pulls');
  if (pull >= 2) {
    // github.com/{dono}/{repo}/pull/{n}
    if (/^\d+$/.test(parts[pull + 1] || '')) r.number = Number(parts[pull + 1]);
    r.urlRepo = parts[pull - 1];
    r.project = parts[pull - 2];
  }
  return r;
}

const looksLikeRepo = (l) => !/\s/.test(l) && /^[\w.\-/]+$/.test(l);

/** Nome do revisor sem o cargo: "Sergio Roberto - Líder Escola de TI - BNE" -> "Sergio Roberto" */
export const reviewerName = (s) => String(s).split(/\s+[-–—]\s+/)[0].trim();

/** Monta a mensagem no padrão, pronta para colar no Chat de novo. */
export function formatMessage(pr) {
  const tags = pr.tags?.length ? pr.tags.map((t) => `[${t}]`).join('') + ' - ' : '';
  return [pr.repo, `${tags}${pr.title}`, pr.url, ...(pr.reviewers || []).map((r) => `@${r}`)].filter(Boolean).join('\n\n');
}

// ---- Requisição DBA: script SQL colado na mensagem
const SQL_START = /^(select|insert|update|delete|merge|create|alter|drop|truncate|grant|revoke|exec|execute|with|begin|declare|use|set|do|call|vacuum|analyze|reindex|comment|go)\b/i;
const SQL_WORDS = new Set(('select from where insert into values update set delete merge create alter drop truncate table index view ' +
  'function procedure trigger schema database column add constraint primary foreign key references unique default not null ' +
  'and or in is as on join left right inner outer group by order having limit top distinct union all case when then else end ' +
  'begin commit rollback transaction declare exec execute grant revoke to returns return language if exists cascade').split(' '));

/**
 * Separa o script SQL do resto da mensagem: o script começa na primeira linha que abre com um comando
 * (SELECT, CREATE, ALTER...) e vai até o fim, menos links e @menções, que continuam sendo lidos.
 */
export function splitSqlScript(text) {
  const lines = String(text || '').split(/\r?\n/);
  const at = lines.findIndex((l) => SQL_START.test(l.trim()));
  if (at < 0) return { message: String(text || ''), script: '' };
  const tail = lines.slice(at);
  // @menção = linha que começa com @ e não parece variável do SQL Server ("@Id INT = 5;")
  const keep = (l) => (/^\s*@/.test(l) && !/[;=,]/.test(l)) || (URL_RE.test(l) && !/[;()]/.test(l));
  return {
    message: [...lines.slice(0, at), ...tail.filter(keep)].join('\n'),
    script: tail.filter((l) => !keep(l)).join('\n').trim(),
  };
}

/**
 * Tipo do banco pelo jeito que o script foi escrito: comandos em minúsculas = PostgreSQL,
 * em MAIÚSCULAS = SQL Server. Sem maioria, olha marcas típicas de cada um. '' se não der para saber.
 */
export function detectSqlDialect(script) {
  const code = String(script || '')
    .replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ')   // comentários
    .replace(/'(?:[^']|'')*'/g, ' ').replace(/"[^"]*"/g, ' ');       // textos e nomes entre aspas
  let lower = 0;
  let upper = 0;
  for (const w of code.match(/[A-Za-z_]+/g) || []) {
    if (!SQL_WORDS.has(w.toLowerCase())) continue;
    if (w === w.toLowerCase()) lower++;
    else if (w === w.toUpperCase()) upper++;
  }
  if (lower > upper) return 'POSTGRES';
  if (upper > lower) return 'SQL SERVER';
  if (/\[\w+\]|\bgo\b|\bnvarchar\b|\bgetdate\s*\(|\bidentity\b|@\w+/i.test(code)) return 'SQL SERVER';
  if (/::\w|\bserial\b|\bilike\b|\$\$|\bnow\s*\(\)|\breturning\b/i.test(code)) return 'POSTGRES';
  return '';
}

// ---- Requisição DBA: objetos em que o script mexe
const PART = '(?:\\[[^\\]]+\\]|"[^"]+"|[\\p{L}_#@][\\p{L}\\p{N}_$#@]*)';
const NAME = '(' + PART + '(?:\\s*\\.\\s*(?:' + PART + ')?){0,3})';
const sqlRe = (src, flags = 'giu') => new RegExp(src.replace(/NAME/g, () => NAME), flags);
const OBJ_TYPE = {
  table: 'Tabela', view: 'View', proc: 'Procedure', procedure: 'Procedure', function: 'Function', trigger: 'Trigger', index: 'Índice',
  sequence: 'Sequence', type: 'Tipo', schema: 'Schema', database: 'Banco', synonym: 'Sinônimo', policy: 'Policy',
};
// palavras que podem vir no lugar do nome e não são objeto ("ON DELETE CASCADE", "AFTER INSERT AS"...)
const NOT_NAME = new Set(('as on or and if not exists set from into select values where with to only cascade no restrict function procedure ' +
  'immediate then when begin end default output top table view index all current lateral').split(' '));
const NOT_COLUMN = /^(constraint|primary|foreign|unique|check|index|key|like|exclude|period|default)\b/i;

/** Tira comentários, textos entre aspas e corpos $$…$$ (menos o do bloco DO, que é executado na hora). */
function stripSql(sql) {
  return sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"[^"]*"|\[[^\]\n]*\]|\$(\w*)\$([\s\S]*?)\$\1\$/g, (m, _tag, body, at) => {
    if (m[0] === '"' || m[0] === '[') return m;
    if (m[0] === "'") return "''";
    if (m[0] !== '$') return ' ';
    return /\bdo\s*(language\s+\w+\s*)?$/i.test(sql.slice(0, at)) ? ' ' + stripSql(body) + ' ' : "''";
  });
}

/** Separa por vírgula, sem quebrar o que está entre parênteses. */
function splitTop(s) {
  const out = [''];
  let depth = 0;
  for (const c of s) {
    if (c === '(') depth++;
    if (c === ')' && --depth < 0) break;
    if (c === ',' && !depth) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((x) => x.trim()).filter(Boolean);
}

const cleanName = (n) => n.replace(/[[\]"]/g, '').replace(/\s*\.\s*/g, '.').trim();
const firstName = (s) => { const m = s.match(sqlRe('^' + PART, 'iu')); return m ? cleanName(m[0]) : ''; };

/** Colunas que um ALTER TABLE cria, altera, renomeia ou apaga. */
function alteredColumns(rest) {
  const cols = [];
  let adding = false; // "ADD a INT, b INT": a vírgula continua o mesmo comando
  for (const part of splitTop(rest)) {
    const m = part.replace(/^with\s+(no)?check\s+/i, '').match(/^(add|drop|alter|modify|rename)\s+(column\s+)?(if\s+(not\s+)?exists\s+)?([\s\S]*)$/i);
    if (!m && !adding) continue;
    const target = m ? m[5] : part;
    if (m) adding = /^(add|drop)$/i.test(m[1]);
    if (NOT_COLUMN.test(target) || (m && /^rename$/i.test(m[1]) && /^to\b/i.test(target))) continue;
    cols.push(firstName(target));
  }
  return cols.filter(Boolean);
}

/**
 * Objetos em que o script mexe, um por linha: "Tabela: dbo.Pessoa (colunas: Email, Nome)".
 * Conta o que é criado, alterado, apagado, gravado ou executado. O que só é lido entra apenas quando o script
 * inteiro é consulta, e o que está dentro do corpo de uma procedure, function ou trigger não entra.
 */
export function extractSqlObjects(script) {
  const found = new Map();
  const add = (type, rawName, at, cols = []) => {
    const name = cleanName(rawName);
    if (!name || /^[#@]/.test(name) || NOT_NAME.has(name.toLowerCase())) return; // #temp e @variável não são objetos
    const key = type + '|' + name.toLowerCase();
    const o = found.get(key) || { type, name, at, cols: [] };
    o.at = Math.min(o.at, at);
    for (const c of cols) if (!o.cols.some((x) => x.toLowerCase() === c.toLowerCase())) o.cols.push(c);
    found.set(key, o);
  };

  const batches = stripSql(String(script || '').replace(/\r\n/g, '\n')).split(/^[ \t]*go(?:[ \t]+\d+)?[ \t]*;?[ \t]*$/im);
  batches.forEach((whole, i) => {
    let sql = whole;
    const pos = (at) => i * 1e7 + at;
    const each = (src, fn) => { for (const m of sql.matchAll(sqlRe(src))) fn(m); };

    // corpo de procedure/function/trigger do SQL Server vai até o GO: corta para não ler o que está dentro
    for (const m of sql.matchAll(/\b(?:create|alter)\s+(?:or\s+(?:replace|alter)\s+)?(?:proc|procedure|function|trigger)\b/gi)) {
      const stmt = sql.slice(m.index).split(';')[0];
      const body = stmt.search(/\b(as|begin)\b/i);
      if (body >= 0 && !/\bas\s+''/i.test(stmt)) { sql = sql.slice(0, m.index + body); break; }
    }

    each('\\b(create|alter|drop)\\s+((?:or\\s+(?:replace|alter)|unique|clustered|nonclustered|columnstore|materialized|unlogged|constraint|recursive|global|local|temp|temporary)\\s+)*' +
      '(table|view|proc|procedure|function|trigger|index|sequence|type|schema|database|synonym|policy)\\s+(?:concurrently\\s+)?(?:if\\s+(?:not\\s+)?exists\\s+)?(?:only\\s+)?NAME', (m) => {
      if (/\btemp(orary)?\s/i.test(m[0].slice(0, m[0].length - m[4].length))) return;
      const verb = m[1].toLowerCase();
      const kind = m[3].toLowerCase();
      const rest = sql.slice(m.index + m[0].length);
      // fim do comando: ";" ou, sem ele (comum no SQL Server), a linha que abre outro comando
      const stmt = rest.split(/;|\n\s*(?=(?:create|insert|update|delete|select|exec|execute|if|declare|print|begin|end|merge|truncate|grant|commit)\b|(?:alter|drop)\s+(?:table|view|proc|procedure|function|trigger|index|sequence|type|schema|database|synonym|policy)\b)/i)[0];
      let cols = [];
      if (kind === 'table' && verb === 'alter') cols = alteredColumns(stmt);
      if (kind === 'table' && verb === 'create' && /^\s*\(/.test(stmt)) {
        cols = splitTop(stmt.replace(/^\s*\(/, '')).filter((c) => !NOT_COLUMN.test(c)).map(firstName).filter(Boolean);
      }
      add(OBJ_TYPE[kind], m[4], pos(m.index), cols);
      if (verb === 'drop') for (const n of stmt.matchAll(sqlRe('\\G,\\s*NAME'.replace('\\G', '(?<=^|,[^,]*)')))) add(OBJ_TYPE[kind], n[1], pos(m.index));
      if (['index', 'trigger', 'policy'].includes(kind)) {
        const on = stmt.match(sqlRe('\\bon\\s+(?:only\\s+)?NAME', 'iu'));
        if (on) add('Tabela', on[1], pos(m.index));
      }
    });

    // "UPDATE p SET … FROM dbo.Pessoa p": troca o apelido pela tabela
    const real = (name, at) => {
      if (/[.[\]"]/.test(name)) return name;
      const m = sql.slice(at).split(';')[0].match(sqlRe('(?:\\bfrom|\\bjoin|,)\\s*NAME\\s+(?:as\\s+)?' + name.replace(/[$]/g, '\\$&') + '(?![\\p{L}\\p{N}_])', 'iu'));
      return m && !NOT_NAME.has(m[1].toLowerCase()) ? m[1] : name;
    };
    const top = '(?:top\\s*\\([^)]*\\)\\s*)?';
    each('\\binsert\\s+' + top + '(?:into\\s+)?NAME', (m) => add('Tabela', m[1], pos(m.index)));
    each('\\binto\\s+NAME\\s+from\\b', (m) => add('Tabela', m[1], pos(m.index)));
    each('\\bupdate\\s+' + top + '(?:only\\s+)?NAME(?:\\s+(?:as\\s+)?[\\p{L}_]\\w*)?\\s+set\\b', (m) => add('Tabela', real(m[1], m.index), pos(m.index)));
    each('(?<!\\bon\\s+)\\bdelete\\s+' + top + '(?:from\\s+)?(?:only\\s+)?NAME', (m) => add('Tabela', real(m[1], m.index), pos(m.index)));
    each('\\bmerge\\s+' + top + '(?:into\\s+)?NAME', (m) => add('Tabela', m[1], pos(m.index)));
    each('\\btruncate\\s+(?:table\\s+)?NAME', (m) => add('Tabela', m[1], pos(m.index)));
    each('(?:^|[;\\n]|\\bbegin\\b)\\s*(?:exec|execute|call)\\s+(?:@\\w+\\s*=\\s*)?NAME', (m) => {
      if (!/(^|\.)(sp|xp)_/i.test(cleanName(m[1]))) add('Procedure', m[1], pos(m.index)); // sp_/xp_ = do próprio SQL Server
    });
  });

  if (!found.size) {
    // só consulta: vale o que ela lê, menos os nomes criados no WITH e as funções
    const sql = batches.join('\n');
    const ctes = new Set([...sql.matchAll(sqlRe('NAME\\s*(?:\\([^)]*\\)\\s*)?as\\s*(?:(?:not\\s+)?materialized\\s*)?\\(\\s*select\\b'))].map((m) => cleanName(m[1]).toLowerCase()));
    for (const m of sql.matchAll(sqlRe('\\b(?:from|join)\\s+(?:only\\s+)?NAME(?![\\p{L}\\p{N}_$#@.])(?!\\s*\\()'))) {
      if (!ctes.has(cleanName(m[1]).toLowerCase())) add('Tabela/View', m[1], m.index);
    }
  }
  return [...found.values()].sort((a, b) => a.at - b.at)
    .map((o) => o.type + ': ' + o.name + (o.cols.length ? ' (colunas: ' + o.cols.join(', ') + ')' : '')).join('\n');
}
