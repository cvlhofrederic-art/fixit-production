// Préfixes des séries de numérotation, alignés sur la fonction next_doc_number (migrations 20261122, 20261122b et
// 20261201) : un titulaire dont une fiche est en portugais reçoit ORC (orçamento), FT (fatura), AD (fatura de
// adiantamento) et NC (nota de crédito) ; tout autre titulaire, DEV, FACT, AC (acompte) et AV. Sert aux replis locaux
// des artisans, qui doivent donner le même préfixe que le serveur.
//
// AD remplace FA le 01/12/2026 (demande de Frédéric : « en français c'est AC pour acomptes, fais pareil avec le bon
// terme PT ») : AD comme ADiantamento, de même que AC comme ACompte ; FA se lisait « FAtura », comme FT. Le compteur est
// celui du type de document (doc_sequences) : la série continue (FA-2026-001 puis AD-2026-002) et les numéros déjà
// émis gardent leur préfixe.

export type TypeSerie = 'devis' | 'facture' | 'avoir' | 'acompte'

const PREFIXES_PORTUGAIS: Record<TypeSerie, string> = { devis: 'ORC', facture: 'FT', acompte: 'AD', avoir: 'NC' }
const PREFIXES_FRANCAIS: Record<TypeSerie, string> = { devis: 'DEV', facture: 'FACT', acompte: 'AC', avoir: 'AV' }

/** Préfixes portugais d'avant, que portent des numéros déjà émis de la même série (même compteur). */
const PREFIXES_PORTUGAIS_ANCIENS: Partial<Record<TypeSerie, readonly string[]>> = { acompte: ['FA'] }

/** Préfixe d'une série, comme next_doc_number. */
export function prefixeSerie(type: TypeSerie, portugais: boolean): string {
  return (portugais ? PREFIXES_PORTUGAIS : PREFIXES_FRANCAIS)[type]
}

/**
 * Tous les préfixes sous lesquels la série a été numérotée, l'actuel en tête : un repli local qui cherche le dernier
 * numéro émis doit lire aussi les anciens (FA- d'une fatura de adiantamento émise avant le 01/12/2026), comme le
 * compteur du serveur, sans quoi il recommencerait à 001.
 */
export function prefixesSerie(type: TypeSerie, portugais: boolean): string[] {
  return [prefixeSerie(type, portugais), ...(portugais ? PREFIXES_PORTUGAIS_ANCIENS[type] ?? [] : [])]
}

/**
 * Critère du serveur appliqué à la fiche chargée par le tableau de bord (profiles_artisan, SELECT_PROPRE_FICHE) : sa langue
 * est le portugais. Une fiche absente ou sans langue donne false, comme le serveur.
 */
export function fichePortugaise(fiche: unknown): boolean {
  return (fiche as { language?: unknown } | null | undefined)?.language === 'pt'
}
