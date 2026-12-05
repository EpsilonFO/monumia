import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Trans, useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ROUTES } from '@/constants/routes';
import type { CarteMembre, PourVousReseau } from '@/types';
import {
  BAREME, classement, completion, manquants, parProximite, prenomDe, rangDe, sujetsCommuns, type Domaine,
} from '@/lib/reseau';
import { reseauService } from '@/services/reseau.service';
import { useReseauStore } from '@/stores/useReseauStore';
import type { ArriveeProfil } from './contexte';
import { AvatarAvecCarte } from './CarteMention';
import { AvatarMembre, Etoiles, Notation } from './elements';
import { EnTete } from './EnTete';
import { useGestes } from './gestes';
import { Icone, type NomIcone } from './Icone';
import { useLibelles } from './libelles';

const CLE_REPORT = 'monumia.reseau.plusTard';

/** Les coups de pouce remis à plus tard : le temps de la session du navigateur. */
function lireReports(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(CLE_REPORT) ?? '[]') as string[];
  } catch {
    return [];
  }
}

function CoupDePouce({
  ton,
  icone,
  couleur,
  etiquette,
  children,
  actions,
}: {
  ton?: 'or' | 'bl' | 'gr' | 'go';
  icone: NomIcone;
  couleur: string;
  etiquette: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className={`rz-nudge${ton ? ` rz-n-${ton}` : ''}`}>
      <span className="rz-n-ic" style={{ color: couleur }}>
        <Icone nom={icone} />
      </span>
      <div>
        <span className="rz-n-k">{etiquette}</span>
        <p>{children}</p>
        {actions && <div className="rz-n-a">{actions}</div>}
      </div>
    </div>
  );
}

function Classement({ membres, moi }: { membres: CarteMembre[]; moi: CarteMembre }) {
  const { t } = useTranslation('reseau');
  const tous = useMemo(() => classement(membres), [membres]);
  const tete = tous.slice(0, 6);
  const rang = tous.findIndex((m) => m.userId === moi.userId) + 1;
  const ligne = (m: CarteMembre, n: number, marge = false) => (
    <Link
      key={m.userId}
      to={ROUTES.RESEAU_MEMBRE(m.userId)}
      className={`rz-lbr${m.userId === moi.userId ? ' rz-me-r' : ''}`}
      style={marge ? { marginTop: 6 } : undefined}
    >
      <span className={`rz-rk${n <= 3 ? ` rz-m${n}` : ''}`}>{n}</span>
      <AvatarMembre id={m.userId} />
      <div style={{ minWidth: 0 }}>
        <b>{m.userId === moi.userId ? t('commun.vous') : m.nom}</b>
        <small>{m.lieu}</small>
      </div>
      <span className="rz-p">{m.points}</span>
    </Link>
  );
  return (
    <div className="rz-box">
      <h3>{t('pourVous.classement')}</h3>
      <div className="rz-lb-l">
        {tete.map((m, i) => ligne(m, i + 1))}
        {rang > 6 && ligne(moi, rang, true)}
      </div>
    </div>
  );
}

/**
 * « Pour vous » : les coups de pouce du jour. Qui peut aider, qui a besoin
 * d'aide, à qui dire merci. Les suggestions se calculent sur l'annuaire ; ce
 * qui demande la base (demandes reçues, réponses à remercier) vient du serveur.
 */
