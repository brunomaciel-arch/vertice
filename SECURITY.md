# Segurança

O Vértice é um aplicativo offline: não tem servidor, contas nem telemetria, e não abre nenhuma porta de rede.
A única conexão de saída é a consulta às Releases do GitHub do projeto, para avisar de versões novas (desligável).
O que pode vir de fora são **arquivos**: mundos `.zip` que alguém compartilhou e imagens, áudios ou PDFs
importados. Por isso tudo o que vem de fora é tratado como não confiável.

**Atualizações**
- Só a Release publicada (não rascunho, não pré-lançamento) de `brunomaciel-arch/vertice` é considerada, por HTTPS.
- Nada é baixado ou instalado sem o usuário pedir; o instalador baixado é conferido por SHA-512 com o `latest.yml`
  da mesma Release e, se não conferir, é descartado. Versões mais antigas nunca são instaladas por cima.
- O instalador não é assinado digitalmente: a confiança vem da conta do GitHub do projeto. Proteja-a com
  autenticação de dois fatores, porque quem publicar uma Release ali entrega uma atualização a todos.

## Como o app se protege

**Interface isolada**
- Todas as janelas rodam com `contextIsolation`, `sandbox` e sem `nodeIntegration`; a interface só fala com o
  sistema por uma API tipada e limitada (`src/preload`).
- Content-Security-Policy no build: só scripts do próprio app (sem `eval`, sem scripts inline, sem `<object>`).
  O motor de fórmulas e dados é um parser próprio, nunca `eval`/`new Function`.
- As janelas não navegam para fora do app, não abrem pop-ups nem `<webview>`; links externos (`http`, `https`,
  `mailto`) abrem no navegador do sistema.
- Câmera, microfone, localização, notificações, USB etc. são negados; downloads iniciados por páginas são bloqueados.
- Toda chamada ao processo principal confere se veio da página principal do app. A janela dos jogadores só recebe
  cenas: não consegue ler nem alterar arquivos.

**Arquivos e Vault**
- Identificadores de mundos, páginas, fichas e cenas são validados (UUID) antes de virar caminho de arquivo, e todo
  acesso a `assets/` é confinado à pasta do mundo.
- O protocolo interno `vault-asset://` só entrega os tipos de mídia que o app importa, com `nosniff` e uma CSP que
  impede SVGs de rodar scripts.
- "Abrir no programa padrão" só funciona para imagens, áudios, vídeos, PDFs e textos: um mundo recebido de outra
  pessoa nunca consegue executar um programa.
- Vaults recentes só reabrem pastas que você mesmo escolheu antes.

**Importação de `.zip`** (`src/main/safe-unzip.ts`)
- Recusa caminhos absolutos, `..`, letras de unidade e caracteres inválidos (ataque *zip slip*).
- Recusa links simbólicos e entradas especiais, e arquivos com senha.
- Descarta qualquer arquivo que não seja dado do mundo (`.json`, `.md`) ou mídia permitida: executáveis e scripts
  nunca chegam ao disco.
- Limita quantidade de arquivos e tamanho (por arquivo e total, verificado durante a extração) contra *zip bombs*.
- Extrai numa pasta temporária e só move para o Vault depois de validar o `world.json`.

**Executável**
- Fuses do Electron: o executável não pode ser usado como Node.js (`ELECTRON_RUN_AS_NODE`), ignora `NODE_OPTIONS` e
  `--inspect`, e só carrega o app de dentro do seu `app.asar`.
- Nenhuma dependência de terceiros vai como `node_modules` no instalador: tudo é empacotado e conferido no build.

## Limites conhecidos

- O instalador não tem assinatura digital (certificado de código pago), por isso o SmartScreen avisa no primeiro uso.
  Baixe o instalador só da página de Releases oficial deste repositório.
- O Vault é uma pasta comum: quem tem acesso ao seu usuário do Windows (ou à sua nuvem) tem acesso aos seus mundos.
  O app não criptografa os arquivos.
- `npm audit` aponta avisos em ferramentas usadas **só para gerar o instalador** (`electron-builder` e suas
  dependências, como `tar`). Elas não vão para dentro do app instalado.

## Como relatar uma falha

Não abra uma issue pública para falhas de segurança. Use **Security → Report a vulnerability** neste repositório
(relato privado do GitHub) com os passos para reproduzir e, se possível, o arquivo `.zip` ou a imagem que causa o
problema. A resposta vem assim que possível, e a correção sai numa nova versão nas Releases.
