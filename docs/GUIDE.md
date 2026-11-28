# Guide utilisateur — InternetDNA

Ce guide décrit l’installation, la première analyse et l’usage quotidien d’InternetDNA.

## 1. Installer sous Windows

### Installateur

1. Téléchargez `InternetDNA-<version>-setup.exe`.
2. Lancez le fichier et choisissez le dossier d’installation (droit administrateur non requis par défaut).
3. À la fin, ouvrez **InternetDNA** depuis le menu Démarrer ou le raccourci du bureau.

L’installateur crée les raccourcis et une entrée de désinstallation propre. Les données restent dans
`%APPDATA%\InternetDNA` après désinstallation ; supprimez ce dossier uniquement si vous souhaitez
repartir de zéro.

### Version portable

`InternetDNA-<version>-portable.exe` s’exécute sans installation. Les données sont écrites dans
`%APPDATA%\InternetDNA` comme pour la version installée.

## 2. Première analyse

1. Ouvrez **Nouvelle analyse**.
2. Saisissez un domaine ou une URL publique : `example.com`, `https://github.com`, `https://www.cloudflare.com`.
3. Cliquez sur **Lancer l’analyse**.

InternetDNA valide la cible, puis collecte les données. La progression indique les étapes réellement
terminées (DNS, enregistrement, TLS, document, sous-domaines, infrastructure, corrélation). Une source
lente ou indisponible est signalée dans l’onglet **Sources** ; l’analyse se termine en `partielle` si
certaines données manquent.

> Les adresses privées, locales, loopback et réservées sont refusées. L’application ne teste que des
> services HTTP/HTTPS publics.

## 3. Lire les résultats

Chaque analyse possède les onglets suivants :

| Onglet | Contenu |
|---|---|
| **Synthèse** | Score global, cinq dimensions, couverture des sources, résumé, constats prioritaires |
| **Identité** | Registrar, dates, statuts RDAP, DNSSEC, serveurs de noms, adresses, ASN, pays estimé |
| **Technologies** | Technologies détectées, catégorie, version réelle, méthode et preuve, filtres |
| **DNS** | Tableaux A/AAAA/MX/NS/TXT/CAA/SOA, politiques SPF/DMARC/DNSSEC, recherche et filtres |
| **Infrastructure** | Adresses publiques, ASN, préfixe, registre, fournisseur, rôle (CDN/origine/estimé) |
| **SSL/TLS** | Émetteur, sujet, SAN, dates, algorithme, clé, chaîne, protocole, erreurs, recommandations |
| **Services externes** | Service tiers, domaine, catégorie, ressource détecteuse, confiance |
| **Sources** | État de chaque connecteur, durée, tentatives, message d’erreur éventuel |
| **Cartographie** | Graphe interactif zoomable, filtrable, exportable |
| **Comparaison** | Différences avec l’analyse précédente, par section et par valeur |

### Score

L’**InternetDNA Score** mesure la visibilité et la complétude des informations observables, pas la
sécurité absolue. Chaque dimension affiche ses critères satisfaits ou non. Si aucune source ne répond,
le score reste inconnu : aucune valeur n’est simulée.

### Constats

Chaque constat contient une gravité (info, faible, moyenne, élevée), une explication, une preuve
technique, une recommandation et ses limites. Un certificat expirant ou un en-tête absent sont des
observations : ils ne prouvent ni une intrusion ni une vulnérabilité exploitable.

## 4. Cartographie des relations

- Molette : zoom ; glisser : déplacer ; bouton **Recentrer** : réinitialiser.
- Champ de recherche : met en évidence les nœuds correspondants.
- Panneau **Catégories** : masque/affiche domaines, sous-domaines, adresses, ASN, fournisseurs, CDN,
  certificats, services, technologies.
- Clic sur un nœud : source, confiance, description et relations.
- **SVG** / **PNG** : export de la carte.

## 5. Historique et comparaison

