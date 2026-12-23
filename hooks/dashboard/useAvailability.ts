'use client'

import { useState, useCallback, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { toast } from 'sonner'
import { estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import { absencesDetaillees, lireAbsencesArtisan } from '@/lib/absences-artisan'
import { ecranEnPortugais, messageEchecEnregistrement, type TexteDeRepli } from '@/lib/agenda/echec-enregistrement'
import { ECHEC_VALIDATION_AUTO, enregistrerValidationAuto } from '@/lib/agenda/validation-automatique'

type SlotType = 'rdv' | 'visite'

// Horaires et prestations par jour (artisan et société BTP).
//
// Les écritures visent la fiche dont les horaires sont affichés : idFicheDocuments(artisan), celle de la société pour
// un compte invité, la sienne pour tous les autres (lib/documents/identite-documents.ts). Jusqu'au 28/11/2026, un
// compte invité écrivait sur `artisan.id`, son propre compte, qui n'est la ligne d'aucune fiche : 403 sur
// /api/availability, 500 sur /api/availability-services, sans un mot. Un enregistrement refusé se dit maintenant
// (toast traduit) et l'écran revient à ce qui est en base. Le cache du navigateur reste rangé sous `artisan.id`.
const ECHEC_HORAIRES: TexteDeRepli = {
  fr: "Les horaires n'ont pas été enregistrés. Réessayez.",
  pt: 'Os horários não foram guardados. Tente novamente.',
}

const ECHEC_LECTURE: TexteDeRepli = {
  fr: "Les horaires n'ont pas pu être chargés. Rechargez la page.",
  pt: 'Não foi possível carregar os horários. Atualize a página.',
}

/** Signale un enregistrement qui n'a pas eu lieu (`statut` null : le serveur n'a pas répondu). */
function signalerEchec(statut: number | null, corps: unknown = {}, repli: TexteDeRepli = ECHEC_HORAIRES): void {
  toast.error(messageEchecEnregistrement(statut, corps, ecranEnPortugais(), repli))
}

interface ResultatEcriture {
  ok: boolean
  /** Statut HTTP ; null si le serveur n'a pas répondu. */
  statut: number | null
  corps: Record<string, unknown>
}

/** Écriture des horaires avec la session : la réponse lue, jamais d'exception (une panne rend `statut: null`). */
async function ecrireHoraires(chemin: string, token: string, methode: 'POST' | 'PUT', corps: Record<string, unknown>): Promise<ResultatEcriture> {
  try {
    const res = await authFetch(chemin, token, { method: methode, body: JSON.stringify(corps) })
    const lu = await res.json().catch(() => ({})) as Record<string, unknown>
    return { ok: res.ok && !lu.error, statut: res.status, corps: lu }
  } catch (e) {
    console.error('[horaires] écriture impossible :', chemin, e)
    return { ok: false, statut: null, corps: {} }
  }
}

/**
 * Lecture des horaires ou des prestations par jour, sans le cache du navigateur ; null si elle a échoué. Une lecture en
 * échec ne dit pas qu'il n'y a rien en base : écrire sur cette foi remplaçait le réglage du pro.
 */
async function lireHoraires<T>(chemin: string): Promise<T | null> {
  try {
    const { data } = await (await fetch(chemin, { cache: 'no-store' })).json() as { data?: T }
    return data ?? null
  } catch (e) {
    console.error('[horaires] lecture impossible :', chemin, e)
    return null
  }
}

function signalerLectureEnEchec(): void {
  toast.error(ecranEnPortugais() ? ECHEC_LECTURE.pt : ECHEC_LECTURE.fr)
}

/** Jeton de la session ; sans session lisible, l'échec est dit et null est rendu. */
async function jetonHoraires(): Promise<string | null> {
  try {
    const token = (await supabase.auth.getSession()).data.session?.access_token
    if (!token) signalerEchec(401)
    return token ?? null
  } catch (e) {
    console.error('[horaires] session illisible :', e)
    signalerEchec(null)
    return null
  }
}

/** Plages de ce jour et de ce type ; une ligne sans type date d'avant les deux plages par jour (« rdv »). */
const plageDu = (jour: number, type: SlotType) => (a: { day_of_week: number; slot_type?: string }) =>
  a.day_of_week === jour && (a.slot_type || 'rdv') === type

// Default Mon-Fri actif uniquement pour 'rdv' (la plage Visite démarre tout off)
function defaultIsActive(slotType: SlotType, dayOfWeek: number): boolean {
  if (slotType === 'visite') return false
  return dayOfWeek >= 1 && dayOfWeek <= 5
}

export function useAvailability(
  artisan: any,
  setArtisan: (a: any) => void,
) {
  const [availability, setAvailability] = useState<any[]>([])
  const [dayServices, afficherPrestations] = useState<Record<string, string[]>>({})
  const [autoAccept, setAutoAccept] = useState(false)
  const [savingAvail, setSavingAvail] = useState(false)
  const calendarDataLoadedRef = useRef(false)
  // Semaine lue, et complétée à la première ouverture, ou en train de l'être ; null : à lire. Un changement d'horaire
  // l'attend : parti avant elle, il se faisait écraser, ou la laissait à l'écran sans qu'elle soit créée.
  const semaineRef = useRef<Promise<boolean> | null>(null)
  // Dernière heure saisie dans chaque champ : de celles qui ont attendu la semaine, seule la dernière part.
  const saisiesRef = useRef<Record<string, string>>({})
  const prestationsLuesRef = useRef(false)
  // Dernier réglage posé : un clic qui a attendu une lecture en repart, pas de ce que l'écran montrait avant elle.
  const prestationsRef = useRef<Record<string, string[]>>({})
  const setDayServices = useCallback((reglage: Record<string, string[]>) => {
    prestationsRef.current = reglage
    afficherPrestations(reglage)
  }, [])

  /** La base a changé sans passer par cet écran (Fixy) : la prochaine ouverture et le prochain clic la relisent. */
  const horairesARelire = useCallback(() => {
    calendarDataLoadedRef.current = false
    semaineRef.current = null
    prestationsLuesRef.current = false
  }, [])

  const toggleAutoAccept = useCallback(async () => {
    const newVal = !autoAccept
    if (estSousCompteSociete(artisan)) {
      // Compte invité : la fiche est celle de la société, que la RLS ne le laisse pas modifier (elle filtrait sans
      // erreur et l'interrupteur basculait quand même). Le serveur l'écrit s'il en a le droit ; l'interrupteur ne
      // bascule qu'une fois l'enregistrement fait.
      const token = (await supabase.auth.getSession()).data.session?.access_token
      const res = token
        ? await authFetch('/api/artisan-settings', token, { method: 'POST', body: JSON.stringify({ auto_accept: newVal }) }).catch(() => null)
        : null
      if (res?.ok) { setAutoAccept(newVal); return }
      const corps = res ? await res.json().catch(() => ({})) as { error?: string; code?: string } : {}
      const estPt = typeof document !== 'undefined' && document.documentElement.lang.startsWith('pt')
      toast.error(messageRefusDocuments({ message: corps.error || (estPt ? ECHEC_VALIDATION_AUTO.pt : ECHEC_VALIDATION_AUTO.fr), code: corps.code }, estPt))
      return
    }
    // Titulaire de la fiche (artisan, gérant) : écrite depuis le navigateur, sur sa fiche. Jusqu'au 06/12/2026,
    // l'interrupteur basculait avant l'écriture, dont le résultat n'était pas lu : un refus ou une coupure du réseau le
    // laissaient basculé sans que rien soit enregistré, et sans un mot. Comme pour un compte invité, il ne bascule plus
    // qu'une fois l'enregistrement fait, et un échec se dit. Écriture et message communs avec l'écran mobile
    // (lib/agenda/validation-automatique.ts). Sans fiche chargée, rien à écrire (comme les horaires).
    if (!artisan) return
    if (await enregistrerValidationAuto(artisan.id, newVal, ecranEnPortugais())) setAutoAccept(newVal)
  }, [autoAccept, artisan])

  // `amorcer` : créer les créneaux par défaut qui manquent. Le tableau de bord ne le demande pas pour un compte invité :
  // ouvrir l'agenda le premier rendrait la société « disponible » en semaine dans la recherche publique, comme si le
  // gérant l'avait décidé, et un invité sans le module Horaires enverrait 14 écritures refusées.
  const chargerSemaine = useCallback(async (aid: string, amorcer: boolean) => {
    const lus = await lireHoraires<typeof availability>(`/api/availability?artisan_id=${aid}`)
    if (!lus) {
      semaineRef.current = null
      signalerLectureEnEchec()
      return false
    }
    let availData = lus

    // Seed BDD pour les slot_type manquants. Idempotent : on n'insère que ce qui manque.
    //   • RDV   → Mon-Fri actifs 08:00-17:30, Sam-Dim inactifs (rétrocompat seed précédent)
    //   • Visite → tous inactifs au départ (l'artisan active explicitement quand il veut)
    const presentRdv = new Set(availData.filter((a: any) => (a.slot_type || 'rdv') === 'rdv').map((a: any) => a.day_of_week))
    const presentVisite = new Set(availData.filter((a: any) => a.slot_type === 'visite').map((a: any) => a.day_of_week))
    const missingRdv = [0, 1, 2, 3, 4, 5, 6].filter(d => !presentRdv.has(d))
    const missingVisite = [0, 1, 2, 3, 4, 5, 6].filter(d => !presentVisite.has(d))

    if (amorcer && (missingRdv.length > 0 || missingVisite.length > 0)) {
      const token = (await supabase.auth.getSession().catch(() => null))?.data.session?.access_token
      if (token) {
        const seedOps = [
          ...missingRdv.map(dow => ({
            artisan_id: aid,
            day_of_week: dow,
            slot_type: 'rdv' as const,
            is_available: dow >= 1 && dow <= 5,
            start_time: '08:00',
            end_time: '17:30',
          })),
          ...missingVisite.map(dow => ({
            artisan_id: aid,
            day_of_week: dow,
            slot_type: 'visite' as const,
            is_available: false,
            start_time: '14:00',
            end_time: '17:30',
          })),
        ]
        await Promise.all(seedOps.map(body =>
          authFetch('/api/availability', token, {
            method: 'POST',
            body: JSON.stringify(body),
          }).catch(() => null)
        ))
        availData = await lireHoraires<typeof availability>(`/api/availability?artisan_id=${aid}`) ?? availData
      }
    }

    setAvailability(availData)
    return true
  }, [])

  /** Vrai une fois la semaine lue, un seul chargement à la fois ; faux si la lecture échoue (dit). */
  const semaineLue = useCallback((fiche: string, amorcer: boolean) => {
    semaineRef.current ??= chargerSemaine(fiche, amorcer)
    return semaineRef.current
  }, [chargerSemaine])

  const toggleDayAvailability = useCallback(async (dayOfWeek: number, slotType: SlotType = 'rdv') => {
    const fiche = idFicheDocuments(artisan)
    if (!fiche) return
    setSavingAvail(true)
    // Calcul de l'état courant pour CE slotType (BDD ou défaut) → on envoie l'inverse
    const duJour = plageDu(dayOfWeek, slotType)
    const existing = availability.find(duJour)
    const currentlyActive = existing ? existing.is_available : defaultIsActive(slotType, dayOfWeek)
    const token = await jetonHoraires()
    if (!token || !(await semaineLue(fiche, !estSousCompteSociete(artisan)))) {
      setSavingAvail(false)
      return
    }
    const ecrit = await ecrireHoraires('/api/availability', token, 'POST', {
      artisan_id: fiche, day_of_week: dayOfWeek, slot_type: slotType, is_available: !currentlyActive,
    })
    if (!ecrit.ok) {
      console.error('Toggle error:', ecrit.statut, ecrit.corps.error)
      signalerEchec(ecrit.statut, ecrit.corps)
      setSavingAvail(false)
      return
    }
    const relus = await lireHoraires<typeof availability>(`/api/availability?artisan_id=${fiche}`)
    if (relus) {
      // Ce jour seulement : une heure changée un autre jour pendant la relecture reste à l'écran.
      setAvailability(prev => [...prev.filter(a => !duJour(a)), ...relus.filter(duJour)])
    } else {
      // Enregistré, seule la relecture a échoué : la plage rendue par la route suffit, la prochaine ouverture relit.
      calendarDataLoadedRef.current = false
      semaineRef.current = null
      if (ecrit.corps.data) setAvailability(prev => [...prev.filter(a => !duJour(a)), ecrit.corps.data])
    }
    setSavingAvail(false)
  }, [artisan, availability, semaineLue])

  const updateAvailabilityTime = useCallback(async (dayOfWeek: number, field: 'start_time' | 'end_time', value: string, slotType: SlotType = 'rdv') => {
    const fiche = idFicheDocuments(artisan)
    if (!fiche) return
    const champ = `${dayOfWeek}-${slotType}-${field}`
    saisiesRef.current[champ] = value
    const token = await jetonHoraires()
    if (!token || !(await semaineLue(fiche, !estSousCompteSociete(artisan)))) return
    const duJour = plageDu(dayOfWeek, slotType)
    let creneaux = availability
    if (!creneaux.some(duJour)) {
      // Aucun créneau de ce jour à l'écran quand le pro l'a changé : il n'existe pas, ou la semaine se chargeait. Sans
      // cette relecture, l'heure partait avec l'autre borne et l'ouverture par défaut, par-dessus celles du pro.
      const lus = await lireHoraires<typeof availability>(`/api/availability?artisan_id=${fiche}`)
      if (!lus) {
        signalerLectureEnEchec()
        return
      }
      // Ce jour seulement, et sauf s'il est arrivé à l'écran entre-temps (début et fin changés de suite).
      setAvailability(prev => prev.some(duJour) ? prev : [...prev, ...lus.filter(duJour)])
      creneaux = lus
    }
    if (saisiesRef.current[champ] !== value) return
    const existing = creneaux.find(duJour)
    if (existing) {
      setAvailability(prev => prev.map(a => a.id === existing.id ? { ...a, [field]: value } : a))
      const ecrit = await ecrireHoraires('/api/availability', token, 'PUT', { availability_id: existing.id, field, value })
      if (ecrit.ok) return
      // Rien n'est enregistré : l'heure affichée revient à celle de la base, sauf si une saisie plus récente l'a déjà
      // remplacée (chaque changement du champ part aussitôt).
      setAvailability(prev => prev.map(a => (a.id === existing.id && a[field] === value) ? { ...a, [field]: existing[field] } : a))
      signalerEchec(ecrit.statut, ecrit.corps)
      return
    }
    // Pas de ligne en BDD : la créer via POST avec l'heure modifiée + is_available basé sur défaut
    const ecrit = await ecrireHoraires('/api/availability', token, 'POST', {
      artisan_id: fiche,
      day_of_week: dayOfWeek,
      slot_type: slotType,
      is_available: defaultIsActive(slotType, dayOfWeek),
      start_time: field === 'start_time' ? value : (slotType === 'visite' ? '14:00' : '08:00'),
      end_time: field === 'end_time' ? value : (slotType === 'visite' ? '17:30' : '17:30'),
    })
    if (!ecrit.ok || !ecrit.corps.data) {
      console.error('Time create error:', ecrit.statut, ecrit.corps.error)
      signalerEchec(ecrit.statut, ecrit.corps)
      return
    }
    setAvailability(prev => [...prev.filter(a => !duJour(a)), ecrit.corps.data])
  }, [artisan, availability, semaineLue])

  /** Les prestations par jour s'écrivent d'un bloc : vrai une fois celles de la base lues, faux si la lecture échoue. */
  const prestationsLues = useCallback(async (fiche: string) => {
    if (prestationsLuesRef.current) return true
    const lues = await lireHoraires<Record<string, string[]>>(`/api/availability-services?artisan_id=${fiche}`)
    // Lues entre-temps par un autre clic ou par le chargement : ce qui a été posé depuis est plus récent.
    if (lues && !prestationsLuesRef.current) {
      prestationsLuesRef.current = true
      setDayServices(lues)
    }
    if (!prestationsLuesRef.current) signalerLectureEnEchec()
    return prestationsLuesRef.current
  }, [setDayServices])

  const toggleDayService = useCallback(async (dayOfWeek: number, serviceId: string) => {
    const fiche = idFicheDocuments(artisan)
    if (!artisan || !fiche) return
    if (!(await prestationsLues(fiche))) return
    const enBase = prestationsRef.current
    const key = String(dayOfWeek)
    // Cocher ou décocher se lit sur l'écran que le pro avait devant lui ; le reste du réglage vient de la base.
    const cocher = !(dayServices[key] || []).includes(serviceId)
    const autres = (enBase[key] || []).filter(id => id !== serviceId)
    const newDayServices = { ...enBase, [key]: cocher ? [...autres, serviceId] : autres }
    setDayServices(newDayServices)
    localStorage.setItem(`fixit_availability_services_${artisan.id}`, JSON.stringify(newDayServices))
    const token = await jetonHoraires()
    const ecrit = token
      ? await ecrireHoraires('/api/availability-services', token, 'POST', { artisan_id: fiche, dayServices: newDayServices })
      : null
    if (ecrit?.ok) {
      if (typeof ecrit.corps.bio === 'string' && ecrit.corps.bio) setArtisan({ ...artisan, bio: ecrit.corps.bio })
      return
    }
    // Rollback du state local — la BDD ne reflète pas notre changement (sans session, l'échec est déjà dit).
    console.error('DayService save failed:', ecrit?.statut, ecrit?.corps.error)
    setDayServices(enBase)
    localStorage.setItem(`fixit_availability_services_${artisan.id}`, JSON.stringify(enBase))
    if (ecrit) signalerEchec(ecrit.statut, ecrit.corps)
  }, [artisan, dayServices, prestationsLues, setArtisan, setDayServices])

  // Force-save de l'état dayServices courant (utilisé par bouton "Sauvegarder")
  const saveAllDayServices = useCallback(async () => {
    const fiche = idFicheDocuments(artisan)
    if (!artisan || !fiche) return false
    setSavingAvail(true)
    const token = await jetonHoraires()
    if (!token) {
      setSavingAvail(false)
      return false
    }
    if (!(await prestationsLues(fiche))) {
      setSavingAvail(false)
      return false
    }
    const ecrit = await ecrireHoraires('/api/availability-services', token, 'POST', { artisan_id: fiche, dayServices: prestationsRef.current })
    setSavingAvail(false)
    if (!ecrit.ok) {
      console.error('SaveAll error:', ecrit.statut, ecrit.corps.error)
      signalerEchec(ecrit.statut, ecrit.corps)
      return false
    }
    if (typeof ecrit.corps.bio === 'string' && ecrit.corps.bio) setArtisan({ ...artisan, bio: ecrit.corps.bio })
    return true
  }, [artisan, prestationsLues, setArtisan])

  const loadCalendarData = useCallback(async (aid: string, amorcer = true) => {
    if (calendarDataLoadedRef.current) return
    calendarDataLoadedRef.current = true
    // Avec la session : le motif et le libellé des absences ne sont rendus qu'au propriétaire de la fiche.
    // Cette lecture attend le jeton du compte : elle part en même temps que les deux autres mais ne les retient pas
    // (session lente à lire → les disponibilités s'affichent quand même).
    const absencesEnCours = lireAbsencesArtisan(aid).then(r => r.json()).catch(() => ({ data: [] }))
    const [lue, prestations] = await Promise.all([
      semaineLue(aid, amorcer),
      lireHoraires<typeof dayServices>(`/api/availability-services?artisan_id=${aid}`),
    ])
    // Une lecture en échec se refait à la prochaine ouverture ; celle de la semaine est déjà dite.
    if (lue && !prestations) signalerLectureEnEchec()
    if (!lue || !prestations) calendarDataLoadedRef.current = false
    // Relues entre-temps par un clic plus rapide que ce chargement, celles de l'écran sont plus récentes.
    if (prestations && !prestationsLuesRef.current) {
      prestationsLuesRef.current = true
      setDayServices(prestations)
    }
    // Une réponse « dates seules » (session illisible ou non reconnue) n'est pas reportée : l'agenda garde les
    // absences détaillées qu'il affiche déjà.
    const absRes = await absencesEnCours
    const apiAbsences = absencesDetaillees(absRes?.data) || []
    return apiAbsences // Return absences so caller can update absences hook
  }, [semaineLue, setDayServices])

  const getCalendarHours = useCallback((): string[] => {
    const activeSlots = availability.filter((a) => a.is_available)
    if (activeSlots.length === 0) {
      return ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00']
    }
    let minHour = 23
    let maxHour = 0
    for (const slot of activeSlots) {
      const startH = parseInt((slot.start_time || '08:00').substring(0, 2))
      const endH = parseInt((slot.end_time || '17:00').substring(0, 2))
      const endM = parseInt((slot.end_time || '17:00').substring(3, 5))
      if (startH < minHour) minHour = startH
      const effectiveEnd = endM > 0 ? endH + 1 : endH
      if (effectiveEnd > maxHour) maxHour = effectiveEnd
    }
    minHour = Math.max(0, minHour - 1)
    maxHour = Math.min(23, maxHour + 1)
    const hours: string[] = []
    for (let h = minHour; h < maxHour; h++) {
      hours.push(`${String(h).padStart(2, '0')}:00`)
    }
    return hours.length > 0 ? hours : ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00']
  }, [availability])

  return {
    availability, setAvailability,
    dayServices, setDayServices,
    autoAccept, setAutoAccept,
    savingAvail,
    toggleAutoAccept, toggleDayAvailability,
    updateAvailabilityTime, toggleDayService, saveAllDayServices,
    loadCalendarData, horairesARelire, getCalendarHours,
  }
}
