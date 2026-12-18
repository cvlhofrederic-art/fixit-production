'use client'

import { useState, useCallback } from 'react'
import { toast } from 'sonner'
import type { Absence } from '@/lib/types'
import { authFetch } from '@/lib/api-client'
import { lireJetonAcces } from '@/lib/auth/jeton-acces'
import { messageEchecEnregistrement, type TexteDeRepli } from '@/lib/agenda/echec-enregistrement'
import type { AbsenceAffichee } from '@/lib/absences-artisan'
import { cleDate } from '@/lib/agenda/dates'

// Absences de l'agenda (artisan et société BTP).
//
// Jusqu'au 28/11/2026, la création et la suppression partaient sans jeton : `getAuthUser` ne lit que l'en-tête
// `Authorization: Bearer` (lib/auth-helpers.ts), la route répondait 401, et l'écran gardait l'absence dans le
// navigateur seul (`fixit_absences_<id>`) sans rien dire. Elle semblait enregistrée, mais n'existait pas en base : la
// prise de rendez-vous publique (GET /api/artisan-absences) ne la voyait pas. Maintenant :
//   - l'appel porte la session du compte ;
//   - un échec se dit (toast traduit) ; la fenêtre reste ouverte avec la saisie, pour réessayer ;
//   - une absence créée n'apparaît dans l'agenda qu'une fois enregistrée, repérée `enBase`.
// Le cache du navigateur n'est pas vidé : les saisies qui y ont été gardées pendant la panne restent affichées par la
// page (fusionnerAbsences, lib/absences-artisan.ts) et « Supprimer » les retire.

const ECHEC_CREATION: TexteDeRepli = {
  fr: "L'absence n'a pas été enregistrée. Réessayez.",
  pt: 'A ausência não foi guardada. Tente novamente.',
}
const ECHEC_SUPPRESSION: TexteDeRepli = {
  fr: "L'absence n'a pas été supprimée. Réessayez.",
  pt: 'A ausência não foi removida. Tente novamente.',
}

/**
 * Jeton de la session, ou null après avoir dit pourquoi : session absente (« Session expirée »), ou session
 * momentanément illisible (verrou, délai, réseau), qui n'est pas une déconnexion.
 */
async function jetonDuCompte(isPt: boolean, repli: TexteDeRepli): Promise<string | null> {
  const { jeton, indisponible } = await lireJetonAcces()
  if (jeton) return jeton
  toast.error(messageEchecEnregistrement(indisponible ? null : 401, {}, isPt, repli))
  return null
}

/**
 * `artisanId` : le compte du tableau de bord, qui range le cache du navigateur (`fixit_absences_<id>`).
 * `ficheId` : la fiche dont l'agenda est affiché, où les absences sont enregistrées. Celle de la société pour un
 * compte invité (idFicheDocuments, lib/documents/identite-documents.ts) ; pour tous les autres, la sienne, donc
 * `artisanId` (valeur par défaut).
 */
export function useAbsences(artisanId: string | undefined, isPt: boolean, ficheId: string | undefined = artisanId) {
  const [absences, setAbsences] = useState<AbsenceAffichee[]>([])
  const [showAbsenceModal, setShowAbsenceModal] = useState(false)
  const [newAbsence, setNewAbsence] = useState({
    start_date: '', end_date: '',
    reason: isPt ? 'Férias' : 'Vacances',
    label: '',
  })

  const createAbsence = useCallback(async () => {
    if (!ficheId || !newAbsence.start_date || !newAbsence.end_date) return
    const jeton = await jetonDuCompte(isPt, ECHEC_CREATION)
    if (!jeton) return
    let res: Response
    try {
      res = await authFetch('/api/artisan-absences', jeton, {
        method: 'POST',
        body: JSON.stringify({ artisan_id: ficheId, ...newAbsence }),
      })
    } catch {
      toast.error(messageEchecEnregistrement(null, {}, isPt, ECHEC_CREATION))
      return
    }
    const corps = await res.json().catch(() => ({})) as { data?: Absence; code?: string }
    if (!res.ok || !corps.data) {
      toast.error(messageEchecEnregistrement(res.status, corps, isPt, ECHEC_CREATION))
      return
    }
    const enregistree: AbsenceAffichee = { ...corps.data, enBase: true }
    setAbsences(prev => [...prev, enregistree])
    setShowAbsenceModal(false)
    setNewAbsence({ start_date: '', end_date: '', reason: isPt ? 'Férias' : 'Vacances', label: '' })
  }, [ficheId, newAbsence, isPt])

  const deleteAbsence = useCallback(async (absenceId: string) => {
    const jeton = await jetonDuCompte(isPt, ECHEC_SUPPRESSION)
    if (!jeton) return
    let res: Response
    try {
      res = await authFetch(`/api/artisan-absences?id=${encodeURIComponent(absenceId)}`, jeton, { method: 'DELETE' })
    } catch {
      toast.error(messageEchecEnregistrement(null, {}, isPt, ECHEC_SUPPRESSION))
      return
    }
    // 404 : l'absence n'existe pas en base. C'est une saisie gardée dans ce seul navigateur pendant la panne : rien à
    // supprimer côté serveur, elle est retirée de l'écran et du cache comme avant.
    if (!res.ok && res.status !== 404) {
      const corps = await res.json().catch(() => ({}))
      toast.error(messageEchecEnregistrement(res.status, corps, isPt, ECHEC_SUPPRESSION))
      return
    }
    // Le cache n'est tenu que pour l'agenda du compte lui-même. Celui d'un compte invité est l'agenda de la société,
    // dont les libellés peuvent porter le nom d'un client : il n'a pas à en garder une copie (ni dans son navigateur,
    // ni dans son espace `user_storage`, que le cache recopie).
    const tenirLeCache = !!artisanId && ficheId === artisanId
    // Mise à jour à partir de l'état courant, pas de celui du clic : une autre création ou suppression a pu aboutir
    // pendant l'attente du serveur. L'écriture du cache est idempotente (même liste pour un même état).
    setAbsences(prev => {
      const restantes = prev.filter((a: Absence) => a.id !== absenceId)
      if (tenirLeCache) localStorage.setItem(`fixit_absences_${artisanId}`, JSON.stringify(restantes))
      return restantes
    })
  }, [artisanId, ficheId, isPt])

  // Jour LOCAL (29/11/2026) : toISOString décalait d'un jour les cases du mois (0 h locale), comme useCalendar.
  const isDateAbsent = useCallback((date: Date) => {
    const dateStr = cleDate(date)
    const match = absences.find((a: Absence) => dateStr >= a.start_date && dateStr <= a.end_date)
    return match
      ? { absent: true, reason: match.reason || '', label: match.label || '', source: match.source || 'manual', id: match.id }
      : { absent: false, reason: '', label: '', source: '', id: '' }
  }, [absences])

  return {
    absences, setAbsences,
    showAbsenceModal, setShowAbsenceModal,
    newAbsence, setNewAbsence,
    createAbsence, deleteAbsence, isDateAbsent,
  }
}
