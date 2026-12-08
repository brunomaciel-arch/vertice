import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { AppSettings, ThemeName } from '@shared/types'
import { readJson, writeJsonAtomic } from './fs-utils'

const DEFAULTS: AppSettings = { theme: 'dark', lastVaultPath: null, recentVaults: [], autoUpdateCheck: true }
let cache: AppSettings | null = null

const settingsFile = (): string => path.join(app.getPath('userData'), 'settings.json')

/**
 * Before v1.0 the app was called "SDG WorldForge", so its settings (theme, last and recent vaults) lived in
 * another folder. Copies them once, so the renamed app reopens the same vault. Vault data itself never moves.
 */
export function migrateLegacySettings(): void {
  const target = settingsFile()
  const legacy = path.join(app.getPath('appData'), 'SDG WorldForge', 'settings.json')
  try {
    if (fs.existsSync(target) || !fs.existsSync(legacy)) return
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(legacy, target)
  } catch {
    // best effort: without it the user just picks the vault folder again
  }
}

export async function getSettings(): Promise<AppSettings> {
  if (cache) return cache
  try {
    const raw = await readJson<Partial<AppSettings>>(settingsFile())
    cache = {
      theme: raw.theme === 'light' ? 'light' : 'dark',
      lastVaultPath: typeof raw.lastVaultPath === 'string' ? raw.lastVaultPath : null,
      recentVaults: Array.isArray(raw.recentVaults)
        ? raw.recentVaults.filter((p): p is string => typeof p === 'string').slice(0, 8)
        : [],
      autoUpdateCheck: raw.autoUpdateCheck !== false
    }
  } catch {
    cache = { ...DEFAULTS }
  }
  return cache
}

async function save(next: AppSettings): Promise<void> {
  cache = next
  await writeJsonAtomic(settingsFile(), next)
}

export async function setTheme(theme: ThemeName): Promise<void> {
  await save({ ...(await getSettings()), theme })
}

export async function rememberVault(vaultPath: string): Promise<void> {
  const current = await getSettings()
  const recent = [vaultPath, ...current.recentVaults.filter((p) => p !== vaultPath)].slice(0, 8)
  await save({ ...current, lastVaultPath: vaultPath, recentVaults: recent })
}

export async function setAutoUpdateCheck(on: boolean): Promise<void> {
  await save({ ...(await getSettings()), autoUpdateCheck: on === true })
}

export async function forgetLastVault(): Promise<void> {
  await save({ ...(await getSettings()), lastVaultPath: null })
}

export async function forgetRecent(vaultPath: string): Promise<void> {
  const current = await getSettings()
  await save({
    ...current,
    lastVaultPath: current.lastVaultPath === vaultPath ? null : current.lastVaultPath,
    recentVaults: current.recentVaults.filter((p) => p !== vaultPath)
  })
}
