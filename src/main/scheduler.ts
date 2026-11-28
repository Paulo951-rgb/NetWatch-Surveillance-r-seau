/**
 * Surveillance périodique. Une seule analyse planifiée à la fois, jamais en
 * parallèle d'une analyse manuelle. Le prochain passage est calculé à partir
 * de l'intervalle configuré par domaine.
 */

import type { MonitoringEntry, ScanStatus, Severity } from '@shared/types'
import type { AppContext } from './context'

const TICK_MS = 60_000
const SEVERITY_ORDER: Record<Severity, number> = { info: 0, low: 1, medium: 2, high: 3 }

export interface SchedulerOptions {
  ctx: AppContext
}

export class Scheduler {
  private timer: NodeJS.Timeout | null = null
  private busy = false
  private readonly ctx: AppContext

  constructor(options: SchedulerOptions) {
    this.ctx = options.ctx
  }

  start(): void {
    if (this.timer) return
    this.timer = setInterval(() => void this.tick(), TICK_MS)
    void this.tick()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  get isBusy(): boolean {
    return this.busy
  }

  async tick(): Promise<void> {
    if (this.busy || this.ctx.analyzer.isRunning) return
    if (!this.ctx.settings.get().monitoring.enabled) return
    const due = this.ctx.monitoring.due(Date.now())
    if (due.length === 0) return
    this.busy = true
    try {
      await this.runEntry(due[0])
    } catch (error) {
      this.ctx.logger.warn('Analyse planifiée impossible', error)
    } finally {
      this.busy = false
    }
  }

  async runEntry(entry: MonitoringEntry): Promise<void> {
    const settings = this.ctx.settings.get()
    const startedAt = Date.now()
    let scanId: number | null = null
    let score: number | null = null
    let status: ScanStatus | null = null
    try {
      const detail = await this.ctx.analyzer.analyze(entry.domain, 'scheduled')
      scanId = detail.id
      score = detail.score
      status = detail.status
      if (entry.notify) this.notifyResult(entry, detail.findings.map((finding) => finding.severity), detail.changes?.totals)
    } catch (error) {
      status = 'failed'
      this.ctx.logger.warn(`Surveillance de ${entry.domain} en échec`, error)
      if (entry.notify) this.ctx.notify('InternetDNA', `Analyse de ${entry.domain} impossible.`)
    } finally {
      this.ctx.monitoring.markRun(entry.id, {
        lastRunAt: startedAt,
        nextRunAt: startedAt + entry.intervalHours * 3_600_000,
        scanId,
        score,
        status
      })
      if (settings.monitoring.notifyOnChanges) {
        this.ctx.emit('live:analysis-done', { id: scanId, domain: entry.domain })
      }
    }
  }

  private notifyResult(
    entry: MonitoringEntry,
    severities: Severity[],
    changes: { added: number; removed: number; changed: number } | undefined
  ): void {
    const settings = this.ctx.settings.get()
    const totalChanges = changes ? changes.added + changes.removed + changes.changed : 0
    if (settings.monitoring.notifyOnChanges && totalChanges > 0) {
      this.ctx.notify(
        `InternetDNA — ${entry.domain}`,
        `${totalChanges} changement(s) détecté(s) depuis l’analyse précédente.`
      )
    }
    const threshold = SEVERITY_ORDER[settings.monitoring.notifyOnSeverity]
    const worst = severities.reduce<number>((max, severity) => Math.max(max, SEVERITY_ORDER[severity]), -1)
    if (worst >= threshold && worst >= 0) {
      this.ctx.notify(
        `InternetDNA — ${entry.domain}`,
        `Nouveau constat de gravité ${settings.monitoring.notifyOnSeverity} ou supérieure.`
      )
    }
  }
}
