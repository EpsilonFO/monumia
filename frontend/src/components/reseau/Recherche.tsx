import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MessageReseau } from '@/types';
import { chercherMembres } from '@/lib/reseau';
import { reseauService } from '@/services/reseau.service';
import { useReseauStore } from '@/stores/useReseauStore';
import { useReseauUi } from './contexte';
import { AvatarMembre } from './elements';
import { EnTete } from './EnTete';
import { useGestes } from './gestes';
import { useLibelles } from './libelles';
import { CorpsMessage } from './MessageLigne';

/**
 * Les résultats de la recherche globale : les membres (trouvés sur place, dans
 * l'annuaire) et les messages des canaux où l'on se trouve (cherchés par le
 * serveur, qui ne rend jamais ceux d'un groupe où l'on n'est pas).
 */
export function Recherche({ q }: { q: string }) {
  const { t } = useTranslation('reseau');
  const { setRecherche } = useReseauUi();
  const libelles = useLibelles();
  const { versProfil, versCanal } = useGestes();
  const moi = useReseauStore((s) => s.moi);
  const membres = useReseauStore((s) => s.membres);
  const resume = useReseauStore((s) => s.resume);
  const [trouves, setTrouves] = useState<{ q: string; messages: MessageReseau[] }>({ q: '', messages: [] });

  useEffect(() => {
    let annule = false;
    // On attend la fin de la frappe avant d'interroger le serveur.
    const minuterie = window.setTimeout(() => {
      reseauService
        .rechercher(q)
        .then((messages) => !annule && setTrouves({ q, messages }))
        .catch(() => !annule && setTrouves({ q, messages: [] }));
    }, 250);
    return () => {
      annule = true;
      window.clearTimeout(minuterie);
    };
  }, [q]);

  const personnes = useMemo(
    () => chercherMembres(membres, q).filter((m) => m.userId !== moi?.userId),
    [membres, moi, q],
  );
  const noms = useMemo(() => membres.map((m) => m.nom), [membres]);
  const messages = trouves.q === q ? trouves.messages : [];
  const canal = (id: string) => resume?.canaux.find((c) => c.id === id);

  return (
    <>
      <EnTete titre={t('recherche.titre')} />
      <div className="rz-feed">
        <div className="rz-intro">
          <h2>{t('recherche.resultats', { q })}</h2>
          <p>
            {t('recherche.nbMembres', { count: personnes.length })} · {t('recherche.nbMessages', { count: messages.length })}
          </p>
        </div>
        {personnes.map((m) => (
          <button
            key={m.userId}
            className="rz-msg"
            type="button"
            style={{ width: '100%', textAlign: 'left' }}
            onClick={() => {
              setRecherche('');
              versProfil(m.userId);
            }}
          >
            <AvatarMembre id={m.userId} />
            <div style={{ minWidth: 0 }}>
              <div className="rz-msg-h">
                <b className="rz-who">{m.nom}</b>
                <span className="rz-lieu">{[m.lieu, libelles.distance(m)].filter(Boolean).join(' · ')}</span>
              </div>
              <p className="rz-body">{m.apportePhrase}</p>
            </div>
          </button>
        ))}
        {messages.map((m) => {
          const c = canal(m.canalId);
          return (
            <button
              key={m.id}
              className="rz-msg"
              type="button"
              style={{ width: '100%', textAlign: 'left' }}
              onClick={() => {
                setRecherche('');
                versCanal(m.canalId, m.parentId ? { fil: m.parentId } : undefined);
              }}
            >
              <AvatarMembre id={m.auteurId} />
              <div style={{ minWidth: 0 }}>
                <div className="rz-msg-h">
                  <b className="rz-who">{libelles.nomMembre(m.auteurId)}</b>
                  <span className="rz-lieu">
                    {c ? (c.genre === 'direct' ? t('recherche.direct') : libelles.nomCanal(c)) : ''}
                  </span>
                  <span className="rz-time">{libelles.jourCourt(m.creeLe)}</span>
                </div>
                <CorpsMessage texte={m.texte} noms={noms} cartes={false} />
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
}
