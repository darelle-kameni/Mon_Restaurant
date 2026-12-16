# Ndop Table — plateforme multi-restaurants de commande par QR

Plateforme web où plusieurs restaurants indépendants reçoivent des commandes à table :
le client scanne le QR de sa table, compose son panier, paie par **Mobile Money** ou
**à la caisse**, et la commande n'est transmise à la cuisine **qu'après confirmation
effective du paiement**.

Le design s'appuie sur le **ndop bamiléké** : indigo profond, écru tissé et blanc, avec
des motifs géométriques de losanges et chevrons (bandeaux, fonds ornementés, séparateurs,
emblème). La palette reste personnalisable par le gérant, mais le thème par défaut est
« Ndop classique ».

---

## Stack

| Couche | Technologie |
|---|---|
| Frontend | React 18 + Vite + Tailwind CSS |
| Backend | Node.js + Express 4 |
| Base | PostgreSQL (migrations SQL versionnées) |
| Temps réel | Socket.io (authentifié, rooms par rôle) |
| Auth | JWT revalidé en base, bcrypt |
| Documents | Génération PDF sans dépendance (reçus, rapport) |

---

## Démarrage local

Prérequis : Node 20+, PostgreSQL 15+ accessible.

```bash
cd qr-restaurant-platform

# Backend
cd backend
cp .env.example .env      # renseigner DATABASE_URL et JWT_SECRET
npm install
npm run db:migrate
npm run db:seed
npm run dev               # http://localhost:4100

# Frontend (autre terminal)
cd ../frontend
npm install
npm run dev               # http://localhost:5173
```

Le fichier `.env` est ignoré par Git. Ne jamais déployer avec un `JWT_SECRET` de
démonstration.

### Docker Compose (développement)

```bash
cd qr-restaurant-platform
export JWT_SECRET="$(openssl rand -base64 48)"
docker compose up --build
```

Le compose est prévu pour le développement : il lance Vite en mode dev et le backend
avec `nodemon`. Pour la production, construire le frontend (`npm run build`) et le
servir derrière un reverse proxy HTTPS.

### URLs

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 |
| API | http://localhost:4100 |
| Santé | http://localhost:4100/health |

Le backend écoute sur `4100` (port configurable via `PORT`).

---

## Comptes de démonstration (créés par `npm run db:seed`)

| Rôle | Email | Mot de passe |
|---|---|---|
| Admin plateforme | `admin@ndop.local` | `Admin1234!` |
| Gérant | `gerant@ndop.local` | `Gerant1234!` |
| Cuisinier | `cuisine@ndop.local` | `Cuisine1234!` |
| Caissier | `caisse@ndop.local` | `Caisse1234!` |
| Serveur | `service@ndop.local` | `Service1234!` |

Le seed crée le restaurant **Ndop & Saveurs**, 8 tables (Salle/Terrasse), 4 catégories,
13 plats (dont des options payantes) et affiche dans la console les URLs de menu client
de chaque table (`http://localhost:5173/menu/<jeton>`).

La page de connexion propose ces comptes en mode développement uniquement.

---

## Parcours à tester

1. Ouvrir une URL de table (affichée par le seed) → le menu, la table et le restaurant
   s'affichent avec le thème du restaurant.
2. Ajouter un plat avec options et remarque → panier.
3. Choisir **Payer à la caisse** → la commande est enregistrée au statut
   `attente_caisse`, elle **n'apparaît pas en cuisine**, la caisse la reçoit en temps réel.
4. Se connecter comme caissier → ouvrir la caisse → confirmer l'encaissement (moyen +
   référence). La commande passe à `paye` et apparaît **une seule fois** sur l'écran
   cuisine, avec alerte sonore.
5. Cuisinier : « Commencer la préparation » puis « Marquer prête ». Serveur : « Marquer
   servie ». Gérant : suivi des statuts, rapports, reçu PDF.
6. Mobile Money : la commande reste bloquée (`attente_mm`) jusqu'à la confirmation
   serveur. **En développement**, un fournisseur `simulate` confirme côté serveur après
   un délai (`SIMULATE_MM_DELAY_MS`) ; le navigateur ne peut pas déclencher la
   confirmation.

> **Important** : `PAYMENT_PROVIDER=simulate` est interdit en production (le serveur
> refuse de démarrer). Les API réelles MTN MoMo / Orange Money / agrégateur restent à
> brancher via un adaptateur serveur et des webhooks signés.

---

## Fonctionnalités implémentées

- **Sécurité** : inscription publique limitée au rôle client ; rôles contrôlés sur
  chaque route ; middleware multi-tenant systématique (`restaurant_id` issu du compte en
  base, jamais du token seul) ; JWT revalidé en base ; rate-limit connexion ; en-têtes de
  sécurité ; validation d'entrées ; journal d'audit.
- **QR** : jeton non devinable (base64url 144 bits), régénération, QR PNG téléchargeable,
  résolution serveur par jeton, scan caméra (`BarcodeDetector` si disponible) + saisie
  manuelle du lien/code.
