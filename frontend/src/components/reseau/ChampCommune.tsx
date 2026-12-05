import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { communeService, type CommuneResult } from '@/services/commune.service';

/**
 * La commune du lieu, cherchée dans le référentiel INSEE. Elle place le membre
 * sur la carte (au centre de la commune, jamais à l'adresse) et décide de ses
 * discussions de région et de département.
 */
export function ChampCommune({
  libelle,
  codeInsee,
  onChoix,
}: {
  /** Ce qui est affiché tant que rien n'est tapé : la commune déjà enregistrée. */
  libelle: string;
  codeInsee: string | null;
  onChoix: (commune: { codeInsee: string | null; libelle: string }) => void;
}) {
  const { t } = useTranslation('reseau');
  const [saisie, setSaisie] = useState(libelle);
  const [resultats, setResultats] = useState<CommuneResult[]>([]);
  const [ouvert, setOuvert] = useState(false);

  useEffect(() => {
    if (!ouvert || saisie.trim().length < 2) return;
    const controleur = new AbortController();
    const minuterie = window.setTimeout(async () => {
      const trouvees = await communeService.search(saisie, controleur.signal);
      if (!controleur.signal.aborted) setResultats(trouvees);
    }, 200);
    return () => {
      controleur.abort();
      window.clearTimeout(minuterie);
    };
  }, [saisie, ouvert]);

  const visibles = ouvert && saisie.trim().length >= 2 ? resultats : [];

  return (
    <div className="rz-communes">
      <input
        className="rz-champ"
        value={saisie}
        placeholder={t('entree.communeExemple')}
        aria-label={t('entree.commune')}
        autoComplete="off"
        onChange={(e) => {
          setSaisie(e.target.value);
          setOuvert(true);
          // Retaper après un choix le défait : le code ne doit pas survivre au nom.
          if (codeInsee) onChoix({ codeInsee: null, libelle: '' });
        }}
        onBlur={() => window.setTimeout(() => setOuvert(false), 150)}
      />
      {visibles.length > 0 && (
        <ul>
          {visibles.map((c) => (
            <li key={c.codeInsee}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  const nom = `${c.nom} (${c.codeDepartement})`;
                  setSaisie(nom);
                  setOuvert(false);
                  onChoix({ codeInsee: c.codeInsee, libelle: nom });
                }}
              >
                {c.nom} <small>{c.departement}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
