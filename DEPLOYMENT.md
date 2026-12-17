# Déploiement sur Render

Ce guide décrit comment mettre l'application en ligne sur [Render](https://render.com) via le
blueprint `render.yaml` (situé à la racine du dépôt).

## Prérequis

- Un compte GitHub contenant ce dépôt (déjà fait)
- Un compte [Render](https://render.com) (gratuit)

## Déploiement en 3 étapes

### 1. Connecter le dépôt sur Render

1. Connecte-toi sur https://dashboard.render.com
2. Clique **« New » → « Blueprint »**
3. Autorise Render à accéder à ton compte GitHub
4. Sélectionne ton dépôt (`darelle-kameni/Mon_Restaurant`)
5. Render détecte automatiquement `render.yaml` et affiche les services :
   - **ndop-table** (backend + frontend)
   - **ndop-table-db** (PostgreSQL)
6. Clique **« Apply »** — le déploiement démarre (quelques minutes)

### 2. Attendre le déploiement

Render :
1. Installe les dépendances backend et frontend
2. Construit le frontend (`npm run build`)
3. Lance les migrations SQL automatiquement (`AUTO_MIGRATE=true`)
4. Démarre le serveur

L'application est ensuite accessible sur une URL du type
`https://ndop-table.onrender.com`.

### 3. Créer le compte administrateur

Une fois déployé, la base est **vide** (aucune donnée de démo). Crée ton admin :

1. Ouvre la console du service **ndop-table** sur Render → onglet **Shell**
2. Lance :
   ```bash
   cd backend
   npm run reset:admin -- --email "ton.email@exemple.com" --password "TonMotDePasseFort"
   ```

Puis connecte-toi sur `https://ndop-table.onrender.com/login` avec ces identifiants.

## Paiement Mobile Money

En production, `PAYMENT_PROVIDER=auto` (configuré par le blueprint). Cela signifie :

- Chaque restaurant configure **ses propres identifiants** MTN MoMo / Orange Money
  via la page **« Paiement Mobile Money »** (espace gérant)
- Tant qu'un restaurant n'a pas configuré ses identifiants, le paiement Mobile Money
  est **indisponible** pour lui (le client paie à la caisse)
- Le gérant peut aussi désactiver Mobile Money (`mobileMoneyEnabled=false`) dans les
  paramètres du restaurant

> ⚠️ Ne mets jamais `PAYMENT_PROVIDER=simulate` en production : c'est interdit par
> sécurité et le serveur refuse de démarrer.

## Variables d'environnement importantes

| Variable | Rôle |
|----------|------|
| `DATABASE_URL` | Connexion PostgreSQL (gérée par Render) |
| `JWT_SECRET` | Clé de signature des sessions (générée par Render) |
| `PAYMENT_PROVIDER` | `auto` en production (mappage opérateur → prestataire) |
| `AUTO_MIGRATE` | Applique les migrations SQL au démarrage |
| `FRONTEND_URL` / `PUBLIC_APP_URL` / `CORS_ORIGINS` | URLs publiques (gérées par Render) |

## Mise à jour (redéploiement)

Chaque `git push` sur `main` déclenche automatiquement un redéploiement sur Render
(si l'auto-deploy est activé). Sinon, clique **« Deploy » → « Manual deploy »**.
