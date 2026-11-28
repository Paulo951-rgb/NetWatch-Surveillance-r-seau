import Database from 'better-sqlite3'
import { dirname } from 'node:path'
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'

export type SqliteDatabase = Database.Database

/**
 * Schéma normalisé. Les entités listables (technologies, DNS, certificats,
 * infrastructure, services, relations, constats, changements, sources) ont
 * chacune leur table. Les objets composites d'une analyse (identité, réponse
 * HTTP, scores) sont conservés en JSON dans `scans` : ils décrivent un
 * instantané complet et ne sont pas interrogés séparément.
 */
const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS domains (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host TEXT NOT NULL UNIQUE,
  root_domain TEXT NOT NULL,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  scan_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_domains_root ON domains(root_domain);

CREATE TABLE IF NOT EXISTS scans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  domain_id INTEGER NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  host TEXT NOT NULL,
  root_domain TEXT NOT NULL,
  requested_url TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  status TEXT NOT NULL,
  trigger TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  score INTEGER,
  http_status INTEGER,
  final_url TEXT,
  https_enforced INTEGER,
  error TEXT,
  source_total INTEGER NOT NULL DEFAULT 0,
  source_failures INTEGER NOT NULL DEFAULT 0,
  registrar TEXT,
  registered_at INTEGER,
  expires_at INTEGER,
  dnssec INTEGER,
  identity_json TEXT,
  http_json TEXT,
  scores_json TEXT,
  graph_json TEXT,
  count_technologies INTEGER NOT NULL DEFAULT 0,
  count_dns INTEGER NOT NULL DEFAULT 0,
  count_certificates INTEGER NOT NULL DEFAULT 0,
  count_services INTEGER NOT NULL DEFAULT 0,
  count_subdomains INTEGER NOT NULL DEFAULT 0,
  count_findings INTEGER NOT NULL DEFAULT 0,
  count_ips INTEGER NOT NULL DEFAULT 0,
  count_relationships INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_scans_host ON scans(host, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_scans_started ON scans(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_scans_domain ON scans(domain_id, started_at DESC);

CREATE TABLE IF NOT EXISTS technologies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  signature_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  version TEXT,
  version_confidence TEXT,
  confidence TEXT NOT NULL,
  method TEXT NOT NULL,
  description TEXT,
  evidence_json TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_technologies_scan ON technologies(scan_id);
CREATE INDEX IF NOT EXISTS idx_technologies_name ON technologies(name);

CREATE TABLE IF NOT EXISTS dns_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  value TEXT NOT NULL,
  ttl INTEGER,
  priority INTEGER,
  source TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_dns_scan ON dns_records(scan_id);
CREATE INDEX IF NOT EXISTS idx_dns_type ON dns_records(type);

CREATE TABLE IF NOT EXISTS certificates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  host TEXT NOT NULL,
  port INTEGER NOT NULL,
  state TEXT NOT NULL,
  subject TEXT,
  issuer TEXT,
  issuer_org TEXT,
  serial_number TEXT,
  valid_from INTEGER,
  valid_to INTEGER,
  days_remaining INTEGER,
  alt_names_json TEXT NOT NULL DEFAULT '[]',
  key_type TEXT,
  key_bits INTEGER,
  signature_algorithm TEXT,
  fingerprint_sha256 TEXT,
  fingerprint_sha1 TEXT,
  protocol TEXT,
  cipher TEXT,
  self_signed INTEGER NOT NULL DEFAULT 0,
  errors_json TEXT NOT NULL DEFAULT '[]',
  chain_json TEXT NOT NULL DEFAULT '[]',
  source TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_certificates_scan ON certificates(scan_id);

CREATE TABLE IF NOT EXISTS infrastructure (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  ip TEXT NOT NULL,
  version INTEGER NOT NULL,
  asn INTEGER,
  asn_name TEXT,
  org TEXT,
  country TEXT,
  prefix TEXT,
  registry TEXT,
  reverse_dns TEXT,
  provider TEXT,
  provider_kind TEXT NOT NULL,
  role TEXT NOT NULL,
  confidence TEXT NOT NULL,
  source TEXT NOT NULL,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_infrastructure_scan ON infrastructure(scan_id);
CREATE INDEX IF NOT EXISTS idx_infrastructure_ip ON infrastructure(ip);

CREATE TABLE IF NOT EXISTS external_services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  category TEXT NOT NULL,
  resource TEXT NOT NULL,
  method TEXT NOT NULL,
  confidence TEXT NOT NULL,
  evidence_json TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_services_scan ON external_services(scan_id);

CREATE TABLE IF NOT EXISTS relationships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  relation TEXT NOT NULL,
  source TEXT NOT NULL,
  confidence TEXT NOT NULL,
  UNIQUE (scan_id, from_id, to_id, relation)
);
CREATE INDEX IF NOT EXISTS idx_relationships_scan ON relationships(scan_id);

CREATE TABLE IF NOT EXISTS findings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  rule_id TEXT NOT NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  explanation TEXT NOT NULL,
  recommendation TEXT NOT NULL,
  limitations TEXT NOT NULL,
  confidence TEXT NOT NULL,
  evidence_json TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_findings_scan ON findings(scan_id);
CREATE INDEX IF NOT EXISTS idx_findings_severity ON findings(severity);

CREATE TABLE IF NOT EXISTS scan_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  previous_scan_id INTEGER NOT NULL,
  section TEXT NOT NULL,
  change_key TEXT NOT NULL,
  label TEXT NOT NULL,
  before_value TEXT,
  after_value TEXT,
  kind TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_changes_scan ON scan_changes(scan_id);

CREATE TABLE IF NOT EXISTS monitoring (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  domain_id INTEGER NOT NULL UNIQUE REFERENCES domains(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 1,
  interval_hours INTEGER NOT NULL DEFAULT 24,
  created_at INTEGER NOT NULL,
  last_run_at INTEGER,
  next_run_at INTEGER,
  last_scan_id INTEGER,
  last_score INTEGER,
  last_status TEXT,
  notify INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS scan_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL,
  label TEXT NOT NULL,
  state TEXT NOT NULL,
  url TEXT,
  fetched_at INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  cached INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  note TEXT,
  UNIQUE (scan_id, source_id)
);
CREATE INDEX IF NOT EXISTS idx_sources_scan ON scan_sources(scan_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`

const MIGRATIONS: ((db: SqliteDatabase) => void)[] = [
  (db) => {
    db.exec(SCHEMA_V1)
  }
]

export const SCHEMA_VERSION = MIGRATIONS.length

export function migrate(db: SqliteDatabase): void {
  const current = Number(db.pragma('user_version', { simple: true }) ?? 0)
  for (let version = current; version < MIGRATIONS.length; version++) {
    const apply = db.transaction(() => {
      MIGRATIONS[version](db)
      db.pragma(`user_version = ${version + 1}`)
    })
    apply()
  }
}

export async function backupDatabase(db: SqliteDatabase, destination: string): Promise<number> {
  await db.backup(destination)
  return statSync(destination).size
}

export function replaceDatabaseFile(source: string, target: string): void {
  copyFileSync(source, target)
  for (const suffix of ['-wal', '-shm']) rmSync(`${target}${suffix}`, { force: true })
}

export interface OpenDatabaseOptions {
  readonly?: boolean
  inMemory?: boolean
  recoverCorrupt?: boolean
}

export interface IntegrityReport {
  ok: boolean
  messages: string[]
  sizeBytes: number
  pageCount: number
}

export function integrityCheck(db: SqliteDatabase): IntegrityReport {
  const rows = db.pragma('quick_check') as { quick_check?: string }[]
  const messages = rows
    .map((row) => row.quick_check ?? Object.values(row)[0])
    .filter((value): value is string => typeof value === 'string')
  const pageCount = Number(db.pragma('page_count', { simple: true }) ?? 0)
  const pageSize = Number(db.pragma('page_size', { simple: true }) ?? 0)
  return {
    ok: messages.length === 1 && messages[0].toLowerCase() === 'ok',
    messages,
    pageCount,
    sizeBytes: pageCount * pageSize
  }
}

function quarantine(file: string): string | null {
  if (!existsSync(file)) return null
  const target = `${file}.corrupt-${Date.now()}`
  try {
    renameSync(file, target)
    return target
  } catch {
    return null
  }
}

export function openDatabase(path: string, options: OpenDatabaseOptions = {}): SqliteDatabase {
  const isFile = !options.inMemory && path !== ':memory:'
  if (isFile) mkdirSync(dirname(path), { recursive: true })

  const connect = (): SqliteDatabase => {
    const db = new Database(path, { readonly: options.readonly ?? false })
    try {
      db.pragma('journal_mode = WAL')
      db.pragma('synchronous = NORMAL')
      db.pragma('foreign_keys = ON')
      db.pragma('busy_timeout = 5000')
      if (!options.readonly) migrate(db)
      return db
    } catch (error) {
      // Windows refuse de renommer un fichier encore ouvert : sans cette fermeture,
      // une base corrompue ne pourrait jamais être mise de côté.
      try {
        db.close()
      } catch {
        // handle déjà invalidé par l'erreur SQLite
      }
      throw error
    }
  }

  if (!isFile || options.readonly || options.recoverCorrupt === false) return connect()

  try {
    const db = connect()
    const report = integrityCheck(db)
    if (!report.ok) {
      db.close()
      throw new Error(`Base corrompue : ${report.messages.join('; ')}`)
    }
    return db
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!/corrupt|malformed|not a database/i.test(message)) throw error
    quarantine(path)
    quarantine(`${path}-wal`)
    quarantine(`${path}-shm`)
    return connect()
  }
}
