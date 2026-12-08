<p align="center">
  <img src="resources/icon.png" width="112" alt="Ícone do Vértice" />
</p>

<h1 align="center">Vértice — Worldbuilding &amp; VTT</h1>

<p align="center">
  Worldbuilding, campanhas de RPG de qualquer sistema e mesa virtual local, num só aplicativo para Windows.<br />
  100% offline: seus mundos ficam numa pasta do seu computador, sem conta e sem nuvem obrigatória.
</p>

---

## O que tem

- **Wiki do mundo**: personagens, locais, facções, itens e conceitos com `@menções`, backlinks, propriedades e relações.
- **Grafo, Genealogia, Cartografia, Cronos e Calendário**: tudo lê as mesmas entidades. Uma relação criada na
  árvore aparece na Wiki e no Grafo; um pino no mapa vira backlink da entidade.
- **Fluxo de Campanha**: canvas infinito de cenas, testes e escolhas, com modo de execução ao vivo.
- **Diário de sessão e Ideias**, com conversão de ideia em página da Wiki ou nó do Fluxo.
- **Fichas agnósticas de sistema**: blocos (atributos, perícias, barras, inventário em grade, cartas, relógios…),
  fórmulas que recalculam sozinhas (`@{Força.mod}`), templates e Bestiário.
- **Rolador de dados**: `4d10kh2`, `6d10>=8`, `3d6!`, `4dF`, com histórico.
- **Mesa virtual (VTT)**: mapas com grade quadrada ou hexagonal, tokens ligados às fichas, névoa de guerra,
  paredes, portas e luz dinâmica, iniciativa, trilha sonora, Teatro da Mente e uma **janela dos jogadores** para a
  TV, o projetor ou para compartilhar na chamada.
- **Backup**: exporte um mundo inteiro em `.zip` e importe em outro computador.

O guia completo, com todos os atalhos, está em [`docs/GUIA-DE-USO.md`](docs/GUIA-DE-USO.md).

## Instalar

1. Baixe `Vertice-Setup-<versão>.exe` na página [**Releases**](../../releases) deste repositório.
2. Abra o instalador. Como o app ainda não tem assinatura digital paga, o Windows SmartScreen pode avisar
   "O Windows protegeu o computador": clique em **Mais informações → Executar assim mesmo**.
3. No primeiro uso, crie um **Vault** (a pasta onde seus mundos ficam) ou abra um existente.

Dica: criar o Vault dentro do OneDrive, Google Drive ou Dropbox sincroniza seus mundos entre computadores.

## Seus dados

- Tudo fica no **Vault** que você escolheu: arquivos JSON e Markdown legíveis, imagens e áudios em `assets/`.
  Nada dos seus mundos é enviado para a internet; o app não tem telemetria nem contas. A única conexão é a
  consulta opcional às Releases do GitHub para avisar de uma versão nova (desligável em Configurações).
- Cada gravação é atômica (arquivo temporário + renomear), então uma queda de energia não corrompe um mundo.
- As preferências do app (tema, Vaults recentes) ficam em `%APPDATA%\Vértice`, nunca dentro do Vault.
- Desinstalar o Vértice não apaga nenhum mundo.

A estrutura das pastas e dos arquivos está em [`docs/FORMATO-DOS-DADOS.md`](docs/FORMATO-DOS-DADOS.md).

## Segurança

O Vértice abre mundos e arquivos que outras pessoas podem ter feito, então trata tudo o que vem de fora como não
confiável: `.zip` importados passam por uma extração própria que recusa caminhos maliciosos, atalhos e arquivos
executáveis, e a interface roda isolada do sistema. Detalhes e como relatar uma falha em [`SECURITY.md`](SECURITY.md).

## Rodar a partir do código-fonte

Pré-requisito: [Node.js](https://nodejs.org) 22.12 ou mais novo (LTS). Confira com `node -v`.

```powershell
git clone <url-deste-repositório> vertice
cd vertice
npm install
npm run dev
```

Se o PowerShell disser que a execução de scripts está desabilitada, rode uma vez
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (ou use `npm.cmd` no lugar de `npm`).

O `npm install` também baixa o Electron (cerca de 100 MB) na primeira vez.

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Abre o app em modo de desenvolvimento (recarrega ao salvar) |
| `npm run typecheck` | Confere os tipos TypeScript |
| `npm run build` | Gera o app compilado em `out/` |
| `npm run package:win` | Gera o instalador do Windows em `dist/` |

### Gerar o instalador

- Na primeira vez, o `electron-builder` extrai uma ferramenta que contém links simbólicos. Ative o
  **Modo de Desenvolvedor** do Windows (Configurações → Sistema → Para desenvolvedores) ou rode o PowerShell como
  Administrador uma vez. Se uma tentativa já falhou, apague `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign` antes.
- Ao publicar uma tag `v*` no GitHub (ex.: `v1.0.0`), o workflow [`release.yml`](.github/workflows/release.yml)
  gera o instalador num Windows do próprio GitHub e o anexa a um rascunho de Release.

### Como o projeto é organizado

```
src/main       processo principal (Electron): arquivos do Vault, backup, janelas, segurança
src/preload    ponte tipada entre a interface e o processo principal (contextBridge)
src/renderer   interface (React + Tailwind + Zustand)
src/shared     tipos e modelos usados pelos dois lados
resources      ícone do app
docs           guia de uso, formato dos dados e regras de propagação
```

Todas as bibliotecas são embutidas pelo `electron-vite` em `out/`, por isso ficam em `devDependencies` e o
instalador não leva `node_modules`.

## Licença

Defina aqui a licença do projeto (veja [choosealicense.com](https://choosealicense.com)). Enquanto não houver um
arquivo `LICENSE`, todos os direitos ficam reservados ao autor.

---

<p align="center">Feito por Bruno "Peregrino" Maciel · SDG</p>
