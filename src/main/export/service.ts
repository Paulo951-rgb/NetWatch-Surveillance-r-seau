import { writeFileSync } from 'node:fs'
import type { ExportResult, ScanDetail } from '@shared/types'
import type { ScanRepository } from '../data/repositories/scans'
import { buildCsv } from './csv'
import { buildComparisonHtml, buildReportHtml } from './report-html'
import { renderPdf } from './pdf'
import { compareScans } from '../analysis/diff'

export interface ExportServiceOptions {
  scans: ScanRepository
  now?: () => number
}

export class ExportService {
  private readonly now: () => number

  constructor(private readonly options: ExportServiceOptions) {
    this.now = options.now ?? Date.now
  }

  detail(scanId: number): ScanDetail {
    const detail = this.options.scans.get(scanId)
    if (!detail) throw new Error('Analyse introuvable.')
    return detail
  }

  async exportComparison(
    scanId: number,
    format: 'json' | 'pdf',
    targetPath: string
  ): Promise<ExportResult> {
    const current = this.detail(scanId)
    const previous = this.options.scans.previous(current.domain, current.startedAt)
    if (!previous) throw new Error('Aucune analyse antérieure comparable pour ce domaine.')
    const changes = current.changes ?? compareScans(current, previous)
    if (format === 'json') {
      const payload = {
        application: 'InternetDNA',
        formatVersion: 1,
        exportedAt: this.now(),
        domain: current.domain,
        previous: { id: previous.id, startedAt: previous.startedAt, score: previous.score },
        current: { id: current.id, startedAt: current.startedAt, score: current.score },
        changes
      }
      writeFileSync(targetPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    } else {
      await renderPdf(buildComparisonHtml(current, previous, changes, { generatedAt: this.now() }), targetPath)
    }
    const { statSync } = await import('node:fs')
    return { path: targetPath, format, bytes: statSync(targetPath).size, cancelled: false }
  }

  async export(
    scanId: number,
    format: 'json' | 'csv' | 'pdf',
    includeEvidence: boolean,
    targetPath: string
  ): Promise<ExportResult> {
    const detail = this.detail(scanId)
    if (format === 'json') {
      const payload = {
        application: 'InternetDNA',
        formatVersion: 1,
        exportedAt: this.now(),
        scan: detail
      }
      writeFileSync(targetPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    } else if (format === 'csv') {
      writeFileSync(targetPath, buildCsv(detail, includeEvidence), 'utf8')
    } else {
      await renderPdf(buildReportHtml(detail, { includeEvidence, generatedAt: this.now() }), targetPath)
    }
    const { statSync } = await import('node:fs')
    return { path: targetPath, format, bytes: statSync(targetPath).size, cancelled: false }
  }
}
