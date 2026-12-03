import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { RecentVault, VaultConfig, VaultInfo } from '@shared/types'
import { UserError, pathExists, readJson, writeJsonAtomic } from './fs-utils'
import { forgetLastVault, forgetRecent, getSettings, rememberVault } from './settings'

const CONFIG_FILE = 'vault.config.json'

interface OpenVault {
  dir: string
  config: VaultConfig
}

let current: OpenVault | null = null

const toInfo = (v: OpenVault): VaultInfo => ({ path: v.dir, name: v.config.name, createdAt: v.config.createdAt })

export function getVaultInfo(): VaultInfo | null {
  return current ? toInfo(current) : null
}

export function vaultDir(): string {
  if (!current) throw new UserError('Nenhum Vault está aberto.')
  return current.dir
}

export const worldsRoot = (): string => path.join(vaultDir(), 'worlds')

function folderNameFrom(name: string): string {
  return name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, 60)
}

export async function createVault(parentDir: string, rawName: string): Promise<VaultInfo> {
  const name = rawName.trim().slice(0, 60)
  const folder = folderNameFrom(name)
  if (!folder) throw new UserError('Dê um nome ao Vault (sem caracteres como / \\ : * ? " < > |).')

  const dir = path.join(parentDir, folder)
  if (await pathExists(path.join(dir, CONFIG_FILE))) {
    throw new UserError('Já existe um Vault com esse nome nessa pasta. Use "Abrir Vault existente".')
  }
  if (await pathExists(dir)) {
    const content = await fs.readdir(dir)
    if (content.length > 0) {
      throw new UserError('Já existe uma pasta não vazia com esse nome. Escolha outro nome ou outro local.')
    }
  }

  await fs.mkdir(path.join(dir, 'worlds'), { recursive: true })
  const config: VaultConfig = {
    schemaVersion: 1,
    name,
    createdAt: new Date().toISOString(),
    appVersion: app.getVersion()
  }
  await writeJsonAtomic(path.join(dir, CONFIG_FILE), config)
  return openVaultAt(dir)
}

export async function openVaultAt(dir: string): Promise<VaultInfo> {
  const configPath = path.join(dir, CONFIG_FILE)
  if (!(await pathExists(configPath))) {
    throw new UserError('Esta pasta não é um Vault do Vértice (vault.config.json não encontrado).')
  }
  let config: VaultConfig
  try {
    config = await readJson<VaultConfig>(configPath)
  } catch {
    throw new UserError('O arquivo vault.config.json está corrompido ou ilegível.')
  }
  if (typeof config.name !== 'string' || typeof config.schemaVersion !== 'number') {
    throw new UserError('O arquivo vault.config.json não tem o formato esperado.')
  }
  if (config.schemaVersion > 1) {
    throw new UserError('Este Vault foi criado por uma versão mais nova do aplicativo. Atualize o Vértice.')
  }
  await fs.mkdir(path.join(dir, 'worlds'), { recursive: true })
  current = { dir, config }
  await rememberVault(dir)
  return toInfo(current)
}

export async function openRecent(dir: string): Promise<VaultInfo> {
  // only folders the user already opened through the folder picker
  if (!(await getSettings()).recentVaults.includes(dir)) throw new UserError('Este Vault não está na lista de recentes.')
  try {
    return await openVaultAt(dir)
  } catch (e) {
    if (!(await pathExists(path.join(dir, CONFIG_FILE)))) await forgetRecent(dir)
    throw e
  }
}

export async function restoreLastVault(): Promise<void> {
  const { lastVaultPath } = await getSettings()
  if (!lastVaultPath) return
  try {
    await openVaultAt(lastVaultPath)
  } catch {
    await forgetLastVault()
  }
}

export async function listRecent(): Promise<RecentVault[]> {
  const { recentVaults } = await getSettings()
  const out: RecentVault[] = []
  for (const dir of recentVaults) {
    try {
      const config = await readJson<VaultConfig>(path.join(dir, CONFIG_FILE))
      out.push({ path: dir, name: config.name })
    } catch {
      /* missing vaults are simply not listed */
    }
  }
  return out
}

export async function closeVault(): Promise<void> {
  current = null
  await forgetLastVault()
}
