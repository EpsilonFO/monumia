import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { CarteMembre } from '@/types';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useReseauStore } from '@/stores/useReseauStore';
import { AvatarMembre } from './elements';
import { useGestes } from './gestes';
import { useLibelles } from './libelles';

/**
 * La carte d'un membre, ouverte sur place en cliquant `children` (sa mention
 * dans un message, sa photo) : de quoi savoir à qui on a affaire sans quitter
 * la conversation. Elle sort de l'arbre `.rz` (portail Radix), d'où la classe
 * `rz-portail` qui lui rend les couleurs du réseau.
 */
function CarteDeMembre({ carte, children }: { carte: CarteMembre; children: ReactElement }) {
  const { t } = useTranslation('reseau');
  const libelles = useLibelles();
  const { versProfil, ecrireA } = useGestes();
  const moi = useReseauStore((s) => s.moi);
  const [ouverte, setOuverte] = useState(false);

  const estMoi = carte.userId === moi?.userId;
  const ou = [libelles.commune(carte), estMoi ? '' : libelles.distance(carte)].filter(Boolean).join(' · ');
  const aller = (geste: () => void) => {
    setOuverte(false);
    geste();
  };

  return (
    <Popover open={ouverte} onOpenChange={setOuverte}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="start" className="rz-portail rz-mcard w-[300px] max-w-[calc(100vw-24px)] p-0">
        <div className="rz-mc-h">
          <AvatarMembre id={carte.userId} />
          <div style={{ minWidth: 0 }}>
            <b>{carte.nom}</b>
            <span>{carte.lieu}</span>
            {ou && <small>{ou}</small>}
          </div>
        </div>
        {carte.apporte.length > 0 && (
          <div className="rz-mc-s">
            <small>{t('profil.apporte')}</small>
            <div>
              {carte.apporte.slice(0, 4).map((d) => (
                <span key={d} className="rz-tg rz-tr">
                  {t(`domainesCourts.${d}`)}
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="rz-mc-f">
          <button className="rz-btn rz-b-line rz-sm" type="button" onClick={() => aller(() => versProfil(carte.userId))}>
            {t('commun.voirProfil')}
          </button>
          {!estMoi && (
            <button className="rz-btn rz-b-acc rz-sm" type="button" onClick={() => aller(() => void ecrireA(carte.userId))}>
              {t('commun.ecrire')}
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Une mention « @Nom » dans un message : un clic ouvre la carte du membre. */
export function Mention({ texte }: { texte: string }) {
  const nom = texte.slice(1);
  const moi = useReseauStore((s) => s.moi);
  const membre = useReseauStore((s) => s.membres.find((m) => m.nom === nom));
  const carte = moi && moi.nom === nom ? moi : membre;

  // Un homonyme parti du réseau, ou l'annuaire pas encore relu : le nom seul.
  if (!carte) return <span className="rz-at">{texte}</span>;

  return (
    <CarteDeMembre carte={carte}>
      <button type="button" className={carte.userId === moi?.userId ? 'rz-at rz-moi' : 'rz-at'}>
        {texte}
      </button>
    </CarteDeMembre>
  );
}

/**
 * La photo d'un membre, qui ouvre sa carte au clic. À poser là où la photo
 * tient seule (auteur d'un message, d'une info, d'une recommandation) ; dans
 * une ligne qui est déjà un lien ou un bouton, garder `AvatarMembre`. L'équipe
 * Monumia (`id` nul) et un membre parti n'ont pas de carte : la photo seule.
 */
export function AvatarAvecCarte({ id, className }: { id: string | null; className?: string }) {
  const { t } = useTranslation('reseau');
  const moi = useReseauStore((s) => s.moi);
  const membre = useReseauStore((s) => (id ? s.parId[id] : undefined));
  const carte = membre ?? (moi && moi.userId === id ? moi : undefined);

  if (!carte) return <AvatarMembre id={id} className={className} />;

  return (
    <CarteDeMembre carte={carte}>
      <button type="button" className="rz-av-b" aria-label={t('commun.voirCarte', { nom: carte.nom })}>
        <AvatarMembre id={id} className={className} />
      </button>
    </CarteDeMembre>
  );
}
