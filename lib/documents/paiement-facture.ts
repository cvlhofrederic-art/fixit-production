// Paiement d'une facture d'une société BTP : ses acomptes, ou la facture finale, chacun avec son jour de paiement.
//
// Demande de Frédéric du 01/12/2026 : « Quand je mets Payé sur la facture, un petit onglet doit s'ouvrir avec si
// c'est les acomptes ou la facture finale. Si c'est les acomptes, chaque acompte payé apparaît en vert à la date du
// jour (que je peux modifier si jamais j'ai oublié de noter le jour même). »
//
// Un acompte est une facture à part (factureSubType 'acompte', série AC- en France, AD- au Portugal), rattachée :
//   - à la facture sur laquelle il a été émis (« → Acompte » de la liste : parentInvoiceNumber = numéro de la facture) ;
//   - ou au devis dont la facture vient (acompte émis depuis le devis : parentInvoiceNumber = numéro du devis, ou lien
//     sourceDevisNumber / sourceDevisId du formulaire). La facture finale porte ce même devis en sourceDevisNumber.
// Les deux liens sont repris ici par acomptesEmisPourDevis (lib/facture-depuis-devis.ts), la règle déjà suivie pour
// déduire les acomptes de la facture de solde : ni brouillon, ni acompte annulé, ni acompte entièrement crédité.

import { acomptesEmisPourDevis } from '@/lib/facture-depuis-devis'
import { dateDePaiementValide } from '@/lib/documents/date-paiement'

type Champs = Record<string, unknown>

/** Facture remboursée (navigateur et base) : ni à encaisser, ni encaissée. */
export const STATUTS_REMBOURSES: ReadonlySet<string> = new Set(['refunded', 'rembourse'])

const champs = (doc: object): Champs => doc as Champs
const texte = (valeur: unknown): string => (typeof valeur === 'string' ? valeur.trim() : '')

/** Sous-type d'une facture : 'acompte', 'avoir', 'situation' ou 'standard'. */
export function sousTypeFacture(doc: object): string {
  return texte(champs(doc).factureSubType) || 'standard'
}

/** Payée : statut du navigateur ('payee') ou de la base ('paid'). */
export function estPayee(doc: object): boolean {
  const statut = champs(doc).status
  return statut === 'paid' || statut === 'payee'
}

/** Jour de paiement enregistré sur le document (AAAA-MM-JJ), ou null (facture payée avant le 01/12/2026). */
export function datePaiementDe(doc: object): string | null {
  const jour = champs(doc).paidAt
  // Borne haute large : on AFFICHE ce qui a été enregistré, la saisie a déjà été contrôlée.
  return dateDePaiementValide(jour, '9999-12-31') ? jour : null
}

/** Clé d'un document dans la fenêtre de paiement : identifiant et numéro. */
export function clePaiement(doc: object): string {
  return `${texte(champs(doc).id)}|${texte(champs(doc).docNumber)}`
}

/**
 * Acomptes émis rattachés à cette facture, par la facture elle-même ou par le devis dont elle vient, triés par numéro.
 * Vide pour un acompte ou un avoir : on ne paie pas « les acomptes d'un acompte ».
 */
export function acomptesDeLaFacture<T extends object>(facture: T, factures: readonly T[]): T[] {
  const f = champs(facture)
  const sousType = sousTypeFacture(facture)
  if (sousType === 'acompte' || sousType === 'avoir' || f.docType === 'avoir') return []

  const references: Champs[] = []
  const numero = texte(f.docNumber)
  if (numero) references.push({ docNumber: numero })
  const devisNumero = texte(f.sourceDevisNumber)
  const devisId = texte(f.sourceDevisId)
  if (devisNumero || devisId) references.push({ docNumber: devisNumero || undefined, id: devisId || undefined })

  const vus = new Set<string>([clePaiement(facture)])
  const acomptes: T[] = []
  for (const reference of references) {
    for (const acompte of acomptesEmisPourDevis(reference, factures as unknown as Champs[]) as unknown as T[]) {
      const cle = clePaiement(acompte)
      // Remboursé : il ne peut plus être payé (le serveur refuserait, facture_non_payable).
      if (vus.has(cle) || STATUTS_REMBOURSES.has(String(champs(acompte).status))) continue
      vus.add(cle)
      acomptes.push(acompte)
    }
  }
  return acomptes.sort((a, b) => texte(champs(a).docNumber).localeCompare(texte(champs(b).docNumber)))
}

/**
 * Jour du dernier acompte d'une facture réglée par ses propres acomptes, ou null.
 *
 * « Méthode pro » (02/12/2026, « fais au mieux ») : une facture sur laquelle des acomptes ont été émis (« → Acompte » de
 * la liste, parentInvoiceNumber = son numéro) est réglée quand ces acomptes couvrent 100 % de son montant ET sont tous
 * payés. La fenêtre « Payée » propose alors de la marquer payée elle aussi, à ce jour. Depuis #933 (03/12/2026), les
 * chiffres (lib/documents/encaissements.ts) ne comptent plus qu'une fois une facture et ses acomptes : une facture
 * soldée par eux et marquée payée n'ajoute rien à l'encaissé.
 * Les acomptes émis sur le DEVIS ne comptent pas : ils se déduisent d'une facture de solde, qui se paie à part.
 *
 * `jours` : jours saisis dans la fenêtre, par clePaiement (un acompte coché à l'instant compte comme payé ce jour-là).
 * Null si la facture est déjà payée, si les acomptes ne couvrent pas 100 %, ou si l'un d'eux reste à payer (ou est payé
 * sans jour connu : on ne date pas un solde au hasard).
 */
export function jourDuSoldeParLesAcomptes(
  facture: object,
  acomptes: readonly object[],
  jours: Readonly<Record<string, string>>,
): string | null {
  const numero = texte(champs(facture).docNumber)
  if (!numero || estPayee(facture)) return null
  const propres = acomptes.filter(a => texte(champs(a).parentInvoiceNumber) === numero)
  const pourcentage = propres.reduce((somme, a) => somme + (Number(champs(a).acomptePourcentage) || 0), 0)
  if (propres.length === 0 || pourcentage < 99.99) return null
  let dernier = ''
  for (const acompte of propres) {
    const jour = jours[clePaiement(acompte)] || (estPayee(acompte) ? datePaiementDe(acompte) ?? '' : '')
    if (!jour) return null
    if (jour > dernier) dernier = jour
  }
  return dernier
}

/** Document marqué payé ce jour-là : statut de la base ('paid') et jour du paiement. */
export function appliquerPaiement<T extends object>(doc: T, jour: string): T {
  return { ...doc, status: 'paid', paidAt: jour }
}
