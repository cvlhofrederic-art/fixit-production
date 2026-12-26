import {
  designationDeDepart, estEntreprise, familleDuType, FORMULAIRE_VIDE, formulaireDeLaFiche, formulaireRempli,
  type FicheClient, type FormulaireClient,
} from '@/lib/base-clients'
import { chiffresAttendus } from '@/lib/btp/clients'
import type { Country } from '@/lib/config/companyTypes'
import { nomNormalise } from '@/lib/rentabilite/ca-chantier'
import { designationDe, NOM_DU_NUMERO, PAYS_DE_LA_SOCIETE, type Traduire } from './lignes'

export const estParticulier = ({ type }: Pick<FormulaireClient, 'type'>): boolean => familleDuType(type) === 'b2c'

/** Un nouveau client est d'abord un particulier du pays de la société. */
export const saisieVide = (paysSociete: Country, t: Traduire): FormulaireClient =>
  ({ ...FORMULAIRE_VIDE, mainAddressLabel: designationDeDepart(false, t), country: PAYS_DE_LA_SOCIETE[paysSociete] })

/** Type proposé pour une fiche : le sien, ou celui de sa famille si c'est un texte libre (note d'une réservation). */
function typeDe(fiche: FicheClient): string {
  if (fiche.type && familleDuType(fiche.type)) return fiche.type
  return estEntreprise(fiche) ? 'professionnel' : 'particulier'
}

/** Saisie qui modifie une fiche : ce qui n'y est pas encore, ou pas dans la langue de l'écran, est proposé. */
export function saisieDeLaFiche(fiche: FicheClient, paysSociete: Country, isPt: boolean, t: Traduire): FormulaireClient {
  const saisie = { ...formulaireDeLaFiche(fiche, t), type: typeDe(fiche), country: fiche.country || PAYS_DE_LA_SOCIETE[paysSociete] }
  saisie.mainAddressLabel = designationDe(fiche, isPt) || designationDeDepart(!estParticulier(saisie), t)
  // Client d'une réservation ou d'une ancienne fiche : son nom n'a pas encore été séparé du prénom.
  if (!estParticulier(saisie) || saisie.firstName || saisie.lastName) return saisie
  // Coupé à la première espace, sans en retirer d'autre : le nom recomposé reste celui de ses chantiers et de ses factures.
  const nom = saisie.name.trim()
  const prenom = nom.split(/\s/, 1)[0]
  return { ...saisie, firstName: prenom, lastName: nom.slice(prenom.length + 1) }
}

/** Vrai si cette saisie donne à la fiche un autre nom : ce qui porte l'ancien ne lui serait plus rattaché. */
export function changeDeNom(saisie: FormulaireClient, fiche: FicheClient): boolean {
  const nom = nomNormalise(estParticulier(saisie) ? `${saisie.firstName} ${saisie.lastName}` : saisie.name)
  return nom !== '' && nom !== nomNormalise(fiche.name)
}

export interface ErreurDeSaisie {
  champ?: 'nom' | 'numero'
  message: string
}

/** Ce qui empêche d'enregistrer cette saisie. Un numéro déjà enregistré ne bloque pas : la fiche se corrige sans lui. */
export function erreurDe(saisie: FormulaireClient, fiche: FicheClient | undefined, paysSociete: Country, isPt: boolean): ErreurDeSaisie | undefined {
  const particulier = estParticulier(saisie)
  if (!formulaireRempli(saisie, true)) {
    const [pt, fr] = particulier
      ? ['Indique o nome próprio e o apelido.', 'Indiquez le prénom et le nom.']
      : ['Indique a denominação social.', 'Indiquez la raison sociale.']
    return { champ: 'nom', message: isPt ? pt : fr }
  }
  if (particulier || saisie.siret === fiche?.siret) return undefined
  const attendus = chiffresAttendus(saisie.siret, paysSociete, saisie.country)
  if (!attendus) return undefined
  const numero = NOM_DU_NUMERO[paysSociete]
  const message = isPt ? `O ${numero} deve ter ${attendus.join(' ou ')} dígitos.` : `Le ${numero} doit avoir ${attendus.join(' ou ')} chiffres.`
  return { champ: 'numero', message }
}
