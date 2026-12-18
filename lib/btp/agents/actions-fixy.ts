/**
 * Action que Fixy BTP peut proposer dans sa réponse (balise ##ACTION##) : créer un chantier. Comme côté syndic, rien ne
 * s'exécute sans le clic « Confirmer » de l'utilisateur ; le chantier part alors par le même chemin que l'écran
 * Chantiers (useBTPData → POST /api/btp), avec ses contrôles et le périmètre du compte.
 *
 * Seule la création est proposée : Fixy ne modifie ni ne supprime aucune donnée existante de la société.
 * Fichier partagé navigateur / serveur (aucune dépendance serveur).
 */
import type { LangueAgentBtp } from './agents'

/** Chantier proposé par Fixy, aux noms des champs du formulaire de l'écran Chantiers. */
export interface ChantierProposeFixy {
  titre: string
  client?: string
  adresse?: string
  ville?: string
  codePostal?: string
  dateDebut?: string
  dateFin?: string
  budget?: number
  description?: string
}

export interface ActionFixyBtp {
  type: 'create_chantier'
  chantier: ChantierProposeFixy
}

const FORMAT_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Date AAAA-MM-JJ réelle (le 2026-02-30 est refusé), sinon undefined. */
function dateValide(valeur: unknown): string | undefined {
  if (typeof valeur !== 'string' || !FORMAT_DATE.test(valeur.trim())) return undefined
  const texte = valeur.trim()
  const date = new Date(`${texte}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === texte ? texte : undefined
}

function texte(valeur: unknown, max: number): string | undefined {
  if (typeof valeur !== 'string' && typeof valeur !== 'number') return undefined
  const propre = String(valeur).trim()
  return propre ? propre.slice(0, max) : undefined
}

/** Montant écrit en texte : espaces (insécables comprises) et « € » ignorés, virgule décimale. */
function montantEnTexte(texte: string): number {
  const brut = texte.replace(/[\s€]/g, '')
  // « 12.500 » ou « 1.250.000,50 » (écriture portugaise) : les points séparent les milliers.
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(brut)) return Number(brut.replace(/\./g, '').replace(',', '.'))
  return Number(brut.replace(',', '.'))
}

/** Montant positif ou nul (« 12 500 », « 12500,50 », « 12.500 » acceptés) ; sinon undefined. */
function montant(valeur: unknown): number | undefined {
  let nombre: number
  if (typeof valeur === 'number') nombre = valeur
  else if (typeof valeur === 'string') nombre = montantEnTexte(valeur)
  else return undefined
  return Number.isFinite(nombre) && nombre >= 0 ? Math.round(nombre * 100) / 100 : undefined
}

/**
 * Action lue dans la réponse de l'agent, ramenée à ce que l'écran Chantiers accepte ; null si elle n'est pas une
 * création de chantier exploitable (type inconnu, titre absent). Les champs invalides sont laissés de côté.
 */
export function normaliserActionFixyBtp(brut: unknown): ActionFixyBtp | null {
  if (!brut || typeof brut !== 'object') return null
  const action = brut as Record<string, unknown>
  if (action.type !== 'create_chantier') return null
  const titre = texte(action.titre, 200)
  if (!titre) return null
  const chantier: ChantierProposeFixy = { titre }
  const champs: Array<[keyof ChantierProposeFixy, string | number | undefined]> = [
    ['client', texte(action.client, 200)],
    ['adresse', texte(action.adresse, 300)],
    ['ville', texte(action.ville, 120)],
    ['codePostal', texte(action.code_postal ?? action.codePostal, 20)],
    ['dateDebut', dateValide(action.date_debut ?? action.dateDebut)],
    ['dateFin', dateValide(action.date_fin ?? action.dateFin)],
    ['budget', montant(action.budget)],
    ['description', texte(action.description, 2000)],
  ]
  for (const [cle, valeur] of champs) {
    if (valeur !== undefined) Object.assign(chantier, { [cle]: valeur })
  }
  // Fin avant le début : la date de fin est retirée plutôt que d'enregistrer un chantier incohérent.
  if (chantier.dateDebut && chantier.dateFin && chantier.dateFin < chantier.dateDebut) delete chantier.dateFin
  return { type: 'create_chantier', chantier }
}

const LIBELLES: Record<LangueAgentBtp, { action: string; champs: Record<keyof ChantierProposeFixy, string> }> = {
  fr: {
    action: 'Créer un chantier',
    champs: {
      titre: 'Chantier', client: 'Client', adresse: 'Adresse', ville: 'Ville', codePostal: 'Code postal',
      dateDebut: 'Début', dateFin: 'Fin', budget: 'Budget', description: 'Description',
    },
  },
  pt: {
    action: 'Criar uma obra',
    champs: {
      titre: 'Obra', client: 'Cliente', adresse: 'Morada', ville: 'Localidade', codePostal: 'Código postal',
      dateDebut: 'Início', dateFin: 'Fim', budget: 'Orçamento', description: 'Descrição',
    },
  },
}

/** Libellé et détails de l'action, pour la carte Confirmer / Ignorer de la page de l'agent. */
export function decrireActionFixyBtp(action: ActionFixyBtp, langue: LangueAgentBtp): { libelle: string; details: string[] } {
  const { action: libelle, champs } = LIBELLES[langue]
  const format = new Intl.NumberFormat(langue === 'pt' ? 'pt-PT' : 'fr-FR', { style: 'currency', currency: 'EUR' })
  const details = (Object.keys(champs) as Array<keyof ChantierProposeFixy>)
    .filter((cle) => action.chantier[cle] !== undefined)
    .map((cle) => {
      const valeur = action.chantier[cle]
      const affiche = cle === 'budget' && typeof valeur === 'number' ? format.format(valeur) : String(valeur).slice(0, 200)
      return `${champs[cle]} : ${affiche}`
    })
  return { libelle, details }
}

/**
 * Message affiché une fois le chantier enregistré. Fixy n'en calcule pas la position GPS : la fiche la place à partir
 * de l'adresse (pointage géolocalisé, alerte météo), d'où le rappel.
 */
export const confirmationChantierCree = (titre: string, langue: LangueAgentBtp): string =>
  langue === 'pt'
    ? `✅ Obra « ${titre} » criada. Encontra-a em **Obras**, com o estado « Pendente ». Abra a ficha para confirmar a morada e a localização GPS (registo de horas e alerta meteorológico).`
    : `✅ Chantier « ${titre} » créé. Vous le retrouvez dans **Chantiers**, au statut « En attente ». Ouvrez sa fiche pour vérifier l’adresse et placer sa position GPS (pointage et alerte météo).`
