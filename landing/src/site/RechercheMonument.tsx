import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { CheckCircle2, Loader2, Search } from 'lucide-react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { API_URL, destinationEntree, urlFicheMonument } from '../charte';

/* Une notice de la base Mérimée, telle que la renvoie `GET /merimee/search`. */
interface NoticeMerimee {
  reference: string;
  titre_editorial_de_la_notice: string;
  commune_forme_index: string;
  commune_actuelle?: string | null;
  departement_en_lettres: string;
  typologie_de_la_protection: string;
}

/* Libellé court de la protection, même règle que `protectionDeNotice` dans
   l'application (frontend/src/lib/fiche-monument.ts) : l'API n'a pas d'enum. */
function protectionDeNotice(typologie: string | undefined, t: TFunction<'landing'>): string {
  const texte = (typologie ?? '').toLowerCase();
  if (/(?:^|[^a-zà-ÿ])classé/.test(texte)) return t('Recherche.classe');
  if (/(?:^|[^a-zà-ÿ])inscrit/.test(texte)) return t('Recherche.inscrit');
  return typologie || t('Recherche.inconnue');
}

const RECHERCHE_MIN = 2;
const RECHERCHE_DELAI_MS = 250;

/* La recherche du monument, au rendu de la recherche Mérimée de l'application
   (`RechercheMerimee`) : même route, même saisie temporisée avec la requête
   précédente annulée, même liste. Choisir une notice remplit la barre et
   s'en souvient ; c'est le bouton qui ouvre la fiche. La liste finit
   toujours par « continuer avec ce que j'ai tapé », qui ouvre la fiche avec
   le nom pré-rempli : un monument introuvable n'est pas une impasse.

   Deux emplacements : sur la photo du héros (ombre portée marquée) et dans
   l'appel final, centrée sur fond blanc (bordure et ombre légère). */
