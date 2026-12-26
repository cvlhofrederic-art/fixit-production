/**
 * Rapports d'intervention (« relatórios de obra » côté société BTP) : leur forme, leur ligne dans rapports_btp, leur
 * copie dans le navigateur et ce qui s'en tire (numéro, durée, courriel). Partagés par le hook useRapports et les écrans.
 */

import { avecListes } from '@/lib/rapports-listes'

export type StatutRapport = 'termine' | 'en_cours' | 'a_reprendre' | 'sous_garantie'

export interface RapportIntervention {
  id: string
  rapportNumber: string
  createdAt: string
  linkedBookingId: string | null
  linkedPhotoIds?: string[]
  refDevisFact: string
  // Artisan
  artisanName: string
  artisanAddress: string
  artisanPhone: string
  artisanEmail: string
  artisanSiret: string
  artisanInsurance: string
  // Client
  clientName: string
  clientPhone: string
  clientEmail: string
  clientAddress: string
  // Intervention
  interventionDate: string
  startTime: string
  endTime: string
  siteAddress: string
  motif: string
  // Travaux
  travaux: string[]
  materiaux: string[]
  observations: string
  recommendations: string
  status: StatutRapport
  sentStatus?: 'envoye' | 'non_envoye'
  sentAt?: string
  linkedDevisRef?: string
  linkedFactureRef?: string
  linkedDevisId?: string | null
  linkedFactureId?: string | null
}

// ── Ligne en base ──

/** Ligne de rapports_btp d'un rapport : titre, date, contenu (le reste du rapport), photos liées, statut. */
export function ligneRapport(r: RapportIntervention): Record<string, unknown> {
  const { id: _id, rapportNumber, interventionDate, linkedPhotoIds, status, ...rest } = r
  return {
    titre: rapportNumber || '',
    date: interventionDate || '',
    contenu: rest,
    photos: linkedPhotoIds || [],
    status: status || 'brouillon',
  }
}

/**
 * Ligne en base d'un rapport encore sous son identifiant local sur l'appareil : elle garde cet identifiant (`idLocal`),
 * qui la relie au rapport de l'appareil au chargement suivant (completerParLaBase). Une modification envoyée sans lui
 * (section quittée puis rouverte avant la réponse de la création) faisait apparaître le rapport deux fois sous le même
 * numéro (relecture adverse du 16/11/2026).
 */
export function ligneAvecIdLocal(r: RapportIntervention): Record<string, unknown> {
  const ligne = ligneRapport(r)
  return { ...ligne, contenu: { ...(ligne.contenu as Record<string, unknown>), idLocal: r.id } }
}

/** Ligne de rapports_btp, telle que la rend GET /api/btp?table=rapports. */
export interface LigneRapportEnBase {
  id: string
  titre?: string | null
  date?: string | null
  contenu?: unknown
  photos?: unknown
  status?: string | null
}

/** Rapport d'une ligne de la base : ses colonnes passent avant son contenu. */
export function rapportDeLaBase(ligne: LigneRapportEnBase): RapportIntervention {
  const contenu: Partial<RapportIntervention> = typeof ligne.contenu === 'object' && ligne.contenu !== null ? ligne.contenu : {}
  return {
    ...avecListes(contenu),
    id: ligne.id,
    rapportNumber: ligne.titre || contenu.rapportNumber || '',
    interventionDate: ligne.date || contenu.interventionDate || '',
    linkedPhotoIds: Array.isArray(ligne.photos) ? ligne.photos : [],
    status: ligne.status || contenu.status || 'brouillon',
  } as RapportIntervention
}

const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Rapport présent en base : son identifiant est celui de la base (les identifiants locaux ne sont pas des UUID). */
export const estEnBase = (id: string | undefined): boolean => !!id && FORMAT_UUID.test(id)

// ── Copie du navigateur ──

/** Clé des rapports d'un compte dans le navigateur, lue aussi par les formulaires de devis (« Joindre un rapport »). */
export const cleRapports = (idCompte: string | undefined): string => `fixit_rapports_${idCompte}`

/**
 * Rapports de l'appareil complétés par la base : un rapport de l'appareil n'est jamais remplacé ; un rapport créé ici
 * dont la réponse du serveur s'est perdue (la base garde son identifiant local dans `idLocal`) prend l'identifiant de
 * la base au lieu d'apparaître deux fois ; les rapports absents de l'appareil sont ajoutés. null : rien ne change.
 */
export function completerParLaBase(locaux: RapportIntervention[], enBase: RapportIntervention[]): RapportIntervention[] | null {
  const idsLocaux = new Set(locaux.map(r => r.id))
  const idDeLaBase = new Map<string, string>()
  const ajoutes: RapportIntervention[] = []
  for (const r of enBase) {
    if (idsLocaux.has(r.id)) continue
    const { idLocal, ...rapport } = r as RapportIntervention & { idLocal?: unknown }
    if (typeof idLocal === 'string' && idsLocaux.has(idLocal)) idDeLaBase.set(idLocal, r.id)
    else ajoutes.push(rapport)
  }
  if (idDeLaBase.size === 0 && ajoutes.length === 0) return null
  return [...locaux.map(r => (idDeLaBase.has(r.id) ? { ...r, id: idDeLaBase.get(r.id) ?? r.id } : r)), ...ajoutes]
}

