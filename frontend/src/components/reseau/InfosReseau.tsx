import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ROUTES } from '@/constants/routes';
import type { InfoReseau } from '@/types';
import { GENRES_INFO, prenomDe, taillePerimetre, type GenreInfo } from '@/lib/reseau';
import { reseauService } from '@/services/reseau.service';
import { useReseauStore } from '@/stores/useReseauStore';
import { useReseauUi } from './contexte';
import { AvatarAvecCarte } from './CarteMention';
import { EnTete } from './EnTete';
import { Fenetre } from './Fenetre';
import { useGestes } from './gestes';
import { Icone } from './Icone';
import { useLibelles } from './libelles';

/** La couleur de l'étiquette de chaque genre d'info. */
const TEINTES: Record<GenreInfo, CSSProperties> = {
  aide: { color: 'var(--rz-accent-ink)', background: 'var(--rz-accent-soft)' },
  contact: { color: 'var(--rz-green)', background: 'var(--rz-green-soft)' },
  alerte: { color: 'var(--destructive)', background: 'var(--destructive-muted)' },
  evenement: { color: '#6b3fa0', background: '#f1eafb' },
  retour: { color: 'var(--rz-orange-ink)', background: 'var(--rz-orange-soft)' },
};

function CarteInfo({ info, onRecu }: { info: InfoReseau; onRecu: () => void }) {
  const { t } = useTranslation('reseau');
  const libelles = useLibelles();
  const { direBonjour } = useGestes();
  const moi = useReseauStore((s) => s.moi);
  const auteur = useReseauStore((s) => s.parId[info.auteurId]);
  const aMoi = info.auteurId === moi?.userId;
  const recu = Boolean(moi && info.recus.includes(moi.userId));
  return (
    <article className="rz-info">
      <div className="rz-info-h">
        <AvatarAvecCarte id={info.auteurId} />
        <div style={{ minWidth: 0 }}>
          <Link className="rz-who" to={ROUTES.RESEAU_MEMBRE(info.auteurId)}>
            {libelles.nomMembre(info.auteurId)}
          </Link>{' '}
          <span className="rz-lieu">{auteur?.lieu ?? (aMoi ? moi?.lieu : '')}</span>
          <div className="rz-info-tags">
            <span className="rz-ityp" style={TEINTES[info.genre]}>
              {t(`genresInfo.${info.genre}`)}
            </span>
            <span className="rz-pill">
              <Icone nom="membres" />
              {libelles.audience(info.audience)}
            </span>
            <span className="rz-time">{libelles.jourCourt(info.creeLe)}</span>
          </div>
        </div>
      </div>
      <p className="rz-body">{info.texte}</p>
      <div className="rz-info-f">
        <button className={`rz-btn rz-sm ${recu ? 'rz-b-ok' : 'rz-b-line'}`} type="button" onClick={onRecu}>
          <Icone nom="coche" />
          {t(recu ? 'infos.recu' : 'infos.marquerRecu', { count: info.recus.length })}
        </button>
        {!aMoi && (
          <button className="rz-btn rz-b-line rz-sm" type="button" onClick={() => void direBonjour(info.auteurId)}>
            <Icone nom="bulle" />
            {t('infos.repondre')}
          </button>
        )}
      </div>
    </article>
  );
}

/**
 * « Infos du réseau » : ce que les membres font remonter (une aide qui ouvre,
 * un bon artisan, une alerte), adressé à tout le réseau ou à un périmètre.
 */
