import { useTranslation } from 'react-i18next';
import { BASE, MAILTO_CONTACT } from '../charte';
import { Bouton, BoutonEntree, COLONNE, EnTetePage, TitreSection } from './composants';
import { Gabarit } from './Gabarit';

const PARAGRAPHES = ['p1', 'p2', 'p3', 'p4', 'p5'] as const;

type IdMembre = 'paul' | 'felix' | 'henri';

/* Paul se présente en tête de page, à côté de son récit ; Félix et Henri plus bas. */
const PAUL = { id: 'paul', photo: 'team-paul.jpg' } as const;
const MEMBRES = [
  { id: 'felix', photo: 'team-felix.jpg' },
  { id: 'henri', photo: 'henri-danselme.jpg' },
] as const;

function CarteMembre({ id, photo }: { id: IdMembre; photo: string }) {
  const { t } = useTranslation();
  return (
    <figure className="m-0">
      <div className="mb-5 aspect-[4/5] max-w-[300px] overflow-hidden rounded-2xl bg-[#f1ece1]">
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
  );
}

/* La genèse, racontée par Paul, avec sa photo et sa présentation à côté. */
function Genese() {
  const { t } = useTranslation();
  return (
    <section className="pb-[72px] pt-[150px] sm:pt-40">
      <div className={COLONNE}>
        <EnTetePage surtitre={t('Equipe.surtitre')} titre={t('Equipe.titre')} />
        <div className="grid grid-cols-1 items-start gap-11 min-[981px]:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] min-[981px]:gap-[72px]">
          <div className="mx-auto w-full max-w-[380px] min-[981px]:sticky min-[981px]:top-28 min-[981px]:max-w-none">
            <CarteMembre {...PAUL} />
          </div>
          <div>
            {PARAGRAPHES.map((p) => (
              <p key={p} className="mb-[22px] max-w-[680px] font-serif text-[19px] leading-[1.7]">
                {t(`Equipe.genese.${p}`)}
              </p>
            ))}
          </div>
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
        <div className="mx-auto mt-[52px] grid max-w-[820px] grid-cols-1 gap-7 min-[641px]:grid-cols-2">
          {MEMBRES.map((m) => (
            <CarteMembre key={m.id} {...m} />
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
