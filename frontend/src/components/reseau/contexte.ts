import { createContext, useContext } from 'react';

/**
 * Ce que le panneau de droite montre : un fil de réponses, ou une liste de
 * membres (ceux d'un canal, les relations de quelqu'un).
 */
export type Panneau =
  | { genre: 'fil'; canalId: string; messageId: string }
  | { genre: 'membres'; titre: string; ids: string[]; enPlus: number; canalId?: string };

/**
 * L'état d'interface partagé par les écrans du réseau : il ne vit que le temps
 * de la page, d'où un contexte plutôt qu'une entrée de `useReseauStore`.
 */
export interface ReseauUi {
  panneau: Panneau | null;
  ouvrirPanneau: (panneau: Panneau) => void;
  fermerPanneau: () => void;
  navOuverte: boolean;
  setNavOuverte: (ouverte: boolean) => void;
  recherche: string;
  setRecherche: (q: string) => void;
  ouvrirGroupes: () => void;
  ouvrirPartage: () => void;
  /** Ouvre « Inviter des membres » pour un groupe. */
  ouvrirInvitation: (canalId: string) => void;
  /** Emplacements du bandeau où chaque écran pose son titre (cf. `EnTete`). */
  titreEl: HTMLElement | null;
  membresEl: HTMLElement | null;
}

export const ReseauUiContext = createContext<ReseauUi | null>(null);

export function useReseauUi(): ReseauUi {
  const ui = useContext(ReseauUiContext);
  if (!ui) throw new Error('useReseauUi hors de ReseauPage');
  return ui;
}

/**
 * Ce qu'on transmet à un canal en y arrivant (state de navigation) : un message
 * à préremplir, la bascule « Demande d'aide », un fil à ouvrir.
 */
export interface ArriveeCanal {
  brouillon?: string;
  demandeAide?: boolean;
  fil?: string;
}

/** Idem pour sa propre page de profil : ouvrir d'emblée le parcours du lieu. */
export interface ArriveeProfil {
  parcours?: boolean;
}
