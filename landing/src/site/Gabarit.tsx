import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CHEMINS, CONTACT_EMAIL, Clover, MAILTO_CONTACT, URL_COMPTE } from '../charte';
import { changerLangue, LANGUES, langueCourante } from '../i18n';
import { classesBouton, COLONNE } from './composants';

export type Page = 'accueil' | 'offres' | 'equipe';

/* Les ancres de l'accueil, atteignables depuis toutes les pages. */
export const ANCRES = {
  fonctions: `${CHEMINS.accueil}#fonctions`,
  questions: `${CHEMINS.accueil}#questions`,
} as const;

/* La bascule de langue : un mot, l'autre langue, nommée dans sa propre langue
   (« English » reste lisible pour qui ne lit pas le français). Le choix est
   mémorisé dans un cookie partagé avec l'application, puis la page recharge. */
function BasculeLangue({ clair = false, className = '' }: { clair?: boolean; className?: string }) {
  const { t } = useTranslation();
  const courante = langueCourante();
  return (
    <span className={className}>
      {LANGUES.filter((l) => l !== courante).map((langue) => (
        <button
          key={langue}
          type="button"
          lang={langue}
          aria-label={`${t('SelecteurLangue.libelle')} : ${t(`SelecteurLangue.${langue}`)}`}
          onClick={() => changerLangue(langue)}
          className={`cursor-pointer text-[14px] transition-colors duration-200 ${
            clair ? 'text-white/90 hover:text-white' : 'text-encre-doux hover:text-encre hover:underline'
          }`}
        >
          {t(`SelecteurLangue.${langue}`)}
        </button>
      ))}
    </span>
  );
}

function Logo({ clair, className = '' }: { clair: boolean; className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <Clover className="h-7 w-7 text-accent" />
      <span
        className={`font-serif text-[1.35rem] font-bold tracking-[-0.01em] transition-colors duration-200 ${
          clair ? 'text-white' : 'text-bleu'
        }`}
      >
        Monumia
      </span>
    </span>
  );
}

/* En-tête transparent sur la photo du héros, crème dès qu'on défile ; toujours
   crème sur les pages sans photo. */
function EnTete({ page }: { page: Page }) {
  const { t } = useTranslation();
  const [defile, setDefile] = useState(false);
  useEffect(() => {
    const surDefilement = () => setDefile(window.scrollY > 40);
    surDefilement();
    window.addEventListener('scroll', surDefilement, { passive: true });
    return () => window.removeEventListener('scroll', surDefilement);
  }, []);
  const clair = page === 'accueil' && !defile;

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 border-b transition-[background-color,border-color] duration-200 ${
        clair ? 'border-transparent' : 'border-trait bg-creme/95 backdrop-blur-[8px]'
      }`}
    >
      <div className={`${COLONNE} flex h-[72px] items-center justify-between gap-6`}>
        <a href={CHEMINS.accueil} aria-label={t('Gabarit.accueilAria')} className="no-underline">
          <Logo clair={clair} />
        </a>
        <nav aria-label={t('Navigation.principale')} className="hidden gap-8 min-[980px]:flex">
          {[
            [ANCRES.fonctions, t('Navigation.commentCaMarche')],
            [ANCRES.questions, t('Navigation.questions')],
            [CHEMINS.equipe, t('Navigation.equipe')],
          ].map(([href, libelle]) => (
            <a
              key={href}
              href={href}
              className={`text-[15px] font-medium no-underline underline-offset-[6px] hover:underline ${
                clair ? 'text-white/90 hover:text-white' : 'text-encre'
              }`}
            >
              {libelle}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-5">
          <BasculeLangue clair={clair} className="hidden font-medium sm:inline" />
          <a href={URL_COMPTE} className={classesBouton('orange', 'min-h-10 px-[18px] text-[15px]')}>
            {t('Gabarit.monCompte')}
          </a>
        </div>
      </div>
    </header>
  );
}

function PiedDePage() {
  const { t } = useTranslation();
  const liens: Array<[string, string]> = [
    [ANCRES.fonctions, t('Navigation.commentCaMarche')],
    [CHEMINS.offres, t('Navigation.offres')],
    [CHEMINS.equipe, t('Navigation.equipe')],
    [MAILTO_CONTACT, CONTACT_EMAIL],
    [`${CHEMINS.cgu}#mentions-legales`, t('Gabarit.mentionsLegales')],
    [CHEMINS.confidentialite, t('Gabarit.confidentialite')],
  ];
  return (
    <footer className="border-t border-trait bg-papier pb-10 pt-12 text-[14px] text-encre-doux">
      <div className={`${COLONNE} flex flex-wrap items-center justify-between gap-6`}>
        <a href={CHEMINS.accueil} aria-label={t('Gabarit.accueilAria')} className="no-underline">
          <Logo clair={false} />
        </a>
        <nav aria-label={t('Navigation.piedDePage')} className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {liens.map(([href, libelle]) => (
            <a key={href} href={href} className="text-encre-doux no-underline hover:text-encre hover:underline">
              {libelle}
            </a>
          ))}
          <BasculeLangue />
        </nav>
        <span>{t('Gabarit.droits', { annee: new Date().getFullYear() })}</span>
      </div>
    </footer>
  );
}

/* Le gabarit des trois pages : lien d'évitement, en-tête, contenu, pied de page. */
export function Gabarit({ page, children }: { page: Page; children: ReactNode }) {
  const { t } = useTranslation();

  useEffect(() => {
    document.title = t(`Pages.${page}`);
  }, [page, t]);

  // L'ancre d'une URL (/#questions, depuis une autre page) est lue par le
  // navigateur avant que React ait rendu la section : on y va une fois rendue.
  useEffect(() => {
    const ancre = decodeURIComponent(window.location.hash.slice(1));
    if (ancre) document.getElementById(ancre)?.scrollIntoView();
  }, []);

  return (
    <div className="bg-creme font-sans text-[17px] leading-[1.6] text-encre">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-bleu"
      >
        {t('Gabarit.allerAuContenu')}
      </a>
      <EnTete page={page} />
      <main id="contenu">{children}</main>
      <PiedDePage />
    </div>
  );
}
