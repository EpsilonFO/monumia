import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ROUTES } from '@/constants/routes';
import type { ActiviteReseau, CarteMembre, ProfilReseau } from '@/types';
import {
  completion, hacher, lienSite, manquants, prenomDe, rangDe, SANS_AIDE, SANS_TRAVAUX, siteAffiche,
  type Badge, type ProtectionLieu,
} from '@/lib/reseau';
import { reseauService } from '@/services/reseau.service';
import { useReseauStore } from '@/stores/useReseauStore';
import { useReseauUi, type ArriveeProfil } from './contexte';
import {
  ChercheApporteDialog, ModifierProfilDialog, ParcoursDialog, RecommanderDialog,
} from './DialoguesProfil';
import { AvatarMembre, Engagement, Etoiles, PastilleCanal } from './elements';
import { EnTete } from './EnTete';
import { useGestes } from './gestes';
import { Icone, type NomIcone } from './Icone';
import { ModifierImage } from './ImagesProfil';
import { useLibelles } from './libelles';
import { SceneLieu } from './SceneLieu';

const HABITS: Record<Badge, { ton: string; icone: NomIcone }> = {
  fondateur: { ton: 'rz-blue', icone: 'etoile' },
  grand_aidant: { ton: 'rz-gr', icone: 'main' },
  ose_demander: { ton: 'rz-violet', icone: 'bulle' },
};

const ICONES_ACTIVITE: Record<ActiviteReseau['genre'], NomIcone> = {
  message: 'bulle',
  demande: 'main',
  reponse: 'coche',
  recommandation: 'etoile',
  info: 'megaphone',
};

type Dialogue = 'profil' | 'parcours' | 'echange' | 'recommander' | null;

export function ProfilMembre() {
  const { membreId = '' } = useParams();
  return <Profil key={membreId} userId={membreId} />;
}

function Boite({ titre, lien, children }: { titre: string; lien?: ReactNode; children: ReactNode }) {
  return (
    <div className="rz-box">
      <h3>
        {titre}
        {lien}
      </h3>
      {children}
    </div>
  );
}

function CarteRelation({ id, marque }: { id: string; marque?: string }) {
  const libelles = useLibelles();
  const membre = useReseauStore((s) => s.parId[id]);
  return (
    <Link className="rz-rcard" to={ROUTES.RESEAU_MEMBRE(id)}>
      <AvatarMembre id={id} />
      <div>
        <b>{libelles.nomMembre(id)}</b>
        <small>{membre?.lieu}</small>
        {marque && <span className="rz-cm">{marque}</span>}
      </div>
    </Link>
  );
}