- **Multi-restaurants** : création d'espaces par l'admin plateforme avec gérant
  initial ; isolation des données ; paramètres (devise, téléphone, thème, taux).
- **Menu** : CRUD catégories/plats, options et suppléments, disponibilité
  (gérant/cuisinier) avec historique, prix recalculés côté serveur.
- **Commande** : panier persistant par table, vérification de disponibilité avant
  paiement, idempotence (anti double-clic), numérotation atomique, options/remarques,
  taxes/service/frais Mobile Money configurables.
- **Paiement** : caisse avec notification temps réel, confirmation par caissier
  autorisé journalisée (caissier, date, moyen, référence), empêchement des doubles
  confirmations ; Mobile Money via adaptateur `simulate` serveur en développement,
  retry et bascule caisse. Adaptateurs réels **MTN MoMo** et **Orange Money**
  (identifiants marchands par restaurant, mappage opérateur→prestataire, webhooks).
- **Sessions de caisse** : ouverture/clôture (fonds de départ, montant compté, écart),
  mouvements entrée/sortie, résumé par période.
- **Cuisine** : écran temps réel authentifié, alertes sonores, chrono/retards, filtres
  par statut, transitions limitées par rôle, historique des commandes terminées.
- **Reçus** : PDF téléchargeable après paiement, pour le client et le personnel.
- **Rapports** : CA, encaissé, en attente, remboursements, panier moyen, par moyen de
  paiement, par jour, par plat/catégorie/table ; exports CSV et PDF.
- **Équipe** : création de comptes (gérant, cuisinier, serveur, caissier), activation
  /désactivation.
- **Apparence** : palette, logo, motifs ndop, coordonnées ; contrôle de contraste avant
  enregistrement.
- **Design** : thème Ndop par défaut, motifs réutilisables, UI responsive et
  accessible (cibles tactiles, labels aria, focus visibles).

## Ce qui reste à faire (hors MVP actuel)

- **Réconciliation** automatique des paiements réels (rapprochement périodique des
  transactions avec le prestataire) et **remboursements automatisés** (l'API
  Disbursements MTN / remboursement Orange reste à brancher).
- Stock par ingrédients/recettes, mouvements et alertes (V1.2).
- Réservations, fidélité, promotions, avis (V2).
- Import/upload de photos (actuellement URL d'image), i18n FR/EN, PWA, livraison.

---

## Tests

```bash
# API (nécessite PostgreSQL et le seed)
cd backend && npm test

# Build production du frontend
cd frontend && npm run build

# Smoke test navigateur (Chrome/Edge headless, backend 4100 + frontend 5173 démarrés)
node scripts/ui-smoke.mjs
```

Le test API couvre : inscription sans escalade de rôle, résolution de table, blocage
cuisine avant paiement, idempotence, disponibilité, paiement Mobile Money simulé,
isolation multi-restaurant, transitions de statut, rapports et exports.

Le smoke test navigateur couvre : landing, menu, panier, création de commande caisse,
confirmation caissier, passage à « payé » sur le suivi, pages du personnel, notification
temps réel cuisine et administration plateforme.

---

## Structure

```
qr-restaurant-platform/
├── backend/
│   ├── migrations/            # 001_initial.sql, 002_platform.sql
│   ├── scripts/               # migrate.js, seed.js
│   ├── src/
│   │   ├── config/            # env, db (pool + runner), réglages par défaut
│   │   ├── middleware/        # auth (JWT+DB), rôles, tenant, erreurs, sécurité
│   │   ├── controllers/       # auth, restaurants, staff, zones, tables, menu,
│   │   │                      # orders, public, cashier, reports
│   │   ├── routes/            # routes REST
│   │   ├── services/          # commandes, paiements, reçus
│   │   ├── socket/            # événements temps réel
│   │   └── utils/             # validation, audit, PDF, QR, réglages
│   └── test/api.test.js
├── frontend/
│   ├── public/favicon.svg
│   └── src/
│       ├── auth/ cart/ theme/
│       ├── components/        # Ndop, ui, DishCard, ProductSheet, layouts…
│       ├── lib/               # api, router, config, format, order, images, rôles
│       └── pages/             # Landing, Scan, Login, Menu, Checkout, Suivi,
│                              # StaffHome, Kitchen, Cashier, Menu, Tables,
│                              # Reports, Appearance, Staff, PlatformAdmin
├── scripts/ui-smoke.mjs
├── docker-compose.yml
└── package.json
```

---

## Design Ndop Bamiléké

- **Palette** : indigo `#1F2D5F`, écru `#E9E1CF`, fond `#F6F2E9`, blanc ; variantes
  « Ndop nuit » et « Ndop clair ».
- **Motifs** : `NdopBand` (bandeau losanges martelés), `NdopBackdrop` (fond ornementé),
  `NdopEmblem` (emblème en losange), `NdopDivider` (séparateur chevrons).
- **Typographie** : Playfair Display pour les titres, Poppins pour le texte.
- **Usage** : bandeaux de tête, cartes de bienvenue, fonds des espaces clés, pieds de
  page, reçus ; les motifs suivent automatiquement la couleur principale choisie.

---

## Licence

Privé — usage interne du projet.
