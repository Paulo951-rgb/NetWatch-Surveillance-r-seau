# Architecture — InternetDNA

## 1. Principes

1. **Aucune donnée inventée.** Une source indisponible produit un état vide/erreur, jamais une valeur de remplacement.
2. **Séparation des responsabilités.** Renderer sans Node, main sans HTML, connecteurs indépendants, parseurs purs.
3. **Traçabilité.** Chaque observation porte sa source, sa date et sa confiance.
4. **Défense avant fonctionnalité.** Validation stricte, limites de taille/débit, pas d’accès privé.
5. **Tests hors ligne.** Aucun test automatisé ne dépend d’un service Internet.

## 2. Processus et isolation

```
┌────────────────────┐      IPC typé (src/shared/ipc.ts)      ┌────────────────────┐
│ Renderer (React)   │ ─────────────────────────────────────▶ │ Main Electron      │
│ contextIsolation   │ ◀───────────────────────────────────── │ SQLite + réseau    │
│ sandbox, no Node   │        preload minimal exposé           │ connecteurs        │
└────────────────────┘                                          └────────────────────┘
```

- `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`.
- `preload/index.ts` n’expose que `window.internetdna` (API blanche, pas d’objet Node).
- `src/main/ipc.ts` revalide chaque entrée (identifiants entiers, bornes, chaînes) et renvoie des erreurs courtes.
- Ajouter un canal implique : `src/shared/ipc.ts` → `src/preload/index.ts` → handler main → type `window.internetdna` côté renderer.

## 3. Assemblage

`src/main/context.ts` construit :

- la base SQLite (`data/database.ts`) et ses dépôts (`ScanRepository`, `MonitoringRepository`, `SettingsStore`) ;
- les connecteurs réseau (`services/net/*`) partageant un `HttpClient` défensif ;
- `AnalyzerService` (orchestration) ;
- `Scheduler` (surveillances périodiques, purge) ;
- le nettoyage/arrêt (fermeture base, timers).

`src/main/index.ts` crée la fenêtre, la zone de notification, le menu, applique les paramètres de session,
charge le renderer et gère la capture de développement.

## 4. Contrat de données

`src/shared/types.ts` définit les objets échangés :

- `Target` : URL normalisée (`url`, `host`, `rootDomain`, `scheme`, `port`).
- `ScanSummary` / `ScanDetail` : synthèse listable + détail complet d’une analyse.
- `DomainIdentity`, `Technology`, `DnsRecord`, `CertificateInfo`, `InfrastructureNode`, `ExternalService`,
  `Relationship`, `Finding`, `ScoreReport`, `ChangeSummary`, `SourceReport`, `GraphData`.
- `MonitoringEntry`, `Settings`, `DashboardSnapshot`.

Chaque élément porte `source` et `confidence` lorsque pertinent. Les unions (`Confidence`,
`TechCategory`, `NodeCategory`, `RelationKind`, `Severity`) sont typées strictement.

## 5. Pipeline d’analyse

```
normalizeTarget(input)
  └─ refus : schéma, TLD spécial, IP privée/réservée, port non autorisé, identifiants

ScanRepository.create(...)  (statut running)

DNS :
  query(root, A/AAAA/MX/NS/TXT/CAA/SOA/CNAME/DS/SRV)
  query(_dmarc.root, TXT)
  query(host, A/AAAA)
  fournisseurs DNS/MX déduits des NS/MX
  SPF/DMARC analysés par des parseurs purs

En parallèle, sources indépendantes :
  RDAP domaine (registrar, dates, statuts, DNSSEC)
  TLS (handshake réel, certificat, chaîne, SAN, protocole)
  HTTP (document unique, en-têtes, HTML, ressources, contrôle HTTP→HTTPS)
  crt.sh (noms CT filtrés, résolution publique vérifiée)
  RDAP IP + ASN + reverse DNS pour chaque adresse publique

Corrélation :
  infrastructure (ASN, préfixe, registre, CDN/cloud, anyrole/role)
  technologies (signatures locales sur en-têtes/HTML/scripts/cookies/méta)
  services tiers (ressources externes + catalogue)
  graphe (nœuds/arêtes vérifiés)
  changement vs analyse précédente
  constats (27 règles)
  score (5 dimensions)

ScanRepository.saveResults + finish(status complete|partial|failed)
IPC → renderer
```

