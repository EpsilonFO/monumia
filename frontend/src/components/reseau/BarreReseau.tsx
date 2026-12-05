import { useMemo, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LogoMonumia } from '@/components/icons';
import { ROUTES } from '@/constants/routes';
import type { CanalReseau } from '@/types';
import { distanceKm } from '@/lib/reseau';
import { useReseauStore } from '@/stores/useReseauStore';
import { useReseauUi } from './contexte';
import { AvatarMembre, PastilleCanal } from './elements';
import { Icone, type NomIcone } from './Icone';
import { useLibelles } from './libelles';

/** Rayon de « Autour de moi » dans la barre : les membres à une heure de route. */
const RAYON_KM = 60;

function Entree({
  vers,
  fin,
  avant,
  libelle,
  apres,
  nonLu,
  onClick,
}: {
  vers: string;
  fin?: boolean;
  avant: ReactNode;
  libelle: string;
  apres?: ReactNode;
  nonLu?: boolean;
  onClick: () => void;
}) {
  return (
    <NavLink
      to={vers}
      end={fin}
      onClick={onClick}
      className={({ isActive }) =>
        `rz-nav-i${isActive ? ' rz-on' : ''}${nonLu && !isActive ? ' rz-unread' : ''}`
      }
    >
      {avant}
      <span className="rz-lbl">{libelle}</span>
      {apres}
    </NavLink>
  );
}

/** La barre latérale du réseau : les trois pages, puis discussions, groupes et messages. */
export function BarreReseau() {
  const { t } = useTranslation('reseau');
  const { pathname } = useLocation();
  const ui = useReseauUi();
  const libelles = useLibelles();
  const moi = useReseauStore((s) => s.moi);
  const membres = useReseauStore((s) => s.membres);
  const resume = useReseauStore((s) => s.resume);
  const infosVuesLe = useReseauStore((s) => s.infosVuesLe);

  const fermer = () => ui.setNavOuverte(false);

  const { discussions, groupes, directs } = useMemo(() => {
    const canaux = resume?.canaux ?? [];
    const parDate = (a: CanalReseau, b: CanalReseau) =>
      (b.dernierMessageLe ?? '').localeCompare(a.dernierMessageLe ?? '');
    return {
      discussions: canaux.filter((c) => c.genre === 'discussion'),
      groupes: canaux.filter((c) => c.genre === 'groupe'),
      directs: canaux.filter((c) => c.genre === 'direct').sort(parDate),
    };
  }, [resume]);

  const pres = useMemo(() => {
    if (!moi) return 0;
    return membres.filter((m) => {
      if (m.userId === moi.userId) return false;
      const km = distanceKm(moi, m);
      return km != null && km <= RAYON_KM;
    }).length;
  }, [membres, moi]);

  if (!moi) return null;

  const pastille = (n: number | undefined, actif: boolean) =>
    n && !actif ? <span className="rz-badge">{n}</span> : null;

  const page = (vers: string, icone: NomIcone, libelle: string, apres: ReactNode, fin = false) => (
    <Entree
      vers={vers}
      fin={fin}
      avant={<Icone nom={icone} />}
      libelle={libelle}
      apres={apres}
      onClick={fermer}
    />
  );

  const canal = (c: CanalReseau, avant: ReactNode) => {
    const vers = ROUTES.RESEAU_CANAL(c.id);
    const actif = pathname === vers;
    return (
      <Entree
        key={c.id}
        vers={vers}
        avant={avant}
        libelle={libelles.nomCanal(c)}
        // En silencieux, le canal ne réclame plus rien : ni gras, ni pastille.
        nonLu={Boolean(c.nonLus) && !c.silencieux}
        apres={
          c.silencieux ? (
            <>
              <Icone nom="clocheBarree" className="rz-muet" role="img" aria-hidden={false} aria-label={t('nav.silencieux')} />
              {c.prive && <Icone nom="cadenas" className="rz-lock" />}
            </>
          ) : (
            pastille(c.nonLus, actif) ??
            (c.prive ? <Icone nom="cadenas" className="rz-lock" style={{ marginLeft: 'auto' }} /> : null)
          )
        }
        onClick={fermer}
      />
    );
  };

  const aTraiter =
    (resume?.demandesRelation ?? 0) + (resume?.demandesAdhesion ?? 0) + (resume?.invitationsGroupe ?? 0);

  return (
    <aside className="rz-side" aria-label={t('nav.aria')}>
      <div className="rz-ws">
        <span className="rz-ws-logo">
          <LogoMonumia className="h-[30px] w-[30px]" />
        </span>
        <div>
          <b>{t('marque.nom')}</b>
          <small>{t('marque.sousTitre')}</small>
        </div>
      </div>

      <nav className="rz-side-scroll">
        {page(ROUTES.RESEAU, 'etincelle', t('nav.pourVous'), pastille(aTraiter, pathname === ROUTES.RESEAU), true)}
        {page(
          ROUTES.RESEAU_INFOS,
          'megaphone',
          t('nav.infos'),
          // La pastille s'éteint une fois la page vue, jusqu'à la prochaine info.
          pastille(
            (resume?.derniereInfoLe ?? '') > infosVuesLe ? resume?.infosARecevoir : 0,
            pathname === ROUTES.RESEAU_INFOS,
          ),
        )}
        {page(
          ROUTES.RESEAU_CARTE,
          'repere',
          t('nav.carte'),
          pres > 0 ? <span className="rz-soft">{t('nav.pres', { count: pres })}</span> : null,
        )}

        <div className="rz-grp">
          <div className="rz-grp-h">{t('nav.discussions')}</div>
          {discussions.map((c) => canal(c, <PastilleCanal canal={c} />))}
        </div>

        <div className="rz-grp">
          <div className="rz-grp-h">
            {t('nav.groupes')}
            <button type="button" onClick={ui.ouvrirGroupes} aria-label={t('nav.trouverGroupe')}>
              <Icone nom="plus" />
            </button>
          </div>
          {groupes.map((c) => canal(c, <PastilleCanal canal={c} />))}
          {groupes.length === 0 && (
            <button type="button" className="rz-nav-i" onClick={ui.ouvrirGroupes}>
              <Icone nom="plus" />
              <span className="rz-lbl">{t('nav.trouverGroupe')}</span>
            </button>
          )}
        </div>

        {directs.length > 0 && (
          <div className="rz-grp">
            <div className="rz-grp-h">{t('nav.messages')}</div>
            {directs.map((c) => canal(c, <AvatarMembre id={c.autreId} className="rz-mini" />))}
          </div>
        )}
      </nav>

      <NavLink to={ROUTES.RESEAU_MEMBRE(moi.userId)} className="rz-me" onClick={fermer}>
        <AvatarMembre id={moi.userId} className="rz-mini" />
        <span style={{ minWidth: 0 }}>
          <b>{moi.nom}</b>
          <small>{t('nav.moi', { count: moi.points, lieu: moi.lieu })}</small>
        </span>
      </NavLink>
    </aside>
  );
}
