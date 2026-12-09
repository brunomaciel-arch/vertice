# Guia de uso do Vértice

Tudo no Vértice parte das **entidades da Wiki**: fichas, tokens, pinos, eventos e árvores apenas apontam para elas.
Mudou o nome ou a imagem de alguém? Muda em todo lugar. As regras completas estão em
[`REGRAS-DE-PROPAGACAO.md`](REGRAS-DE-PROPAGACAO.md).

## Atalhos gerais

- `Ctrl+K`: busca global (entidades, apelidos, tags, diário, ideias e texto dentro das páginas)
- `Ctrl+S`: grava agora tudo o que estiver pendente (o salvamento automático acontece em cerca de 1 s)
- `@` no editor: menciona uma entidade
- `Ctrl+\`: recolhe/expande o menu lateral (também pelo `Ctrl+K`)
- Botão direito em qualquer lista lateral (Wiki, Ideias, Diário, Fluxos e pastas, Genealogia, Cartografia, Fichas,
  templates e Bestiário): Abrir, Renomear, Duplicar, Excluir e as ações próprias de cada item. O menu "⋯" mostra as
  mesmas ações.
- Itens excluídos vão para a lixeira do sistema (ou para `.trash/` dentro do mundo, se não houver lixeira).
- O app não tem barra de menu: `Alt` fica livre para `Alt` + clique (ping na mesa) e `Alt+Tab`.

## Wiki, Diário e Ideias

- Menções ficam como `[@Nome](entity:<id>)` e callouts como `> [!warning]`, compatíveis com o Obsidian.
- Imagens coladas ou arrastadas vão para `assets/` e são citadas por caminho relativo.
- **Arquivos com o mesmo nome**: ao importar qualquer arquivo (tela Arquivos, "Enviar do computador…", áudios,
  mapas), se os Arquivos já têm um com esse nome em qualquer pasta, o Vértice pergunta: **Manter os dois** (o novo
  entra como `nome-2.png`) ou **Ficar só com o original** (o novo não é copiado e o original é usado no lugar).
  O aviso diz onde está o original e se o conteúdo é idêntico. Com vários arquivos, "Fazer o mesmo para os próximos"
  responde o resto. Arquivos novos mantêm o nome original (sem o código aleatório das versões antigas).
- **Mover arquivos**: na tela Arquivos, selecione um arquivo → "Mover para outra pasta…", ou arraste o cartão para
  uma pasta ou para o caminho no topo. Tudo o que usa o arquivo (páginas, fichas, avatares, cenas, sons, Fluxo,
  capa) passa a apontar para o novo lugar. Se a pasta de destino já tem um arquivo com o mesmo nome, ele pergunta:
  manter os dois ou não mover.
- **Escolher imagem**: todo lugar que aceita imagem (avatar, capa do mundo, mapa, retrato da ficha, nó Imagem do
  Fluxo, imagem no texto, cenário do Teatro, token de objeto) abre o mesmo seletor: "Enviar do computador…" importa um
  arquivo novo, ou clique numa imagem que já está nos **Arquivos** do mundo (com busca) para reaproveitá-la.
- **Enquadramento de imagens**: avatar das entidades (menu da imagem na Wiki → "Ajustar enquadramento…"), capa do
  mundo ("Editar detalhes" → "Ajustar enquadramento") e imagens do Fluxo (inspetor → "Ajustar enquadramento").
  O ajuste vale em todo lugar onde a imagem aparece. A imagem original nunca é alterada: só o recorte fica salvo.

## Fluxo de Campanha

- Imagens coladas ou arrastadas no canvas vão para `assets/images/` e o fluxo guarda só o caminho.
- O texto dos nós entra no índice de backlinks e na busca do Ctrl+K.
- **Checklists** (`[ ]` no começo da linha) podem ser marcados direto no cartão da cena, do teste ou da nota; o
  editor do inspetor acompanha.
- **Notas acopladas**: no inspetor, arraste pela alça ⋮⋮ para reordenar (inclusive entre "acima" e "abaixo" da cena)
  ou use ↑ ↓ e ⇅. Ao adicionar, editar ou mover notas de cima, o cartão cresce para cima e o título da cena fica
  parado no lugar.
- **Conexões**: quatro estilos de linha (curva suave, ortogonal, reta, em degraus). Com a conexão selecionada, arraste
  o ponto no meio da linha para ajustar o caminho; dois cliques no ponto voltam ao caminho automático. Selecionando
  várias conexões, o estilo vale para todas. "Organizar" refaz os caminhos.
- **Alinhar e distribuir**: com 2 ou mais nós selecionados, o inspetor alinha à esquerda, ao centro ou à direita (mesma
  coluna) e pelo topo, meio ou base (mesma linha). Com 3 ou mais, "Distribuir" deixa o mesmo espaço entre eles.

### Atalhos do canvas

- Duplo clique no fundo: nova cena
- `Delete` / `Backspace`: exclui o que estiver selecionado
- `Ctrl+Z` / `Ctrl+Shift+Z` (ou `Ctrl+Y`): desfazer / refazer
- `Ctrl+V` com uma imagem copiada: vira um nó Imagem
- `Shift` + clique ou `Shift` + arrastar no fundo: seleciona vários nós e conexões
- `Esc`: fecha o painel de referência de uma entidade
- Seta no cabeçalho do Teste (ou "Saídas Sucesso e Falha" no inspetor): põe as saídas para baixo ou para a direita; as conexões do teste se reajustam sozinhas
- O Teste tem três pontos de entrada: em cima, à esquerda e no lado livre (direita quando as saídas estão embaixo, embaixo quando estão à direita). Ao virar as saídas, a conexão que estava no lado ocupado passa para o lado que ficou livre

## Atlas do mundo: Grafo, Genealogia, Cartografia, Cronos e Calendário

- **Genealogia**: os vínculos são as relações de família das próprias entidades ("pai de", "mãe de", "filho(a) de",
  "cônjuge de", "irmão(ã) de", "aliado de"…). Arrastar de um cartão até outro grava a relação na ficha; remover um
  vínculo na árvore apaga a relação. Por isso a mesma família aparece na Wiki, nos Backlinks e no Grafo.
  "Organizar" monta as gerações sozinho, com casais lado a lado.
- **Grafo**: cor = tipo da entidade (ou a cor dela), tamanho = número de conexões, linha cheia = relação (cor da
  categoria), linha tracejada = menção `@`. "Pontas soltas" são entidades sem nenhuma relação nem menção; aparecem
  com anel amarelo tracejado e na lista à direita.
- **Cartografia**: imagens de até 150 MB. A régua e as rotas mostram distância real depois de "Escala" (trace uma
  distância conhecida e informe quanto ela vale). Regiões mostram a área.
- **Cronos ↔ Calendário**: o Cronos usa o calendário do mundo; eventos aparecem nos dias do Calendário, e a data atual
  da campanha vira a linha "HOJE" no Cronos.
- **Calendário**: o mês e o ano do topo são editáveis: escolha o mês na lista e digite o ano (ex.: 2097) para ir
  direto a ele; `↑`/`↓` no campo do ano mudam de um em um.
- Eventos, mapas e árvores entram nos Backlinks da entidade e na busca do `Ctrl+K`.

### Atalhos da Cartografia

- `V` selecionar/mover · `P` pino · `R` região · `T` rota · `M` régua
- Clique para pôr pontos; `Enter` ou duplo clique conclui a região/rota; `Backspace` desfaz o último ponto
- Roda do mouse: zoom · Espaço + arrastar (ou botão do meio): mover o mapa
- `Delete`: apaga o pino/região/rota selecionado · `Ctrl+Z` / `Ctrl+Y`: desfazer / refazer · `Esc`: cancela

### Atalhos do Cronos e da Genealogia

- Cronos: `Ctrl` + roda = zoom, `Shift` + roda = andar no tempo, duplo clique numa trilha = novo evento naquela data,
  arrastar um evento muda a data
- Genealogia: duplo clique no cartão abre a ficha ao lado; `Delete` tira o personagem da árvore (a entidade continua);
  com um vínculo selecionado, `Delete` remove a relação

## Fichas, Bestiário e Rolador

- **Modos Jogar e Editar**: em Jogar você clica para rolar, gasta recursos e move itens. Em Editar
  você adiciona, reordena (arrastando pela alça ⠿) e configura blocos, e escolhe 1, 2 ou 3 colunas por ficha e por bloco.
- **Blocos**: Atributos, Perícias (soma, parada de dados ou role abaixo), Barras de recurso (com barra invertida para
  Estresse/Corrupção), Valores e fórmulas, Ações e ataques, Contadores e relógios, Inventário em lista (com
  carga), Inventário em grade 2D, Cartas de habilidade, Tags com grau, Texto livre (com @menções) e Retrato.
- **Condições** não ficam mais nas fichas: elas são da Mesa virtual (veja "Configurações de Mesa"). Fichas antigas
  mostram o bloco Condições só para consulta, com um aviso; os nomes dele foram copiados para o perfil de Mesa na
  primeira vez que o mundo abriu com a versão 1.3, e pode excluir o bloco no modo Editar.
- **Fórmulas**: `@{Força}`, `@{Força.mod}`, `@{PV.max}`, `@{Tag}`, `@{Inventário.total}`, com `+ − × ÷ ^ ( )` e
  `floor, ceil, round, min, max, abs, clamp, if`. Tudo recalcula sozinho; referência circular e nome desconhecido
  aparecem em vermelho com a explicação. O motor é um parser próprio: nunca usa `eval`.
- **Templates**: "Salvar como template" em qualquer ficha. Eles aparecem em "Ponto de partida" ao criar fichas e criaturas.
- **Bestiário**: criaturas com página na Wiki e ficha jogável. "Duplicar (variante)" cria versões. Criaturas da Wiki
  sem ficha aparecem na lista com o botão "Criar ficha".
- **Painel lateral**: em qualquer lugar onde uma entidade abre ao lado (Fluxo, Mapa, Cronos, Grafo, Genealogia), quem
  tem ficha ganha a aba **Ficha**, jogável ali mesmo.

- **Retrato**: no modo Editar, arraste a imagem para escolher o enquadramento e use o zoom (ou a roda do mouse);
  formatos Quadrado, Vertical e Horizontal; "Centralizar" volta ao padrão.
- **Enquadramento em todas as imagens**: avatar das entidades (menu da imagem na Wiki → "Ajustar enquadramento…"),
  capa do mundo ("Editar detalhes" → "Ajustar enquadramento") e imagens do Fluxo (inspetor → "Ajustar enquadramento").
  O ajuste vale em todo lugar onde a imagem aparece (listas, cartões, painel lateral, árvore). Trocar a imagem volta
  ao centro. A imagem original nunca é alterada: só o recorte (zoom e posição) fica salvo.
- **Rolagens da ficha**: "Limpar" no painel apaga só as rolagens daquela ficha; "Limpar" no Rolador apaga todas.

### Notação do rolador

| Exemplo | O que faz |
| --- | --- |
| `2d6 + @{Força.mod}` | Soma com valores da ficha escolhida |
| `4d10kh2` / `2d20kl1` | Mantém os 2 maiores / o menor |
| `4d6dl1` | Descarta o menor |
| `6d10>=8` | Parada: conta os dados com 8 ou mais |
| `@{Agilidade}d6>=5` | A quantidade de dados vem da ficha |
| `3d6!` | Dados explodem no valor máximo |
| `4dF` / `d%` | Dados Fudge / d100 |

## Mesa virtual e janela dos jogadores

- **Janela dos jogadores**: o botão "Janela dos jogadores" abre uma segunda janela limpa (sem painéis do mestre).
  Arraste para a TV / projetor ou compartilhe no Discord; `F11` ou dois cliques deixam em tela cheia.
  Ela recebe tudo por IPC: mapa, tokens visíveis, névoa, luz, régua, pings, áreas de efeito, riscos, traçados,
  iniciativa e o palco do Teatro.
  "Seguir minha tela" faz os jogadores acompanharem tudo o que você abre: cena, modo (Tático/Teatro), quadro e
  câmera. Desligado, eles ficam no que você mostrou por último e você pode abrir outras cenas, trocar de modo ou de
  quadro e preparar tudo em paz; para mudar a tela deles use **"Mostrar aos jogadores"** (na barra, quando o que
  está aberto é diferente, e em "Cena → Visão dos jogadores", que diz o que eles estão vendo). A cena que está com
  eles tem o ícone de tela na lista de cenas. Pings, réguas e traçados só vão para eles quando você está na mesma
  cena. "Fixar minha visão atual" (`Espaço`) fixa o enquadramento e mostra a cena. "Tela preta" escurece a tela deles.
- **Tokens**: arraste qualquer entidade da lista à esquerda para o mapa. Personagens ficam **ligados à ficha**
  (PV mudado na mesa muda a ficha, e vice-versa; as condições acompanham o personagem em todas as cenas).
  Criaturas entram como **cópia própria** (cada lobo com seus PV e suas condições). Dá para trocar no cartão do token. `H` oculta dos jogadores; dois cliques abrem a ficha ao lado.
- **Grade**: quadrada, hexagonal ou nenhuma; tamanho, deslocamento, unidade por célula e "Calibrar pela imagem"
  (arraste um retângulo sobre uma célula desenhada no mapa).
- **Névoa de guerra**: pincel ou retângulo, revelar ou esconder; "Cobrir tudo" / "Revelar tudo". O mestre vê a
  névoa translúcida; os jogadores veem preto. Com a ferramenta `F`, **arrastar pinta** e **um clique sem arrastar
  seleciona** a área já pintada naquele ponto: o cartão da área troca entre Revelar e Esconder, e `Delete` ou "Excluir área"
  apaga. `Shift` + clique seleciona várias áreas.
- **Paredes e luz**: `W` desenha paredes encadeadas (Enter ou botão direito termina), `D` cria portas, `L` põe luzes.
  Com a iluminação dinâmica ligada, só o que a luz alcança aparece; paredes e portas fechadas bloqueiam.
  Portas: um clique seleciona (o cartão tem "Aberta" e "Excluir porta"); dois cliques abrem/fecham.
  Luzes podem ser fixadas a um token (cartão da luz → "Fixar a um token", cartão do token → "Luz do token", ou
  clique num token com a ferramenta `L`): acompanham o token e somem para os jogadores se ele estiver oculto.
  A **cor** da luz tinge de verdade o que ela ilumina (nas duas janelas); "Cor" regula a intensidade do tom
  (0% = luz branca) e o círculo tracejado abre um seletor para qualquer cor.
- **Régua** (`M`): arraste para medir de A a B, ou **clique** para começar e vá clicando: cada clique marca um ponto
  e a distância total soma todos os trechos (o rótulo mostra o total e o trecho atual). Dois cliques, botão direito ou
  `Enter` terminam; `Backspace` desfaz o último ponto; `Esc` apaga. Os jogadores veem a régua.
- **Régua inteligente** (botão da régua com um ponto, ao lado de Desfazer): ao arrastar um token, mostra a distância
  percorrida até onde ele vai parar, também para os jogadores (menos tokens ocultos).
- **Áreas de efeito** (`A`): Cone, Círculo de estouro, Emanação e Linha. Escolha a forma e a cor na barra que
  aparece sobre o mapa; **clique** cria com 1 célula ou **arraste** do ponto de origem para mirar e
  dimensionar. A origem fica sempre no centro do quadrado ou do hexágono clicado (sem grade, no ponto exato), e
  ao soltar uma área arrastada ela volta ao centro da célula (`Alt` deixa livre) (o tamanho anda em células inteiras; `Alt` libera quartos de célula; `Shift` trava o ângulo em 15°).
  A Emanação começada em cima de um token conta a partir da borda dele e **acompanha o token**. Com `V`, clique na
  área para selecioná-la: arraste para mover, arraste o ponto branco para mirar/redimensionar, e o cartão ajusta
  forma, tamanho (com a medida em metros/pés), abertura do cone, largura da linha, direção, cor e "Oculta dos
  jogadores" (`H`). `Delete` exclui.
- **Ping** (`P` ou `Alt` + clique): um marcador que cai, quica e solta ondas na cor escolhida, nas duas janelas.
- **Traçado** (`T`): segure o clique e mova; um rastro de luz segue o mouse e some sozinho em menos de um segundo.
  Os jogadores veem ao vivo. Cor e espessura na barra sobre o mapa. Não fica salvo.
- **Risco** (`R`): desenho à mão livre que fica no mapa, com cor e espessura ajustáveis. Para apagar, selecione-o com
  `V` (clique em cima do traço ou caixa de seleção) e aperte `Delete`; o cartão também troca cor, espessura e
  "Oculto dos jogadores".
- **Objetos no chão**: o botão "Objeto" (acima da lista de entidades) põe um token pequeno no centro da sua visão,
  com o ícone de uma espada. No cartão dá para trocar o ícone (machado, arco, arma de fogo, escudo, poção, chave,
  baú, moedas, pergaminho, gema, restos, objeto), usar uma imagem (do computador ou dos Arquivos) e renomear
  (ex.: "Espada do capitão"). Objetos não têm barras nem ficha; `H` oculta.
- **Configurações de Mesa** (`C` ou o botão na barra): painel por cima do mapa com **perfis de Mesa**, um por
  sistema ou campanha (Renomear, Novo, Duplicar, Exportar/Importar `.json` para levar a outro mundo, Excluir).
  - **Referência**: busca e filtros Tudo / Condição / Alcance / Dano / Regra-nota. Clique num item para ver tudo;
    "Adicionar" e "Editar" mudam tipo, ícone (um emoji; `Win` + `.` abre o seletor do Windows), nome e descrição.
    Condições com um token selecionado têm "Aplicar ao token"; alcances (em células, com a medida na unidade da
    grade) têm "Mostrar no token", que cria uma emanação oculta em volta dele; dano tem "Rolar".
  - **Trackers**: contadores (Medo, Ameaça… com − e +) e contagens regressivas (começam num número e descem até
    zero, com barrinhas). O olho mostra o contador na janela dos jogadores, no canto superior esquerdo.
  - **Ordem**: arraste um item pela alça ⠿ (ou foque a alça e use ↑ ↓) para mudar a posição; vale na hora em
    todo lugar (lista, cartão do token). Contadores também se reordenam assim.
  - **Condições nos tokens**: o cartão do token lista as condições do perfil ativo; o ícone aparece no token nas
    duas janelas. "Nova condição" no cartão do token já cria no perfil. Renomear uma condição renomeia nos tokens
    da cena aberta; condições que não estão no perfil ativo aparecem tracejadas e um clique as tira.
- **Cartão de configuração**: o **botão direito** em qualquer coisa no mapa (token, objeto, parede, porta, luz, área
  de efeito, risco ou, com a ferramenta Névoa, uma área de névoa) abre um cartão ao lado dela, como no PresenceVTT.
  O clique esquerdo só seleciona e arrasta, sem abrir nada. Botão direito num item de uma seleção de vários abre o
  cartão da seleção inteira. Ele segue a câmera e troca de lado perto das bordas. Arrastar o próprio item (ou a alça
  de mira da área) esconde o cartão durante o arrasto e ele volta ao soltar. Fecha com `Esc`, com o X ou com um
  clique em qualquer outro lugar fora dele (o item continua selecionado; um segundo `Esc` limpa a seleção). Enquanto você desenha paredes ou mede com a régua, o botão direito continua terminando o traço.
  O cartão do token tem nome, cor, oculto, remover, tamanho, ficha, iniciativa, vínculo, barras, condições,
  **alcances** do perfil (cada um liga/desliga uma emanação com o nome do alcance em volta do token; "Só você vê" /
  "Jogadores veem" troca a visibilidade de todos) e luz do token.
- **Limpar a tela**: o painel lateral direito agora tem só Cena, Iniciativa e Sons, mais estreito. `]` (ou o botão
  no canto direito da barra) o esconde e `[` esconde a lista de cenas. `Ctrl+\` recolhe o menu principal.
- **Teatro da Mente**: cenário + retratos (arraste entidades para o palco; clique para destacar quem fala) + legenda.
  - **Quadros**: uma cena de Teatro pode ter vários quadros (taverna, porão, telhado…), cada um com cenário,
    enquadramento, retratos e legenda próprios. "Novo", renomear (lápis ou dois cliques), subir, duplicar e excluir
    ficam em "Cena → Quadros". Clicar num quadro o abre para você; os jogadores só mudam com "Mostrar aos jogadores".
  - **Enquadrar o cenário**: arraste o cenário no palco para mover e use a roda do mouse para aproximar; os
    jogadores veem o mesmo recorte, em qualquer formato de tela. "Preencher a tela" corta as bordas; "Imagem
    inteira" mostra tudo. "Reenquadrar" volta ao padrão.
  - **Retratos ocultos**: o olho na lista de retratos esconde um retrato dos jogadores sem tirá-lo do palco (para
    você ele fica apagado, tracejado e com um olho cortado). Outro clique revela.
- **Iniciativa**: adiciona tokens, rola usando a fórmula (padrão `1d20 + @{Iniciativa}` da ficha; sem ficha, `1d20`),
  ordena, avança turnos e rodadas; o token da vez brilha nas duas janelas. As rolagens vão para o histórico.
- **Sons**: músicas (uma por vez), ambientes e efeitos (se somam); volume por faixa e geral. Tocam neste computador.
  ▶ toca/pausa (mostra "carregando" até o som começar de fato) e continua do mesmo ponto; ■ para e volta ao início;
  a barra mostra o tempo atual e a duração e permite pular para qualquer ponto. A lista fica salva no mundo
  (`vtt/_soundboard.json`) e vale para todas as cenas. Adicionar um áudio que já está na lista não cria outra
  faixa; escolher um arquivo que já está em Arquivos usa esse mesmo arquivo, sem copiar. "Áudios que já estão em
  Arquivos" mostra os áudios do mundo que não estão na lista (por exemplo, removidos antes) para trazê-los de volta.
- **Fluxo de Campanha**: o nó Cena tem "Ligar ao VTT" / "Ativar no VTT"; ativar abre a cena e mostra aos jogadores.
- **Painel do Fluxo** (botão **Fluxo** na barra ou `Shift` + `F`): o Fluxo de Campanha por cima da mesa, para
  conduzir a sessão sem sair do mapa. É o mesmo fluxo da tela Fluxo de Campanha (as mudanças valem nas duas):
  escolha o fluxo no topo do painel; clique numa cena para ver os detalhes, marcar Atual/Feita, ler as notas ou
  "Ativar no VTT"; duplo clique no vazio cria uma cena. O painel se arrasta pela barra de título, muda de tamanho
  pelo canto inferior direito, recolhe só à barra (˄) e volta no mesmo lugar e tamanho. ⌖ centraliza a cena
  marcada como atual, ▶ liga o Modo execução e ↗ abre a tela completa do Fluxo. Com o painel em foco, as teclas
  são do fluxo (`Delete`, `Ctrl+Z`/`Ctrl+Y`; `Esc` fecha os detalhes e depois devolve as teclas à mesa); a câmera
  do painel é só dele e não muda o enquadramento salvo na tela do Fluxo.

### Atalhos da Mesa virtual

- `V` selecionar/mover · `M` régua · `F` névoa · `W` paredes · `D` portas · `L` luz · `A` áreas de efeito ·
  `T` traçado · `R` risco · `P` ping (ou `Alt` + clique)
- Câmera: **só o botão do meio** arrasta o mapa (em qualquer ferramenta) · roda do mouse: zoom
- Selecionar e mover: clique seleciona token, parede, porta, luz, área de efeito ou risco e arrastar move; arrastar
  a partir do vazio desenha uma caixa de seleção (pega tokens, luzes, áreas cuja origem está dentro, riscos e
  paredes inteiros dentro dela) · `Shift` + clique ou caixa:
  adiciona/tira da seleção · três cliques numa parede: seleciona todos os trechos ligados
- Setas: movem a seleção uma célula · `Alt` ao soltar: sem encaixe na grade · `H`: oculta/mostra tokens, áreas e riscos
- `Delete`: remove tudo o que está selecionado · `Ctrl+Z` / `Ctrl+Y`: desfazer / refazer · `Esc`: cancela
- `C`: Configurações de Mesa · `Shift` + `F`: painel do Fluxo · `]`: painel lateral direito · `[`: lista de cenas
- `Espaço`: fixa a visão atual para os jogadores (e mostra a cena) · `Shift` + `Espaço`: liga/desliga "Seguir minha tela"
- `Esc` dentro de um campo de texto (tamanho da célula, raio da luz…) sai do campo e devolve os atalhos; campos
  numéricos só aceitam números (e o sinal de menos quando o valor pode ser negativo)
- Em desenvolvimento (`npm run dev`), `F12` ou `Ctrl+Shift+I` abrem as DevTools.

## Atualizações

- O Vértice **instalado** procura uma versão nova no GitHub alguns segundos depois de abrir (dá para desligar em
  Configurações → Atualizações). Ele só avisa: nada é baixado nem instalado sem você pedir.
- Em **Configurações → Atualizações**: versão instalada, novidades da versão nova, "Baixar e preparar" (com barra
  de progresso) e "Reiniciar e atualizar". Se preferir, feche o Vértice quando quiser: a atualização baixada entra
  ao fechar. O instalador substitui os arquivos do programa e acrescenta os novos; seus Vaults não são tocados.
- Só contam as Releases **publicadas** (rascunhos e pré-lançamentos são ignorados). O arquivo baixado é conferido
  (SHA-512) com o `latest.yml` publicado junto; se não conferir, nada é instalado.
- `npm run dev` não se atualiza (o código-fonte segue pelo git). No Linux, só a versão AppImage se atualiza.

## Backup

- **Exportar**: em "Backup e armazenamento" (ou `Ctrl+K` → "Exportar"), gera um `.zip` com o mundo inteiro (sem arquivos
  temporários e sem a lixeira interna).
- **Importar**: na tela "Todos os mundos", em "Backup e armazenamento" ou pelo `Ctrl+K`, escolha um `.zip` exportado. Se o mundo já existe neste Vault, entra como cópia "(importado)".
  Por segurança, a importação recusa `.zip` com caminhos fora da pasta, atalhos (links simbólicos) ou arquivos com
  senha, ignora qualquer arquivo que não seja dado do mundo ou mídia (executáveis, scripts…) e limita o tamanho
  total, para que um arquivo malicioso não consiga gravar fora do Vault nem lotar o disco.
- "Backup e armazenamento" também mostra o uso de disco por categoria e encontra arquivos órfãos (que nada usa).
