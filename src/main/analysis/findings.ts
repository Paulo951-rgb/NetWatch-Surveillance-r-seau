/**
 * Moteur de règles défensif.
 *
 * Chaque constat est fondé sur une preuve collectée. Une anomalie de
 * configuration n'est jamais présentée comme une compromission, et une
 * conclusion n'est jamais tirée au-delà de ce que la source permet d'affirmer.
 */

import type {
  CertificateInfo,
  ChangeSummary,
  DnsRecord,
  DomainIdentity,
  Finding,
  HttpSummary,
  InfrastructureNode,
  Technology
} from '@shared/types'
import type { Target } from '@shared/target'
import { findTxtByPrefix, parseDmarcPolicy } from '../services/net/dns'

export interface FindingInput {
  target: Target
  identity: DomainIdentity | null
  dns: DnsRecord[]
  certificate: CertificateInfo | null
  http: HttpSummary | null
  httpsEnforced: boolean | null
  technologies: Technology[]
  infrastructure: InfrastructureNode[]
  changes: ChangeSummary | null
  now: number
}

const LIMITATIONS =
  'Constat établi à partir d’observations publiques ponctuelles. Il ne prouve ni une vulnérabilité exploitable ni une compromission.'

const SEVERITY_ORDER: Finding['severity'][] = ['high', 'medium', 'low', 'info']

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) =>
      SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) ||
      a.title.localeCompare(b.title)
  )
}

function finding(input: Omit<Finding, 'limitations'> & { limitations?: string }): Finding {
  return { limitations: input.limitations ?? LIMITATIONS, ...input }
}

function headerValue(http: HttpSummary | null, name: string): string | null {
  if (!http) return null
  return http.headers.find((header) => header.name.toLowerCase() === name)?.value ?? null
}

