import { useEffect, useRef } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { BASE } from '../charte';
import { BoutonEntree, Bouton, COLONNE, Compteur, MotsReveles, Questions, TitreSection, mouvementReduit } from './composants';
import { Gabarit } from './Gabarit';
import { RechercheMonument } from './RechercheMonument';

const RAPPORT_SENAT = 'https://www.senat.fr/rap/r25-865/r25-8651.pdf';

/* Rythme vertical des sections : 104 px, 72 px sur téléphone. */
const SECTION = 'py-[72px] sm:py-[104px]';

/* ────────────────────────────────────────────
   Héros : la photo en plein cadre, voilée de bleu à gauche, la promesse, la
   recherche du monument et les logos de ceux qui nous référencent.
   ──────────────────────────────────────────── */

/* Logos blancs, chacun à sa hauteur : à hauteur égale, les mots-symboles
   larges écraseraient les blasons. */
const LOGOS_HERO = [
  { fichier: 'demeure-historique-blanc.png', nom: 'La Demeure Historique', hauteur: 'h-6 sm:h-[34px]' },
  { fichier: 'essentiel-blanc.png', nom: 'L’Essentiel Patrimoine culturel', hauteur: 'h-[27px] sm:h-[38px]' },
  { fichier: 'french-tech-blanc.png', nom: 'La French Tech Saint-Étienne Lyon', hauteur: 'h-[42px] sm:h-14' },
  { fichier: 'emlyon-blanc.png', nom: 'emlyon venture labs', hauteur: 'h-[42px] sm:h-14' },
] as const;

const VOILE_GAUCHE =
  'linear-gradient(90deg, rgba(10,54,157,0.86) 0%, rgba(10,54,157,0.62) 34%, rgba(10,54,157,0.08) 64%, rgba(10,54,157,0) 100%)';
const VOILE_ETROIT = 'linear-gradient(90deg, rgba(10,54,157,0.86), rgba(10,54,157,0.6))';
const VOILE_BAS = 'linear-gradient(0deg, rgba(10,54,157,0.55) 0%, rgba(10,54,157,0) 40%)';

function Hero() {
  const { t } = useTranslation();
  return (
    <section
      id="accueil"
      className="relative isolate flex min-h-svh flex-col justify-between overflow-hidden bg-bleu text-white sm:flex-row sm:items-center sm:justify-start"
    >
      {/* La photo, déclinée en trois largeurs : l'original coûterait cher à
          décoder sur un téléphone. */}
      <picture>
        <source
          type="image/webp"
          srcSet={`${BASE}img/bassac-1200.webp 1200w, ${BASE}img/bassac-2000.webp 2000w, ${BASE}img/bassac-2400.webp 2400w`}
          sizes="100vw"
        />
        <img
          src={`${BASE}img/bassac-2000.jpg`}
          width={2000}
          height={1332}
          fetchPriority="high"
          alt={t('Hero.photoAlt')}
          className="absolute inset-0 -z-20 h-full w-full object-cover"
        />
      </picture>
      <div aria-hidden="true" className="absolute inset-0 -z-10 hidden min-[981px]:block" style={{ background: VOILE_GAUCHE }} />
      <div aria-hidden="true" className="absolute inset-0 -z-10 min-[981px]:hidden" style={{ background: VOILE_ETROIT }} />
      <div aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: VOILE_BAS }} />

      <div className={`${COLONNE} pb-8 pt-[104px] sm:pb-[140px] sm:pt-24`}>
        <div className="max-w-[860px]">
          <h1 className="mb-[22px] font-serif text-[clamp(36px,4.6vw,60px)] font-normal leading-[1.06] tracking-[-0.01em]">
            {t('Hero.titre')} <span className="sm:block sm:whitespace-nowrap">{t('Hero.titreSuite')}</span>
          </h1>
          <p className="mb-8 max-w-[560px] text-[19px] leading-[1.55] text-white/90">{t('Hero.accroche')}</p>
          <RechercheMonument emplacement="hero" />
          <p className="ml-5 mt-3.5 text-[14px] text-white/80">{t('Hero.reassurance')}</p>
        </div>
      </div>

      <div className={`${COLONNE} pb-7 sm:absolute sm:inset-x-0 sm:bottom-10 sm:pb-0`}>
        <p className="mb-1 text-[12px] uppercase tracking-[0.06em] text-white/70">{t('Hero.referencePar')}</p>
        <ul className="m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-2.5 p-0 sm:gap-x-[30px] sm:gap-y-3">
          {LOGOS_HERO.map((logo) => (
            <li key={logo.fichier} className="flex">
              <img src={`${BASE}img/logos/${logo.fichier}`} alt={logo.nom} className={`${logo.hauteur} w-auto opacity-90`} />
            </li>
          ))}
        </ul>
      </div>

      {/* CC BY-SA : le lieu, l'auteur et la licence. */}
      <p className="absolute bottom-3.5 right-8 hidden text-[12px] text-white/60 sm:block">
        <Trans
          t={t}
          i18nKey="Hero.credit"
          components={{
            source: (
              <a
                href="https://commons.wikimedia.org/wiki/File:Bassac_16_Abbaye_vue_ESE_2014.jpg"
                target="_blank"
                rel="noopener noreferrer"
                className="no-underline hover:underline"
              />
            ),
            licence: (
              <a
                href="https://creativecommons.org/licenses/by-sa/3.0/"
                target="_blank"
                rel="noopener noreferrer"
                className="no-underline hover:underline"
              />
            ),
          }}
        />
      </p>
    </section>
  );
}

