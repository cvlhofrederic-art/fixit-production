/**
 * Ce que la liste des factures envoie et change, action par action : corps des requêtes, message préparé, PDF demandé,
 * document transmis à l'éditeur, liste et stockage du navigateur. Les essais de l'écran partagé et de l'écran du design
 * final lisent le même relevé : une action rebranchée doit envoyer exactement la même chose. Données fictives.
 *
 * Les fabriques servent à vi.mock, comme dans tests/helpers/simulations-listes-documents.ts.
 */
import { vi } from 'vitest'
import type { RoleListe } from './simulations-listes-documents'

export type Doc = Record<string, unknown>

/** Relevé, dans l'ordre : ce qui est parti, puis ses détails. */
export const envois: unknown[][] = []

/** Langue donnée à chaque synchronisation pour annoncer un échec : celle de l'écran pour une société, aucune pour l'artisan. */
export const languesDeSynchro: Array<string | undefined> = []

/** Réponses du serveur, par adresse ; sans réponse prévue : { success: true }. `archive` : le téléchargement groupé échoue. */
export const reponses: Record<string, { statut: number; corps: unknown }> = {}

export const NUMERO_TIRE = 'NUM-TIRE-1'
const REPONSES_HABITUELLES: typeof reponses = {
  '/api/doc-number': { statut: 200, corps: { number: NUMERO_TIRE } },
  '/api/artisan-payment-info': { statut: 200, corps: { paiement_modes: [{ type: 'virement', iban: 'IBAN-DU-JOUR', bic: 'BIC-DU-JOUR' }] } },
}
/** Horloge des essais, heure du poste. */
export const MAINTENANT = new Date(2026, 5, 15, 10, 0)
export const AUJOURDHUI = '2026-06-15'

/** Client Supabase : session ouverte ; mises à jour relevées avec leurs filtres ; aucun RIB dans le profil. */
export const supabaseReleve = () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: 'jeton', user: { id: 'compte-1' } } } }) },
    from: (table: string) => {
      const chaine = (releve: unknown[] | null): object => {
        const suite = Object.assign(Promise.resolve({ data: null, error: null, count: 1 }), {
          single: async () => ({ data: null, error: null }),
          maybeSingle: async () => ({ data: null, error: null }),
        })
        const filtres = ['eq', 'neq', 'is', 'order', 'limit', 'abortSignal'].map((filtre) => [filtre, (...valeurs: unknown[]) => {
          releve?.push([filtre, ...valeurs])
          return suite
        }])
        return Object.assign(suite, Object.fromEntries(filtres))
      }
      return {
        select: () => chaine(null),
        update: (valeurs: unknown) => {
          const releve: unknown[] = ['base', table, valeurs]
          envois.push(releve)
          return chaine(releve)
        },
      }
    },
  },
})

/** La synchronisation vers la base est relevée, pas faite. */
export const synchroRelevee = () => ({
  syncDocumentSafe: (doc: Doc, fiche: string, langue?: string) => {
    envois.push(['synchro', fiche, structuredClone(doc)])
    languesDeSynchro.push(langue)
  },
})

const contexteDuPdf = ({ artisan, locale, useBtpDesign }: { artisan: unknown; locale: string; useBtpDesign?: boolean; action?: string }) => ({ artisan, locale, useBtpDesign })

export const pdfReleve = () => ({
  downloadSavedDevis: async (doc: Doc, contexte: Parameters<typeof contexteDuPdf>[0]) => { envois.push(['pdf', doc.docNumber, contexteDuPdf(contexte)]) },
  apercuSavedDevis: async (doc: Doc, contexte: Parameters<typeof contexteDuPdf>[0]) => { envois.push(['aperçu', doc.docNumber, contexteDuPdf(contexte)]) },
})

export const archiveRelevee = () => ({
  telechargerDocumentsGroupes: async (docs: Doc[], contexte: Parameters<typeof contexteDuPdf>[0], { nomArchive }: { nomArchive: string }) => {
    envois.push(['archive', docs.map((doc) => doc.docNumber), contexteDuPdf(contexte), nomArchive])
    if (reponses.archive) return { telecharges: 0, echecs: docs.map((doc) => String(doc.docNumber)), raison: null, archive: null }
    return { telecharges: docs.length, echecs: [], raison: null, archive: `${nomArchive}.zip` }
  },
})

/** Requêtes et messagerie relevées, stockage vidé, horloge arrêtée. */
export function preparerLeReleve(): void {
  envois.length = 0
  languesDeSynchro.length = 0
  for (const adresse of Object.keys(reponses)) delete reponses[adresse]
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(MAINTENANT)
  vi.stubGlobal('open', (adresse: string) => { envois.push(['messagerie', decodeURIComponent(adresse)]) })
  vi.stubGlobal('fetch', async (adresse: string, options: RequestInit = {}) => {
    envois.push(['requête', options.method ?? 'GET', adresse, options.body ? JSON.parse(String(options.body)) : null, options.headers])
    const { statut, corps } = reponses[adresse] ?? REPONSES_HABITUELLES[adresse] ?? { statut: 200, corps: { success: true } }
    return new Response(JSON.stringify(corps), { status: statut })
  })
}