function evaluateCertificate(certificate: CertificateInfo | null, now: number): Finding[] {
  if (!certificate) return []
  const findings: Finding[] = []
  const host = `${certificate.host}:${certificate.port}`
  const evidence = [{ source: 'tls' as const, detail: `${host} · ${certificate.subject ?? 'sujet inconnu'}` }]

  if (certificate.validTo !== null && certificate.validTo < now) {
    findings.push(
      finding({
        ruleId: 'tls.certificate.expired',
        category: 'tls',
        severity: 'high',
        title: 'Certificat TLS expiré',
        description: 'Le certificat présenté n’est plus valide à la date de l’analyse.',
        explanation:
          'Un certificat expiré provoque des avertissements de sécurité dans les navigateurs et peut interrompre des intégrations automatiques.',
        evidence: [
          ...evidence,
          { source: 'tls', detail: `Expiration : ${new Date(certificate.validTo).toISOString()}` }
        ],
        recommendation: 'Renouveler le certificat et automatiser son renouvellement (ACME).',
        confidence: 'high'
      })
    )
  } else if (certificate.daysRemaining !== null && certificate.daysRemaining <= 30) {
    findings.push(
      finding({
        ruleId: 'tls.certificate.expiring',
        category: 'tls',
        severity: 'medium',
        title: 'Certificat TLS proche de l’expiration',
        description: `Le certificat expire dans ${certificate.daysRemaining} jour(s).`,
        explanation:
          'Un renouvellement non automatisé peut être oublié et provoquer une interruption de service.',
        evidence,
        recommendation: 'Planifier le renouvellement ou activer un renouvellement automatique.',
        confidence: 'high'
      })
    )
  }

  if (certificate.selfSigned) {
    findings.push(
      finding({
        ruleId: 'tls.certificate.self-signed',
        category: 'tls',
        severity: 'high',
        title: 'Certificat auto-signé',
        description: 'Le certificat est émis par lui-même et n’est pas ancré à une autorité reconnue.',
        explanation:
          'Les clients ne peuvent pas vérifier l’identité du serveur ; ils affichent un avertissement ou refusent la connexion.',
        evidence,
        recommendation: 'Utiliser un certificat délivré par une autorité de certification publique.',
        confidence: 'high'
      })
    )
  } else if (certificate.errors.length > 0) {
    const hostnameMismatch = certificate.errors.find((error) => error.startsWith('Nom d’hôte'))
    if (hostnameMismatch) {
      findings.push(
        finding({
          ruleId: 'tls.certificate.hostname-mismatch',
          category: 'tls',
          severity: 'high',
          title: 'Nom d’hôte absent du certificat',
          description: 'Le certificat ne couvre pas le nom d’hôte analysé.',
          explanation: 'Le navigateur refusera la connexion malgré une chaîne de certification valide.',
          evidence: [...evidence, { source: 'tls', detail: hostnameMismatch }],
          recommendation: 'Émettre un certificat couvrant tous les noms d’hôte servis.',
          confidence: 'high'
        })
      )
    }
    if (certificate.state === 'untrusted' && !hostnameMismatch) {
      findings.push(
        finding({
          ruleId: 'tls.certificate.untrusted',
          category: 'tls',
          severity: 'high',
          title: 'Chaîne de certification non reconnue',
          description: 'Le certificat n’est pas validé par le magasin de confiance du client.',
          explanation:
            'Une chaîne incomplète ou une autorité inconnue empêche la validation. Le détail dépend du client utilisé.',
          evidence: [
            ...evidence,
            ...certificate.errors.map((error) => ({ source: 'tls' as const, detail: error }))
          ],
          recommendation: 'Corriger la chaîne intermédiaire et utiliser une autorité reconnue.',
          confidence: 'medium'
        })
      )
    }
  }

  if (certificate.keyBits !== null && certificate.keyBits < 2048 && /rsa/i.test(certificate.keyType ?? '')) {
    findings.push(
      finding({
        ruleId: 'tls.key.weak',
        category: 'tls',
        severity: 'medium',
        title: 'Clé RSA de taille insuffisante',
        description: `La clé publique fait ${certificate.keyBits} bits.`,
        explanation: 'Les autorités publiques refusent désormais les clés RSA inférieures à 2048 bits.',
        evidence: [
          ...evidence,
          { source: 'tls', detail: `Clé ${certificate.keyType} ${certificate.keyBits} bits` }
        ],
        recommendation: 'Réémettre le certificat avec une clé RSA ≥ 2048 bits ou une clé ECDSA.',
        confidence: 'high'
      })
    )
  }

  if (certificate.protocol !== null && /TLSv1(?:\.1)?$/i.test(certificate.protocol)) {
    findings.push(
      finding({
        ruleId: 'tls.protocol.legacy',
        category: 'tls',
        severity: 'medium',
        title: 'Version TLS obsolète négociée',
        description: `La connexion a négocié ${certificate.protocol}.`,
        explanation:
          'TLS 1.0 et 1.1 sont dépréciés et ne satisfont plus les exigences de conformité courantes.',
        evidence: [
          ...evidence,
          { source: 'tls', detail: `${certificate.protocol} · ${certificate.cipher ?? ''}` }
        ],
        recommendation: 'Autoriser TLS 1.2 minimum et privilégier TLS 1.3.',
        confidence: 'high'
      })
    )
  }

  return findings
}

