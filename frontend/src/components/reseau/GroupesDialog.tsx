import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ROUTES } from '@/constants/routes';
import type { CanalReseau } from '@/types';
import { reseauService } from '@/services/reseau.service';
import { PastilleCanal } from './elements';
import { Fenetre } from './Fenetre';
import { useGestes } from './gestes';
import { Icone } from './Icone';
import { useLibelles } from './libelles';

/**
 * « Trouver un groupe » : les groupes créés par les membres (un territoire, un
 * type de lieu, un chantier). On rejoint un groupe public d'un clic, on demande
 * à entrer dans un groupe privé, ou on crée le sien.
 */
export function GroupesDialog({ onFermer }: { onFermer: () => void }) {
  const { t } = useTranslation('reseau');
  const navigate = useNavigate();
  const libelles = useLibelles();
  const { erreur } = useGestes();
  const [groupes, setGroupes] = useState<CanalReseau[] | null>(null);
  const [creation, setCreation] = useState(false);
  const [nom, setNom] = useState('');
  const [description, setDescription] = useState('');
  const [prive, setPrive] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  const charger = () =>
    reseauService
      .groupes()
      .then(setGroupes)
      .catch(() => setGroupes([]));
  useEffect(() => {
    void charger();
  }, []);

  function ouvrir(canalId: string) {
    onFermer();
    navigate(ROUTES.RESEAU_CANAL(canalId));
  }

  async function rejoindre(groupe: CanalReseau) {
    try {
      const { etat } = await reseauService.rejoindre(groupe.id);
      if (etat === 'membre') {
        toast.success(t('groupes.rejoint'));
        await reseauService.chargerResume();
      } else {
        toast(t('groupes.demandeEnvoyee'));
      }
      await charger();
    } catch (e) {
      erreur(e);
    }
  }

  async function creer(e: FormEvent) {
    e.preventDefault();
    if (envoi) return;
    setEnvoi(true);
    try {
      const groupe = await reseauService.creerGroupe(nom.trim(), description.trim(), prive);
      await reseauService.chargerResume();
      toast.success(t('groupes.cree'));
      ouvrir(groupe.id);
    } catch (err) {
      erreur(err);
      setEnvoi(false);
    }
  }

  if (creation) {
    return (
      <Fenetre ouverte onFermer={onFermer} titre={t('groupes.creer.titre')} description={t('groupes.creer.texte')}>
        <form className="rz-form" style={{ marginTop: 16 }} onSubmit={(e) => void creer(e)}>
          <label className="rz-fl">
            {t('groupes.creer.nom')}
            <input
              value={nom}
              required
              maxLength={48}
              autoFocus
              placeholder={t('groupes.creer.nomExemple')}
              onChange={(e) => setNom(e.target.value)}
            />
          </label>
          <label className="rz-fl">
            {t('groupes.creer.description')}
            <input
              value={description}
              required
              maxLength={140}
              placeholder={t('groupes.creer.descriptionExemple')}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label className="rz-fl" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, fontWeight: 500 }}>
            <input type="checkbox" checked={prive} style={{ width: 'auto' }} onChange={(e) => setPrive(e.target.checked)} />
            {t('groupes.creer.prive')}
          </label>
          <div className="rz-row">
            <button className="rz-btn rz-b-line" type="button" onClick={() => setCreation(false)}>
              {t('commun.retour')}
            </button>
            <button className="rz-btn rz-b-acc" type="submit" disabled={envoi || !nom.trim() || !description.trim()}>
              {t('groupes.creer.action')}
            </button>
          </div>
        </form>
      </Fenetre>
    );
  }

  return (
    <Fenetre ouverte onFermer={onFermer} titre={t('groupes.titre')} description={t('groupes.texte')} large>
      <div className="rz-chlist">
        {(groupes ?? []).map((g) => (
          <div key={g.id} className="rz-chrow">
            <PastilleCanal canal={g} />
            <div>
              <b>
                {g.nom}
                {g.prive && <Icone nom="cadenas" className="rz-lock" />}
              </b>
              <small>{g.description}</small>
              <small>
                {[
                  g.createurId ? t('groupes.par', { nom: libelles.nomMembre(g.createurId) }) : '',
                  t('commun.nbMembres', { count: g.nbMembres ?? 0 }),
                  g.territoire,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </div>
            {g.monEtat === 'membre' ? (
              <button className="rz-btn rz-b-line rz-sm" type="button" onClick={() => ouvrir(g.id)}>
                {t('groupes.ouvrir')}
              </button>
            ) : g.monEtat === 'invite' ? (
              <button className="rz-btn rz-b-acc rz-sm" type="button" onClick={() => void rejoindre(g)}>
                {t('groupes.accepterInvitation')}
              </button>
            ) : g.monEtat === 'demande' ? (
              <button className="rz-btn rz-b-line rz-sm" type="button" disabled>
                {t('groupes.demandeEnCours')}
              </button>
            ) : (
              <button
                className={`rz-btn rz-sm ${g.prive ? 'rz-b-line' : 'rz-b-acc'}`}
                type="button"
                onClick={() => void rejoindre(g)}
              >
                {g.prive ? t('groupes.demander') : t('groupes.rejoindre')}
              </button>
            )}
          </div>
        ))}
        {groupes && groupes.length === 0 && <p style={{ color: 'var(--rz-mute)' }}>{t('groupes.vide')}</p>}
      </div>
      <div className="rz-row">
        <button className="rz-btn rz-b-line" type="button" onClick={onFermer}>
          {t('commun.fermer')}
        </button>
        <button className="rz-btn rz-b-or" type="button" onClick={() => setCreation(true)}>
          <Icone nom="plus" />
          {t('groupes.creer.titre')}
        </button>
      </div>
    </Fenetre>
  );
}
