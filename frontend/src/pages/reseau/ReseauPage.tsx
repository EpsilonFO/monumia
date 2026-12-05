import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ROUTES } from '@/constants/routes';
import { BarreReseau } from '@/components/reseau/BarreReseau';
import { CarteMembres } from '@/components/reseau/CarteMembres';
import { ReseauUiContext, type Panneau, type ReseauUi } from '@/components/reseau/contexte';
import { lireDernierePage, memoriserDernierePage } from '@/components/reseau/dernierePage';
import { Bandeau } from '@/components/reseau/EnTete';
import { Entree } from '@/components/reseau/Entree';
import { FilCanal } from '@/components/reseau/FilCanal';
import { GroupesDialog } from '@/components/reseau/GroupesDialog';
import { InfosReseau, PartagerInfoDialog } from '@/components/reseau/InfosReseau';
import { InviterDialog } from '@/components/reseau/InviterDialog';
import { PanneauReseau } from '@/components/reseau/Panneaux';
import { PourVous } from '@/components/reseau/PourVous';
import { ProfilMembre } from '@/components/reseau/ProfilMembre';
import { Recherche } from '@/components/reseau/Recherche';
import { reseauService } from '@/services/reseau.service';
import { useReseauStore } from '@/stores/useReseauStore';
import '@/components/reseau/reseau.css';

/** Pas de temps réel dans cette version : la barre latérale est relue à ce rythme. */
const RELECTURE_RESUME_MS = 20_000;

