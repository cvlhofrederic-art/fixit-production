import type { ReferencesDuCompte } from '@/hooks/dashboard/useReferencesChantier'
import { dateDeCle } from '@/lib/agenda/dates'
import { texteVisite, type ConditionsIntervention } from '@/lib/conditions-intervention'
import { conditionsDepuisFormulaire, type ErreurFormulaireConditions, type FormulaireConditions } from '@/lib/conditions-intervention-formulaire'
import { CATEGORIES_REFERENCES, CATEGORIES_REFERENCES_PT, type CategorieReference, type ReferenceChantier } from '@/lib/references-chantier'
import type { TeinteTuile } from '../commun/Etiquettes'
import { apostropheDroite, euros, INSECABLE, jourMoisAnnee } from '../commun/formats'

/** Une référence telle que l'écran la montre. Un champ vide ou illisible est absent. */
export interface LigneReference {
  /** Absent : référence abîmée, que le navigateur ne saurait pas retrouver pour la retirer. */
  id?: string
  cle: string
  titre: string
  url?: string
  /** Filtre qui la range : une catégorie inconnue va avec « Autre ». */
  categorie: CategorieReference
  nomCategorie: string
  teinte: Exclude<TeinteTuile, 'r'>
  maitreOuvrage?: string
  montant?: number
  specialite?: string
  /** Jour de l'ajout, pas celui des travaux. */
  ajout?: Date
}

const TEINTES: Readonly<Record<CategorieReference, LigneReference['teinte']>> = {
  'VRD / Terrassement': 'a',
  'Gros œuvre / Maçonnerie': 'a',
  'Charpente / Couverture': 't',
  'Second œuvre': 'v',
  'Menuiserie / Serrurerie': 'v',
  'Électricité CFO/CFA': 'y',
  'Plomberie / CVC': 'b',
  'Façade / ITE': 'a',
  'Aménagement intérieur': 'b',
  'Réhabilitation': 'a',
  'Neuf': 'g',
  'Autre': 'm',
}

export const nomDeLaCategorie = (categorie: string, isPt: boolean): string => (isPt ? CATEGORIES_REFERENCES_PT[categorie] ?? categorie : categorie)

const texte = (valeur: unknown): string | undefined => (typeof valeur === 'string' ? valeur.trim() || undefined : undefined)

/** Montant saisi (point ou virgule), au centime : le total affiché est la somme des montants affichés. Undefined : absent, nul ou illisible. */
function montantDe(valeur: unknown): number | undefined {
  const lu = Number(String(valeur ?? '').replaceAll(/[\s€]/g, '').replace(',', '.'))
  const auCentime = Math.round(lu * 100) / 100
  return Number.isFinite(auCentime) && auCentime > 0 ? auCentime : undefined
}

function jourDe(valeur: unknown): Date | undefined {
  const jour = typeof valeur === 'string' ? new Date(valeur) : undefined
  return jour && !Number.isNaN(jour.getTime()) ? jour : undefined
}

/** Une adresse que l'image ne saurait pas ouvrir compte pour absente : elle arrêterait l'écran. */
const adresseDe = (valeur: unknown): string | undefined => {
  const adresse = texte(valeur)
  return adresse && /^(?:https?:\/\/|\/)/.test(adresse) ? adresse : undefined
}

function ligneDe(reference: ReferenceChantier, cle: string, lienPhoto: ReferencesDuCompte['lienPhoto'], isPt: boolean): LigneReference {
  const { id, url, title, category, uploadedAt, maitreOuvrage, montantHT, corps } = reference
  const categorie = CATEGORIES_REFERENCES.find((connue) => connue === category) ?? 'Autre'
  return {
    id: texte(id), cle,
    titre: texte(title) ?? (isPt ? 'Sem designação' : 'Sans désignation'),
    url: adresseDe(lienPhoto(url)),
    categorie, nomCategorie: nomDeLaCategorie(texte(category) ?? categorie, isPt), teinte: TEINTES[categorie],
    maitreOuvrage: texte(maitreOuvrage), montant: montantDe(montantHT), specialite: texte(corps), ajout: jourDe(uploadedAt),
  }
}

