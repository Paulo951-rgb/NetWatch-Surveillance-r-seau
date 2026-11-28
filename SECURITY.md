# Sécurité — InternetDNA

## Positionnement

InternetDNA est un outil **d’analyse passive et défensive**. Il observe uniquement des informations
publiées sur Internet et ne cherche jamais à obtenir un accès, à contourner une protection ou à
exploiter un comportement applicatif.

## Ce que l’outil n’autorise pas

- tests d’intrusion, exploitation, fuzzing, injection, bruteforce ;
- scan de ports, découverte de services hors HTTP/HTTPS publics ;
- tentative d’authentification ou usage de cookies/sessions ;
- accès à des adresses privées, locales, loopback, link-local, multicast ou réservées ;
- suivi de redirections vers une destination non publique ;
- collecte de données personnelles ou d’informations non publiques ;
- requêtes massives ou non bornées vers un fournisseur.

## Modèle de menace

| Risque | Contre-mesure |
|---|---|
| SSRF (cible interne) | `normalizeTarget` + `assessIp` ; refus des IP non publiques, des TLD spéciaux et des schémas non HTTP |
| DNS rebinding | Résolution contrôlée puis épinglage de l’adresse validée dans la connexion ; revérification à chaque redirection |
| Redirection malveillante | Nombre de sauts ≤ 5, revalidation complète de chaque destination |
| Réponse énorme ou malformée | Taille maximale, troncature, en-têtes bornés, parsing défensif |
| Déni de service fournisseur | Rate limiter par hôte, timeouts, cache TTL, requêtes parallèles bornées |
| Fuite de données locales | Aucune télémétrie ; base SQLite locale ; journaux sans secret |
| Compromission du renderer | `contextIsolation`, `sandbox`, `nodeIntegration: false`, preload minimal, IPC validé |
| Injection dans les rapports | Échappement HTML systématique, CSP locale, aucune ressource distante dans le PDF |
| Fausse conclusion de sécurité | Constats avec preuve, limites explicites, aucun verdict de compromission |

## Données et vie privée

- Aucun compte, aucune clé API obligatoire, aucun serveur InternetDNA.
- Les paramètres et analyses restent dans la base locale de l’utilisateur.
- Les rapports exportés contiennent les observations réalisées ; l’utilisateur en est responsable.
- Les journaux peuvent contenir des noms d’hôtes publics analysés ; ils ne contiennent ni cookie ni secret.

## Responsabilité d’usage

L’utilisateur doit respecter les conditions d’utilisation des sources (Cloudflare DoH, Google Public DNS,
RDAP, ipinfo.io, crt.sh) et le droit applicable. L’analyse doit rester raisonnable, non intrusive et
limitée à des cibles publiques dont l’observation est autorisée.

InternetDNA ne fournit ni garantie de sécurité ni avis d’audit. Un constat est une **observation
ponctuelle**, pas une preuve de vulnérabilité exploitable.

## Signalement d’une vulnérabilité

Si vous découvrez une faille dans InternetDNA (SSRF, évasion de validation, injection dans un rapport,
élévation de privilèges), ne publiez pas de détail exploitable publiquement. Ouvrez un avis privé via
la fonctionnalité de sécurité du dépôt ou contactez le mainteneur en décrivant :

1. la version et la plateforme ;
2. les étapes de reproduction minimales ;
3. l’impact observé ;
4. toute preuve utile (requête, sortie, capture).

Un correctif et une note de version seront publiés après analyse. Les rapports portant sur des cibles
tierces sans autorisation ne seront pas traités.
