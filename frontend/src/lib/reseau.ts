/**
 * Monumia Réseau : listes fermées et logique pure, sans React ni réseau.
 *
 * Les listes ci-dessous sont le miroir de `backend/services/reseau.py`, vérifié
 * par `backend/tests/test_reseau.py` : un sujet proposé ici que le serveur
 * refuse serait un bouton qui part en erreur. Les libellés sont dans
 * `i18n/locales/<langue>/reseau.json`, sous la même clé.
 *
 * L'annuaire entier est tenu côté client (cf. `useReseauStore`) : les
 * suggestions de « Pour vous », la carte, le classement et la recherche de
 * membres se calculent ici, sur les cartes, sans aller-retour serveur.
 */
import type {
  CanalReseau, CarteMembre, LieuPropose, MaCarte, MessageReseau, SaisieCarte,
} from '@/types';

export const DOMAINES = [
  'financement',
  'travaux',
  'ouverture_public',
  'evenements',
  'hebergement',
  'drac_abf',
  'juridique',
  'jardins',
  'communication',
] as const;
export type Domaine = (typeof DOMAINES)[number];

export const TRAVAUX = [
  'toiture',
  'charpente',
  'maconnerie',
  'menuiseries',
  'interieurs',
  'jardins',
  'normes',
  'aucun',
] as const;
export type Travail = (typeof TRAVAUX)[number];

export const AIDES_OBTENUES = [
  'drac',
  'region',
  'departement',
  'fondation_patrimoine',
  'loto_patrimoine',
  'mecenat',
  'aucune',
] as const;
export type AideObtenue = (typeof AIDES_OBTENUES)[number];

/**
 * « Aucun » et « Aucune » sont des réponses à part entière : une liste vide veut
 * dire « pas encore répondu ». Elles ne se cumulent avec rien d'autre.
 */
export const SANS_TRAVAUX: Travail = 'aucun';
export const SANS_AIDE: AideObtenue = 'aucune';

export const OUVERTURES = ['oui', 'saison', 'ponctuel', 'projet', 'non'] as const;
export type Ouverture = (typeof OUVERTURES)[number];

export const STATUTS = ['prive', 'public', 'asso'] as const;
export type StatutMembre = (typeof STATUTS)[number];

export const GENRES_LIEU = ['chateau', 'abbaye', 'manoir', 'eglise', 'autre'] as const;
export type GenreLieu = (typeof GENRES_LIEU)[number];

export const PROTECTIONS = ['classe', 'inscrit', 'abords', 'spr', 'non_protege'] as const;
export type ProtectionLieu = (typeof PROTECTIONS)[number];

export const GENRES_INFO = ['aide', 'contact', 'alerte', 'evenement', 'retour'] as const;
export type GenreInfo = (typeof GENRES_INFO)[number];

export const EMOJIS = ['👍', '🙏', '❤️', '👋'] as const;

export const BADGES = ['grand_aidant'] as const;
export type Badge = (typeof BADGES)[number];

/** Ce que rapporte chaque geste, en points d'entraide. */
export const BAREME = {
  demande: 5,
  aide_acceptee: 5,
  aide: 10,
  merci: 2,
  info: 3,
  parcours: 5,
} as const;
export type Gain = keyof typeof BAREME;

/**
 * Mots qu'on tape pour dire un besoin (« toiture », « mariage », « DRAC ») et le
 * sujet auquel ils renvoient. Ce n'est pas du texte d'interface : c'est l'index
 * de la recherche par besoin, écrit dans la langue où les membres écrivent.
 */
const MOTS_CLES: Record<Domaine, string> = {
  financement:
    'subvention aide aides financement financer mecenat collecte fondation loto argent dossier don',
  travaux:
    'toiture toit lauze lauzes charpente maconnerie couvreur artisan devis chantier restauration travaux pierre',
  ouverture_public: 'visite visites billetterie public accueil groupes guide ouvrir',
  evenements: 'mariage mariages evenement evenements seminaire concert reception',
  hebergement: 'gite gites chambre chambres hotes hebergement meuble location',
  drac_abf: 'drac abf architecte batiments france autorisation etude prealable conservation',
  juridique: 'juridique fiscalite fiscal sci statut impot deduction succession notaire',
  jardins: 'jardin jardins parc potager arbre arbres foret paysagiste',
  communication: 'communication reseaux instagram presse site web journaliste',
};

