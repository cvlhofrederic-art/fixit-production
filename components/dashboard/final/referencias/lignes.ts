import type { ReferencesDuCompte } from '@/hooks/dashboard/useReferencesChantier'
import { CATEGORIES_REFERENCES, CATEGORIES_REFERENCES_PT, type CategorieReference, type ReferenceChantier } from '@/lib/references-chantier'
import type { TeinteTuile } from '../commun/Etiquettes'
import { euros, INSECABLE } from '../commun/formats'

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

/** Nom d'un fichier ou d'une référence, entre les guillemets de la langue. */
export const entreGuillemets = (nom: string, isPt: boolean): string => (isPt ? `«${nom}»` : `«${INSECABLE}${nom}${INSECABLE}»`)
