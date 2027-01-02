import { Alert } from '@/components/administrateur-judiciaire/ui/Alert'
import { PageHead } from '@/components/administrateur-judiciaire/ui/PageHead'

/**
 * Écran « Encaissements » en démonstration (décision du 17/12/2026 du responsable du projet, point 3) : écran expliqué,
 * rien n'est lu ni écrit. L'alerte reprend celle de la démonstration de l'écran des sinistres. Texte à valider sur
 * captures.
 */
export function EncaissementsDemo() {
  return (
    <>
      <PageHead eyebrow="Comptabilité & finances" title="Encaissements" lede="Paiements des copropriétaires, rejets de la banque et annulations pour erreur de saisie." />
      <Alert kind="" icon="info" title="Démonstration : rien n’est enregistré">
        En démonstration, cet écran ne lit ni n’écrit la base locale. En mode « Données réelles », il saisit les paiements des copropriétaires, les rejets de la
        banque et les annulations pour erreur de saisie, avec un aperçu avant chaque écriture.
      </Alert>
    </>
  )
}
