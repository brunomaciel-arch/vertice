# Formato dos dados

Todo mundo do Vértice é uma pasta com arquivos JSON e Markdown legíveis. Dá para versionar com Git, sincronizar
com qualquer serviço de nuvem ou abrir as páginas no Obsidian. Cada arquivo é gravado de forma atômica
(`.tmp` + renomear).

## Vault

```
<Vault>/
  vault.config.json      identifica a pasta como Vault (e a versão do formato)
  worlds/<id>/           um mundo por pasta
```

As preferências do app (tema, último Vault, Vaults recentes) ficam fora do Vault, em `%APPDATA%\Vértice\settings.json`.

## Mundo

| Arquivo | O que guarda |
| --- | --- |
| `world.json` | Nome, resumo, capa, gênero e configurações, incluindo `settings.calendar` (meses, dias da semana, luas, estações, feriados e a data atual da campanha) |
| `entities.json` | Índice mestre das entidades (nome, tipo, apelidos, tags, propriedades, relações, `linkedSheetId`). É a fonte da verdade |
| `wiki/<id>.md` | Texto da página da entidade. O frontmatter é só um espelho; o nome vale no `entities.json` |
| `journal/<id>.md` | Sessões do diário e ideias (campo `kind` no frontmatter) |
| `flows/<id>.json` | Um fluxo de campanha: nós, conexões, status de execução, paleta e câmera |
| `flows/_folders.json` | Pastas dos fluxos |
| `chronos.json` | Trilhas, eras e eventos (cada evento guarda os `entityId` envolvidos) |
| `maps/<id>.json` | Camadas, pinos, regiões, rotas e escala de um mapa (imagem em `assets/maps/`) |
| `genealogy/<id>.json` | Quem está numa árvore e as posições manuais; os vínculos são as relações das entidades |
| `sheets/<id>.json` | Fichas e templates: blocos, colunas e valores |
| `rolls.json` | As 500 rolagens mais recentes |
| `vtt/<id>.json` | Cenas da mesa: mapa, grade, tokens, paredes, portas, luzes, névoa, iniciativa e palco |
| `vtt/_soundboard.json` | Trilha sonora da mesa (áudios em `assets/audio/`) |
| `assets/` | Imagens, mapas, áudios, vídeos, PDFs e textos importados |

O Grafo não tem arquivo: é calculado na hora a partir das relações e das menções `@`.
