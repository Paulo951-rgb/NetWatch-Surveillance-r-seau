/** Cache mémoire à durée de vie. Aucune donnée n'est servie au-delà de son expiration. */

interface Stored {
  value: unknown
  storedAt: number
  expiresAt: number
}

export class TtlCache {
  private readonly entries = new Map<string, Stored>()
  private readonly maxEntries: number
  private readonly now: () => number

  constructor(maxEntries = 200, now: () => number = Date.now) {
    this.maxEntries = maxEntries
    this.now = now
  }

  get<T>(key: string): { value: T; storedAt: number } | null {
    const entry = this.entries.get(key)
    if (!entry) return null
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key)
      return null
    }
    return { value: entry.value as T, storedAt: entry.storedAt }
  }

  set(key: string, value: unknown, ttlMs: number): void {
    if (ttlMs <= 0) return
    if (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value
      if (oldest !== undefined) this.entries.delete(oldest)
    }
    const now = this.now()
    this.entries.set(key, { value, storedAt: now, expiresAt: now + ttlMs })
  }

  clear(): void {
    this.entries.clear()
  }

  get size(): number {
    return this.entries.size
  }
}