### Progression

`AnalysisProgress` diffuse des phases réelles (`prepare`, `dns`, `registration`, `tls`, `http`,
`subdomains`, `infrastructure`, `correlate`, `persist`) avec `completed/total` et un pourcentage calculé.
Aucune animation artificielle : le pourcentage suit l’achèvement effectif des tâches.

### Échec partiel

Chaque tâche asynchrone possède un `catch` local qui ajoute un `SourceReport` en erreur. Une panne de
crt.sh, TLS ou RDAP ne fait pas échouer l’analyse entière : elle devient `partial`. `failed` est réservé
aux erreurs d’orchestration/persistance inattendues.

## 6. Client HTTP défensif

`src/main/services/net/http.ts` :

- `normalizeTarget` puis `resolvePublic` (résolution + `assessIp`) ;
- adresse validée **épinglée** via une fonction `lookup` personnalisée (compatible `all: true` de Node 22+) ;
- chaque redirection repasse par `resolvePublic` ;
- limites : timeout ≤ 60 s, corps ≤ 8 Mio, 5 redirections, en-têtes ≤ 32 Kio, valeurs tronquées ;
- `accept-encoding: identity` pour éviter les bombes de décompression, tout en décodant gzip/deflate/br
  si un serveur en renvoie ;
- erreurs typées (`HttpErrorCode`) : `invalid-url`, `blocked-target`, `dns-failure`, `timeout`,
  `too-large`, `redirect-limit`, `http-status`, `tls`, `network`, `parse`.

## 7. Connecteurs

| Fichier | Rôle | Notes |
|---|---|---|
| `dns.ts` | DoH Cloudflare puis Google | cache TTL, rate limiter, parseur `parseDohAnswer`, SPF/DMARC purs |
| `rdap.ts` | RDAP domaine et IP via `rdap.org` | normalisation des dates, vCard, préfixe CIDR, registre déduit de l’URL |
| `asn.ts` | ipinfo.io | parse `AS<num> <nom>`, organisation, pays, anycast |
| `ct.ts` | crt.sh | nettoyage des jokers, déduplication, filtre du domaine racine, plafond |
| `tls.ts` | handshake TLS direct | `X509Certificate`, `checkHost`, chaîne, `stateOf`, erreurs explicites |
| `http.ts` | document HTML | taille, redirections, en-têtes, cookies (noms seulement) |

Chaque opération renvoie `{ data, report }` via `runConnector` : état `ok|error|disabled`, durée,
tentatives, cache, message court. Aucune exception non gérée ne remonte au renderer.

## 8. Score

`computeScore` calcule cinq dimensions pondérées :

| Dimension | Poids | Exemples de critères |
|---|---|---|
| Infrastructure | 0,20 | résolution, ASN, organisation, pays, hébergeur, NS |
| Configurations publiques | 0,25 | HTTPS, HSTS, CSP, nosniff, frame, SPF, DMARC, CAA, DNSSEC |
| Visibilité technologique | 0,15 | HTML, serveur, framework, CMS, volume, CDN, services |
| Qualité des certificats | 0,25 | présence, validité, renouvellement > 30 j, confiance, nom, TLS, clé |
| Complétude | 0,15 | succès DNS, RDAP, TLS, HTTP, ASN, CT |

- Un critère non évaluable vaut `null` et est exclu du calcul.
- Une dimension sans critère évaluable vaut `null`.
- Le score global n’est calculé que si au moins deux dimensions sont évaluables.
- La couverture = sources `ok` / sources non désactivées.
- Aucun score n’est inventé : l’interface affiche un état inconnu si les données manquent.

## 9. Constats

`findings.ts` regroupe des règles par domaine :

