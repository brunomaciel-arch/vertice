import { shell } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { withRetry } from './fs-utils'

/**
 * Sends a file to the system recycle bin. When the OS has none available (some Linux setups),
 * the file is moved to <world>/.trash/ so nothing is ever deleted irreversibly.
 */
export async function moveToTrash(worldRoot: string, abs: string): Promise<void> {
  try {
    await shell.trashItem(abs)
    return
  } catch {
    /* fall through to the in-world trash */
  }
  const trashDir = path.join(worldRoot, '.trash')
  await fs.mkdir(trashDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  await withRetry(() => fs.rename(abs, path.join(trashDir, `${stamp}-${path.basename(abs)}`)))
}
