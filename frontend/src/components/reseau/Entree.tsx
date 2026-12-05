import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LogoMonumia } from '@/components/icons';
import { ROUTES } from '@/constants/routes';
import type { LieuPropose, SaisieCarte } from '@/types';
import {
  basculer, CHAMPS_DU_PARCOURS, CHAMPS_FACULTATIFS, DOMAINES, GENRES_LIEU, nomDeLieuPropose, nomGenerique,
  parcoursConnu,
  type ChampDuParcours, type Domaine,
} from '@/lib/reseau';
import { reseauService } from '@/services/reseau.service';
import { useReseauStore } from '@/stores/useReseauStore';
import { ChampCommune } from './ChampCommune';
import { useGestes } from './gestes';
import { Icone } from './Icone';
import { QuestionsParcours } from './QuestionsParcours';

const ETAPES = [0, 1, 2, 3] as const;

function saisieVide(nom: string): SaisieCarte {
  return {
    nom,
    lieu: '',
    monumentId: null,
    codeInsee: null,
    genreLieu: 'autre',
    protection: 'non_protege',
    statut: 'prive',
    bio: '',
    site: '',
    cherche: [],
    apporte: [],
    cherchePhrase: '',
    apportePhrase: '',
    epoque: '',
    travaux: [],
    aides: [],
    ouverture: null,
    prochainChantier: '',
    parcoursFait: true,
    autresLieux: [],
  };
}

/**
 * La saisie une fois les lieux choisis, le premier étant le principal. Tout ce
 * qui dépend des lieux repart de zéro puis reprend ce que Monumia sait d'eux :
 * décocher un monument ne doit pas laisser ses travaux sur la carte.
 */
function avecLieux(saisie: SaisieCarte, choisis: readonly LieuPropose[]): SaisieCarte {
  const vide = saisieVide(saisie.nom);
  const base: SaisieCarte = {
    ...saisie,
    lieu: '',
    monumentId: null,
    codeInsee: null,
    genreLieu: vide.genreLieu,
    protection: vide.protection,
    statut: vide.statut,
    epoque: '',
    travaux: [],
    aides: [],
    ouverture: null,
    prochainChantier: '',
  };
  if (choisis.length === 0) return base;
  const principal = choisis[0];
  return {
    ...base,
    monumentId: principal.monumentId,
    codeInsee: principal.codeInsee,
    genreLieu: principal.genreLieu,
    protection: principal.protection,
    ...parcoursConnu(choisis).valeurs,
  };
}

/** Les sujets, en pastilles à cocher (orange pour ce qu'on cherche, vert pour ce qu'on apporte). */
export function ChoixDomaines({
  valeur,
  variante,
  onChange,
}: {
  valeur: readonly Domaine[];
  variante: 'seek' | 'give';
  onChange: (domaines: Domaine[]) => void;
}) {
  const { t } = useTranslation('reseau');
  return (
    <div className="rz-chips">
      {DOMAINES.map((d) => (
        <button
          key={d}
          type="button"
          className={`rz-chip rz-c-${variante}`}
          aria-pressed={valeur.includes(d)}
          onClick={() => onChange(basculer(valeur, d))}
        >
          {t(`domaines.${d}`)}
        </button>
      ))}
    </div>
  );
}

/**
 * L'entrée dans le réseau, en quatre étapes : qui on est et quels lieux on
 * présente, ce qu'on vient chercher, ce qu'on peut apporter, puis le parcours
 * du lieu. On n'existe dans le réseau qu'une fois cette carte remplie : la
 * règle « une question et quelque chose à partager » est la condition d'entrée.
 *
 * Le parcours n'est pas redemandé à qui a déjà rempli des projets Monumia : la
 * dernière étape montre ce qui en est repris, à relire (ces réponses, données
 * pour un diagnostic privé, deviennent visibles des membres), et ne pose que
 * les questions restées sans réponse. Les travaux déjà faits et les aides déjà
 * obtenues ne sont jamais demandés ici (cf. `CHAMPS_FACULTATIFS`).
 */
