import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { MessageReseau } from '@/types';
import { auteursDuFil, decouperMentions, mentionne } from '@/lib/reseau';
import { useReseauStore } from '@/stores/useReseauStore';
import { AvatarAvecCarte, Mention } from './CarteMention';
import { AvatarMembre } from './elements';
import { Icone } from './Icone';
import { useLibelles } from './libelles';

/** Les deux réactions offertes au survol ; les autres se posent en cliquant une réaction existante. */
const REACTIONS_RAPIDES = ['👍', '🙏'] as const;

/**
 * Le texte d'un message, mentions « @Nom » mises en valeur. Une mention ouvre
 * la carte du membre, sauf `cartes={false}` : là où le message est lui-même un
 * bouton (résultats de recherche), on ne peut pas en loger un second dedans.
 */
export function CorpsMessage({
  texte,
  noms,
  cartes = true,
}: {
  texte: string;
  noms: readonly string[];
  cartes?: boolean;
}) {
  return (
    <p className="rz-body">
      {decouperMentions(texte, noms).map((segment, i) =>
        !segment.mention ? (
          segment.texte
        ) : cartes ? (
          <Mention key={i} texte={segment.texte} />
        ) : (
          <span key={i} className="rz-at">
            {segment.texte}
          </span>
        ),
      )}
    </p>
  );
}

/**
 * Un message, dans un canal (`canal`), en tête d'un fil (`tete`) ou parmi ses
 * réponses (`reponse`). « À la suite » : même auteur que le précédent, sans
 * avatar ni nom.
 */
export function MessageLigne({
  message,
  contexte,
  suite = false,
  nouveau = false,
  noms,
  onProfil,
  onFil,
  onReagir,
  onSupprimer,
  pied,
}: {
  message: MessageReseau;
  contexte: 'canal' | 'tete' | 'reponse';
  suite?: boolean;
  nouveau?: boolean;
  noms: readonly string[];
  onProfil: (userId: string | null) => void;
  onFil?: () => void;
  onReagir: (emoji: string) => void;
  onSupprimer?: () => void;
  /** Sous le message : « Dire merci » sur une réponse à sa propre demande. */
  pied?: ReactNode;
}) {
  const { t } = useTranslation('reseau');
  const libelles = useLibelles();
  const moi = useReseauStore((s) => s.moi);
  const auteur = useReseauStore((s) => (message.auteurId ? s.parId[message.auteurId] : undefined));
  const carte = auteur ?? (moi && moi.userId === message.auteurId ? moi : undefined);

  const reactions = Object.entries(message.reactions).filter(([, qui]) => qui.length > 0);
  const reponses = message.reponses ?? [];
  const prevenus = message.demandeAide ? message.prevenus.map(libelles.nomMembre) : [];

  const classes = ['rz-msg'];
  if (suite) classes.push('rz-cont');
  if (message.demandeAide) classes.push('rz-is-req');
  if (nouveau) classes.push('rz-new-in');
  // On me parle : le message se détache du fil, comme une ligne surlignée.
  if (moi && message.auteurId !== moi.userId && mentionne(message.texte, noms, moi.nom)) classes.push('rz-pour-moi');

  return (
    <div className={classes.join(' ')}>
      <AvatarAvecCarte id={message.auteurId} />
      <div style={{ minWidth: 0 }}>
        {!suite && (
          <div className="rz-msg-h">
            <button className="rz-who" type="button" onClick={() => onProfil(message.auteurId)}>
              {libelles.nomMembre(message.auteurId)}
            </button>
            {carte?.lieu && <span className="rz-lieu">{carte.lieu}</span>}
            <span className="rz-time">{libelles.heure(message.creeLe)}</span>
          </div>
        )}
        {message.demandeAide && (
          <span className="rz-req">
            <Icone nom="main" />
            {t('fil.demandeAide')}
          </span>
        )}
        <CorpsMessage texte={message.texte} noms={noms} />
        {prevenus.length > 0 && (
          <div className="rz-sysmsg">
            <Icone nom="coche" />
            {t('fil.prevenus', { count: prevenus.length, noms: prevenus.join(t('commun.et')) })}
          </div>
        )}
        {reactions.length > 0 && (
          <div className="rz-reacts">
            {reactions.map(([emoji, qui]) => (
              <button
                key={emoji}
                type="button"
                className={`rz-rx${moi && qui.includes(moi.userId) ? ' rz-mine' : ''}`}
                onClick={() => onReagir(emoji)}
              >
                {emoji} {qui.length}
              </button>
            ))}
          </div>
        )}
        {contexte === 'canal' && reponses.length > 0 && onFil && (
          <button className="rz-thread-l" type="button" onClick={onFil}>
            <span className="rz-stack">
              {auteursDuFil(reponses)
                .slice(0, 3)
                .map((id) => (
                  <AvatarMembre key={id} id={id} />
                ))}
            </span>
            {t('fil.reponses', { count: reponses.length })}
          </button>
        )}
        {pied}
      </div>
      <div className="rz-tools">
        {REACTIONS_RAPIDES.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onReagir(emoji)}
            aria-label={t('fil.reagir', { emoji })}
          >
            {emoji}
          </button>
        ))}
        {contexte === 'canal' && onFil && (
          <button type="button" onClick={onFil} aria-label={t('fil.repondreFil')}>
            <Icone nom="bulle" />
          </button>
        )}
        {onSupprimer && (
          <button type="button" className="rz-danger" onClick={onSupprimer} aria-label={t('fil.supprimer')}>
            <Icone nom="corbeille" />
          </button>
        )}
      </div>
    </div>
  );
}
