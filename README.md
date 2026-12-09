# PR Agenda

App desktop (Tauri) com visual de calendário (dia / semana / mês), no estilo do Google Calendar,
onde cada **Pull Request** que você sobe vira um evento na agenda.

- **Login local:** a pessoa entra uma vez (nome e e-mail) e o perfil fica salvo neste computador.
  Só pede de novo depois de clicar no avatar → **Sair**. Os PRs ficam guardados por pessoa (pelo e-mail).
- **Subir PR:** cole a mensagem que você mandou no Google Chat. O app monta o PR no padrão sozinho.
- Fica rodando na **bandeja do sistema**: fechar a janela só a esconde.

## Pré-requisitos

- Node.js 18+
- Rust (stable, toolchain MSVC) — https://rustup.rs
- Visual Studio Build Tools com "Desenvolvimento para desktop com C++"
- WebView2 (já vem no Windows 10/11)

## Comandos

```powershell
npm install
```

```powershell
npm run dev
```

```powershell
npm run build
```

`npm run build` gera o instalador em `src-tauri/target/release/bundle/nsis/`.

Também dá para abrir só a interface no navegador, sem Tauri: `npm run web` → http://localhost:5173
(nesse modo as notificações são do navegador e só funcionam com a aba aberta).

> Se o build falhar com `LNK1104` ("não é possível abrir o arquivo"), o caminho da pasta está longo
> demais. Mova o projeto para um caminho curto ou use `$env:CARGO_TARGET_DIR = "C:\t\pr-agenda"`.

## Rodar e depurar no RustRover

Em modo dev, o app carrega a interface de `http://localhost:5173` (servida por `server.js`).
Assim dá para rodar o binário direto pelo Cargo, com breakpoints no Rust.

1. Abra a **pasta raiz** do projeto. Se o Cargo não for detectado, na janela **Cargo** clique em
   **+** e escolha `src-tauri/Cargo.toml`.
2. Crie uma configuração **Shell Script** (ou **Node.js**) chamada `Servidor UI`:
   comando `node server.js`, diretório de trabalho = raiz do projeto.
3. Crie uma configuração **Cargo** chamada `PR Agenda`:
   comando `run --manifest-path src-tauri/Cargo.toml`.
   Em **Before launch**, adicione *Run Another Configuration → Servidor UI*.
4. Use **Debug** em `PR Agenda`. Breakpoints em `src-tauri/src/main.rs` funcionam normalmente;
   mudanças em `public/` aparecem com `Ctrl+R` na janela do app.

Para inspecionar o JavaScript, clique com o botão direito na janela do app → **Inspecionar**
(DevTools do WebView2, disponível só no build de debug).

## Subir um PR

1. Mande a mensagem do PR no Google Chat, como de costume, e copie essa mensagem.
2. No app, clique em **Subir PR** e cole a mensagem no campo da esquerda. Essa é a única forma de
   adicionar um PR: clicar na agenda não cria nada.
3. Confira os campos que o app preencheu e clique em **Subir PR**.

Formato da mensagem (linhas em branco e ordem das linhas não importam):

```
HiveControl.API
[BE][FEAT] - Saúde em 5 níveis, fechamento de ciclo, governança, alinhamento, motor de cálculo e IA
https://dev.azure.com/AzureDevOps-BNE/Data%20Lake/_git/HiveControl/pullrequest/41700
@Sergio Roberto - Líder Escola de TI - BNE
```

| O app lê | De onde |
|---|---|
| Repositório | a linha sem espaços (ou, se faltar, o nome que está no link) |
| Tags | os `[..]` no começo do título (`BE`, `FEAT`) |
| Título | o resto da linha das tags |
| Link e número do PR | o link (`!41700`). Funciona com Azure DevOps e GitHub |
| Projeto | o link (`Data Lake`) |
| Revisores | as linhas com `@`. O cargo depois do ` - ` fica guardado, mas a agenda mostra só o nome |

- O evento entra no horário em que você subiu o PR (dá para mudar antes de salvar, ou arrastar depois).
- Se o mesmo link já estiver na agenda, o app avisa em vez de duplicar.

## Status (agendas)

Cada status é uma agenda na lateral, que dá para mostrar ou esconder:
**Aguardando revisão** · **Ajustes solicitados** · **Aprovados** · **Concluídos**.
Troque o status clicando no evento e escolhendo nos botões. No mesmo lugar dá para **copiar a
mensagem no padrão** (para mandar de novo no Chat), editar, excluir e abrir o PR.

## Atalhos

`T` hoje · `J`/`K` próximo/anterior · `D`/`W`/`M` dia/semana/mês · `/` pesquisar · `Esc` fechar

## Estrutura

```
public/                 interface (HTML/CSS/JS puro, sem build)
  app.js                login local, agenda, diálogo "Subir PR", status
  parse.js              leitura da mensagem do Chat e montagem do padrão
  platform.js           ponte Tauri ↔ navegador (abrir links, bandeja)
src-tauri/
  src/main.rs           bandeja, fechar-para-bandeja
  tauri.conf.json       janela, CSP, instalador
  capabilities/         permissões dos plugins
server.js               servidor estático para o modo navegador
```
