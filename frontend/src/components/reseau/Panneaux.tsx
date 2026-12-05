import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ROUTES } from '@/constants/routes';
import type { CarteMembre, MessageReseau } from '@/types';
import { BAREME, prenomDe } from '@/lib/reseau';
import { reseauService } from '@/services/reseau.service';
import { useAuthStore } from '@/stores/useAuthStore';
import { useReseauStore } from '@/stores/useReseauStore';
import { useActionsCanal } from './actionsCanal';
import { Compositeur } from './Compositeur';
import { useReseauUi, type Panneau } from './contexte';
import { AvatarAvecCarte } from './CarteMention';
import { AvatarMembre, Etoiles, Notation } from './elements';
import { useGestes } from './gestes';
import { Icone } from './Icone';
import { useLibelles } from './libelles';
import { MessageLigne } from './MessageLigne';

function Entete({ titre }: { titre: string }) {
  const { t } = useTranslation('reseau');
  const { fermerPanneau } = useReseauUi();
  return (
    <div className="rz-panel-h">
      <b>{titre}</b>
      <button className="rz-x" type="button" onClick={fermerPanneau} aria-label={t('commun.fermer')}>
        <Icone nom="croix" />
      </button>
    </div>
  );
}

/**
 * « Dire merci » sous une réponse à sa propre demande d'aide : une note de 1 à
 * 5, qui compte dans la moyenne de celui qui a aidé.
 */
function Merci({ reponse, note, onNote }: { reponse: MessageReseau; note?: number; onNote: () => void }) {
  const { t } = useTranslation('reseau');
  const libelles = useLibelles();
  const { apresGains, erreur } = useGestes();
  const [envoi, setEnvoi] = useState(false);
  const prenom = prenomDe(libelles.nomMembre(reponse.auteurId));

  if (note) {
    return (
      <div className="rz-merci">
        <Etoiles note={note} />
        {t('fil.merciDit', { prenom })}
      </div>
    );
  }
  return (
    <div className="rz-merci">
      {t('fil.merciQuestion')}
      <Notation
        libelle={t('fil.merciNoter', { prenom })}
        desactive={envoi}
        onNoter={async (valeur) => {
          setEnvoi(true);
          try {
            await reseauService.remercier(reponse.id, valeur);
            toast.success(t('fil.merciEnvoye', { prenom, count: valeur }));
            apresGains(['merci']);
            onNote();
          } catch (e) {
            erreur(e);
          } finally {
            setEnvoi(false);
          }
        }}
      />
      <span className="rz-lieu">{t('commun.plusPoints', { count: BAREME.merci })}</span>
    </div>
  );
}

