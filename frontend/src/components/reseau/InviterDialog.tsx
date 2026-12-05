import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { chercherMembres } from '@/lib/reseau';
import { reseauService } from '@/services/reseau.service';
import { useReseauStore } from '@/stores/useReseauStore';
import { AvatarMembre } from './elements';
import { Fenetre } from './Fenetre';
import { useGestes } from './gestes';
import { Icone } from './Icone';
import { useLibelles } from './libelles';

/** Au-delà, on demande de préciser la recherche plutôt que de dérouler l'annuaire. */
const VISIBLES = 30;

/**
 * Inviter des membres du réseau dans un groupe. L'invité trouve l'invitation
 * dans « Pour vous » et entre en l'acceptant ; le serveur refuse l'invitation
 * d'un simple membre dans un groupe privé.
 */
export function InviterDialog({ canalId, onFermer }: { canalId: string; onFermer: () => void }) {
  const { t } = useTranslation('reseau');
  const libelles = useLibelles();
  const { erreur } = useGestes();
  const moi = useReseauStore((s) => s.moi);
  const membres = useReseauStore((s) => s.membres);
  const ouvert = useReseauStore((s) => s.canaux[canalId]);
  const [q, setQ] = useState('');
  const [envoi, setEnvoi] = useState<string | null>(null);

  const candidats = useMemo(() => {
    const dedans = new Set(ouvert?.membres ?? []);
    const dehors = membres.filter((m) => m.userId !== moi?.userId && !dedans.has(m.userId));
    const saisie = q.trim();
    return saisie.length >= 2 ? chercherMembres(dehors, saisie) : dehors;
  }, [membres, moi, ouvert, q]);

  if (!ouvert) return null;
  const invites = new Set(ouvert.invites);

  async function inviter(userId: string) {
    setEnvoi(userId);
    try {
      const { etat } = await reseauService.inviterAuGroupe(canalId, userId);
      const nom = libelles.nomMembre(userId);
      // Qui avait déjà demandé l'entrée entre aussitôt, invité par un administrateur.
      toast.success(t(etat === 'membre' ? 'groupes.adhesionAcceptee' : 'groupes.invitation.faite', { nom }));
      await Promise.all([reseauService.ouvrirCanal(canalId), reseauService.chargerResume()]);
    } catch (e) {
      erreur(e);
    } finally {
      setEnvoi(null);
    }
  }

  return (
    <Fenetre
      ouverte
      onFermer={onFermer}
      titre={t('groupes.invitation.titre', { nom: ouvert.canal.nom })}
      description={t('groupes.invitation.texte')}
      large
    >
      <label className="rz-search rz-search-dlg">
        <Icone nom="loupe" />
        <span className="sr-only">{t('groupes.invitation.chercher')}</span>
        <input
          type="search"
          value={q}
          autoFocus
          placeholder={t('groupes.invitation.chercher')}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <div className="rz-chlist rz-invites">
        {candidats.slice(0, VISIBLES).map((m) => (
          <div key={m.userId} className="rz-chrow">
            <AvatarMembre id={m.userId} />
            <div>
              <b>{m.nom}</b>
              <small>{[m.lieu, libelles.commune(m)].filter(Boolean).join(', ')}</small>
            </div>
            {invites.has(m.userId) ? (
              <button className="rz-btn rz-b-line rz-sm" type="button" disabled>
                {t('groupes.invitation.envoyee')}
              </button>
            ) : (
              <button
                className="rz-btn rz-b-acc rz-sm"
                type="button"
                disabled={envoi === m.userId}
                onClick={() => void inviter(m.userId)}
              >
                {t('groupes.invitation.inviter')}
              </button>
            )}
          </div>
        ))}
        {candidats.length === 0 && (
          <p style={{ color: 'var(--rz-mute)' }}>
            {t(q.trim().length >= 2 ? 'groupes.invitation.aucun' : 'groupes.invitation.tous')}
          </p>
        )}
        {candidats.length > VISIBLES && (
          <p className="rz-lieu">{t('groupes.invitation.preciser', { count: candidats.length - VISIBLES })}</p>
        )}
      </div>
      <div className="rz-row">
        <button className="rz-btn rz-b-line" type="button" onClick={onFermer}>
          {t('commun.fermer')}
        </button>
      </div>
    </Fenetre>
  );
}
