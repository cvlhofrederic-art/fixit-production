import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SaisieElement } from '@/lib/administrateur-judiciaire/domain/honoraires-facturation'

/** Phrase de décision du 30/11/2026 (questions produit) citée dans l'en-tête ou le commentaire d'un module. */
export const DECISION = (n: number): RegExp => new RegExp(String.raw`Décision du 30/11/2026 \(questions produit, F${n}\)`)

/** Commentaire qui précède une déclaration du module (ramené sur une ligne). */
export function commentaireAvant(module: string, declaration: string): string {
  const source = readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', `${module}.ts`), 'utf8').replaceAll('\r\n', '\n')
  const fin = source.indexOf(declaration)
  if (fin < 0) throw new Error(`${module} : « ${declaration} » introuvable.`)
  return source.slice(source.lastIndexOf('/**', fin), fin).replaceAll(/\n[ \t]*\*[ \t]+/g, ' ')
}

/** Saisie d'un élément d'honoraires de gestion (données fictives), avec surcharge. */
export const saisie = (surcharge: Partial<SaisieElement> = {}): SaisieElement => ({
  id: 'el-1',
  coproprieteId: 'copro-bois-fictif',
  mandatId: 'mandat-gestion',
  date: '2026-10-05',
  dossier: 'Gestion',
  nature: 'Honoraires',
  tarif: 'Gestion - HONORAIRES',
  calcul: 'Coût unitaire',
  quantite: 1,
  prixUnitaireHtDixMilliemes: 10_000_000,
  soumisTva: true,
  tauxTvaPct: 20,
  destinataire: 'Syndicat des copropriétaires',
  ...surcharge,
})