function evaluateDns(input: FindingInput, rootTxt: DnsRecord[]): Finding[] {
  const findings: Finding[] = []
  const hasMx = input.dns.some((record) => record.type === 'MX')
  const spf = findTxtByPrefix(input.dns, 'v=spf1')
  const dmarc = findTxtByPrefix(rootTxt, 'v=DMARC1')
  const policy = parseDmarcPolicy(dmarc)
  const ns = input.dns.filter((record) => record.type === 'NS')
  const soa = input.dns.find((record) => record.type === 'SOA')

  if (hasMx && !spf) {
    findings.push(
      finding({
        ruleId: 'dns.spf.missing',
        category: 'dns',
        severity: 'medium',
        title: 'Politique SPF absente',
        description: 'Des serveurs de messagerie sont publiés mais aucun enregistrement SPF n’a été trouvé.',
        explanation:
          'Sans SPF, la réception des messages usurpant le domaine est plus difficile à filtrer.',
        evidence: [{ source: 'doh-cloudflare', detail: 'Aucun TXT commençant par v=spf1' }],
        recommendation: 'Publier un enregistrement SPF couvrant uniquement les serveurs d’envoi légitimes.',
        confidence: 'high'
      })
    )
  }
  if (hasMx && !dmarc) {
    findings.push(
      finding({
        ruleId: 'dns.dmarc.missing',
        category: 'dns',
        severity: 'medium',
        title: 'Politique DMARC absente',
        description: 'Aucun enregistrement DMARC n’a été trouvé pour le domaine racine.',
        explanation: 'DMARC indique aux destinataires comment traiter les messages non authentifiés.',
        evidence: [
          {
            source: 'doh-cloudflare',
            detail: `Aucun TXT v=DMARC1 sur _dmarc.${input.target.rootDomain}`
          }
        ],
        recommendation:
          'Publier un enregistrement DMARC, d’abord en observation (p=none) puis en application progressive.',
        confidence: 'high'
      })
    )
  }
  if (dmarc && policy === 'none') {
    findings.push(
      finding({
        ruleId: 'dns.dmarc.monitor-only',
        category: 'dns',
        severity: 'low',
        title: 'DMARC en mode observation',
        description: 'La politique DMARC est p=none : aucun rejet n’est demandé.',
        explanation: 'Le mode observation permet de mesurer mais n’empêche pas l’usurpation.',
        evidence: [{ source: 'doh-cloudflare', detail: dmarc.slice(0, 200) }],
        recommendation: 'Après analyse des rapports, passer à p=quarantine puis p=reject.',
        confidence: 'high'
      })
    )
  }
  if (input.dns.length > 0 && input.dns.some((record) => record.type === 'CAA') === false) {
    findings.push(
      finding({
        ruleId: 'dns.caa.missing',
        category: 'dns',
        severity: 'info',
        title: 'Aucune restriction CAA',
        description: 'Le domaine n’indique pas quelles autorités peuvent délivrer ses certificats.',
        explanation: 'CAA limite le risque d’émission accidentelle ou abusive par une autre autorité.',
        evidence: [{ source: 'doh-cloudflare', detail: 'Aucun enregistrement CAA retourné' }],
        recommendation: 'Publier un enregistrement CAA listant les autorités utilisées.',
        confidence: 'medium'
      })
    )
  }
  if (input.identity?.registration?.dnssec === false) {
    findings.push(
      finding({
        ruleId: 'dns.dnssec.unsigned',
        category: 'dns',
        severity: 'info',
        title: 'DNSSEC non signé',
        description: 'Le registre indique que la zone n’est pas signée DNSSEC.',
        explanation:
          'DNSSEC protège contre la falsification des réponses DNS lorsque le résolveur le valide.',
        evidence: [{ source: 'rdap-domain', detail: 'delegationSigned = false' }],
        recommendation:
          'Activer DNSSEC chez le registraire et le fournisseur DNS après vérification de compatibilité.',
        confidence: 'medium'
      })
    )
  }
  const normalizeHost = (value: string): string => value.trim().replace(/\.$/, '').toLowerCase()
  const soaPrimary = soa ? normalizeHost(soa.value.split(/\s+/)[0] ?? '') : null
  if (ns.length > 0 && soaPrimary && !ns.some((record) => normalizeHost(record.value) === soaPrimary)) {
    findings.push(
      finding({
        ruleId: 'dns.soa.ns-inconsistent',
        category: 'dns',
        severity: 'low',
        title: 'Incohérence entre SOA et serveurs de noms',
        description: 'Le serveur primaire du SOA ne figure pas parmi les NS publiés.',
        explanation: 'Cela peut révéler une délégation mal entretenue ou une migration incomplète.',
        evidence: [
          { source: 'doh-cloudflare', detail: `SOA primaire : ${soa?.value ?? ''}` },
          ...ns.map((record) => ({ source: 'doh-cloudflare' as const, detail: `NS : ${record.value}` }))
        ],
        recommendation: 'Aligner l’enregistrement SOA sur les serveurs de noms réellement exploités.',
        confidence: 'medium'
      })
    )
  }
  return findings
}

