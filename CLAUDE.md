# CLAUDE.md

Guide de navigation pour Claude Code dans ce dépôt. Pour comprendre l'architecture en profondeur, voir [`ARCHITECTURE.md`](./ARCHITECTURE.md). Pour les points d'amélioration connus, voir [`REFACTOR.md`](./REFACTOR.md).

## TL;DR

App Next.js 15 (App Router) + PostgreSQL/Prisma + NextAuth (OAuth) + TanStack Query + PayPal + Nodemailer. UI **en français**, code en anglais. Une seule `Edition` active à la fois — tout le métier est scopé à l'édition active via `getActiveEdition()` (`src/lib/edition.ts`).

## Commandes

```bash
pnpm dev              # http://localhost:3000
pnpm build            # prisma generate + migrate deploy + next build
pnpm lint
pnpm db:migrate       # prisma migrate dev (nécessite la DB up)
pnpm db:generate
pnpm db:seed          # crée une édition active + 3 slots si vide (PAS d'admin malgré le nom)
pnpm db:studio
docker-compose up -d  # PostgreSQL sur port 5434
```

Pas de tests automatisés à ce jour. `pnpm lint` est la seule vérification statique au-delà du compilateur TS.

## Carte du code

```
prisma/schema.prisma        # source de vérité du modèle (voir aussi ARCHITECTURE.md §3)
prisma/migrations/          # migrations, ordre = timeline du projet

src/middleware.ts           # redirects / + protège /dashboard et /admin
src/app/layout.tsx          # AuthProvider > QueryProvider (ordre important)
src/app/fonts/              # polices auto-hébergées (next/font/local) — pas de next/font/google : un raté de Google Fonts cassait le build

src/app/
├── page.tsx                # délégué au middleware
├── auth/{signin,signup}/   # OAuthButtons (Google/GitHub/Discord)
├── dashboard/page.tsx      # orchestrateur — assemble features (~65 lignes)
├── admin/page.tsx          # éditions + timeslots + conferences + stats (utilise fetch direct, pas React Query)
├── admin/users/page.tsx    # UsersTable
├── admin/emails/page.tsx   # broadcast email form
└── api/                    # voir tableau ci-dessous

src/features/               # UI feature-sliced — chaque dossier a un CLAUDE.md
├── participation/          # presence-section, edition-info-card, alert-banner
├── meals/                  # meals-section, payment-section (PayPal-only)
├── conferences/            # conferences-section, conference-edit-form, conference-delete-button
├── onboarding/             # onboarding-modal + steps/ (attending/days/sleeping/meals/secret-santa/speaking/conference)
├── program/                # program-section (lecture seule)
├── secret-santa/           # secret-santa-section + secret-santa-opt-in (inscription) + gift-reveal (animation)
└── bug-report/             # bulle « Signaler un bug » (layout racine) + tampons d'erreurs / navigation

src/hooks/                  # React Query hooks (un CLAUDE.md ici)
├── use-user-profile.ts     # useUserProfile, useUpdateProfile
├── use-meals.ts            # useMeals, useUpdateMealStatus
├── use-conferences.ts      # useCreate/Update/DeleteConference
├── use-time-slots.ts       # useTimeSlots (staleTime 60s)
└── use-secret-santa.ts     # useSecretSanta, useRevealSecretSanta + hooks admin (tirage, annulation, mails)

src/lib/
├── auth.ts                 # NextAuth config (JWT strategy, Google/GitHub/Discord)
├── prisma.ts               # singleton (globalThis en dev)
├── paypal.ts               # wrapper REST PayPal (token OAuth caché en mémoire) — createOrder / captureOrder / verifyWebhook
├── edition.ts              # getActiveEdition() / getActiveEditionId() / isRegistrationClosed() / getRegistrationDeadline() — THROW si aucune active
├── mail.ts                 # sendBroadcastEmail + sendEmail (unitaire) + markdown → HTML safe
├── bug-report.ts           # types + limites du signalement de bug (pur, client+serveur)
├── bug-report-email.ts     # lecture défensive du contexte navigateur + construction du mail (serveur)
├── participation-status.ts # isParticipationValidated() — validé = a payé OU ne doit rien (pur, client+serveur)
├── query-keys.ts           # factory typée pour React Query
├── secret-santa.ts         # drawSecretSanta() (mélange crypto + cycle unique) + vivier / verrou d'inscription (serveur)
├── in-app-browser.ts       # detectInAppBrowser() (UA Messenger/Instagram/WebView…) — Google y refuse l'OAuth (pur)
├── helper.ts               # formatDateTimeRange (fr-FR) + getSpeakerLabel (conf. générale incluse)
└── utils.ts                # cn() (clsx + tailwind-merge)

src/types/index.ts          # interfaces partagées (UserProfile, MealSlot, TimeSlot, …)

src/components/
├── ui/                     # shadcn/ui primitives — ne pas modifier sauf cas précis
├── admin/                  # composants admin (CLAUDE.md ici) — utilisent fetch direct
├── providers/              # AuthProvider, QueryProvider (CLAUDE.md ici)
├── navbar.tsx
├── oauth-buttons.tsx       # boutons Google/Discord/GitHub + InAppBrowserWarning
├── in-app-browser-warning.tsx # bandeau « ouvrez dans Chrome/Safari » (WebView Messenger, Instagram…)
├── conference-form.tsx     # ⚠ référencé par features/conferences mais vit en components/
├── conference-edit-form.tsx       # ⚠ dupliqué avec features/conferences/conference-edit-form.tsx
└── conference-delete-button.tsx   # ⚠ dupliqué avec features/conferences/conference-delete-button.tsx

scripts/seed.ts             # crée Edition active + 3 timeslots si la DB est vide
```

