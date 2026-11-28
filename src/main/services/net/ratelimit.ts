/**
 * Limiteur de débit et de concurrence par hôte. Les sources publiques
 * (RDAP, crt.sh, annuaires) imposent des limites ; les dépasser expose
 * l'utilisateur à un blocage. Une file par hôte garantit un intervalle minimal.
 */

export interface RateLimiterOptions {
  minIntervalMs: number
  maxConcurrent: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

const sleepDefault = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export class RateLimiter {
  private readonly minIntervalMs: number
  private readonly maxConcurrent: number
  private readonly now: () => number
  private readonly sleep: (ms: number) => Promise<void>
  private readonly queues = new Map<string, Promise<void>>()
  private active = 0
  private readonly waiters: (() => void)[] = []

  constructor(options: RateLimiterOptions) {
    this.minIntervalMs = Math.max(0, options.minIntervalMs)
    this.maxConcurrent = Math.max(1, options.maxConcurrent)
    this.now = options.now ?? Date.now
    this.sleep = options.sleep ?? sleepDefault
  }

  private async acquireSlot(): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active++
      return
    }
    await new Promise<void>((resolve) => this.waiters.push(resolve))
    this.active++
  }

  private releaseSlot(): void {
    this.active = Math.max(0, this.active - 1)
    const next = this.waiters.shift()
    if (next) next()
  }

  /** Exécute une opération en respectant la limite de l'hôte. */
  async run<T>(host: string, task: () => Promise<T>): Promise<T> {
    const key = host.toLowerCase()
    const previous = this.queues.get(key) ?? Promise.resolve()
    let releaseQueue: () => void = () => undefined
    const current = new Promise<void>((resolve) => {
      releaseQueue = resolve
    })
    this.queues.set(key, previous.then(() => current))

    await previous
    try {
      await this.acquireSlot()
      try {
        return await task()
      } finally {
        this.releaseSlot()
      }
    } finally {
      if (this.minIntervalMs > 0) await this.sleep(this.minIntervalMs)
      releaseQueue()
      if (this.queues.get(key) === current) this.queues.delete(key)
    }
  }

  get concurrency(): number {
    return this.active
  }

  get lastUse(): number {
    return this.now()
  }
}
