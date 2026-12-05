import type {
  CanalOuvert, CanalReseau, CarteMembre, EtatAdhesion, ImageProfil, InfoReseau, LieuPropose, MaCarte,
  MessageReseau, PourVousReseau, ProfilReseau, ResumeReseau, RoleGroupe, SaisieCarte,
} from '@/types';
import type { Domaine, Gain, GenreInfo } from '@/lib/reseau';
import { authFetch, handleResponse } from '@/lib/auth-fetch';
import { ApiError } from '@/lib/api-error';
import { uploadToStorage } from '@/lib/storage-upload';
import { useReseauStore } from '@/stores/useReseauStore';

const BASE = `${import.meta.env.VITE_API_URL ?? 'http://localhost:8000'}/reseau`;

async function lire<T>(chemin: string): Promise<T> {
  return handleResponse<T>(await authFetch(`${BASE}${chemin}`));
}

async function ecrire<T = void>(methode: string, chemin: string, corps?: unknown): Promise<T> {
  const res = await authFetch(`${BASE}${chemin}`, {
    method: methode,
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
  if (res.status === 204) return undefined as T;
  return handleResponse<T>(res);
}

interface ReponseMoi {
  profil: MaCarte | null;
  audiences: string[];
  nomPropose?: string;
  lieux?: LieuPropose[];
}

/** Le serveur répond 403 `hors_reseau` à qui n'a pas encore rempli sa carte. */
export function estHorsReseau(erreur: unknown): boolean {
  if (!(erreur instanceof ApiError) || erreur.status !== 403) return false;
  const detail = erreur.detail as { code?: string } | undefined;
  return detail?.code === 'hors_reseau';
}

/**
 * Les appels de Monumia Réseau. Le serveur répond déjà en camelCase (c'est lui
 * qui construit les vues) ; seuls les corps de requête sont convertis ici.
 *
 * Les lectures qui alimentent plusieurs écrans (ma carte, l'annuaire, la barre
 * latérale, un canal ouvert) rangent leur résultat dans `useReseauStore`.
 */
export const reseauService = {
  async chargerMoi(): Promise<MaCarte | null> {
    const r = await lire<ReponseMoi>('/moi');
    useReseauStore.getState().setMoi({
      moi: r.profil,
      audiences: r.audiences,
      nomPropose: r.nomPropose,
      lieux: r.lieux,
    });
    return r.profil;
  },

  async enregistrerMoi(saisie: SaisieCarte): Promise<MaCarte> {
    const r = await ecrire<{ profil: MaCarte; audiences: string[] }>('PUT', '/moi', {
      nom: saisie.nom,
      lieu: saisie.lieu,
      monument_id: saisie.monumentId,
      code_insee: saisie.codeInsee,
      genre_lieu: saisie.genreLieu,
      protection: saisie.protection,
      statut: saisie.statut,
      bio: saisie.bio,
      site: saisie.site,
      cherche: saisie.cherche,
      apporte: saisie.apporte,
      cherche_phrase: saisie.cherchePhrase,
      apporte_phrase: saisie.apportePhrase,
      epoque: saisie.epoque,
      travaux: saisie.travaux,
      aides: saisie.aides,
      ouverture: saisie.ouverture,
      prochain_chantier: saisie.prochainChantier,
      parcours_fait: saisie.parcoursFait,
      autres_lieux: saisie.autresLieux.map((l) => ({ monument_id: l.monumentId, lieu: l.lieu })),
    });
    useReseauStore.getState().setMoi({ moi: r.profil, audiences: r.audiences });
    return r.profil;
  },

  /**
   * Pose ma photo de profil ou ma bannière : le fichier part au stockage sous
   * mon dossier (comme une photo de monument), le serveur n'en garde que le
   * chemin et rend ma carte avec son lien signé.
   */
  async reglerImage(image: ImageProfil, fichier: File, userId: string): Promise<MaCarte> {
    const chemin = await uploadToStorage(fichier, userId);
    const r = await ecrire<{ profil: MaCarte }>('PUT', `/moi/images/${image}`, { chemin });
    useReseauStore.getState().setMaCarte(r.profil);
    return r.profil;
  },

  async retirerImage(image: ImageProfil): Promise<MaCarte> {
    const r = await ecrire<{ profil: MaCarte }>('DELETE', `/moi/images/${image}`);
    useReseauStore.getState().setMaCarte(r.profil);
    return r.profil;
  },

  /** Mes messages non lus, pour la pastille de l'onglet « Réseau » (0 hors du réseau). */
  async nonLus(): Promise<number> {
    return (await lire<{ nonLus: number }>('/non-lus')).nonLus;
  },

  async chargerMembres(): Promise<CarteMembre[]> {
    const membres = await lire<CarteMembre[]>('/membres');
    useReseauStore.getState().setMembres(membres);
    return membres;
  },

  async chargerResume(): Promise<ResumeReseau> {
    const resume = await lire<ResumeReseau>('/resume');
    useReseauStore.getState().setResume(resume);
    return resume;
  },

  /** Tout ce dont l'espace a besoin une fois entré : annuaire et barre latérale. */
  async rafraichir(): Promise<void> {
    await Promise.all([reseauService.chargerMembres(), reseauService.chargerResume()]);
  },

  profil: (userId: string) => lire<ProfilReseau>(`/membres/${userId}`),
  pourVous: () => lire<PourVousReseau>('/pour-vous'),
  rechercher: (q: string) => lire<MessageReseau[]>(`/recherche?q=${encodeURIComponent(q)}`),

  // --- Canaux ---

  async ouvrirCanal(canalId: string): Promise<CanalOuvert> {
    const ouvert = await lire<CanalOuvert>(`/canaux/${canalId}`);
    useReseauStore.getState().setCanal(ouvert);
    return ouvert;
  },

  groupes: () => lire<CanalReseau[]>('/groupes'),
  creerGroupe: (nom: string, description: string, prive: boolean) =>
    ecrire<CanalReseau>('POST', '/groupes', { nom, description, prive }),
  rejoindre: (canalId: string) =>
    ecrire<{ etat: 'membre' | 'demande' }>('POST', `/canaux/${canalId}/rejoindre`),
  inviterAuGroupe: (canalId: string, userId: string) =>
    ecrire<{ etat: EtatAdhesion }>('POST', `/canaux/${canalId}/invitations`, { user_id: userId }),
  retirerDuGroupe: (canalId: string, userId: string) =>
    ecrire('DELETE', `/canaux/${canalId}/membres/${userId}`),
  reglerRoleGroupe: (canalId: string, userId: string, role: RoleGroupe) =>
    ecrire('PUT', `/canaux/${canalId}/membres/${userId}/role`, { role }),
  reglerSilencieux: (canalId: string, actif: boolean) =>
    ecrire('PUT', `/canaux/${canalId}/silencieux`, { actif }),
  quitter: (canalId: string) => ecrire('DELETE', `/canaux/${canalId}/adhesion`),
  accepterAdhesion: (canalId: string, userId: string) =>
    ecrire('POST', `/canaux/${canalId}/demandes/${userId}`),
  refuserAdhesion: (canalId: string, userId: string) =>
    ecrire('DELETE', `/canaux/${canalId}/demandes/${userId}`),

  async ouvrirDirect(userId: string, accepte = false): Promise<string> {
    const r = await ecrire<{ canalId: string }>('POST', `/membres/${userId}/direct`, { accepte });
    return r.canalId;
  },

  // --- Messages ---

  poster: (canalId: string, texte: string, options: { demandeAide?: boolean; parentId?: string } = {}) =>
    ecrire<{ message: MessageReseau; gains: Gain[] }>('POST', `/canaux/${canalId}/messages`, {
      texte,
      demande_aide: Boolean(options.demandeAide),
      parent_id: options.parentId ?? null,
    }),
  reagir: (messageId: string, emoji: string) =>
    ecrire<{ posee: boolean }>('POST', `/messages/${messageId}/reactions`, { emoji }),
  remercier: (messageId: string, note: number) =>
    ecrire('POST', `/messages/${messageId}/merci`, { note }),
  supprimerMessage: (messageId: string) => ecrire('DELETE', `/messages/${messageId}`),

  // --- Infos ---

  infos: () => lire<InfoReseau[]>('/infos'),
  partagerInfo: (genre: GenreInfo, audience: string, texte: string) =>
    ecrire<{ id: string }>('POST', '/infos', { genre, audience, texte }),
  basculerRecu: (infoId: string) => ecrire<{ recu: boolean }>('POST', `/infos/${infoId}/recu`),

  // --- Relations ---

  demanderRelation: (userId: string) =>
    ecrire<{ etat: ProfilReseau['maRelation'] }>('POST', `/membres/${userId}/relation`),
  accepterRelation: (userId: string) =>
    ecrire<{ etat: ProfilReseau['maRelation'] }>('POST', `/membres/${userId}/relation/accepter`),
  retirerRelation: (userId: string) => ecrire('DELETE', `/membres/${userId}/relation`),
  recommander: (userId: string, domaine: Domaine, texte: string) =>
    ecrire('POST', `/membres/${userId}/recommandation`, { domaine, texte }),
};
