import { create } from 'zustand';
import type { CanalOuvert, CarteMembre, LieuPropose, MaCarte, ResumeReseau } from '@/types';

/**
 * L'état de Monumia Réseau. Rien n'est persisté : ce sont les données d'autres
 * membres, relues à chaque ouverture, et la barre latérale ne doit jamais
 * montrer un non-lu d'hier.
 *
 * `moi === null` une fois `charge` vrai veut dire « pas encore entré dans le
 * réseau » : la page affiche alors l'entrée, pas une erreur.
 */
interface ReseauState {
  charge: boolean;
  moi: MaCarte | null;
  audiences: string[];
  nomPropose: string;
  lieux: LieuPropose[];

  membres: CarteMembre[];
  parId: Record<string, CarteMembre>;
  resume: ResumeReseau | null;
  /** Les canaux déjà ouverts, gardés pour un retour sans écran blanc. */
  canaux: Record<string, CanalOuvert>;
  /** Date de la dernière info vue (gardée dans le navigateur) : éteint la pastille. */
  infosVuesLe: string;
  /**
   * Les messages non lus, pour la pastille de l'onglet « Réseau ». Relu de loin
   * par `useVeilleNonLusReseau` hors du réseau, et recompté sur le résumé dès
   * qu'on y est : le dernier arrivé fait foi.
   */
  nonLusOnglet: number;

  setMoi: (donnees: {
    moi: MaCarte | null;
    audiences: string[];
    nomPropose?: string;
    lieux?: LieuPropose[];
  }) => void;
  /** Ma carte seule vient de changer (photo, bannière) : l'annuaire suit. */
  setMaCarte: (moi: MaCarte) => void;
  setMembres: (membres: CarteMembre[]) => void;
  setResume: (resume: ResumeReseau) => void;
  setNonLusOnglet: (nombre: number) => void;
  setCanal: (ouvert: CanalOuvert) => void;
  /** Le silencieux d'un canal vient de changer : la barre et le canal ouvert suivent. */
  setSilencieux: (canalId: string, actif: boolean) => void;
  marquerInfosVues: (le: string) => void;
  oublierCanal: (canalId: string) => void;
  vider: () => void;
}

const CLE_INFOS_VUES = 'monumia.reseau.infosVuesLe';

function lireInfosVues(): string {
  try {
    return localStorage.getItem(CLE_INFOS_VUES) ?? '';
  } catch {
    return '';
  }
}

/** Ce que compte la pastille de l'onglet : les non-lus, hors canaux en silencieux. */
function compterNonLus(resume: ResumeReseau): number {
  return resume.canaux.reduce((n, c) => n + (c.silencieux ? 0 : (c.nonLus ?? 0)), 0);
}

const VIDE = {
  charge: false,
  moi: null,
  audiences: [],
  nomPropose: '',
  lieux: [],
  membres: [],
  parId: {},
  resume: null,
  canaux: {},
  nonLusOnglet: 0,
};

export const useReseauStore = create<ReseauState>()((set) => ({
  ...VIDE,
  infosVuesLe: lireInfosVues(),

  setMoi: ({ moi, audiences, nomPropose, lieux }) =>
    set((etat) => ({
      charge: true,
      moi,
      audiences,
      nomPropose: nomPropose ?? etat.nomPropose,
      lieux: lieux ?? etat.lieux,
    })),

  setMembres: (membres) =>
    set({ membres, parId: Object.fromEntries(membres.map((m) => [m.userId, m])) }),

  setResume: (resume) => set({ resume, nonLusOnglet: compterNonLus(resume) }),

  setNonLusOnglet: (nombre) => set({ nonLusOnglet: nombre }),

  setMaCarte: (moi) =>
    set((etat) => {
      // L'annuaire me contient aussi : mes messages et mes mentions y lisent ma photo.
      const membres = etat.membres.map((m) => (m.userId === moi.userId ? { ...m, ...moi } : m));
      return { moi, membres, parId: Object.fromEntries(membres.map((m) => [m.userId, m])) };
    }),

  marquerInfosVues: (le) => {
    try {
      localStorage.setItem(CLE_INFOS_VUES, le);
    } catch {
      /* stockage indisponible : la pastille reviendra au prochain chargement */
    }
    set({ infosVuesLe: le });
  },

  setCanal: (ouvert) =>
    set((etat) => {
      // Ouvrir un canal le marque lu côté serveur : les pastilles suivent tout de suite.
      const resume = etat.resume && {
        ...etat.resume,
        canaux: etat.resume.canaux.map((c) => (c.id === ouvert.canal.id ? { ...c, nonLus: 0 } : c)),
      };
      return {
        canaux: { ...etat.canaux, [ouvert.canal.id]: ouvert },
        resume,
        nonLusOnglet: resume ? compterNonLus(resume) : etat.nonLusOnglet,
      };
    }),

  setSilencieux: (canalId, actif) =>
    set((etat) => {
      const ouvert = etat.canaux[canalId];
      const resume = etat.resume && {
        ...etat.resume,
        canaux: etat.resume.canaux.map((c) => (c.id === canalId ? { ...c, silencieux: actif } : c)),
      };
      return {
        canaux: ouvert
          ? { ...etat.canaux, [canalId]: { ...ouvert, canal: { ...ouvert.canal, silencieux: actif } } }
          : etat.canaux,
        resume,
        nonLusOnglet: resume ? compterNonLus(resume) : etat.nonLusOnglet,
      };
    }),

  oublierCanal: (canalId) =>
    set((etat) => {
      const reste = { ...etat.canaux };
      delete reste[canalId];
      return { canaux: reste };
    }),

  vider: () => set({ ...VIDE }),
}));
