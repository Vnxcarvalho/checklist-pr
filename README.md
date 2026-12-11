# PR Agenda

Site com visual de calendário (dia / semana / mês), no estilo do Google Calendar,
onde cada **Pull Request** que você sobe vira um evento na agenda.

Publicado na Vercel: https://checklistpr.xyz (domínio da Hostinger; `www` redireciona para ele)

- **Login com Google:** os PRs ficam salvos no Supabase (Postgres) e aparecem em qualquer computador.
- **Pull Request:** cole a mensagem que você mandou no Google Chat. O site monta o PR no padrão sozinho.
- **Revisores:** cada `@Nome` da mensagem é ligado à conta de quem já entrou no site. Só esses revisores
  veem o PR junto com o autor, e **só eles podem aprová-lo ou reprová-lo**. O autor nunca aprova nem
  reprova o próprio PR.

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
   - No Supabase, em **Authentication → Sign In / Providers → Google**, ative e cole o Client ID e o Client Secret.
4. **Authentication → URL Configuration:** Site URL = `https://checklistpr.xyz`;
   em Redirect URLs, adicione `https://checklistpr.xyz/**` e também `http://localhost:5173/**`.
5. **Project Settings → API:** copie a URL do projeto e a chave pública (anon / publishable) para
   `public/supabase-config.js`. Nunca use a chave `service_role` / secret no site.

### Pausa do plano gratuito

O plano gratuito do Supabase pausa o projeto depois de 7 dias sem uso. Para isso não acontecer, a Vercel
roda `api/keepalive.js` uma vez por dia (agendamento `supabase-keepalive` no `vercel.json`), que faz uma
consulta leve no banco. A função é privada: só o agendador da Vercel consegue chamá-la.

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
| **Release PRD** | sistema, o que vai para produção, aprovadores | opcional |
| **Requisição DBA** | banco/servidor, o que precisa ser feito, DBA responsável | opcional |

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
Troque o status clicando no evento e escolhendo nos botões. No mesmo lugar dá para **copiar a
mensagem no padrão** (para mandar de novo no Chat), editar, excluir e abrir o PR.

## Atalhos

`T` hoje · `J`/`K` próximo/anterior · `D`/`W`/`M` dia/semana/mês · `/` pesquisar · `Esc` fechar

## Estrutura

```
public/                 site (HTML/CSS/JS puro, sem build)
  index.html            página
  app.js                login local, agenda, diálogo "Subir PR", status
  parse.js              leitura da mensagem do Chat e montagem do padrão
  db.js                 login com Google e leitura/gravação no Supabase
  supabase-config.js    URL e chave pública do projeto Supabase
api/
  keepalive.js          ping diário para o Supabase não pausar
supabase/
  schema.sql            tabelas e permissões (quem vê, edita e aprova)
  styles.css            estilos
server.js               servidor estático para rodar localmente
vercel.json             deploy na Vercel e agendamento do ping diário
```
