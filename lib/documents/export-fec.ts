// Fichier des écritures comptables (FEC, art. L. 47 A-1 du LPF) d'un artisan, pour l'onglet Documents de l'appli
// (components/pro-mobile/ExportComptable.tsx) : ses factures émises, puis ses dépenses saisies.
//
// LE DÉFAUT (relevé le 28/12/2026)
// Les ventes venaient des rendez-vous terminés : aucune facture, un numéro fabriqué, 20 % de TVA pour tous. Chaque ligne
// portait 17 valeurs pour 18 colonnes, et des montants à point : l'outil de contrôle de l'administration les refuse.
//
// LA RÈGLE
// Une écriture par facture, avec son numéro, sa date, son client, sa TVA par taux et les montants de la liste des
// factures. Ce sont les factures du chiffre d'affaires : ni brouillon ni annulée, et un acompte pris sur une facture ne
// s'ajoute pas à elle. Un avoir s'écrit à l'envers. Une facture ou une dépense sans date ou sans détail n'est pas écrite,
// et l'écran le dit. La date de validation reste vide : le logiciel ne la connaît pas.

import { cleDate, lireDateLocale } from '@/lib/agenda/dates'
import { toCents } from '@/lib/money'
import { lignesTvaCompletes } from '@/lib/totaux-artisan'
import { estDocumentEmis, facturesDuChiffreAffaires, numeroDe, sousTypeDe } from './liste-effective'
import { totauxDeLaListe, type PersistedDocument } from './liste-factures'
import type { FactureDatee } from './recettes-factures'

export interface FactureAExporter extends FactureDatee {
  clientName?: string | null
}

export interface DepenseAExporter {
  label?: string
  amount?: number | string
  date?: string
}

export interface FichierFec {
  contenu: string
  /** Écritures du fichier : 0, il n'y a rien à remettre au comptable. */
  ecritures: number
  /** Factures et dépenses sans date ou sans détail : elles ne sont pas dans le fichier. */
  ecartees: number
}

interface Ligne {
  compte: string
  nom: string
  tiers?: string
  libelle: string
  /** Positif au débit, négatif au crédit. */
  centimes: number
}

interface Ecriture {
  journal: string
  date: string
  /** '' : une dépense n'a pas de numéro de pièce, celui de l'écriture en tient lieu. */
  piece: string
  lignes: Ligne[]
}

const COLONNES = [
  'JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'CompteLib', 'CompAuxNum', 'CompAuxLib', 'PieceRef',
  'PieceDate', 'EcritureLib', 'Debit', 'Credit', 'EcritureLet', 'DateLet', 'ValidDate', 'Montantdevise', 'Idevise',
]

/** Une barre ou un retour à la ligne dans un nom décalerait les colonnes. */
const propre = (texte: unknown): string => (typeof texte === 'string' ? texte.replace(/[|\s]+/g, ' ').trim() : '')

/** « AAAAMMJJ », ou '' si la date manque ou ne se lit pas. */
function jourDe(date: string | null | undefined): string {
  const lue = lireDateLocale(date ?? '')
  return Number.isNaN(lue.getTime()) ? '' : cleDate(lue).replaceAll('-', '')
}

const montant = (centimes: number): string => (Math.max(0, centimes) / 100).toFixed(2).replace('.', ',')

function venteDe(facture: FactureAExporter): Ecriture | null {
  const date = jourDe(facture.docDate)
  if (date === '' || lignesTvaCompletes({ ...facture }).length === 0) return null
  const { totalHT, breakdown } = totauxDeLaListe(facture as PersistedDocument, 'artisan')
  const client = propre(facture.clientName) || 'Client'
  const piece = propre(numeroDe(facture)) || 'Sans numéro'
  const libelle = `${sousTypeDe(facture) === 'avoir' ? 'Avoir' : 'Facture'} ${piece} - ${client}`
  const produits: Ligne[] = [
    { compte: '706000', nom: 'Prestations de services', libelle, centimes: -toCents(totalHT) },
    ...breakdown.map(({ rate, amount }) => ({
      compte: '445710', nom: 'TVA collectée', libelle: `TVA ${String(rate).replace('.', ',')} % - ${libelle}`, centimes: -toCents(amount),
    })),
  ]
  const ttc = -produits.reduce((somme, { centimes }) => somme + centimes, 0)
  return { journal: 'VE|Journal des Ventes', date, piece, lignes: [...produits, { compte: '411000', nom: 'Clients', tiers: client, libelle, centimes: ttc }] }
}

function achatDe({ label, amount, date: saisie }: DepenseAExporter): Ecriture | null {
  const date = jourDe(saisie)
  if (date === '') return null
  const centimes = toCents(Number.parseFloat(String(amount)) || 0)
  const libelle = propre(label) || 'Dépense'
  return {
    journal: 'AC|Journal des Achats', date, piece: '',
    lignes: [
      { compte: '606000', nom: 'Achats non stockés', libelle, centimes },
      { compte: '401000', nom: 'Fournisseurs', libelle, centimes: -centimes },
    ],
  }
}

const parDate = (a: Ecriture, b: Ecriture): number =>
  a.date.localeCompare(b.date) || a.piece.localeCompare(b.piece, 'fr', { numeric: true })

/** Les ventes, puis les achats, du plus ancien au plus récent : numérotés d'une seule suite, sans trou. */
export function fichierFec(documents: readonly FactureAExporter[], depenses: readonly DepenseAExporter[]): FichierFec {
  const journaux = [facturesDuChiffreAffaires(documents.filter(estDocumentEmis)).map(venteDe), depenses.map(achatDe)]
  const datees = journaux.map((journal) => journal.filter((ecriture) => ecriture !== null))
  const ecritures = datees
    .flatMap((journal) => [...journal].sort(parDate))
    // Un document à 0 € n'a rien à inscrire.
    .map((ecriture) => ({ ...ecriture, lignes: ecriture.lignes.filter(({ centimes }) => centimes !== 0) }))
    .filter(({ lignes }) => lignes.length > 0)
  const lignes = ecritures.flatMap(({ journal, date, piece, lignes: comptes }, rang) => {
    const numero = String(rang + 1).padStart(6, '0')
    return comptes.map(({ compte, nom, tiers = '', libelle, centimes }) => [
      journal, numero, date, compte, nom, tiers, tiers, piece || `ACH-${date}-${numero}`, date, libelle, montant(centimes), montant(-centimes),
      '', '', '', '', '',
    ].join('|'))
  })
  return {
    contenu: [COLONNES.join('|'), ...lignes].join('\n'),
    ecritures: ecritures.length,
    ecartees: journaux.flat().length - datees.flat().length,
  }
}
