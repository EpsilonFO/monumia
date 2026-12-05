import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useReseauStore } from '@/stores/useReseauStore';
import { AvatarMembre } from './elements';
import { useGestes } from './gestes';
import { useLibelles } from './libelles';

/**
 * Une mention « @Nom » dans un message : un clic ouvre la carte du membre, sans
 * quitter la conversation. La carte sort de l'arbre `.rz` (portail Radix), d'où
 * la classe `rz-portail` qui lui rend les couleurs du réseau.
 */
export function Mention({ texte }: { texte: string }) {
  const { t } = useTranslation('reseau');
  const libelles = useLibelles();
  const { versProfil, ecrireA } = useGestes();
  const nom = texte.slice(1);
  const moi = useReseauStore((s) => s.moi);
  const membre = useReseauStore((s) => s.membres.find((m) => m.nom === nom));
  const carte = moi && moi.nom === nom ? moi : membre;
  const [ouverte, setOuverte] = useState(false);

  // Un homonyme parti du réseau, ou l'annuaire pas encore relu : le nom seul.
  if (!carte) return <span className="rz-at">{texte}</span>;

  const estMoi = carte.userId === moi?.userId;
  const ou = [libelles.commune(carte), estMoi ? '' : libelles.distance(carte)].filter(Boolean).join(' · ');
  const aller = (geste: () => void) => {
    setOuverte(false);
    geste();
  };

  return (
    <Popover open={ouverte} onOpenChange={setOuverte}>
      <PopoverTrigger asChild>
        <button type="button" className="rz-at">
          {texte}
        </button>
      </PopoverTrigger>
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
