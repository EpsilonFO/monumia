import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { useReseauStore } from '@/stores/useReseauStore';

/**
 * Le petit rond de l'onglet « Réseau » : le nombre de messages non lus, hors
 * canaux mis en silencieux. Rien quand il n'y a rien à lire. Le chiffre est
 * doublé d'une phrase pour les lecteurs d'écran.
 */
export function PastilleReseau({ className }: { className?: string }) {
  const { t } = useTranslation('shell');
  const nombre = useReseauStore((s) => s.nonLusOnglet);
  if (nombre <= 0) return null;
  return (
    <span
      className={cn(
        'pointer-events-none grid h-[17px] min-w-[17px] place-items-center rounded-full bg-[var(--accent)] px-[4px] text-[10.5px] font-bold leading-none text-white ring-2 ring-[var(--card)]',
        className,
      )}
    >
      <span aria-hidden="true">{nombre > 99 ? '99+' : nombre}</span>
      <span className="sr-only">{t('navigation.reseauNonLus', { count: nombre })}</span>
    </span>
  );
}
