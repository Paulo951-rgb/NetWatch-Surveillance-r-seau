import { useState, type ReactNode } from 'react'
import type { ScanDetail } from '@shared/types'
import type { Route, ScanTab } from '../components/layout'
import { useAsync } from '../hooks/useAsync'
import { useI18n } from '../i18n'
import { useToast } from '../hooks/useToast'
import { useSettings } from '../hooks/useSettings'
import {
  Badge,
  Card,
  CardHead,
  EmptyState,
  Modal,
  PageHeader,
  Segmented,
  Skeleton,
  Switch,
  Tabs
} from '../components/ui'
import { GraphView } from '../components/Graph'
import { IconAlert, IconDownload, IconExternal, IconPlay, IconRefresh, IconShield, IconTrash } from '../components/Icons'
import { formatDateTime } from '../lib/format'
import { cleanError } from '../lib/errors'
import OverviewTab from './scan/OverviewTab'
import IdentityTab from './scan/IdentityTab'
import TechnologiesTab from './scan/TechnologiesTab'
import DnsTab from './scan/DnsTab'
import InfrastructureTab from './scan/InfrastructureTab'
import TlsTab from './scan/TlsTab'
import ServicesTab from './scan/ServicesTab'
import SourcesTab from './scan/SourcesTab'
import CompareTab from './scan/CompareTab'

const TABS: ScanTab[] = ['overview', 'identity', 'technologies', 'dns', 'infrastructure', 'tls', 'services', 'sources', 'map', 'compare']

function ScanTabs({
  scan,
  tab,
  onChange
}: {
  scan: ScanDetail
  tab: ScanTab
  onChange: (tab: ScanTab) => void
}): ReactNode {
  const { t } = useI18n()
  const counts: Partial<Record<ScanTab, number>> = {
    technologies: scan.counts.technologies,
    dns: scan.counts.dnsRecords,
    infrastructure: scan.counts.ips,
    tls: scan.counts.certificates,
    services: scan.counts.externalServices,
    map: scan.graph.nodes.length,
    sources: scan.sources.length
  }
  return (
    <Tabs
      value={tab}
      onChange={onChange}
      options={TABS.map((entry) => ({
        value: entry,
        label: t(`results.tab${entry.charAt(0).toUpperCase()}${entry.slice(1)}` as never) || entry,
        count: counts[entry]
      }))}
    />
  )
}

