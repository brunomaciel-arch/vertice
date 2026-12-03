import { normalizeBlock } from '@shared/sheet-model'
import type { SheetBlock, SheetCategory } from '@shared/types'

/* Starting layouts offered when a sheet is created. System-agnostic: every number and formula is editable. */

export interface SheetPreset {
  id: string
  name: string
  description: string
  category: SheetCategory | 'any'
  columns: 1 | 2 | 3
  blocks: () => SheetBlock[]
}

const b = (raw: Record<string, unknown>): SheetBlock => normalizeBlock(raw)!
const items = (names: string[], value: string | ((n: string) => string)): Array<Record<string, unknown>> => names.map((name) => ({ name, value: typeof value === 'string' ? value : value(name) }))

const D20_ATTRS = ['Força', 'Destreza', 'Constituição', 'Inteligência', 'Sabedoria', 'Carisma']

export const SHEET_PRESETS: SheetPreset[] = [
  {
    id: 'blank',
    name: 'Em branco',
    description: 'Só um bloco de texto. Monte do seu jeito.',
    category: 'any',
    columns: 2,
    blocks: () => [b({ type: 'text', title: 'Anotações', span: 2 })]
  },
  {
    id: 'd20',
    name: 'Genérico d20',
    description: 'Seis atributos com modificador, perícias por soma (1d20 + valor), PV, ataques, condições e inventário.',
    category: 'character',
    columns: 3,
    blocks: () => [
      b({ type: 'portrait', title: 'Retrato', span: 1 }),
      b({
        type: 'attributes',
        title: 'Atributos',
        span: 2,
        modFormula: 'floor((@{valor} - 10) / 2)',
        rollFormula: '1d20 + @{mod}',
        items: items(D20_ATTRS, '10')
      }),
      b({
        type: 'values',
        title: 'Combate',
        items: [
          { name: 'Bônus de proficiência', value: '2' },
          { name: 'Classe de Armadura', value: '10 + @{Destreza.mod}' },
          { name: 'Iniciativa', value: '@{Destreza.mod}' }
        ]
      }),
      b({ type: 'resources', title: 'Recursos', items: [{ name: 'PV', current: 10, max: '10 + @{Constituição.mod}', color: '#ef476f' }] }),
      b({ type: 'conditions', title: 'Condições', items: ['Caído', 'Agarrado', 'Envenenado', 'Atordoado', 'Cego'].map((name) => ({ name })) }),
      b({
        type: 'skills',
        title: 'Perícias',
        mode: 'sum',
        die: 20,
        items: [
          { name: 'Atletismo', value: '@{Força.mod}' },
          { name: 'Acrobacia', value: '@{Destreza.mod}' },
          { name: 'Furtividade', value: '@{Destreza.mod}' },
          { name: 'Investigação', value: '@{Inteligência.mod}' },
          { name: 'Percepção', value: '@{Sabedoria.mod}' },
          { name: 'Persuasão', value: '@{Carisma.mod}' }
        ]
      }),
      b({
        type: 'actions',
        title: 'Ataques',
        span: 2,
        items: [{ name: 'Arma corpo a corpo', attack: '1d20 + @{Força.mod} + @{Bônus de proficiência}', damage: '1d8 + @{Força.mod}', notes: '' }]
      }),
      b({ type: 'inventoryList', title: 'Inventário', span: 2, capacity: '@{Força} * 7' }),
      b({ type: 'text', title: 'Anotações' })
    ]
  },
  {
    id: 'pool',
    name: 'Parada de d6',
    description: 'Atributos baixos, perícias por parada de dados (sucesso em 5+), estresse invertido, relógios e tags com grau.',
    category: 'character',
    columns: 2,
    blocks: () => [
      b({ type: 'attributes', title: 'Atributos', items: items(['Físico', 'Destreza', 'Mente', 'Presença'], '2') }),
      b({
        type: 'resources',
        title: 'Desgaste',
        items: [
          { name: 'Estresse', current: 0, max: '9', color: '#b385ff', inverted: true },
          { name: 'Vigor', current: 4, max: '2 + @{Físico}', color: '#06d6a0' }
        ]
      }),
      b({
        type: 'skills',
        title: 'Ações',
        mode: 'pool',
        die: 6,
        target: 5,
        items: [
          { name: 'Lutar', value: '@{Físico} + 1' },
          { name: 'Esgueirar', value: '@{Destreza}' },
          { name: 'Estudar', value: '@{Mente}' },
          { name: 'Persuadir', value: '@{Presença}' }
        ]
      }),
      b({
        type: 'counters',
        title: 'Relógios',
        items: [
          { name: 'Alerta da guarda', kind: 'clock', max: 4, value: 0 },
          { name: 'Projeto pessoal', kind: 'clock', max: 8, value: 0 }
        ]
      }),
      b({ type: 'tags', title: 'Traços', items: [{ name: 'Teimoso', degree: 1 }, { name: 'Ágil', degree: 2 }] }),
      b({ type: 'cards', title: 'Habilidades', span: 2, items: [{ name: 'Golpe certeiro', cost: '1 estresse', tags: ['ataque'], description: 'Some +1d à parada de Lutar.', maxUses: 0, roll: '(@{Lutar} + 1)d6>=5' }] }),
      b({ type: 'inventoryGrid', title: 'Mochila', span: 2, cols: 8, rows: 4, items: [{ name: 'Corda', x: 0, y: 0, w: 2, h: 1 }, { name: 'Lanterna', x: 2, y: 0, w: 1, h: 2 }] })
    ]
  },
  {
    id: 'percent',
    name: 'Percentual (role abaixo)',
    description: 'Atributos e perícias de 1 a 100, testes com 1d100 abaixo do valor, sanidade e corrupção invertida.',
    category: 'character',
    columns: 2,
    blocks: () => [
      b({ type: 'attributes', title: 'Características', modFormula: 'floor(@{valor} / 5)', items: items(['Força', 'Destreza', 'Poder', 'Inteligência'], '50') }),
      b({
        type: 'resources',
        title: 'Recursos',
        items: [
          { name: 'Sanidade', current: 50, max: '@{Poder}', color: '#4cc9f0' },
          { name: 'Pontos de Vida', current: 10, max: 'floor(@{Força} / 5)', color: '#ef476f' },
          { name: 'Corrupção', current: 0, max: '100', color: '#8d99ae', inverted: true }
        ]
      }),
      b({
        type: 'skills',
        title: 'Perícias',
        mode: 'rollUnder',
        die: 100,
        span: 2,
        items: [
          { name: 'Esconder', value: '20' },
          { name: 'Escutar', value: '25' },
          { name: 'Esquiva', value: 'floor(@{Destreza} / 2)' },
          { name: 'Biblioteca', value: '20' },
          { name: 'Ocultismo', value: '5' }
        ]
      }),
      b({ type: 'text', title: 'Histórico', span: 2 })
    ]
  },
  {
    id: 'creature',
    name: 'Criatura',
    description: 'Bloco de estatísticas compacto: retrato, defesa, PV, atributos, ataques e traços.',
    category: 'creature',
    columns: 2,
    blocks: () => [
      b({ type: 'portrait', title: 'Retrato' }),
      b({
        type: 'values',
        title: 'Estatísticas',
        items: [
          { name: 'Nível de ameaça', value: '1' },
          { name: 'Defesa', value: '12' },
          { name: 'Deslocamento', value: '9' },
          { name: 'Bônus de ataque', value: '2 + @{Nível de ameaça}' }
        ]
      }),
      b({ type: 'resources', title: 'Vitalidade', span: 2, items: [{ name: 'PV', current: 11, max: '11', color: '#ef476f' }] }),
      b({ type: 'attributes', title: 'Atributos', span: 2, modFormula: 'floor((@{valor} - 10) / 2)', rollFormula: '1d20 + @{mod}', items: items(D20_ATTRS, '10') }),
      b({ type: 'actions', title: 'Ataques', span: 2, items: [{ name: 'Mordida', attack: '1d20 + @{Bônus de ataque}', damage: '1d6 + 1', notes: '' }] }),
      b({ type: 'tags', title: 'Traços', items: [{ name: 'Visão no escuro', degree: 1 }] }),
      b({ type: 'conditions', title: 'Condições', items: ['Caído', 'Agarrado', 'Amedrontado'].map((name) => ({ name })) }),
      b({ type: 'text', title: 'Comportamento e táticas', span: 2 })
    ]
  }
]
