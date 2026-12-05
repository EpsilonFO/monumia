import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { CarteMembre, MaCarte, SaisieCarte } from '@/types';
import {
  DOMAINES, GENRES_LIEU, nomDeLieuPropose, prenomDe, PROTECTIONS, saisieDepuis,
  type Domaine, type GenreLieu,
} from '@/lib/reseau';
import { reseauService } from '@/services/reseau.service';
import { useReseauStore } from '@/stores/useReseauStore';
import { ChampCommune } from './ChampCommune';
import { ChoixDomaines } from './Entree';
import { Fenetre } from './Fenetre';
import { useGestes } from './gestes';
import { Icone } from './Icone';
import { QuestionsParcours, type Parcours } from './QuestionsParcours';

/**
 * Enregistre une partie de sa carte. `PUT /reseau/moi` remplace tout : on
 * repart donc de la carte entière, à laquelle on applique ce qui a changé.
 */
function useEnregistrer(moi: MaCarte, onFait: () => void) {
  const { apresGains, erreur } = useGestes();
  const [envoi, setEnvoi] = useState(false);
  async function enregistrer(partiel: Partial<SaisieCarte>, message: string) {
    if (envoi) return;
    setEnvoi(true);
    try {
      const premierParcours = Boolean(partiel.parcoursFait) && !moi.parcoursFait;
      await reseauService.enregistrerMoi({ ...saisieDepuis(moi), ...partiel });
      // La commune ou le type de lieu ont pu changer : les discussions aussi.
      void reseauService.rafraichir().catch(() => undefined);
      if (premierParcours) apresGains(['parcours']);
      else toast.success(message);
      onFait();
    } catch (e) {
      erreur(e);
    } finally {
      setEnvoi(false);
    }
  }
  return { enregistrer, envoi };
}

function Pied({ onFermer, envoi, libelle, pret = true }: { onFermer: () => void; envoi: boolean; libelle: string; pret?: boolean }) {
  const { t } = useTranslation('reseau');
  return (
    <div className="rz-row">
      <button className="rz-btn rz-b-line" type="button" onClick={onFermer}>
        {t('commun.annuler')}
      </button>
      <button className="rz-btn rz-b-acc" type="submit" disabled={envoi || !pret}>
        {libelle}
      </button>
    </div>
  );
}