export function RechercheMonument({ emplacement }: { emplacement: 'hero' | 'final' }) {
  const { t } = useTranslation();
  const id = useId();
  const idChamp = `${id}-champ`;
  const idListe = `${id}-liste`;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<NoticeMerimee[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // La notice choisie dans la liste, tant que la saisie n'a pas bougé depuis.
  const [choisie, setChoisie] = useState<NoticeMerimee | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const blurRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = (q: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    abortRef.current?.abort();
    if (q.trim().length < RECHERCHE_MIN) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      let data: NoticeMerimee[] = [];
      try {
        const response = await fetch(`${API_URL}/merimee/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (response.ok) data = await response.json();
      } catch {
        // Réseau coupé ou requête annulée : aucune notice, la saisie reste
        // utilisable par l'option « continuer ».
      }
      // Réponse d'une frappe périmée : la suivante a déjà pris la main.
      if (controller.signal.aborted) return;
      setResults(data);
      setActive(0);
      setLoading(false);
    }, RECHERCHE_DELAI_MS);
  };

  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (blurRef.current) clearTimeout(blurRef.current);
      abortRef.current?.abort();
    },
    [],
  );

  const saisie = query.trim();
  const showList = !choisie && open && saisie.length >= RECHERCHE_MIN && (!loading || results.length > 0);
  // Les notices, puis l'option « continuer avec la saisie ».
  const nbOptions = results.length + 1;

  const choisir = (i: number) => {
    setOpen(false);
    if (i >= results.length) {
      window.location.href = urlFicheMonument({ nom: saisie });
      return;
    }
    // Une notice : elle remplit la barre, sans partir. Plus de recherche en
    // cours, la saisie affichée est désormais le monument choisi.
    const notice = results[i];
    if (debounceRef.current) clearTimeout(debounceRef.current);
    abortRef.current?.abort();
    setLoading(false);
    setChoisie(notice);
    const commune = notice.commune_actuelle || notice.commune_forme_index;
    setQuery(commune ? `${notice.titre_editorial_de_la_notice}, ${commune}` : notice.titre_editorial_de_la_notice);
  };

  // Le bouton : la notice choisie, sinon la fiche avec le nom tapé, sinon le
  // parcours habituel si rien n'a été saisi.
  const valider = () => {
    if (choisie) window.location.href = urlFicheMonument({ merimee: choisie.reference });
    else if (saisie) window.location.href = urlFicheMonument({ nom: saisie });
    else window.location.href = destinationEntree();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      // Échap ferme la liste, sans vider le champ comme le ferait d'office un
      // champ de recherche natif.
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (!showList) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const pas = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + pas + nbOptions) % nbOptions);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choisir(active);
    }
  };

  const optionClasses =
    'flex cursor-pointer items-baseline justify-between gap-3 rounded-[10px] px-3 py-2.5 text-left text-[15px] text-encre sm:text-[16px] aria-selected:bg-[#fdeede]';

  const pastille =
    emplacement === 'hero'
      ? 'shadow-[0_18px_50px_rgba(7,29,82,0.35)]'
      : 'border border-trait shadow-[0_18px_50px_rgba(7,29,82,0.14)]';

  return (
    <form
      role="search"
      className={`relative w-full max-w-[540px] ${emplacement === 'final' ? 'mx-auto' : ''}`}
      onSubmit={(e) => {
        e.preventDefault();
        valider();
      }}
    >
      <div
        className={`flex flex-col items-stretch gap-2 rounded-[18px] bg-white p-2.5 transition-shadow duration-200 focus-within:ring-[3px] focus-within:ring-[#fc8905]/45 sm:flex-row sm:items-center sm:rounded-full sm:py-[7px] sm:pl-5 sm:pr-[7px] ${pastille}`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {choisie ? (
            <CheckCircle2 className="hidden h-[18px] w-[18px] shrink-0 text-accent sm:block" strokeWidth={2} />
          ) : (
            <Search className="hidden h-[18px] w-[18px] shrink-0 text-encre/50 sm:block" strokeWidth={1.8} />
          )}
          <label htmlFor={idChamp} className="sr-only">
            {t('Recherche.libelle')}
          </label>
          <input
            id={idChamp}
            type="search"
            value={query}
            placeholder={t('Recherche.placeholder')}
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls={idListe}
            aria-activedescendant={showList ? `${idListe}-${active}` : undefined}
            className="recherche-monument w-full min-w-0 bg-transparent px-3 py-2.5 text-[16px] text-encre outline-none placeholder:text-[#8a939e] focus-visible:outline-none sm:px-1 sm:py-3"
            onChange={(e) => {
              setQuery(e.target.value);
              // La saisie a bougé : la notice choisie n'est plus ce qui est écrit.
              setChoisie(null);
              setOpen(true);
              search(e.target.value);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
            onBlur={() => {
              blurRef.current = setTimeout(() => setOpen(false), 120);
            }}
          />
          {loading && <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin text-encre/50" aria-hidden="true" />}
        </div>
        <button
          type="submit"
          className="inline-flex min-h-12 items-center justify-center whitespace-nowrap rounded-full bg-accent px-6 text-[16px] font-semibold text-white transition-colors duration-150 hover:bg-accent-fonce"
        >
          {t('Recherche.bouton')}
        </button>
      </div>

      <ul
        id={idListe}
        role="listbox"
        hidden={!showList}
        className="absolute inset-x-0 top-[calc(100%+8px)] z-30 m-0 max-h-[339px] list-none overflow-y-auto rounded-2xl border-[1.5px] border-[#2f54ac] bg-papier p-1.5 shadow-[0_24px_50px_-23px_rgba(10,54,157,0.35)]"
      >
        {results.map((r, i) => (
          <li
            key={r.reference}
            id={`${idListe}-${i}`}
            role="option"
            aria-selected={i === active}
            className={optionClasses}
            onMouseDown={(e) => {
              e.preventDefault();
              choisir(i);
            }}
            onMouseEnter={() => setActive(i)}
          >
            <span className="min-w-0">
              {r.titre_editorial_de_la_notice}
              <small className="mt-0.5 block text-[14px] text-encre-doux">
                {r.commune_actuelle || r.commune_forme_index}
                {r.departement_en_lettres ? ` · ${r.departement_en_lettres}` : ''}
              </small>
            </span>
            <small className="shrink-0 whitespace-nowrap text-[14px] text-encre-doux">
              {protectionDeNotice(r.typologie_de_la_protection, t)} · {r.reference}
            </small>
          </li>
        ))}
        <li
          id={`${idListe}-${results.length}`}
          role="option"
          aria-selected={active === results.length}
          className={optionClasses}
          onMouseDown={(e) => {
            e.preventDefault();
            choisir(results.length);
          }}
          onMouseEnter={() => setActive(results.length)}
        >
          <span className="min-w-0">
            {results.length > 0 ? t('Recherche.pasDansLaListe') : t('Recherche.aucun', { saisie })}
            <small className="mt-0.5 block text-[14px] font-semibold text-[#b9560a]">
              {t('Recherche.continuer', { saisie })}
            </small>
          </span>
        </li>
      </ul>
    </form>
  );
}
