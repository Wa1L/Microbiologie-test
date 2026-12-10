# MicroClinic : guide de mise en ligne « premium »

Faites les étapes **dans l'ordre**. Chaque étape indique où cliquer. Comptez environ 1 h 30 au total (hors attente du nom de domaine).

---

## Étape 0 : SQL (2 min) — à faire tout de suite

Supabase → **SQL Editor** → **New query**, collez puis **Run**, dans cet ordre :

1. `supabase/03-progression.sql` (si ce n'est pas déjà fait)
2. `supabase/04-admin-appareils.sql`
3. `supabase/05-admin.sql`

Plus simple : ouvrez `/admin/`. Si la mise à jour manque, un encadré orange apparaît avec un bouton **« Copier le SQL (migrations 04 + 05) »** : collez dans SQL Editor, **Run**, puis **Actualiser**.

`04` active : le tableau de bord admin (stats, revenus, expirations), « Comptes & accès » (accorder ou prolonger un accès à la main), la **limite de 2 appareils par compte**, et l'e-mail du client sur chaque demande de paiement.

`05` ajoute : le journal des actions admin (qui a validé quoi et quand), le motif obligatoire en cas de refus, les indicateurs du tableau de bord (conversion, inscriptions, fins sous 14 jours), la liste des comptes (formule, fin, appareils, dernière activité) et les statistiques de contenu (cas les plus ouverts, cas souvent « Ratés »).

> Tant que `04` n'est pas exécuté, le site fonctionne comme avant : la limite d'appareils est simplement désactivée.

---

## Étape 1 : nom de domaine (15 min + attente)

**Recommandé : un `.com` chez Cloudflare Registrar** (prix coûtant, ~10 $/an, aucune configuration DNS à faire puisque le site est déjà chez Cloudflare).

1. Cloudflare → **Domain Registration** → **Register Domains**.
2. Cherchez `microclinic.com`. S'il est pris : `microclinic-dz.com`, `getmicroclinic.com`, `microclinic.academy`, `microclinic.app`.
3. Payez par carte internationale (une carte Visa BaridiMob ou une carte prépayée fonctionne en général).

> **`.dz`** : possible, mais l'enregistrement passe par un registraire agréé (CERIST) avec des justificatifs algériens et prend plusieurs jours. Vous pourrez l'ajouter plus tard et le rediriger vers le `.com`.

**Brancher le domaine sur le site :**

4. Cloudflare → **Workers & Pages** → **microclinic** → **Settings** → **Domains & Routes** → **Add** → **Custom domain**.
5. Tapez `microclinic.com`, validez. Ajoutez aussi `www.microclinic.com`.
6. Quelques minutes plus tard, `https://microclinic.com` affiche le site (HTTPS automatique).

**Mettre l'adresse à jour partout :**

7. Cloudflare → microclinic → **Settings** → **Build** → **Variables** : ajoutez `SITE_URL` = `https://microclinic.com`, puis relancez un déploiement.
8. Supabase → **Authentication** → **URL Configuration** :
   - **Site URL** : `https://microclinic.com`
   - **Redirect URLs** : ajoutez `https://microclinic.com/**` (gardez l'ancienne adresse workers.dev le temps de la transition).
9. Les comptes existants restent valides ; chacun devra simplement se reconnecter une fois sur le nouveau domaine.

---

## Étape 2 : adresse `contact@microclinic.com` (10 min, gratuit)

**Recevoir** (Cloudflare Email Routing) :

1. Cloudflare → votre domaine → **Email** → **Email Routing** → **Get started**.
2. Créez `contact@microclinic.com` → transférer vers votre Gmail. Confirmez le lien reçu dans Gmail.
3. Cloudflare ajoute lui-même les enregistrements DNS nécessaires : acceptez.

**Envoyer depuis Gmail « en tant que » contact@** : faites-le après l'étape 3 (on réutilise le SMTP de Resend).

- Gmail → ⚙️ → **Voir tous les paramètres** → **Comptes** → **Envoyer des e-mails en tant que** → **Ajouter une autre adresse**.
- Adresse : `contact@microclinic.com` ; SMTP : `smtp.resend.com`, port `465`, utilisateur `resend`, mot de passe = votre clé API Resend.

---

## Étape 3 : Resend, les e-mails du site (15 min, gratuit jusqu'à 3 000 e-mails/mois)

1. Créez un compte sur **resend.com**.
2. **Domains** → **Add Domain** → `microclinic.com`. Resend affiche 3–4 enregistrements DNS (SPF, DKIM…).
3. Comme votre domaine est chez Cloudflare, cliquez sur **« Sign in to Cloudflare »** (configuration automatique) ou copiez chaque enregistrement dans Cloudflare → DNS → **Add record**.
4. Attendez « **Verified** » (souvent 5 à 30 min).
5. **API Keys** → **Create API Key** (permission *Sending access*). **Copiez-la** : elle ne s'affiche qu'une fois. Ne la mettez jamais dans le code ni dans un message.

---

## Étape 4 : e-mails de connexion à vos couleurs (10 min)

Supabase envoie les e-mails de confirmation et de mot de passe oublié. Par défaut, ils sont génériques et finissent souvent en spam.

1. Supabase → **Authentication** → **Emails** → **SMTP Settings** → **Enable custom SMTP** :
   - Sender email : `contact@microclinic.com` · Sender name : `MicroClinic`
   - Host : `smtp.resend.com` · Port : `465` · Username : `resend` · Password : votre clé API Resend
2. Toujours dans **Emails** → **Templates** :
   - **Confirm signup** : sujet `Confirmez votre compte MicroClinic`, corps = contenu de `supabase/email-templates/confirmation.html`
   - **Reset password** : sujet `Réinitialiser votre mot de passe MicroClinic`, corps = `supabase/email-templates/recovery.html`
   - **Change email address** : sujet `Confirmez votre nouvelle adresse`, corps = `supabase/email-templates/email-change.html`
3. Testez : créez un compte avec une autre adresse et utilisez « Mot de passe oublié ».

---

## Étape 5 : alertes paiement (15 min)

Une fois en place :

- **vous** recevez un e-mail dès qu'un étudiant envoie un reçu (avec un lien direct vers l'admin) ;
- l'**étudiant** reçoit « reçu bien reçu », puis « abonnement activé » ou « paiement non validé » (avec votre motif).

**5a. Secrets du Worker** : Cloudflare → **Workers & Pages** → **microclinic** → **Settings** → **Variables and Secrets** → **Add**. Choisissez le type **Secret** pour les deux premières :

| Nom | Type | Valeur |
|---|---|---|
| `RESEND_API_KEY` | Secret | votre clé Resend |
| `WEBHOOK_SECRET` | Secret | une longue chaîne aléatoire (ex. générée sur 1password.com/password-generator, 40 caractères) |
| `ADMIN_EMAIL` | Text | votre Gmail (où recevoir les alertes) |
| `MAIL_FROM` | Text | `MicroClinic <contact@microclinic.com>` |
| `SITE_URL` | Text | `https://microclinic.com` |

Cliquez **Deploy** pour enregistrer.

**5b. Webhook Supabase** : Supabase → **Database** → **Webhooks** → **Create a new hook** (activez « Webhooks » si on vous le demande).

- Name : `paiements`
- Table : `payment_requests` · Events : cochez **Update** uniquement
- Type : **HTTP Request** · Method : **POST**
- URL : `https://microclinic.com/api/hooks/payment`
- **HTTP Headers** → Add : `x-webhook-secret` = la même valeur que `WEBHOOK_SECRET`
- **Create webhook**

**5c. Test** : avec un compte étudiant, faites une demande puis envoyez un reçu. Vous devez recevoir l'alerte en moins d'une minute.

**5d. (Facultatif) Alerte WhatsApp** via CallMeBot (gratuit, pour votre propre numéro) :

1. Ajoutez le numéro de CallMeBot dans vos contacts WhatsApp (numéro indiqué sur callmebot.com, rubrique « WhatsApp »), puis envoyez-lui le message `I allow callmebot to send me messages`.
2. Vous recevez votre clé API par WhatsApp.
3. Cloudflare → microclinic → Settings → Variables and Secrets : `CALLMEBOT_PHONE` (Text, ex. `213555123456`, sans + ni 0 initial) et `CALLMEBOT_APIKEY` (**Secret**). **Deploy**.

Chaque nouveau reçu vous envoie alors un WhatsApp avec la référence, la formule, le montant et le lien vers l'admin. Les e-mails (5a) et WhatsApp fonctionnent indépendamment.

Sur `/admin/`, le bouton **🔔 Alertes** affiche aussi une notification du navigateur tant que la page est ouverte.

---

## Étape 6 : statistiques de visite (5 min, gratuit, sans cookies)

1. Cloudflare → **Analytics & Logs** → **Web Analytics** → **Add a site** → `microclinic.com`.
2. Choisissez l'installation par **extrait JavaScript** et copiez uniquement le **token** (la valeur de `"token": "…"`).
3. Cloudflare → microclinic → **Settings** → **Build** → **Variables** : ajoutez `PUBLIC_CF_BEACON_TOKEN` = ce token, puis redéployez.
4. Les visites apparaissent dans Web Analytics : pages vues, pages d'entrée, pays, appareils.

À regarder chaque semaine : combien de visiteurs arrivent sur **/tarifs/**, puis sur **/abonnement/**. Un gros écart veut dire que la page des offres ne convainc pas.

---

## Étape 7 : limite de 2 appareils (déjà active après l'étape 0)

- Chaque abonné peut lire le contenu payant sur **2 appareils**.
- Sur un 3ᵉ appareil, il arrive sur **/appareils/**. Il peut y retirer un ancien appareil (au maximum **une fois par semaine**, pour empêcher le partage « tournant »).
- Un appareil inutilisé pendant **30 jours** libère sa place tout seul.
- Vous (admin) n'avez pas de limite, et **Admin → Comptes & accès → 📱 Réinitialiser les appareils** débloque un étudiant (nouveau téléphone, navigateur réinstallé…).

---

## Récapitulatif des écrans admin

`/admin/` :

- **Tableau de bord** : revenus du mois (comparés au mois précédent), abonnés actifs par formule, inscriptions sur 30 j, conversion gratuit → payant, reçus à vérifier, revenus sur 12 mois, inscriptions par semaine, abonnements qui se terminent dans les 14 jours (relance par e-mail pré-remplie, bouton « Prolonger »).
- **Paiements en attente (N) / Traités** : tableau Date, Nom, E-mail, Formule, Montant, Référence, Reçu, Actions ; recherche (e-mail, nom, référence) ; filtres formule, date, statut ; export CSV. Cliquer une ligne ouvre le reçu dans un panneau latéral à côté du montant et de la référence attendus.
- **Contrôle automatique du reçu** : PDF de plusieurs pages, document trop long, référence ou montant absents du texte du PDF, image trop petite, même fichier déjà envoyé pour une autre demande → signalés par ⚠. Les images ne peuvent pas être lues automatiquement : cochez les deux cases après vérification à l'œil.
- **Valider** demande de confirmer en revoyant compte, formule, montant et référence (deux cases à cocher). **Refuser** demande un motif (modèles proposés), envoyé à l'étudiant par e-mail.
- **Comptes & accès** : recherche par e-mail, nom ou référence ; filtres (abonnés, gratuits, fin sous 14 j) ; formule, fin, appareils, dernière activité, total payé ; « Gérer » : prolonger/accorder, retirer, réinitialiser les appareils ; export CSV.
- **Contenu** : cas les plus ouverts (30 j), cas souvent notés « Raté » (à améliorer en priorité), cas les plus terminés.
- **Journal** : chaque validation, refus, octroi, retrait et réinitialisation, avec l'administrateur, la date et le détail ; export CSV.
