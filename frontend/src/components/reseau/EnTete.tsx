import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useReseauUi } from './contexte';
import { AvatarMembre } from './elements';
import { Icone } from './Icone';

/**
 * Le bandeau du réseau, rendu UNE fois par la page : menu, emplacements du
 * titre et des membres, recherche globale. Il ne se
 * démonte pas quand on change d'écran, sinon le champ de recherche perdrait le
 * curseur à la première lettre tapée (les résultats remplacent l'écran).
 */
export function Bandeau({
  sansRecherche,
  titreRef,
  membresRef,
}: {
  sansRecherche?: boolean;
  titreRef: (el: HTMLElement | null) => void;
  membresRef: (el: HTMLElement | null) => void;
}) {
  const { t } = useTranslation('reseau');
  const ui = useReseauUi();
  return (
    <header className="rz-top">
      <button
        className="rz-burger"
        type="button"
        aria-label={t('nav.ouvrirMenu')}
        onClick={() => ui.setNavOuverte(true)}
      >
        <Icone nom="menu" />
      </button>
      <div className="rz-ch-t" ref={titreRef} />
      <span ref={membresRef} />
      {!sansRecherche && (
        <label className="rz-search">
          <Icone nom="loupe" />
          <span className="sr-only">{t('entete.recherche')}</span>
          <input
            type="search"
            value={ui.recherche}
            onChange={(e) => ui.setRecherche(e.target.value)}
            placeholder={t('entete.recherche')}
          />
        </label>
      )}
    </header>
  );
}

/**
 * Le titre d'un écran : chaque écran le rend, et il s'affiche dans le bandeau
 * de la page (portail), avec le bouton des membres pour un canal.
 */
export function EnTete({
  titre,
  sousTitre,
  membres,
}: {
  titre: ReactNode;
  sousTitre?: string;
  membres?: { ids: string[]; total: number; onClick: () => void };
}) {
  const { t } = useTranslation('reseau');
  const { titreEl, membresEl } = useReseauUi();
  return (
    <>
      {titreEl &&
        createPortal(
          <>
            <b>{titre}</b>
            {sousTitre && <small>{sousTitre}</small>}
          </>,
          titreEl,
        )}
      {membres &&
        membresEl &&
        createPortal(
          <button className="rz-members" type="button" onClick={membres.onClick} aria-label={t('entete.membres')}>
            <span className="rz-stack">
              {membres.ids.slice(0, 3).map((id) => (
                <AvatarMembre key={id} id={id} />
              ))}
            </span>
            <span>{membres.total}</span>
          </button>,
          membresEl,
        )}
    </>
  );
}
