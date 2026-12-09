# Kestrel — Synchronisation des 34 compétitions

Le jeu de données livré avec l'application est un fichier statique.
Tout ce qui suit existe pour qu'il reste juste **sans intervention manuelle**.

## 1. Sources

| Source | Rôle | Nature |
|---|---|---|
| Feuille publique de scores (FotMob) | Source principale : calendrier complet de la saison, résultats, statuts, classements publiés, effectifs, notes de joueurs | API publique du site, accès non authentifié |
| API publique de scores (ESPN) | Source de secours : tableaux de matchs par journée, résultats, reports | API publique du site, accès non authentifié |
| Supplément Libye | Championnat libyen, absent des deux flux | Instantané vérifié, conservé tel quel |

Aucune de ces sources n'expose de clé officielle payante pour ce périmètre.
L'accès se fait exactement comme le navigateur d'un visiteur : aucune
identification, aucun contournement de limitation, aucun grattage agressif.
Les débits sont volontairement lents (2 requêtes simultanées, 1,5 s d'espacement,
budget quotidien auto-imposé de 6000 appels, sauvegarde des reprises
exponentielles).

## 2. Couverture réelle

* **25 compétitions** disposent de deux sources indépendantes (dont la UEFA Champions League).
* **8 compétitions** ne sont publiées que par la source principale : Ekstraklasa (POL),
  HNL (CRO), Virsliga (LVA), Botola Pro (MAR), Egyptian Premier League (EGY),
  Tunisian Ligue 1 (TUN), Algerian Ligue 1 (ALG), Qatar Stars League (QAT).
* **1 compétition** (Libyan Premier League) reste un instantané.

Quand la source principale est indisponible, ces 8 compétitions sont
signalées comme en retard et se remettent à jour d'elles-mêmes dès qu'elle
répond. Rien n'est inventé pour combler le trou.

## 3. Fonctionnement

```
toutes les 30 min   → node tools/sync.js --backlog=14   (incrémental)
toutes les 6 h      → scrape complet + synchro complète + audit
```

Chaque passage :

1. calcule les journées à contrôler (fenêtre récente + tout match dont la date
   est passée sans résultat) ;
2. interroge la source principale, puis la source de secours pour chaque club
   encore sans résultat ;
3. compare match par match : score, coup d'envoi, report, création, correction ;
4. n'écrit que les différences, par identifiant ou par signature (compétition,
   date, receveur, visiteur) ;
5. recalcule les classements que les résultats rendent faux ;
6. journalise tout dans `.kestrel-sync/journal.jsonl` ;
7. publie : le workflow commite les données modifiées. L'instance web n'a pas
   de disque durable, ce commit est la copie de référence rejouée au redéploiement.

## 4. Garde-fous d'écriture

* **Rien n'est supprimé** : compétitions, clubs, joueurs, matchs sont additifs.
* Un score final n'est jamais vidé, sauf `reset` explicite et journalisé.
* Un résultat n'est écrit que si le match du fournisseur tombe à moins de
   **3 jours** du match local : une rencontre aller/retour ne peut pas absorber
   le score de l'autre.
* Un club n'est apparié entre deux sources que si son nom distinctif
  correspond, **sans ambiguïté** (une seule contrepartie possible). Sinon il est
   laissé de côté et signalé : Dundee ≠ Dundee United, Paris FC ≠ Paris SG.
* Écriture atomique (`.tmp` + `rename`) et contrôle de régression : refus si le
  nombre de compétitions passe sous 34 ou si le nombre de matchs chute de plus
  de 2 %.

## 5. Supervision

* `GET /api/sync/status` — dernière exécution, âge, compteurs, alertes.
* `GET /api/sync/run?mode=incremental|full|audit` — déclenchement à la demande.
* Le workflow GitHub Actions passe au rouge en cas d'échec et publie les alertes
  (`::warning::` / `::error::`) dans le résumé d'exécution.
* Chaque exécution conserve `.kestrel-sync/report.json` et l'historique du journal.

## 6. Commandes

```bash
npm run sync                  # incrémental, écrit
npm run sync -- --audit       # contrôle, n'écrit rien
npm run sync -- --full        # toutes les compétitions, toutes les journées
npm run sync -- --fallback-only   # secours seul
npm run sync -- --patch-out=x.json   # produit un correctif sans écrire
npm run sync -- --apply-patch=x.json # applique un correctif
```