function Attente({ message }: { message?: string }) {
  return (
    <div className="rz">
      <div className="rz-squelette" role="status" aria-live="polite">
        {message ? (
          <p style={{ color: 'var(--rz-mute)' }}>{message}</p>
        ) : (
          <>
            <i style={{ width: '30%' }} />
            <i style={{ width: '62%' }} />
            <i style={{ width: '48%' }} />
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Monumia Réseau : l'espace d'entraide entre membres. Trois temps : on lit sa
 * carte ; sans carte, on passe par l'entrée ; avec, on charge l'annuaire et la
 * barre latérale, puis on ouvre l'espace.
 */
export function ReseauPage() {
  const { t } = useTranslation('reseau');
  const charge = useReseauStore((s) => s.charge);
  const moi = useReseauStore((s) => s.moi);
  const pret = useReseauStore((s) => Boolean(s.resume) && s.membres.length > 0);
  const [panne, setPanne] = useState(false);
  const membreId = moi?.userId;

  useEffect(() => {
    reseauService.chargerMoi().catch(() => setPanne(true));
    // L'espace montre les données d'autres membres : rien n'en reste en mémoire en sortant.
    return () => useReseauStore.getState().vider();
  }, []);

  useEffect(() => {
    if (!membreId) return;
    reseauService.rafraichir().catch(() => setPanne(true));
    const minuterie = window.setInterval(() => {
      if (document.visibilityState === 'visible') void reseauService.chargerResume().catch(() => undefined);
    }, RELECTURE_RESUME_MS);
    return () => window.clearInterval(minuterie);
  }, [membreId]);

  if (panne && !pret) return <Attente message={t('commun.panne')} />;
  if (!charge) return <Attente />;
  if (!moi) return <Entree />;
  if (!pret) return <Attente />;
  return <Espace />;
}

/**
 * Repasser par l'onglet « Réseau » après un détour dans l'application ramène à
 * l'écran qu'on avait quitté. Ne vaut qu'à l'entrée dans l'espace : une fois
 * dedans, « Pour vous » reste « Pour vous ».
 */
function Espace() {
  const location = useLocation();
  const moiId = useReseauStore((s) => s.moi?.userId ?? '');
  const [entree] = useState(() => ({
    cle: location.key,
    retour: location.pathname === ROUTES.RESEAU ? lireDernierePage(moiId) : null,
  }));
  const revient = entree.retour !== null && location.key === entree.cle;

  useEffect(() => {
    if (!revient) memoriserDernierePage(moiId, location.pathname);
  }, [revient, moiId, location.pathname]);

  if (revient && entree.retour) return <Navigate to={entree.retour} replace />;
  return <EspaceOuvert />;
}

function EspaceOuvert() {
  const { pathname } = useLocation();
  const [panneau, setPanneau] = useState<Panneau | null>(null);
  const [navOuverte, setNavOuverte] = useState(false);
  const [recherche, setRechercheEtat] = useState({ q: '', chemin: pathname });
  const [groupes, setGroupes] = useState(false);
  const [partage, setPartage] = useState(false);
  const [invitation, setInvitation] = useState<string | null>(null);
  const [titreEl, setTitreEl] = useState<HTMLElement | null>(null);
  const [membresEl, setMembresEl] = useState<HTMLElement | null>(null);

  const ouvrirPanneau = useCallback((p: Panneau) => setPanneau(p), []);
  const fermerPanneau = useCallback(() => setPanneau(null), []);
  const setRecherche = useCallback((q: string) => setRechercheEtat({ q, chemin: pathname }), [pathname]);
  const ouvrirGroupes = useCallback(() => {
    setNavOuverte(false);
    setGroupes(true);
  }, []);
  const ouvrirPartage = useCallback(() => setPartage(true), []);
  const ouvrirInvitation = useCallback((canalId: string) => setInvitation(canalId), []);

  // Une recherche ne vaut que pour l'écran où elle a été tapée : naviguer la referme.
  const q = recherche.chemin === pathname ? recherche.q : '';
  const cherche = q.trim().length >= 2;

  const ui = useMemo<ReseauUi>(
    () => ({
      panneau,
      ouvrirPanneau,
      fermerPanneau,
      navOuverte,
      setNavOuverte,
      recherche: q,
      setRecherche,
      ouvrirGroupes,
      ouvrirPartage,
      ouvrirInvitation,
      titreEl,
      membresEl,
    }),
    [panneau, ouvrirPanneau, fermerPanneau, navOuverte, q, setRecherche, ouvrirGroupes, ouvrirPartage, ouvrirInvitation, titreEl, membresEl],
  );

  // Échap ferme le panneau de droite, sauf si une fenêtre est ouverte (elle le prend pour elle).
  useEffect(() => {
    if (!panneau) return;
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[role="dialog"]')) setPanneau(null);
    };
    document.addEventListener('keydown', surTouche);
    return () => document.removeEventListener('keydown', surTouche);
  }, [panneau]);

  const classes = ['rz-app'];
  if (panneau) classes.push('rz-panel-open');
  if (navOuverte) classes.push('rz-nav-open');

  return (
    <ReseauUiContext.Provider value={ui}>
      <div className="rz">
        <div className={classes.join(' ')}>
          <BarreReseau />
          <div className="rz-voile" onClick={() => setNavOuverte(false)} aria-hidden="true" />
          <section className="rz-main">
            <Bandeau
              sansRecherche={pathname === ROUTES.RESEAU_CARTE}
              titreRef={setTitreEl}
              membresRef={setMembresEl}
            />
            {cherche ? (
              <Recherche q={q.trim()} />
            ) : (
              <Routes>
                <Route index element={<PourVous />} />
                <Route path="infos" element={<InfosReseau />} />
                <Route path="carte" element={<CarteMembres />} />
                <Route path="c/:canalId" element={<FilCanal />} />
                <Route path="membres/:membreId" element={<ProfilMembre />} />
                <Route path="*" element={<Navigate to={ROUTES.RESEAU} replace />} />
              </Routes>
            )}
          </section>
          <PanneauReseau />
        </div>
      </div>
      {groupes && <GroupesDialog onFermer={() => setGroupes(false)} />}
      <PartagerInfoDialog ouverte={partage} onFermer={() => setPartage(false)} />
      {invitation && <InviterDialog canalId={invitation} onFermer={() => setInvitation(null)} />}
    </ReseauUiContext.Provider>
  );
}