## CLAUDE.md secondaires

Ces fichiers documentent leur dossier en détail — consulte-les avant de modifier un composant :

- `src/features/CLAUDE.md` — règles de découpage feature-sliced
- `src/features/participation/CLAUDE.md`
- `src/features/meals/CLAUDE.md`
- `src/features/conferences/CLAUDE.md`
- `src/features/onboarding/CLAUDE.md`
- `src/features/program/CLAUDE.md`
- `src/features/secret-santa/CLAUDE.md`
- `src/features/bug-report/CLAUDE.md`
- `src/hooks/CLAUDE.md`
- `src/types/CLAUDE.md`
- `src/components/admin/CLAUDE.md`
- `src/components/providers/CLAUDE.md`
- `src/app/api/payments/CLAUDE.md`

## Modèle de données (vue rapide)

```
User —< EditionParticipation >— Edition —< TimeSlot —1?1— Conference >— User (speaker)
                                   \                  \
                                    \                   —< MealRegistration >— User
                                     —< PaymentIntent
```

Détail dans `ARCHITECTURE.md §3` ; source de vérité : `prisma/schema.prisma`.

Points à retenir :

- `Edition.isActive` : au plus une `true` à un instant donné, garanti applicativement par `PATCH /api/editions/[id]` dans une transaction Prisma.
- `EditionParticipation` (`@@unique([userId, editionId])`) porte **toutes** les réponses du participant : `isAttending`, `attendanceDays`, `sleepsOnSite`, `hasPaid`, `willPayInCash`, `onboardingCompletedAt`, `paymentProviderId/paymentStatus`, `paidAmount`. `onboardingCompletedAt = null` → la modal s'affiche.
- `Conference.timeSlotId` est `String? @unique` → un slot a au plus une conférence.
- `Conference.speakerId` est `String?` : `null` = **conférence générale** créée depuis `/admin` (aucun compte rattaché). `speakerName` porte alors un intervenant libre facultatif (invité extérieur, collectif, ou rien pour un accueil / une table ronde). Ces conférences échappent à la règle « une conférence par personne » et ne modifient pas `wantsToSpeak`. Affichage : passer par `getSpeakerLabel()` (`src/lib/helper.ts`).
- `TimeSlot.kind` : `CONFERENCE | MEAL | BREAK | OTHER`. Les `MEAL` ont `description`, `price`, `showInRegistration` en plus.
- `MealRegistration` n'existe que si le user a coché PRESENT/ABSENT. Pas de ligne = pas répondu. **Invariant : `isAttending === false` ⇒ aucune `MealRegistration`** — passer à « je ne viens pas » les efface (`clearMealRegistrations()`, `src/lib/participation.ts`), et `/api/meals` POST comme `/api/admin/users` PATCH renvoient `409` si on tente d'en cocher une. `isAttending = null` (« je ne sais pas ») conserve les repas.
- **Secret Santa en deux temps** : `Edition.secretSantaEnabled` (activé depuis `/admin`, `PATCH /api/admin/secret-santa`) ouvre l'onglet aux participants, qui répondent via `EditionParticipation.wantsSecretSanta` (`null` = pas répondu) — depuis l'onglet Secret Santa, la section Présence ou une étape d'onboarding. L'inscription passe par `PATCH /api/user/profile` et renvoie `409` si le Secret Santa n'est pas activé ou **dès que le tirage a eu lieu** (`getSecretSantaOptInError()`, `src/lib/secret-santa.ts`) ; elle ne dépend pas de la fermeture des inscriptions. Désactiver est refusé tant qu'un tirage existe.
- `SecretSantaAssignment` (`@@unique([editionId, giverId])` et `([editionId, receiverId])`) : une ligne par donneur. Le tirage (admin) porte sur les **volontaires présents** (`secretSantaPoolWhere()` : `isAttending === true` ET `wantsSecretSanta === true`, min. 3) et forme **un seul cycle**. Relancer remplace tout. `revealedAt` = première ouverture du cadeau. Les admins ne voient que des compteurs, jamais les paires.
- `User.emailBlacklisted` : coché depuis `/admin/users` (colonne « Blacklist »). Exclut le compte de **tous** les mails admin — broadcasts `/api/admin/emails` (quel que soit le filtre, sauf le test admin) et relances et invitations `/api/admin/secret-santa/notify`. N'affecte rien d'autre (connexion, participation, tirage Secret Santa inchangés).
- `User.dietaryRestrictions` (`String[]`, valeurs de `DIETARY_OPTIONS` dans `src/lib/dietary.ts`) + `User.dietaryNotes` (texte libre « Autre ») : régime alimentaire, porté par le **User** (suit la personne d'une édition à l'autre). Saisi à l'étape repas de l'onboarding et dans l'encart « Régime alimentaire » de la section Repas, modifiable via `PATCH /api/user/profile` même inscriptions fermées. Visible dans la colonne « Régime » de `/admin/users`. Valeurs filtrées côté serveur (`sanitizeDietary*`).
- `EditionParticipation.supportAmount` (et `PaymentIntent.supportAmount`) : **soutien libre** facultatif versé en plus des repas, en euros entiers (`src/lib/support.ts`). Ajouté au total **sans** frais PayPal (frais calculés sur les repas seuls). Le montant du soutien est le seul accepté du client, borné côté serveur. Colonne « Soutien » dans `/admin/users`.
- `PaymentIntent` est un journal d'audit PayPal (un row par order PayPal créé), distinct des champs `paymentProviderId/paymentStatus` qui pointent vers le dernier order en cours.

