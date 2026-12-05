import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ROUTES } from '@/constants/routes';
import type { CanalOuvert, CarteMembre } from '@/types';
import { isAccessLostError } from '@/lib/api-error';
import { cleJour, estSuite } from '@/lib/reseau';
import { reseauService } from '@/services/reseau.service';
import { useAuthStore } from '@/stores/useAuthStore';
import { useReseauStore } from '@/stores/useReseauStore';
import { useActionsCanal } from './actionsCanal';
import { Compositeur } from './Compositeur';
import { useReseauUi, type ArriveeCanal } from './contexte';
import { memoriserDernierePage } from './dernierePage';
import { AvatarAvecCarte } from './CarteMention';
import { AvatarMembre, PastilleCanal } from './elements';
import { EnTete } from './EnTete';
import { useGestes } from './gestes';
import { Icone } from './Icone';
import { useLibelles } from './libelles';
import { MessageLigne } from './MessageLigne';

/** Pas de temps réel dans cette version : le canal ouvert est relu à ce rythme. */
const RELECTURE_MS = 6000;
/** En deçà de cette distance du bas, un nouveau message fait suivre le défilement. */
const SEUIL_BAS_PX = 120;

export function FilCanal() {
  const { canalId = '' } = useParams();
  // `key` : changer de canal repart d'un état neuf (défilement, brouillon, relecture).
  return <Fil key={canalId} canalId={canalId} />;
}

