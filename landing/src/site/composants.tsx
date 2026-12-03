import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { MAILTO_CONTACT, URL_DECOUVERTE, destinationEntree } from '../charte';
import { localeIntl } from '../i18n';

/* Les briques communes aux trois pages. */

/* La colonne de contenu : 1180 px, 32 px de marge (20 px sur téléphone). */
export const COLONNE = 'mx-auto w-full max-w-[1180px] px-5 sm:px-8';

export function mouvementReduit(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/* Vrai dès que l'élément entre à l'écran, et le reste ensuite. */
export function useEnVue<T extends Element>(seuil: number) {
  const ref = useRef<T>(null);
  const [enVue, setEnVue] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) {
      setEnVue(true);
      return;
    }
    const obs = new IntersectionObserver(
      ([entree]) => {
        if (entree.isIntersecting) {
          setEnVue(true);
          obs.disconnect();
        }
      },
      { threshold: seuil },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [seuil]);
  return { ref, enVue };
}

/* ────────────────────────────────────────────
   Boutons
   ──────────────────────────────────────────── */

const BOUTON =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-center text-[16px] font-semibold no-underline transition-colors duration-150';

const VARIANTES = {
  orange: 'bg-accent text-white hover:bg-accent-fonce',
  bleu: 'bg-bleu text-white hover:bg-bleu-fonce',
  contour: 'border border-encre bg-transparent text-encre hover:bg-white',
} as const;

export type VarianteBouton = keyof typeof VARIANTES;

export function classesBouton(variante: VarianteBouton = 'orange', className = ''): string {
  return `${BOUTON} ${VARIANTES[variante]} ${className}`;
}

export function Bouton({
  href,
  variante = 'orange',
  className = '',
  children,
  externe = false,
}: {
  href: string;
  variante?: VarianteBouton;
  className?: string;
  children: ReactNode;
  /** Ouvre dans un nouvel onglet (un PDF, un site tiers). */
  externe?: boolean;
}) {
  return (
    <a
      href={href}
      className={classesBouton(variante, className)}
      {...(externe ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {children}
    </a>
  );
}

/* Un bouton d'ENTRÉE dans le produit : le parcours découverte, ou l'espace
   du compte si une session existe (cf. `destinationEntree`). Le lien porte la
   destination par défaut, pour un clic du milieu ou un moteur de recherche. */
export function BoutonEntree({
  variante = 'orange',
  className = '',
  children,
}: {
  variante?: VarianteBouton;
  className?: string;
  children: ReactNode;
}) {
  const entrer = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    window.location.href = destinationEntree();
  };
  return (
    <a href={URL_DECOUVERTE} onClick={entrer} className={classesBouton(variante, className)}>
      {children}
    </a>
  );
}

/* ────────────────────────────────────────────
   Titres
   ──────────────────────────────────────────── */

export function TitreSection({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <h2
      className={`mx-auto mb-4 max-w-[760px] text-center font-serif text-[clamp(30px,3.4vw,42px)] font-normal leading-[1.15] tracking-[-0.01em] ${className}`}
    >
      {children}
    </h2>
  );
}

/* Surtitre orange et grand titre des pages Offres et Équipe. */
export function EnTetePage({
  surtitre,
  titre,
  centre = false,
}: {
  surtitre: string;
  titre: string;
  centre?: boolean;
}) {
  return (
    <>
      <p className={`mb-3.5 text-[15px] font-semibold text-accent ${centre ? 'text-center' : ''}`}>{surtitre}</p>
      <h1
        className={`max-w-[820px] font-serif text-[clamp(38px,4.6vw,58px)] font-normal leading-[1.08] tracking-[-0.01em] ${
          centre ? 'mx-auto mb-5 text-center' : 'mb-7'
        }`}
      >
        {titre}
      </h1>
    </>
  );
}

/* ────────────────────────────────────────────
   Questions-réponses
   ──────────────────────────────────────────── */

export interface QuestionReponse {
  id: string;
  question: string;
  reponse: string;
}

/* `<details>` natif : s'ouvre au clavier et se lit sans JavaScript. La
   première question est ouverte. Sur fond bleu, le texte passe en blanc et le
   marqueur en orange clair. */
export function Questions({ questions, surBleu = false }: { questions: QuestionReponse[]; surBleu?: boolean }) {
  const { t } = useTranslation();
  return (
    <div
      className="faq mx-auto mt-11 max-w-[860px]"
      style={surBleu ? ({ '--faq-marque': 'var(--color-accent-clair)' } as CSSProperties) : undefined}
    >
      {questions.map((q, i) => (
        <details key={q.id} open={i === 0} className={`border-b ${surBleu ? 'border-white/20' : 'border-trait'}`}>
          <summary
            className={`flex cursor-pointer items-center justify-between gap-4 py-[22px] text-[18px] font-semibold ${
              surBleu ? 'text-white' : 'text-encre'
            }`}
          >
            {q.question}
          </summary>
          <p className={`max-w-[720px] pb-6 text-[17px] leading-[1.6] ${surBleu ? 'text-white/80' : 'text-encre-doux'}`}>
            {q.reponse}
          </p>
        </details>
      ))}
      <p className={`mt-7 text-center text-[15px] ${surBleu ? 'text-white/80' : 'text-encre-doux'}`}>
        <Trans
          t={t}
          i18nKey="Commun.autreQuestion"
          components={{
            lien: <a href={MAILTO_CONTACT} className={`underline ${surBleu ? 'text-white' : 'text-bleu'}`} />,
          }}
        />
      </p>
    </div>
  );
}

/* ────────────────────────────────────────────
   Animations à l'arrivée à l'écran
   ──────────────────────────────────────────── */

/* Un chiffre clé qui compte jusqu'à sa valeur quand il apparaît. */
export function Compteur({ valeur, prefixe = '' }: { valeur: number; prefixe?: string }) {
  const { ref, enVue } = useEnVue<HTMLSpanElement>(0.6);
  const [affiche, setAffiche] = useState(() => (mouvementReduit() ? valeur : 0));
  useEffect(() => {
    if (!enVue || mouvementReduit()) return;
    const duree = 1800;
    let raf = 0;
    let debut: number | null = null;
    const pas = (t: number) => {
      debut ??= t;
      const p = Math.min(1, (t - debut) / duree);
      setAffiche(Math.round(valeur * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(pas);
    };
    raf = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(raf);
  }, [enVue, valeur]);
  return (
    <span ref={ref}>
      {prefixe}
      {affiche.toLocaleString(localeIntl())}
    </span>
  );
}

/* Un texte dont les mots apparaissent un à un quand on arrive dessus. */
export function MotsReveles({ texte }: { texte: string }) {
  const { ref, enVue } = useEnVue<HTMLSpanElement>(0.4);
  // Les espaces insécables (avant « ! », « ? », « : ») ne séparent pas deux mots :
  // la ponctuation reste collée au mot qui la précède.
  const mots = texte.trim().split(/[^\S  ]+/);
  return (
    <span ref={ref}>
      {mots.map((mot, i) => (
        <span key={i}>
          {i > 0 && ' '}
          <span
            className={`inline-block transition-[opacity,filter,transform] duration-500 ease-out ${
              enVue ? '' : 'translate-y-1 opacity-[0.12] blur-[4px]'
            }`}
            style={{ transitionDelay: `${i * 60}ms` }}
          >
            {mot}
          </span>
        </span>
      ))}
    </span>
  );
}