// ---------------------------------------------------------------------------
// Texte
// ---------------------------------------------------------------------------

export function sansAccents(texte: string): string {
  return (texte ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/** « Hélène M. » → « HM », « Jean-Marc T. » → « JM ». */
export function initiales(nom: string): string {
  return String(nom)
    .split(/[\s.\-']+/)
    .filter(Boolean)
    .map((mot) => mot[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function prenomDe(nom: string): string {
  return String(nom).trim().split(/\s+/)[0] ?? '';
}

/** Les teintes d'avatar du prototype : pleines, lisibles avec des initiales blanches. */
const TEINTES = [
  '#2f6bd8', '#2f8f6b', '#9a5bc8', '#c24e5a', '#c7892b', '#3c7fa6', '#6a7f2e', '#b5578e',
  '#7d6bc2', '#a2643a', '#4f6d8f', '#2e8a8a', '#33658a', '#5e8c4a', '#8c4f7a', '#9a7b2f',
];

export function hacher(graine: string): number {
  let h = 0;
  for (let i = 0; i < graine.length; i++) h = (h * 31 + graine.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Teinte stable d'un membre, tirée de son identifiant. */
export function teinteDe(graine: string): string {
  return TEINTES[hacher(graine) % TEINTES.length];
}

/**
 * Adresse cliquable d'un site saisi librement, ou '' s'il ne doit pas devenir
 * un lien. Seul http(s) passe : un `javascript:` enregistré par un membre ne
 * doit jamais finir dans un `href`.
 */
export function lienSite(site: string): string {
  const s = (site ?? '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return '';
  return `https://${s}`;
}

export function siteAffiche(site: string): string {
  return (site ?? '').replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export interface Segment {
  texte: string;
  mention: boolean;
}

/**
 * Découpe un message autour des « @Nom » qui désignent un membre connu. Les
 * noms les plus longs d'abord : « @Jean-Marc T. » ne doit pas s'arrêter à
 * « @Jean ».
 */
export function decouperMentions(texte: string, noms: readonly string[]): Segment[] {
  const connus = [...new Set(noms.filter(Boolean))].sort((a, b) => b.length - a.length);
  if (connus.length === 0) return [{ texte, mention: false }];
  const echappes = connus.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const motif = new RegExp(`@(?:${echappes.join('|')})`, 'g');
  const segments: Segment[] = [];
  let fin = 0;
  for (const trouve of texte.matchAll(motif)) {
    const debut = trouve.index ?? 0;
    if (debut > fin) segments.push({ texte: texte.slice(fin, debut), mention: false });
    segments.push({ texte: trouve[0], mention: true });
    fin = debut + trouve[0].length;
  }
  if (fin < texte.length) segments.push({ texte: texte.slice(fin), mention: false });
  return segments;
}

/**
 * Le message mentionne-t-il ce membre ? On passe par le même découpage que
 * l'affichage, avec tout l'annuaire : « @Jean V. » ne doit pas être reconnu à
 * l'intérieur de « @Jean V. de K. ».
 */
export function mentionne(texte: string, noms: readonly string[], nom: string): boolean {
  if (!nom) return false;
  return decouperMentions(texte, [...noms, nom]).some((s) => s.mention && s.texte === `@${nom}`);
}

/** Le « @début » en cours de frappe juste avant le curseur, s'il y en a un. */
export function mentionEnCours(texte: string, curseur: number): { debut: number; saisie: string } | null {
  const trouve = texte.slice(0, curseur).match(/@([^\s@]*)$/);
  if (!trouve) return null;
  return { debut: curseur - trouve[0].length, saisie: trouve[1] };
}

// ---------------------------------------------------------------------------
// Géographie
// ---------------------------------------------------------------------------

type Point = Pick<CarteMembre, 'latitude' | 'longitude'>;

/** Distance à vol d'oiseau, en kilomètres entiers. Nul si l'un n'a pas de point. */
export function distanceKm(a: Point, b: Point): number | null {
  if (a.latitude == null || a.longitude == null || b.latitude == null || b.longitude == null) {
    return null;
  }
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.latitude - a.latitude) * r) / 2) ** 2 +
    Math.cos(a.latitude * r) *
      Math.cos(b.latitude * r) *
      Math.sin(((b.longitude - a.longitude) * r) / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
}

const K = Math.cos((46.5 * Math.PI) / 180);

/**
 * Projection du fond de carte (`content/reseau/departements.json`) : les tracés
 * des départements sont dans ce repère, un point s'y pose avec la même formule.
 */
export function projeter(latitude: number, longitude: number): [number, number] {
  return [(longitude + 5.3) * K * 100, (51.15 - latitude) * 100];
}

/** Les membres du plus proche au plus lointain ; ceux sans point à la fin. */
export function parProximite(membres: readonly CarteMembre[], moi: Point): CarteMembre[] {
  const d = (m: CarteMembre) => distanceKm(moi, m) ?? Number.POSITIVE_INFINITY;
  return [...membres].sort((a, b) => d(a) - d(b) || b.points - a.points);
}

// ---------------------------------------------------------------------------
// Qui peut aider qui
// ---------------------------------------------------------------------------

/** Les sujets que `autre` apporte et que `moi` cherche. */
export function sujetsCommuns(
  moi: Pick<CarteMembre, 'cherche'>,
  autre: Pick<CarteMembre, 'apporte'>,
): Domaine[] {
  return autre.apporte.filter((d) => moi.cherche.includes(d));
}

export interface FiltreCarte {
  q: string;
  /** Un sujet, ou `public` pour le patrimoine public (communes, associations). */
  domaine: Domaine | 'public' | null;
}

export function filtreActif(filtre: FiltreCarte): boolean {
  return Boolean(filtre.q.trim() || filtre.domaine);
}

/** Un membre répond-il au besoin cherché sur la carte ? */
export function correspond(membre: CarteMembre, filtre: FiltreCarte): boolean {
  if (filtre.domaine === 'public') {
    if (membre.statut === 'prive') return false;
  } else if (filtre.domaine && !membre.apporte.includes(filtre.domaine)) {
    return false;
  }
  const mots = sansAccents(filtre.q)
    .split(/[\s,']+/)
    .filter((mot) => mot.length > 1);
  if (mots.length === 0) return true;
  const botte = sansAccents(
    [
      membre.apporte.map((d) => MOTS_CLES[d]).join(' '),
      membre.apportePhrase,
      membre.bio,
      membre.lieu,
      membre.commune,
      membre.nom,
      ...membre.autresLieux.flatMap((l) => [l.lieu, l.commune]),
    ].join(' '),
  );
  return mots.every((mot) => botte.includes(mot) || botte.includes(mot.replace(/s$/, '')));
}

/** Recherche globale : un membre par son nom, son lieu, sa commune, ce qu'il a vécu. */
export function chercherMembres(membres: readonly CarteMembre[], q: string): CarteMembre[] {
  const saisie = sansAccents(q.trim());
  if (saisie.length < 2) return [];
  return membres.filter((m) =>
    sansAccents(
      [m.nom, m.lieu, m.commune, m.apportePhrase, ...m.autresLieux.flatMap((l) => [l.lieu, l.commune])].join(' '),
    ).includes(saisie),
  );
}

/** Du plus de points au moins de points ; à égalité, le plus ancien d'abord. */
export function classement(membres: readonly CarteMembre[]): CarteMembre[] {
  return [...membres].sort(
    (a, b) => b.points - a.points || (a.numero ?? Infinity) - (b.numero ?? Infinity),
  );
}

export function rangDe(membres: readonly CarteMembre[], userId: string): number {
  return classement(membres).findIndex((m) => m.userId === userId) + 1;
}

/** Ce qui peut manquer à une carte, dans l'ordre où le profil le montre. */
export const CHAMPS_DU_PROFIL = ['bio', 'epoque', 'ouverture', 'prochainChantier'] as const;
export type ChampDuProfil = (typeof CHAMPS_DU_PROFIL)[number];

/**
 * Ce que la carte ne dit pas encore. N'y figurent ni les champs obligatoires de
 * l'entrée (toujours là), ni ce qui est réellement facultatif : tout le monde
 * n'a pas de site, les deux phrases libres ne font que préciser les sujets, et
 * les travaux faits comme les aides obtenues ne s'affichent que si Monumia les
 * connaît ou si le membre choisit de les dire (`CHAMPS_FACULTATIFS`).
 * « Fermé au public » est une réponse.
 */
export function manquants(carte: CarteMembre): ChampDuProfil[] {
  const rempli: Record<ChampDuProfil, boolean> = {
    bio: Boolean(carte.bio.trim()),
    epoque: Boolean(carte.epoque.trim()),
    ouverture: carte.ouverture != null,
    prochainChantier: Boolean(carte.prochainChantier.trim()),
  };
  return CHAMPS_DU_PROFIL.filter((champ) => !rempli[champ]);
}

/** Part de la carte remplie, en pourcentage (cf. `manquants`). */
export function completion(carte: CarteMembre): number {
  const total = CHAMPS_DU_PROFIL.length;
  return Math.round(((total - manquants(carte).length) / total) * 100);
}

// ---------------------------------------------------------------------------
// Périmètres : clés des discussions et des infos
// ---------------------------------------------------------------------------

export type FamilleAudience = 'nat' | 'reg' | 'dep' | 'type' | 'statut';

export function lireAudience(cle: string): { famille: FamilleAudience; valeur: string } {
  const [famille, valeur = ''] = cle.split(':');
  return { famille: famille as FamilleAudience, valeur };
}

/** Les périmètres d'un membre : même règle que `audiences_de` côté serveur. */
export function audiencesDe(
  carte: Pick<CarteMembre, 'regionCode' | 'departementNum' | 'genreLieu' | 'statut' | 'autresLieux'>,
): string[] {
  // Un membre est des périmètres de CHACUN de ses lieux.
  const cles = new Set(['nat']);
  for (const lieu of [carte, ...carte.autresLieux]) {
    if (lieu.regionCode) cles.add(`reg:${lieu.regionCode}`);
    if (lieu.departementNum) cles.add(`dep:${lieu.departementNum}`);
    if (lieu.genreLieu !== 'autre') cles.add(`type:${lieu.genreLieu}`);
  }
  if (carte.statut !== 'prive') cles.add('statut:public');
  return [...cles];
}

/** Combien de membres recevront une info adressée à ce périmètre. */
export function taillePerimetre(membres: readonly CarteMembre[], cle: string): number {
  return membres.filter((m) => audiencesDe(m).includes(cle)).length;
}

/** Les deux lettres de la pastille d'un canal (« 43 », « RA », « CH »). */
export function sigleCanal(canal: Pick<CanalReseau, 'cle' | 'nom'>): string {
  if (canal.cle) {
    const { famille, valeur } = lireAudience(canal.cle);
    if (famille === 'dep') return valeur;
  }
  return initiales(canal.nom) || '?';
}

// ---------------------------------------------------------------------------
// Fil de messages
// ---------------------------------------------------------------------------

/** Clé de jour locale (« 2026-12-05 »), pour regrouper les messages. */
export function cleJour(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export type Jour = 'aujourdhui' | 'hier' | 'autre';

export function quelJour(iso: string, maintenant: Date = new Date()): Jour {
  const jour = cleJour(iso);
  if (jour === cleJour(maintenant.toISOString())) return 'aujourdhui';
  const hier = new Date(maintenant);
  hier.setDate(hier.getDate() - 1);
  return jour === cleJour(hier.toISOString()) ? 'hier' : 'autre';
}

const SUITE_MAX_MS = 10 * 60 * 1000;

/**
 * Un message « à la suite » du précédent s'affiche sans avatar ni nom : même
 * auteur, même jour, moins de dix minutes d'écart, et aucun des deux n'est une
 * demande d'aide (elle garde toujours son en-tête).
 */
export function estSuite(precedent: MessageReseau | undefined, message: MessageReseau): boolean {
  if (!precedent) return false;
  if (precedent.auteurId !== message.auteurId || !message.auteurId) return false;
  if (precedent.demandeAide || message.demandeAide) return false;
  if (cleJour(precedent.creeLe) !== cleJour(message.creeLe)) return false;
  return new Date(message.creeLe).getTime() - new Date(precedent.creeLe).getTime() < SUITE_MAX_MS;
}

/** Les auteurs distincts d'un fil, dans l'ordre de leur première réponse. */
export function auteursDuFil(reponses: readonly MessageReseau[]): string[] {
  return [...new Set(reponses.map((r) => r.auteurId).filter((id): id is string => Boolean(id)))];
}

// ---------------------------------------------------------------------------
// Ma carte
// ---------------------------------------------------------------------------

/**
 * La saisie complète à renvoyer pour modifier une partie de sa carte : `PUT
 * /reseau/moi` remplace tout, chaque dialogue repart donc de la carte entière.
 */
export function saisieDepuis(carte: MaCarte): SaisieCarte {
  return {
    nom: carte.nom,
    lieu: carte.lieu,
    monumentId: carte.monumentId,
    codeInsee: carte.codeInsee,
    genreLieu: carte.genreLieu,
    protection: carte.protection,
    statut: carte.statut,
    bio: carte.bio,
    site: carte.site,
    cherche: [...carte.cherche],
    apporte: [...carte.apporte],
    cherchePhrase: carte.cherchePhrase,
    apportePhrase: carte.apportePhrase,
    epoque: carte.epoque,
    travaux: [...carte.travaux],
    aides: [...carte.aides],
    ouverture: carte.ouverture,
    prochainChantier: carte.prochainChantier,
    parcoursFait: carte.parcoursFait,
    autresLieux: carte.autresLieux
      .filter((l): l is typeof l & { monumentId: string } => Boolean(l.monumentId))
      .map((l) => ({ monumentId: l.monumentId, lieu: l.lieu })),
  };
}

/** Ajoute ou retire une valeur d'une liste, sans la modifier en place. */
export function basculer<T>(liste: readonly T[], valeur: T): T[] {
  return liste.includes(valeur) ? liste.filter((v) => v !== valeur) : [...liste, valeur];
}

/**
 * Comme `basculer`, pour une liste qui offre la réponse « aucun » (`rien`) :
 * la cocher décoche tout le reste, cocher autre chose la décoche.
 */
export function basculerAvecRien<T>(liste: readonly T[], valeur: T, rien: T): T[] {
  if (valeur === rien) return liste.includes(rien) ? [] : [rien];
  return basculer(liste.filter((v) => v !== rien), valeur);
}

// ---------------------------------------------------------------------------
// Les lieux présentés et ce que Monumia en sait déjà
// ---------------------------------------------------------------------------

/**
 * Un nom sans nom propre (« Château », « Ancienne abbaye », « Église
 * paroissiale ») : c'est souvent ce que porte la notice Mérimée, et il ne dit
 * rien à un autre membre. Critère : aucun mot après le premier ne commence par
 * une majuscule ou un chiffre.
 */
export function nomGenerique(nom: string): boolean {
  const mots = nom.trim().split(/[\s'’-]+/).filter(Boolean);
  if (mots.length === 0) return false;
  return !mots.slice(1).some((mot) => /^[\p{Lu}\d]/u.test(mot));
}

/**
 * Le nom proposé pour un lieu dans le réseau : celui de la fiche, complété de
 * sa commune quand il est générique (« Château » à Paley → « Château de
 * Paley »). Une proposition seulement, que le membre relit et corrige.
 */
export function nomDeLieuPropose(nom: string, commune: string): string {
  // Mérimée range l'adjectif derrière : « Abbaye (ancienne) » → « Ancienne abbaye ».
  const ancien = nom.trim().match(/^(.+?)\s*\((ancien(?:ne)?)\)$/i);
  const base = ancien
    ? `${ancien[2].charAt(0).toUpperCase()}${ancien[2].slice(1).toLowerCase()} ${ancien[1].charAt(0).toLowerCase()}${ancien[1].slice(1)}`
    : nom.trim();
  const ville = commune.trim();
  if (!base || !ville || !nomGenerique(base)) return base;
  // « Le Mans » → « du Mans », « Les Andelys » → « des Andelys » ; « La » et
  // « L’ » gardent leur article (« de La Rochelle », « de L’Isle-Adam »).
  const contracte = ville.match(/^(Les|Le)\s+(.+)$/);
  if (contracte) return `${base} ${contracte[1] === 'Le' ? 'du' : 'des'} ${contracte[2]}`;
  if (/^(La\s|L['’])/.test(ville)) return `${base} de ${ville}`;
  return /^[aeiouyàâéèêëîïôöûü]/i.test(ville) ? `${base} d’${ville}` : `${base} de ${ville}`;
}

/** Les questions du parcours du lieu. */
export const CHAMPS_DU_PARCOURS = [
  'statut', 'travaux', 'aides', 'ouverture', 'epoque', 'prochainChantier',
] as const;
export type ChampDuParcours = (typeof CHAMPS_DU_PARCOURS)[number];

/**
 * Les deux questions qu'on ne pose pas à l'entrée (décision du 2026-12-05) :
 * aucune mise en relation ne lit leurs réponses, et elles doublent « ce que
 * vous pouvez apporter ». Elles ne paraissent à l'entrée que si les projets
 * Monumia y répondent déjà, et se remplissent sinon depuis le profil.
 */
export const CHAMPS_FACULTATIFS: readonly ChampDuParcours[] = ['travaux', 'aides'];

type Parcours = Pick<SaisieCarte, ChampDuParcours>;

/**
 * Ce que les fiches et les projets Monumia des lieux choisis disent déjà du
 * parcours : les valeurs à reprendre, et la liste des questions ainsi réglées.
 * Le premier lieu est le principal : il donne le statut, l'époque et, s'il les
 * connaît, l'ouverture et le prochain chantier ; les travaux faits et les aides
 * obtenues se cumulent d'un lieu à l'autre.
 */
export function parcoursConnu(lieux: readonly LieuPropose[]): { valeurs: Partial<Parcours>; connus: ChampDuParcours[] } {
  if (lieux.length === 0) return { valeurs: {}, connus: [] };
  const principal = lieux[0];
  const valeurs: Partial<Parcours> = { statut: principal.statut };
  if (principal.epoque) valeurs.epoque = principal.epoque;
  const ouverture = lieux.map((l) => l.parcours.ouverture).find((o) => o != null);
  if (ouverture) valeurs.ouverture = ouverture;
  const chantier = lieux.map((l) => l.parcours.prochainChantier).find(Boolean);
  if (chantier) valeurs.prochainChantier = chantier;
  const travaux = TRAVAUX.filter((t) => lieux.some((l) => l.parcours.travaux.includes(t)));
  if (travaux.length > 0) valeurs.travaux = travaux;
  const aides = AIDES_OBTENUES.filter((a) => lieux.some((l) => l.parcours.aides.includes(a)));
  if (aides.length > 0) valeurs.aides = aides;
  return { valeurs, connus: CHAMPS_DU_PARCOURS.filter((champ) => champ in valeurs) };
}

/** « Lancer des visites » → « lancer des visites », pour l'insérer dans une phrase. */
export function enMinuscule(phrase: string): string {
  const p = phrase.trim().replace(/[.!?]+$/, '');
  return p ? p.charAt(0).toLowerCase() + p.slice(1) : '';
}
