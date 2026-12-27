/**
 * Ce que la liste des devis envoie et change, action par action : même relevé que les factures
 * (tests/helpers/factures-envois.ts), avec des devis. Les essais de l'écran partagé et de l'écran du design final
 * lisent les deux : une action rebranchée doit envoyer exactement la même chose. Données fictives.
 */
import { vi } from 'vitest'
import { envois, pageFactice, supabaseReleve, type Doc } from './factures-envois'
import type { RoleListe } from './simulations-listes-documents'

export { AUJOURDHUI, envois, languesDeSynchro, NUMERO_TIRE, preparerLeReleve, reponses, SOCIETE, type Doc } from './factures-envois'

const id = (n: number): string => `7a2d3b51-9e3f-4c8b-8d22-${String(n).padStart(12, '0')}`
const lignes = (montant: number) => [{ id: 1, description: 'Travaux', qty: 1, unit: 'u', priceHT: montant, tvaRate: 20, totalHT: montant }]
const commun = {
  docType: 'devis', clientName: 'Client Exemple', clientEmail: 'client@exemple.test', clientAddress: '3 rue du Client', tvaEnabled: true,
  regimeTva: 'classique', docDate: '2026-06-01', paymentDelay: '30 jours',
}

/** Envoyé, à deux taux de TVA et deux échéances. */
export const ENVOYE: Doc = {
  ...commun, id: id(1), docNumber: 'DEV-2026-001', status: 'sent', docTitle: 'Réfection du hall', sentAt: '2026-06-01T09:00:00.000Z',
  companyAddress: '1 rue Ancienne', iban: 'IBAN-ANCIEN', notes: 'Note du devis', lines: lignes(1000), prestationDate: '2026-06-03',
  materialLinesEnabled: true, materialLines: [{ id: 2, description: 'Carrelage', qty: 10, unit: 'm2', priceHT: 50, tvaRate: 10, totalHT: 500 }],
  acomptesEnabled: true,
  acomptes: [
    { id: 'a1', ordre: 1, label: 'Acompte 1', pourcentage: 40, declencheur: 'À la signature' },
    { id: 'a2', ordre: 2, label: 'Acompte 2', pourcentage: 60, declencheur: 'À la livraison' },
  ],
}
export const ACCEPTE: Doc = { ...commun, id: id(2), docNumber: 'DEV-2026-002', status: 'accepted', docTitle: 'Peinture de la cage', lines: lignes(800) }
export const REFUSE: Doc = { ...commun, id: id(3), docNumber: 'DEV-2026-003', status: 'rejected', docTitle: 'Toiture', lines: lignes(600) }
/** Enregistré sans être émis : son numéro ne vaut rien tant que l'éditeur ne l'a pas validé. */
export const NUMEROTE: Doc = { ...commun, id: id(4), docNumber: 'DEV-2026-004', status: 'brouillon', docTitle: 'Clôture', lines: lignes(250) }
export const SANS_NUMERO: Doc = { ...commun, id: id(5), docNumber: '', status: 'brouillon', clientName: 'Client Brouillon', docTitle: 'Muret', lines: lignes(120) }
export const DEVIS: Doc[] = [ENVOYE, ACCEPTE, REFUSE, NUMEROTE, SANS_NUMERO]

/** Page factice des devis : ce que la liste remet à l'éditeur ou à la conversion en facture entre dans le relevé. */
export function pageDesDevis(role: RoleListe, documents: Doc[] = DEVIS) {
  const page = pageFactice(role, documents)
  const editeur = (doc?: Doc | null) => { envois.push(['éditeur', doc ? structuredClone(doc) : null]) }
  return Object.assign(page, {
    openDevisForm: vi.fn(editeur),
    setConvertingDevis: vi.fn(editeur),
    convertDevisToFacture: vi.fn((doc: Doc) => { envois.push(['conversion', structuredClone(doc)]) }),
  })
}

/** Lignes de la table `devis`, lues pour les motifs de refus ; `erreur` : la base ne connaît pas la colonne, ou la refuse. */
export const base: { lignes: Doc[]; erreur: { code: string } | null; lectures: unknown[][] } = { lignes: [], erreur: null, lectures: [] }
export function viderLaBase(): void {
  Object.assign(base, { lignes: [], erreur: null, lectures: [] })
}

/** Client Supabase des factures, qui rend en plus les motifs de refus demandés. */
export const supabaseDesDevis = () => {
  const { supabase } = supabaseReleve()
  const lireLesMotifs = (colonnes: string) => ({
    eq: (_colonne: string, compte: string) => ({
      in: (_numero: string, numeros: string[]) => {
        base.lectures.push([colonnes, compte, numeros])
        return Promise.resolve(base.erreur
          ? { data: null, error: base.erreur }
          : { data: base.lignes.filter(({ numero }) => numeros.includes(String(numero))), error: null })
      },
    }),
  })
  return { supabase: { ...supabase, from: (table: string) => ({ ...supabase.from(table), ...(table === 'devis' && { select: lireLesMotifs }) }) } }
}
