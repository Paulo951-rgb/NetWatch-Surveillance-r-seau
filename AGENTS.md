# Notes pour les agents — InternetDNA

Application Electron + React + TypeScript d’analyse OSINT **passive** de sites publics.
Le dépôt s’appelle encore `NetWatch-Surveillance-r-seau` (nom historique) ; le produit et le paquet
s’appellent **InternetDNA**.

## Commandes

```bash
npm ci                 # dépendances
npm run dev            # electron-vite dev (rechargement à chaud)
npm run build          # compile main + preload + renderer dans out/
npm run typecheck      # tsc strict (node puis web)
npm test               # Vitest : 161 tests, aucun réseau réel
npm run icons          # régénère build/icon.* et resources/{icon,tray}.png
npm run dist:win       # NSIS + portable x64 (electron-builder)
npm run dist:win:portable
npm run dist:linux     # AppImage
```

## Règles du projet

* **Aucune donnée simulée dans l’application.** Une source indisponible renvoie `null`/vide et l’UI
  affiche un état explicite. Les valeurs de démonstration sont interdites hors tests.
* **Aucune commande shell.** Les accès réseau passent par `HttpClient` (`services/net/http.ts`) et des
  arguments validés. Toute entrée est normalisée (`normalizeTarget`, `assessIp`).
* **Jamais de cible privée.** Refus des IP privées/loopback/link-local/réservées, TLD spéciaux,
  schémas non HTTP, identifiants dans l’URL et ports hors 80/443/8080/8443.
* **IPC validé.** Ajouter un canal = `src/shared/ipc.ts` + `src/preload/index.ts` + handler
  `src/main/ipc.ts` + type `window.internetdna` dans `src/renderer/src/global.d.ts`.
* **i18n typée.** Toute clé doit exister dans `fr.ts` **et** `en.ts` (`en` est typé sur `fr`).
* **Thèmes.** Utiliser les variables de `styles/tokens.css` ; ne pas coder de couleur en dur dans un
  composant (les palettes de graphiques sont centralisées et documentées).
* **Connecteurs isolés.** Une source qui échoue ajoute un `SourceReport` `error` et l’analyse devient
  `partial`. Ne jamais interrompre tout le pipeline pour une source secondaire.

## Architecture utile

* `src/main/context.ts` assemble base SQLite, dépôts, services, analyseur et planificateur.
* `src/main/analysis/analyzer.ts` orchestre DNS → RDAP/ASN/TLS/HTTP/CT → corrélation → graphe → diff →
  constats → score → persistance. Chaque tâche asynchrone a son `catch`.
* `src/main/services/net/*` : `http` (client défensif), `dns` (DoH + parseurs), `rdap`, `asn`, `ct`,
  `tls`, `ratelimit`, `cache`, `result`.
* `src/shared/graph-layout.ts` : disposition radiale déterministe, déphasage par anneau, mise à l’échelle.
* `src/main/export/report-html.ts` : rapport HTML autonome (CSS inline, CSP, SVG statique) imprimé en PDF.
* Base : `~/.config/InternetDNA/internetdna.db` sur Linux ; migrations via `PRAGMA user_version`.

## Pièges connus (vérifiés)

* **DNS personnalisé Node 22+** : `lookup` peut être appelé avec `{ all: true }`. Le callback doit alors
  renvoyer un tableau `{ address, family }[]` ; sinon on obtient `Invalid IP address: undefined`.
* **`X509Certificate.checkHost`** renvoie le nom correspondant en cas de succès, `undefined` en cas
  d’échec. Tester `!hostnameMatch`, jamais la vérité de la valeur.
* **SOA vs NS** : normaliser les noms (minuscules, point final retiré) avant comparaison.
* **SPF/DMARC** ne sont évalués que si des MX publics existent ; ne pas produire de constat sur un
  domaine sans messagerie.
* **CAA** ne doit pas produire de faux constat quand la zone DNS n’a pas répondu (`dns.length === 0`).
* **Pas de score sans données** : un critère non évaluable vaut `null`, jamais `false` ; une analyse sans
  source ne doit pas afficher un score inventé.
* **Analyse concurrente** : `AnalyzerService` est verrouillé (`code: busy`). Les tests doivent libérer
  explicitement un connecteur retardé.
* **Environnement sans `DISPLAY`** : Electron nécessite `xvfb-run -a`.
* **Tests hors ligne** : ne jamais ajouter d’appel réseau dans la suite `npm test`. Pour une vérification
  réelle, créer un test temporaire puis le supprimer, ou utiliser l’UI.

## Vérification visuelle (sans écran)

```bash
sudo apt-get install -y xvfb   # si absent
npm run build
INTERNETDNA_CAPTURE=/tmp/ui.png \
INTERNETDNA_CAPTURE_ROUTES="/dashboard,/new,/history,/map" \
INTERNETDNA_CAPTURE_DELAY=2500 \
INTERNETDNA_CAPTURE_WIDTH=1440 INTERNETDNA_CAPTURE_HEIGHT=950 \
xvfb-run -a npx electron . --no-sandbox
```

Options : `_ROUTE` (une page), `_ROUTES` (plusieurs, suffixes ajoutés), `_SCROLL` (pixels).
La capture est un crochet de développement : l’application capture puis quitte.

Pour vérifier un binaire empaqueté : `xvfb-run -a ./release/linux-unpacked/internetdna --no-sandbox`
(ou le portable Windows sous wine).

## Packaging Windows depuis Linux

`npm run dist:win` sous Linux exige **wine64 + wine32:i386 + Xvfb** :

```bash
sudo dpkg --add-architecture i386 && sudo apt-get update
sudo apt-get install -y wine64 wine32:i386 xvfb
rm -rf ~/.wine && xvfb-run -a wineboot -i
xvfb-run -a npm run dist:win
```

Diagnostics rencontrés : `spawn wine ENOENT` → wine absent ; `nodrv_CreateWindow` → pas de X ;
`failed to load C:\windows\syswow64\ntdll.dll c0000135` → préfixe 32 bits cassé (recréer avec Xvfb).

Contrôle : `7za l release/InternetDNA-*-setup.exe` doit lister `$PLUGINSDIR/app-64.7z` et
`$R0/Uninstall InternetDNA.exe`.

## Documentation

* `README.md` — présentation, sources, sécurité, packaging.
* `SECURITY.md` — modèle de menace et signalement.
* `docs/ARCHITECTURE.md` — pipeline, schéma, contrat IPC.
* `docs/GUIDE.md` — guide utilisateur FR.
