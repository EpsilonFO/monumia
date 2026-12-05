import type { NomPicto } from '@/components/shared/ecrans/Picto';
import i18n from '@/i18n';
import { ROUTES } from '@/constants/routes';
import { libelleMonuments, type Offre } from '@/lib/offres';

export interface NavItem {
  to: string;
  picto: NomPicto;
  label: string;
  /** Libellé de la barre du bas : quatre onglets y tiennent dans 400 px. */
  court?: string;
  end?: boolean;
  /** Infobulle, quand le libellé ne dit pas à quoi sert l'entrée. */
  title?: string;
}

/**
 * Navigation principale du propriétaire — peu d'entrées, présentées en barre
 * haute (et repliées en bas sur mobile, cf. BottomNav).
 *
 * Les quatre entrées sont visibles pour tout le monde, et mènent toutes où elles
 * disent. La dernière, Monumia Réseau (l'espace d'entraide entre membres), a
 * pris la place du Blog, qui reste en ligne à `/blog` mais n'est plus dans la
 * navigation. Le tableau de bord est réservé à l'offre Multi-monuments, mais ce
 * n'est PAS la navigation qui le garde : la page s'ouvre, floutée, avec le
 * paywall devant (cf. DashboardRoute). Un onglet absent ne dit rien de ce qui
 * manque, et un onglet détourné vers les tarifs mentirait sur sa destination.
 *
 * Dans un fichier à part de `ownerNav.tsx` : mélanger une fonction utilitaire
 * et un composant dans le même module casse le rafraîchissement à chaud de Vite.
 */
export function navItemsPour(offre: Offre): NavItem[] {
  return [
    {
      to: ROUTES.DASHBOARD,
      picto: 'grille',
      label: i18n.t('shell:navigation.tableauDeBord'),
      court: i18n.t('shell:navigation.accueil'),
      end: true,
    },
    {
      to: ROUTES.MONUMENTS,
      picto: 'maison',
      label: libelleMonuments(offre),
      court: offre.monumentsMax === 1 ? i18n.t('shell:navigation.monument') : i18n.t('shell:navigation.monuments'),
    },
    {
      to: ROUTES.DOCUMENTS,
      picto: 'doc',
      label: i18n.t('shell:navigation.mesDocuments'),
      court: i18n.t('shell:navigation.documents'),
      title: i18n.t('shell:navigation.documentsTitre'),
    },
    {
      to: ROUTES.RESEAU,
      picto: 'equipe',
      label: i18n.t('shell:navigation.reseau'),
      title: i18n.t('shell:navigation.reseauTitre'),
    },
  ];
}