function evaluateHttp(input: FindingInput): Finding[] {
  const findings: Finding[] = []
  if (!input.http) {
    findings.push(
      finding({
        ruleId: 'http.unreachable',
        category: 'http',
        severity: 'high',
        title: 'Page publique inaccessible',
        description: 'Le document HTML n’a pas pu être récupéré pendant l’analyse.',
        explanation:
          'Les technologies et les services ne peuvent pas être observés sans réponse HTTP exploitable.',
        evidence: [{ source: 'http', detail: 'Aucune réponse HTML' }],
        recommendation:
          'Vérifier le service, les règles de filtrage et l’éventuel blocage des clients automatisés.',
        confidence: 'medium'
      })
    )
    return findings
  }

  if (input.httpsEnforced === false) {
    findings.push(
      finding({
        ruleId: 'http.https.not-enforced',
        category: 'http',
        severity: 'medium',
        title: 'HTTP simple non redirigé vers HTTPS',
        description: 'La version HTTP du site ne redirige pas automatiquement vers HTTPS.',
        explanation:
          'Les premiers échanges peuvent circuler en clair et être modifiés par un intermédiaire.',
        evidence: [
          {
            source: 'http',
            detail: `Aucune redirection HTTPS observée depuis http://${input.target.host}/`
          }
        ],
        recommendation: 'Rediriger tout le trafic HTTP vers HTTPS avec un code 301 et activer HSTS.',
        confidence: 'high'
      })
    )
  }

  const hsts = headerValue(input.http, 'strict-transport-security')
  const noSniff = headerValue(input.http, 'x-content-type-options')
  const csp = headerValue(input.http, 'content-security-policy')
  const frame = headerValue(input.http, 'x-frame-options')
  const referrer = headerValue(input.http, 'referrer-policy')
  const permissions = headerValue(input.http, 'permissions-policy')

  if (input.http.scheme === 'https' && !hsts) {
    findings.push(
      finding({
        ruleId: 'headers.hsts.missing',
        category: 'headers',
        severity: 'low',
        title: 'En-tête HSTS absent',
        description: 'Le site ne demande pas aux navigateurs de n’utiliser que HTTPS pour ce domaine.',
        explanation:
          'Sans HSTS, une première requête en HTTP reste vulnérable à l’interception.',
        evidence: [{ source: 'http', detail: 'Aucun en-tête Strict-Transport-Security' }],
        recommendation:
          'Ajouter Strict-Transport-Security avec une durée longue, après validation du HTTPS.',
        confidence: 'high'
      })
    )
  }
  if (!csp) {
    findings.push(
      finding({
        ruleId: 'headers.csp.missing',
        category: 'headers',
        severity: 'low',
        title: 'Politique de sécurité du contenu absente',
        description: 'Aucune Content-Security-Policy n’est envoyée avec le document.',
        explanation:
          'La CSP réduit l’impact d’une injection de script en limitant les sources autorisées.',
        evidence: [{ source: 'http', detail: 'Aucun en-tête Content-Security-Policy' }],
        recommendation:
          'Définir une CSP en commençant par le mode rapport pour éviter les régressions.',
        confidence: 'high'
      })
    )
  } else if (/unsafe-inline/i.test(csp) && !/nonce-|sha(?:256|384|512)-/i.test(csp)) {
    findings.push(
      finding({
        ruleId: 'headers.csp.unsafe-inline',
        category: 'headers',
        severity: 'low',
        title: 'CSP permissive (unsafe-inline)',
        description: 'La politique autorise les scripts ou styles en ligne sans nonce ni empreinte.',
        explanation: 'unsafe-inline affaiblit fortement la protection contre l’injection de contenu.',
        evidence: [{ source: 'http', detail: csp.slice(0, 200) }],
        recommendation: 'Remplacer unsafe-inline par des nonces ou des empreintes.',
        confidence: 'medium'
      })
    )
  }
  if (!noSniff) {
    findings.push(
      finding({
        ruleId: 'headers.nosniff.missing',
        category: 'headers',
        severity: 'low',
        title: 'En-tête X-Content-Type-Options absent',
        description: 'Le navigateur peut deviner le type d’un fichier au lieu de suivre celui déclaré.',
        explanation: 'Ce comportement peut transformer un fichier inoffensif en script exécutable.',
        evidence: [{ source: 'http', detail: 'Aucun en-tête X-Content-Type-Options' }],
        recommendation: 'Ajouter « X-Content-Type-Options: nosniff ».',
        confidence: 'high'
      })
    )
  }
  if (!frame && !csp?.toLowerCase().includes('frame-ancestors')) {
    findings.push(
      finding({
        ruleId: 'headers.frame-protection.missing',
        category: 'headers',
        severity: 'low',
        title: 'Protection contre l’inclusion en cadre absente',
        description: 'Aucun X-Frame-Options et aucun frame-ancestors ne restreint l’intégration du site.',
        explanation:
          'Le site peut être affiché dans un cadre tiers, ce qui facilite certaines fraudes visuelles.',
        evidence: [{ source: 'http', detail: 'Aucune directive d’encadrement' }],
        recommendation: 'Ajouter X-Frame-Options: SAMEORIGIN ou une directive CSP frame-ancestors.',
        confidence: 'high'
      })
    )
  }
  if (!referrer) {
    findings.push(
      finding({
        ruleId: 'headers.referrer-policy.missing',
        category: 'headers',
        severity: 'info',
        title: 'Politique de référent absente',
        description: 'Le site ne précise pas quelles informations d’origine transmettre aux sites tiers.',
        explanation: 'Une politique absente peut transmettre l’URL complète à des services externes.',
        evidence: [{ source: 'http', detail: 'Aucun en-tête Referrer-Policy' }],
        recommendation: 'Ajouter Referrer-Policy: strict-origin-when-cross-origin.',
        confidence: 'high'
      })
    )
  }
  if (!permissions) {
    findings.push(
      finding({
        ruleId: 'headers.permissions-policy.missing',
        category: 'headers',
        severity: 'info',
        title: 'Permissions-Policy absent',
        description: 'Les API navigateur ne sont pas restreintes explicitement.',
        explanation:
          'Une politique explicite limite l’usage de la caméra, du micro ou de la géolocalisation par des tiers.',
        evidence: [{ source: 'http', detail: 'Aucun en-tête Permissions-Policy' }],
        recommendation: 'Ajouter une Permissions-Policy limitant les fonctionnalités non utilisées.',
        confidence: 'high'
      })
    )
  }

  const server = headerValue(input.http, 'server')
  if (server && /[a-z]+\/[0-9]+\.[0-9]+/i.test(server)) {
    findings.push(
      finding({
        ruleId: 'headers.version-disclosure',
        category: 'headers',
        severity: 'low',
        title: 'Version du serveur divulguée',
        description: `L’en-tête Server expose une version précise (${server.slice(0, 80)}).`,
        explanation:
          'Cette information facilite le ciblage, même si elle ne constitue pas une faille en soi.',
        evidence: [{ source: 'http', detail: `Server: ${server.slice(0, 120)}` }],
        recommendation:
          'Réduire la précision de l’en-tête Server sans casser les fonctions du serveur.',
        confidence: 'high'
      })
    )
  }

  const privateRecords = input.dns.filter(
    (record) => (record.type === 'A' || record.type === 'AAAA') && record.detail !== null
  )
  if (privateRecords.length > 0) {
    findings.push(
      finding({
        ruleId: 'dns.private-address',
        category: 'dns',
        severity: 'medium',
        title: 'Adresse non publique publiée dans le DNS',
        description:
          'Au moins un enregistrement A/AAAA pointe vers un espace d’adressage privé ou réservé.',
        explanation:
          'Cela peut être volontaire (vue interne, split-horizon) mais révèle une configuration à vérifier.',
        evidence: privateRecords.slice(0, 3).map((record) => ({
          source: record.source,
          detail: `${record.type} ${record.name} → ${record.value} (${record.detail ?? ''})`
        })),
        recommendation:
          'Vérifier si cette publication est intentionnelle et limiter la zone publique aux adresses publiques.',
        confidence: 'high'
      })
    )
  }

  return findings
}

