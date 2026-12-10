# Plan technique + Business plan — Plateforme de microbiologie clinique

> Document de travail (non publié sur le site). Les prix et les chiffres sont des **hypothèses de départ** à valider auprès de vos étudiants.

## 1. Constat sur le site actuel

| Élément | Situation | Conséquence |
|---|---|---|
| Technologie | Astro, site 100 % statique, GitHub Pages | Rapide et gratuit, mais **aucun serveur** : pas de comptes, pas de paiement |
| Contenu | ~428 cas + ~149 fiches en fichiers Markdown **dans le dépôt** | Si le dépôt est public, **tout le contenu est lisible gratuitement** sur GitHub |
| Progression | `localStorage` (navigateur) | Perdue si l'étudiant change d'appareil |

**Point critique :** on ne peut pas « verrouiller » un site GitHub Pages. Un paywall en JavaScript se contourne en 10 secondes. Pour vendre des abonnements, le contenu payant doit être **retiré du dépôt public** et servi par un serveur qui vérifie l'abonnement.

## 2. Architecture recommandée

```text
Visiteur ──► Cloudflare Pages (site Astro : accueil, blog, articles, aperçus gratuits — SEO)
                │
                ├─► Supabase Auth ........ inscription / connexion / mot de passe oublié / e-mail confirmé
                ├─► Supabase Postgres .... profils, abonnements, progression, favoris, notes
                │      └─ Row Level Security : seul un abonné actif lit le contenu premium
                ├─► Supabase Storage ..... fiches et cas premium (privés, accès par URL signée)
                └─► Paiement ............. Chargily Pay (CIB / Edahabia) + virement BaridiMob/CCP manuel
                       └─ webhook ──► passe l'abonnement à « actif » jusqu'à la date de fin
```

Pourquoi ce choix : gratuit pour démarrer, très peu de code serveur, sécurité (mots de passe, sessions, RLS) assurée par un service éprouvé plutôt que codée à la main, et le site reste rapide et bien référencé sur Google.

**Sécurité concrète :** mots de passe jamais stockés par vous ; HTTPS ; RLS sur toutes les tables ; clé secrète de paiement uniquement côté serveur ; vérification de la signature des webhooks ; limite de 2 appareils par compte contre le partage de comptes ; filigrane discret (e-mail) sur les fiches ; aucune donnée de carte sur votre site.

## 3. Paiement : BaridiMob et alternatives

