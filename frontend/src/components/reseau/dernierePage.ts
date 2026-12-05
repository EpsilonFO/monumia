import { ROUTES } from '@/constants/routes';

/**
 * Le dernier écran du réseau où l'on se trouvait, pour y revenir quand on
 * repasse par l'onglet « Réseau » après un détour dans l'application. Gardé le
 * temps de l'onglet du navigateur, et par compte : le store du réseau, lui, est
 * vidé dès qu'on sort de l'espace.
 */
const cle = (userId: string) => `monumia.reseau.dernierePage:${userId}`;

export function lireDernierePage(userId: string): string | null {
  try {
    const chemin = sessionStorage.getItem(cle(userId));
    // Jamais autre chose qu'un écran du réseau, et rien à faire pour l'accueil.
    return chemin && chemin.startsWith(`${ROUTES.RESEAU}/`) ? chemin : null;
  } catch {
    return null;
  }
}

export function memoriserDernierePage(userId: string, chemin: string): void {
  try {
    sessionStorage.setItem(cle(userId), chemin);
  } catch {
    /* stockage indisponible : on reviendra sur « Pour vous » */
  }
}
