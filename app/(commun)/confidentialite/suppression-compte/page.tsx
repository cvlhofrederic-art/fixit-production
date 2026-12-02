import SuppressionCompte, { metadonneesSuppressionCompte } from '@/components/legal/SuppressionCompte'

// Page publique de suppression du compte Vitfix Pro (exigence Google Play), servie sous
// /fr/confidentialite/suppression-compte/ par réécriture (next.config.ts) : lisible sans connexion, jamais indexée,
// hors sitemap, sans hreflang. Jumelle portugaise : app/pt/privacidade/eliminar-conta/.
export const metadata = metadonneesSuppressionCompte('fr')

export default function SuppressionComptePage() {
  return <SuppressionCompte langue="fr" />
}
