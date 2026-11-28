import type { MonitoringEntry, MonitoringInput, ScanStatus } from '@shared/types'
import type { SqliteDatabase } from '../database'

interface MonitoringRow {
  id: number
  host: string
  root_domain: string
  enabled: number
  interval_hours: number
  created_at: number
  last_run_at: number | null
  next_run_at: number | null
  last_scan_id: number | null
  last_score: number | null
  last_status: string | null
  notify: number
}

function toEntry(row: MonitoringRow): MonitoringEntry {
  return {
    id: row.id,
    domain: row.host,
    rootDomain: row.root_domain,
    enabled: row.enabled === 1,
    intervalHours: row.interval_hours,
    createdAt: row.created_at,
    lastRunAt: row.last_run_at,
    nextRunAt: row.next_run_at,
    lastScanId: row.last_scan_id,
    lastScore: row.last_score,
    lastStatus: (row.last_status as ScanStatus | null) ?? null,
    notify: row.notify === 1
  }
}

const SELECT = `SELECT m.id, d.host, d.root_domain, m.enabled, m.interval_hours, m.created_at,
  m.last_run_at, m.next_run_at, m.last_scan_id, m.last_score, m.last_status, m.notify
  FROM monitoring m JOIN domains d ON d.id = m.domain_id`

export class MonitoringRepository {
  constructor(private readonly db: SqliteDatabase) {}

  list(): MonitoringEntry[] {
    return (this.db.prepare(`${SELECT} ORDER BY d.host`).all() as MonitoringRow[]).map(toEntry)
  }

  add(input: MonitoringInput, now: number, rootDomain = input.domain): MonitoringEntry {
    const intervalHours = Math.min(168, Math.max(1, Math.round(input.intervalHours)))
    this.db
      .prepare(
        `INSERT INTO domains (host, root_domain, first_seen, last_seen, scan_count)
         VALUES (?, ?, ?, ?, 0) ON CONFLICT(host) DO NOTHING`
      )
      .run(input.domain, rootDomain, now, now)
    const domain = this.db.prepare('SELECT id FROM domains WHERE host = ?').get(input.domain) as { id: number }
    const existing = this.db.prepare('SELECT id FROM monitoring WHERE domain_id = ?').get(domain.id) as
      | { id: number }
      | undefined
    if (existing) {
      this.db
        .prepare('UPDATE monitoring SET enabled = 1, interval_hours = ?, notify = ? WHERE id = ?')
        .run(intervalHours, input.notify ? 1 : 0, existing.id)
      return this.get(existing.id) as MonitoringEntry
    }
    const result = this.db
      .prepare(
        `INSERT INTO monitoring (domain_id, enabled, interval_hours, created_at, next_run_at, notify)
         VALUES (?, 1, ?, ?, ?, ?)`
      )
      .run(domain.id, intervalHours, now, now, input.notify ? 1 : 0)
    return this.get(Number(result.lastInsertRowid)) as MonitoringEntry
  }

  get(id: number): MonitoringEntry | null {
    const row = this.db.prepare(`${SELECT} WHERE m.id = ?`).get(id) as MonitoringRow | undefined
    return row ? toEntry(row) : null
  }

  update(
    id: number,
    patch: Partial<{ enabled: boolean; intervalHours: number; notify: boolean }>
  ): MonitoringEntry | null {
    const current = this.get(id)
    if (!current) return null
    this.db
      .prepare('UPDATE monitoring SET enabled = ?, interval_hours = ?, notify = ? WHERE id = ?')
      .run(
        (patch.enabled ?? current.enabled) ? 1 : 0,
        Math.min(168, Math.max(1, Math.round(patch.intervalHours ?? current.intervalHours))),
        (patch.notify ?? current.notify) ? 1 : 0,
        id
      )
    return this.get(id)
  }

  remove(id: number): boolean {
    return this.db.prepare('DELETE FROM monitoring WHERE id = ?').run(id).changes > 0
  }

  due(now: number): MonitoringEntry[] {
    return (
      this.db
        .prepare(`${SELECT} WHERE m.enabled = 1 AND (m.next_run_at IS NULL OR m.next_run_at <= ?) ORDER BY d.host`)
        .all(now) as MonitoringRow[]
    ).map(toEntry)
  }

  forHost(host: string): MonitoringEntry | null {
    const row = this.db.prepare(`${SELECT} WHERE d.host = ?`).get(host) as MonitoringRow | undefined
    return row ? toEntry(row) : null
  }

  markRun(
    id: number,
    input: {
      lastRunAt: number
      nextRunAt: number
      scanId: number | null
      score: number | null
      status: ScanStatus | null
    }
  ): void {
    this.db
      .prepare(
        `UPDATE monitoring SET last_run_at = ?, next_run_at = ?, last_scan_id = ?, last_score = ?, last_status = ?
         WHERE id = ?`
      )
      .run(input.lastRunAt, input.nextRunAt, input.scanId, input.score, input.status, id)
  }

  countEnabled(): number {
    return Number(
      (this.db.prepare('SELECT COUNT(*) AS total FROM monitoring WHERE enabled = 1').get() as { total: number }).total
    )
  }
}
