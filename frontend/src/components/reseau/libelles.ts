import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { CanalReseau, CarteMembre } from '@/types';
import { localeIntl } from '@/i18n/format';
import { distanceKm, lireAudience, quelJour, type GenreLieu } from '@/lib/reseau';
import { useReseauStore } from '@/stores/useReseauStore';

type TypeDeLieu = Exclude<GenreLieu, 'autre'>;

/**
 * Les libellés qui demandent à la fois la langue et l'annuaire : nom d'un canal
 * ou d'un périmètre, distance jusqu'à un membre, date d'un message.
 *
 * Les discussions (national, région, département, type de lieu) sont créées par
 * le serveur avec un nom français ; on les renomme ici d'après leur clé, sauf
 * les noms propres (région, département) qu'on garde tels quels.
 */
export function useLibelles() {
  const { t } = useTranslation('reseau');
  const moi = useReseauStore((s) => s.moi);
  const membres = useReseauStore((s) => s.membres);
  const parId = useReseauStore((s) => s.parId);
  const resume = useReseauStore((s) => s.resume);

  return useMemo(() => {
    const locale = localeIntl();

    /** Nom d'un périmètre (`nat`, `reg:84`, `dep:43`, `type:chateau`, `statut:public`). */
    function audience(cle: string): string {
      const { famille, valeur } = lireAudience(cle);
      if (famille === 'nat') return t('canaux.nat');
      if (famille === 'statut') return t('canaux.public');
      if (famille === 'type') return t(`canaux.type.${valeur as TypeDeLieu}`, { defaultValue: valeur });
      const canal = resume?.canaux.find((c) => c.cle === cle);
      if (canal) return canal.nom;
      const cartes = moi ? [moi, ...membres] : membres;
      if (famille === 'reg') return cartes.find((m) => m.regionCode === valeur)?.region || valeur;
      return cartes.find((m) => m.departementNum === valeur)?.departement || valeur;
    }

    function nomCanal(canal: Pick<CanalReseau, 'genre' | 'cle' | 'nom' | 'autreId'>): string {
      if (canal.genre === 'direct') {
        return (canal.autreId && parId[canal.autreId]?.nom) || t('canaux.membreParti');
      }
      if (canal.genre === 'discussion' && canal.cle) {
        const { famille } = lireAudience(canal.cle);
        return famille === 'reg' || famille === 'dep' ? canal.nom : audience(canal.cle);
      }
      return canal.nom;
    }

    function descriptionCanal(canal: Pick<CanalReseau, 'genre' | 'cle' | 'description'>): string {
      if (canal.genre === 'discussion' && canal.cle) {
        return t(`canaux.description.${lireAudience(canal.cle).famille}`);
      }
      return canal.description;
    }

    /** « tout près », « à 12 km », ou '' si l'un des deux n'a pas de point. */
    function distance(membre: Pick<CarteMembre, 'latitude' | 'longitude'>): string {
      if (!moi) return '';
      const km = distanceKm(moi, membre);
      if (km == null) return '';
      return km < 2 ? t('commun.toutPres') : t('commun.aKm', { km });
    }

    /** « Polignac, Haute-Loire ». */
    function commune(membre: Pick<CarteMembre, 'commune' | 'departement'>): string {
      return [membre.commune, membre.departement].filter(Boolean).join(', ');
    }

    function heure(iso: string): string {
      return new Date(iso).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
    }

    function jour(iso: string): string {
      const quel = quelJour(iso);
      if (quel === 'aujourdhui') return t('commun.aujourdhui');
      if (quel === 'hier') return t('commun.hier');
      const date = new Date(iso);
      const memeAnnee = date.getFullYear() === new Date().getFullYear();
      return date.toLocaleDateString(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        ...(memeAnnee ? {} : { year: 'numeric' }),
      });
    }

    /** Date courte pour une liste (« Hier », « 3 déc. »). */
    function jourCourt(iso: string): string {
      const quel = quelJour(iso);
      if (quel === 'aujourdhui') return t('commun.aujourdhui');
      if (quel === 'hier') return t('commun.hier');
      return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
    }

    function nomMembre(id: string | null): string {
      if (!id) return t('commun.equipe');
      if (moi && moi.userId === id) return moi.nom;
      return parId[id]?.nom ?? t('canaux.membreParti');
    }

    /** Le rang au classement, écrit : « 1ᵉʳ », « 4ᵉ ». */
    function rang(n: number): string {
      return n === 1 ? t('commun.premier') : t('commun.rang', { rang: n });
    }

    return { audience, nomCanal, descriptionCanal, distance, commune, heure, jour, jourCourt, nomMembre, rang };
  }, [t, moi, membres, parId, resume]);
}
