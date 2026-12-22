# PR Agenda

Site com visual de calendário (dia / semana / mês), no estilo do Google Calendar,
onde cada **Pull Request** que você sobe vira um evento na agenda.

Publicado na Vercel: https://checklistpr.xyz (domínio da Hostinger; `www` redireciona para ele)

- **Login com Google:** One Tap (caixinha no canto) ou botão do Google, direto pelo site. Os PRs ficam
  salvos no Supabase (Postgres) e aparecem em qualquer computador.
- **Pull Request:** cole a mensagem que você mandou no Google Chat. O site monta o PR no padrão sozinho.
- **Revisores:** cada `@Nome` da mensagem é ligado à conta de quem já entrou no site. Só esses revisores
  veem o PR junto com o autor, e **só eles podem aprová-lo ou reprová-lo**. O autor nunca aprova nem
  reprova o próprio PR.

## Quem pode entrar

Só entra quem está na lista de acesso (tabela `members`), cada pessoa com um papel:

| Papel | Vê | Pode |
|---|---|---|
| **Super admin** | tudo | tudo do admin, e mexer em admins |
| **Admin** | tudo | criar, revisar, administrar e trocar revisores |
| **Membro** | os seus e os que revisa | criar e revisar |
| **Revisor** | os seus e os que revisa | só revisar |
| **Somente leitura** | tudo | nada |

O e-mail do super admin fica em `supabase/schema.sql` e não pode ser removido pelo site. Na primeira vez que
o arquivo roda, todos que já usavam o site entram na lista como membros. Ser admin não permite aprovar nem
editar itens dos outros: para aprovar, é preciso ser revisor do item.

## Configurações

Na engrenagem no topo, ao lado da foto (só aparece para super admin e admins):

- **Usuários:** adicionar (um ou vários e-mails; o site não envia convite), trocar o papel e remover. Os itens de
  quem sai continuam no banco. **Transferir revisões pendentes** passa tudo de uma pessoa para outra.
- **Equipes:** repositórios, membros e revisores padrão, que entram sozinhos ao criar um item.
- **Regras:** por tipo, mínimo de aprovadores (o item só fica aprovado quando completar) e prazo em horas
  (depois dele, aparece como "Atrasado").
- **Relatórios:** por tipo e por pessoa, com tempo médio até aprovar, taxa de reprovação e exportação em CSV.
- **Histórico:** quem criou, editou, aprovou, reprovou, excluiu ou mudou acessos, equipes e regras. É gravado
  pelo banco e não pode ser alterado pelo site.

Na lateral, **De outras pessoas** mostra os itens de todo mundo, com filtro por equipe ou pessoa. No card de um
item pendente, **Trocar** substitui um revisor.

## Permissões

| | Autor | Revisor marcado |
|---|---|---|
| Ver o PR | sim | sim |
| Editar, mover, excluir | sim | não |
| Aguardando revisão / Ajustes solicitados | sim | sim |
| **Aprovado** | não | **sim** |
| **Reprovado** | não | **sim** |
| Concluído | sim | não |

As regras ficam em `supabase/schema.sql` (RLS + um gatilho) e rodam no banco. A tela só esconde o que
o banco já proíbe.

## Configurar o Supabase (uma vez)

1. Crie um projeto em https://supabase.com/dashboard.
2. **SQL Editor:** cole o conteúdo de `supabase/schema.sql` e rode.
3. **Login com Google:**
   - No Google Cloud Console (APIs e serviços → Credenciais), crie um **ID do cliente OAuth** do tipo
     *Aplicativo da Web*, com o URI de redirecionamento `https://<ref-do-projeto>.supabase.co/auth/v1/callback`.
   - No mesmo ID do cliente, em **Origens JavaScript autorizadas**, adicione `https://checklistpr.xyz`,
     `http://localhost:5173` e `http://localhost` (o One Tap e o botão do Google só funcionam nessas origens).
   - No Supabase, em **Authentication → Sign In / Providers → Google**, ative e cole o Client ID e o Client Secret.
     Deixe **Skip nonce checks** desligado.
   - Coloque o mesmo Client ID em `googleClientId`, no `public/supabase-config.js` (é público).
