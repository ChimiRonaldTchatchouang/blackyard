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

## Comment marche le hors ligne

1. Au premier lancement (avec Internet), le téléphone télécharge l'application et toutes les données.
2. Ensuite, **chaque action s'écrit d'abord sur le téléphone** (IndexedDB) et dans une file d'envoi.
3. Dès que le réseau revient, la file part au serveur dans l'ordre, puis le téléphone récupère
   les changements des autres (temps réel + vérification toutes les 30 s).
4. Le stock n'est jamais « écrasé » : c'est la somme des mouvements (entrées, ventes).
   Deux serveurs hors ligne en même temps ne peuvent donc pas se contredire.
5. Les identifiants sont créés sur le téléphone : renvoyer deux fois une vente ne crée pas de doublon.

Le badge en haut de l'écran indique : *À jour*, *Hors ligne · N en attente*, *Synchro…*.

## Lancer en mode démo (sans serveur)

```bash
npm install
npm run dev
```
Sans fichier `.env`, l'application démarre en **mode démo** avec des boissons d'exemple.
Comptes : `gerant@blackyard.cm` / `serveur@blackyard.cm` / `serveur2@blackyard.cm`, mot de passe `123456`.
Utile pour présenter les écrans au client (phase « maquettes cliquables »).

## Mise en production

### 1. Supabase
1. Créer un projet sur supabase.com (région la plus proche : Europe).
2. **SQL Editor** → coller et exécuter `supabase/migrations/001_init.sql`.
3. **Authentication → Providers → Email** : désactiver « Allow new users to sign up » (RG10 : personne ne crée de compte depuis l'application).
4. Créer le compte du gérant : **Authentication → Users → Add user** (e-mail + mot de passe, cocher *Auto confirm*), puis dans SQL Editor :
   ```sql
   insert into profiles (id, name, email, role)
   select id, 'Nom du gérant', email, 'gerant' from auth.users where email = 'gerant@exemple.com';
   ```
5. Déployer la fonction de gestion des comptes serveurs :
   ```bash
   npx supabase login
   npx supabase link --project-ref VOTRE_REF
   npx supabase functions deploy admin-users
   ```

### 2. Variables d'environnement
Copier `.env.example` en `.env` et renseigner `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`
(Supabase → Project Settings → API).

### 3. Vercel
Pousser le dépôt sur GitHub, l'importer dans Vercel (framework : Vite), ajouter les mêmes variables
d'environnement. Chaque `git push` redéploie automatiquement.

### 4. Installer sur les téléphones Android
Ouvrir l'adresse Vercel dans Chrome → menu ⋮ → **Installer l'application**.
L'icône apparaît sur l'écran d'accueil et l'application s'ouvre en plein écran, même sans réseau.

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
La largeur est réglée pour une 58 mm (32 caractères) dans `src/lib/receipt.ts` ; passer `WIDTH` à 48 pour une 80 mm.

## Personnalisation
- Couleurs du Black Yard : `tailwind.config.js` (couleur `brand`).
- Nom, téléphone et message du reçu : `src/lib/config.ts`.
- Icônes : `public/icon-192.png`, `public/icon-512.png`.

## Correspondance avec le cahier des charges
| Exigence | Où |
|---|---|
| G1–G8 (gérant) | `src/screens/ManagerApp.tsx`, `src/screens/Manage.tsx` |
| S1–S11 (serveur) | `src/screens/CashScreen.tsx`, `SaleScreen.tsx`, `ReceiptView.tsx` |
| RG1–RG13 | `src/lib/actions.ts` (règles) + `supabase/migrations/001_init.sql` (droits côté serveur) |
| Hors ligne / synchro | `src/lib/db.ts`, `src/lib/sync.ts`, `src/sw.ts` |

## Choix faits sur les points ouverts
- **Stock de bières partagé** entre tous les serveurs (un seul stock pour le snack).
- **Fermeture de caisse** : impossible tant qu'il reste des commandes en cours (à facturer ou annuler).
- Le serveur ne voit **ni le stock théorique, ni les espèces attendues** : sinon le comptage n'aurait plus de valeur.
- La **première connexion** d'un téléphone demande Internet ; ensuite la session reste ouverte hors ligne jusqu'à déconnexion.
- Si un serveur se déconnecte avec des ventes non envoyées, elles restent sur le téléphone ; un autre compte ne peut pas s'y connecter avant qu'elles soient parties.
