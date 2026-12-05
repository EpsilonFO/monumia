import type {
  AideObtenue, Badge, Domaine, GenreInfo, GenreLieu, Ouverture, StatutMembre, Travail,
} from '@/lib/reseau';

/** Un lieu présenté en plus du lieu principal, recopié de la fiche de son monument. */
export interface AutreLieu {
  lieu: string;
  commune: string;
  departement: string;
  departementNum: string;
  region: string;
  regionCode: string;
  genreLieu: GenreLieu;
  protection: string;
}

/** La carte publique d'un membre du réseau (miroir de `services/reseau.py::carte`). */
export interface CarteMembre {
  userId: string;
  nom: string;
  lieu: string;
  commune: string;
  departement: string;
  departementNum: string;
  region: string;
  regionCode: string;
  /** Centre de la commune, jamais l'adresse du bien. Nul si le géocodage a échoué. */
  latitude: number | null;
  longitude: number | null;
  genreLieu: GenreLieu;
  protection: string;
  statut: StatutMembre;
  bio: string;
  site: string;
  cherche: Domaine[];
  apporte: Domaine[];
  cherchePhrase: string;
  apportePhrase: string;
  epoque: string;
  travaux: Travail[];
  aides: AideObtenue[];
  ouverture: Ouverture | null;
  prochainChantier: string;
  parcoursFait: boolean;
  /** Ses autres lieux ; le principal est décrit par la carte elle-même. */
  autresLieux: AutreLieu[];
  /** Liens signés, valables quelques jours : à afficher, jamais à enregistrer. */
  photoUrl: string | null;
  banniereUrl: string | null;
  points: number;
  noteMoyenne: number | null;
  noteNombre: number;
  numero: number | null;
  membreDepuis: string | null;
}

export interface MaCarte extends CarteMembre {
  monumentId: string | null;
  codeInsee: string | null;
  /** Je suis seul à voir de quel monument vient chacun de mes lieux. */
  autresLieux: (AutreLieu & { monumentId: string | null })[];
}

/** Un monument du compte, prêt à préremplir la carte. */
export interface LieuPropose {
  monumentId: string;
  lieu: string;
  codeInsee: string | null;
  commune: string;
  departement: string;
  protection: string;
  statut: StatutMembre;
  genreLieu: GenreLieu;
  epoque: string;
  /**
   * Ce que les projets du monument disent déjà de son parcours. Vide ou nul :
   * rien ne permet de le dire, la question reste posée.
   */
  parcours: {
    ouverture: Ouverture | null;
    travaux: Travail[];
    aides: AideObtenue[];
    prochainChantier: string;
  };
}

/** Ce que `PUT /reseau/moi` attend, en camelCase : le service le convertit. */
export interface SaisieCarte {
  nom: string;
  lieu: string;
  monumentId: string | null;
  codeInsee: string | null;
  genreLieu: GenreLieu;
  protection: string;
  statut: StatutMembre;
  bio: string;
  site: string;
  cherche: Domaine[];
  apporte: Domaine[];
  cherchePhrase: string;
  apportePhrase: string;
  epoque: string;
  travaux: Travail[];
  aides: AideObtenue[];
  ouverture: Ouverture | null;
  prochainChantier: string;
  parcoursFait: boolean;
  /** D'autres monuments du compte, sous le nom qu'on leur donne dans le réseau. */
  autresLieux: { monumentId: string; lieu: string }[];
}

export type ImageProfil = 'photo' | 'banniere';

export type GenreCanal = 'discussion' | 'groupe' | 'direct';
/** `invite` : un membre du groupe a proposé l'entrée, sans réponse encore. */
export type EtatAdhesion = 'membre' | 'demande' | 'invite';
export type RoleGroupe = 'membre' | 'admin';

export interface CanalReseau {
  id: string;
  genre: GenreCanal;
  /** `nat`, `reg:84`, `dep:43`, `type:chateau`, `statut:public`, ou `direct:…`. Nul pour un groupe. */
  cle: string | null;
  nom: string;
  description: string;
  couleur: string;
  createurId: string | null;
  domaine: string | null;
  territoire: string;
  prive: boolean;
  /** L'autre membre d'un message direct. */
  autreId: string | null;
  nbMembres?: number;
  nonLus?: number;
  dernierMessageLe?: string | null;
  monEtat?: EtatAdhesion | null;
  /** J'ai mis ce canal en silencieux : plus de non-lus, plus de sollicitations. */
  silencieux?: boolean;
  /** Mon rôle dans un groupe ; nul pour une discussion ou un message direct. */
  monRole?: RoleGroupe | null;
  /** Engagement du membre regardé dans ce canal, de 1 à 5 (page de profil). */
  niveau?: number;
}

export interface MessageReseau {
  id: string;
  canalId: string;
  /** Nul : message de l'équipe Monumia. */
  auteurId: string | null;
  parentId: string | null;
  texte: string;
  demandeAide: boolean;
  prevenus: string[];
  creeLe: string;
  reactions: Record<string, string[]>;
  reponses?: MessageReseau[];
}

export interface CanalOuvert {
  canal: CanalReseau;
  messages: MessageReseau[];
  membres: string[];
  /** Les administrateurs d'un groupe (vide ailleurs). */
  admins: string[];
  /** Les invitations restées sans réponse. */
  invites: string[];
  /** Les demandes d'entrée, servies aux seuls administrateurs. */
  demandes: string[];
  plusActifs: string[];
  mesNotes: Record<string, number>;
}

export interface ResumeReseau {
  canaux: CanalReseau[];
  demandesRelation: number;
  demandesAdhesion: number;
  invitationsGroupe: number;
  infosARecevoir: number;
  derniereInfoLe: string | null;
}

export interface InfoReseau {
  id: string;
  auteurId: string;
  genre: GenreInfo;
  audience: string;
  texte: string;
  creeLe: string;
  recus: string[];
}

export type EtatRelation = 'moi' | 'aucune' | 'demande_envoyee' | 'demande_recue' | 'acceptee';

export interface ActiviteReseau {
  genre: 'message' | 'demande' | 'reponse' | 'recommandation' | 'info';
  canalId?: string;
  membreId?: string;
  audience?: string;
  texte: string;
  creeLe: string;
}

export interface RecommandationReseau {
  id: string;
  auteurId: string;
  domaine: Domaine;
  texte: string;
  creeLe: string;
}

export interface ProfilReseau {
  userId: string;
  relations: string[];
  relationsCommunes: string[];
  maRelation: EtatRelation;
  recommandations: RecommandationReseau[];
  groupes: CanalReseau[];
  activite: ActiviteReseau[];
  badges: Badge[];
}

export interface PourVousReseau {
  demandesRelation: string[];
  aRemercier: { messageId: string; auteurId: string; canalId: string; texte: string }[];
  besoinDeVous: { messageId: string; canalId: string; auteurId: string; texte: string }[];
  adhesions: { canalId: string; canalNom: string; userId: string }[];
  invitations: {
    canalId: string;
    canalNom: string;
    description: string;
    prive: boolean;
    /** Qui invite ; nul si son compte a disparu. */
    parId: string | null;
    nbMembres: number;
  }[];
}