function Profil({ userId }: { userId: string }) {
  const { t } = useTranslation('reseau');
  const navigate = useNavigate();
  const arrivee = (useLocation().state ?? null) as ArriveeProfil | null;
  const { ouvrirPanneau, fermerPanneau, ouvrirGroupes } = useReseauUi();
  const libelles = useLibelles();
  const { direBonjour, erreur } = useGestes();
  const moi = useReseauStore((s) => s.moi);
  const membres = useReseauStore((s) => s.membres);
  const autre = useReseauStore((s) => s.parId[userId]);
  const resume = useReseauStore((s) => s.resume);
  const estMoi = moi?.userId === userId;
  const carte: CarteMembre | undefined = estMoi ? (moi ?? undefined) : autre;

  const [details, setDetails] = useState<ProfilReseau | null>(null);
  const [introuvable, setIntrouvable] = useState(false);
  const [dialogue, setDialogue] = useState<Dialogue>(estMoi && arrivee?.parcours ? 'parcours' : null);

  const recharger = useCallback(
    () =>
      reseauService
        .profil(userId)
        .then(setDetails)
        .catch(() => setIntrouvable(true)),
    [userId],
  );
  useEffect(() => {
    void recharger();
  }, [recharger]);
  useEffect(() => fermerPanneau, [fermerPanneau]);

  if (!moi) return null;
  if (introuvable || !carte) {
    return (
      <>
        <EnTete titre={t('profil.introuvableTitre')} />
        <div className="rz-feed">
          <div className="rz-vide">
            <h2>{t('profil.introuvableTitre')}</h2>
            <p>{t('profil.introuvable')}</p>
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

  const prenom = prenomDe(carte.nom);
  const rang = rangDe(membres, userId);
  const relations = details?.relations ?? [];
  const communes = details?.relationsCommunes ?? [];
  const recommandations = details?.recommandations ?? [];
  const groupes = details?.groupes ?? [];
  const activite = details?.activite ?? [];
  const relation = details?.maRelation ?? (estMoi ? 'moi' : 'aucune');
  const rempli = estMoi ? completion(carte) : 100;
  const aCompleter = estMoi ? manquants(carte) : [];
  // Seule la présentation manque : c'est « Modifier le profil » qu'il faut ouvrir.
  const resteLaBio = aCompleter.every((champ) => champ === 'bio');
  const completer = () => setDialogue(resteLaBio ? 'profil' : 'parcours');
  const site = lienSite(carte.site);
  const distance = estMoi ? '' : libelles.distance(carte);

  async function relier(geste: 'demander' | 'accepter' | 'retirer') {
    try {
      if (geste === 'demander') {
        await reseauService.demanderRelation(userId);
        toast.success(t('profil.demandeEnvoyee', { nom: carte?.nom ?? '' }));
      } else if (geste === 'accepter') {
        await reseauService.accepterRelation(userId);
        toast.success(t('profil.relationAcceptee', { nom: carte?.nom ?? '' }));
        void reseauService.chargerResume().catch(() => undefined);
      } else {
        await reseauService.retirerRelation(userId);
        toast(t('profil.relationRetiree'));
      }
      await recharger();
    } catch (e) {
      erreur(e);
    }
  }

  const voirRelations = () =>
    ouvrirPanneau({
      genre: 'membres',
      titre: estMoi ? t('profil.mesRelations') : t('profil.relationsDe', { prenom }),
      ids: relations,
      enPlus: 0,
    });

  const nomDuCanal = (canalId?: string) => {
    const canal = groupes.find((c) => c.id === canalId) ?? resume?.canaux.find((c) => c.id === canalId);
    return canal ? libelles.nomCanal(canal) : '';
  };
  const titreActivite = (a: ActiviteReseau): string => {
    if (a.genre === 'recommandation') return t('profil.activite.recommandation', { nom: libelles.nomMembre(a.membreId ?? null) });
    if (a.genre === 'info') return t('profil.activite.info', { audience: libelles.audience(a.audience ?? 'nat') });
    return t(`profil.activite.${a.genre}`, { canal: nomDuCanal(a.canalId) });
  };
  const versActivite = (a: ActiviteReseau) => {
    if (a.genre === 'recommandation' && a.membreId) navigate(ROUTES.RESEAU_MEMBRE(a.membreId));
    else if (a.genre === 'info') navigate(ROUTES.RESEAU_INFOS);
    else if (a.canalId) navigate(ROUTES.RESEAU_CANAL(a.canalId));
  };

  /** Des réponses, en étiquettes, ou la réponse « aucun », dite telle quelle. */
  const etiquettes = <T extends string>(
    valeurs: readonly T[],
    rien: T,
    libelle: (v: T) => string,
    ton: string,
    icone: NomIcone,
  ) => {
    if (valeurs.includes(rien)) return <span className="rz-tg rz-no">{libelle(rien)}</span>;
    return valeurs.map((v) => (
      <span key={v} className={`rz-tg ${ton}`}>
        <Icone nom={icone} />
        {libelle(v)}
      </span>
    ));
  };

  return (
    <>
      <EnTete titre={estMoi ? t('profil.monProfil') : carte.nom} sousTitre={carte.lieu} />
      <div className="rz-feed rz-page-v">
        <div className="rz-page">
          <div className="rz-cover">
            {carte.banniereUrl ? (
              <img src={carte.banniereUrl} alt="" draggable={false} />
            ) : (
              <SceneLieu genre={carte.genreLieu} variante={hacher(userId)} />
            )}
            {estMoi && (
              <ModifierImage image="banniere" presente={Boolean(carte.banniereUrl)} userId={userId} className="rz-img-btn rz-sur-cover" />
            )}
          </div>

          <div className="rz-pf-head">
            <div className="rz-pf-av">
              <AvatarMembre id={userId} className="rz-av rz-xl" />
              {estMoi && (
                <ModifierImage image="photo" presente={Boolean(carte.photoUrl)} userId={userId} className="rz-img-btn rz-sur-av" />
              )}
            </div>
            <div className="rz-pf-id">
              <h1>{carte.nom}</h1>
              <p className="rz-pf-mon">{carte.lieu}</p>
              <div className="rz-pf-meta">
                {(carte.commune || distance) && (
                  <span>
                    <Icone nom="repere" />
                    {[libelles.commune(carte), distance].filter(Boolean).join(' · ')}
                  </span>
                )}
                <span>
                  <Icone nom="membres" />
                  {t(`statuts.${carte.statut}`)}
                </span>
                <span>
                  <Icone nom="bouclier" />
                  {t(`protections.${carte.protection as ProtectionLieu}`, { defaultValue: carte.protection })}
                </span>
                {site ? (
                  <a href={site} target="_blank" rel="noopener noreferrer">
                    <Icone nom="lien" />
                    {siteAffiche(carte.site)}
                  </a>
                ) : (
                  estMoi && (
                    <button
                      type="button"
                      style={{ color: 'var(--rz-accent-ink)', fontWeight: 600, display: 'inline-flex', gap: 5, alignItems: 'center' }}
                      onClick={() => setDialogue('profil')}
                    >
                      <Icone nom="lien" />
                      {t('profil.ajouterSite')}
                    </button>
                  )
                )}
              </div>
              <div className="rz-badges">
                {(details?.badges ?? []).map((b) => (
                  <span key={b} className={`rz-bdg ${HABITS[b].ton}`}>
                    <Icone nom={HABITS[b].icone} />
                    {t(`badges.${b}`, { numero: carte.numero ?? '' })}
                  </span>
                ))}
              </div>
            </div>
            <div className="rz-pf-act">
              {estMoi ? (
                <>
                  <button className="rz-btn rz-b-acc" type="button" onClick={() => setDialogue('profil')}>
                    <Icone nom="crayon" />
                    {t('profil.modifier.titre')}
                  </button>
                </>
              ) : (
                <>
                  <button className="rz-btn rz-b-acc" type="button" onClick={() => void direBonjour(userId)}>
                    <Icone nom="bulle" />
                    {t('commun.ecrire')}
                  </button>
                  {relation === 'acceptee' && (
                    <button className="rz-btn rz-b-ok" type="button" disabled>
                      <Icone nom="coche" />
                      {t('profil.enRelation')}
                    </button>
                  )}
                  {relation === 'demande_envoyee' && (
                    <button className="rz-btn rz-b-line" type="button" disabled>
                      {t('profil.demandeEnCours')}
                    </button>
                  )}
                  {relation === 'demande_recue' && (
                    <button className="rz-btn rz-b-or" type="button" onClick={() => void relier('accepter')}>
                      <Icone nom="coche" />
                      {t('profil.accepterDemande')}
                    </button>
                  )}
                  {relation === 'aucune' && (
                    <button className="rz-btn rz-b-line" type="button" onClick={() => void relier('demander')}>
                      <Icone nom="ajoutMembre" />
                      {t('profil.seConnecter')}
                    </button>
                  )}
                  <button className="rz-btn rz-b-line" type="button" onClick={() => setDialogue('recommander')}>
                    <Icone nom="etoile" />
                    {t('profil.recommander.action')}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="rz-stats">
            <button className="rz-stat" type="button" onClick={voirRelations}>
              <span className="rz-st-ic" style={{ background: 'var(--rz-accent-soft)', color: 'var(--rz-accent)' }}>
                <Icone nom="membres" />
              </span>
              <b>{relations.length}</b>
              <span className="rz-lb">
                {t('profil.stats.relations', { count: relations.length })}
                {communes.length > 0 && ` · ${t('profil.stats.communes', { count: communes.length })}`}
              </span>
            </button>
            <div className="rz-stat">
              <span className="rz-st-ic" style={{ background: 'var(--rz-green-soft)', color: 'var(--rz-green)' }}>
                <Icone nom="main" />
              </span>
              <b>{carte.points}</b>
              <span className="rz-lb">{t('profil.stats.points', { count: carte.points, rang: libelles.rang(rang) })}</span>
            </div>
            <div className="rz-stat">
              <span className="rz-st-ic" style={{ background: '#fff4d6', color: '#c9971c' }}>
                <Icone nom="etoile" />
              </span>
              <b>
                {carte.noteMoyenne != null
                  ? carte.noteMoyenne.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
                  : '–'}
              </b>
              <span className="rz-lb">
                {carte.noteMoyenne != null && <Etoiles note={carte.noteMoyenne} />}{' '}
                {t('commun.nbAvis', { count: carte.noteNombre })}
              </span>
            </div>
          </div>

          <div className="rz-pf-grid">
            <div className="rz-col">
              <Boite
                titre={t('profil.aPropos')}
                lien={
                  estMoi && (
                    <button className="rz-lnk" type="button" onClick={() => setDialogue('profil')}>
                      {t('commun.modifier')}
                    </button>
                  )
                }
              >
                {carte.bio ? (
                  <p style={{ whiteSpace: 'pre-wrap' }}>{carte.bio}</p>
                ) : (
                  <p className="rz-muted">{estMoi ? t('profil.bioVideMoi') : t('profil.bioVide')}</p>
                )}
              </Boite>

              <Boite
                titre={t('profil.parcours.titre')}
                lien={
                  estMoi && (
                    <button className="rz-lnk" type="button" onClick={() => setDialogue('parcours')}>
                      {carte.parcoursFait ? t('commun.modifier') : t('profil.parcours.completer')}
                    </button>
                  )
                }
              >
                {estMoi && rempli < 100 && (
                  <div className="rz-compl">
                    <span>{t('profil.parcours.complete', { pourcent: rempli })}</span>
                    <span className="rz-cbar">
                      <i style={{ width: `${rempli}%` }} />
                    </span>
                    <button className="rz-btn rz-b-or rz-sm" type="button" onClick={completer}>
                      {t(resteLaBio ? 'profil.parcours.presenter' : 'profil.parcours.repondre')}
                    </button>
                    <small>
                      {t('profil.parcours.ilManque', {
                        quoi: aCompleter.map((champ) => t(`profil.manque.${champ}`)).join(', '),
                      })}
                    </small>
                  </div>
                )}
                <div className="rz-pk">
                  <div>
                    <small>{t('profil.parcours.statut')}</small>
                    <b>{t(`statuts.${carte.statut}`)}</b>
                  </div>
                  <div>
                    <small>{t('profil.parcours.epoque')}</small>
                    <b>{carte.epoque || '–'}</b>
                  </div>
                  <div>
                    <small>{t('profil.parcours.ouverture')}</small>
                    <b>{carte.ouverture ? t(`ouvertures.${carte.ouverture}`) : '–'}</b>
                  </div>
                  <div>
                    <small>{t('parcours.prochainChantier')}</small>
                    <b>{carte.prochainChantier || '–'}</b>
                  </div>
                </div>
                {/* Facultatifs : la ligne n'existe que si elle dit quelque chose. */}
                {carte.travaux.length > 0 && (
                  <div className="rz-pk-l">
                    <b>{t('profil.parcours.travaux')}</b>
                    <div className="rz-tags">
                      {etiquettes(carte.travaux, SANS_TRAVAUX, (x) => t(`travaux.${x}`), 'rz-tr', 'coche')}
                    </div>
                  </div>
                )}
                {carte.aides.length > 0 && (
                  <div className="rz-pk-l">
                    <b>{t('profil.parcours.aides')}</b>
                    <div className="rz-tags">
                      {etiquettes(carte.aides, SANS_AIDE, (x) => t(`aidesObtenues.${x}`), 'rz-ai', 'etoile')}
                    </div>
                  </div>
                )}
              </Boite>

              <div className="rz-sg">
                <div className="rz-card rz-seek">
                  <h4>{t('profil.cherche')}</h4>
                  <div className="rz-tags">
                    {carte.cherche.map((d) => (
                      <span key={d} className="rz-tag">
                        {t(`domaines.${d}`)}
                      </span>
                    ))}
                  </div>
                  {carte.cherchePhrase && <p>{carte.cherchePhrase}</p>}
                </div>
                <div className="rz-card rz-give">
                  <h4>{t('profil.apporte')}</h4>
                  <div className="rz-tags">
                    {carte.apporte.map((d) => (
                      <span key={d} className="rz-tag">
                        {t(`domaines.${d}`)}
                      </span>
                    ))}
                  </div>
                  {carte.apportePhrase && <p>{carte.apportePhrase}</p>}
                  {carte.apporte.length === 0 && !carte.apportePhrase && (
                    <p>{t(estMoi ? 'profil.apporteVideMoi' : 'profil.apporteVide')}</p>
                  )}
                </div>
              </div>
              {estMoi && (
                <div>
                  <button className="rz-btn rz-b-line rz-sm" type="button" onClick={() => setDialogue('echange')}>
                    <Icone nom="echange" />
                    {t('profil.echange.action')}
                  </button>
                </div>
              )}

              <Boite
                titre={t('profil.relations', { count: relations.length })}
                lien={
                  relations.length > 0 && (
                    <button className="rz-lnk" type="button" onClick={voirRelations}>
                      {t('profil.toutVoir')}
                    </button>
                  )
                }
              >
                {relations.length > 0 ? (
                  <div className="rz-rcards">
                    {relations.slice(0, 6).map((id) => (
                      <CarteRelation
                        key={id}
                        id={id}
                        marque={
                          id === moi.userId
                            ? t('commun.vous')
                            : communes.includes(id)
                              ? t('profil.enCommun')
                              : undefined
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <p className="rz-muted">{t('profil.aucuneRelation')}</p>
                )}
                {estMoi && (
                  <p style={{ marginTop: 14 }}>
                    <Link className="rz-btn rz-b-line rz-sm" to={ROUTES.RESEAU_CARTE}>
                      <Icone nom="repere" />
                      {t('profil.trouverMembres')}
                    </Link>
                  </p>
                )}
                {!estMoi && (relation === 'acceptee' || relation === 'demande_envoyee') && (
                  <p style={{ marginTop: 14 }}>
                    <button
                      className="rz-btn rz-sm"
                      type="button"
                      style={{ color: 'var(--rz-mute)', paddingLeft: 0 }}
                      onClick={() => void relier('retirer')}
                    >
                      {relation === 'acceptee' ? t('profil.retirerRelation') : t('profil.annulerDemande')}
                    </button>
                  </p>
                )}
              </Boite>

              <Boite
                titre={t('profil.recommandations', { count: recommandations.length })}
                lien={
                  !estMoi && (
                    <button className="rz-lnk" type="button" onClick={() => setDialogue('recommander')}>
                      {t('profil.recommander.action')}
                    </button>
                  )
                }
              >
                {recommandations.length > 0 ? (
                  <div className="rz-recs">
                    {recommandations.map((r) => (
                      <div key={r.id} className="rz-rec">
                        <AvatarMembre id={r.auteurId} />
                        <div>
                          <Link className="rz-who" style={{ fontSize: 14 }} to={ROUTES.RESEAU_MEMBRE(r.auteurId)}>
                            {libelles.nomMembre(r.auteurId)}
                          </Link>{' '}
                          <span className="rz-lieu">· {t(`domainesCourts.${r.domaine}`)}</span>
                          <q>{r.texte}</q>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rz-muted">{t('profil.aucuneRecommandation')}</p>
                )}
              </Boite>
            </div>

            <div className="rz-col">
              {carte.autresLieux.length > 0 && (
                <Boite
                  titre={t('profil.lieux', { count: carte.autresLieux.length + 1 })}
                  lien={
                    estMoi && (
                      <button className="rz-lnk" type="button" onClick={() => setDialogue('profil')}>
                        {t('commun.modifier')}
                      </button>
                    )
                  }
                >
                  <div className="rz-lieux-pf">
                    {[carte, ...carte.autresLieux].map((lieu, i) => (
                      <div key={`${lieu.lieu}-${i}`}>
                        <b>{lieu.lieu}</b>
                        <small>
                          {[
                            libelles.commune(lieu),
                            lieu.genreLieu !== 'autre' ? t(`genresLieu.${lieu.genreLieu}`) : '',
                            t(`protections.${lieu.protection as ProtectionLieu}`, { defaultValue: lieu.protection }),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </div>
                    ))}
                  </div>
                </Boite>
              )}

              <Boite
                titre={t(estMoi ? 'profil.groupes' : 'profil.groupesCommuns', { count: groupes.length })}
                lien={
                  estMoi && (
                    <button className="rz-lnk" type="button" onClick={ouvrirGroupes}>
                      {t('profil.trouver')}
                    </button>
                  )
                }
              >
                <div className="rz-gl">
                  {groupes.map((g) => {
                    const niveau = g.niveau ?? 1;
                    return (
                      <Link key={g.id} className="rz-grow" to={ROUTES.RESEAU_CANAL(g.id)}>
                        <PastilleCanal canal={g} />
                        <div>
                          <b>{libelles.nomCanal(g)}</b>
                          <small>
                            <Engagement niveau={niveau} />
                            {t(niveau >= 4 ? 'profil.niveau.tresActif' : niveau >= 2 ? 'profil.niveau.actif' : 'profil.niveau.discret')}
                            {' · '}
                            {t('commun.nbMembres', { count: g.nbMembres ?? 0 })}
                          </small>
                        </div>
                      </Link>
                    );
                  })}
                  {groupes.length === 0 && <p className="rz-muted">{t('profil.aucunGroupe')}</p>}
                </div>
              </Boite>

              <Boite titre={t('profil.activite.titre')}>
                {activite.length > 0 ? (
                  <div className="rz-acts">
                    {activite.map((a, i) => (
                      <button key={i} className="rz-actv" type="button" onClick={() => versActivite(a)}>
                        <span className="rz-a-ic">
                          <Icone nom={ICONES_ACTIVITE[a.genre]} />
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <b>{titreActivite(a)}</b>
                          <small>{a.texte}</small>
                        </div>
                        <span className="rz-time">{libelles.jourCourt(a.creeLe)}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="rz-muted">{t('profil.activite.vide')}</p>
                )}
              </Boite>
            </div>
          </div>
        </div>
      </div>

      {estMoi && dialogue === 'profil' && <ModifierProfilDialog moi={moi} onFermer={() => setDialogue(null)} />}
      {estMoi && dialogue === 'parcours' && <ParcoursDialog moi={moi} onFermer={() => setDialogue(null)} />}
      {estMoi && dialogue === 'echange' && <ChercheApporteDialog moi={moi} onFermer={() => setDialogue(null)} />}
      {!estMoi && dialogue === 'recommander' && (
        <RecommanderDialog cible={carte} onFermer={() => setDialogue(null)} onFait={() => void recharger()} />
      )}
    </>
  );
}