function evaluateTechnology(input: FindingInput): Finding[] {
  const findings: Finding[] = []
  for (const technology of input.technologies) {
    if (!technology.version) continue
    const major = Number(technology.version.split('.')[0])
    if (technology.signatureId === 'php' && Number.isFinite(major) && major < 8) {
      findings.push(
        finding({
          ruleId: 'tech.php.eol',
          category: 'technology',
          severity: 'medium',
          title: 'Version de PHP en fin de support',
          description: `PHP ${technology.version} est exposé et n’est plus maintenu.`,
          explanation: 'Les versions PHP 5 et 7 ne reçoivent plus de correctifs de sécurité.',
          evidence: technology.evidence,
          recommendation: 'Migrer vers une version PHP activement maintenue.',
          confidence: 'high',
          limitations:
            'La version est celle annoncée par le serveur. La politique de support doit être vérifiée sur php.net à la date de l’analyse.'
        })
      )
    }
    if (technology.signatureId === 'jquery' && Number.isFinite(major) && major < 3) {
      findings.push(
        finding({
          ruleId: 'tech.jquery.legacy',
          category: 'technology',
          severity: 'low',
          title: 'Version de jQuery obsolète',
          description: `jQuery ${technology.version} est exposé.`,
          explanation: 'Les branches 1.x et 2.x ne sont plus maintenues par l’éditeur.',
          evidence: technology.evidence,
          recommendation: 'Mettre à jour vers jQuery 3.x ou supprimer la dépendance.',
          confidence: 'medium',
          limitations:
            'La version est déduite du nom de fichier chargé ; une version rétroportée est possible. Vérifier dans le code source.'
        })
      )
    }
  }
  return findings
}

