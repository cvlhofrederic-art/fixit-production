/**
 * Fournisseurs d'exemple, ajoutés à la base de production par les migrations 025 puis 20260612000005. Ces adresses n'ont
 * rien demandé : aucune demande de prix ne leur part. La première vraie fiche ajoutée à la table rouvre l'envoi.
 */
const ADRESSES_D_EXEMPLE: ReadonlySet<string> = new Set([
  'devis@promateriaux.fr',
  'contact@btpfournitures.fr',
  'rfq@distribpro.fr',
  'orcamentos@materiaispro.pt',
  'contacto@fornecedorbtp.pt',
])

/** Une vraie fiche de fournisseur, qui a une adresse où écrire. */
export function estFournisseurReel({ email }: { email?: string | null }): boolean {
  const adresse = (email ?? '').trim().toLowerCase()
  return adresse !== '' && !ADRESSES_D_EXEMPLE.has(adresse)
}