/** Références du compte, la dernière ajoutée en tête ; ce qui n'en est pas une est laissé de côté. */
export function lignesDesReferences({ photos, lienPhoto }: Pick<ReferencesDuCompte, 'photos' | 'lienPhoto'>, isPt: boolean): LigneReference[] {
  const vues = new Set<unknown>()
  return photos
    .map((reference: ReferenceChantier | null, rang) => {
      if (!reference || typeof reference !== 'object') return undefined
      // Le rang seulement pour un identifiant en double : sinon un retrait ferait repartir toutes les cartes qui suivent.
      const cle = vues.has(reference.id) ? `${reference.id}-${rang}` : `${reference.id}`
      vues.add(reference.id)
      return ligneDe(reference, cle, lienPhoto, isPt)
    })
    .filter((ligne) => ligne !== undefined)
}

/** « 1 234 € HT ». */
export const horsTaxe = (montant: number, isPt: boolean): string => `${euros(montant)} ${isPt ? 's/ IVA' : 'HT'}`

/** « Ajouté en 2030 » : l'année des travaux, elle, n'est pas connue. */
export const ajouteEn = (ajout: Date, isPt: boolean): string => `${isPt ? 'Adicionado em' : 'Ajouté en'} ${ajout.getFullYear()}`

/** Début possible des travaux : tout de suite, à une date à venir, ou non indiqué. */
export function debutDesTravaux({ debut_travaux: debut }: ConditionsIntervention, aujourdhui: string): 'immédiat' | Date | undefined {
  if (!debut) return undefined
  return debut === 'immediat' || debut <= aujourdhui ? 'immédiat' : dateDeCle(debut)
}

function phraseDuDebut(conditions: ConditionsIntervention, aujourdhui: string, isPt: boolean): string | undefined {
  const debut = debutDesTravaux(conditions, aujourdhui)
  if (debut === 'immédiat') return isPt ? 'Disponível de imediato para iniciar a obra' : 'Disponible dès maintenant pour démarrer les travaux'
  if (!debut) return undefined
  return isPt ? `Disponível a partir de ${jourMoisAnnee(debut)} para iniciar a obra` : `Disponible à partir du ${jourMoisAnnee(debut)} pour démarrer les travaux`
}

/** Phrases que lit le client : la visite, le début des travaux, le rapport technique. Vide si le pro n'a rien indiqué. */
export function phrasesDesConditions(conditions: ConditionsIntervention | null, aujourdhui: string, isPt: boolean): string[] {
  if (!conditions) return []
  const visite = texteVisite(conditions, isPt ? 'pt' : 'fr')
  const rapport = isPt ? 'Relatório técnico para a sua seguradora' : 'Rapport technique pour votre assureur'
  return [visite && apostropheDroite(visite), phraseDuDebut(conditions, aujourdhui, isPt), conditions.rapport_assurance && rapport].filter((phrase) => typeof phrase === 'string')
}

const SANS_LE_CHAMP: Readonly<Record<ErreurFormulaireConditions, Partial<FormulaireConditions>>> = {
  delai: { delaiValeur: '' }, prix: { visite: '' }, date: { debutMode: '' },
}

/** Ce que donnerait la saisie en cours, sans le champ encore à corriger : l'aperçu ne disparaît pas le temps de taper un prix. */
export function apercuDeLaSaisie(formulaire: FormulaireConditions, aujourdhui: string): ConditionsIntervention {
  const lu = conditionsDepuisFormulaire(formulaire, aujourdhui)
  if (lu.ok) return lu.conditions
  const reste = apercuDeLaSaisie({ ...formulaire, ...SANS_LE_CHAMP[lu.erreur] }, aujourdhui)
  return lu.erreur === 'prix' ? { ...reste, visite: 'payante' } : reste
}

/** Nom d'un fichier ou d'une référence, entre les guillemets de la langue. */
export const entreGuillemets = (nom: string, isPt: boolean): string => (isPt ? `«${nom}»` : `«${INSECABLE}${nom}${INSECABLE}»`)