/* ────────────────────────────────────────────
   Vidéo de présentation. Sans le son, elle démarre seule quand on descend
   jusqu'à elle, se met en pause quand elle sort de l'écran et reprend au
   retour, sauf si la personne l'a mise en pause elle-même.
   ──────────────────────────────────────────── */

function VideoPresentation() {
  const { t } = useTranslation();
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video || !('IntersectionObserver' in window) || mouvementReduit()) return;
    video.muted = true;
    let demarree = false;
    let miseEnPauseAuto = false;
    const surLecture = () => {
      demarree = true;
      miseEnPauseAuto = false;
    };
    video.addEventListener('play', surLecture);
    const obs = new IntersectionObserver(
      ([entree]) => {
        if (entree.isIntersecting) {
          if (video.paused && (!demarree || miseEnPauseAuto)) video.play().catch(() => {});
        } else if (!video.paused) {
          video.pause();
          miseEnPauseAuto = true;
        }
      },
      { threshold: 0.5 },
    );
    obs.observe(video);
    return () => {
      obs.disconnect();
      video.removeEventListener('play', surLecture);
    };
  }, []);

  return (
    <section className="pb-10 pt-16">
      <div className={COLONNE}>
        <div className="relative mx-auto aspect-video max-w-[1180px] overflow-hidden rounded-[20px] bg-creme">
          <video
            ref={ref}
            src={`${BASE}video/monumia-presentation.mp4`}
            poster={`${BASE}video/monumia-presentation-poster.jpg`}
            preload="metadata"
            muted
            playsInline
            controls
            aria-label={t('Video.aria')}
            className="absolute -inset-0.5 h-[calc(100%+4px)] w-[calc(100%+4px)] bg-creme object-cover"
          />
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────
   Les quatre fonctions
   ──────────────────────────────────────────── */

const FONCTIONS = [
  { id: 'trouver', icone: 'loupe.png' },
  { id: 'comprendre', icone: 'document.png' },
  { id: 'monter', icone: 'dossier.png' },
  { id: 'alertes', icone: 'cloche.png' },
] as const;

function Fonctions() {
  const { t } = useTranslation();
  return (
    <section id="fonctions" className="scroll-mt-20 border-t border-trait bg-white pb-12 pt-20">
      <div className={COLONNE}>
        <ul className="mx-auto grid max-w-[1120px] list-none grid-cols-1 gap-5 p-0 min-[601px]:grid-cols-2 min-[1081px]:grid-cols-4">
          {FONCTIONS.map(({ id, icone }) => (
            <li
              key={id}
              className="min-h-[420px] rounded-[18px] bg-white px-[22px] pb-7 pt-8 text-center shadow-[0_1px_2px_rgba(7,29,82,0.06),0_10px_30px_rgba(7,29,82,0.09)] transition-[translate,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-[0_2px_4px_rgba(7,29,82,0.06),0_18px_40px_rgba(7,29,82,0.13)] min-[601px]:px-6 min-[601px]:pb-12 min-[601px]:pt-[52px]"
            >
              <div className="mb-[18px] flex h-[110px] items-center justify-center min-[601px]:mb-7">
                <img src={`${BASE}img/icones/${icone}`} alt="" className="h-[84px] w-[84px] min-[601px]:h-[86px] min-[601px]:w-[86px]" />
              </div>
              <h3 className="mb-2.5 font-sans text-[20px] font-bold leading-[1.3] text-bleu">{t(`Fonctions.${id}.titre`)}</h3>
              <p className="text-[16px] text-encre-doux">{t(`Fonctions.${id}.texte`)}</p>
            </li>
          ))}
        </ul>
        <div className="mt-11 flex flex-wrap justify-center gap-3">
          <BoutonEntree>{t('Fonctions.bouton')}</BoutonEntree>
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────
   Chiffres clés
   ──────────────────────────────────────────── */

function Chiffres() {
  const { t } = useTranslation();
  const chiffres = [
    { valeur: 1500, prefixe: '+ ', libelle: t('Chiffres.aides') },
    { valeur: 280, prefixe: '', libelle: t('Chiffres.sources') },
  ];
  return (
    <section className="bg-white pb-14 pt-2">
      <div className={`${COLONNE} flex flex-wrap justify-center gap-x-[120px] gap-y-10 text-center`}>
        {chiffres.map((c) => (
          <div key={c.libelle}>
            <strong className="block font-serif text-[clamp(44px,5vw,64px)] font-bold leading-[1.05] text-bleu">
              <Compteur valeur={c.valeur} prefixe={c.prefixe} />
            </strong>
            <span className="mx-auto mt-2.5 block max-w-[280px] text-[18px] text-encre sm:max-w-none sm:whitespace-nowrap">
              {c.libelle}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────
   La grande citation d'Henri d'Anselme, sous sa photo (sa présentation est
   sur la page Équipe)
   ──────────────────────────────────────────── */

function Citation() {
  const { t } = useTranslation();
  const guillemet =
    'absolute font-serif font-bold leading-none text-bleu h-[66px] text-[130px] min-[761px]:h-[110px] min-[761px]:text-[220px]';
  return (
    <section className={SECTION} style={{ background: 'linear-gradient(160deg, #ecf1fa 0%, #f7f9fd 35%, #fff 70%)' }}>
      <div className={COLONNE}>
        <figure className="relative mx-auto max-w-[1180px] px-2 pb-[70px] pt-14 text-center min-[761px]:px-[120px] min-[761px]:pb-[60px] min-[761px]:pt-[70px]">
          <span aria-hidden="true" className={`${guillemet} -left-1.5 -top-3.5 min-[761px]:-top-5 min-[761px]:left-0`}>
            “
          </span>
          <img
            src={`${BASE}img/henri-danselme.jpg`}
            alt={t('Citation.photoAlt')}
            loading="lazy"
            className="mx-auto mb-[34px] block h-[150px] w-[150px] rounded-full object-cover object-[50%_35%]"
          />
          <blockquote className="mx-auto mb-[34px] max-w-[880px] font-sans text-[clamp(20px,2.1vw,28px)] font-bold leading-[1.5] text-[#1e2a3a]">
            <MotsReveles texte={t('Citation.texte')} />
          </blockquote>
          <figcaption className="text-[clamp(16px,1.4vw,19px)] font-bold text-bleu">{t('Citation.auteur')}</figcaption>
          <span aria-hidden="true" className={`${guillemet} -right-1.5 bottom-2.5 min-[761px]:-bottom-[30px] min-[761px]:right-0`}>
            ”
          </span>
        </figure>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────
   Le rapport du Sénat
   ──────────────────────────────────────────── */

function RapportSenat() {
  const { t } = useTranslation();
  return (
    <section className="bg-white py-[72px] text-encre">
      <div className={`${COLONNE} grid grid-cols-1 items-center gap-8 min-[981px]:grid-cols-[200px_minmax(0,1fr)] min-[981px]:gap-16`}>
        {/* Penchée, la couverture se redresse et se soulève au survol. */}
        <a
          href={RAPPORT_SENAT}
          target="_blank"
          rel="noopener noreferrer"
          className="block max-w-[170px] -rotate-2 overflow-hidden rounded-2xl bg-white shadow-[0_26px_50px_rgba(90,60,20,0.25)] transition-[rotate,translate,scale,box-shadow] duration-[400ms] ease-[cubic-bezier(0.2,0.7,0.2,1)] hover:-translate-y-2 hover:rotate-0 hover:scale-105 hover:shadow-[0_36px_70px_rgba(90,60,20,0.3)] focus-visible:-translate-y-2 focus-visible:rotate-0 focus-visible:scale-105 min-[981px]:max-w-[200px]"
        >
          <img
            src={`${BASE}img/rapport-senat-essentiel.jpg`}
            width={480}
            height={637}
            loading="lazy"
            alt={t('Senat.altCouverture')}
            className="h-auto w-full"
          />
        </a>
        <div>
          <p className="mb-3 text-[19px] font-semibold text-accent-fonce">{t('Senat.surtitre')}</p>
          <blockquote className="mb-3.5 max-w-[880px] font-serif text-[clamp(20px,1.9vw,25px)] leading-[1.45]">
            {t('Senat.texte')}
          </blockquote>
          <p className="mb-[22px] text-[14px] text-encre-doux">{t('Senat.source')}</p>
          <Bouton href={RAPPORT_SENAT} variante="bleu" externe>
            {t('Senat.bouton')}
          </Bouton>
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────
   Les avis, en bande qui défile. Une photo se dépose dans public/img/avis/
   et se déclare ici ; un clic sur la carte ouvre le site du domaine.
   ──────────────────────────────────────────── */

const AVIS: Array<{ id: 'avis1' | 'avis2' | 'avis3' | 'avis4'; photo?: string; site: string }> = [
  { id: 'avis1', photo: 'varambon.jpg', site: 'https://www.chateaudevarambon.fr/' },
  { id: 'avis2', photo: 'brie.jpg', site: 'https://chateaudebrie.fr/' },
  { id: 'avis3', photo: 'montastruc.jpg', site: 'https://montastruc.com/' },
  { id: 'avis4', photo: 'paley.jpg', site: 'https://www.chateaudepaley.com/' },
];

function CarteAvis({ id, photo, site, doublon }: (typeof AVIS)[number] & { doublon: boolean }) {
  const { t } = useTranslation();
  return (
    <a
      href={site}
      target="_blank"
      rel="noopener noreferrer"
      aria-hidden={doublon || undefined}
      // La copie de la boucle est cachée aux lecteurs d'écran : elle sort aussi
      // de l'ordre de tabulation, sinon chaque lien serait atteint deux fois.
      tabIndex={doublon ? -1 : undefined}
      className="carte-avis block no-underline mr-4 flex-[0_0_min(440px,80vw)] rounded-[14px] bg-white px-5 pb-6 pt-[22px] text-bleu sm:mr-6 sm:px-[26px] sm:pb-[26px] sm:pt-6"
    >
      <header className="mb-4 flex justify-between gap-4">
        <div>
          <h3 className="mb-1 font-sans text-[18px] font-bold">{t(`Avis.liste.${id}.nom`)}</h3>
          {/* Un avis signé par le seul domaine n'a pas de ligne de rôle. */}
          {t(`Avis.liste.${id}.role`) && (
            <p className="mb-2 text-[15px] text-encre-doux">{t(`Avis.liste.${id}.role`)}</p>
          )}
          <p className="text-[20px] leading-none tracking-[2px] text-[#f5b400]" aria-label={t('Avis.etoiles')}>
            ★★★★★
          </p>
        </div>
        <div
          role="img"
          aria-label={t(`Avis.liste.${id}.photoAlt`)}
          className="h-16 w-16 shrink-0 rounded-full bg-[#e8edf7] bg-cover bg-center sm:h-[76px] sm:w-[76px]"
          style={photo ? { backgroundImage: `url(${BASE}img/avis/${photo})` } : undefined}
        />
      </header>
      <blockquote className="text-[16px] leading-[1.6] text-bleu">{t(`Avis.liste.${id}.texte`)}</blockquote>
    </a>
  );
}

function Avis() {
  const { t } = useTranslation();
  return (
    <section className={`${SECTION} overflow-hidden bg-bleu text-white`}>
      <div className={COLONNE}>
        <TitreSection>{t('Avis.titre')}</TitreSection>
      </div>
      <div className="avis-bande mt-4 overflow-hidden py-7">
        {/* La liste deux fois : la boucle revient au début quand la première
            copie est sortie. La copie est cachée aux lecteurs d'écran. */}
        <div className="avis-defile flex w-max">
          {[false, true].map((doublon) =>
            AVIS.map((avis) => <CarteAvis key={`${avis.id}-${doublon}`} {...avis} doublon={doublon} />),
          )}
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────
   Appel final et questions
   ──────────────────────────────────────────── */

function AppelFinal() {
  const { t } = useTranslation();
  return (
    <section className="bg-white py-[100px] text-center text-encre">
      <div className={COLONNE}>
        <h2 className="mx-auto mb-8 max-w-[720px] font-serif text-[clamp(30px,3.4vw,42px)] font-normal leading-[1.15] tracking-[-0.01em] text-bleu">
          {t('AppelFinal.titre')}
        </h2>
        <RechercheMonument emplacement="final" />
        <p className="mt-4 text-[14px] text-encre-doux">{t('AppelFinal.reassurance')}</p>
      </div>
    </section>
  );
}

const QUESTIONS = ['public', 'nonProtege', 'financements', 'informatique', 'depot', 'sources'] as const;

function Faq() {
  const { t } = useTranslation();
  return (
    <section id="questions" className={`${SECTION} scroll-mt-20 bg-bleu text-white`}>
      <div className={COLONNE}>
        <TitreSection>{t('Faq.titre')}</TitreSection>
        <Questions
          surBleu
          questions={QUESTIONS.map((id) => ({
            id,
            question: t(`Faq.questions.${id}.question`),
            reponse: t(`Faq.questions.${id}.reponse`),
          }))}
        />
      </div>
    </section>
  );
}

export function Accueil() {
  return (
    <Gabarit page="accueil">
      <Hero />
      <VideoPresentation />
      <Fonctions />
      <Chiffres />
      <Citation />
      <RapportSenat />
      <Avis />
      <AppelFinal />
      <Faq />
    </Gabarit>
  );
}