function Introuvable() {
  const { t } = useTranslation('reseau');
  return (
    <>
      <EnTete titre={t('fil.introuvableTitre')} />
      <div className="rz-feed">
        <div className="rz-vide">
          <h2>{t('fil.introuvableTitre')}</h2>
          <p>{t('fil.introuvable')}</p>
          <p style={{ marginTop: 14 }}>
            <Link className="rz-btn rz-b-line rz-sm" to={ROUTES.RESEAU}>
              {t('fil.retour')}
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}

function Fil({ canalId }: { canalId: string }) {
  const { t } = useTranslation('reseau');
  const arrivee = (useLocation().state ?? null) as ArriveeCanal | null;
  const ui = useReseauUi();
  const { ouvrirPanneau, fermerPanneau, ouvrirInvitation } = ui;
  const libelles = useLibelles();
  const { versProfil } = useGestes();
  const actions = useActionsCanal(canalId);
  const moi = useReseauStore((s) => s.moi);
  const membres = useReseauStore((s) => s.membres);
  const parId = useReseauStore((s) => s.parId);
  const ouvert = useReseauStore((s) => s.canaux[canalId]) as CanalOuvert | undefined;
  const estAdmin = useAuthStore((s) => Boolean(s.user?.estAdmin));
  const [perdu, setPerdu] = useState(false);

  // Chargement, puis relecture périodique tant que l'onglet est visible.
  useEffect(() => {
    let arrete = false;
    const lire = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        await reseauService.ouvrirCanal(canalId);
      } catch (e) {
        if (arrete || !isAccessLostError(e)) return;
        // Groupe quitté, demande refusée, canal supprimé : ce n'est plus chez nous.
        arrete = true;
        window.clearInterval(minuterie);
        useReseauStore.getState().oublierCanal(canalId);
        // On ne ramènera pas ici au prochain retour dans le réseau.
        memoriserDernierePage(useReseauStore.getState().moi?.userId ?? '', ROUTES.RESEAU);
        setPerdu(true);
        void reseauService.chargerResume().catch(() => undefined);
      }
    };
    const minuterie = window.setInterval(lire, RELECTURE_MS);
    void lire();
    return () => {
      arrete = true;
      window.clearInterval(minuterie);
    };
  }, [canalId]);

  useEffect(() => fermerPanneau, [fermerPanneau]);

  // Arriver sur un fil précis (« On a besoin de vous ») l'ouvre une fois le canal chargé.
  const filDemande = arrivee?.fil;
  const charge = Boolean(ouvert);
  useEffect(() => {
    if (charge && filDemande) ouvrirPanneau({ genre: 'fil', canalId, messageId: filDemande });
  }, [canalId, charge, filDemande, ouvrirPanneau]);

  // Défilement : en bas à l'ouverture, puis seulement si on y était déjà.
  const feed = useRef<HTMLDivElement>(null);
  const colle = useRef(true);
  const dernier = ouvert?.messages[ouvert.messages.length - 1]?.id;
  useLayoutEffect(() => {
    const el = feed.current;
    if (el && colle.current) el.scrollTop = el.scrollHeight;
  }, [dernier, charge]);

  // Le cadre change de taille (panneau de droite, fenêtre) : on reste collé en bas.
  useEffect(() => {
    const el = feed.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const veille = new ResizeObserver(() => {
      if (colle.current) el.scrollTop = el.scrollHeight;
    });
    veille.observe(el);
    return () => veille.disconnect();
  }, [charge]);

  // Les messages arrivés depuis l'ouverture s'annoncent d'un bref fond coloré.
  const connus = useRef<Set<string> | null>(null);
  const [nouveaux, setNouveaux] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!ouvert) return;
    const ids = ouvert.messages.map((m) => m.id);
    if (connus.current) {
      const frais = ids.filter((id) => !connus.current?.has(id));
      if (frais.length > 0) setNouveaux(new Set(frais));
    }
    connus.current = new Set(ids);
  }, [ouvert]);

  const noms = useMemo(() => {
    const tous = membres.map((m) => m.nom);
    return moi ? [...tous, moi.nom] : tous;
  }, [membres, moi]);

  const mentionnables = useMemo(() => {
    if (!ouvert) return [];
    return ouvert.membres
      .filter((id) => id !== moi?.userId)
      .map((id) => parId[id])
      .filter((m): m is CarteMembre => Boolean(m));
  }, [ouvert, parId, moi]);

  if (perdu) return <Introuvable />;
  if (!ouvert || !moi) {
    return (
      <>
        <EnTete titre={t('commun.chargement')} />
        <div className="rz-feed">
          <div className="rz-squelette" aria-hidden="true">
            <i style={{ width: '38%' }} />
            <i style={{ width: '72%' }} />
            <i style={{ width: '55%' }} />
          </div>
        </div>
      </>
    );
  }

  const { canal, messages } = ouvert;
  const direct = canal.genre === 'direct';
  const autre = direct && canal.autreId ? parId[canal.autreId] : undefined;
  const nom = libelles.nomCanal(canal);
  const description = libelles.descriptionCanal(canal);
  const total = canal.nbMembres ?? ouvert.membres.length;
  // Dans un groupe privé, seuls les administrateurs invitent.
  const peutInviter = canal.genre === 'groupe' && (canal.monRole === 'admin' || !canal.prive);
  // Un administrateur de groupe retire aussi les messages des autres.
  const moderateur = estAdmin || canal.monRole === 'admin';
  const dejaEcrit = messages.some((m) => m.auteurId === moi.userId);
  // Un bonjour proposé ne revient pas une fois la conversation engagée. Le
  // compositeur ne lit son brouillon qu'au montage, donc une fois le canal chargé.
  const brouillon = direct && dejaEcrit ? undefined : arrivee?.brouillon;

  const voirMembres = () =>
    ouvrirPanneau({
      genre: 'membres',
      titre: t('fil.membres'),
      ids: ouvert.membres,
      enPlus: Math.max(0, total - ouvert.membres.length),
      canalId,
    });

  return (
    <>
      <EnTete
        titre={
          direct ? (
            nom
          ) : (
            <>
              <PastilleCanal canal={canal} />
              {nom}
              {canal.prive && <Icone nom="cadenas" className="rz-lock" />}
              {canal.silencieux && (
                <Icone nom="clocheBarree" className="rz-muet" role="img" aria-hidden={false} aria-label={t('nav.silencieux')} />
              )}
            </>
          )
        }
        sousTitre={direct ? autre?.lieu : description}
        membres={direct ? undefined : { ids: ouvert.membres, total, onClick: voirMembres }}
      />
      <div
        className="rz-feed"
        ref={feed}
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget;
          colle.current = el.scrollHeight - el.scrollTop - el.clientHeight < SEUIL_BAS_PX;
        }}
      >
        {direct ? (
          <div className="rz-intro">
            <AvatarAvecCarte id={canal.autreId} />
            <h2>{nom}</h2>
            {autre && (
              <>
                <p>
                  {[autre.lieu, libelles.commune(autre)].filter(Boolean).join(', ')}
                  {autre.cherchePhrase && ` · ${t('fil.cherche', { phrase: autre.cherchePhrase })}`}
                  {autre.apportePhrase && ` · ${t('fil.peutAider', { phrase: autre.apportePhrase })}`}
                </p>
                <div className="rz-meta">
                  <button className="rz-btn rz-b-line rz-sm" type="button" onClick={() => versProfil(autre.userId)}>
                    {t('commun.voirProfil')}
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="rz-intro">
            <PastilleCanal canal={canal} />
            <h2>{nom}</h2>
            <p>{description}</p>
            <div className="rz-meta">
              {canal.createurId && (
                <span>
                  {t('fil.creePar')}{' '}
                  <button className="rz-who" type="button" onClick={() => versProfil(canal.createurId)}>
                    {libelles.nomMembre(canal.createurId)}
                  </button>
                </span>
              )}
              <span className="rz-pill">
                <Icone nom="membres" />
                {t('commun.nbMembres', { count: total })}
              </span>
              {canal.territoire && (
                <span className="rz-pill">
                  <Icone nom="repere" />
                  {canal.territoire}
                </span>
              )}
              {canal.prive && (
                <span className="rz-pill">
                  <Icone nom="cadenas" className="rz-lock" />
                  {t('fil.prive')}
                </span>
              )}
              {peutInviter && (
                <button className="rz-btn rz-b-line rz-sm" type="button" onClick={() => ouvrirInvitation(canalId)}>
                  <Icone nom="ajoutMembre" />
                  {t('groupes.inviter')}
                </button>
              )}
              {ouvert.plusActifs.length > 0 && (
                <>
                  <span className="rz-pill">
                    <Icone nom="trophee" />
                    {t('fil.plusActifs')}
                  </span>
                  <span className="rz-stack">
                    {ouvert.plusActifs.map((id) => (
                      <button key={id} type="button" title={libelles.nomMembre(id)} onClick={() => versProfil(id)}>
                        <AvatarMembre id={id} />
                      </button>
                    ))}
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {messages.map((m, i) => {
          const precedent = messages[i - 1];
          const nouveauJour = !precedent || cleJour(precedent.creeLe) !== cleJour(m.creeLe);
          const aMoi = m.auteurId === moi.userId;
          return (
            <Fragment key={m.id}>
              {nouveauJour && <div className="rz-day">{libelles.jour(m.creeLe)}</div>}
              <MessageLigne
                message={m}
                contexte="canal"
                suite={estSuite(precedent, m)}
                nouveau={nouveaux.has(m.id)}
                noms={noms}
                onProfil={versProfil}
                onFil={direct ? undefined : () => ouvrirPanneau({ genre: 'fil', canalId, messageId: m.id })}
                onReagir={(emoji) => void actions.reagir(m.id, emoji)}
                onSupprimer={aMoi || (moderateur && m.auteurId) ? () => void actions.supprimer(m.id) : undefined}
              />
            </Fragment>
          );
        })}
      </div>
      <Compositeur
        placeholder={direct ? t('fil.ecrireA', { nom }) : t('fil.ecrireDans', { nom })}
        avecDemande={!direct}
        demandeInitiale={Boolean(arrivee?.demandeAide)}
        mentionnables={mentionnables}
        brouillon={brouillon}
        onEnvoyer={(texte, demandeAide) => {
          colle.current = true;
          return actions.poster(texte, { demandeAide });
        }}
      />
    </>
  );
}
