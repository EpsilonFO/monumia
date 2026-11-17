import { useTranslation } from 'react-i18next';
import { MAILTO_CONTACT } from '../charte';
import { Bouton, BoutonEntree, COLONNE, EnTetePage, Questions, TitreSection } from './composants';
import { Gabarit } from './Gabarit';

/* Les trois offres, dans l'ordre de services/offres.py et lib/offres.ts.
   Aucun prix ici : les offres payantes se négocient (PLANS_VENDABLES vide). */
const OFFRES = [
  {
    id: 'decouverte',
    avantages: [
      'Offres.decouverte.avantages.monument',
      'Offres.decouverte.avantages.detail',
      'Offres.decouverte.avantages.prix',
      'Offres.decouverte.avantages.documents',
    ],
  },
  {
    id: 'veille',
    avantages: [
      'Offres.veille.avantages.projets',
      'Offres.veille.avantages.alertes',
      'Offres.veille.avantages.aVenir',
      'Offres.veille.avantages.equipe',
    ],
  },
  {
    id: 'multi',
    avantages: [
      'Offres.multi.avantages.monuments',
      'Offres.multi.avantages.calendrier',
      'Offres.multi.avantages.documents',
    ],
  },
] as const;

type Offre = (typeof OFFRES)[number];

/* Une puce cochée : un V orange dessiné par deux bordures. */
const PUCE =
  "relative mb-2.5 pl-[26px] before:absolute before:left-0 before:top-[7px] before:h-2 before:w-3.5 before:-rotate-45 before:border-b-2 before:border-l-2 before:border-accent before:content-['']";

function CarteOffre({ offre }: { offre: Offre }) {
  const { t } = useTranslation();
  const misEnAvant = offre.id === 'veille';
  return (
    <article
      className={`relative flex flex-col rounded-2xl bg-white ${
        misEnAvant ? 'border-2 border-accent p-[31px]' : 'border border-trait p-8'
      }`}
    >
      {misEnAvant && (
        <span className="absolute -top-[13px] left-7 rounded-full bg-accent px-3 py-1 text-[12px] font-bold text-white">
          {t('Offres.badge')}
        </span>
      )}
      <h3 className="font-serif text-[26px] font-normal">{t(`Offres.${offre.id}.nom`)}</h3>
      <p className="mb-5 mt-1 text-[15px] text-encre-doux">{t(`Offres.${offre.id}.pour`)}</p>
      <p className="mb-[18px] font-semibold">{t(`Offres.${offre.id}.accroche`)}</p>
      <ul className="m-0 mb-7 flex-1 list-none p-0 text-[15px] text-encre-doux">
        {offre.avantages.map((a) => (
          <li key={a} className={PUCE}>
            {t(a)}
          </li>
        ))}
      </ul>
      {offre.id === 'decouverte' ? (
        <BoutonEntree>{t('Offres.decouverte.bouton')}</BoutonEntree>
      ) : (
        <Bouton href={MAILTO_CONTACT} variante={offre.id === 'veille' ? 'orange' : 'contour'}>
          {t('Commun.nousContacter')}
        </Bouton>
      )}
    </article>
  );
}

const QUESTIONS = ['cout', 'projet'] as const;

export function Offres() {
  const { t } = useTranslation();
  return (
    <Gabarit page="offres">
      <section className="pb-[104px] pt-[150px] sm:pt-40">
        <div className={COLONNE}>
          <EnTetePage centre surtitre={t('Offres.surtitre')} titre={t('Offres.titre')} />
          <p className="mx-auto max-w-[620px] text-center text-encre-doux">{t('Offres.intro')}</p>
          <div className="mt-[52px] grid grid-cols-1 items-stretch gap-6 min-[641px]:grid-cols-2 min-[981px]:grid-cols-3">
            {OFFRES.map((offre) => (
              <CarteOffre key={offre.id} offre={offre} />
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-trait bg-papier py-[72px] sm:py-[104px]">
        <div className={COLONNE}>
          <TitreSection>{t('Offres.faq.titre')}</TitreSection>
          <Questions
            questions={QUESTIONS.map((id) => ({
              id,
              question: t(`Offres.faq.questions.${id}.question`),
              reponse: t(`Offres.faq.questions.${id}.reponse`),
            }))}
          />
        </div>
      </section>
    </Gabarit>
  );
}