export function Entree() {
  const { t } = useTranslation('reseau');
  const navigate = useNavigate();
  const { erreur } = useGestes();
  const nomPropose = useReseauStore((s) => s.nomPropose);
  const lieux = useReseauStore((s) => s.lieux);
  const [etape, setEtape] = useState(0);
  const [envoi, setEnvoi] = useState(false);
  // Un seul monument : il est présenté d'office, on peut toujours en changer.
  const [choisis, setChoisis] = useState<string[]>(() => (lieux.length === 1 ? [lieux[0].monumentId] : []));
  // Le nom de chaque lieu DANS LE RÉSEAU : celui de sa fiche, complété de la
  // commune quand il ne dit rien (« Château » → « Château de Paley »).
  const [noms, setNoms] = useState<Record<string, string>>(() =>
    Object.fromEntries(lieux.map((l) => [l.monumentId, nomDeLieuPropose(l.lieu, l.commune)])),
  );
  const [saisie, setSaisie] = useState<SaisieCarte>(() =>
    avecLieux(saisieVide(nomPropose), lieux.length === 1 ? lieux : []),
  );
  const [autreLieu, setAutreLieu] = useState(lieux.length === 0);
  const [corriger, setCorriger] = useState(false);
  const maj = (partiel: Partial<SaisieCarte>) => setSaisie((s) => ({ ...s, ...partiel }));

  const lieuxChoisis = useMemo(
    () => choisis.map((id) => lieux.find((l) => l.monumentId === id)).filter((l): l is LieuPropose => Boolean(l)),
    [choisis, lieux],
  );
  const connus = useMemo(() => parcoursConnu(lieuxChoisis).connus, [lieuxChoisis]);
  const repris: readonly ChampDuParcours[] = corriger ? [] : connus;
  // Travaux faits et aides obtenues ne sont jamais DEMANDÉS ici : ils ne
  // paraissent que repris de Monumia, et alors « Corriger » les rouvre.
  const restants = CHAMPS_DU_PARCOURS.filter(
    (champ) => !repris.includes(champ) && (!CHAMPS_FACULTATIFS.includes(champ) || connus.includes(champ)),
  );

  function regler(ids: string[]) {
    const retenus = ids.map((id) => lieux.find((l) => l.monumentId === id)).filter((l): l is LieuPropose => Boolean(l));
    setAutreLieu(false);
    setCorriger(false);
    setChoisis(ids);
    setSaisie((s) => avecLieux(s, retenus));
  }

  const nomDe = (id: string) => (noms[id] ?? '').trim();
  const pret = [
    Boolean(
      saisie.nom.trim() &&
        (autreLieu ? saisie.lieu.trim() : choisis.length > 0 && choisis.every((id) => nomDe(id))),
    ),
    saisie.cherche.length > 0,
    // Rien à apporter pour l'instant : on entre aussi en débutant.
    true,
    true,
  ][etape];

  async function suivant() {
    if (!pret || envoi) return;
    if (etape < 3) {
      setEtape(etape + 1);
      return;
    }
    setEnvoi(true);
    try {
      await reseauService.enregistrerMoi(
        autreLieu
          ? { ...saisie, autresLieux: [] }
          : {
              ...saisie,
              lieu: nomDe(choisis[0]),
              autresLieux: choisis.slice(1).map((id) => ({ monumentId: id, lieu: nomDe(id) })),
            },
      );
      await reseauService.rafraichir();
      // On arrive dans le chat national, où le mot de bienvenue vient d'être posté.
      const national = useReseauStore.getState().resume?.canaux.find((c) => c.cle === 'nat');
      navigate(national ? ROUTES.RESEAU_CANAL(national.id) : ROUTES.RESEAU, { replace: true });
    } catch (e) {
      erreur(e);
      setEnvoi(false);
    }
  }

  /** Ce que Monumia sait déjà d'une question, écrit comme sur le profil. */
  function valeurReprise(champ: ChampDuParcours): string {
    if (champ === 'statut') return t(`statuts.${saisie.statut}`);
    if (champ === 'travaux') return saisie.travaux.map((x) => t(`travaux.${x}`)).join(', ');
    if (champ === 'aides') return saisie.aides.map((x) => t(`aidesObtenues.${x}`)).join(', ');
    if (champ === 'ouverture') return saisie.ouverture ? t(`ouvertures.${saisie.ouverture}`) : '';
    return saisie[champ];
  }

  return (
    <div className="rz">
      <div className="rz-gate">
        <form
          className="rz-gate-card"
          onSubmit={(e) => {
            e.preventDefault();
            void suivant();
          }}
        >
          <div className="rz-gate-top">
            <span className="rz-ws-logo">
              <LogoMonumia className="h-[24px] w-[24px]" />
            </span>
            <div>
              <b>{t('marque.nom')}</b>
              <small>{t('marque.sousTitre')}</small>
            </div>
          </div>
          <div className="rz-gate-b">
            <div className="rz-dots" aria-hidden="true">
              {ETAPES.map((i) => (
                <i key={i} className={i <= etape ? 'rz-on' : ''} />
              ))}
            </div>

            {etape === 0 && (
              <>
                <h1>{t('entree.bienvenue')}</h1>
                <p>{t('entree.bienvenueTexte')}</p>
                <label className="rz-field">
                  {t('entree.nom')}
                  <input
                    value={saisie.nom}
                    maxLength={80}
                    autoComplete="name"
                    placeholder={t('entree.nomExemple')}
                    onChange={(e) => maj({ nom: e.target.value })}
                  />
                </label>

                {lieux.length > 0 && (
                  <div className="rz-qq">
                    <b>{t(lieux.length > 1 ? 'entree.quelsLieux' : 'entree.quelLieu')}</b>
                    {lieux.length > 1 && <p className="rz-aide">{t('entree.plusieursLieux')}</p>}
                    <div className="rz-lieux">
                      {lieux.map((l) => {
                        const coche = !autreLieu && choisis.includes(l.monumentId);
                        const principal = coche && choisis[0] === l.monumentId;
                        return (
                          <div key={l.monumentId} className={`rz-lieu-c${coche ? ' rz-on' : ''}`}>
                            <button
                              type="button"
                              className="rz-lieu-t"
                              aria-pressed={coche}
                              onClick={() =>
                                regler(coche ? choisis.filter((id) => id !== l.monumentId) : [...choisis, l.monumentId])
                              }
                            >
                              <span className="rz-case" aria-hidden="true">
                                {coche && <Icone nom="coche" />}
                              </span>
                              <span>
                                <b>{l.lieu}</b>
                                <small>{[l.commune, l.departement].filter(Boolean).join(', ')}</small>
                              </span>
                            </button>
                            {coche && (
                              <div className="rz-lieu-n">
                                <label className="rz-field">
                                  {t('entree.nomReseau')}
                                  <input
                                    value={noms[l.monumentId] ?? ''}
                                    maxLength={120}
                                    placeholder={t('entree.lieuExemple')}
                                    onChange={(e) => setNoms((n) => ({ ...n, [l.monumentId]: e.target.value }))}
                                  />
                                </label>
                                {nomGenerique(l.lieu) && (
                                  <small className="rz-aide">{t('entree.nomGenerique', { nom: l.lieu })}</small>
                                )}
                                {choisis.length > 1 &&
                                  (principal ? (
                                    <span className="rz-tg rz-ai">{t('entree.lieuPrincipal')}</span>
                                  ) : (
                                    <button
                                      type="button"
                                      className="rz-lnk"
                                      onClick={() => regler([l.monumentId, ...choisis.filter((id) => id !== l.monumentId)])}
                                    >
                                      {t('entree.mettrePrincipal')}
                                    </button>
                                  ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      <div className={`rz-lieu-c${autreLieu ? ' rz-on' : ''}`}>
                        <button
                          type="button"
                          className="rz-lieu-t"
                          aria-pressed={autreLieu}
                          onClick={() => {
                            regler([]);
                            setAutreLieu(true);
                          }}
                        >
                          <span className="rz-case" aria-hidden="true">
                            {autreLieu && <Icone nom="coche" />}
                          </span>
                          <span>
                            <b>{t('entree.autreLieu')}</b>
                            <small>{t('entree.autreLieuDetail')}</small>
                          </span>
                        </button>
                      </div>
                    </div>
                    {!autreLieu && choisis.length > 1 && <p className="rz-aide">{t('entree.lieuPrincipalAide')}</p>}
                  </div>
                )}

                {autreLieu && (
                  <div className="rz-pair">
                    <label className="rz-field">
                      {t('entree.lieu')}
                      <input
                        value={saisie.lieu}
                        maxLength={120}
                        placeholder={t('entree.lieuExemple')}
                        onChange={(e) => maj({ lieu: e.target.value })}
                      />
                    </label>
                    <div className="rz-field">
                      {t('entree.commune')}
                      <ChampCommune
                        libelle=""
                        codeInsee={saisie.codeInsee}
                        onChoix={(c) => maj({ codeInsee: c.codeInsee })}
                      />
                    </div>
                  </div>
                )}

                <div className="rz-qq">
                  <b>{t(choisis.length > 1 ? 'entree.typeLieuPrincipal' : 'entree.typeLieu')}</b>
                  <div className="rz-chips">
                    {GENRES_LIEU.map((g) => (
                      <button
                        key={g}
                        type="button"
                        className="rz-chip rz-c-q"
                        aria-pressed={saisie.genreLieu === g}
                        onClick={() => maj({ genreLieu: g })}
                      >
                        {t(`genresLieu.${g}`)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rz-rule">
                  <Icone nom="echange" />
                  <span>{t('entree.regle')}</span>
                </div>
              </>
            )}

            {etape === 1 && (
              <>
                <h1>{t('entree.chercheTitre')}</h1>
                <p>{t('entree.chercheTexte')}</p>
                <ChoixDomaines valeur={saisie.cherche} variante="seek" onChange={(cherche) => maj({ cherche })} />
                <label className="rz-field">
                  {t('entree.cherchePhrase')}
                  <input
                    value={saisie.cherchePhrase}
                    maxLength={200}
                    placeholder={t('entree.cherchePhraseExemple')}
                    onChange={(e) => maj({ cherchePhrase: e.target.value })}
                  />
                </label>
              </>
            )}

            {etape === 2 && (
              <>
                <h1>{t('entree.apporteTitre')}</h1>
                <p>{t('entree.apporteTexte')}</p>
                <ChoixDomaines valeur={saisie.apporte} variante="give" onChange={(apporte) => maj({ apporte })} />
                <p className="rz-lieu" style={{ marginTop: 10 }}>
                  {t('entree.apporteFacultatif')}
                </p>
                <label className="rz-field">
                  {t('entree.apportePhrase')}
                  <input
                    value={saisie.apportePhrase}
                    maxLength={200}
                    placeholder={t('entree.apportePhraseExemple')}
                    onChange={(e) => maj({ apportePhrase: e.target.value })}
                  />
                </label>
              </>
            )}

            {etape === 3 && (
              <>
                <h1>{t('entree.parcoursTitre')}</h1>
                <p>{t(repris.length > 0 ? 'entree.parcoursTexteRepris' : 'entree.parcoursTexte')}</p>
                {repris.length > 0 && (
                  <div className="rz-repris">
                    <div className="rz-repris-h">
                      <b>{t('entree.parcoursRepris')}</b>
                      <button type="button" className="rz-lnk" onClick={() => setCorriger(true)}>
                        {t('entree.corriger')}
                      </button>
                    </div>
                    <dl>
                      {repris.map((champ) => (
                        <div key={champ}>
                          <dt>{t(`parcours.court.${champ}`)}</dt>
                          <dd>{valeurReprise(champ)}</dd>
                        </div>
                      ))}
                    </dl>
                    <small>{t('entree.parcoursVisible')}</small>
                  </div>
                )}
                <QuestionsParcours valeur={saisie} onChange={maj} champs={restants} />
              </>
            )}

            <div className="rz-gate-f">
              {etape > 0 ? (
                <button className="rz-btn rz-b-line" type="button" onClick={() => setEtape(etape - 1)}>
                  {t('commun.retour')}
                </button>
              ) : (
                <span />
              )}
              <button className="rz-btn rz-b-or" type="submit" disabled={!pret || envoi}>
                {etape === 0 ? t('entree.commencer') : etape === 3 ? t('entree.entrer') : t('commun.continuer')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
