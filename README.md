# Black Yard — application de caisse (PWA hors ligne)

Application web installable (PWA) pour le Black Yard : ventes en 3 clics, stock automatique,
contrôle des caisses, alertes au gérant, reçus imprimés ou WhatsApp.
**Tout fonctionne sans Internet** ; la synchronisation se fait seule dès que le réseau revient.

Réalisé par Nextiaa — Ronald Chimi.

## Stack (0 FCFA d'hébergement)

| Rôle | Outil | Offre gratuite |
|---|---|---|
| Interface | React + Vite + TypeScript + Tailwind | — |
| Hors ligne | Service worker (vite-plugin-pwa) + IndexedDB (Dexie) | — |
| Serveur, comptes, base | Supabase (Postgres, Auth, Realtime, Edge Functions) | 500 Mo de base, 50 000 utilisateurs actifs/mois |
| Hébergement | Vercel (déploiement auto depuis GitHub) | Hobby |

## Comment marche le hors ligne (sans ambiguïté)

**Deux niveaux, deux règles simples :**

| | Quand | Internet ? |
|---|---|---|
| **Activer le téléphone** | Une seule fois par téléphone | Oui, une fois |
| **Se connecter (gérant ou caissier)** | Chaque jour | **Non, jamais** |
| **Vendre, encaisser, fermer la caisse** | Toute la journée | **Non** |
| **Créer / désactiver un caissier, changer un mot de passe** | Quand le gérant veut | **Non** |
| **Produits, prix, stock, inventaire, réglages du reçu** | Quand le gérant veut | **Non** |
| **Envoi des données au serveur** | Automatique dès qu'il y a du réseau | — |

- On active un téléphone avec l'un des **deux comptes d'activation** : le compte **gérant** (téléphone du gérant, accès complet)
  ou le compte **caisse** (téléphones des serveurs, vente uniquement). Le téléphone reste activé.
- Les **caissiers** sont créés par le gérant dans l'application (Gestion → Caissiers). Leur mot de passe est haché
  (PBKDF2) et vérifié sur le téléphone : la connexion marche sans réseau.
  Un caissier créé hors ligne peut se connecter tout de suite sur le téléphone du gérant, et sur un téléphone de caisse
  dès que les deux téléphones ont vu Internet une fois.
- Chaque action s'écrit d'abord sur le téléphone, puis part au serveur dans l'ordre dès que le réseau revient.
  La synchronisation continue **même quand personne n'est connecté** : se déconnecter ne perd rien.
- Le stock est la somme des mouvements (entrées, ventes, inventaires) : deux téléphones hors ligne ne peuvent pas se contredire.
- Renvoyer deux fois une vente ne crée pas de doublon ; une commande payée ne peut plus être modifiée (verrou côté serveur).
- Un caissier désactivé est refusé à la connexion et déconnecté à la synchronisation suivante (RG11).
- Changer de compte d'activation ou effacer un téléphone est **refusé tant que des ventes ne sont pas envoyées**.

Le badge en haut indique : *À jour*, *Hors ligne · N en attente*, *Synchro…*. Le détail est dans Gestion → Téléphone.

## Expérience caissier

- **Vente en 3 gestes** : toucher une boisson (elle va dans le panier), *Encaisser*, choisir le moyen de paiement.
  Le prénom du client est demandé avant l'encaissement (RG2), le WhatsApp est facultatif.
- **Plusieurs boissons par commande** : chaque toucher ajoute 1 ; le panier se règle avec + / −.
- **Commandes en attente** : bouton en haut à droite (avec le nombre en cours) → *Ajouter*, *Encaisser* ou *Annuler* (motifs rapides).
- **Après paiement** : écran de confirmation avec *Imprimer* et *WhatsApp* ; le reçu complet s'affiche à la demande.
- Interface claire, police Inter embarquée (aucun téléchargement au démarrage), icônes, gros boutons pour le pouce.

## Lancer en mode démo (sans serveur)

```bash
npm install
npm run dev
```
Sans fichier `.env`, l'application démarre en **mode démo** avec des boissons d'exemple.
Comptes : gérant `gerant@blackyard.cm` / `123456` ; caissiers `aicha` / `1234` et `junior` / `1234`.
Utile pour présenter les écrans au client (phase « maquettes cliquables »).

## Mise en production

### 1. Supabase (15 min, tout dans le navigateur)
1. Créer un projet sur supabase.com (région Europe).
2. **SQL Editor** → coller et exécuter `supabase/migrations/001_init.sql`.
3. **Authentication → Providers → Email** : désactiver « Allow new users to sign up ».
4. **Authentication → Users → Add user** (cocher *Auto confirm*) : créer les **deux comptes d'activation**,
   par ex. `gerant@blackyard.cm` et `caisse@blackyard.cm`, avec des mots de passe solides.
5. **SQL Editor** :
   ```sql
   insert into profiles (id, name, email, role)
     select id, 'Le Boss', email, 'gerant' from auth.users where email = 'gerant@blackyard.cm';
   insert into profiles (id, name, email, role)
     select id, 'Caisse Black Yard', email, 'caisse' from auth.users where email = 'caisse@blackyard.cm';
   ```