function evaluateChanges(input: FindingInput): Finding[] {
  if (!input.changes) return []
  const significant = input.changes.entries.filter(
    (entry) =>
      entry.section === 'certificate' || entry.section === 'ip' || entry.section === 'infrastructure'
  )
  if (significant.length === 0) return []
  return [
    finding({
      ruleId: 'change.infrastructure',
      category: 'change',
      severity: 'info',
      title: 'Changement d’infrastructure depuis l’analyse précédente',
      description: `${significant.length} changement(s) d’adresse, de certificat ou d’infrastructure ont été observés.`,
      explanation:
        'Un changement n’est pas nécessairement une anomalie : il peut correspondre à une migration planifiée ou à un renouvellement de certificat.',
      evidence: significant.slice(0, 6).map((entry) => ({
        source: 'local',
        detail: `${entry.section} · ${entry.before ?? 'absent'} → ${entry.after ?? 'absent'}`
      })),
      recommendation:
        'Corréler ce changement avec les opérations planifiées connues de l’équipe responsable.',
      confidence: 'high',
      limitations:
        'Comparaison entre deux observations seulement ; un changement isolé ne permet pas de conclure à un incident.'
    })
  ]
}

export function evaluateFindings(input: FindingInput): Finding[] {
  const dmarcRecords = input.dns.filter(
    (record) =>
      record.name.toLowerCase() === `_dmarc.${input.target.rootDomain}` && record.type === 'TXT'
  )
  const findings = [
    ...evaluateCertificate(input.certificate, input.now),
    ...evaluateDns(input, dmarcRecords),
    ...evaluateHttp(input),
    ...evaluateTechnology(input),
    ...evaluateChanges(input)
  ]
  return sortFindings(findings)
}
