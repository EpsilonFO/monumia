import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as PointeurReact } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ROUTES } from '@/constants/routes';
import type { CarteMembre } from '@/types';
import {
  correspond, DOMAINES, filtreActif, initiales, parProximite, projeter, sujetsCommuns,
  type Domaine, type FiltreCarte,
} from '@/lib/reseau';
import { useReseauStore } from '@/stores/useReseauStore';
import { AvatarMembre } from './elements';
import { EnTete } from './EnTete';
import { useGestes } from './gestes';
import { Icone } from './Icone';
import { useLibelles } from './libelles';

type Cadre = [number, number, number, number];
type Vue = 'moi' | 'region' | 'france';

const FRANCE: Cadre = [0, -10, 1040, 1000];
const LARGEUR_MIN = 70;
const LARGEUR_MAX = 1300;

/** Repères du fond de carte. Noms propres, identiques dans les deux langues. */
const VILLES: [string, number, number][] = [
  ['Paris', 48.857, 2.35], ['Lyon', 45.76, 4.84], ['Marseille', 43.3, 5.37], ['Bordeaux', 44.84, -0.58],
  ['Toulouse', 43.6, 1.44], ['Nantes', 47.22, -1.55], ['Lille', 50.63, 3.06], ['Strasbourg', 48.58, 7.75],
  ['Clermont-Ferrand', 45.78, 3.08], ['Saint-Étienne', 45.44, 4.39], ['Rennes', 48.11, -1.68],
  ['Montpellier', 43.61, 3.88], ['Dijon', 47.32, 5.04],
];

type Place = CarteMembre & { latitude: number; longitude: number };
const estPlace = (m: CarteMembre): m is Place => m.latitude != null && m.longitude != null;