Aucune fonction serveur à déployer, aucune ligne de commande.

### 2. Variables d'environnement
Copier `.env.example` en `.env` et renseigner `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`
(Supabase → Project Settings → API).

### 3. Vercel
Pousser le dépôt sur GitHub, l'importer dans Vercel (framework : Vite), ajouter les mêmes variables
d'environnement. Chaque `git push` redéploie automatiquement.

### 4. Installer sur les téléphones
Il suffit d'envoyer le lien (Vercel) par WhatsApp. En l'ouvrant :
1. Une carte **« Installer l'application »** apparaît tout de suite. Un toucher sur *Installer* :
   - Android/Chrome : la fenêtre d'installation du téléphone s'ouvre, l'icône Black Yard arrive sur l'écran d'accueil ;
   - iPhone/Safari : l'application montre les 3 gestes (Partager → Sur l'écran d'accueil → Ajouter).
2. Pendant ce temps, toute l'application est téléchargée sur le téléphone (environ 0,5 Mo).
   La ligne **« Prête à fonctionner sans Internet »** confirme que c'est fini.
3. Ouvrir Black Yard depuis l'icône, puis **activer le téléphone** (compte gérant ou caisse).
   Sur iPhone, activer **depuis l'icône** (Safari et l'icône ne partagent pas leurs données).
4. Le gérant crée les caissiers (Plus → Caissiers). Chaque téléphone de caisse doit voir Internet une fois pour les recevoir.

L'application demande aussi au téléphone de **protéger ses données** (stockage persistant) pour qu'aucune vente ne soit
effacée quand la mémoire est pleine. L'état est visible dans Plus → Téléphone et synchronisation.

**Mises à jour** : à chaque `git push`, Vercel publie la nouvelle version ; les téléphones la téléchargent en arrière-plan
dès qu'ils ont du réseau et affichent « Nouvelle version prête → Mettre à jour ». Les données ne sont jamais touchées.

Pour livrer un **APK** (comme prévu au cahier des charges) : passer l'adresse dans pwabuilder.com →
Android → télécharger l'APK (enveloppe « TWA » de la PWA, mise à jour automatique avec chaque déploiement).

### 5. (Optionnel) Alertes du gérant application fermée
Par défaut, le gérant reçoit une notification dès que son application est ouverte ou en arrière-plan.
Pour la recevoir même application fermée (Web Push) :
1. `npx web-push generate-vapid-keys`
2. Secrets Supabase : `npx supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:contact@nextiaa.com`
3. `npx supabase functions deploy push --no-verify-jwt`
4. Supabase → **Database → Webhooks** → nouveau webhook sur la table `alerts`, événement *Insert*, vers la fonction `push`.
5. Ajouter `VITE_VAPID_PUBLIC_KEY` dans Vercel et redéployer.

## Impression des reçus
- **Imprimante Bluetooth basse énergie (BLE)** : bouton *Imprimer* (Web Bluetooth de Chrome Android).
- **Imprimante Bluetooth classique** (la plupart des 58 mm bon marché) : installer l'application gratuite
  **RawBT** sur le téléphone, l'appairer une fois avec l'imprimante, puis utiliser le bouton *Via RawBT*.
- Sinon : *Impression système*.
Largeur 58 mm ou 80 mm : Gestion → Reçu.

## Personnalisation
- Couleurs du Black Yard : `tailwind.config.js` (couleur `brand`).
- Nom, téléphone, message du reçu et largeur d'imprimante : dans l'application (Gestion → Reçu).
- Icônes : `public/icon-192.png`, `public/icon-512.png`.

## Correspondance avec le cahier des charges
| Exigence | Où |
|---|---|
| G1–G8 (gérant) | `src/screens/ManagerApp.tsx`, `src/screens/Manage.tsx`, comptes : `src/lib/admin.ts`, `src/lib/auth.ts` |
| S1–S11 (serveur) | `src/screens/CashScreen.tsx`, `SaleScreen.tsx`, `ReceiptView.tsx` |
| RG1–RG13 | `src/lib/actions.ts` (règles) + `supabase/migrations/001_init.sql` (droits côté serveur) |
| Hors ligne / synchro | `src/lib/db.ts`, `src/lib/sync.ts`, `src/sw.ts` |

## Choix faits sur les points ouverts
- **Stock de bières partagé** entre tous les serveurs (un seul stock pour le snack).
- **Fermeture de caisse** : impossible tant qu'il reste des commandes en cours (à facturer ou annuler).
- Le serveur ne voit **ni le stock théorique, ni les espèces attendues** : sinon le comptage n'aurait plus de valeur.
- Seule l'**activation** d'un téléphone demande Internet ; les connexions des personnes n'en demandent jamais.
- Téléphone de caisse perdu : changer le mot de passe du compte caisse dans Supabase, puis réactiver les autres téléphones de caisse (Gestion → Téléphone ou écran d'activation).
