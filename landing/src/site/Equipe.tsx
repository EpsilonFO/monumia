import { useTranslation } from 'react-i18next';
import { BASE, MAILTO_CONTACT } from '../charte';
import { Bouton, BoutonEntree, COLONNE, EnTetePage, TitreSection } from './composants';
import { Gabarit } from './Gabarit';

const REPERES = ['r1', 'r2', 'r3', 'r4', 'r5'] as const;

const MEMBRES = [
  { id: 'paul', photo: 'team-paul.jpg' },
  { id: 'felix', photo: 'team-felix.jpg' },
  { id: 'henri', photo: 'henri-danselme.jpg' },
] as const;

/* La genèse, racontée par Paul, et les repères datés à côté. */
function Genese() {
  const { t } = useTranslation();
  return (
    <section className="pb-[72px] pt-[150px] sm:pt-40">
      <div className={COLONNE}>
        <EnTetePage surtitre={t('Equipe.surtitre')} titre={t('Equipe.titre')} />
        <div className="grid grid-cols-1 items-start gap-11 min-[981px]:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)] min-[981px]:gap-[72px]">
          <div>
            {(['p1', 'p2', 'p3'] as const).map((p) => (
              <p key={p} className="mb-[22px] max-w-[660px] font-serif text-[20px] leading-[1.65]">
                {t(`Equipe.genese.${p}`)}
              </p>
            ))}
            <p className="text-[15px] text-encre-doux">{t('Equipe.genese.signature')}</p>
          </div>
          <ol aria-label={t('Equipe.reperes.aria')} className="m-0 list-none border-l border-trait p-0">
            {REPERES.map((r) => (
              <li
                key={r}
                className="relative pb-7 pl-7 before:absolute before:-left-1.5 before:top-[7px] before:h-[11px] before:w-[11px] before:rounded-full before:border-2 before:border-accent before:bg-creme before:content-['']"
              >
                <time className="mb-1 block text-[13px] font-semibold text-bleu">{t(`Equipe.reperes.liste.${r}.date`)}</time>
                <span className="text-[15px] text-encre">{t(`Equipe.reperes.liste.${r}.texte`)}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function Membres() {
  const { t } = useTranslation();
  return (
    <section className="border-y border-trait bg-papier py-[72px] sm:py-[104px]">
      <div className={COLONNE}>
        <TitreSection>{t('Equipe.titreMembres')}</TitreSection>
        <div aria-hidden="true" className="mx-auto mt-[18px] h-0.5 w-11 bg-accent" />
        <div className="mt-[52px] grid grid-cols-1 gap-7 min-[641px]:grid-cols-2 min-[981px]:grid-cols-3">
          {MEMBRES.map(({ id, photo }) => (
            <figure key={id} className="m-0">
              <div className="mb-5 aspect-[4/5] overflow-hidden rounded-2xl bg-[#f1ece1]">
                <img
                  src={`${BASE}img/${photo}`}
                  alt={t(`Equipe.membres.${id}.alt`)}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </div>
              <h3 className="mb-1 font-serif text-[24px] font-normal">{t(`Equipe.membres.${id}.nom`)}</h3>
              <p className="mb-2.5 text-[15px] font-semibold text-accent">{t(`Equipe.membres.${id}.role`)}</p>
              <p className="text-[15px] text-encre-doux">{t(`Equipe.membres.${id}.texte`)}</p>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}

function Devise() {
  const { t } = useTranslation();
  return (
    <section className="py-[72px] sm:py-[104px]">
      <div className={COLONNE}>
        <p className="mx-auto max-w-[760px] text-center font-serif text-[clamp(26px,3vw,36px)] leading-[1.3]">
          {t('Equipe.devise')}
        </p>
        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-[72px] gap-y-6 py-[34px]">
          <figure className="m-0 flex flex-col items-center gap-1.5">
            <img src={`${BASE}img/logos/demeure-historique.png`} alt="La Demeure Historique" className="h-11 w-auto" />
            <figcaption className="text-[11px] text-encre-doux">{t('Equipe.partenaires.demeureHistorique')}</figcaption>
          </figure>
          <figure className="m-0 flex flex-col items-center gap-1.5">
            <img src={`${BASE}img/logos/french-tech.png`} alt="La French Tech Saint-Étienne Lyon" className="h-11 w-auto" />
          </figure>
          <figure className="m-0 flex flex-col items-center gap-1.5">
            <img src={`${BASE}img/logos/emlyon-venture-labs.png`} alt="emlyon venture labs" className="h-11 w-11 rounded-lg" />
          </figure>
        </div>
        <div className="mt-11 flex flex-wrap justify-center gap-3">
          <BoutonEntree>{t('Equipe.trouver')}</BoutonEntree>
          <Bouton href={MAILTO_CONTACT} variante="contour">
            {t('Equipe.ecrire')}
          </Bouton>
        </div>
      </div>
    </section>
  );
}

export function Equipe() {
  return (
    <Gabarit page="equipe">
      <Genese />
      <Membres />
      <Devise />
    </Gabarit>
  );
}