Chaque analyse est conservée localement. La page **Historique** permet de rechercher, trier et rouvrir
une analyse. Lorsqu’un même hôte est réanalysé, l’onglet **Comparaison** affiche les ajouts, retraits et
modifications : adresses, DNS, certificat, technologies, services, en-têtes, infrastructure. Un
changement est une observation, pas une alerte de compromission.

## 6. Surveillance automatique

1. Ouvrez **Surveillance** et ajoutez un domaine, ou cliquez sur **Ajouter à la surveillance** depuis
   une analyse.
2. Choisissez la fréquence (1 à 168 heures) et activez ou non les notifications locales.
3. InternetDNA réanalyse selon la planification et enregistre les changements.
4. Désactivez, modifiez ou supprimez une surveillance à tout moment (confirmation avant suppression).

Les analyses sont espacées et limitées pour respecter les sources publiques. La surveillance ne
fonctionne pas comme un scan continu : c’est une vérification périodique raisonnable.

## 7. Rapports et exports

Depuis une analyse :

- **Exporter le rapport** propose **PDF**, **JSON** et **CSV**.
- Le PDF contient couverture, identité, synthèse, technologies, infrastructure, DNS, TLS, services,
  carte des relations, anomalies, recommandations, sources et dates.
- La page **Rapports** permet de générer un export depuis l’historique.
- L’onglet **Comparaison** d’une analyse propose un **rapport comparatif PDF** ou JSON entre cette
  analyse et la précédente.

Les rapports sont générés localement, sans ressource distante. Vérifiez-les avant diffusion : ils
contiennent les observations réalisées sur la cible.

## 8. Paramètres

- **Langue** : français ou anglais (redémarrage non nécessaire).
- **Thème** : sombre ou clair.
- **Zone de notification** : réduit la fenêtre au lieu de quitter.
- **Surveillance** : activation, fréquence par défaut, notifications, gravité minimale.
- **Analyse** : délai par requête, taille maximale du document, redirections, collecte de sous-domaines,
  RDAP IP, DNS inverse, conservation des en-têtes bruts.
- **Données** : sauvegarde de la base, export, effacement avec confirmation.

Les valeurs sont validées et bornées ; les paramètres sont enregistrés immédiatement dans SQLite.

## 9. Données et sauvegarde

La base locale se trouve dans `%APPDATA%\InternetDNA\internetdna.db` (Windows),
`~/.config/InternetDNA/internetdna.db` (Linux) ou `~/Library/Application Support/InternetDNA/` (macOS).
Utilisez **Paramètres → Données → Sauvegarder** pour créer une copie. Aucune donnée n’est envoyée à un
serveur InternetDNA.

## 10. Limites et bon usage

- Un CDN peut masquer le serveur d’origine ; l’outil ne prétend pas le découvrir.
- Le pays affiché est celui du réseau déclaré, pas une position physique certaine.
- crt.sh, RDAP et les résolveurs publics peuvent limiter leurs réponses : réessayez plus tard.
- Certains sites bloquent les requêtes automatisées ; l’analyse sera partielle, sans données inventées.
- N’analysez que des sites publics, dans le respect du droit applicable et des conditions des sources.
- InternetDNA n’est ni un scanner de vulnérabilités ni un outil d’audit de sécurité.

## 11. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| Analyse `partielle` | une source a échoué | consulter **Sources**, réessayer plus tard |
| Aucun sous-domaine | crt.sh indisponible ou aucun certificat public | vérifier la source, relancer |
| Score inconnu | moins de deux dimensions évaluables | vérifier la connexion et les sources |
| TLS indisponible | port fermé, filtrage, certificat non accessible | tester `https://` et vérifier dans **Sources** |
| Fenêtre blanche | rendu ou GPU | relancer avec `--disable-gpu` |
| Base verrouillée | autre instance ouverte | fermer les autres instances |

Les journaux se trouvent dans le dossier `logs` du répertoire de données.