/**
 * Applique `changer` à la liste des rapports RELUE sur l'appareil au moment d'écrire, et non à celle de la section qui a
 * lancé l'écriture : une écriture en base qui aboutit après qu'on a quitté puis rouvert la section n'efface plus ce que
 * la section rouverte a enregistré entre-temps (relecture adverse du 16/11/2026). Rien n'est écrit si la liste ne change
 * pas ou si le stockage est illisible ; rien n'en est jamais retiré d'autre que ce que `changer` retire.
 */
export function modifierRapportsDuStockage(cle: string, changer: (liste: RapportIntervention[]) => RapportIntervention[]): void {
  let brut: string | null
  let liste: unknown
  try {
    brut = localStorage.getItem(cle)
    liste = brut ? JSON.parse(brut) : []
  } catch (e) {
    console.warn('[storage] rapports de l\'appareil illisibles : liste non réécrite', e)
    return
  }
  if (!Array.isArray(liste)) {
    console.warn('[storage] rapports de l\'appareil illisibles : liste non réécrite')
    return
  }
  const suivante = JSON.stringify(changer(liste as RapportIntervention[]))
  if (suivante === (brut ?? '[]')) return
  try { localStorage.setItem(cle, suivante) } catch (e) { console.warn('[storage] saveRapports', e) }
}

// ── Ce qui se tire d'un rapport ──

/** Numéro du prochain rapport de l'année (« RAP-2026-008 ») ; chaque préfixe a son compteur. */
export function numeroRapportSuivant(rapports: readonly RapportIntervention[], prefixe: string): string {
  const serie = `${prefixe}-${new Date().getFullYear()}-`
  const dernier = rapports
    .filter(r => r.rapportNumber?.startsWith(serie))
    .reduce((max, r) => {
      const n = Number.parseInt(r.rapportNumber?.split('-').pop() || '0', 10)
      return n > max ? n : max
    }, 0)
  return `${serie}${String(dernier + 1).padStart(3, '0')}`
}

/** Durée d'une intervention entre deux heures « 09:00 » (« 2h30 ») ; null s'il en manque une ou si la fin ne suit pas le début. */
export function dureeIntervention(debut: string, fin: string): string | null {
  if (!debut || !fin) return null
  const [h1, m1] = debut.split(':').map(Number)
  const [h2, m2] = fin.split(':').map(Number)
  const minutes = (h2 * 60 + m2) - (h1 * 60 + m1)
  if (minutes <= 0) return null
  return `${Math.floor(minutes / 60)}h${minutes % 60 > 0 ? String(minutes % 60).padStart(2, '0') : '00'}`
}

export interface OptionsCourriel {
  isPt: boolean
  /** Société BTP : vocabulaire de la construction en portugais. */
  isBtp: boolean
  /** Société au gabarit Vitfix : son PDF s'intitule « Relatório Técnico », le courriel le nomme ainsi. */
  relatorioTecnico?: boolean
  /** « pt-PT » ou « fr-FR » : écriture de la date. */
  dateFmtLocale: string
}

/**
 * Lien mailto d'un rapport, à ouvrir par window.open : courriel préparé pour le client du professionnel, rédigé dans la
 * langue de l'interface (« relatório de obra » côté société BTP, « relatório técnico » pour une société au gabarit
 * Vitfix, « relatório de intervenção » côté artisan).
 */
export function lienCourrielRapport(r: RapportIntervention, { isPt, isBtp, relatorioTecnico, dateFmtLocale }: OptionsCourriel): string {
  let designacao = 'relatório de intervenção'
  if (isBtp) designacao = relatorioTecnico ? 'relatório técnico' : 'relatório de obra'
  const date = r.interventionDate ? new Date(`${r.interventionDate}T12:00:00`).toLocaleDateString(dateFmtLocale) : ''
  const emetteur = r.artisanName || 'Vitfix'
  const signature = [r.artisanName || '', ...(r.artisanPhone ? [r.artisanPhone] : [])].join('\n')
  const [sujet, corps] = isPt
    ? [
        `Relatório ${r.rapportNumber} · ${emetteur}`,
        `Caro(a) ${r.clientName || ''},\n\nSegue em anexo o ${designacao} ${r.rapportNumber} de ${date}.\n\nCom os melhores cumprimentos,\n${signature}`,
      ]
    : [
        `Rapport ${r.rapportNumber} — ${emetteur}`,
        `Bonjour ${r.clientName || ''},\n\nVeuillez trouver ci-joint le rapport d'intervention ${r.rapportNumber} du ${date}.\n\nCordialement,\n${signature}`,
      ]
  return `mailto:${encodeURIComponent(r.clientEmail)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`
}
