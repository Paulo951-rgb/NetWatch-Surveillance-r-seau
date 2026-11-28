import { useEffect, useState, type ReactNode } from 'react'
import type { Route } from '../components/layout'
import type { ScanDetail } from '@shared/types'
import { useI18n } from '../i18n'
import { useAsync } from '../hooks/useAsync'
import { Badge, Card, CardHead, EmptyState, PageHeader, Skeleton } from '../components/ui'
import { GraphView } from '../components/Graph'
import { IconGraph, IconPlus } from '../components/Icons'
import { formatDateTime } from '../lib/format'

export default function MapPage({ onNavigate }: { onNavigate: (route: Route) => void }): ReactNode {
  const { t } = useI18n()
  const { data: page, loading } = useAsync(() => window.internetdna.listScans({ limit: 50 }), [])
  const [selected, setSelected] = useState<number | null>(null)
  const [scan, setScan] = useState<ScanDetail | null>(null)
  const [loadingScan, setLoadingScan] = useState(false)

  useEffect(() => {
    if (page && selected === null && page.items.length > 0) {
      setSelected(page.items[0].id)
    }
  }, [page, selected])

  useEffect(() => {
    if (selected === null) return
    setLoadingScan(true)
    void window.internetdna
      .getScan(selected)
      .then(setScan)
      .finally(() => setLoadingScan(false))
  }, [selected])

  if (loading) {
    return (
      <div className="page">
        <Skeleton height={80} />
        <Skeleton height={520} />
      </div>
    )
  }

  if (!page || page.items.length === 0) {
    return (
      <div className="page">
        <PageHeader title={t('map.title')} subtitle={t('map.subtitle')} />
        <Card>
          <EmptyState
            icon={<IconGraph size={28} />}
            title={t('map.emptyTitle')}
            description={t('map.emptyDesc')}
            action={
              <button className="btn primary" onClick={() => onNavigate({ name: 'new' })}>
                <IconPlus size={16} /> {t('new.analyze')}
              </button>
            }
          />
        </Card>
      </div>
    )
  }

  return (
    <div className="page">
      <PageHeader
        title={t('map.title')}
        subtitle={t('map.subtitle')}
        actions={
          <select className="input sm" value={selected ?? ''} onChange={(event) => setSelected(Number(event.target.value))}>
            {page.items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.domain} · {formatDateTime(item.startedAt)}
              </option>
            ))}
          </select>
        }
      />
      <Card>
        <CardHead
          title={scan ? scan.domain : t('common.loading')}
          subtitle={
            scan
              ? `${t('map.nodes', { count: scan.graph.nodes.length })} · ${t('map.edges', { count: scan.graph.edges.length })}`
              : undefined
          }
          actions={
            scan ? (
              <>
                <Badge tone="violet">{t('common.score')} {scan.score ?? '—'}</Badge>
                <button className="btn sm ghost" onClick={() => onNavigate({ name: 'scan', id: scan.id, tab: 'overview' })}>
                  {t('dashboard.viewScan')}
                </button>
              </>
            ) : null
          }
        />
        {loadingScan || !scan ? <Skeleton height={540} /> : <GraphView data={scan.graph} height={560} />}
      </Card>
    </div>
  )
}
