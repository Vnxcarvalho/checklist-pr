# PR Agenda

App desktop (Tauri) com visual de calendário (dia / semana / mês) onde cada **Pull Request** vira um
evento, com notificações nativas do Windows para PRs **não vistos** e **aprovados**.

- Fica rodando na **bandeja do sistema**: fechar a janela só a esconde.
- Clique no ícone da bandeja para abrir; botão direito: *Abrir*, *Sincronizar agora*, *Sair*.
- A dica do ícone mostra quantos PRs não foram vistos.
- Opção de **iniciar com o Windows**, já minimizado na bandeja.
- O token do GitHub fica no **Gerenciador de Credenciais do Windows** (não em arquivo nem localStorage).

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

## Conectar ao GitHub

1. Crie um token em *GitHub → Settings → Developer settings → Personal access tokens*.
   - Fine-grained: leitura de **Pull requests** e **Metadata** nos repositórios/organização.
   - Classic: escopo `repo`.
2. No app, clique na engrenagem e cole o token. Para GitHub Enterprise, troque a URL da API.
3. (Opcional) Filtro extra, ex.: `org:minha-empresa`.
4. Use **Testar notificação**.

Sem token, o app roda em **modo demonstração** (dados fictícios; a cada sincronização chega um novo
pedido de revisão, para testar as notificações).

## Agendas (categorias)

| Agenda | Busca no GitHub | Horário do evento |
|---|---|---|
| Aguardando minha revisão | `review-requested:<você>` | quando sua revisão foi solicitada |
| Mudanças solicitadas | `author:<você> review:changes_requested` | quando a mudança foi pedida |
| Meus PRs aprovados | `author:<você> review:approved` | quando foi aprovado |
| Meus PRs aguardando revisão | `author:<você> review:required` | quando o PR foi aberto |

- **Não visto** = evento preenchido com bolinha; **visto** = só contorno.
- Vira "visto" ao clicar em **Abrir PR** (abre no navegador padrão) ou **Marcar como visto**.
  Se for re-solicitado ou re-aprovado, volta a ficar não visto e notifica de novo.

## Atalhos

`T` hoje · `J`/`K` próximo/anterior · `D`/`W`/`M` dia/semana/mês · `R` sincronizar · `/` pesquisar · `Esc` fechar

## Estrutura

```
public/                 interface (HTML/CSS/JS puro, sem build)
  app.js                estado, renderização, notificações, polling
  github.js             integração com a API do GitHub
  platform.js           ponte Tauri ↔ navegador (token, notificação, bandeja, autostart)
  demo.js               dados de demonstração
src-tauri/
  src/main.rs           bandeja, fechar-para-bandeja, token no cofre do Windows
  tauri.conf.json       janela, CSP, instalador
  capabilities/         permissões dos plugins
server.js               servidor estático para o modo navegador
```