## API en un coup d'œil

Voir `ARCHITECTURE.md §6` pour le tableau exhaustif. Quelques routes critiques :

| Route | Méthode | Particularité |
|---|---|---|
| `/api/user/profile` | GET/PATCH | Le moteur central — fusionne updates User et EditionParticipation |
| `/api/onboarding` | POST | Distinct de PATCH profile : pose `onboardingCompletedAt` |
| `/api/payments/order` | POST | Crée un Order PayPal. Montant **toujours** recalculé en DB, jamais accepté du client. Reste ouvert après la fermeture des inscriptions. |
| `/api/payments/capture` | POST | Capture l'order après approbation côté PayPal. Vérifie que l'`orderId` appartient bien à l'utilisateur. |
| `/api/payments/webhook` | POST | **`request.text()` pour le body brut** — vital pour `verifyWebhook` PayPal (filet de sécurité si le capture front échoue) |
| `/api/editions/[id]` | PATCH | `isActive: true` désactive les autres dans une transaction |
| `/api/admin/secret-santa` | GET/PATCH/POST/DELETE | Statut (compteurs) / active-désactive `{ enabled }` / (re)lance le tirage / l'annule |
| `/api/admin/secret-santa/notify` | POST | `{ target: "invite" \| "unrevealed" \| "all" }` — `invite` : présents sans réponse, avant tirage ; sinon mail **sans** le nom, lien vers `/secret-santa` |
| `/api/secret-santa` | GET | `enabled` / `drawn` / `wantsSecretSanta` ; nom du destinataire uniquement si déjà révélé |
| `/api/secret-santa/reveal` | POST | Pose `revealedAt` et renvoie le nom |
| `/api/admin/users` | DELETE | Supprime la **participation**, pas le User |
| `/api/bug-report` | POST | Multipart, **ouvert aux anonymes**. Mail à `BUG_REPORT_EMAIL` (503 si absent) avec description, imprécran, contexte navigateur et état d'inscription relu en DB. Anti-spam : champ piège `website`, délai mini, limite en mémoire |

