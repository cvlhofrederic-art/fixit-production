import SuppressionCompte, { metadonneesSuppressionCompte } from '@/components/legal/SuppressionCompte'

// Page publique d'élimination du compte Vitfix Pro (exigence Google Play) : lisible sans connexion, pré-rendue au build
// (aucune API dynamique), jamais indexée, hors sitemap, sans hreflang. Jumelle française :
// app/(commun)/confidentialite/suppression-compte/.
export const metadata = metadonneesSuppressionCompte('pt')

export default function EliminarContaPage() {
  return <SuppressionCompte langue="pt" />
}
