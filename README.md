# PR Agenda

Site com visual de calendário (dia / semana / mês), no estilo do Google Calendar,
onde cada **Pull Request** que você sobe vira um evento na agenda.

Publicado na Vercel: https://pr-agenda-alan-carvalhos-projects-08d05c62.vercel.app

- **Login local:** a pessoa entra uma vez (nome e e-mail) e o perfil fica salvo neste navegador
  (localStorage). Só pede de novo depois de clicar no avatar → **Sair**. Os PRs ficam guardados por
  pessoa (pelo e-mail), no navegador em que foram criados.
- **Subir PR:** cole a mensagem que você mandou no Google Chat. O site monta o PR no padrão sozinho.

## Rodar localmente

Precisa só do Node.js 18+ (sem dependências):

```powershell
npm run dev
```

Abre em http://localhost:5173.

## Deploy

Cada push na `main` publica automaticamente na Vercel. O `vercel.json` serve a pasta `public/`
como site estático, sem etapa de build.

## Subir um PR

1. Mande a mensagem do PR no Google Chat, como de costume, e copie essa mensagem.
2. No site, clique em **Subir PR** e cole a mensagem no campo da esquerda. Essa é a única forma de
   adicionar um PR: clicar na agenda não cria nada.
3. Confira os campos que o site preencheu e clique em **Subir PR**.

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
**Aguardando revisão** · **Ajustes solicitados** · **Aprovados** · **Concluídos**.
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
  styles.css            estilos
server.js               servidor estático para rodar localmente
vercel.json             configuração do deploy na Vercel
```