export function InfosReseau() {
  const { t } = useTranslation('reseau');
  const libelles = useLibelles();
  const { erreur } = useGestes();
  const ui = useReseauUi();
  // Chaque arrivée relit la liste, y compris celle qui suit « Partager une info ».
  const { key: arrivee } = useLocation();
  const moi = useReseauStore((s) => s.moi);
  const audiences = useReseauStore((s) => s.audiences);
  const [liste, setListe] = useState<InfoReseau[] | null>(null);
  const [filtre, setFiltre] = useState<string | null>(null);

  useEffect(() => {
    let annule = false;
    reseauService
      .infos()
      .then((infos) => {
        if (annule) return;
        setListe(infos);
        // La page est vue : la pastille de la barre s'éteint jusqu'à la prochaine info.
        const store = useReseauStore.getState();
        store.marquerInfosVues(infos[0]?.creeLe ?? store.resume?.derniereInfoLe ?? new Date().toISOString());
      })
      .catch(() => !annule && setListe([]));
    return () => {
      annule = true;
    };
  }, [arrivee]);

  async function basculerRecu(info: InfoReseau) {
    if (!moi) return;
    try {
      const { recu } = await reseauService.basculerRecu(info.id);
      setListe((infos) =>
        (infos ?? []).map((x) =>
          x.id === info.id
            ? { ...x, recus: recu ? [...x.recus, moi.userId] : x.recus.filter((id) => id !== moi.userId) }
            : x,
        ),
      );
      if (recu && info.auteurId !== moi.userId) {
        toast(t('infos.recuMerci', { prenom: prenomDe(libelles.nomMembre(info.auteurId)) }));
      }
      void reseauService.chargerResume().catch(() => undefined);
    } catch (e) {
      erreur(e);
    }
  }

  const visibles = (liste ?? []).filter((x) => !filtre || x.audience === filtre);

  return (
    <>
      <EnTete
        titre={
          <>
            <Icone nom="megaphone" />
            {t('nav.infos')}
          </>
        }
        sousTitre={t('infos.sousTitre')}
      />
      <div className="rz-feed rz-page-v">
        <div className="rz-page">
          <div className="rz-ref-hero">
            <div>
              <h2>{t('nav.infos')}</h2>
              <p>{t('infos.accroche')}</p>
            </div>
            <button className="rz-btn rz-b-or" type="button" onClick={ui.ouvrirPartage}>
              <Icone nom="megaphone" />
              {t('entete.partager')}
            </button>
          </div>
          <div className="rz-atabs">
            <button className="rz-dchip" type="button" aria-pressed={!filtre} onClick={() => setFiltre(null)}>
              {t('infos.tout')}
            </button>
            {audiences.map((cle) => (
              <button
                key={cle}
                className="rz-dchip"
                type="button"
                aria-pressed={filtre === cle}
                onClick={() => setFiltre(cle)}
              >
                {libelles.audience(cle)}
              </button>
            ))}
          </div>
          <div className="rz-infos">
            {visibles.map((info) => (
              <CarteInfo key={info.id} info={info} onRecu={() => void basculerRecu(info)} />
            ))}
            {liste && visibles.length === 0 && <p style={{ color: 'var(--rz-mute)' }}>{t('infos.vide')}</p>}
          </div>
        </div>
      </div>
    </>
  );
}

/** « Partager une info » : son genre, son texte, et qui doit la recevoir. */
export function PartagerInfoDialog({ ouverte, onFermer }: { ouverte: boolean; onFermer: () => void }) {
  const { t } = useTranslation('reseau');
  const navigate = useNavigate();
  const libelles = useLibelles();
  const { apresGains, erreur } = useGestes();
  const audiences = useReseauStore((s) => s.audiences);
  const membres = useReseauStore((s) => s.membres);
  const [genre, setGenre] = useState<GenreInfo>('aide');
  const [texte, setTexte] = useState('');
  // Par défaut le périmètre le plus proche : le département, sinon le premier.
  const [audience, setAudience] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const choisie = audience ?? audiences.find((c) => c.startsWith('dep:')) ?? audiences[0] ?? 'nat';

  async function partager() {
    const propre = texte.trim();
    if (!propre || envoi) return;
    setEnvoi(true);
    try {
      await reseauService.partagerInfo(genre, choisie, propre);
      toast.success(
        t('infos.partagee', { count: taillePerimetre(membres, choisie), audience: libelles.audience(choisie) }),
      );
      apresGains(['info']);
      setTexte('');
      setAudience(null);
      onFermer();
      navigate(ROUTES.RESEAU_INFOS);
    } catch (e) {
      erreur(e);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <Fenetre ouverte={ouverte} onFermer={onFermer} titre={t('entete.partager')} description={t('infos.partager.texte')} large>
      <div className="rz-qq">
        <b>{t('infos.partager.genre')}</b>
        <div className="rz-chips">
          {GENRES_INFO.map((g) => (
            <button
              key={g}
              type="button"
              className="rz-chip rz-c-q"
              aria-pressed={genre === g}
              onClick={() => setGenre(g)}
            >
              {t(`genresInfo.${g}`)}
            </button>
          ))}
        </div>
      </div>
      <label className="rz-fl" style={{ marginTop: 18 }}>
        {t('infos.partager.info')}
        <textarea
          rows={3}
          value={texte}
          maxLength={2000}
          placeholder={t('infos.partager.exemple')}
          onChange={(e) => setTexte(e.target.value)}
        />
      </label>
      <div className="rz-qq">
        <b>{t('infos.partager.audience')}</b>
        <div className="rz-chips">
          {audiences.map((cle) => (
            <button
              key={cle}
              type="button"
              className="rz-chip rz-c-q"
              aria-pressed={choisie === cle}
              onClick={() => setAudience(cle)}
            >
              {libelles.audience(cle)} <small>· {taillePerimetre(membres, cle)}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="rz-row">
        <button className="rz-btn rz-b-line" type="button" onClick={onFermer}>
          {t('commun.annuler')}
        </button>
        <button className="rz-btn rz-b-or" type="button" disabled={!texte.trim() || envoi} onClick={() => void partager()}>
          <Icone nom="megaphone" />
          {t('infos.partager.action')}
        </button>
      </div>
    </Fenetre>
  );
}
