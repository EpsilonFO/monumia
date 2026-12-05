import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { ROUTES } from '@/constants/routes';
import { reseauService } from '@/services/reseau.service';
import { useAuthStore } from '@/stores/useAuthStore';
import { useReseauStore } from '@/stores/useReseauStore';

/** Une minute : la pastille n'est pas une messagerie, elle dit qu'il y a du nouveau. */
const RELECTURE_MS = 60_000;

/**
 * Tient à jour la pastille de l'onglet « Réseau » tant qu'on est AILLEURS dans
 * l'application. À monter une seule fois (AppLayout) : la barre haute et la
 * barre du bas lisent toutes deux le même compteur dans le store.
 *
 * Dans le réseau, on ne relit rien ici : la page relit déjà son résumé, bien
 * plus souvent, et `setResume` recompte la pastille au passage.
 */
export function useVeilleNonLusReseau() {
  const token = useAuthStore((s) => s.token);
  const { pathname } = useLocation();
  const dansReseau = pathname === ROUTES.RESEAU || pathname.startsWith(`${ROUTES.RESEAU}/`);

  useEffect(() => {
    if (!token || dansReseau) return;
    let vivant = true;
    const lire = () => {
      if (document.visibilityState !== 'visible') return;
      reseauService
        .nonLus()
        .then((n) => {
          if (vivant) useReseauStore.getState().setNonLusOnglet(n);
        })
        // Une panne du réseau ne doit rien dire dans la barre de l'application.
        .catch(() => undefined);
    };
    lire();
    const minuterie = window.setInterval(lire, RELECTURE_MS);
    document.addEventListener('visibilitychange', lire);
    return () => {
      vivant = false;
      window.clearInterval(minuterie);
      document.removeEventListener('visibilitychange', lire);
    };
  }, [token, dansReseau]);
}
