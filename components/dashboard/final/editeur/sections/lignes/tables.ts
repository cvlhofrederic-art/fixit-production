// Les tableaux de lignes du document : les trois du logiciel, puis ceux que la société ajoute. Aucun affichage ici.
import { HardHat, Layers, Package, Truck, type LucideIcon } from 'lucide-react'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import type { ProductLine, ServiceBasic } from '@/lib/devis-types'
import { ID_TABLE_ACOMPTES_DEDUITS } from '@/lib/devis-totals'
import type { TeinteTuile } from '../../../commun/Etiquettes'
import { repriseDuCatalogue, type ModificationDeLigne } from './ligne'
import type { GestesDeTable } from './LigneDeTable'

export interface Tableau extends GestesDeTable {
  cle: string
  icone: LucideIcon
  teinte: TeinteTuile
  nom: string
  renommer: (nom: string) => void
  lignes: readonly ProductLine[]
  ajouter: () => void
  /** Remplit une ligne déjà présente avec un élément du catalogue. */
  reprendre: (id: number, element: ServiceBasic) => void
  /** Éléments proposés par le bouton « Catalogue ». */
  elements: readonly ServiceBasic[]
  /** Prestations reprises avec leurs étapes : seulement dans le premier tableau. */
  avecEtapesReprises: boolean
  etapes: boolean
  /** Déduction des acomptes d'une facture de solde : prix négatifs, pas de remise. */
  deduction: boolean
  /** Import d'un devis de fournisseur. */
  importer: boolean
  /** Sa ligne vierge, ouverte d'office par le logiciel, ne se montre pas tant qu'elle n'est pas demandée. */
  facultatif: boolean
  /** Tableau ajouté par la société : il s'élimine entier. */
  eliminer?: () => void
}

type Commun = Pick<Tableau, 'avecEtapesReprises' | 'etapes' | 'deduction' | 'importer' | 'facultatif'>
const ORDINAIRE: Commun = { avecEtapesReprises: false, etapes: false, deduction: false, importer: false, facultatif: false }

/** Comme le formulaire actuel : le nom s'enregistre, et s'imprime, en capitales. */
const enCapitales = (enregistrer: (nom: string) => void) => (nom: string) => enregistrer(nom.toUpperCase())

const reprise = (modifier: (id: number, modification: ModificationDeLigne) => void) => (id: number, element: ServiceBasic) => modifier(id, repriseDuCatalogue(element))

const ELEMENTS_PAR_CATEGORIE = {
  labor: (ed: EditeurDevisBtp) => ed.allServices,
  material: (ed: EditeurDevisBtp) => ed.allMaterials,
  frais: (ed: EditeurDevisBtp) => [...ed.allServices, ...ed.allMaterials],
} as const

function tableauAjoute(ed: EditeurDevisBtp, table: EditeurDevisBtp['customTables'][number]): Tableau {
  const modifier = (id: number, modification: ModificationDeLigne) => ed.updateCustomLine(table.id, id, modification)
  return {
    ...ORDINAIRE, cle: table.id, icone: Layers, teinte: 'b', nom: table.name,
    renommer: enCapitales((nom) => ed.updateCustomTableName(table.id, nom)), lignes: table.lines ?? [],
    ajouter: () => ed.addCustomLine(table.id), modifier, retirer: (id) => ed.removeCustomLine(table.id, id),
    reprendre: reprise(modifier), elements: ELEMENTS_PAR_CATEGORIE[table.category ?? 'frais'](ed),
    etapes: true, deduction: table.id === ID_TABLE_ACOMPTES_DEDUITS, eliminer: () => ed.removeCustomTable(table.id),
  }
}

/** Tableaux affichés, dans l'ordre du document. */
export function tableauxDuDocument(ed: EditeurDevisBtp): Tableau[] {
  const principal: Tableau = {
    ...ORDINAIRE, cle: 'main-d-oeuvre', icone: HardHat, teinte: 'y', nom: ed.linesName, renommer: enCapitales(ed.setLinesName), lignes: ed.lines,
    ajouter: ed.addLine, modifier: ed.updateLine, retirer: ed.removeLine, etapes: true, avecEtapesReprises: true, elements: ed.allServices,
    reprendre: (id, element) => { void ed.selectMotif(id, element.id) },
  }
  const materiaux: Tableau = {
    ...ORDINAIRE, cle: 'materiaux', icone: Package, teinte: 'a', nom: ed.materialLinesName, renommer: enCapitales(ed.setMaterialLinesName),
    lignes: ed.materialLines, ajouter: ed.addMaterialLine, modifier: ed.updateMaterialLine, retirer: ed.removeMaterialLine,
    // Nom et prix seulement, comme le formulaire actuel.
    reprendre: (id, element) => ed.updateMaterialLine(id, { description: element.name, priceHT: element.price_ht || 0 }),
    elements: ed.allMaterials, importer: true, facultatif: true,
  }
  const frais: Tableau = {
    ...ORDINAIRE, cle: 'frais', icone: Truck, teinte: 'p', nom: ed.fraisLinesName, renommer: enCapitales(ed.setFraisLinesName), lignes: ed.fraisLines,
    ajouter: ed.addFraisLine, modifier: ed.updateFraisLine, retirer: ed.removeFraisLine, reprendre: reprise(ed.updateFraisLine),
    elements: ELEMENTS_PAR_CATEGORIE.frais(ed), facultatif: true,
  }
  return [
    principal,
    ...(ed.materialLinesEnabled ? [materiaux] : []),
    ...(ed.fraisLinesEnabled ? [frais] : []),
    ...ed.customTables.map((table) => tableauAjoute(ed, table)),
  ]
}
