'use client'

import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import type { EtatLecture, PreferencesMarches } from '@/lib/marches/types'

const ROUTE = '/api/artisan-marches-prefs'

const PREFERENCES_DE_DEPART: PreferencesMarches = {
  marches_opt_in: false,
  marches_categories: [],
  marches_work_mode: 'forfait',
  marches_tarif_journalier: null,
  marches_tarif_horaire: null,
  marches_description: '',
}

const lirePreferences = (data: Partial<PreferencesMarches>): PreferencesMarches => ({
  marches_opt_in: data.marches_opt_in ?? false,
  marches_categories: data.marches_categories ?? [],
  marches_work_mode: data.marches_work_mode ?? 'forfait',
  marches_tarif_journalier: data.marches_tarif_journalier ?? null,
  marches_tarif_horaire: data.marches_tarif_horaire ?? null,
  marches_description: data.marches_description ?? '',
})

/** Préférences de la bourse : recevoir les annonces, spécialités, mode de travail, tarifs, présentation. */
export function usePreferencesMarches(ficheId: string | undefined, isPt: boolean) {
  const [marchesPrefs, setMarchesPrefs] = useState<PreferencesMarches>(PREFERENCES_DE_DEPART)
  const [prefsSaving, setPrefsSaving] = useState(false)
  const [prefsLoaded, setPrefsLoaded] = useState(false)
  const [lecture, setLecture] = useState<EtatLecture>('en-cours')

  const fetchMarchesPrefs = useCallback(async () => {
    if (!ficheId) return
    let etat: EtatLecture = 'echec'
    try {
      const { data: session } = await supabase.auth.getSession()
      const token = session?.session?.access_token
      if (!token) return
      const res = await fetch(ROUTE, { headers: { Authorization: `Bearer ${token}` } })
      if (res.ok) {
        setMarchesPrefs(lirePreferences(await res.json()))
        etat = 'ok'
      } else if (res.status === 403 || res.status === 404) {
        // 404 : le compte d'un salarié n'a pas de fiche à lui, donc pas de préférences.
        etat = 'refus'
      }
    } catch {
      // `lecture` reste à « echec » : l'écran final le dit, l'écran d'origine garde les valeurs de départ.
    } finally {
      setLecture(etat)
      setPrefsLoaded(true)
    }
  }, [ficheId])

  /** Enregistre et dit le résultat. Rend vrai si le serveur a enregistré. */
  const saveMarchesPrefs = async (aEnregistrer: PreferencesMarches = marchesPrefs): Promise<boolean> => {
    if (!ficheId) return false
    setPrefsSaving(true)
    try {
      const { data: session } = await supabase.auth.getSession()
      const token = session?.session?.access_token
      if (!token) {
        toast.error(isPt ? 'Sessão expirada. Inicie sessão novamente.' : 'Session expirée, reconnectez-vous')
        return false
      }
      const res = await fetch(ROUTE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(aEnregistrer),
      })
      if (res.ok) {
        toast.success(isPt ? 'Preferências guardadas' : 'Préférences enregistrées')
        return true
      }
      const err = await res.json().catch(() => ({}))
      toast.error(err.error || (isPt ? 'Erro ao guardar' : 'Erreur lors de la sauvegarde'))
    } catch {
      toast.error(isPt ? 'Erro de rede' : 'Erreur réseau')
    } finally {
      setPrefsSaving(false)
    }
    return false
  }

  return { marchesPrefs, setMarchesPrefs, prefsSaving, prefsLoaded, lecture, fetchMarchesPrefs, saveMarchesPrefs }
}