- TLS : expiré, expirant, autosigné, nom incohérent, chaîne non fiable, clé faible, protocole obsolète ;
- DNS : SPF/DMARC absents, DMARC `p=none`, CAA absent, DNSSEC non signé, SOA/NS incohérents, adresse non publique ;
- HTTP : site injoignable, HTTPS non forcé ;
- En-têtes : HSTS, CSP, CSP unsafe-inline, nosniff, frame, referrer, permissions, version divulguée ;
- Technologies : PHP EOL, jQuery obsolète ;
- Changements : changement d’infrastructure (gravité `info`).

Chaque constat contient `ruleId`, catégorie, gravité, titre, description, explication, preuves, recommandation,
limites et confiance. Le tri est stable : gravité puis titre.

## 10. Graphe

`buildGraph` ne crée un nœud/arête que si la donnée source existe. Relations nommées :
`résout vers`, `utilise le DNS de`, `hébergé chez`, `charge depuis`, `utilise`, `présente le certificat`,
`délègue à`, `annonce`, `appartient à`.

`layoutGraph` produit une disposition radiale **déterministe** (pas de simulation aléatoire) :
domaine au centre, anneaux par catégorie, déphasage par anneau, échelle bornée au cadre. Le rendu SVG
gère zoom, pan, recherche, filtres, sélection et export PNG/SVG ; le rapport HTML dessine une version
statique via la même disposition.

## 11. Persistance

Tables : `domains`, `scans`, `technologies`, `dns_records`, `certificates`, `infrastructure`,
`external_services`, `relationships`, `findings`, `scan_changes`, `monitoring`, `scan_sources`, `settings`.

- Les objets composites (identité, HTTP, score, graphe) sont stockés en JSON dans `scans`, car ils
  décrivent un instantané complet et ne sont pas interrogés séparément.
- Les entités listables/filtrables ont leur propre table avec clé étrangère `scan_id` et index.
- Migrations versionnées via `PRAGMA user_version`.
- Suppression d’un scan : cascade sur les tables filles ; les domaines sont recalculés.
- Surveillance : contrainte d’unicité par domaine, mise à jour idempotente, intervalle borné 1–168 h.

## 12. Exports

- **JSON** : `ScanDetail` complet, métadonnées de génération.
- **CSV** : sections séparées par des commentaires `#`, échappement RFC 4180 (`;`), preuves optionnelles.
- **PDF** : `report-html.ts` génère un document HTML autonome (CSS inline, CSP, aucune ressource distante)
  puis Electron l’imprime en PDF via `webContents.printToPDF`. Une carte SVG statique, les constats, les
  recommandations et les sources sont inclus.

## 13. Internationalisation et thèmes

- Dictionnaires typés `fr.ts` / `en.ts` : toute clé absente de `en` casse le typecheck.
- `translate()` interpole `{var}` et retombe sur le français puis sur la clé.
- Thèmes via variables CSS (`styles/tokens.css`) ; aucun composant ne code une couleur en dur (hors palettes
  de graphiques documentées).

## 14. Tests

| Fichier | Couverture |
|---|---|
| `target.test.ts` | normalisation, refus SSRF, ports/TLD |
| `dns.test.ts` | DoH, SPF/DMARC, fournisseurs, TTL |
| `rdap.test.ts` / `ct.test.ts` | RDAP, ASN, CT, SAN |
| `analysis.test.ts` | signatures, versions, services |
| `quality.test.ts` | constats, score, absence de données |
| `diff-graph.test.ts` | changements, graphe, disposition |
| `storage.test.ts` | migrations, dépôts, surveillance, paramètres |
| `export.test.ts` / `i18n.test.ts` | exports, échappement, parité FR/EN |
| `analyzer.test.ts` | pipeline complet avec connecteurs simulés, échecs partiels, concurrence |

Les fixtures et réponses simulées vivent dans `tests/fixtures` et `tests/factories.ts`.

## 15. Build

`electron-vite` compile trois cibles (`main`, `preload`, `renderer`) dans `out/`. `electron-builder`
produit NSIS + portable Windows, AppImage Linux, DMG macOS. `better-sqlite3` est en N-API :
`npmRebuild: false`, binaires multi-plateformes inclus, packaging croisé possible.
