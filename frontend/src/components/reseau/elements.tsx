import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { LogoMonumia } from '@/components/icons';
import type { CanalReseau } from '@/types';
import { initiales, lireAudience, sigleCanal, teinteDe } from '@/lib/reseau';
import { useReseauStore } from '@/stores/useReseauStore';

/**
 * La fleur Monumia, pour ce qui parle au nom de la maison : l'équipe (mots de
 * bienvenue) et « Tout le réseau ». Sans tuile de couleur derrière, comme en
 * tête de la barre latérale.
 */
function Marque({ className, style }: { className: string; style?: CSSProperties }) {
  return (
    <span className={`${className} rz-marque`} style={style} aria-hidden="true">
      <LogoMonumia className="rz-marque-logo" color="var(--rz-marque, var(--rz-orange))" />
    </span>
  );
}

/**
 * L'avatar d'un membre : sa photo s'il en a posé une, sinon ses initiales sur
 * une teinte tirée de son identifiant. `id` nul désigne l'équipe Monumia
 * (messages de bienvenue).
 */
export function AvatarMembre({
  id,
  className = 'rz-av',
  style,
}: {
  id: string | null;
  className?: string;
  style?: CSSProperties;
}) {
  const membre = useReseauStore((s) => (id ? s.parId[id] : undefined));
  const moi = useReseauStore((s) => s.moi);
  const carte = membre ?? (moi && moi.userId === id ? moi : undefined);
  if (!id) return <Marque className={className} style={style} />;
  if (carte?.photoUrl) {
    return (
      <span className={className} style={style} aria-hidden="true">
        <img src={carte.photoUrl} alt="" loading="lazy" draggable={false} />
      </span>
    );
  }
  return (
    <span className={className} style={{ background: teinteDe(id), ...style }} aria-hidden="true">
      {carte ? initiales(carte.nom) : '?'}
    </span>
  );
}

/** La pastille carrée d'un canal : deux lettres sur sa couleur. */
export function PastilleCanal({
  canal,
  className = 'rz-gi',
}: {
  canal: Pick<CanalReseau, 'cle' | 'nom' | 'couleur'>;
  className?: string;
}) {
  const national = canal.cle ? lireAudience(canal.cle).famille === 'nat' : false;
  if (national) return <Marque className={className} />;
  return (
    <span className={className} style={{ background: canal.couleur }} aria-hidden="true">
      {sigleCanal(canal)}
    </span>
  );
}

/** Une note sur cinq, en étoiles pleines et vides. */
export function Etoiles({ note }: { note: number }) {
  const { t } = useTranslation('reseau');
  const style = { '--v': `${Math.round((note / 5) * 100)}%` } as CSSProperties;
  return (
    <span
      className="rz-stars"
      style={style}
      role="img"
      aria-label={t('commun.noteSur5', { note: note.toLocaleString(undefined, { maximumFractionDigits: 1 }) })}
    >
      ★★★★★
    </span>
  );
}

/** Cinq crans d'engagement dans un groupe (page de profil). */
export function Engagement({ niveau }: { niveau: number }) {
  return (
    <span className="rz-eng" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= niveau ? 'rz-on' : ''} />
      ))}
    </span>
  );
}

/** Cinq étoiles cliquables pour dire merci. */
export function Notation({
  libelle,
  onNoter,
  desactive,
}: {
  libelle: string;
  onNoter: (note: number) => void;
  desactive?: boolean;
}) {
  const { t } = useTranslation('reseau');
  return (
    <div className="rz-rate" role="group" aria-label={libelle}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={desactive}
          onClick={() => onNoter(n)}
          aria-label={t('commun.etoiles', { count: n })}
        >
          ★
        </button>
      ))}
    </div>
  );
}