function Formulaire({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  return (
    <form
      className="rz-form"
      style={{ marginTop: 16 }}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  );
}

/** « Modifier le profil » : ce que les autres voient de soi et de son lieu. */
export function ModifierProfilDialog({ moi, onFermer }: { moi: MaCarte; onFermer: () => void }) {
  const { t } = useTranslation('reseau');
  const { enregistrer, envoi } = useEnregistrer(moi, onFermer);
  const [nom, setNom] = useState(moi.nom);
  const [lieu, setLieu] = useState(moi.lieu);
  const [codeInsee, setCodeInsee] = useState(moi.codeInsee);
  const [communeChangee, setCommuneChangee] = useState(false);
  const [genreLieu, setGenreLieu] = useState<GenreLieu>(moi.genreLieu);
  const [protection, setProtection] = useState(moi.protection);
  const [bio, setBio] = useState(moi.bio);
  const [site, setSite] = useState(moi.site);

  // « Château » à Paley : on propose « Château de Paley », sans l'imposer.
  const suggestion = communeChangee ? lieu.trim() : nomDeLieuPropose(lieu, moi.commune);

  // Les autres monuments du compte, à présenter en plus du lieu principal.
  const candidats = useReseauStore((s) => s.lieux).filter((l) => l.monumentId !== moi.monumentId);
  const [autres, setAutres] = useState<string[]>(() =>
    moi.autresLieux.map((l) => l.monumentId).filter((id): id is string => Boolean(id)),
  );
  const [nomsAutres, setNomsAutres] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(candidats.map((l) => [l.monumentId, nomDeLieuPropose(l.lieu, l.commune)])),
    ...Object.fromEntries(moi.autresLieux.filter((l) => l.monumentId).map((l) => [l.monumentId, l.lieu])),
  }));
  const nomAutre = (id: string) => (nomsAutres[id] ?? '').trim();

  return (
    <Fenetre ouverte onFermer={onFermer} titre={t('profil.modifier.titre')} description={t('profil.modifier.texte')} large>
      <Formulaire
        onSubmit={() =>
          void enregistrer(
            {
              nom: nom.trim(),
              lieu: lieu.trim(),
              codeInsee,
              // Une commune choisie à la main détache la carte du monument, dont
              // le serveur reprendrait sinon la commune.
              monumentId: communeChangee ? null : moi.monumentId,
              genreLieu,
              protection,
              bio,
              site,
              autresLieux: autres.map((id) => ({ monumentId: id, lieu: nomAutre(id) })),
            },
            t('profil.modifier.fait'),
          )
        }
      >
        <div className="rz-two">
          <label className="rz-fl">
            {t('entree.nom')}
            <input value={nom} maxLength={80} required onChange={(e) => setNom(e.target.value)} />
          </label>
          <label className="rz-fl">
            {t('entree.lieu')}
            <input value={lieu} maxLength={120} required onChange={(e) => setLieu(e.target.value)} />
            {suggestion !== lieu.trim() && (
              <button type="button" className="rz-lnk" onClick={() => setLieu(suggestion)}>
                {t('profil.modifier.suggestionNom', { nom: suggestion })}
              </button>
            )}
          </label>
        </div>
        <div className="rz-fl">
          {t('entree.commune')}
          <ChampCommune
            libelle={moi.commune ? `${moi.commune} (${moi.departementNum})` : ''}
            codeInsee={codeInsee}
            onChoix={(c) => {
              setCodeInsee(c.codeInsee);
              setCommuneChangee(true);
            }}
          />
        </div>
        <div className="rz-two">
          <label className="rz-fl">
            {t('entree.typeLieu')}
            <select value={genreLieu} onChange={(e) => setGenreLieu(e.target.value as GenreLieu)}>
              {GENRES_LIEU.map((g) => (
                <option key={g} value={g}>
                  {t(`genresLieu.${g}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="rz-fl">
            {t('profil.modifier.protection')}
            <select value={protection} onChange={(e) => setProtection(e.target.value)}>
              {PROTECTIONS.map((p) => (
                <option key={p} value={p}>
                  {t(`protections.${p}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {candidats.length > 0 && (
          <div className="rz-fl">
            {t('profil.modifier.autresLieux')}
            <small className="rz-aide">{t('profil.modifier.autresLieuxTexte')}</small>
            <div className="rz-lieux">
              {candidats.map((l) => {
                const coche = autres.includes(l.monumentId);
                return (
                  <div key={l.monumentId} className={`rz-lieu-c${coche ? ' rz-on' : ''}`}>
                    <button
                      type="button"
                      className="rz-lieu-t"
                      aria-pressed={coche}
                      onClick={() =>
                        setAutres(coche ? autres.filter((id) => id !== l.monumentId) : [...autres, l.monumentId])
                      }
                    >
                      <span className="rz-case" aria-hidden="true">
                        {coche && <Icone nom="coche" />}
                      </span>
                      <span>
                        <b>{l.lieu}</b>
                        <small>{[l.commune, l.departement].filter(Boolean).join(', ')}</small>
                      </span>
                    </button>
                    {coche && (
                      <div className="rz-lieu-n">
                        <label className="rz-field">
                          {t('entree.nomReseau')}
                          <input
                            value={nomsAutres[l.monumentId] ?? ''}
                            maxLength={120}
                            onChange={(e) => setNomsAutres((n) => ({ ...n, [l.monumentId]: e.target.value }))}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <label className="rz-fl">
          {t('profil.modifier.bio')}
          <textarea
            rows={3}
            value={bio}
            maxLength={1200}
            placeholder={t('profil.modifier.bioExemple')}
            onChange={(e) => setBio(e.target.value)}
          />
        </label>
        <label className="rz-fl">
          {t('profil.modifier.site')}
          <input
            value={site}
            maxLength={200}
            inputMode="url"
            placeholder={t('profil.modifier.siteExemple')}
            onChange={(e) => setSite(e.target.value)}
          />
        </label>
        <Pied onFermer={onFermer} envoi={envoi} libelle={t('commun.enregistrer')} pret={Boolean(nom.trim() && lieu.trim()) && autres.every((id) => nomAutre(id))} />
      </Formulaire>
    </Fenetre>
  );
}

/** « Le parcours de votre lieu » : le questionnaire de l'entrée, modifiable ensuite. */
export function ParcoursDialog({ moi, onFermer }: { moi: MaCarte; onFermer: () => void }) {
  const { t } = useTranslation('reseau');
  const { enregistrer, envoi } = useEnregistrer(moi, onFermer);
  const [parcours, setParcours] = useState<Parcours>({
    statut: moi.statut,
    travaux: moi.travaux,
    aides: moi.aides,
    ouverture: moi.ouverture,
    epoque: moi.epoque,
    prochainChantier: moi.prochainChantier,
  });
  return (
    <Fenetre ouverte onFermer={onFermer} titre={t('profil.parcours.dialogue')} description={t('profil.parcours.texte')} large>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void enregistrer({ ...parcours, parcoursFait: true }, t('profil.parcours.fait'));
        }}
      >
        <QuestionsParcours valeur={parcours} onChange={(partiel) => setParcours((p) => ({ ...p, ...partiel }))} />
        <Pied onFermer={onFermer} envoi={envoi} libelle={t('commun.enregistrer')} />
      </form>
    </Fenetre>
  );
}

/** Mettre à jour ce qu'on cherche et ce qu'on apporte, quand ses projets changent. */
export function ChercheApporteDialog({ moi, onFermer }: { moi: MaCarte; onFermer: () => void }) {
  const { t } = useTranslation('reseau');
  const { enregistrer, envoi } = useEnregistrer(moi, onFermer);
  const [cherche, setCherche] = useState<Domaine[]>(moi.cherche);
  const [apporte, setApporte] = useState<Domaine[]>(moi.apporte);
  const [cherchePhrase, setCherchePhrase] = useState(moi.cherchePhrase);
  const [apportePhrase, setApportePhrase] = useState(moi.apportePhrase);
  return (
    <Fenetre ouverte onFermer={onFermer} titre={t('profil.echange.titre')} description={t('profil.echange.texte')} large>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void enregistrer({ cherche, apporte, cherchePhrase, apportePhrase }, t('profil.modifier.fait'));
        }}
      >
        <div className="rz-qq">
          <b>{t('entree.chercheTitre')}</b>
          <ChoixDomaines valeur={cherche} variante="seek" onChange={setCherche} />
        </div>
        <label className="rz-field">
          {t('entree.cherchePhrase')}
          <input
            value={cherchePhrase}
            maxLength={200}
            placeholder={t('entree.cherchePhraseExemple')}
            onChange={(e) => setCherchePhrase(e.target.value)}
          />
        </label>
        <div className="rz-qq">
          <b>{t('entree.apporteTitre')}</b>
          <ChoixDomaines valeur={apporte} variante="give" onChange={setApporte} />
        </div>
        <label className="rz-field">
          {t('entree.apportePhrase')}
          <input
            value={apportePhrase}
            maxLength={200}
            placeholder={t('entree.apportePhraseExemple')}
            onChange={(e) => setApportePhrase(e.target.value)}
          />
        </label>
        <Pied
          onFermer={onFermer}
          envoi={envoi}
          libelle={t('commun.enregistrer')}
          pret={cherche.length > 0}
        />
      </form>
    </Fenetre>
  );
}

/** Recommander un membre : en une phrase, ce qu'il a apporté, sur quel sujet. */
export function RecommanderDialog({
  cible,
  onFermer,
  onFait,
}: {
  cible: CarteMembre;
  onFermer: () => void;
  onFait: () => void;
}) {
  const { t } = useTranslation('reseau');
  const { erreur } = useGestes();
  // Ses sujets d'abord : c'est le plus souvent là-dessus qu'on le recommande.
  const sujets = [...cible.apporte, ...DOMAINES.filter((d) => !cible.apporte.includes(d))];
  const [domaine, setDomaine] = useState<Domaine>(sujets[0]);
  const [texte, setTexte] = useState('');
  const [envoi, setEnvoi] = useState(false);

  async function publier() {
    const propre = texte.trim();
    if (!propre || envoi) return;
    setEnvoi(true);
    try {
      await reseauService.recommander(cible.userId, domaine, propre);
      toast.success(t('profil.recommander.fait', { prenom: prenomDe(cible.nom) }));
      onFait();
      onFermer();
    } catch (e) {
      erreur(e);
      setEnvoi(false);
    }
  }

  return (
    <Fenetre
      ouverte
      onFermer={onFermer}
      titre={t('profil.recommander.titre', { nom: cible.nom })}
      description={t('profil.recommander.texte')}
    >
      <Formulaire onSubmit={() => void publier()}>
        <label className="rz-fl">
          {t('profil.recommander.sujet')}
          <select value={domaine} onChange={(e) => setDomaine(e.target.value as Domaine)}>
            {sujets.map((d) => (
              <option key={d} value={d}>
                {t(`domaines.${d}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="rz-fl">
          {t('profil.recommander.champ')}
          <textarea
            rows={3}
            value={texte}
            maxLength={600}
            required
            placeholder={t('profil.recommander.exemple')}
            onChange={(e) => setTexte(e.target.value)}
          />
        </label>
        <Pied onFermer={onFermer} envoi={envoi} libelle={t('profil.recommander.publier')} pret={Boolean(texte.trim())} />
      </Formulaire>
    </Fenetre>
  );
}