// ── Documents ────────────────────────────────────────────────────────────────

const id = (n: number): string => `6f1c2a40-8d2e-4b7a-9c11-${String(n).padStart(12, '0')}`
const lignes = (montant: number) => [{ id: 1, description: 'Travaux', qty: 1, unit: 'u', priceHT: montant, tvaRate: 20, totalHT: montant }]
const commun = { docType: 'facture', clientName: 'Client Exemple', clientEmail: 'client@exemple.test', tvaEnabled: true, regimeTva: 'classique', docDate: '2026-06-01', paymentDelay: '30 jours' }

/** Facture émise d'un devis à deux échéances, avec un corps d'état à un autre taux et une remise. */
export const EMISE: Doc = {
  ...commun, id: id(1), docNumber: 'FACT-2026-001', status: 'pending', docTitle: 'Réfection du hall', sourceDevisNumber: 'DEV-2026-001',
  companyAddress: '1 rue Ancienne', iban: 'IBAN-ANCIEN', notes: 'Note de la facture', lines: lignes(1000),
  materialLinesEnabled: true, materialLines: [{ id: 2, description: 'Carrelage', qty: 10, unit: 'm2', priceHT: 30, tvaRate: 10, totalHT: 300 }],
  customTables: [{ id: 't1', name: 'Lot 1', lines: [{ id: 3, description: 'Pose', qty: 2, unit: 'j', priceHT: 100, tvaRate: 20, totalHT: 200 }] }],
  acomptes: [
    { id: 'a1', ordre: 1, label: 'Acompte 1', pourcentage: 40, declencheur: 'À la signature' },
    { id: 'a2', ordre: 2, label: 'Acompte 2', pourcentage: 60, declencheur: 'À la livraison' },
  ],
}
export const ACOMPTE: Doc = { ...commun, id: id(2), docNumber: 'AC-2026-001', status: 'pending', factureSubType: 'acompte', parentInvoiceNumber: 'FACT-2026-001', acompteOrdre: 1, acompteTotal: 2, acomptePourcentage: 40, lines: lignes(600) }
export const PAYEE: Doc = { ...commun, id: id(3), docNumber: 'FACT-2026-002', status: 'paid', paidAt: '2026-06-05', lines: lignes(500) }
export const NUMEROTEE: Doc = { ...commun, id: id(4), docNumber: 'FACT-2026-003', status: 'brouillon', lines: lignes(250) }
export const BROUILLON: Doc = { ...commun, id: id(5), docNumber: '', status: 'brouillon', clientName: 'Client Brouillon', lines: lignes(120) }
/** Venue d'un ancien navigateur : aucun identifiant de base. */
export const ANCIENNE: Doc = { ...commun, id: 'ancien', docNumber: 'FACT-2025-009', status: 'envoye', docDate: '2025-06-01', lines: lignes(80) }
export const DOCUMENTS: Doc[] = [EMISE, ACOMPTE, PAYEE, NUMEROTEE, BROUILLON, ANCIENNE]

export const SOCIETE = {
  id: 'fiche-1', user_id: 'compte-1', company_name: 'Bâtiment Exemple', email: 'contact@exemple.test', phone: '0100000000', bio: '', language: 'fr',
  company_address: '2 avenue Nouvelle', legal_form: 'SARL', logo_url: 'logo.png',
}

/** Page factice : la liste qu'elle garde, ce qu'elle a remis à l'éditeur, et le stockage du navigateur. */
export function pageFactice(role: RoleListe, documents: Doc[] = DOCUMENTS) {
  let liste = structuredClone(documents)
  const brouillon = (doc: Doc) => doc.status === 'brouillon'
  localStorage.setItem(`fixit_documents_${SOCIETE.id}`, JSON.stringify(liste.filter((doc) => !brouillon(doc))))
  localStorage.setItem(`fixit_drafts_${SOCIETE.id}`, JSON.stringify(liste.filter(brouillon)))
  const lire = (cle: string) => JSON.parse(localStorage.getItem(`${cle}_${SOCIETE.id}`) ?? '[]') as Doc[]
  return {
    role,
    get liste() { return liste },
    stockage: () => ({ documents: lire('fixit_documents'), brouillons: lire('fixit_drafts') }),
    setSavedDocuments: vi.fn((maj: Doc[] | ((avant: Doc[]) => Doc[])) => { liste = typeof maj === 'function' ? maj(liste) : maj }),
    openFactureForm: vi.fn((doc?: Doc | null) => { envois.push(['éditeur', doc ? structuredClone(doc) : null]) }),
  }
}