Routes admin : chaque handler refait `prisma.user.findUnique` pour vérifier `role === "ADMIN"`. Pattern répété ~10× (cf. `REFACTOR.md`).

## Patterns à respecter

**Récupérer l'édition active** dans une route API :

```ts
import { getActiveEdition } from "@/lib/edition"
const activeEdition = await getActiveEdition()
// ⚠ throw si aucune édition active n'existe → le try/catch de la route renvoie 500
```

**Auth dans une route API** :

```ts
const session = await auth()
if (!session?.user) return NextResponse.json({ error: "🔒 Non authentifié" }, { status: 401 })
// Pour admin :
const me = await prisma.user.findUnique({ where: { id: session.user.id } })
if (me?.role !== "ADMIN") return NextResponse.json({ error: "⚠️ Accès refusé - Admin requis" }, { status: 403 })
```

**Hook de mutation React Query** : sur succès, soit `setQueryData` (cache write direct, ex. `useUpdateProfile`), soit `invalidateQueries({ queryKey: queryKeys.X })` (ex. `useCreateConference`). Les clés sont dans `src/lib/query-keys.ts` — ne pas inliner des `["..."]` ailleurs.

**Composant client/serveur** : tout ce qui consomme `useSession`, `useQuery`, ou un hook Radix doit être `"use client"`. Les pages `/dashboard` et `/admin/*` le sont déjà.

