# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/); versões seguem
[SemVer](https://semver.org/lang/pt-BR/).

## [1.5.2] — 2026-12-08

### Mesa virtual
- **Painel do Fluxo** (botão **Fluxo** ou `Shift` + `F`): o Fluxo de Campanha flutuando por cima da mesa, para
  conduzir a sessão sem sair do mapa. Mesmo fluxo da tela Fluxo de Campanha, com detalhes da cena, Modo execução,
  "Ativar no VTT" e "ir para a cena atual". Arrasta pela barra, redimensiona pelo canto, recolhe e lembra onde
  estava; as teclas dentro dele são do fluxo e a câmera dele não muda a da tela do Fluxo.

### Corrigido
- **Sons**: a lista de áudios podia aparecer vazia (e o próximo áudio adicionado substituía a lista salva, deixando os
  arquivos em Arquivos e fazendo o aviso de nome repetido aparecer ao adicioná-los de novo). A lista agora sempre é
  lida do mundo antes de ser salva, é recarregada quando o mundo é reaberto, e um arquivo que não pôde ser lido
  (antivírus, sincronização) gera um aviso em vez de parecer uma lista vazia.
- **Sons**: adicionar um áudio que já está na lista não cria outra faixa; escolher um arquivo que já está nos
  Arquivos do mundo usa esse arquivo, sem cópia nem pergunta de duplicata.
- **Sons**: "Áudios que já estão em Arquivos" lista os áudios do mundo que não estão na trilha, para trazê-los de
  volta com um clique (útil para recuperar uma lista perdida).

## [1.5.1] — 2026-12-08

### Mesa virtual
- O cartão de configuração abre **só com o botão direito** sobre token, objeto, porta, parede, luz, área de efeito,
  risco ou área de névoa (ferramenta Névoa). O clique esquerdo apenas seleciona e arrasta. O cartão fecha com
  `Esc`, com o X ou clicando em qualquer lugar fora dele; a seleção continua (um segundo `Esc` a limpa).
- Arrastar o próprio item do cartão aberto (token, objeto, luz, área de efeito, risco, parede, ou a alça de mira
  da área) não fecha o cartão: ele some durante o arrasto e volta ao soltar, já na nova posição.

## [1.5.0] — 2026-12-08

### Atualizações automáticas
- O Vértice instalado procura a última Release publicada no GitHub ao abrir (opcional) e em "Configurações →
  Atualizações": mostra as novidades, baixa com barra de progresso, confere o SHA-512 e instala reiniciando
  (ou ao fechar). Nada é baixado ou instalado sem o usuário pedir.
- O build passa a gerar `latest.yml` e o `.blockmap`, e o GitHub Actions os anexa à Release junto com o instalador.

### Desempenho da Mesa virtual
- Escuridão, luz colorida e névoa são pintadas uma vez no espaço do mapa e só acompanham a câmera: arrastar e dar
  zoom não redesenham mais nada (≈ 15× menos processamento no mestre e até 60× na janela dos jogadores).
- Cada luz guarda sua área iluminada: mover um token sem luz não recalcula nenhuma; mover uma porta ou parede só
  recalcula as luzes ao alcance dela; uma tocha carregada repinta só o quadrado em volta dela.
- O pincel de névoa pinta apenas o trecho novo; os jogadores recebem a área nova por cima, sem repintar as outras.
- A janela dos jogadores reaproveita tudo o que não mudou a cada atualização (tokens, paredes, luzes, marcações,
  desenhos e áreas de névoa um a um).
- Paredes, portas, luzes, marcações e desenhos não são mais redesenhados quando a câmera se move ou um token é
  arrastado; o cálculo de visibilidade foi reescrito (resultado idêntico, conferido em 300 casos).
- Fora do mapa, a escuridão e a névoa usam uma moldura leve em vez de um contorno gigante.

## [1.4.0] — 2026-12-08

### Mesa virtual — Teatro da Mente
- **Enquadrar o cenário**: arrastar move e a roda do mouse aproxima; os jogadores veem o mesmo recorte. Opções
  "Preencher a tela" / "Imagem inteira" e "Reenquadrar".
- **Quadros**: uma cena de Teatro pode ter vários quadros (cenário, retratos e legenda próprios), com criar,
  renomear, reordenar, duplicar e excluir. Cenas antigas viram o "Quadro 1".
- **Retratos ocultos**: o retrato fica no palco para o mestre e some para os jogadores até ser revelado.

### Janela dos jogadores
- Com "Seguir minha tela" (antes "Seguir minha câmera") desligado, os jogadores **não mudam** quando o mestre abre
  outra cena, troca entre Tático e Teatro ou muda de quadro: só com **"Mostrar aos jogadores"** (barra e
  "Cena → Visão dos jogadores", que mostra o que eles estão vendo). A cena com os jogadores fica marcada na lista.
  Pings, réguas e traçados só chegam a eles quando o mestre está na mesma cena. Ligado, eles acompanham tudo.

### Arquivos
- **Arquivo com o mesmo nome**: toda importação avisa e deixa escolher entre manter os dois ou ficar só com o
  original (que passa a ser usado). Arquivos novos mantêm o nome original.
- **Mover arquivos entre pastas**: botão "Mover para outra pasta…" e arrastar para pastas/caminho; todas as
  referências do mundo são atualizadas.

## [1.3.0] — 2026-12-07

### Mesa virtual
- **Configurações de Mesa** (`C`): perfis de Mesa por mundo, com Referência (Condições, Alcance em células, Dano com
  rolagem, Regras/Notas) e Trackers (contadores e contagens regressivas, cada um podendo aparecer para os
  jogadores). Perfis podem ser criados, renomeados, duplicados, exportados/importados em `.json` e excluídos.
- **Condições agora são do VTT**: o painel do token usa as condições do perfil ativo, com ícone no token (mestre e
  jogadores). Tokens ligados guardam as condições por personagem (valem em todas as cenas); cópias próprias, na
  cena. Alcance "Mostrar no token" cria uma emanação oculta do tamanho certo.
- **Cartões no mapa**: tudo o que se clica no mapa (tokens, objetos, paredes, portas, luzes, áreas de efeito,
  riscos, névoa, seleção múltipla) abre um cartão de configuração ao lado, que segue a câmera, evita cobrir o item
  e some durante o arraste. A aba "Seleção" saiu do painel direito, que ficou mais estreito (Cena, Iniciativa, Sons).
- **Alcances no token**: o cartão do token lista os alcances do perfil; cada um liga/desliga uma emanação com o nome
  do alcance, só para o mestre ou também para os jogadores.
- **Ordem do perfil**: itens da Referência e contadores mudam de posição arrastando a alça (ou com ↑ ↓), na hora.
- **Limpar a tela**: `]` esconde o painel lateral direito e `[` a lista de cenas (também por botões). A escolha fica
  lembrada neste computador.
- Correção: tokens podiam parar de encaixar na grade depois de um `Alt` perdido (ex.: `Alt+Tab` para a janela dos
  jogadores); o estado do `Alt` agora vem do próprio movimento do mouse.

### Fichas
- O bloco **Condições** saiu das fichas e dos modelos. Fichas antigas mostram o bloco só para consulta; na primeira
  abertura do mundo, os nomes e as condições ativas dos personagens ligados passam para as Configurações de Mesa.

## [1.2.1] — 2026-12-05

### Mesa virtual
- Áreas de efeito começam no **centro da célula** também na grade quadrada (antes caíam nos cantos); ao mover uma
  área ela volta ao centro da célula (`Alt` deixa livre).
- Áreas de efeito começam com **1 célula** (ex.: 1,5 m) ao clicar ou arrastar, em vez de 3 ou 6 m.

## [1.2.0] — 2026-12-05

### Mesa virtual
- **Áreas de efeito** (`A`): Cone, Círculo de estouro, Emanação e Linha. Criadas com um clique (tamanho padrão) ou
  arrastando para mirar e dimensionar; selecionáveis, móveis, com ponto de mira, ocultáveis (`H`) e excluíveis.
  A Emanação pode acompanhar um token (contada a partir da borda dele). O painel mostra o tamanho em células e na
  unidade da grade.
- **Ping animado**: o marcador cai, quica e solta ondas que se expandem (também com os efeitos de animação do
  Windows desligados).
- **Traçado** (`T`): rastro de luz que segue o mouse enquanto o botão está pressionado e some sozinho; cor e
  espessura ajustáveis; aparece ao vivo na janela dos jogadores e não é salvo.
- **Risco** (`R`): desenho à mão livre que fica no mapa, com cor e espessura ajustáveis; selecione com `V` para
  excluir, ocultar ou mudar a cor.
- **Objetos no chão**: botão "Objeto" cria um token simples (arma caída, baú, chave…) com 13 ícones ou uma imagem;
  sem barras nem ficha.

### Geral
- **Escolher imagem** em todo o app: além de enviar do computador, dá para reaproveitar qualquer imagem que já está
  nos Arquivos do mundo (avatar, capa do mundo, mapas, retrato da ficha, Fluxo, editor de texto, Teatro e objetos).

## [1.1.0] — 2026-12-04

### Geral
- `Ctrl+\` recolhe e expande o menu lateral (e o comando correspondente no `Ctrl+K`).

### Mesa virtual
- Luzes com **cor real**: a área iluminada ganha o tom da luz, para o mestre e para os jogadores; intensidade ajustável
  e seletor de qualquer cor.
- **Régua com vários pontos**: cada clique marca um ponto e o total soma todos os trechos; dois cliques, botão direito
  ou Enter terminam; Backspace desfaz o último ponto. Arrastar continua medindo de A a B.
- **Régua inteligente**: arrastar um token mostra a distância percorrida (pode ser desligada na barra).
- **Áreas de névoa selecionáveis**: um clique com a ferramenta Névoa seleciona a área; dá para revelar, esconder ou excluir.
- **Trilha sonora**: barra de progresso com tempo atual e duração (clique/arraste para pular), pausar e continuar do mesmo
  ponto, botão de parar e indicação de carregamento. O botão sempre mostra o estado real do áudio.
- Áudios e vídeos agora são servidos com suporte a intervalos (HTTP Range): pular para qualquer ponto funciona e
  arquivos longos começam mais rápido.

## [1.0.1] — 2026-12-03

### Fluxo de Campanha
- Linhas em branco (vários Enter) não aparecem mais como "&nbsp;" nos cartões; `&`, `<` e `>` também aparecem certos.
- Checklists de cenas e testes podem ser marcados direto no cartão, no canvas.
- Conexões com quatro estilos (curva suave, ortogonal, reta, em degraus) e caminho ajustável: arraste o ponto no meio
  da conexão selecionada; dois cliques voltam ao automático. Vale também para várias conexões selecionadas.
- Alinhar nós selecionados (esquerda, centro, direita, topo, meio, base) e distribuir com espaços iguais.
- Notas acopladas podem ser reordenadas (arrastar, ↑ ↓) e passadas de cima para baixo da cena e vice-versa.
- Adicionar, editar ou mover uma nota acima da cena não desloca mais o cartão: o título fica no mesmo lugar.

## [1.0.0] — 2026-12-03

Primeira versão oficial, com o nome **Vértice — Worldbuilding & VTT**.

### Módulos
- Wiki de entidades com `@menções`, backlinks, propriedades, relações e enquadramento de imagens.
- Diário de sessão e Ideias (com conversão em página da Wiki ou nó do Fluxo).
- Fluxo de Campanha: canvas de cenas, testes e escolhas com modo de execução ao vivo.
- Grafo, Genealogia, Cartografia (pinos, regiões, rotas, escala), Cronos e Calendário fictício (luas, estações,
  feriados; mês e ano escolhidos direto no topo).
- Fichas agnósticas de sistema com fórmulas, templates e Bestiário; Rolador de dados com notação completa.
- Mesa virtual: grade quadrada/hexagonal, tokens ligados às fichas, névoa, paredes, portas, luz dinâmica (luzes
  fixáveis em tokens), seleção por caixa, iniciativa, trilha sonora, Teatro da Mente e janela dos jogadores.
- Backup: exportar e importar mundos em `.zip`; uso de disco e arquivos órfãos.

### Segurança
- Electron 45, sandbox em todas as janelas, CSP, bloqueio de navegação/pop-ups/permissões e validação da origem do IPC.
- Importação de `.zip` própria e segura (sem *zip slip*, links simbólicos, executáveis ou *zip bombs*).
- Fuses do Electron e instalador sem `node_modules`.

### Mudanças para quem usava a versão de testes ("SDG WorldForge")
- O app agora se chama **Vértice**. As preferências (tema e Vaults recentes) são copiadas sozinhas na primeira
  abertura; os mundos continuam no mesmo Vault. Desinstale o "SDG WorldForge" antigo pelo Painel de Controle.
