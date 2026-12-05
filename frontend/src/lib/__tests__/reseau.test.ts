import { describe, expect, it } from 'vitest';
import type { CarteMembre, LieuPropose } from '@/types';
import {
  basculerAvecRien, completion, manquants, mentionne, nomDeLieuPropose, nomGenerique, parcoursConnu,
  SANS_AIDE, SANS_TRAVAUX,
} from '@/lib/reseau';

function carte(partiel: Partial<CarteMembre> = {}): CarteMembre {
  return {
    userId: 'u1',
    nom: 'Félix O.',
    lieu: 'Château de Paley',
    commune: 'Paley',
    departement: 'Seine-et-Marne',
    departementNum: '77',
    region: 'Île-de-France',
    regionCode: '11',
    latitude: null,
    longitude: null,
    genreLieu: 'chateau',
    protection: 'inscrit',
    statut: 'prive',
    bio: '',
    site: '',
    cherche: ['financement'],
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
    photoUrl: null,
    banniereUrl: null,
    points: 0,
    noteMoyenne: null,
    noteNombre: 0,
    numero: null,
    membreDepuis: null,
    ...partiel,
  };
}

function lieu(partiel: Partial<LieuPropose> = {}): LieuPropose {
  return {
    monumentId: 'm1',
    lieu: 'Château',
    codeInsee: '77353',
    commune: 'Paley',
    departement: 'Seine-et-Marne',
    protection: 'inscrit',
    statut: 'prive',
    genreLieu: 'chateau',
    epoque: '',
    parcours: { ouverture: null, travaux: [], aides: [], prochainChantier: '' },
    ...partiel,
  };
}

describe('complétion du profil', () => {
  it('atteint 100 % sans site, sans phrases libres, sans travaux ni aides', () => {
    // Le cas qui restait bloqué à 63 % : tout est répondu, mais on n'a ni site
    // ni travaux ni aide, et les deux phrases libres sont vides. Travaux et
    // aides sont facultatifs : ni leur absence ni « aucun » ne changent le compte.
    const complete = carte({
      bio: 'Un château du XVIIe.',
      epoque: 'XVIIe siècle',
      ouverture: 'non',
      prochainChantier: 'La toiture',
    });
    expect(completion({ ...complete, travaux: [SANS_TRAVAUX], aides: [SANS_AIDE] })).toBe(100);
    expect(manquants(complete)).toEqual([]);
    expect(completion(complete)).toBe(100);
  });

  it('dit ce qui manque, dans l’ordre des questions', () => {
    const c = carte({ bio: 'Présentation', ouverture: 'saison' });
    expect(manquants(c)).toEqual(['epoque', 'prochainChantier']);
    expect(completion(c)).toBe(50);
  });
});

describe('mentionne', () => {
  const noms = ['Jean V.', 'Jean V. de K.', 'Mathilde A.'];

  it('reconnaît ma mention, où qu’elle soit dans le message', () => {
    expect(mentionne('Bienvenue @Jean V. ! Deux noms à vous donner.', noms, 'Jean V.')).toBe(true);
    expect(mentionne('Merci @Mathilde A. et @Jean V.', noms, 'Jean V.')).toBe(true);
  });

  it('ne me confond ni avec un homonyme plus long, ni avec mon nom sans arobase', () => {
    expect(mentionne('Merci @Jean V. de K. pour le contact.', noms, 'Jean V.')).toBe(false);
    expect(mentionne('J’ai croisé Jean V. hier.', noms, 'Jean V.')).toBe(false);
    expect(mentionne('Merci @Mathilde A.', noms, 'Jean V.')).toBe(false);
  });

  it('me reconnaît même si l’annuaire ne me contient pas encore', () => {
    expect(mentionne('Bonjour @Jean V.', ['Mathilde A.'], 'Jean V.')).toBe(true);
    expect(mentionne('Bonjour @Jean V.', ['Mathilde A.'], '')).toBe(false);
  });
});

describe('basculerAvecRien', () => {
  it('« aucun » décoche tout le reste, et se décoche', () => {
    expect(basculerAvecRien(['toiture', 'charpente'], 'aucun', 'aucun')).toEqual(['aucun']);
    expect(basculerAvecRien(['aucun'], 'aucun', 'aucun')).toEqual([]);
  });

  it('cocher autre chose décoche « aucun »', () => {
    expect(basculerAvecRien(['aucun'], 'toiture', 'aucun')).toEqual(['toiture']);
    expect(basculerAvecRien(['toiture'], 'toiture', 'aucun')).toEqual([]);
  });
});

