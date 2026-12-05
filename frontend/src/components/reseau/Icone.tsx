import type { ReactNode, SVGProps } from 'react';

/**
 * Les pictogrammes de Monumia Réseau, repris du prototype. Un jeu à part de
 * `Picto` (celui des écrans de l'application) : le réseau a ses propres signes
 * (main levée, mégaphone, étincelle) et un trait plus fin.
 */
const TRAIT = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

const DESSINS = {
  trophee: <path {...TRAIT} d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4" />,
  megaphone: <path {...TRAIT} d="M4 10v4h3l7 4V6L7 10zM17.5 9a4 4 0 0 1 0 6M7 14l1.5 5h2.5l-1-5" />,
  plus: <path {...TRAIT} strokeWidth={2.2} d="M12 5v14M5 12h14" />,
  envoyer: <path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6l.1 6.5L15 12 3.5 13.9z" />,
  croix: <path {...TRAIT} strokeWidth={2.2} d="M6 6l12 12M18 6 6 18" />,
  menu: <path {...TRAIT} strokeWidth={2.2} d="M4 7h16M4 12h16M4 17h16" />,
  loupe: (
    <g {...TRAIT} strokeWidth={2.2}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </g>
  ),
  main: <path {...TRAIT} d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11M11 10.5v-6a1.5 1.5 0 0 1 3 0V11M14 6.5a1.5 1.5 0 0 1 3 0v6.5c0 4.5-2.5 7.5-6 7.5-3 0-4.3-1.5-6.3-5L3.5 12a1.5 1.5 0 0 1 2.6-1.4L8 13" />,
  etincelle: <path {...TRAIT} d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" />,
  bulle: <path {...TRAIT} d="M4 5.5h16v11H9l-5 4z" />,
  coche: <path {...TRAIT} strokeWidth={2.6} d="m5 12.5 4.5 4.5L19 7.5" />,
  echange: <path {...TRAIT} d="M7 7h12l-3-3M17 17H5l3 3" />,
  repere: (
    <g {...TRAIT}>
      <path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </g>
  ),
  photo: (
    <g {...TRAIT}>
      <path d="M4 8.5h3.2L8.8 6h6.4l1.6 2.5H20v10H4z" />
      <circle cx="12" cy="13.2" r="3.2" />
    </g>
  ),
  cadenas: (
    <g {...TRAIT} strokeWidth={2.2}>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </g>
  ),
  lien: <path {...TRAIT} strokeWidth={2.2} d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L11.5 6.8M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5" />,
  etoile: <path fill="currentColor" d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />,
  crayon: <path {...TRAIT} d="M4 20h4L19 9l-4-4L4 16z" />,
  membres: (
    <g {...TRAIT}>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" />
      <path d="M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.8c2 .7 3.2 2.4 3.5 5.2" />
    </g>
  ),
  bouclier: <path {...TRAIT} d="M12 3 5 6v5.5c0 4.4 3 7.7 7 9.5 4-1.8 7-5.1 7-9.5V6z" />,
  ajoutMembre: (
    <g {...TRAIT}>
      <circle cx="10" cy="8" r="3.6" />
      <path d="M3.5 20c.6-3.7 3.2-5.6 6.5-5.6 1.4 0 2.7.3 3.7 1M18 13v6M15 16h6" />
    </g>
  ),
  clocheBarree: (
    <g {...TRAIT}>
      <path d="M8.6 5.2A5.5 5.5 0 0 1 17.5 9.5c0 2.2.4 3.8 1 5M6.5 9.5c0 3.5-1 5.3-2 6.5h11.5M10 19a2.2 2.2 0 0 0 4 0" />
      <path d="M4 4l16 16" />
    </g>
  ),
  cloche: <path {...TRAIT} d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 3.5 1 5.3 2 6.5h-15c1-1.2 2-3 2-6.5M10 19a2.2 2.2 0 0 0 4 0" />,
  points: (
    <g fill="currentColor">
      <circle cx="5.5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="18.5" cy="12" r="1.7" />
    </g>
  ),
  sortie: <path {...TRAIT} d="M14 4h4.5v16H14M10 8l-4 4 4 4M6 12h9" />,
  corbeille: <path {...TRAIT} d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.5 11v5M13.5 11v5" />,
} satisfies Record<string, ReactNode>;

export type NomIcone = keyof typeof DESSINS;

export function Icone({
  nom,
  className = 'rz-i',
  ...reste
}: { nom: NomIcone } & Omit<SVGProps<SVGSVGElement>, 'children'>) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false" {...reste}>
      {DESSINS[nom]}
    </svg>
  );
}