function PanneauFil({ canalId, messageId }: { canalId: string; messageId: string }) {
  const { t } = useTranslation('reseau');
  const { fermerPanneau } = useReseauUi();
  const libelles = useLibelles();
  const { versProfil } = useGestes();
  const actions = useActionsCanal(canalId);
  const moi = useReseauStore((s) => s.moi);
  const membres = useReseauStore((s) => s.membres);
  const parId = useReseauStore((s) => s.parId);
  const ouvert = useReseauStore((s) => s.canaux[canalId]);
  const estAdmin = useAuthStore((s) => Boolean(s.user?.estAdmin));
  const message = ouvert?.messages.find((m) => m.id === messageId);
  const corps = useRef<HTMLDivElement>(null);
  const nbReponses = message?.reponses?.length ?? 0;

  useEffect(() => {
    const el = corps.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [nbReponses]);

  // Le message a été supprimé pendant que son fil était ouvert.
  const disparu = Boolean(ouvert) && !message;
  useEffect(() => {
    if (disparu) fermerPanneau();
  }, [disparu, fermerPanneau]);

  const noms = useMemo(() => {
    const tous = membres.map((m) => m.nom);
    return moi ? [...tous, moi.nom] : tous;
  }, [membres, moi]);
  const mentionnables = useMemo(
    () =>
      (ouvert?.membres ?? [])
        .filter((id) => id !== moi?.userId)
        .map((id) => parId[id])
        .filter((m): m is CarteMembre => Boolean(m)),
    [ouvert, parId, moi],
  );

  if (!ouvert || !message || !moi) return null;
  const reponses = message.reponses ?? [];
  const maDemande = message.demandeAide && message.auteurId === moi.userId;
  const moderateur = estAdmin || ouvert.canal.monRole === 'admin';
  const supprimable = (m: MessageReseau) => m.auteurId === moi.userId || (moderateur && Boolean(m.auteurId));

  return (
    <>
      <Entete titre={t('fil.titreFil', { nom: libelles.nomCanal(ouvert.canal) })} />
      <div className="rz-panel-b" ref={corps}>
        <MessageLigne
          message={message}
          contexte="tete"
          noms={noms}
          onProfil={versProfil}
          onReagir={(emoji) => void actions.reagir(message.id, emoji)}
          onSupprimer={supprimable(message) ? () => void actions.supprimer(message.id) : undefined}
        />
        <div className="rz-replies">{t('fil.reponses', { count: reponses.length })}</div>
        {reponses.map((r) => (
          <MessageLigne
            key={r.id}
            message={r}
            contexte="reponse"
            noms={noms}
            onProfil={versProfil}
            onReagir={(emoji) => void actions.reagir(r.id, emoji)}
            onSupprimer={supprimable(r) ? () => void actions.supprimer(r.id) : undefined}
            pied={
              maDemande && r.auteurId && r.auteurId !== moi.userId ? (
                <Merci reponse={r} note={ouvert.mesNotes[r.id]} onNote={() => void actions.recharger()} />
              ) : undefined
            }
          />
        ))}
      </div>
      <Compositeur
        placeholder={t('fil.repondre')}
        mentionnables={mentionnables}
        onEnvoyer={(texte) => actions.poster(texte, { parentId: message.id })}
      />
    </>
  );
}

/**
 * Un membre dans la liste : sa carte ouvre son profil. Dans un groupe, les
 * administrateurs portent l'étiquette, et un administrateur dispose d'un menu
 * sur chacun des autres (le serveur refait le contrôle).
 */
function LigneMembre({
  id,
  admin,
  menu,
  onClick,
}: {
  id: string;
  admin?: boolean;
  menu?: ReactNode;
  onClick: () => void;
}) {
  const { t } = useTranslation('reseau');
  const libelles = useLibelles();
  const moi = useReseauStore((s) => s.moi);
  const membre = useReseauStore((s) => s.parId[id]);
  const carte = membre ?? (moi?.userId === id ? moi : undefined);
  const distance = carte && moi?.userId !== id ? libelles.distance(carte) : '';
  return (
    <div className="rz-mbr">
      <button type="button" onClick={onClick}>
        <AvatarMembre id={id} />
        <span style={{ minWidth: 0 }}>
          <b className="rz-who">{libelles.nomMembre(id)}</b>
          <span className="rz-lieu">{[carte?.lieu, distance].filter(Boolean).join(' · ')}</span>
        </span>
      </button>
      {admin && <span className="rz-role">{t('groupes.admin')}</span>}
      {menu}
    </div>
  );
}

function PanneauMembres({ panneau }: { panneau: Extract<Panneau, { genre: 'membres' }> }) {
  const { t } = useTranslation('reseau');
  const navigate = useNavigate();
  const { fermerPanneau, ouvrirInvitation } = useReseauUi();
  const libelles = useLibelles();
  const { versProfil, erreur } = useGestes();
  const moi = useReseauStore((s) => s.moi);
  const ouvert = useReseauStore((s) => (panneau.canalId ? s.canaux[panneau.canalId] : undefined));
  const canal = ouvert?.canal;
  const demandes = ouvert?.demandes ?? [];
  const groupe = canal?.genre === 'groupe';
  const jAdministre = groupe && canal?.monRole === 'admin';
  const admins = useMemo(() => new Set(ouvert?.admins ?? []), [ouvert]);
  // Dans un groupe privé, seuls les administrateurs invitent.
  const peutInviter = groupe && (jAdministre || !canal?.prive);

  /** Un geste d'administration : on l'annonce, puis le canal et la barre sont relus. */
  async function gerer(geste: () => Promise<unknown>, annonce: string) {
    if (!canal) return;
    try {
      await geste();
      toast.success(annonce);
      await Promise.all([reseauService.ouvrirCanal(canal.id), reseauService.chargerResume()]);
    } catch (e) {
      erreur(e);
    }
  }

  function trancher(userId: string, accepter: boolean) {
    if (!canal) return;
    const nom = libelles.nomMembre(userId);
    void gerer(
      () => (accepter ? reseauService.accepterAdhesion(canal.id, userId) : reseauService.refuserAdhesion(canal.id, userId)),
      t(accepter ? 'groupes.adhesionAcceptee' : 'groupes.adhesionRefusee', { nom }),
    );
  }

  function reglerRole(userId: string, role: 'admin' | 'membre') {
    if (!canal) return;
    const nom = libelles.nomMembre(userId);
    void gerer(
      () => reseauService.reglerRoleGroupe(canal.id, userId, role),
      t(role === 'admin' ? 'groupes.adminNomme' : 'groupes.adminRetire', { nom }),
    );
  }

  function retirer(userId: string) {
    if (!canal) return;
    const nom = libelles.nomMembre(userId);
    if (!window.confirm(t('groupes.confirmerRetrait', { nom, groupe: canal.nom }))) return;
    void gerer(() => reseauService.retirerDuGroupe(canal.id, userId), t('groupes.membreRetire', { nom }));
  }

  async function basculerSilencieux() {
    if (!canal) return;
    const actif = !canal.silencieux;
    try {
      await reseauService.reglerSilencieux(canal.id, actif);
      useReseauStore.getState().setSilencieux(canal.id, actif);
      toast.success(
        t(actif ? 'groupes.silencieuxPose' : 'groupes.silencieuxRetire', { nom: libelles.nomCanal(canal) }),
      );
    } catch (e) {
      erreur(e);
    }
  }

  async function quitter() {
    if (!canal || !ouvert) return;
    // Seul administrateur d'un groupe qui a d'autres membres : le rôle va passer.
    const relais = jAdministre && admins.size === 1 && ouvert.membres.length > 1;
    const question = t(relais ? 'groupes.confirmerQuitterAdmin' : 'groupes.confirmerQuitter', { nom: canal.nom });
    if (!window.confirm(question)) return;
    try {
      await reseauService.quitter(canal.id);
      useReseauStore.getState().oublierCanal(canal.id);
      await reseauService.chargerResume();
      fermerPanneau();
      navigate(ROUTES.RESEAU);
      toast.success(t('groupes.quitte', { nom: canal.nom }));
    } catch (e) {
      erreur(e);
    }
  }

  // Dans un canal, la liste suit ses membres réels (une adhésion acceptée y apparaît).
  const ids = ouvert ? ouvert.membres : panneau.ids;

  const menuDe = (id: string) => {
    if (!jAdministre || id === moi?.userId) return undefined;
    const nom = libelles.nomMembre(id);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="rz-x" type="button" aria-label={t('groupes.gerer', { nom })}>
            <Icone nom="points" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {admins.has(id) ? (
            <DropdownMenuItem onSelect={() => reglerRole(id, 'membre')}>{t('groupes.retirerAdmin')}</DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => reglerRole(id, 'admin')}>{t('groupes.nommerAdmin')}</DropdownMenuItem>
          )}
          <DropdownMenuItem variant="destructive" onSelect={() => retirer(id)}>
            {t('groupes.retirerMembre')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  return (
    <>
      <Entete titre={panneau.titre} />
      <div className="rz-panel-b">
        {peutInviter && canal && (
          <p style={{ padding: '6px 16px 10px' }}>
            <button className="rz-btn rz-b-line rz-sm" type="button" onClick={() => ouvrirInvitation(canal.id)}>
              <Icone nom="ajoutMembre" />
              {t('groupes.inviter')}
            </button>
          </p>
        )}
        {demandes.length > 0 && (
          <>
            <div className="rz-replies">{t('groupes.demandes', { count: demandes.length })}</div>
            {demandes.map((id) => (
              <div key={id} className="rz-msg">
                <AvatarAvecCarte id={id} />
                <div style={{ minWidth: 0 }}>
                  <button className="rz-who" type="button" onClick={() => versProfil(id)}>
                    {libelles.nomMembre(id)}
                  </button>
                  <div className="rz-n-a">
                    <button className="rz-btn rz-b-acc rz-sm" type="button" onClick={() => trancher(id, true)}>
                      {t('commun.accepter')}
                    </button>
                    <button className="rz-btn rz-b-line rz-sm" type="button" onClick={() => trancher(id, false)}>
                      {t('commun.refuser')}
                    </button>
                  </div>
                </div>
              </div>
            ))}
            <div className="rz-replies">{t('fil.membres')}</div>
          </>
        )}
        {ids.map((id) => (
          <LigneMembre key={id} id={id} admin={admins.has(id)} menu={menuDe(id)} onClick={() => versProfil(id)} />
        ))}
        {panneau.enPlus > 0 && (
          <p className="rz-lieu" style={{ padding: '8px 16px' }}>
            {t('fil.autresMembres', { count: panneau.enPlus })}
          </p>
        )}
      </div>
      {canal && canal.genre !== 'direct' && (
        <div className="rz-panel-f">
          <button className="rz-act" type="button" aria-pressed={Boolean(canal.silencieux)} onClick={() => void basculerSilencieux()}>
            <Icone nom={canal.silencieux ? 'cloche' : 'clocheBarree'} />
            {t(canal.silencieux ? 'groupes.reactiver' : 'groupes.silencieux')}
          </button>
          {groupe && (
            <button className="rz-act rz-danger" type="button" onClick={() => void quitter()}>
              <Icone nom="sortie" />
              {t('groupes.quitter')}
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Le panneau de droite : un fil de réponses, ou une liste de membres. */
export function PanneauReseau() {
  const { t } = useTranslation('reseau');
  const { panneau } = useReseauUi();
  if (!panneau) return null;
  return (
    <aside className="rz-panel" aria-label={t('fil.panneau')}>
      {panneau.genre === 'fil' ? (
        <PanneauFil key={panneau.messageId} canalId={panneau.canalId} messageId={panneau.messageId} />
      ) : (
        <PanneauMembres panneau={panneau} />
      )}
    </aside>
  );
}
