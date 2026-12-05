import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { reseauService } from '@/services/reseau.service';
import { useGestes } from './gestes';

/**
 * Écrire, réagir et supprimer dans un canal. Chaque geste relit le canal : le
 * serveur reste la seule vérité sur l'ordre des messages et les compteurs.
 */
export function useActionsCanal(canalId: string) {
  const { t } = useTranslation('reseau');
  const { apresGains, erreur } = useGestes();

  const recharger = useCallback(
    () => reseauService.ouvrirCanal(canalId).catch(() => undefined),
    [canalId],
  );

  const poster = useCallback(
    async (texte: string, options: { demandeAide?: boolean; parentId?: string } = {}) => {
      try {
        const { gains } = await reseauService.poster(canalId, texte, options);
        await recharger();
        apresGains(gains);
        return true;
      } catch (e) {
        erreur(e);
        return false;
      }
    },
    [apresGains, canalId, erreur, recharger],
  );

  const reagir = useCallback(
    async (messageId: string, emoji: string) => {
      try {
        await reseauService.reagir(messageId, emoji);
        await recharger();
      } catch (e) {
        erreur(e);
      }
    },
    [erreur, recharger],
  );

  const supprimer = useCallback(
    async (messageId: string) => {
      if (!window.confirm(t('fil.confirmerSuppression'))) return;
      try {
        await reseauService.supprimerMessage(messageId);
        await recharger();
      } catch (e) {
        erreur(e);
      }
    },
    [erreur, recharger, t],
  );

  return { recharger, poster, reagir, supprimer };
}
