/**
 * Fenêtre d'analyse de rentabilité d'un document (formulaire actuel et design final) : ce que ses routes répondent, et ce
 * que la page envoie. Les essais des deux fenêtres lisent le même relevé. Données fictives.
 */
import { vi } from 'vitest'

export const ANALYSE = '/api/devis/analyser-rentabilite'

/** Une réponse du serveur ; 0 : le réseau ne répond pas. */
export interface Reponse { statut: number; corps: unknown }

/** Réponses par adresse ou par table de /api/btp ; `analyses` : corps envoyés, dans l'ordre ; `lectures` : tables lues. */
export const serveur: { reponses: Record<string, Reponse>; lectures: string[]; analyses: unknown[]; entetes: unknown[]; attente: Promise<void> | null } = {
  reponses: {}, lectures: [], analyses: [], entetes: [], attente: null,
}

export const MEMBRES = [
  { id: 'm1', prenom: 'Ana', nom: 'Exemple', type_compte: 'chef_chantier', role_perso: '', cout_horaire: 20, actif: true },
  { id: 'm2', prenom: 'Rui', nom: 'Modelo', type_compte: 'ouvrier', role_perso: 'Façadier', cout_horaire: 15.5, actif: true },
  { id: 'm3', prenom: 'Léo', nom: 'Ancien', type_compte: 'ouvrier', cout_horaire: 99, actif: false },
]
export const CHARGES = [
  { montant: 1200, frequence: 'annuel' }, { montant: 300, frequence: 'trimestriel' }, { montant: 400, frequence: 'mensuel' },
]
export const LIGNE = { id: 1, description: 'Pose de carrelage', qty: 10, unit: 'm2', priceHT: 40, tvaRate: 20, totalHT: 400 }

const ligneAnalysee = (description: string, suite: object = {}) => ({ description, qty: 10, unit: 'm2', priceHT: 40, totalHT: 400, matched: false, ...suite })
/** Réponse de la route : quatre lignes, une par verdict, et une marge correcte. */
export const RESULTAT = {
  lignesAnalysees: [
    ligneAnalysee('Pose de carrelage', { matched: true, refPrestation: 'Pose carrelage sol', refPrixMoyen: 50, refPrixMin: 42, refPrixMax: 60, ecartPct: -20, verdict: 'trop_bas', matchScore: 1 }),
    ligneAnalysee('Peinture', { matched: true, refPrestation: 'Peinture mur', refPrixMoyen: 38.5, refPrixMin: 30, refPrixMax: 45, ecartPct: 3.9, verdict: 'ok', matchScore: 1 }),
    ligneAnalysee('Dépose', { matched: true, refPrestation: 'Dépose sol', refPrixMoyen: 25, refPrixMin: 20, refPrixMax: 30, ecartPct: 60, verdict: 'trop_haut', matchScore: 1 }),
    ligneAnalysee('Divers'),
  ],
  totaux: {
    caHT: 1600, coutMOBrut: 800, coutChargesPatronales: 360, coutMOTotal: 1160, chargesFixesProrata: 50, coutTotal: 1210, beneficeNet: 390, margePct: 24.4,
    heuresTotal: 40, coutHoraireMoyen: 20, chargesPatronalesPct: 45, chargesFixesMensuelles: 300,
  },
  stats: { nbLignes: 4, nbMatched: 3, nbTropBas: 1, nbOk: 1, nbTropHaut: 1, nbNonAnalysees: 1 },
  niveau: 'correct', constat: '✅ Marge correcte : 24.4%.',
}

/** Session ouverte ou fermée, à mettre dans une fabrique de vi.mock. */
export const session: { jeton: string | null } = { jeton: 'jeton' }
export const supabaseAvecSession = () => ({
  supabase: { auth: { getSession: () => Promise.resolve({ data: { session: session.jeton ? { access_token: session.jeton } : null } }) } },
})

const repondre = ({ statut, corps }: Reponse): Response => {
  if (statut === 0) throw new TypeError('réseau coupé')
  return new Response(typeof corps === 'string' ? corps : JSON.stringify(corps), { status: statut })
}

/** Société au travail : réglages, équipe et charges lus, analyse réussie. */
export function preparerLAnalyse(): void {
  Object.assign(serveur, { lectures: [], analyses: [], entetes: [], attente: null })
  session.jeton = 'jeton'
  serveur.reponses = {
    settings: { statut: 200, corps: { settings: { statut_juridique: 'sarl', charges_patronales_pct: 42 } } },
    membres: { statut: 200, corps: { membres: MEMBRES } },
    charges_fixes: { statut: 200, corps: { charges_fixes: CHARGES } },
    [ANALYSE]: { statut: 200, corps: RESULTAT },
  }
  vi.stubGlobal('fetch', async (adresse: string, options: RequestInit = {}) => {
    serveur.entetes.push([options.method ?? 'GET', options.headers])
    if (adresse !== ANALYSE) {
      const table = adresse.split('table=')[1]
      serveur.lectures.push(adresse)
      return repondre(serveur.reponses[table])
    }
    serveur.analyses.push(JSON.parse(String(options.body)))
    const reponse = serveur.reponses[ANALYSE]
    await serveur.attente
    return repondre(reponse)
  })
}