describe('nom d’un lieu dans le réseau', () => {
  it('reconnaît un nom sans nom propre', () => {
    expect(nomGenerique('Château')).toBe(true);
    expect(nomGenerique('Ancienne abbaye')).toBe(true);
    expect(nomGenerique('Église paroissiale')).toBe(true);
    expect(nomGenerique('Château de Paley')).toBe(false);
    expect(nomGenerique('Abbaye Saint-Martin')).toBe(false);
    expect(nomGenerique('')).toBe(false);
  });

  it('complète un nom générique de sa commune, en accordant l’article', () => {
    expect(nomDeLieuPropose('Château', 'Paley')).toBe('Château de Paley');
    expect(nomDeLieuPropose('Château', 'Amboise')).toBe('Château d’Amboise');
    expect(nomDeLieuPropose('Église', 'Le Mans')).toBe('Église du Mans');
    expect(nomDeLieuPropose('Manoir', 'Les Andelys')).toBe('Manoir des Andelys');
    expect(nomDeLieuPropose('Chapelle', 'La Rochelle')).toBe('Chapelle de La Rochelle');
    expect(nomDeLieuPropose('Château', 'L’Isle-Adam')).toBe('Château de L’Isle-Adam');
    expect(nomDeLieuPropose('Château', 'Lesparre-Médoc')).toBe('Château de Lesparre-Médoc');
    expect(nomDeLieuPropose('Abbaye (ancienne)', 'Nesle-la-Reposte')).toBe('Ancienne abbaye de Nesle-la-Reposte');
    expect(nomDeLieuPropose('Prieuré Saint-Jean (ancien)', 'Tours')).toBe('Ancien prieuré Saint-Jean');
  });

  it('laisse tel quel un nom qui se suffit, ou une fiche sans commune', () => {
    expect(nomDeLieuPropose('Château de Polignac', 'Polignac')).toBe('Château de Polignac');
    expect(nomDeLieuPropose('Château', '')).toBe('Château');
  });
});

describe('parcoursConnu', () => {
  it('ne sait rien sans lieu', () => {
    expect(parcoursConnu([])).toEqual({ valeurs: {}, connus: [] });
  });

  it('une fiche sans projet ne règle que le statut', () => {
    expect(parcoursConnu([lieu()])).toEqual({ valeurs: { statut: 'prive' }, connus: ['statut'] });
  });

  it('reprend ce que disent la fiche et les projets, et laisse le reste à poser', () => {
    const { valeurs, connus } = parcoursConnu([
      lieu({
        epoque: 'XVIIe siècle',
        parcours: { ouverture: 'ponctuel', travaux: [], aides: ['drac'], prochainChantier: 'Toiture du logis' },
      }),
    ]);
    expect(valeurs).toEqual({
      statut: 'prive',
      epoque: 'XVIIe siècle',
      ouverture: 'ponctuel',
      aides: ['drac'],
      prochainChantier: 'Toiture du logis',
    });
    // Les travaux déjà faits ne sont pas connus : la question reste posée.
    expect(connus).toEqual(['statut', 'aides', 'ouverture', 'epoque', 'prochainChantier']);
  });

  it('le premier lieu donne le statut, les travaux et les aides se cumulent', () => {
    const { valeurs } = parcoursConnu([
      lieu({ statut: 'asso', parcours: { ouverture: null, travaux: ['toiture'], aides: ['drac'], prochainChantier: '' } }),
      lieu({
        monumentId: 'm2',
        statut: 'prive',
        parcours: { ouverture: 'oui', travaux: ['maconnerie'], aides: ['drac', 'region'], prochainChantier: 'Les douves' },
      }),
    ]);
    expect(valeurs.statut).toBe('asso');
    expect(valeurs.travaux).toEqual(['toiture', 'maconnerie']);
    expect(valeurs.aides).toEqual(['drac', 'region']);
    // Le principal ne les connaît pas : on prend ceux du lieu suivant.
    expect(valeurs.ouverture).toBe('oui');
    expect(valeurs.prochainChantier).toBe('Les douves');
  });
});
