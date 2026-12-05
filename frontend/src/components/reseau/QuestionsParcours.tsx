import { useTranslation } from 'react-i18next';
import type { SaisieCarte } from '@/types';
import {
  AIDES_OBTENUES, basculerAvecRien, CHAMPS_DU_PARCOURS, OUVERTURES, SANS_AIDE, SANS_TRAVAUX, STATUTS, TRAVAUX,
  type ChampDuParcours,
} from '@/lib/reseau';

export type Parcours = Pick<SaisieCarte, ChampDuParcours>;

/**
 * Le questionnaire « parcours du lieu » : qui on est, ce qu'on a déjà fait et
 * obtenu. Posé à l'entrée dans le réseau, puis modifiable depuis son profil.
 *
 * `champs` restreint les questions posées : à l'entrée, celles dont la réponse
 * est déjà dans les fiches et les projets Monumia ne sont pas reposées.
 *
 * « Aucun » et « Aucune » sont des réponses à part entière, qui ne se cumulent
 * pas avec les autres : ne rien cocher veut dire « pas encore répondu ».
 */
export function QuestionsParcours({
  valeur,
  onChange,
  champs = CHAMPS_DU_PARCOURS,
}: {
  valeur: Parcours;
  onChange: (partiel: Partial<Parcours>) => void;
  champs?: readonly ChampDuParcours[];
}) {
  const { t } = useTranslation('reseau');
  const pose = (champ: ChampDuParcours) => champs.includes(champ);

  const epoque = pose('epoque') && (
    <label className="rz-field">
      {t('parcours.epoque')}
      <input
        value={valeur.epoque}
        maxLength={60}
        placeholder={t('parcours.epoqueExemple')}
        onChange={(e) => onChange({ epoque: e.target.value })}
      />
    </label>
  );
  const chantier = pose('prochainChantier') && (
    <label className="rz-field">
      {t('parcours.prochainChantier')}
      <input
        value={valeur.prochainChantier}
        maxLength={160}
        placeholder={t('parcours.prochainChantierExemple')}
        onChange={(e) => onChange({ prochainChantier: e.target.value })}
      />
    </label>
  );

  return (
    <>
      {pose('statut') && (
        <div className="rz-qq">
          <b>{t('parcours.vousEtes')}</b>
          <div className="rz-chips">
            {STATUTS.map((s) => (
              <button
                key={s}
                type="button"
                className="rz-chip rz-c-q"
                aria-pressed={valeur.statut === s}
                onClick={() => onChange({ statut: s })}
              >
                {t(`statuts.${s}`)}
              </button>
            ))}
          </div>
        </div>
      )}
      {pose('travaux') && (
        <div className="rz-qq">
          <b>{t('parcours.travaux')}</b>
          <div className="rz-chips">
            {TRAVAUX.map((x) => (
              <button
                key={x}
                type="button"
                className={`rz-chip rz-c-q${x === SANS_TRAVAUX ? ' rz-c-rien' : ''}`}
                aria-pressed={valeur.travaux.includes(x)}
                onClick={() => onChange({ travaux: basculerAvecRien(valeur.travaux, x, SANS_TRAVAUX) })}
              >
                {t(`travaux.${x}`)}
              </button>
            ))}
          </div>
        </div>
      )}
      {pose('aides') && (
        <div className="rz-qq">
          <b>{t('parcours.aides')}</b>
          <div className="rz-chips">
            {AIDES_OBTENUES.map((x) => (
              <button
                key={x}
                type="button"
                className={`rz-chip rz-c-q${x === SANS_AIDE ? ' rz-c-rien' : ''}`}
                aria-pressed={valeur.aides.includes(x)}
                onClick={() => onChange({ aides: basculerAvecRien(valeur.aides, x, SANS_AIDE) })}
              >
                {t(`aidesObtenues.${x}`)}
              </button>
            ))}
          </div>
        </div>
      )}
      {pose('ouverture') && (
        <div className="rz-qq">
          <b>{t('parcours.ouverture')}</b>
          <div className="rz-chips">
            {OUVERTURES.map((o) => (
              <button
                key={o}
                type="button"
                className="rz-chip rz-c-q"
                aria-pressed={valeur.ouverture === o}
                onClick={() => onChange({ ouverture: valeur.ouverture === o ? null : o })}
              >
                {t(`ouvertures.${o}`)}
              </button>
            ))}
          </div>
        </div>
      )}
      {epoque && chantier ? (
        <div className="rz-pair">
          {epoque}
          {chantier}
        </div>
      ) : (
        epoque || chantier
      )}
    </>
  );
}