export default function ScanView({
  scanId,
  tab,
  onNavigate
}: {
  scanId: number
  tab: ScanTab
  onNavigate: (route: Route) => void
}): ReactNode {
  const { t } = useI18n()
  const toast = useToast()
  const { settings } = useSettings()
  const { data: scan, loading, error, reload } = useAsync(() => window.internetdna.getScan(scanId), [scanId])
  const [exportOpen, setExportOpen] = useState(false)
  const [format, setFormat] = useState<'pdf' | 'csv' | 'json'>('pdf')
  const [includeEvidence, setIncludeEvidence] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [reanalyzing, setReanalyzing] = useState(false)
  const [monitoringBusy, setMonitoringBusy] = useState(false)

  if (loading) {
    return (
      <div className="page">
        <Skeleton height={90} />
        <Skeleton height={44} />
        <Skeleton height={320} />
      </div>
    )
  }

  if (error || !scan) {
    return (
      <div className="page">
        <EmptyState
          icon={<IconAlert size={26} />}
          title={t('results.notFound')}
          description={error ?? t('results.notFoundDesc')}
          action={
            <button className="btn" onClick={() => onNavigate({ name: 'history' })}>
              {t('nav.history')}
            </button>
          }
        />
      </div>
    )
  }

  const go = (next: ScanTab): void => onNavigate({ name: 'scan', id: scan.id, tab: next })

  const runExport = async (): Promise<void> => {
    setExporting(true)
    try {
      const result = await window.internetdna.exportScan({ scanId: scan.id, format, includeEvidence })
      if (result.cancelled) toast.push('info', t('results.exportCancelled'))
      else {
        toast.push('success', t('results.exportDone', { path: result.path }))
        setExportOpen(false)
      }
    } catch (cause) {
      toast.push('error', cleanError(cause))
    } finally {
      setExporting(false)
    }
  }

  const remove = async (): Promise<void> => {
    try {
      await window.internetdna.deleteScan(scan.id)
      toast.push('success', t('common.saved'))
      onNavigate({ name: 'history' })
    } catch (cause) {
      toast.push('error', cleanError(cause))
    }
  }

  const reanalyze = async (): Promise<void> => {
    setReanalyzing(true)
    try {
      const detail = await window.internetdna.startAnalysis(scan.domain)
      onNavigate({ name: 'scan', id: detail.id, tab: 'overview' })
    } catch (cause) {
      toast.push('error', cleanError(cause))
    } finally {
      setReanalyzing(false)
    }
  }

  const monitor = async (): Promise<void> => {
    setMonitoringBusy(true)
    try {
      await window.internetdna.addMonitoring({
        domain: scan.domain,
        intervalHours: settings?.monitoring.defaultIntervalHours ?? 24,
        notify: true
      })
      toast.push('success', t('monitoring.added'))
    } catch (cause) {
      toast.push('error', cleanError(cause))
    } finally {
      setMonitoringBusy(false)
    }
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow={`${t('results.title')} · ${formatDateTime(scan.startedAt)}`}
        title={<span className="mono">{scan.domain}</span>}
        subtitle={
          <span className="row gap-sm wrap">
            <span className="mono tiny muted">{scan.requestedUrl}</span>
            <Badge tone={scan.status === 'complete' ? 'ok' : scan.status === 'partial' ? 'warn' : 'danger'}>
              {t(`scanStatus.${scan.status}`)}
            </Badge>
            <Badge tone={scan.trigger === 'scheduled' ? 'violet' : 'neutral'}>{t(`trigger.${scan.trigger}`)}</Badge>
          </span>
        }
        actions={
          <>
            <button className="btn ghost sm" onClick={() => void reload()}>
              <IconRefresh size={14} />
            </button>
            <button className="btn ghost sm" onClick={() => void monitor()} disabled={monitoringBusy} title={t('results.monitoringAdd')}>
              <IconShield size={14} /> {t('results.monitoringAdd')}
            </button>
            <button className="btn ghost sm" onClick={() => void reanalyze()} disabled={reanalyzing}>
              {reanalyzing ? <span className="spinner xs" /> : <IconPlay size={14} />} {t('common.run')}
            </button>
            <button className="btn sm" onClick={() => setExportOpen(true)}>
              <IconDownload size={14} /> {t('results.export')}
            </button>
            <button className="btn icon sm danger" onClick={() => setDeleteOpen(true)} title={t('results.delete')}>
              <IconTrash size={14} />
            </button>
          </>
        }
      />

      <ScanTabs scan={scan} tab={tab} onChange={go} />

      <div className="scan-content">
        {tab === 'overview' ? <OverviewTab scan={scan} onNavigate={onNavigate} /> : null}
        {tab === 'identity' ? <IdentityTab scan={scan} /> : null}
        {tab === 'technologies' ? <TechnologiesTab scan={scan} /> : null}
        {tab === 'dns' ? <DnsTab scan={scan} /> : null}
        {tab === 'infrastructure' ? <InfrastructureTab scan={scan} /> : null}
        {tab === 'tls' ? <TlsTab scan={scan} /> : null}
        {tab === 'services' ? <ServicesTab scan={scan} /> : null}
        {tab === 'sources' ? <SourcesTab scan={scan} /> : null}
        {tab === 'compare' ? <CompareTab scan={scan} /> : null}
        {tab === 'map' ? (
          <Card>
            <CardHead
              title={t('map.title')}
              subtitle={`${t('map.nodes', { count: scan.graph.nodes.length })} · ${t('map.edges', { count: scan.graph.edges.length })}`}
            />
            <GraphView data={scan.graph} height={540} />
          </Card>
        ) : null}
      </div>

      {exportOpen ? (
        <Modal
          title={t('results.exportTitle')}
          onClose={() => setExportOpen(false)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setExportOpen(false)}>
                {t('common.cancel')}
              </button>
              <button className="btn primary" onClick={() => void runExport()} disabled={exporting}>
                {exporting ? <span className="spinner xs" /> : <IconExternal size={14} />}
                {exporting ? t('results.exporting') : t('reports.generate')}
              </button>
            </>
          }
        >
          <p className="small muted">{t('results.exportDesc')}</p>
          <Segmented
            value={format}
            onChange={setFormat}
            options={[
              { value: 'pdf', label: t('results.exportPdf') },
              { value: 'csv', label: t('results.exportCsv') },
              { value: 'json', label: t('results.exportJson') }
            ]}
          />
          <div style={{ marginTop: 14 }}>
            <Switch checked={includeEvidence} onChange={setIncludeEvidence} label={t('results.includeEvidence')} />
          </div>
          <p className="tiny muted">{t('reports.pdfNote')}</p>
        </Modal>
      ) : null}

      {deleteOpen ? (
        <Modal
          title={t('results.delete')}
          onClose={() => setDeleteOpen(false)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setDeleteOpen(false)}>
                {t('common.cancel')}
              </button>
              <button className="btn danger" onClick={() => void remove()}>
                {t('common.delete')}
              </button>
            </>
          }
        >
          <p>{t('common.confirmDelete')}</p>
          <p className="small muted">{scan.domain} · {formatDateTime(scan.startedAt)}</p>
        </Modal>
      ) : null}
    </div>
  )
}
