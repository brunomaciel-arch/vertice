# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/); versões seguem
[SemVer](https://semver.org/lang/pt-BR/).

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