export function PourVous() {
  const { t } = useTranslation('reseau');
  const navigate = useNavigate();
  const libelles = useLibelles();
  const { direBonjour, versCanal, apresGains, erreur } = useGestes();
  const moi = useReseauStore((s) => s.moi);
  const membres = useReseauStore((s) => s.membres);
  const parId = useReseauStore((s) => s.parId);
  const resume = useReseauStore((s) => s.resume);
  const [serveur, setServeur] = useState<PourVousReseau | null>(null);
  const [reports, setReports] = useState<string[]>(lireReports);

  const recharger = () =>
    reseauService
      .pourVous()
      .then(setServeur)
      .catch(() => undefined);
  useEffect(() => {
    void recharger();
  }, []);

  const reporter = (cle: string) => {
    const suite = [...reports, cle];
    setReports(suite);
    try {
      sessionStorage.setItem(CLE_REPORT, JSON.stringify(suite));
    } catch {
      /* stockage indisponible : le report ne vaut que pour cet écran */
    }
  };

  const { aidants, demandeurs } = useMemo(() => {
    if (!moi) return { aidants: [], demandeurs: [] };
    const autres = parProximite(
      membres.filter((m) => m.userId !== moi.userId),
      moi,
    );
    return {
      aidants: autres.filter((m) => sujetsCommuns(moi, m).length > 0),
      demandeurs: autres.filter((m) => sujetsCommuns(m, moi).length > 0),
    };
  }, [membres, moi]);

  if (!moi) return null;

  // Une conversation déjà ouverte avec quelqu'un : plus besoin de le suggérer.
  const dejaEnContact = new Set(
    (resume?.canaux ?? []).filter((c) => c.genre === 'direct').map((c) => c.autreId),
  );
  const offre = aidants.find((m) => !dejaEnContact.has(m.userId) && !reports.includes(`offre:${m.userId}`));
  const demandeur = demandeurs.find((m) => !dejaEnContact.has(m.userId));
  const rempli = completion(moi);
  const annuaire = membres.some((m) => m.userId === moi.userId) ? membres : [...membres, moi];
  const rang = rangDe(annuaire, moi.userId);
  const lieuEtDistance = (m: CarteMembre) => [m.lieu, libelles.distance(m)].filter(Boolean).join(' · ');

  async function demanderDeLAide() {
    reporter('demander');
    // Le groupe d'un de ses sujets s'il y en a un, sinon le chat national.
    const canaux = resume?.canaux ?? [];
    const cible =
      canaux.find((c) => c.genre === 'groupe' && c.domaine && moi?.cherche.includes(c.domaine as Domaine)) ??
      canaux.find((c) => c.cle === 'nat');
    if (!cible || !moi) return;
    const sujet = moi.cherchePhrase || moi.cherche.map((d) => t(`domaines.${d}`)).join(', ');
    versCanal(cible.id, { brouillon: t('brouillons.demande', { sujet }), demandeAide: true });
  }

  async function accepterRelation(userId: string) {
    try {
      await reseauService.accepterRelation(userId);
      toast.success(t('profil.relationAcceptee', { nom: libelles.nomMembre(userId) }));
      await Promise.all([recharger(), reseauService.chargerResume()]);
    } catch (e) {
      erreur(e);
    }
  }

  async function trancherAdhesion(canalId: string, userId: string, accepter: boolean) {
    try {
      if (accepter) await reseauService.accepterAdhesion(canalId, userId);
      else await reseauService.refuserAdhesion(canalId, userId);
      toast.success(
        t(accepter ? 'groupes.adhesionAcceptee' : 'groupes.adhesionRefusee', { nom: libelles.nomMembre(userId) }),
      );
      await Promise.all([recharger(), reseauService.chargerResume()]);
    } catch (e) {
      erreur(e);
    }
  }

  async function repondreInvitation(canalId: string, canalNom: string, accepter: boolean) {
    try {
      if (accepter) {
        await reseauService.rejoindre(canalId);
        await reseauService.chargerResume();
        toast.success(t('groupes.rejoint'));
        versCanal(canalId);
        return;
      }
      await reseauService.quitter(canalId);
      toast(t('groupes.invitationDeclinee', { nom: canalNom }));
      await Promise.all([recharger(), reseauService.chargerResume()]);
    } catch (e) {
      erreur(e);
    }
  }

  async function remercier(messageId: string, auteurId: string, note: number) {
    try {
      await reseauService.remercier(messageId, note);
      toast.success(t('fil.merciEnvoye', { prenom: prenomDe(libelles.nomMembre(auteurId)), count: note }));
      apresGains(['merci']);
      await recharger();
    } catch (e) {
      erreur(e);
    }
  }

  const cartes: ReactNode[] = [];

  for (const id of serveur?.demandesRelation ?? []) {
    cartes.push(
      <CoupDePouce
        key={`relation:${id}`}
        ton="bl"
        icone="ajoutMembre"
        couleur="var(--rz-accent)"
        etiquette={t('pourVous.relation.etiquette')}
        actions={
          <>
            <button className="rz-btn rz-b-acc rz-sm" type="button" onClick={() => void accepterRelation(id)}>
              {t('commun.accepter')}
            </button>
            <Link className="rz-btn rz-b-line rz-sm" to={ROUTES.RESEAU_MEMBRE(id)}>
              {t('commun.voirProfil')}
            </Link>
          </>
        }
      >
        <Trans
          t={t}
          i18nKey="pourVous.relation.texte"
          values={{ nom: libelles.nomMembre(id), lieu: parId[id]?.lieu ?? '' }}
          components={{ b: <b /> }}
        />
      </CoupDePouce>,
    );
  }

  for (const i of serveur?.invitations ?? []) {
    cartes.push(
      <CoupDePouce
        key={`invitation:${i.canalId}`}
        ton="bl"
        icone="membres"
        couleur="var(--rz-accent)"
        etiquette={t('pourVous.invitation.etiquette')}
        actions={
          <>
            <button
              className="rz-btn rz-b-acc rz-sm"
              type="button"
              onClick={() => void repondreInvitation(i.canalId, i.canalNom, true)}
            >
              {t('groupes.rejoindre')}
            </button>
            <button
              className="rz-btn rz-b-line rz-sm"
              type="button"
              onClick={() => void repondreInvitation(i.canalId, i.canalNom, false)}
            >
              {t('pourVous.invitation.decliner')}
            </button>
            <span className="rz-lieu">{t('commun.nbMembres', { count: i.nbMembres })}</span>
          </>
        }
      >
        <Trans
          t={t}
          i18nKey={i.parId ? 'pourVous.invitation.texte' : 'pourVous.invitation.texteSansNom'}
          values={{ nom: libelles.nomMembre(i.parId), groupe: i.canalNom, description: i.description }}
          components={{ b: <b /> }}
        />
      </CoupDePouce>,
    );
  }

  for (const a of serveur?.adhesions ?? []) {
    cartes.push(
      <CoupDePouce
        key={`adhesion:${a.canalId}:${a.userId}`}
        ton="bl"
        icone="membres"
        couleur="var(--rz-accent)"
        etiquette={t('pourVous.adhesion.etiquette')}
        actions={
          <>
            <button
              className="rz-btn rz-b-acc rz-sm"
              type="button"
              onClick={() => void trancherAdhesion(a.canalId, a.userId, true)}
            >
              {t('commun.accepter')}
            </button>
            <button
              className="rz-btn rz-b-line rz-sm"
              type="button"
              onClick={() => void trancherAdhesion(a.canalId, a.userId, false)}
            >
              {t('commun.refuser')}
            </button>
            <Link className="rz-btn rz-sm" style={{ color: 'var(--rz-mute)' }} to={ROUTES.RESEAU_MEMBRE(a.userId)}>
              {t('commun.voirProfil')}
            </Link>
          </>
        }
      >
        <Trans
          t={t}
          i18nKey="pourVous.adhesion.texte"
          values={{ nom: libelles.nomMembre(a.userId), groupe: a.canalNom }}
          components={{ b: <b /> }}
        />
      </CoupDePouce>,
    );
  }

  if (offre) {
    cartes.push(
      <CoupDePouce
        key="offre"
        ton="or"
        icone="main"
        couleur="var(--rz-orange)"
        etiquette={t('pourVous.offre.etiquette')}
        actions={
          <>
            <button className="rz-btn rz-b-or rz-sm" type="button" onClick={() => void direBonjour(offre.userId, true)}>
              {t('pourVous.offre.ecrire', { prenom: prenomDe(offre.nom) })}
            </button>
            <Link className="rz-btn rz-b-line rz-sm" to={ROUTES.RESEAU_MEMBRE(offre.userId)}>
              {t('commun.voirProfil')}
            </Link>
            <button
              className="rz-btn rz-sm"
              type="button"
              style={{ color: 'var(--rz-mute)' }}
              onClick={() => reporter(`offre:${offre.userId}`)}
            >
              {t('pourVous.offre.plusTard')}
            </button>
            <span className="rz-lieu">{t('commun.plusPoints', { count: BAREME.aide_acceptee })}</span>
          </>
        }
      >
        <Trans
          t={t}
          i18nKey={offre.apportePhrase ? 'pourVous.offre.texte' : 'pourVous.offre.texteSansPhrase'}
          values={{
            nom: offre.nom,
            lieu: lieuEtDistance(offre),
            vecu: offre.apportePhrase,
            sujets: sujetsCommuns(moi, offre)
              .map((d) => t(`domainesCourts.${d}`))
              .join(', '),
          }}
          components={{ b: <b /> }}
        />
      </CoupDePouce>,
    );
  }

  if (!reports.includes('demander')) {
    cartes.push(
      <CoupDePouce
        key="demander"
        ton="bl"
        icone="bulle"
        couleur="var(--rz-accent)"
        etiquette={t('pourVous.demander.etiquette')}
        actions={
          <>
            <button className="rz-btn rz-b-acc rz-sm" type="button" onClick={() => void demanderDeLAide()}>
              <Icone nom="main" />
              {t('pourVous.demander.action')}
            </button>
            <span className="rz-lieu">{t('commun.plusPoints', { count: BAREME.demande })}</span>
          </>
        }
      >
        <Trans
          t={t}
          i18nKey="pourVous.demander.texte"
          count={aidants.length}
          values={{
            sujet: moi.cherchePhrase || moi.cherche.map((d) => t(`domaines.${d}`)).join(', '),
          }}
          components={{ b: <b /> }}
        />
      </CoupDePouce>,
    );
  }

  for (const r of serveur?.aRemercier ?? []) {
    const prenom = prenomDe(libelles.nomMembre(r.auteurId));
    cartes.push(
      <CoupDePouce
        key={`merci:${r.messageId}`}
        ton="go"
        icone="etoile"
        couleur="#c9971c"
        etiquette={t('pourVous.merci.etiquette')}
        actions={
          <>
            <Notation
              libelle={t('fil.merciNoter', { prenom })}
              onNoter={(note) => void remercier(r.messageId, r.auteurId, note)}
            />
            <span className="rz-lieu">{t('commun.plusPoints', { count: BAREME.merci })}</span>
          </>
        }
      >
        <Trans
          t={t}
          i18nKey="pourVous.merci.texte"
          values={{ nom: libelles.nomMembre(r.auteurId), texte: r.texte }}
          components={{ b: <b /> }}
        />
      </CoupDePouce>,
    );
  }

  for (const d of serveur?.besoinDeVous ?? []) {
    cartes.push(
      <CoupDePouce
        key={`besoin:${d.messageId}`}
        ton="gr"
        icone="echange"
        couleur="var(--rz-green)"
        etiquette={t('pourVous.besoin.etiquette')}
        actions={
          <>
            <button
              className="rz-btn rz-sm"
              type="button"
              style={{ background: 'var(--rz-green)', color: '#fff' }}
              onClick={() => versCanal(d.canalId, { fil: d.messageId })}
            >
              {t('pourVous.besoin.repondre')}
            </button>
            <span className="rz-lieu">{t('pourVous.besoin.points', { count: BAREME.aide })}</span>
          </>
        }
      >
        <Trans
          t={t}
          i18nKey="pourVous.besoin.demande"
          values={{ nom: libelles.nomMembre(d.auteurId), texte: d.texte }}
          components={{ b: <b /> }}
        />
      </CoupDePouce>,
    );
  }

  if (demandeur && (serveur?.besoinDeVous.length ?? 0) === 0) {
    cartes.push(
      <CoupDePouce
        key="demandeur"
        ton="gr"
        icone="echange"
        couleur="var(--rz-green)"
        etiquette={t('pourVous.besoin.etiquette')}
        actions={
          <>
            <button
              className="rz-btn rz-sm"
              type="button"
              style={{ background: 'var(--rz-green)', color: '#fff' }}
              onClick={() => void direBonjour(demandeur.userId)}
            >
              {t('pourVous.besoin.proposer')}
            </button>
            <span className="rz-lieu">{t('pourVous.besoin.points', { count: BAREME.aide })}</span>
          </>
        }
      >
        <Trans
          t={t}
          i18nKey={demandeur.cherchePhrase ? 'pourVous.besoin.texte' : 'pourVous.besoin.texteSansPhrase'}
          values={{
            nom: demandeur.nom,
            lieu: lieuEtDistance(demandeur),
            recherche: demandeur.cherchePhrase,
            sujets: sujetsCommuns(demandeur, moi)
              .map((d) => t(`domainesCourts.${d}`))
              .join(', '),
          }}
          components={{ b: <b /> }}
        />
      </CoupDePouce>,
    );
  }

  if (rempli < 100) {
    cartes.push(
      <div key="profil" className="rz-nudge">
        <span className="rz-n-ic" style={{ color: 'var(--rz-orange)', background: 'var(--rz-orange-soft)' }}>
          <Icone nom="crayon" />
        </span>
        <div>
          <span className="rz-n-k">{t('pourVous.profil.etiquette')}</span>
          <p>
            <Trans
              t={t}
              i18nKey="pourVous.profil.texte"
              values={{
                pourcent: rempli,
                quoi: manquants(moi)
                  .map((champ) => t(`profil.manque.${champ}`))
                  .join(', '),
              }}
              components={{ b: <b /> }}
            />
          </p>
          <div className="rz-n-a">
            <button
              className="rz-btn rz-b-line rz-sm"
              type="button"
              onClick={() =>
                navigate(ROUTES.RESEAU_MEMBRE(moi.userId), { state: { parcours: !moi.parcoursFait } satisfies ArriveeProfil })
              }
            >
              {t('pourVous.profil.action')}
            </button>
          </div>
        </div>
      </div>,
    );
  }

  return (
    <>
      <EnTete
        titre={
          <>
            <Icone nom="etincelle" />
            {t('nav.pourVous')}
          </>
        }
        sousTitre={t('pourVous.sousTitre')}
      />
      <div className="rz-feed rz-page-v">
        <div className="rz-page">
          <h2>{t('pourVous.bonjour', { prenom: prenomDe(moi.nom) })}</h2>
          <p className="rz-lead">{t('pourVous.accroche')}</p>

          <div className="rz-pts-band">
            <div>
              <b className="rz-n">{moi.points}</b>
              {t('pourVous.points', { count: moi.points, rang: libelles.rang(rang) })}
            </div>
            <div className="rz-rules">
              <span>{t('pourVous.regles.demande', { points: BAREME.demande })}</span>
              <span>{t('pourVous.regles.aide_acceptee', { points: BAREME.aide_acceptee })}</span>
              <span>{t('pourVous.regles.aide', { points: BAREME.aide })}</span>
              <span>{t('pourVous.regles.merci', { points: BAREME.merci })}</span>
              <span>{t('pourVous.regles.info', { points: BAREME.info })}</span>
            </div>
          </div>

          <div className="rz-fy">
            <div className="rz-col">
              <div className="rz-nudges">
                {cartes.length > 0 ? (
                  cartes
                ) : (
                  <CoupDePouce ton="gr" icone="coche" couleur="var(--rz-green)" etiquette={t('pourVous.aJour.etiquette')}>
                    {t('pourVous.aJour.texte')}
                  </CoupDePouce>
                )}
              </div>

              <div className="rz-box">
                <h3>
                  {t('pourVous.aidants.titre')}
                  <Link className="rz-lnk" to={ROUTES.RESEAU_CARTE}>
                    {t('pourVous.aidants.carte')}
                  </Link>
                </h3>
                <div className="rz-people" style={{ marginTop: 0 }}>
                  {aidants.slice(0, 4).map((m) => (
                    <div key={m.userId} className="rz-person">
                      <AvatarAvecCarte id={m.userId} />
                      <div style={{ minWidth: 0 }}>
                        <Link className="rz-who" to={ROUTES.RESEAU_MEMBRE(m.userId)}>
                          {m.nom}
                        </Link>{' '}
                        <span className="rz-lieu">{m.lieu}</span>
                        {libelles.distance(m) && <span className="rz-dist"> · {libelles.distance(m)}</span>}
                        <span className="rz-give">
                          {m.noteMoyenne != null && (
                            <>
                              <Etoiles note={m.noteMoyenne} />{' '}
                              <span className="rz-lieu">{t('commun.nbAvis', { count: m.noteNombre })}</span>
                              {' · '}
                            </>
                          )}
                          {m.apportePhrase ||
                            sujetsCommuns(moi, m)
                              .map((d) => t(`domainesCourts.${d}`))
                              .join(', ')}
                        </span>
                      </div>
                      <button className="rz-btn rz-b-or rz-sm" type="button" onClick={() => void direBonjour(m.userId)}>
                        {t('pourVous.aidants.bonjour')}
                      </button>
                    </div>
                  ))}
                  {aidants.length === 0 && <p className="rz-muted">{t('pourVous.aidants.vide')}</p>}
                </div>
              </div>
            </div>
            <div className="rz-col">
              <Classement membres={annuaire} moi={moi} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
