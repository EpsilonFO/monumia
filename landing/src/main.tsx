import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { CHEMINS } from './charte'
import { initialiserI18n } from './i18n'
import { CguPage, PrivacyPage } from './LegalPages'
import { Accueil } from './site/Accueil'
import { Equipe } from './site/Equipe'
import { Offres } from './site/Offres'

// Routeur minimal : le fallback SPA de nginx sert index.html pour toute route,
// on choisit ici la page à afficher selon le chemin. Pas de dépendance ajoutée.
// Une route inconnue retombe sur l'accueil.
const strip = (p: string) => p.replace(/\/+$/, '')
const path = strip(window.location.pathname)

function pageForPath() {
  switch (path) {
    case strip(CHEMINS.offres):
      return <Offres />
    case strip(CHEMINS.equipe):
      return <Equipe />
    case strip(CHEMINS.cgu):
      return <CguPage />
    case strip(CHEMINS.confidentialite):
      return <PrivacyPage />
    default:
      return <Accueil />
  }
}

// La langue doit être prête avant le premier rendu (cf. src/i18n).
void initialiserI18n().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {pageForPath()}
    </StrictMode>,
  )
})
