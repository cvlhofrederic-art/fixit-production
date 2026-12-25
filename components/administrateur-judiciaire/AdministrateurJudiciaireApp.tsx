'use client'

import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react'
import { Shell } from '@/components/administrateur-judiciaire/shell/Shell'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'
import { ToastProvider } from '@/components/administrateur-judiciaire/ui/toast'
import {
  ajouterCompteBancaireDemo,
  initialiserBaseDemo,
  mettreAJourHonorairesDemo,
  mettreAJourMandatsDemo,
  mettreAJourProrogationDemo,
} from '@/lib/administrateur-judiciaire/db/seed-demo'
import { demanderStockagePersistant } from '@/lib/administrateur-judiciaire/db/stockage-persistant'
import { MODE_ACTIF } from '@/lib/administrateur-judiciaire/mode'

/**
 * Racine de la succursale Administrateur Judiciaire (chargée côté client uniquement par ChargeurApplication).
 * Comme la maquette : la base locale est initialisée (démonstration si nécessaire), puis l'application est rendue,
 * même si l'initialisation échoue (simple avertissement en console).
 * En mode données réelles, le stockage persistant est demandé au navigateur (décision du 16/12/2026 du responsable du
 * projet), SANS attendre sa réponse : certains navigateurs ouvrent une fenêtre d'autorisation et ne répondent qu'après
 * le choix de l'utilisateur, qui peut l'ignorer. L'état se lit dans l'écran « Sauvegarde ». Le mode est celui de la page
 * (MODE_ACTIF, qui a nommé la base), pas la clé relue dans le stockage, qu'un autre onglet a pu changer.
 */

/** Démarrage mémorisé au niveau du module : un seul lancement, même avec le double effet du StrictMode. */
let demarrage: Promise<void> | null = null

/** Initialise la base locale une seule fois ; la promesse est toujours tenue (l'échec est seulement signalé). */
export function demarrerApplication(): Promise<void> {
  if (!demarrage) {
    // Jamais rejetée (stockage-persistant.ts) et volontairement non attendue.
    void demanderStockagePersistant(MODE_ACTIF)
    demarrage = initialiserBaseDemo()
      .then(ajouterCompteBancaireDemo)
      .then(mettreAJourMandatsDemo)
      .then(mettreAJourProrogationDemo)
      .then(mettreAJourHonorairesDemo)
      .catch((erreur: unknown) => {
        console.warn('VitFix · base locale indisponible :', erreur)
      })
  }
  return demarrage
}

/** Réservé aux tests : oublie le démarrage mémorisé pour en refaire un sur une base vidée ; sans effet sur l'application. */
export function reinitialiserDemarrageEnTest(): void {
  demarrage = null
}

interface ErrorBoundaryState {
  erreur: Error | null
}

/**
 * Garde d'erreur de rendu (absente de la maquette) : transparente tant qu'aucune erreur ne survient (aucun nœud DOM
 * ajouté) ; sinon, un message remplace l'application, là où la maquette laissait une page vide.
 */
class ErrorBoundary extends Component<{ children?: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { erreur: null }

  static getDerivedStateFromError(erreur: Error): ErrorBoundaryState {
    return { erreur }
  }

  componentDidCatch(erreur: Error, info: ErrorInfo): void {
    console.error("VitFix · erreur d'affichage :", erreur, info.componentStack)
  }

  render() {
    if (this.state.erreur)
      return (
        <div className="alert warn" role="alert">
          <Icon name="alert" />
          <div>
            <b>Une erreur est survenue</b>
            <p>L&apos;application n&apos;a pas pu s&apos;afficher. Rechargez la page pour reprendre.</p>
          </div>
        </div>
      )
    return this.props.children
  }
}

export default function AdministrateurJudiciaireApp() {
  // Rien n'est rendu avant la fin de l'initialisation (le #root de la maquette restait vide jusque-là).
  const [prete, setPrete] = useState(false)

  useEffect(() => {
    let monte = true
    void demarrerApplication().finally(() => {
      if (monte) setPrete(true)
    })
    return () => {
      monte = false
    }
  }, [])

  if (!prete) return null
  return (
    <ErrorBoundary>
      <ToastProvider>
        <Shell />
      </ToastProvider>
    </ErrorBoundary>
  )
}
