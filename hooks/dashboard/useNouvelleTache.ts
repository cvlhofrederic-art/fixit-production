import { useCallback, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { lireDocumentsDesChantiers } from '@/lib/documents/societe-client'
import { MESSAGES_REFUS_DOCUMENTS, messageRefusDocuments } from '@/lib/documents/messages-refus'
import { devisDeLObra, erreurPeriode, memeLigne, type DevisDeLObra, type LigneDevisPlanifiable } from '@/lib/btp/gantt-taches-devis'
import { TACHE_VIERGE, tacheDeLaSaisie, type SaisieTache, type SousTache } from '@/lib/btp/taches-gantt'

/** Devis de l'obra choisie dans le formulaire « Nova tarefa ». `message` : refus du serveur, dans la langue de l'écran. */
type EtatDevisObra =
  | { chantierId: string; etat: 'chargement' }
  | { chantierId: string; etat: 'ok'; devis: DevisDeLObra[] }
  | { chantierId: string; etat: 'aucun_droit' }
  | { chantierId: string; etat: 'erreur'; message?: string }

/** Pourquoi aucune ligne de devis ne peut être choisie, une fois la lecture des devis de l'obra revenue. */
export type ManqueDeLignes = 'erreur' | 'aucun_droit' | 'devis_sans_ligne' | 'aucun_devis'

/** Colonnes des devis lus pour le formulaire : les lignes (items) et le chantier rattaché. */
const COLONNES_DEVIS_GANTT = 'id, numero, items, chantier_id, created_at'

/** Titulaire de la société : devis de l'obra lus depuis le navigateur, sous RLS. */
async function lireDevisTitulaire(ficheId: string, chantierId: string): Promise<EtatDevisObra> {
  const { data, error } = await supabase.from('devis').select(COLONNES_DEVIS_GANTT)
    .eq('artisan_id', ficheId).eq('chantier_id', chantierId).is('deleted_at', null).order('created_at', { ascending: false })
  if (error) {
    console.error('[Gantt] devis de l’obra illisibles :', error.message)
    return { chantierId, etat: 'erreur' }
  }
  return { chantierId, etat: 'ok', devis: devisDeLObra((data ?? []) as unknown as Record<string, unknown>[], chantierId) }
}

/** Compte invité : devis de la société lus par le serveur (une lecture pour tout l'écran), ceux de l'obra gardés. */
async function lireDevisInvite(lecture: ReturnType<typeof lireDocumentsDesChantiers>, chantierId: string, isPt: boolean): Promise<EtatDevisObra> {
  const lu = await lecture
  if (lu.ok) return { chantierId, etat: 'ok', devis: devisDeLObra(lu.valeur.devis, chantierId) }
  console.error('[Gantt] devis de la société illisibles :', lu.message)
  if (lu.code === 'aucun_droit') return { chantierId, etat: 'aucun_droit' }
  const connu = !!lu.code && lu.code in MESSAGES_REFUS_DOCUMENTS
  return { chantierId, etat: 'erreur', message: connu ? messageRefusDocuments(lu, isPt) : undefined }
}

/** La raison pour laquelle la liste des lignes est vide ; null tant que la lecture n'est pas revenue, ou s'il y en a. */
function manqueDeLignes(lu: EtatDevisObra | null, lignes: readonly LigneDevisPlanifiable[]): ManqueDeLignes | null {
  if (!lu || lu.etat === 'chargement') return null
  if (lu.etat !== 'ok') return lu.etat
  if (lignes.length > 0) return null
  return lu.devis.length > 0 ? 'devis_sans_ligne' : 'aucun_devis'
}

/**
 * Formulaire « Nouvelle tâche » du Planning Gantt : saisie, devis de l'obra choisie (chaque tâche correspond à une de
 * leurs lignes) et contrôles, partagés par l'écran actuel et celui du design final. Chaque écran a ses textes.
 *
 * Devis lus au choix de l'obra et gardés pour la durée de l'écran ; une réponse dépassée (autre obra choisie entre-temps)
 * est ignorée. Titulaire : lecture directe sous RLS, obra par obra. Compte invité (`devisParLeServeur`) : le serveur rend
 * tous les devis de la société, lus une fois pour l'écran (la route est limitée à 30 lectures par minute, partagées avec
 * Obras et Météo).
 */
export function useNouvelleTache({ userId, isPt, devisParLeServeur, sousTaches, ajouter }: {
  userId: string; isPt: boolean; devisParLeServeur: boolean
  sousTaches: readonly SousTache[]; ajouter: (tache: SousTache) => void
}) {
  const [saisie, setSaisie] = useState(TACHE_VIERGE)
  const [devisObra, setDevisObra] = useState<EtatDevisObra | null>(null)
  const demandeDevisRef = useRef(0)
  const devisLusRef = useRef(new Map<string, DevisDeLObra[]>())
  const lectureSocieteRef = useRef<ReturnType<typeof lireDocumentsDesChantiers> | null>(null)

  const chargerDevisObra = useCallback(async (chantierId: string, relire = false) => {
    const demande = ++demandeDevisRef.current
    const dejaLus = relire ? undefined : devisLusRef.current.get(chantierId)
    if (dejaLus) { setDevisObra({ chantierId, etat: 'ok', devis: dejaLus }); return }
    setDevisObra({ chantierId, etat: 'chargement' })
    let resultat: EtatDevisObra
    try {
      if (devisParLeServeur) {
        if (relire || !lectureSocieteRef.current) lectureSocieteRef.current = lireDocumentsDesChantiers()
        const lecture = lectureSocieteRef.current
        resultat = await lireDevisInvite(lecture, chantierId, isPt)
        // Une lecture en échec n'est pas gardée : le choix suivant réessaie.
        if (resultat.etat !== 'ok' && lectureSocieteRef.current === lecture) lectureSocieteRef.current = null
      } else {
        resultat = await lireDevisTitulaire(userId, chantierId)
      }
    } catch (e) {
      console.error('[Gantt] lecture des devis de l’obra :', e)
      lectureSocieteRef.current = null
      resultat = { chantierId, etat: 'erreur' }
    }
    if (demande !== demandeDevisRef.current) return
    if (resultat.etat === 'ok') devisLusRef.current.set(chantierId, resultat.devis)
    setDevisObra(resultat)
  }, [devisParLeServeur, userId, isPt])

  const modifier = (changements: Partial<SaisieTache>) => setSaisie(s => ({ ...s, ...changements }))

  /** Changer d'obra vide la ligne choisie et lit les devis de la nouvelle. `aussi` : autres champs à remplir avec elle. */
  const choisirObra = (chantierId: string, aussi: Partial<SaisieTache> = {}) => {
    modifier({ ...aussi, chantierId, ligne: '' })
    if (chantierId) void chargerDevisObra(chantierId)
    else { demandeDevisRef.current += 1; setDevisObra(null) }
  }

  const vider = () => {
    setSaisie(TACHE_VIERGE)
    demandeDevisRef.current += 1
    setDevisObra(null)
  }

  // Les devis d'une autre obra ne comptent pas.
  const lu = saisie.chantierId && devisObra?.chantierId === saisie.chantierId ? devisObra : null
  const devis = lu?.etat === 'ok' ? lu.devis : []
  const lignes = devis.flatMap(d => d.lignes)
  const ligneChoisie = lignes.find(l => l.cle === saisie.ligne) ?? null
  const erreur = erreurPeriode(saisie)
  // Une obra et une ligne de l'un de ses devis sont exigées (sans obra, la tâche n'apparaissait nulle part), avec les
  // jours et l'horaire.
  const peutAjouter = !!saisie.chantierId && !!ligneChoisie && erreur === null

  return {
    saisie, modifier, choisirObra, vider,
    /** Devis de l'obra choisie, avec leurs lignes. */
    devis, lignes, ligneChoisie,
    enChargement: devisObra?.etat === 'chargement',
    manque: manqueDeLignes(lu, lignes),
    /** Raison d'une lecture refusée donnée par le serveur, dans la langue de l'écran. */
    messageDuServeur: lu?.etat === 'erreur' ? lu.message : undefined,
    relireLesDevis: () => { void chargerDevisObra(saisie.chantierId, true) },
    /** La ligne a déjà une tâche sur cette obra ; elle reste au choix (une ligne se fait parfois en plusieurs fois). */
    dejaPlanifiee: (ligne: LigneDevisPlanifiable) => sousTaches.some(st => st.chantierId === saisie.chantierId && memeLigne(st, ligne)),
    erreur, peutAjouter,
    /** Ajoute la tâche au planning et vide la saisie ; faux s'il manque quelque chose. */
    valider: (): boolean => {
      if (!peutAjouter || !ligneChoisie) return false
      ajouter(tacheDeLaSaisie(saisie, ligneChoisie))
      vider()
      return true
    },
  }
}