**Validation d'une participation** : la vérité est `isParticipationValidated()` (`src/lib/participation-status.ts`), pas `hasPaid` seul. Un participant est validé s'il a payé **ou** s'il ne doit rien (aucun repas payant coché → montant dû nul). Réciproquement, un paiement encaissé pose `isAttending = true` (routes `capture` et `webhook`). Utiliser ce helper partout où l'on juge « payé / non payé » (dashboard, alertes, `/admin/users`, filtres d'emails).

**PayPal** : ne jamais accepter le montant depuis le client. Toujours recalculer côté serveur depuis `MealRegistration.status === "PRESENT"` et `TimeSlot.price`. Le dashboard utilise `PaymentSection` (`features/meals/payment-section.tsx`) avec `@paypal/react-paypal-js` — c'est le seul moyen de payer côté participant. Le bouton PayPal expose `compte PayPal` **et** `Carte bancaire invité` (pas besoin de compte PayPal pour payer). Le champ `willPayInCash` reste accessible uniquement depuis `/admin/users` pour marquer manuellement les paiements en espèces. Mode sandbox vs live contrôlé par `PAYPAL_ENV`.

**Fermeture des inscriptions** : ⚠ **désactivée pour le moment** — `REGISTRATION_DEADLINE_ENABLED = false` dans `src/lib/edition.ts` fait renvoyer `null` à `getRegistrationDeadline()` et `false` à `isRegistrationClosed()`, donc les inscriptions restent ouvertes indéfiniment et aucune échéance n'est affichée. Repasser la constante à `true` réactive le mécanisme décrit ci-dessous. Quand elle est active : 7 jours avant le dernier jour de l'édition (`edition.endDate`, avec repli sur `edition.startDate` si pas de date de fin). Tout endpoint qui modifie la participation (`/api/user/profile` PATCH, `/api/meals` POST, `/api/onboarding` POST, `/api/conferences` POST + `[id]` PATCH/DELETE) renvoie `409` après ce délai pour les non-admins. L'UI passe en read-only et affiche un badge « Inscriptions fermées ». `/api/payments/order` et `/api/payments/capture` restent ouverts pour permettre aux utilisateurs déjà inscrits de payer en retard.

**Thèmes** : `Edition.theme` (`champetre | vermeil | noel`, `src/lib/themes.ts`) → `data-theme` sur `<html>`, choisi par l'admin. Le mode clair/sombre du visiteur → `data-mode` (`useThemeMode`, script de boot dans `layout.tsx`). Chaque thème a ses deux variantes dans `globals.css` (`[data-theme=X]` et `[data-theme=X][data-mode=dark]`, repli sombre `[data-mode=dark]` = ex-Crépuscule). Ne jamais écrire `data-theme` depuis le mode. Couleurs : `--brand` (= `--primary`, boutons / sélections / focus) reste vert dans tous les thèmes — en Noël, un bouton rouge ferait « erreur ». `--highlight` (onglet actif, icône de titre de page) vaut le rouge en Noël, vert ailleurs ; pour un état **validé / succès** utiliser `text-green` / `border-green` (vert dans tous les thèmes), pas `text-primary`. Le décor Noël (fondu diagonal rouge → vert sur le fond de page, liseré sous la navbar) est en fin de `globals.css` — pas de fondus sur les cards, sauf Secret Santa (`.ss-festive`).

**Email** : passer par `sendBroadcastEmail()`. Le markdown est converti via un parser maison (lignes, listes `-`/`*`, `**bold**`, `*italic*`, `[link](url)`, `` `code` ``) avec `escapeHtml` au préalable.

**i18n** : strings user-facing en français. Variables, fonctions, types : anglais.

**UI : shadcn d'abord** : pour toute primitive UI (sidebar, tabs, tooltip, sheet, dialog, etc.), utiliser le composant shadcn correspondant — ne pas écrire un équivalent custom. Si le composant n'est pas encore dans `src/components/ui/`, l'ajouter via `npx shadcn@latest add <name>` (style `new-york`, voir `components.json`). Si la CLI échoue (registre auth, offline), copier le source depuis `shadcn-ui/ui` (branche `main`, dossier `apps/v4/registry/new-york-v4/ui`) et adapter les imports (`@/registry/new-york-v4/...` → `@/components/ui/...`, `@/lib/utils`, `@/hooks/...`). Remplacer `import { Slot } from "radix-ui"` par `import { Slot } from "@radix-ui/react-slot"` (et `<Slot.Root>` → `<Slot>`).

## Pièges connus

1. **Sans édition active**, presque toutes les pages user et tous les endpoints `/api/*` (sauf auth, editions list, et admin/emails avec `filter=all`) retournent une 500. Toujours seeder ou créer une édition active avant la première utilisation.
2. **`pnpm db:seed`** ne crée **pas** d'admin (malgré le commentaire dans `package.json` et `SETUP.md`). Promouvoir un user en ADMIN via Prisma Studio ou SQL direct après son premier login OAuth.
3. **Webhook PayPal** : utiliser `request.text()`, jamais `request.json()` — la vérification de signature appelle l'endpoint PayPal `/v1/notifications/verify-webhook-signature` avec le `webhook_event` parsé depuis le brut. Route en `dynamic = "force-dynamic"`.
4. **Composants `conference-form` / `conference-edit-form` / `conference-delete-button`** existent en double (dans `components/` et `features/conferences/`). Les versions `features/*` utilisent les hooks React Query ; les versions `components/*` utilisent du fetch direct et sont consommées par l'admin. Voir `REFACTOR.md`.
5. **`/admin/page.tsx`** n'utilise pas React Query — il fait des `fetch` + `useState` directement. Si tu y ajoutes des données, suis le pattern existant ou migre l'ensemble vers les hooks (mais c'est un refactor non trivial).
6. **PostgreSQL en local** sur le port **5434** (pas 5432) via `docker-compose.yml`.
7. **OAuth et `iss` (RFC 9207)** : Discord (depuis le 16/10/2026) et GitHub renvoient un paramètre `iss` dans la redirection OAuth. Sans `issuer` explicite sur le provider, Auth.js v5 le compare à `https://authjs.dev` et la connexion échoue (« Server error », `CallbackRouteError: unexpected "iss"`). D'où `issuer` sur `Discord(...)` et `GitHub(...)` dans `src/lib/auth.ts` — à faire pour tout nouveau provider `type: "oauth"`. Google a `allowDangerousEmailAccountLinking` (email vérifié) pour se rattacher à un compte existant de même adresse ; Discord/GitHub non → `OAuthAccountNotLinked`, affiché sur `/auth/signin` (qui sert aussi de `pages.error`).
8. **Migrations 2026** : les noms incluent des dates futures (2026-02, 2026-04, 2026-05) — c'est intentionnel, calé sur l'événement.

## Documents annexes

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — vue d'ensemble détaillée, modèle de données, flux métier
- [`REFACTOR.md`](./REFACTOR.md) — inconsistances et opportunités de refactor identifiées
- [`README.md`](./README.md) — présentation publique (⚠ contient des infos obsolètes sur l'auth email/password)
- [`SETUP.md`](./SETUP.md) — setup local (⚠ contient des infos obsolètes sur l'admin seedé)
- [`PROD.md`](./PROD.md) — checklist de mise en prod (à jour pour PayPal)
- [`oauth-setup.md`](./oauth-setup.md) — config OAuth Google/Discord/GitHub
