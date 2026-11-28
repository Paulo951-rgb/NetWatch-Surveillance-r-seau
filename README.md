# InternetDNA

**Cartographie d’identité numérique et analyse OSINT défensive de sites publics.**

InternetDNA transforme des informations techniques dispersées — DNS, RDAP, ASN, certificats TLS,
en-têtes HTTP, technologies, services tiers, sous-domaines publics — en une carte d’identité
interactive, datée et sourcée.

> **Périmètre strictement passif et défensif.** InternetDNA ne réalise aucune intrusion, aucun exploit,
> aucun bruteforce, aucun contournement d’authentification et aucun scan agressif de ports. Seules des
> ressources publiques sont consultées, avec des limites de débit, de taille et de temps.

---

## Sommaire

- [Ce que fait InternetDNA](#ce-que-fait-internetdna)
- [Ce qu’il ne fait pas](#ce-quil-ne-fait-pas)
- [Fonctionnalités](#fonctionnalités)
- [Démarrage rapide](#démarrage-rapide)
- [Compilation et packaging](#compilation-et-packaging)
- [Architecture](#architecture)
- [Sources de données](#sources-de-données)
- [Sécurité et vie privée](#sécurité-et-vie-privée)
- [Données locales](#données-locales)
- [Tests](#tests)
- [Limites connues](#limites-connues)
- [Documentation](#documentation)
- [English summary](#english-summary)
- [Licence](#licence)

---

## Ce que fait InternetDNA

À partir d’un domaine public (`example.com`, `https://github.com`), l’application :

1. valide et normalise la cible (refus des adresses privées, locales, réservées et des schémas non HTTP) ;
2. collecte en parallèle les données de sources publiques indépendantes ;
3. corrèle les observations (adresse → ASN → hébergeur, certificat → hôte, ressource → service tiers) ;
4. détecte les changements par rapport à l’analyse précédente ;
5. produit des constats défensifs avec preuve, gravité, recommandation et limites ;
6. calcule l’**InternetDNA Score**, indice de visibilité et de complétude des informations observables ;
7. conserve l’historique localement dans SQLite et permet l’export PDF/JSON/CSV.

Chaque donnée conserve sa **source**, son **niveau de confiance** et sa **date de collecte**. Une donnée
inconnue reste explicitement inconnue : aucune valeur n’est inventée, aucune version n’est devinée.

## Ce qu’il ne fait pas

- Aucun test d’intrusion, aucune exploitation de vulnérabilité.
- Aucun scan de ports, aucune tentative d’authentification.
- Aucune cible privée, locale, loopback, link-local ou réservée.
- Aucun accès à des ressources internes ni contournement de protections.
- Aucune collecte de données personnelles ou d’informations non publiques.
- Aucune conclusion automatique de compromission : une anomalie n’est pas une preuve d’attaque.

---

## Fonctionnalités

| Module | Contenu |
|---|---|
| Identité du domaine | Domaine racine, sous-domaines CT, RDAP (registrar, dates, statuts, DNSSEC), NS, IPv4/IPv6, ASN, pays, hébergeur estimé |
| Empreinte technologique | En-têtes, HTML, métadonnées, scripts, cookies, signatures locales ; version uniquement si réellement exposée |
| SSL/TLS | Émetteur, sujet, SAN, validité, algorithme, clé, chaîne, protocole, cipher, erreurs, recommandations |
| DNS | A, AAAA, MX, NS, TXT, CAA, SOA, CNAME, DS, SRV ; SPF, DMARC, DKIM non recherché sans sélecteur public |
| Infrastructure | ASN, préfixe, registre, organisation, CDN/cloud, anycast, rôle (origine/CDN/intermédiaire/estimé) |
| Services externes | Catalogue de domaines tiers, méthode de détection (script, iframe, formulaire, en-tête, ressource) |
| Cartographie | Graphe SVG interactif : zoom, déplacement, recherche, filtres, sélection, export SVG/PNG |
| Historique | Analyses locales, comparaison automatique, chronologie, changements par section |
| Anomalies | 27 règles défensives (TLS, DNS, en-têtes, HTTPS, technologies obsolètes, changements) |
| Score | 5 dimensions expliquées + couverture des sources ; aucun score si les données manquent |
| Surveillance | Domaines suivis, fréquence 1–168 h, planification, notifications locales, activation/désactivation |
| Rapports | PDF (HTML autonome imprimé par Electron), JSON complet, CSV par section ; comparaison PDF/JSON entre deux analyses |
| Interface | 16 pages, FR/EN, thèmes sombre/clair, recherche globale, états vides/chargement/erreur, confirmations |

### Pages

Tableau de bord · Nouvelle analyse · Résultats (Synthèse, Identité, Technologies, DNS, Infrastructure,
SSL/TLS, Services externes, Sources, Cartographie, Comparaison) · Historique · Surveillance · Rapports ·
Paramètres · À propos.

---

## Démarrage rapide

Prérequis : **Node.js 22+**, npm 10+, Linux/Windows/macOS.

```bash
npm ci
npm run dev          # interface Electron avec rechargement à chaud
```

Vérifications :

```bash
npm run typecheck    # TypeScript strict (main/preload + renderer)
npm test             # 161 tests (unitaires, stockage, sécurité, intégration hors ligne)
npm run build        # compilation main + preload + renderer dans out/
```

Analyse réelle depuis l’interface : ouvrez **Nouvelle analyse**, saisissez un domaine public, lancez.
La progression affichée correspond aux connecteurs réellement terminés ; une source en échec est
signalée sans interrompre l’analyse.

## Compilation et packaging

```bash
npm run build          # obligatoire avant packaging
npm run dist:win       # NSIS + portable x64 (Windows ou Linux avec wine + Xvfb)
npm run dist:linux     # AppImage x64
npm run icons          # régénère build/icon.* et resources/{icon,tray}.png
```

Artefacts produits dans `release/` :

- `InternetDNA-<version>-setup.exe` — installateur NSIS (dossier au choix, raccourcis, désinstallation) ;
- `InternetDNA-<version>-portable.exe` — exécutable portable sans installation ;
- `InternetDNA-<version>-x86_64.AppImage` — version Linux.

`better-sqlite3` 13 utilise N-API : les binaires des plateformes sont inclus dans le paquet npm,
`npmRebuild: false` est donc volontaire et le packaging croisé fonctionne sans toolchain C++.

### Packaging Windows depuis Linux

```bash
sudo dpkg --add-architecture i386 && sudo apt-get update
sudo apt-get install -y wine64 wine32:i386 xvfb
rm -rf ~/.wine && xvfb-run -a wineboot -i
xvfb-run -a npm run dist:win
```

Vérification : `7za l release/InternetDNA-*-setup.exe` doit lister `$PLUGINSDIR/app-64.7z` et
`$R0/Uninstall InternetDNA.exe`.

---

## Architecture

```
src/
├─ shared/                  Contrat commun (aucun accès Node)
│  ├─ types.ts              Types de domaine, scan, graphe, score, constats
│  ├─ ipc.ts                Canaux IPC typés + API exposée
│  ├─ target.ts             Normalisation/validation des URL et blocage SSRF
│  ├─ ipcheck.ts            Classification des adresses publiques/privées/réservées
│  └─ graph-layout.ts       Disposition radiale déterministe du graphe
├─ main/                    Processus principal Electron
│  ├─ index.ts              Fenêtre, tray, menu, session, capture de dev
│  ├─ context.ts            Assemblage base, dépôts, services, analyseur, planificateur
│  ├─ ipc.ts                Handlers IPC validés (aucun accès direct au renderer)
│  ├─ scheduler.ts          Tâches verrouillées : surveillances, purge
│  ├─ analysis/
│  │  ├─ analyzer.ts        Orchestration, progression réelle, persistance
│  │  ├─ http-analysis.ts   En-têtes, HTML, entités, ressources, contrôle HTTP→HTTPS
│  │  ├─ technologies.ts    Moteur de signatures (en-tête/HTML/script/cookie/méta/URL)
│  │  ├─ services.ts        Extraction des ressources et catalogue de services tiers
│  │  ├─ scoring.ts         5 dimensions pondérées + couverture
│  │  ├─ findings.ts        27 règles défensives triées par gravité
│  │  ├─ diff.ts            Comparaison section par section
│  │  └─ graph.ts           Nœuds/arêtes vérifiés + relations nommées
│  ├─ services/net/         Connecteurs indépendants : HTTP, DNS, RDAP, ASN, CT, TLS
│  ├─ data/                 SQLite, migrations, dépôts (scans, surveillance)
│  ├─ export/               HTML→PDF autonome, CSV
│  └─ settings/store.ts     Paramètres validés et persistés
├─ preload/index.ts         contextBridge : API minimale, contextIsolation activé
└─ renderer/                React + CSS tokens (aucun Node exposé)
```

Flux d’une analyse :

```
URL → normalizeTarget → vérification SSRF
    → DNS (DoH) ─┬→ RDAP domaine ─→ identité
                 ├→ RDAP IP/ASN ─→ infrastructure
                 ├→ TLS ────────→ certificat
                 ├→ HTTP ───────→ en-têtes/HTML/technologies/services
                 └→ crt.sh ─────→ sous-domaines vérifiés
    → corrélation → graphe → changements → constats → score → SQLite → IPC
```

Chaque connecteur est isolé (`runConnector`) : une erreur produit un `SourceReport` en état `error`,
jamais une valeur de remplacement. L’analyse reste `partial` si une source échoue, `complete` sinon.

---

## Sources de données

| Source | Usage | Limites |
|---|---|---|
| Cloudflare DNS over HTTPS (`cloudflare-dns.com/dns-query`) | DNS principal | rate limit local, timeout, taille bornée |
| Google Public DNS (`dns.google/resolve`) | DNS de secours | bascule automatique si indisponible |
| `rdap.org` → registres RDAP (ARIN, RIPE, APNIC, LACNIC, AFRINIC) | Enregistrement domaine et réseau IP | disponibilité variable selon TLD/RIR |
| `ipinfo.io` | ASN, organisation, pays, anycast | service public sans clé, quotas non garantis |
| `crt.sh` | Sous-domaines via Certificate Transparency | requêtes limitées, résultats plafonnés et filtrés |
| Poignée de main TLS directe | Certificat réellement présenté | ports 443/8443 uniquement dans le flux d’analyse |
| Document HTML public + en-têtes | Technologies, services, sécurité | une seule page, aucune ressource tierce téléchargée |
| Signatures locales | Technologies | base embarquée, versions jamais inventées |

Aucun fournisseur unique n’est obligatoire : DNS possède un secours, et toutes les autres sources sont
indépendantes. Une source indisponible est affichée comme telle dans l’onglet **Sources**.

---

## Sécurité et vie privée

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` pour le renderer, preload minimal.
- Validation systématique des entrées IPC et des URL ; erreurs courtes, sans fuite de chemins.
- Refus des cibles privées, loopback, link-local, multicast, documentation, réservées et TLD spéciaux.
- Résolution DNS contrôlée puis **épinglage de l’adresse validée** dans la connexion (anti-rebinding).
- Chaque redirection est revalidée ; nombre de sauts, taille, en-têtes et délais bornés.
- Aucun cookie, aucune session, aucune authentification : uniquement du contenu public.
- Aucune télémétrie, aucun compte, aucune clé API obligatoire.
- Journaux locaux sans secret ; base SQLite locale uniquement.

Voir [`SECURITY.md`](SECURITY.md) pour le modèle de menace et la politique de signalement.

## Données locales

| Élément | Windows | Linux | macOS |
|---|---|---|---|
| Base | `%APPDATA%\InternetDNA\internetdna.db` | `~/.config/InternetDNA/internetdna.db` | `~/Library/Application Support/InternetDNA/internetdna.db` |
| Journaux | `…\InternetDNA\logs` | `~/.config/InternetDNA/logs` | `…/InternetDNA/logs` |

La base contient `domains`, `scans`, `technologies`, `dns_records`, `certificates`, `infrastructure`,
`external_services`, `relationships`, `findings`, `scan_changes`, `monitoring`, `scan_sources`,
`settings`. Les migrations utilisent `PRAGMA user_version` ; une base corrompue est mise de côté avant
recréation. Aucune donnée n’est transmise à un serveur InternetDNA.

## Tests

```bash
npm test
```

161 tests hors ligne couvrent notamment :

- validation des cibles et blocage SSRF (`tests/target.test.ts`) ;
- parsing DNS/SPF/DMARC et fournisseurs (`tests/dns.test.ts`) ;
- RDAP, ASN, Certificate Transparency, SAN (`tests/rdap.test.ts`, `tests/ct.test.ts`) ;
- signatures technologiques et catalogue de services (`tests/analysis.test.ts`) ;
- score, constats et non-invention de données (`tests/quality.test.ts`) ;
- diff, graphe et disposition (`tests/diff-graph.test.ts`) ;
- SQLite, dépôts, surveillance, paramètres (`tests/storage.test.ts`) ;
- exports CSV/HTML et i18n (`tests/export.test.ts`, `tests/i18n.test.ts`) ;
- analyse complète avec connecteurs simulés (`tests/analyzer.test.ts`).

Les tests automatisés n’appellent **aucun service réseau réel**.

## Limites connues

- Les CDN masquent l’origine : InternetDNA distingue périphérie et origine sans prétendre localiser un serveur.
- Un certificat peut être valide pour le nom mais l’infrastructure rester mutualisée.
- `crt.sh` et les registres RDAP peuvent limiter ou retarder les réponses ; l’analyse reste partielle.
- DKIM n’est pas recherché sans sélecteur publiquement connu.
- La position géographique est celle du réseau déclaré, jamais une localisation physique certaine.
- Le score mesure la visibilité/complétude des données, **pas la sécurité réelle** du site.
- Les analyses sont ponctuelles : un changement observé n’implique ni incident ni compromission.

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — architecture, contrat IPC, schéma, pipeline.
- [`docs/GUIDE.md`](docs/GUIDE.md) — guide utilisateur pas à pas (FR).
- [`SECURITY.md`](SECURITY.md) — modèle de menace, limites, signalement.
- [`AGENTS.md`](AGENTS.md) — commandes et pièges pour les contributeurs/agents.

## English summary

InternetDNA is a defensive, passive OSINT desktop application (Electron + React + TypeScript + SQLite)
that maps the public digital identity of a website: DNS, RDAP/WHOIS, ASN, TLS certificates, HTTP
headers, technologies, third-party services, public subdomains, relation graph, findings, scoring,
change history, monitoring and PDF/JSON/CSV reports. It never performs intrusion, exploitation, port
scanning, authentication attempts or private-target access. All observations keep their source,
collection date and confidence; unavailable data stays empty. UI available in French and English.

## Licence

MIT — voir [`LICENSE`](LICENSE) si présent, sinon les termes MIT s’appliquent au dépôt.
