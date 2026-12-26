'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { MESSAGES_EQUIPE, type CompteEquipe, type Invitation, type ModificationsDuCompte, type ReponseEquipe } from '@/lib/btp/comptes-equipe'
import { supabase } from '@/lib/supabase'

const ADRESSE = '/api/pro/team'
/** La liste reste en mémoire 30 secondes : revenir sur l'écran ne montre pas « Chargement ». */
const DUREE_DE_LA_MEMOIRE = 30_000
const ERREUR_CHARGEMENT = { pt: 'Erro ao carregar a equipa', fr: "Erreur lors du chargement de l'équipe" }
const SANS_REPONSE: ReponseEquipe = { reussi: false, statut: 0, corps: {} }

type FenetreAvecMemoire = Window & { __team_members_cache?: { data: CompteEquipe[]; at: number } }

function listeEnMemoire(): CompteEquipe[] | null {
  if (typeof window === 'undefined') return null
  const memoire = (window as FenetreAvecMemoire).__team_members_cache
  return memoire && Date.now() - memoire.at < DUREE_DE_LA_MEMOIRE ? memoire.data : null
}
function garder(liste: CompteEquipe[]): void {
  (window as FenetreAvecMemoire).__team_members_cache = { data: liste, at: Date.now() }
}
/** La liste gardée n'est plus sûre : revenir sur l'écran la relira. */
function oublier(): void {
  delete (window as FenetreAvecMemoire).__team_members_cache
}

async function jetonDeSession(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession()
  return session?.access_token || null
}

/** Liste du serveur, raison de l'échec, ou null sans session : rien n'est alors demandé ni annoncé. */
type Lecture = { liste: CompteEquipe[] } | { echec: { pt: string; fr: string } } | null

async function lireLaListe(): Promise<Lecture> {
  try {
    const jeton = await jetonDeSession()
    if (!jeton) return null
    const res = await fetch(ADRESSE, { headers: { Authorization: `Bearer ${jeton}` }, cache: 'no-store' })
    if (res.ok) return { liste: ((await res.json()) as { members?: CompteEquipe[] }).members || [] }
    // Panne (503) : le motif traduit, qui dit de réessayer.
    const { code } = await res.json().catch(() => ({})) as { code?: string }
    return { echec: (code ? MESSAGES_EQUIPE[code] : undefined) ?? ERREUR_CHARGEMENT }
  } catch {
    return { echec: ERREUR_CHARGEMENT }
  }
}

async function envoyer(methode: 'POST' | 'PATCH' | 'DELETE', corps?: unknown, parametres = ''): Promise<ReponseEquipe> {
  try {
    const autorisation = { Authorization: `Bearer ${await jetonDeSession()}` }
    const res = await fetch(`${ADRESSE}${parametres}`, corps === undefined
      ? { method: methode, headers: autorisation }
      : { method: methode, headers: { 'Content-Type': 'application/json', ...autorisation }, body: JSON.stringify(corps) })
    const lu = await res.json().catch(() => null) as ReponseEquipe['corps'] | null
    // Invitation dont la réponse est illisible : on ne sait pas si l'e-mail est parti, l'écran ne l'annonce pas.
    if (methode === 'POST' && lu === null) return SANS_REPONSE
    return { reussi: res.ok, statut: res.status, corps: lu ?? {} }
  } catch {
    // Dit par l'écran : un statut 0 est une demande restée sans réponse.
    return SANS_REPONSE
  }
}

export interface ComptesEquipe {
  /** Tous les comptes de la société, dans l'ordre du serveur. */
  comptes: CompteEquipe[]
  /** Première lecture en cours. */
  enLecture: boolean
  /** La dernière lecture a réussi. Sinon la liste est inconnue ou ancienne, et non vide. */
  lue: boolean
  /**
   * Écritures : chacune rend la réponse du serveur, que l'écran annonce, et relit la liste quand elle a réussi.
   */
  inviter: (invitation: Invitation) => Promise<ReponseEquipe>
  activer: (compte: CompteEquipe, actif: boolean) => Promise<ReponseEquipe>
  supprimer: (compte: CompteEquipe) => Promise<ReponseEquipe>
  modifier: (compte: CompteEquipe, modifications: ModificationsDuCompte) => Promise<ReponseEquipe>
}

/** Comptes utilisateurs de la société (écrans actuel et final). Un échec de lecture est annoncé ici, dans la langue de l'écran. */
export function useComptesEquipe({ isPt }: { isPt: boolean }): ComptesEquipe {
  const [depart] = useState(listeEnMemoire)
  const [comptes, setComptes] = useState<CompteEquipe[]>(depart ?? [])
  const [enLecture, setEnLecture] = useState(!depart)
  const [lue, setLue] = useState(!!depart)

  const recevoir = useCallback((lecture: Lecture) => {
    setEnLecture(false)
    if (!lecture) return
    if ('echec' in lecture) {
      // Sans ce message, une erreur du serveur affichait « aucun membre » comme une équipe vide.
      oublier()
      setLue(false)
      toast.error(isPt ? lecture.echec.pt : lecture.echec.fr)
      return
    }
    setComptes(lecture.liste)
    setLue(true)
    garder(lecture.liste)
  }, [isPt])

  useEffect(() => {
    if (!listeEnMemoire()) void lireLaListe().then(recevoir)
  }, [recevoir])

  const relire = () => { void lireLaListe().then(recevoir) }
  /** Une écriture réussie relit la liste, sans la mémoire. */
  const puisRelire = async (demande: Promise<ReponseEquipe>) => {
    const reponse = await demande
    if (reponse.reussi) relire()
    return reponse
  }

  return {
    comptes, enLecture, lue,
    inviter: invitation => puisRelire(envoyer('POST', invitation)),
    activer: (compte, actif) => puisRelire(envoyer('PATCH', { member_id: compte.id, is_active: actif })),
    supprimer: compte => puisRelire(envoyer('DELETE', undefined, `?member_id=${compte.id}`)),
    modifier: async (compte, modifications) => {
      const reponse = await envoyer('PATCH', { member_id: compte.id, ...modifications })
      if (!reponse.reussi) return reponse
      // La liste suit ce qui vient d'être enregistré, même si la relecture qui suit tombe en panne : rouvrir la fenêtre
      // sur les dérogations d'avant, puis enregistrer, aurait défait ce changement sans le dire.
      const { permissions } = modifications
      if (permissions) setComptes(liste => liste.map(c => (c.id === compte.id ? { ...c, permission_overrides: permissions } : c)))
      oublier()
      relire()
      return reponse
    },
  }
}