4. **Authentication → URL Configuration:** Site URL = `https://checklistpr.xyz`;
   em Redirect URLs, adicione `https://checklistpr.xyz/**` e também `http://localhost:5173/**`.
5. **Project Settings → API:** copie a URL do projeto e a chave pública (anon / publishable) para
   `public/supabase-config.js`. Nunca use a chave `service_role` / secret no site.

### Pausa do plano gratuito

O plano gratuito do Supabase pausa o projeto depois de 7 dias sem uso. Para isso não acontecer, a Vercel
roda `api/keepalive.js` uma vez por dia (agendamento `supabase-keepalive` no `vercel.json`), que faz uma
consulta leve no banco. A função é privada: só o agendador da Vercel consegue chamá-la.

### Como o login funciona

- **One Tap:** a tela de login carrega o script do Google (Google Identity Services). Quem já está logado no
  Google vê a caixinha "Fazer login em checklistpr.xyz com google.com" e entra com um clique. Navegadores que
  bloqueiam esse script (como o Brave) só não mostram a caixinha.
- **Botão "Entrar com Google":** vai direto para a escolha de conta do Google (`response_type=id_token`) e
  volta para o site. Não depende de script e não passa pela página do Supabase, então o Google mostra
  "PR Agenda" e não o endereço do Supabase. Os endereços de retorno (`https://checklistpr.xyz/` e
  `http://localhost:5173/`) precisam estar em **URIs de redirecionamento autorizados** no Google Cloud.

Nos dois casos o token do Google vai para o Supabase com `signInWithIdToken`, protegido por um *nonce* (e,
no botão, por um `state` guardado na aba). As contas e permissões são as mesmas. Ao sair, o site não entra
sozinho de novo logo em seguida.

## Rodar localmente

Precisa só do Node.js 18+ (sem dependências). O login com Google funciona em `localhost`:

```powershell
npm run dev
```

Abre em http://localhost:5173.

## Deploy

Cada push na `main` publica automaticamente na Vercel. O `vercel.json` serve a pasta `public/`
como site estático, sem etapa de build, mais a função agendada em `api/`.

## Tipos de item

O botão **Criar** abre um menu com três tipos. Todos seguem a mesma regra de aprovação: só quem foi marcado aprova ou reprova.

| Tipo | Campos | Link |
|---|---|---|
| **Pull Request** | repositório, título, link do PR, revisores | obrigatório |
| **Release PRD** | sistema, link, aprovadores (sem título: o item usa o nome do sistema) | opcional |
| **Requisição DBA** | script SQL, banco (PostgreSQL / SQL Server), nome do objeto, o que precisa ser feito (opcional), link, revisores | opcional |

**Links opcionais (Release PRD e Requisição DBA):** o campo pode ficar vazio ou ter qualquer texto.

- Endereço sem `https://` (ex.: `jira.empresa.com/123`): o site completa com `https://` e salva como link.
- Texto solto (ex.: número do chamado): fica salvo como texto e aparece no card sem virar link e sem o
  botão "Abrir link".
- Só endereços `http`/`https` viram link clicável, e só eles contam no aviso de link repetido.

O Pull Request continua exigindo um link `http(s)://` válido.

**Requisição DBA:** cole o script na caixa da esquerda. O banco é escolhido sozinho pelo jeito que o script
foi escrito (comandos em minúsculas = PostgreSQL, em MAIÚSCULAS = SQL Server; no empate, marcas como
`[dbo]`, `GO`, `::` e `ilike` decidem) e dá para trocar na lista. O banco vira a etiqueta `[POSTGRES]` ou
`[SQL SERVER]`. Se "O que precisa ser feito" ficar vazio, o item aparece como "Script PostgreSQL" ou
"Script SQL Server". No card, **Ver script completo** abre o texto
exatamente como foi colado, com **Copiar tudo**, para quem criou e para os revisores.

