import { app, dialog, type BrowserWindow } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { ExportResult } from '@shared/types'
import { UserError, slugify } from './fs-utils'
import { journalMarkdownPath } from './journal'
import { isWorldId, worldDir } from './worlds'
import { getEntityName } from './entities'

/** Copies the Markdown file (with frontmatter) of an entity page or journal document to a user-chosen path. */
export async function exportMarkdown(
  win: BrowserWindow | null,
  worldId: string,
  kind: 'entity' | 'journal',
  id: string
): Promise<ExportResult> {
  let source: string
  let title: string
  if (!isWorldId(id)) throw new UserError('Identificador inválido.')
  if (kind === 'entity') {
    const name = await getEntityName(worldId, id)
    if (!name) throw new UserError('Esta entidade não existe mais.')
    source = path.join(worldDir(worldId), 'wiki', `${id}.md`)
    title = name
  } else {
    const info = await journalMarkdownPath(worldId, id)
    source = info.file
    title = info.title
  }
  const options = {
    title: 'Exportar como Markdown',
    defaultPath: path.join(app.getPath('documents'), `${slugify(title, 60)}.md`),
    filters: [{ name: 'Markdown', extensions: ['md'] }]
  }
  const picked = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
  if (picked.canceled || !picked.filePath) return { canceled: true }
  const target = picked.filePath.toLowerCase().endsWith('.md') ? picked.filePath : `${picked.filePath}.md`
  const content = await fs.readFile(source, 'utf8').catch(() => '')
  await fs.writeFile(target, content, 'utf8')
  return { canceled: false, filePath: target, bytes: Buffer.byteLength(content) }
}
