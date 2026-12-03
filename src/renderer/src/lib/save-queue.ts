import { toast } from 'sonner'

type Listener = () => void

/**
 * Debounced, ordered persistence. Each key holds the latest job; jobs read their data when they run,
 * so rapid edits coalesce into a single write. flushAll() is used by Ctrl+S and before the window closes.
 */
class SaveQueue {
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private jobs = new Map<string, () => Promise<void>>()
  private chain: Promise<void> = Promise.resolve()
  private running = 0
  private listeners = new Set<Listener>()
  error: string | null = null
  lastSavedAt: number | null = null

  get pending(): number {
    return this.jobs.size + this.running
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private notify(): void {
    this.listeners.forEach((l) => l())
  }

  hasPending(key: string): boolean {
    return this.jobs.has(key)
  }

  schedule(key: string, job: () => Promise<void>, delay = 700): void {
    this.jobs.set(key, job)
    const existing = this.timers.get(key)
    if (existing) clearTimeout(existing)
    this.timers.set(key, setTimeout(() => void this.enqueue(key), delay))
    this.notify()
  }

  /** Drops a scheduled job without running it (used when the target no longer exists). */
  cancel(key: string): void {
    const timer = this.timers.get(key)
    if (timer) clearTimeout(timer)
    this.timers.delete(key)
    this.jobs.delete(key)
    this.notify()
  }

  private enqueue(key: string): Promise<void> {
    const timer = this.timers.get(key)
    if (timer) clearTimeout(timer)
    this.timers.delete(key)
    this.chain = this.chain.then(() => this.run(key))
    return this.chain
  }

  private async run(key: string): Promise<void> {
    const job = this.jobs.get(key)
    if (!job) return
    this.jobs.delete(key)
    this.running += 1
    this.notify()
    try {
      await job()
      this.error = null
      this.lastSavedAt = Date.now()
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Falha ao salvar.'
      if (this.error !== message) toast.error(`Não foi possível salvar: ${message}`)
      this.error = message
      // keep the job so the next Ctrl+S (or edit) retries it
      if (!this.jobs.has(key)) this.jobs.set(key, job)
    } finally {
      this.running -= 1
      this.notify()
    }
  }

  async flush(key: string): Promise<void> {
    if (this.jobs.has(key)) await this.enqueue(key)
    else await this.chain
  }

  async flushAll(): Promise<void> {
    for (const key of [...this.jobs.keys()]) void this.enqueue(key)
    await this.chain
  }
}

export const saveQueue = new SaveQueue()
