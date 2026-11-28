import type { SourceId, SourceReport } from '@shared/types'

export interface ConnectorMeta {
  id: SourceId
  label: string
  docsUrl: string | null
}

export interface ConnectorOutput<T> {
  data: T | null
  report: SourceReport
}

function shortMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/\s+/g, ' ').trim().slice(0, 220)
}

/** Enveloppe une requête source : l'échec est décrit, jamais inventé. */
export async function runConnector<T>(
  meta: ConnectorMeta,
  task: () => Promise<{
    data: T
    url: string | null
    attempts?: number
    cached?: boolean
    note?: string | null
  }>
): Promise<ConnectorOutput<T>> {
  const startedAt = Date.now()
  try {
    const result = await task()
    return {
      data: result.data,
      report: {
        id: meta.id,
        label: meta.label,
        state: 'ok',
        url: result.url,
        fetchedAt: Date.now(),
        durationMs: Date.now() - startedAt,
        attempts: result.attempts ?? 1,
        cached: result.cached ?? false,
        error: null,
        note: result.note ?? null
      }
    }
  } catch (error) {
    const message = shortMessage(error)
    const disabled = /désactiv|disabled/i.test(message)
    return {
      data: null,
      report: {
        id: meta.id,
        label: meta.label,
        state: disabled ? 'disabled' : 'error',
        url: meta.docsUrl,
        fetchedAt: Date.now(),
        durationMs: Date.now() - startedAt,
        attempts: 1,
        cached: false,
        error: message,
        note: null
      }
    }
  }
}