function reduitMouvement(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * « Autour de moi » : la carte de France des membres et, à côté, la liste du
 * plus proche au plus lointain. On y cherche par besoin (« toiture »,
 * « mariage », « DRAC ») : les membres qui peuvent aider passent en orange.
 *
 * Un membre est posé au centre de sa commune, jamais à l'adresse de son bien.
 */
export function CarteMembres() {
  const { t } = useTranslation('reseau');
  const libelles = useLibelles();
  const { direBonjour, versCanal } = useGestes();
  const moi = useReseauStore((s) => s.moi);
  const membres = useReseauStore((s) => s.membres);
  const resume = useReseauStore((s) => s.resume);

  const [departements, setDepartements] = useState<[string, string][]>([]);
  useEffect(() => {
    let annule = false;
    // 145 Ko de tracés : chargés avec la carte, pas avec le reste du réseau.
    void import('@/content/reseau/departements.json').then((module) => {
      if (!annule) setDepartements(module.default as [string, string][]);
    });
    return () => {
      annule = true;
    };
  }, []);

  const autres = useMemo(
    () => (moi ? parProximite(membres.filter((m) => m.userId !== moi.userId), moi) : []),
    [membres, moi],
  );
  const place = moi && estPlace(moi) ? moi : null;
  const ici = useMemo(() => (place ? projeter(place.latitude, place.longitude) : null), [place]);

  const cadres = useMemo((): Record<Vue, Cadre> => {
    if (!ici || !moi) return { moi: FRANCE, region: FRANCE, france: FRANCE };
    const [x, y] = ici;
    const voisins = autres
      .filter((m) => estPlace(m) && m.regionCode && m.regionCode === moi.regionCode)
      .map((m) => projeter((m as Place).latitude, (m as Place).longitude));
    const xs = [x, ...voisins.map((p) => p[0])];
    const ys = [y, ...voisins.map((p) => p[1])];
    const marge = 45;
    const largeur = Math.max(260, Math.max(...xs) - Math.min(...xs) + 2 * marge);
    const hauteur = Math.max(240, Math.max(...ys) - Math.min(...ys) + 2 * marge);
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    return {
      moi: [x - 120, y - 105, 240, 210],
      region: [cx - largeur / 2, cy - hauteur / 2, largeur, hauteur],
      france: FRANCE,
    };
  }, [autres, ici, moi]);

  const [vue, setVue] = useState<Vue | null>(ici ? 'region' : 'france');
  const [cadre, setCadreEtat] = useState<Cadre>(() => cadres[ici ? 'region' : 'france']);
  const cadreRef = useRef(cadre);
  const setCadre = useCallback((c: Cadre) => {
    cadreRef.current = c;
    setCadreEtat(c);
  }, []);

  const svg = useRef<SVGSVGElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  const [taille, setTaille] = useState({ l: 600, h: 500 });
  useEffect(() => {
    const el = zone.current;
    if (!el) return;
    const observateur = new ResizeObserver(([entree]) => {
      const { width, height } = entree.contentRect;
      if (width > 0 && height > 0) setTaille({ l: width, h: height });
    });
    observateur.observe(el);
    return () => observateur.disconnect();
  }, []);
  // Unités de carte par pixel : les repères gardent leur taille à l'écran quel que soit le zoom.
  const echelle = Math.max(cadre[2] / taille.l, cadre[3] / taille.h);

  const animation = useRef(0);
  const volerVers = useCallback(
    (cible: Cadre) => {
      cancelAnimationFrame(animation.current);
      if (reduitMouvement()) {
        setCadre(cible);
        return;
      }
      const depart = cadreRef.current;
      const debut = performance.now();
      const pas = (instant: number) => {
        const k = Math.min(1, (instant - debut) / 500);
        const e = 1 - (1 - k) ** 3;
        setCadre(depart.map((v, i) => v + (cible[i] - v) * e) as Cadre);
        if (k < 1) animation.current = requestAnimationFrame(pas);
      };
      animation.current = requestAnimationFrame(pas);
    },
    [setCadre],
  );
  useEffect(() => () => cancelAnimationFrame(animation.current), []);

  function zoomer(facteur: number) {
    const [x, y, l, h] = cadreRef.current;
    const largeur = Math.max(LARGEUR_MIN, Math.min(LARGEUR_MAX, l * facteur));
    const hauteur = (h * largeur) / l;
    volerVers([x + l / 2 - largeur / 2, y + h / 2 - hauteur / 2, largeur, hauteur]);
    setVue(null);
  }

  // Molette : zoom autour du pointeur. Écouteur natif, React pose `wheel` en passif.
  useEffect(() => {
    const el = zone.current;
    if (!el) return;
    const surMolette = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const [x, y, l, h] = cadreRef.current;
      const s = Math.max(l / r.width, h / r.height);
      const ux = x + (e.clientX - r.left - (r.width - l / s) / 2) * s;
      const uy = y + (e.clientY - r.top - (r.height - h / s) / 2) * s;
      const largeur = Math.max(LARGEUR_MIN, Math.min(LARGEUR_MAX, l * (e.deltaY > 0 ? 1.12 : 1 / 1.12)));
      const k = largeur / l;
      cancelAnimationFrame(animation.current);
      setCadre([ux - (ux - x) * k, uy - (uy - y) * k, largeur, h * k]);
      setVue(null);
    };
    el.addEventListener('wheel', surMolette, { passive: false });
    return () => el.removeEventListener('wheel', surMolette);
  }, [setCadre]);

  // Glisser pour déplacer. Un simple clic (moins de 5 px) reste un clic sur un repère.
  const glisse = useRef<{ x: number; y: number; cadre: Cadre; s: number; bouge: boolean } | null>(null);
  const aGlisse = useRef(false);
  const [enMain, setEnMain] = useState(false);
  function surAppui(e: PointeurReact<HTMLDivElement>) {
    if ((e.target as Element).closest('.rz-map-ctl,.rz-map-pm,.rz-legend')) return;
    const r = e.currentTarget.getBoundingClientRect();
    const c = cadreRef.current;
    glisse.current = { x: e.clientX, y: e.clientY, cadre: c, s: Math.max(c[2] / r.width, c[3] / r.height), bouge: false };
    aGlisse.current = false;
  }
  function surMouvement(e: PointeurReact<HTMLDivElement>) {
    const g = glisse.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.bouge && Math.abs(dx) + Math.abs(dy) > 5) {
      g.bouge = true;
      aGlisse.current = true;
      setEnMain(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      cancelAnimationFrame(animation.current);
      setVue(null);
    }
    if (g.bouge) setCadre([g.cadre[0] - dx * g.s, g.cadre[1] - dy * g.s, g.cadre[2], g.cadre[3]]);
  }
  function surRelache() {
    glisse.current = null;
    setEnMain(false);
  }

  const [filtre, setFiltre] = useState<FiltreCarte>({ q: '', domaine: null });
  const [selection, setSelection] = useState<string | null>(null);
  const actif = filtreActif(filtre);
  const liste = actif ? autres.filter((m) => correspond(m, filtre)) : autres;
  const retenus = useMemo(() => new Set(liste.map((m) => m.userId)), [liste]);

  const cartes = useRef(new Map<string, HTMLDivElement>());
  function choisir(membre: CarteMembre, voler: boolean) {
    setSelection(membre.userId);
    cartes.current.get(membre.userId)?.scrollIntoView({ block: 'nearest', behavior: reduitMouvement() ? 'auto' : 'smooth' });
    if (voler && estPlace(membre)) {
      const [x, y] = projeter(membre.latitude, membre.longitude);
      const [, , l, h] = cadreRef.current;
      const largeur = Math.min(l, 300);
      const hauteur = (h * largeur) / l;
      volerVers([x - largeur / 2, y - hauteur / 2, largeur, hauteur]);
      setVue(null);
    }
  }

  function poserLaQuestion() {
    const national = resume?.canaux.find((c) => c.cle === 'nat');
    if (!national) return;
    const sujet =
      filtre.q.trim() ||
      (filtre.domaine === 'public' ? t('canaux.public') : filtre.domaine ? t(`domaines.${filtre.domaine}`) : '');
    versCanal(national.id, { brouillon: t('brouillons.questionCarte', { sujet }), demandeAide: true });
  }

  if (!moi) return null;

  const sujetsDe = (m: CarteMembre): Domaine[] => {
    if (!actif) return sujetsCommuns(moi, m);
    return filtre.domaine && filtre.domaine !== 'public' ? m.apporte.filter((d) => d === filtre.domaine) : m.apporte;
  };
  const repere = (x: number, y: number) => `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${echelle.toFixed(4)})`;
  const puces: [Domaine | 'public', string][] = [
    ...DOMAINES.map((d): [Domaine, string] => [d, t(`domainesCourts.${d}`)]),
    ['public', t('canaux.public')],
  ];
  const vues: [Vue, string][] = ici
    ? [['moi', t('carte.vueMoi')], ['region', t('carte.vueRegion')], ['france', t('carte.vueFrance')]]
    : [['france', t('carte.vueFrance')]];

  return (
    <>
      <EnTete
        titre={
          <>
            <Icone nom="repere" />
            {t('nav.carte')}
          </>
        }
        sousTitre={t('carte.sousTitre')}
      />
      <div className="rz-feed rz-flush">
        <div className="rz-mapv">
          <div
            ref={zone}
            className={`rz-map-wrap${enMain ? ' rz-grab' : ''}`}
            onPointerDown={surAppui}
            onPointerMove={surMouvement}
            onPointerUp={surRelache}
            onPointerCancel={surRelache}
          >
            <svg
              ref={svg}
              className="rz-map"
              viewBox={cadre.map((v) => v.toFixed(2)).join(' ')}
              preserveAspectRatio="xMidYMid meet"
              role="group"
              aria-label={t('carte.aria')}
            >
              <rect x="-3000" y="-3000" width="7000" height="7000" className="rz-sea" />
              <g className="rz-deps">
                {departements.map(([code, trace]) => (
                  <path key={code} d={trace} className={code === moi.departementNum ? 'rz-hl' : undefined} />
                ))}
              </g>
              <g>
                {VILLES.map(([nom, latitude, longitude]) => {
                  const [x, y] = projeter(latitude, longitude);
                  return (
                    <g key={nom} className="rz-city" transform={repere(x, y)}>
                      <circle r="2.2" />
                      <text x="5" y="4">
                        {nom}
                      </text>
                    </g>
                  );
                })}
              </g>
              <g>
                {autres.filter(estPlace).map((m) => {
                  const [x, y] = projeter(m.latitude, m.longitude);
                  const aide = actif ? retenus.has(m.userId) : sujetsCommuns(moi, m).length > 0;
                  const classes = ['rz-pin'];
                  if (aide) classes.push('rz-help');
                  if (actif && !retenus.has(m.userId)) classes.push('rz-dim');
                  if (selection === m.userId) classes.push('rz-sel');
                  return (
                    <g
                      key={m.userId}
                      className={classes.join(' ')}
                      transform={repere(x, y)}
                      tabIndex={0}
                      role="button"
                      aria-label={`${m.nom}, ${m.lieu}`}
                      onClick={() => !aGlisse.current && choisir(m, false)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          choisir(m, false);
                        }
                      }}
                    >
                      <title>{`${m.nom} · ${m.lieu}`}</title>
                      <circle className="rz-b" r={selection === m.userId ? 13 : 11} />
                      <text y="3">{initiales(m.nom)}</text>
                    </g>
                  );
                })}
              </g>
              {ici && (
                <g className="rz-me-pin" transform={repere(ici[0], ici[1])}>
                  <circle className="rz-halo" r="18" />
                  <circle className="rz-c" r="7.5" />
                  <text x="12" y="-10">
                    {t('commun.vous')}
                  </text>
                </g>
              )}
            </svg>
            <div className="rz-map-ctl" role="group" aria-label={t('carte.zoom')}>
              {vues.map(([v, libelle]) => (
                <button
                  key={v}
                  type="button"
                  className={vue === v ? 'rz-on' : undefined}
                  onClick={() => {
                    setVue(v);
                    volerVers(cadres[v]);
                  }}
                >
                  {libelle}
                </button>
              ))}
            </div>
            <div className="rz-map-pm">
              <button type="button" aria-label={t('carte.zoomer')} onClick={() => zoomer(0.7)}>
                +
              </button>
              <button type="button" aria-label={t('carte.dezoomer')} onClick={() => zoomer(1.45)}>
                −
              </button>
            </div>
            <div className="rz-legend">
              <span>
                <i style={{ background: 'var(--rz-orange)' }} />
                {t('carte.legendeAide')}
              </span>
              <span>
                <i style={{ background: 'var(--rz-accent)' }} />
                {t('carte.legendeAutres')}
              </span>
              {ici && (
                <span>
                  <i style={{ background: 'var(--rz-orange)', boxShadow: '0 0 0 3px var(--rz-orange-soft)' }} />
                  {t('commun.vous')}
                </span>
              )}
            </div>
          </div>

          <div className="rz-near">
            <div className="rz-near-h">
              <label className="rz-search">
                <Icone nom="loupe" />
                <span className="sr-only">{t('carte.recherche')}</span>
                <input
                  type="search"
                  value={filtre.q}
                  placeholder={t('carte.rechercheExemple')}
                  onChange={(e) => {
                    setFiltre({ ...filtre, q: e.target.value });
                    setSelection(null);
                  }}
                />
              </label>
              <div className="rz-dchips">
                {puces.map(([domaine, libelle]) => (
                  <button
                    key={domaine}
                    className="rz-dchip"
                    type="button"
                    aria-pressed={filtre.domaine === domaine}
                    onClick={() => {
                      setFiltre({ ...filtre, domaine: filtre.domaine === domaine ? null : domaine });
                      setSelection(null);
                    }}
                  >
                    {libelle}
                  </button>
                ))}
              </div>
              {!ici && <p className="rz-no-res" style={{ padding: '12px 0 0' }}>{t('carte.sansCommune')}</p>}
            </div>
            <div className="rz-near-c">
              {actif ? t('carte.compteFiltre', { count: liste.length }) : t('carte.compte', { count: liste.length })}
            </div>
            <div className="rz-near-l">
              {liste.map((m) => {
                const sujets = sujetsDe(m);
                return (
                  <div
                    key={m.userId}
                    ref={(el) => {
                      if (el) cartes.current.set(m.userId, el);
                      else cartes.current.delete(m.userId);
                    }}
                    className={`rz-nc${selection === m.userId ? ' rz-sel' : ''}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => choisir(m, true)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        choisir(m, true);
                      }
                    }}
                  >
                    <AvatarMembre id={m.userId} />
                    <div style={{ minWidth: 0 }}>
                      <div className="rz-top-l">
                        <b>{m.nom}</b>
                        <span className="rz-dist">{libelles.distance(m)}</span>
                      </div>
                      <span className="rz-lieu">{[m.lieu, m.commune].filter(Boolean).join(' · ')}</span>
                      {m.statut !== 'prive' && <span className="rz-ptag">{t(`statuts.${m.statut}`)}</span>}
                      <span className="rz-can">
                        {sujets.length > 0 && <em>{sujets.map((d) => t(`domainesCourts.${d}`)).join(', ')}</em>}
                        {sujets.length > 0 && m.apportePhrase && ' · '}
                        {m.apportePhrase}
                      </span>
                      <div className="rz-acts" style={{ flexDirection: 'row' }} onClick={(e) => e.stopPropagation()}>
                        <button className="rz-btn rz-b-acc rz-sm" type="button" onClick={() => void direBonjour(m.userId)}>
                          {t('commun.ecrire')}
                        </button>
                        <Link className="rz-btn rz-b-line rz-sm" to={ROUTES.RESEAU_MEMBRE(m.userId)}>
                          {t('carte.profil')}
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
              {liste.length === 0 && (
                <div className="rz-no-res">
                  {actif ? t('carte.personne') : t('carte.seul')}
                  {actif && (
                    <p style={{ marginTop: 14 }}>
                      <button className="rz-btn rz-b-or rz-sm" type="button" onClick={poserLaQuestion}>
                        <Icone nom="main" />
                        {t('carte.poserQuestion')}
                      </button>
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
