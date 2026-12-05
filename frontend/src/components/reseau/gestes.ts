import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ROUTES } from '@/constants/routes';
import { BAREME, enMinuscule, prenomDe, type Gain } from '@/lib/reseau';
import { reseauService } from '@/services/reseau.service';
import { useReseauStore } from '@/stores/useReseauStore';
import type { ArriveeCanal } from './contexte';

/** Le message d'une erreur du serveur, ou un repli générique. */
export function messageErreur(erreur: unknown, repli: string): string {
  return erreur instanceof Error && erreur.message ? erreur.message : repli;
}

/**
 * Les gestes que plusieurs écrans partagent : ouvrir un profil, écrire à un
 * membre, annoncer des points gagnés.
 */
export function useGestes() {
  const navigate = useNavigate();
  const { t } = useTranslation('reseau');

  const erreur = useCallback(
    (e: unknown) => toast.error(messageErreur(e, t('commun.erreur'))),
    [t],
  );

  const versProfil = useCallback(
    (userId: string | null) => {
      if (userId) navigate(ROUTES.RESEAU_MEMBRE(userId));
    },
    [navigate],
  );

  const versCanal = useCallback(
    (canalId: string, arrivee?: ArriveeCanal) => {
      navigate(ROUTES.RESEAU_CANAL(canalId), arrivee ? { state: arrivee } : undefined);
    },
    [navigate],
  );

  /** Des points viennent d'être gagnés : on le dit, et on relit les compteurs. */
  const apresGains = useCallback(
    (gains: readonly Gain[]) => {
      if (gains.length === 0) return;
      for (const gain of gains) {
        toast.success(t(`gains.${gain}`, { points: BAREME[gain] }));
      }
      void reseauService.chargerMoi().catch(() => undefined);
      void reseauService.chargerMembres().catch(() => undefined);
    },
    [t],
  );

  /**
   * Ouvre la conversation avec un membre. `brouillon` préremplit le message
   * tant qu'on ne lui a encore rien écrit ; `accepte` dit qu'on répond à une
   * proposition d'aide (le serveur crédite alors les points une seule fois).
   */
  const ecrireA = useCallback(
    async (userId: string, options: { brouillon?: string; accepte?: boolean } = {}) => {
      try {
        const pointsAvant = useReseauStore.getState().moi?.points ?? 0;
        const canalId = await reseauService.ouvrirDirect(userId, Boolean(options.accepte));
        void reseauService.chargerResume().catch(() => undefined);
        if (options.accepte) {
          const moi = await reseauService.chargerMoi().catch(() => null);
          if (moi && moi.points > pointsAvant) {
            toast.success(t('gains.aide_acceptee', { points: BAREME.aide_acceptee }));
          }
        }
        versCanal(canalId, options.brouillon ? { brouillon: options.brouillon } : undefined);
      } catch (e) {
        erreur(e);
      }
    },
    [erreur, t, versCanal],
  );

  /** « Dire bonjour » : le premier message est proposé, jamais envoyé d'office. */
  const direBonjour = useCallback(
    (userId: string, accepte = false) => {
      const { moi, parId } = useReseauStore.getState();
      const autre = parId[userId];
      if (!moi || !autre) return ecrireA(userId, { accepte });
      const variables = {
        prenom: prenomDe(autre.nom),
        moi: prenomDe(moi.nom),
        lieu: moi.lieu,
        recherche: enMinuscule(moi.cherchePhrase),
      };
      // Le même premier message dans les deux cas : un membre suggéré par
      // Monumia n'a rien proposé, on ne le remercie pas d'une offre qu'il n'a pas faite.
      const brouillon = t(moi.cherchePhrase ? 'brouillons.bonjour' : 'brouillons.bonjourSansRecherche', variables);
      return ecrireA(userId, { brouillon, accepte });
    },
    [ecrireA, t],
  );

  return { versProfil, versCanal, apresGains, ecrireA, direBonjour, erreur };
}