Je n'ai **pas pu confirmer** qu'une passerelle propose BaridiMob en paiement automatique pour un site web. Ce qui est établi par les sources consultées : [Chargily Pay](https://chargily.com/business/pay/term) accepte **CIB et Edahabia**, règle en DZD, retient les fonds ~48 h, et demande une vérification du marchand (potentiellement registre de commerce / compte pro, selon les sources — [exemple](https://dzbuild.com/blog/accept-online-payment-algeria)). À confirmer directement avec Chargily avant de vous engager.

Stratégie en deux temps :

1. **Dès le lancement (sans société) — virement manuel BaridiMob / CCP.** L'étudiant choisit un plan, voit votre RIP/CCP et un code de référence, paie dans BaridiMob, puis envoie la capture du reçu depuis son compte. Vous validez en un clic dans un petit tableau d'administration → abonnement activé. Fiable, gratuit, un peu de travail manuel (OK jusqu'à ~100-200 abonnés).
2. **Ensuite — Chargily Pay (CIB/Edahabia)** pour l'activation automatique, une fois votre statut professionnel en règle.

## 4. Offre et tarifs (hypothèse)

| Formule | Prix | Contenu |
|---|---|---|
| **Gratuit** | 0 DA | Blog + articles, ~10 cas et ~10 fiches en accès libre, compte et progression synchronisée |
| **Fiches de cours** | 800 DA/mois · 6 500 DA/an | Toutes les fiches de systématique |
| **Cas cliniques** | 1 200 DA/mois · 9 500 DA/an | Tous les corrigés + suivi de progression |
| **Pack complet** *(recommandé)* | 1 500 DA/mois · 12 000 DA/an | Fiches + cas + futures mises à jour |
| **Pass DEMS Microbiologie** | ~7 000 DA pour 6 mois | Offre saisonnière avant les examens du DEMS |

Logique : l'annuel revient à ~1 000 DA/mois (−33 %), ce qui pousse vers l'annuel (trésorerie d'avance, moins de désabonnements). Un résident paie déjà des cours privés et des livres bien plus chers ; le prix doit rester « un café par semaine ». **Testez avec 20 étudiants avant de fixer.**

## 5. Blog et articles (page d'accueil)

Rôle : attirer par Google (« antibiogramme interprétation », « BLSE DEMS »…), prouver votre expertise, alimenter les réseaux sociaux. Format : 1 article/semaine, 800-1 200 mots, avec un appel à s'abonner à la fin. Un article = un fichier Markdown (collection `blog`), publié automatiquement. Sur l'accueil : héros, 3 derniers articles, aperçu gratuit d'un cas, tarifs, témoignages, FAQ.

## 6. Refonte visuelle

- Passer de la barre latérale « appli » à un **site vitrine clair** : en-tête fixe (Cours · Cas · Blog · Tarifs · Connexion), grandes sections, beaucoup d'espace.
- Palette plus clinique : bleu profond + turquoise sur fond blanc (le violet actuel est moins « médical »), mode sombre conservé.
- Illustrations de bactéries/boîtes de Petri en SVG, cartes arrondies, typographie Inter + titres serif.
- Tableau de bord étudiant (progression, favoris, dernier cas) une fois connecté — la barre latérale y est conservée.
- Accessibilité (contrastes, clavier) et mobile d'abord : la majorité de vos étudiants lisent sur téléphone.

## 7. Feuille de route

| Phase | Contenu | Durée indicative |
|---|---|---|
| 0 | Décisions : nom de marque, domaine, statut juridique, prix de test | 1 semaine |
| 1 | Refonte visuelle + blog/articles + page tarifs (sans comptes) | 1-2 semaines |
| 2 | Comptes Supabase + tableau de bord + progression synchronisée | 1-2 semaines |
| 3 | Migration du contenu premium hors du dépôt public + paywall | 1 semaine |
| 4 | Abonnements + validation manuelle BaridiMob/CCP + admin | 1 semaine |
| 5 | Chargily Pay automatique, CGV/confidentialité, bêta fermée (20 étudiants) | 1-2 semaines |
| 6 | Lancement public + campagne | — |

## 8. Mettre en ligne

1. Acheter un domaine (≈ 12-15 $/an) ; l'héberger sur **Cloudflare Pages** (gratuit) relié au dépôt.
2. Passer le dépôt GitHub en **privé** (ou en séparer le contenu premium) — indispensable avant de vendre.
3. Créer le projet Supabase (gratuit pour démarrer ; formule Pro ≈ 25 $/mois quand les utilisateurs augmentent) ; configurer l'envoi d'e-mails (SMTP).
4. Variables secrètes dans Cloudflare/Supabase, jamais dans le code.
5. Pages légales : mentions légales, CGV, politique de confidentialité, avertissement « contenu éducatif, ne remplace pas un avis médical ».
6. Statut : renseignez-vous auprès d'un comptable sur le statut d'auto-entrepreneur ou la société selon vos revenus attendus (**à vérifier localement, je ne suis pas juriste**).

## 9. Business plan

**Cible :** résidents en DEMS Microbiologie en Algérie, puis internes et étudiants qui consolident leurs bases. **Atouts :** contenu déjà écrit (428 cas corrigés, 149 fiches), auteur identifié (Dr Namoune), format adapté à l'examen.

**Acquisition :** TikTok/Instagram/Facebook (extraits de cas en 30 s), groupes d'étudiants, parrainage (1 mois offert), partenariat avec des délégués de promotion, articles SEO, essai gratuit de 7 jours sur un chapitre.

**Coûts mensuels estimés (début) :**

| Poste | Estimation |
|---|---|
| Domaine | ~150 DA/mois |
| Cloudflare Pages | 0 |
| Supabase | 0 → ~3 400 DA (25 $) |
| E-mails transactionnels | 0 → faible |
| Frais de paiement | à confirmer auprès du prestataire |
| Publicité (optionnel) | 10 000-30 000 DA |

**Scénarios de revenus annuels** (tous en abonnement annuel à 12 000 DA, avant frais de paiement et impôts) :

| Scénario | Abonnés | Revenu brut |
|---|---|---|
| Prudent | 100 | 1 200 000 DA |
| Réaliste | 300 | 3 600 000 DA |
| Ambitieux | 800 | 9 600 000 DA |

Le seuil de rentabilité est atteint avec **moins de 10 abonnés annuels** si vous n'investissez pas en publicité : le risque est le temps, pas l'argent.

**Risques :** partage de comptes (limite d'appareils, filigrane) ; copie des contenus (filigrane, accès signé, mentions de droits d'auteur) ; paiement (rester flexible : manuel + automatique) ; saisonnalité (pic avant les examens du DEMS → offre Pass DEMS Microbiologie) ; qualité scientifique (relecture, dates de mise à jour affichées sur chaque fiche).

**Prochaines étapes (les 30 jours) :** valider prix et nom auprès de 20 étudiants → lancer la Phase 1 → ouvrir une liste d'attente par e-mail pendant la construction → bêta fermée → lancement avant la prochaine période d'examens du DEMS.

## 10. Nom de la plateforme

Propositions : **MicroClinic** (clair, FR/EN, retenu provisoirement dans le site), **PetriMed**, **Gram**, **MicroDZ**, **Antibiogramme.dz**. Vérifiez la disponibilité du domaine (.com / .dz) et des pages réseaux sociaux avant de décider. Le nom se change à un seul endroit : `BRAND` dans `src/lib/structure.ts`.

## 11. Checklist de lancement (mise à jour)

Fait : vitrine, blog, tarifs, comptes Supabase, synchronisation, paywall Cloudflare, paiement BaridiMob/CCP, admin.

Avant le lancement :
1. **Passer le dépôt GitHub en privé** (sinon tout le contenu reste lisible gratuitement sur GitHub).
2. **Expéditeur d'e-mails** (Resend ou Brevo) relié à Supabase — l'envoi intégré est limité à quelques e-mails/heure.
3. **Pages légales** : CGV, confidentialité, mentions légales, avertissement médical (besoin : statut, e-mail de contact).
4. **Finition design** : photo + bio de l'auteur, captures réelles, témoignages.
5. **Nom de domaine** (ex. microclinic.dz / .com) + nom du titulaire du compte à confirmer sur la page de paiement.

Après le lancement : alerte e-mail à chaque nouveau reçu, articles de blog hebdomadaires, Chargily (CIB/Edahabia) une fois l'entreprise enregistrée.
