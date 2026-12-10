// Adresse affichée aux utilisateurs quand quelque chose ne fonctionne pas (pied de page, messages d'erreur).
// À remplacer si vous utilisez une autre adresse (cf. GUIDE-LANCEMENT.md, étape 2).
export const CONTACT_EMAIL = 'contact@microclinic.com';
export const contactHref = (subject = 'Aide MicroClinic') => `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`;
