import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

/**
 * Une fenêtre du réseau : la modale de l'application (Radix), habillée des
 * classes `rz-`. `rz-portail` y repose les variables de couleur, puisque la
 * modale est rendue dans <body>, hors de l'arbre `.rz`.
 */
export function Fenetre({
  ouverte,
  onFermer,
  titre,
  description,
  large,
  children,
}: {
  ouverte: boolean;
  onFermer: () => void;
  titre: string;
  description?: string;
  large?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog open={ouverte} onOpenChange={(etat) => !etat && onFermer()}>
      <DialogContent
        className={`rz-portail block max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[18px] bg-[var(--card)] ${
          large ? 'sm:max-w-[640px]' : 'sm:max-w-[520px]'
        }`}
      >
        <DialogTitle className="rz-dlg-t">{titre}</DialogTitle>
        {description ? (
          <DialogDescription className="rz-dlg-d">{description}</DialogDescription>
        ) : (
          <DialogDescription className="sr-only">{titre}</DialogDescription>
        )}
        {children}
      </DialogContent>
    </Dialog>
  );
}