O campo **Nome do Objeto** (o mesmo do formulário do Asana) se preenche com o que o script cria, altera, apaga,
grava ou executa, um por linha: `Tabela: dbo.Pessoa (colunas: Email)`. Dá para corrigir à mão.
Em **Ver script completo**, cada objeto aparece em uma caixa, acima do script.

A lateral tem um filtro **Tipo** para mostrar ou esconder cada um. Atalho: **C** abre "Pull Request".

## Subir um PR

1. Mande a mensagem do PR no Google Chat, como de costume, e copie essa mensagem.
2. No site, clique em **Pull Request** e cole a mensagem no campo da esquerda. Essa é a única forma de
   adicionar um PR: clicar na agenda não cria nada.
3. Confira os campos que o site preencheu e clique em **Enviar**.

Formato da mensagem (linhas em branco e ordem das linhas não importam):

```
HiveControl.API
[BE][FEAT] - Saúde em 5 níveis, fechamento de ciclo, governança, alinhamento, motor de cálculo e IA
https://dev.azure.com/AzureDevOps-BNE/Data%20Lake/_git/HiveControl/pullrequest/41700
@Sergio Roberto - Líder Escola de TI - BNE
```

| O site lê | De onde |
|---|---|
| Repositório | a linha sem espaços (ou, se faltar, o nome que está no link) |
| Tags | os `[..]` no começo do título (`BE`, `FEAT`) |
| Título | o resto da linha das tags |
| Link e número do PR | o link (`!41700`). Funciona com Azure DevOps e GitHub |
| Projeto | o link (`Data Lake`) |
| Revisores | as linhas com `@`. O cargo depois do ` - ` fica guardado, mas a agenda mostra só o nome |

- O evento entra no horário em que você subiu o PR (dá para mudar antes de salvar, ou arrastar depois).
- Se o mesmo link já estiver na agenda, o site avisa em vez de duplicar.

## Status (agendas)

Cada status é uma agenda na lateral, que dá para mostrar ou esconder:
**Aguardando revisão** · **Ajustes solicitados** · **Aprovados** · **Reprovados** · **Concluídos**.
Troque o status clicando no evento: o botão **[Aprovar | ⌄]** aprova, e a setinha abre Reprovar,
Solicitar ajustes, Voltar para revisão e Concluir. O que você não pode usar fica apagado. Ao escolher, o card
fecha sozinho. No mesmo card dá para **copiar a mensagem no padrão** (para mandar de novo no Chat), editar,
excluir e abrir o PR.

**Solicitar ajustes** e **Reprovar** abrem uma janela para escrever o que precisa mudar ou o motivo (opcional). O texto
aparece no card até o item ser aprovado, e fica no Histórico.

**Aviso ao autor:** quando alguém devolve um item seu, uma faixa acima da agenda mostra quais precisam de ajustes e quais
foram reprovados nos últimos 14 dias. Clicar abre o item. Eles também contam no número do título da aba.

**Reações:** a carinha no card abre 👍 e 🍅. Quem vê o item pode reagir (menos o papel Somente leitura); clicar de novo
tira a reação, e passar o mouse mostra quem reagiu.

## Atalhos

`T` hoje · `J`/`K` próximo/anterior · `D`/`W`/`M` dia/semana/mês · `/` pesquisar · `Esc` fechar

## Estrutura

```
public/                 site (HTML/CSS/JS puro, sem build)
  index.html            página
  styles.css            estilos
  app.js                tela de login (One Tap), agenda, diálogo de criação, status
  parse.js              leitura da mensagem do Chat, do script SQL e montagem do padrão
  admin.js              painel Configurações
  db.js                 login com Google e leitura/gravação no Supabase
  supabase-config.js    URL e chave pública do Supabase e Client ID do Google
api/
  keepalive.js          ping diário para o Supabase não pausar
supabase/
  schema.sql            tabelas, lista de acesso e permissões (quem entra, vê, edita e aprova)
server.js               servidor estático para rodar localmente
vercel.json             deploy na Vercel e agendamento do ping diário
```

## Autor

Authored by Alan Carvalho · [@vnxcarvalho](https://github.com/vnxcarvalho)
