# Regras de propagação automática

> A entidade da Wiki é a fonte única de verdade. Todo módulo, atual ou futuro, precisa cumprir as regras abaixo.

## Regras

1. Ao digitar `@NomeDaEntidade` na Wiki, no Diário ou em um nó do Fluxo de Campanha, o sistema cria uma
   **referência viva** (link clicável + preview no hover) e atualiza automaticamente os **Backlinks** ("Onde isso
   aparece") daquela entidade.
2. O **Grafo** lê diretamente `relations` + menções `@`.
3. A **Cartografia** e o **Cronos** apontam para `entityId`.
4. O **Fluxo de Campanha** exibe ícones/chips clicáveis das entidades da cena e abre a ficha/wiki lateralmente sem
   sair do canvas.
5. O **VTT** permite arrastar qualquer `Entity` diretamente para o mapa para instanciar um Token com avatar e ficha
   vinculada.

## Contrato técnico (como cada módulo cumpre as regras)

| Item | Contrato |
| --- | --- |
| Menção | Em Markdown: `[@Nome](entity:<uuid>)`. O texto exibido vem do nome atual da entidade; o `id` é o vínculo. |
| Backlinks | Índice em memória (`search-index.ts`) que lê todo texto que contém `entity:<uuid>` e é atualizado a cada gravação. |
| Relações | `Entity.relations[]` (`targetEntityId`, `label`, `category`). O Grafo usa as relações **e** as menções como arestas. |
| Referência por id | Pins, eventos, tokens e nós guardam `entityId`, nunca o nome. Renomear a entidade atualiza tudo. |
| Entidade removida | Referências continuam no texto e aparecem como "(removida)"; relações para ela são apagadas. |
| Preview | Componente `EntityHoverCard` (avatar, nome, tipo, resumo, 3 propriedades). Reutilizado nos chips do canvas. |

## Onde cada regra está implementada

| Regra | Como está implementada |
| --- | --- |
| 1. Menção viva na **Wiki** (link + preview + backlinks) | ✓ |
| 1. Menção viva no **Diário** (sessões) e nas **Ideias** | ✓ |
| 1. Menção em nó do **Fluxo** (texto do nó entra no índice de backlinks) | ✓ |
| 4. Chips clicáveis + drawer lateral sem sair do canvas | ✓ |
| 2. Grafo lê `relations` + menções | Nada é gravado: o grafo é calculado na hora |
| 2. Genealogia lê e grava as relações de família na própria entidade | ✓ |
| 3. Cartografia (pinos e regiões) e Cronos (eventos) por `entityId`, com Backlinks | ✓ |
| Ficha vinculada: `Entity.linkedSheetId` + aba "Ficha" no painel lateral de qualquer canvas | ✓ |
| Texto das fichas no índice de busca e backlinks (@menções nos blocos de texto) | ✓ |
| 5. Arrastar `Entity` para o mapa do VTT, Token com avatar + ficha | Token ligado edita a própria ficha; criaturas viram cópias com PV próprio |
| Cenas do VTT nos Backlinks e no `Ctrl+K`; nó Cena do Fluxo ativa a cena no VTT | ✓ |
