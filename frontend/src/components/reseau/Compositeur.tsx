import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { CarteMembre } from '@/types';
import { mentionEnCours, sansAccents } from '@/lib/reseau';
import { AvatarMembre } from './elements';
import { Icone } from './Icone';

const HAUTEUR_MAX = 180;
const MENTIONS_MAX = 5;

/**
 * La zone de saisie d'un canal ou d'un fil. Entrée envoie, Maj+Entrée va à la
 * ligne, « @ » propose les membres du canal, et la bascule « Demande d'aide »
 * (canaux collectifs seulement) fait prévenir ceux qui connaissent le sujet.
 */
export function Compositeur({
  placeholder,
  avecDemande = false,
  mentionnables,
  brouillon,
  demandeInitiale = false,
  onEnvoyer,
}: {
  placeholder: string;
  avecDemande?: boolean;
  mentionnables: readonly CarteMembre[];
  /**
   * Texte proposé à l'arrivée (« Dire bonjour ») : affiché, jamais envoyé
   * d'office. Lu au montage seulement.
   */
  brouillon?: string;
  demandeInitiale?: boolean;
  /** Rend vrai si le message est parti : la saisie est alors vidée. */
  onEnvoyer: (texte: string, demandeAide: boolean) => Promise<boolean>;
}) {
  const { t } = useTranslation('reseau');
  const zone = useRef<HTMLTextAreaElement>(null);
  const [texte, setTexte] = useState(brouillon ?? '');
  const [demande, setDemande] = useState(avecDemande && demandeInitiale);
  const [curseur, setCurseur] = useState(0);
  const [choix, setChoix] = useState(0);
  const [mentionsFermees, setMentionsFermees] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  useLayoutEffect(() => {
    const el = zone.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, HAUTEUR_MAX)}px`;
  }, [texte]);

  const mention = mentionsFermees ? null : mentionEnCours(texte, curseur);
  const propositions = useMemo(() => {
    if (!mention) return [];
    const saisie = sansAccents(mention.saisie);
    return mentionnables.filter((m) => sansAccents(m.nom).startsWith(saisie)).slice(0, MENTIONS_MAX);
  }, [mention, mentionnables]);
  const selection = Math.min(choix, Math.max(0, propositions.length - 1));

  function mentionner(membre: CarteMembre) {
    if (!mention) return;
    const avant = texte.slice(0, mention.debut);
    const apres = texte.slice(curseur);
    const insere = `@${membre.nom} `;
    setTexte(avant + insere + apres);
    const position = avant.length + insere.length;
    setCurseur(position);
    requestAnimationFrame(() => {
      zone.current?.focus();
      zone.current?.setSelectionRange(position, position);
    });
  }

  async function envoyer() {
    const propre = texte.trim();
    if (!propre || envoi) return;
    setEnvoi(true);
    try {
      if (await onEnvoyer(propre, demande)) {
        setTexte('');
        setDemande(false);
      }
    } finally {
      setEnvoi(false);
      zone.current?.focus();
    }
  }

  function surTouche(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Une composition en cours (accents morts, saisie asiatique) garde Entrée pour elle.
    if (e.nativeEvent.isComposing) return;
    if (propositions.length > 0) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const pas = e.key === 'ArrowDown' ? 1 : -1;
        setChoix((selection + pas + propositions.length) % propositions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        mentionner(propositions[selection]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setMentionsFermees(true);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void envoyer();
    }
  }

  function basculerDemande() {
    const active = !demande;
    setDemande(active);
    if (active) toast(t('fil.demandePrevient'));
    zone.current?.focus();
  }

  return (
    <div className="rz-comp">
      <div className={`rz-comp-box${demande ? ' rz-req-on' : ''}`}>
        {propositions.length > 0 && (
          <div className="rz-mentions" role="listbox" aria-label={t('fil.mentions')}>
            {propositions.map((m, i) => (
              <button
                key={m.userId}
                type="button"
                role="option"
                aria-selected={i === selection}
                className={i === selection ? 'rz-sel' : ''}
                // mousedown et non click : le champ ne doit pas perdre le curseur.
                onMouseDown={(e) => {
                  e.preventDefault();
                  mentionner(m);
                }}
              >
                <AvatarMembre id={m.userId} />
                <span>
                  <b>{m.nom}</b> <small>{m.lieu}</small>
                </span>
              </button>
            ))}
          </div>
        )}
        <textarea
          ref={zone}
          rows={1}
          value={texte}
          maxLength={4000}
          placeholder={placeholder}
          aria-label={placeholder}
          autoFocus={Boolean(brouillon)}
          onChange={(e) => {
            setTexte(e.target.value);
            setCurseur(e.target.selectionStart);
            setChoix(0);
            setMentionsFermees(false);
          }}
          onSelect={(e) => setCurseur(e.currentTarget.selectionStart)}
          onKeyDown={surTouche}
        />
        <div className="rz-comp-f">
          {avecDemande && (
            <button className="rz-toggle" type="button" aria-pressed={demande} onClick={basculerDemande}>
              <Icone nom="main" />
              {t('fil.demandeAide')}
            </button>
          )}
          <span className="rz-hint">{t('fil.astuce')}</span>
          <button
            className="rz-send"
            type="button"
            aria-label={t('fil.envoyer')}
            disabled={!texte.trim() || envoi}
            onClick={() => void envoyer()}
          >
            <Icone nom="envoyer" />
          </button>
        </div>
      </div>
    </div>
  );
}
