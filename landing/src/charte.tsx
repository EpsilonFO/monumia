import type { CSSProperties } from 'react';
import { sessionActive } from './session';

/* Ce que partagent toutes les pages du site vitrine : la charte, la marque, et
   les destinations vers l'application. */

export const APP_URL = import.meta.env.VITE_APP_URL || 'https://app.monumia.fr';

// API publique, pour la recherche Mérimée (même route que l'application).
export const API_URL = import.meta.env.VITE_API_URL || 'https://app.monumia.fr/api';

// Préfixe des assets de public/ et des pages : '/' en prod, '/landing/' en beta.
// import.meta.env.BASE_URL finit toujours par '/' (garanti par Vite).
export const BASE = import.meta.env.BASE_URL;

export const CONTACT_EMAIL = 'contact@monumia.fr';
export const MAILTO_CONTACT = `mailto:${CONTACT_EMAIL}`;

/* Les pages du site. Le fallback SPA de nginx sert index.html pour toute
   route, main.tsx choisit la page selon le chemin. */
export const CHEMINS = {
  accueil: BASE,
  offres: `${BASE}offres`,
  equipe: `${BASE}equipe`,
  cgu: `${BASE}cgu`,
  confidentialite: `${BASE}confidentialite`,
} as const;

/* ────────────────────────────────────────────
   Charte Monumia : les couleurs de l'application (frontend/src/index.css).
   Les mêmes valeurs existent en classes Tailwind (`bg-bleu`, `text-accent`…),
   déclarées dans index.css.
   ──────────────────────────────────────────── */

export const C = {
  blue:       '#0a369d',   // bleu profond, institutionnel
  blueLight:  '#5c95ff',   // bleu clair, liens et infographies
  orange:     '#f17105',   // orange, action et signature
  orangeVif:  '#fc8905',   // orange vif, accentuation
  cream:      '#fdf9f0',   // crème, fond par excellence
  ink:        '#222b35',   // noir bleuté, corps de texte
  inkSoft:    'rgba(34, 43, 53, 0.74)',
  inkFaint:   'rgba(34, 43, 53, 0.52)',
  card:       '#fffefb',   // carte, à peine plus claire que le crème
  border:     '#ece3d2',   // bordure chaude
  paleBlue:   '#eef3ff',
  paleOrange: '#feeedd',
} as const;

/* La fleur Monumia (public/logo.svg) servie en masque CSS : la couleur se
   pilote par `color` (currentColor), comme un glyphe vectoriel recolorable. */
const LOGO_URL = `url(${BASE}logo.svg)`;

export function Clover({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return (
    <span
      aria-hidden="true"
      className={className}
      style={{
        display: 'inline-block',
        backgroundColor: 'currentColor',
        WebkitMaskImage: LOGO_URL,
        maskImage: LOGO_URL,
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center',
        maskPosition: 'center',
        WebkitMaskSize: 'contain',
        maskSize: 'contain',
        ...style,
      }}
    />
  );
}

/* ────────────────────────────────────────────
   Destinations vers l'application
   ──────────────────────────────────────────── */

/* Parcours DÉCOUVERTE : le visiteur décrit son monument et obtient son
   diagnostic AVANT d'avoir un compte (le wizard monument de l'app est public,
   l'inscription n'arrive qu'à la fin). */
export const URL_DECOUVERTE = `${APP_URL}/app/monuments/nouveau`;

/* Espace du compte. La landing ne sait QUE qu'une session existe : c'est
   l'application qui choisit entre tableau de bord, fiche du monument et
   wizard (elle seule connaît l'offre et les biens du compte). Sans session,
   elle renvoie à l'écran de connexion. */
export const URL_COMPTE = `${APP_URL}/mon-compte`;

/* La fiche de création du monument, ouverte depuis la recherche : avec la
   notice Mérimée choisie, ou avec le nom tapé quand le monument n'a pas été
   trouvé (MonumentWizardPage lit `merimee` et `nom`). */
export function urlFicheMonument(params: { merimee: string } | { nom: string }): string {
  return `${URL_DECOUVERTE}?${new URLSearchParams(params)}`;
}

/* Tout CTA d'ENTRÉE dans le produit passe par ici. Connecté, le parcours
   découverte n'a pas de sens : il redemanderait de décrire un monument déjà
   enregistré. Le cookie est relu à CHAQUE clic, et non au rendu : entre-temps
   on a pu se déconnecter dans l'onglet d'à côté. */
export function destinationEntree(): string {
  return sessionActive() ? URL_COMPTE : URL_DECOUVERTE;
}
