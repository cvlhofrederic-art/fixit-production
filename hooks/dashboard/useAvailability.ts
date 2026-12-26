'use client'

import { useState, useCallback, useMemo, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { toast } from 'sonner'
import { estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import { absencesDetaillees, lireAbsencesArtisan } from '@/lib/absences-artisan'
import { ecranEnPortugais, messageEchecEnregistrement, type TexteDeRepli } from '@/lib/agenda/echec-enregistrement'
import { ECHEC_VALIDATION_AUTO, enregistrerValidationAuto } from '@/lib/agenda/validation-automatique'
import { avecDelai, lireSessionSure } from '@/lib/auth/session-navigateur'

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

/** Au-delà, une requête sans réponse vaut un échec : les changements suivants, qui l'attendent, ne partiraient jamais. */
const DELAI_REPONSE_MS = 15_000
/** Une heure part une fois la frappe finie : au clavier, chaque chiffre est déjà un changement (« 14 » passe par 01:00). */
const DELAI_FRAPPE_MS = 500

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

/**
 * Écriture des horaires avec la session : la réponse lue, jamais d'exception (une panne rend `statut: null`). Le délai
 * couvre aussi le contenu de la réponse : une connexion figée après les en-têtes retenait tous les changements suivants.
 */
async function ecrireHoraires(chemin: string, token: string, methode: 'POST' | 'PUT', corps: Record<string, unknown>): Promise<ResultatEcriture> {
  try {
    const { res, lu } = await avecDelai(
      authFetch(chemin, token, { method: methode, body: JSON.stringify(corps) })
        .then(async reponse => ({ res: reponse, lu: await reponse.json().catch(() => ({})) as Record<string, unknown> })),
      DELAI_REPONSE_MS,
    )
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
    const { data } = await avecDelai(fetch(chemin, { cache: 'no-store' }).then(r => r.json() as Promise<{ data?: T }>), DELAI_REPONSE_MS)
    return data ?? null
  } catch (e) {
    console.error('[horaires] lecture impossible :', chemin, e)
    return null
  }
}

/** Dit une lecture en échec : les horaires manquent à l'écran, ou, juste avant un enregistrement, il n'a pas eu lieu. */
function signaler(texte: TexteDeRepli): void {
  toast.error(ecranEnPortugais() ? texte.pt : texte.fr)
}

/** Jeton de la session ; sans session lisible, l'échec est dit et null est rendu. */
async function jetonHoraires(): Promise<string | null> {
  const { session, indisponible } = await lireSessionSure(supabase.auth)
  if (!session) signalerEchec(indisponible ? null : 401)
  return session?.access_token ?? null
}

/** Plages de ce jour et de ce type ; une ligne sans type date d'avant les deux plages par jour (« rdv »). */
const plageDu = (jour: number, type: SlotType) => (a: { day_of_week: number; slot_type?: string }) =>
  a.day_of_week === jour && (a.slot_type || 'rdv') === type

/** Créneau par défaut : rendez-vous du lundi au vendredi ; la plage des visites démarre fermée, le pro l'ouvre. */
const creneauParDefaut = (jour: number, type: SlotType) => ({
  day_of_week: jour,
  slot_type: type,
  is_available: type === 'rdv' && jour >= 1 && jour <= 5,
  start_time: type === 'visite' ? '14:00' : '08:00',
  end_time: '17:30',
})

/** Heure changée par le pro, pas encore enregistrée. */
interface Saisie { jour: number; type: SlotType; champ: 'start_time' | 'end_time'; heure: string }
/** Prestation cochée ou décochée ce jour-là, pas encore enregistrée. */
interface Coche { jour: string; prestation: string; cochee: boolean }

function avecSaisies<T extends { day_of_week: number; slot_type?: string }>(creneaux: T[], saisies: Saisie[]) {
  return saisies.reduce<Array<T | ReturnType<typeof creneauParDefaut>>>((semaine, { jour, type, champ, heure }) => {
    const creneau = semaine.find(plageDu(jour, type))
    return creneau
      ? semaine.map(a => a === creneau ? { ...a, [champ]: heure } : a)
      : [...semaine, { ...creneauParDefaut(jour, type), [champ]: heure }]
  }, creneaux)
}

function avecCoches(reglage: Record<string, string[]>, coches: Coche[]) {
  return coches.reduce((jours, { jour, prestation, cochee }) => {
    const autres = (jours[jour] || []).filter(id => id !== prestation)
    return { ...jours, [jour]: cochee ? [...autres, prestation] : autres }
  }, reglage)
}

/** État lisible dès qu'il est posé, même après une attente : un geste repart du dernier, pas de celui de son affichage. */
function useEtatCourant<T>(initial: T) {
  const [affiche, afficher] = useState(initial)
  const courant = useRef(initial)
  const poser = useCallback((valeur: T) => {
    courant.current = valeur
    afficher(valeur)
  }, [])
  return [affiche, poser, courant] as const
}

export function useAvailability(
  artisan: any,
  setArtisan: (a: any) => void,
) {
  // D'un côté ce que la base garde, de l'autre ce qui est en route : l'écran montre le second par-dessus le premier. Un
  // refus n'a donc rien à remettre, et une lecture qui arrive tard n'efface pas un geste.
  const [creneaux, setAvailability, creneauxRef] = useEtatCourant<any[]>([])
  const [saisies, poserSaisies, saisiesRef] = useEtatCourant<Saisie[]>([])
  const availability = useMemo(() => avecSaisies(creneaux, saisies), [creneaux, saisies])
  const [reglage, setDayServices, reglageRef] = useEtatCourant<Record<string, string[]>>({})
  const [coches, poserCoches, cochesRef] = useEtatCourant<Coche[]>([])
  const dayServices = useMemo(() => avecCoches(reglage, coches), [reglage, coches])
  const [autoAccept, setAutoAccept] = useState(false)
  const [savingAvail, setSavingAvail] = useState(false)
  const calendarDataLoadedRef = useRef(false)
  // Semaine lue, et complétée à la première ouverture, ou en train de l'être ; null : à lire. Un changement d'horaire
  // l'attend : parti avant elle, il se faisait écraser, ou la laissait à l'écran sans qu'elle soit créée.
  const semaineRef = useRef<Promise<boolean> | null>(null)
  const lecturesRef = useRef<Promise<unknown>>(Promise.resolve())

  const ecrituresRef = useRef(new Map<string, Promise<boolean>>())
  /**
   * Une écriture à la fois sur un même objet (un créneau, les prestations) : la dernière demandée arrive en dernier.
   * Rend faux si elle, ou une de celles qu'elle attendait, n'a rien enregistré (dit).
   */
  const aLaSuite = useCallback((objet: string, ecrire: () => Promise<boolean>) => {
    const envoi = (ecrituresRef.current.get(objet) ?? Promise.resolve(true)).then(async avant => (await ecrire()) && avant)
    ecrituresRef.current.set(objet, envoi)
    void envoi.then(() => { if (ecrituresRef.current.get(objet) === envoi) ecrituresRef.current.delete(objet) })
    return envoi
  }, [])

  /** Pose les plages d'un jour, sans toucher aux autres : une relecture peut dater d'avant leur dernier changement. */
  const poserJour = useCallback((duJour: ReturnType<typeof plageDu>, plages: unknown[]) => {
    setAvailability([...creneauxRef.current.filter(a => !duJour(a)), ...plages])
  }, [setAvailability, creneauxRef])

  /**
   * La base a pu changer sans que cet écran le sache (Fixy, réponse arrivée après le délai) : la prochaine ouverture et
   * le prochain clic la relisent.
   */
  const horairesARelire = useCallback(() => {
    calendarDataLoadedRef.current = false
    semaineRef.current = null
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
    const avant = creneauxRef.current
    const lus = await lireHoraires<typeof availability>(`/api/availability?artisan_id=${aid}`)
    if (!lus) {
      semaineRef.current = null
      return false
    }
    let availData = lus

    const manquants = (['rdv', 'visite'] as const).flatMap(type =>
      [0, 1, 2, 3, 4, 5, 6].filter(jour => !lus.some(plageDu(jour, type))).map(jour => creneauParDefaut(jour, type)))
    if (amorcer && manquants.length > 0) {
      const token = (await lireSessionSure(supabase.auth)).session?.access_token
      if (token) {
        // `si_absent` : un créneau écrit depuis la lecture (par Fixy, dans un autre onglet) n'est pas remplacé.
        const crees = await Promise.all(manquants.map(creneau =>
          ecrireHoraires('/api/availability', token, 'POST', { artisan_id: aid, ...creneau, si_absent: true })))
        const relus = await lireHoraires<typeof availability>(`/api/availability?artisan_id=${aid}`)
        // À refaire à la prochaine ouverture : la relecture, ou un créneau que le serveur n'a pas pu créer cette fois (un
        // refus, 403, reviendrait à l'identique).
        if (!relus || crees.some(({ ok, statut }) => !ok && statut !== 403)) horairesARelire()
        availData = relus ?? availData
      } else {
        horairesARelire() // session illisible cette fois
      }
    }

    // Un jour enregistré pendant cette lecture, qui peut dater d'avant, garde ce que l'écran montre.
    const poses = creneauxRef.current.filter(a => !avant.includes(a))
    const estPose = (a: typeof availability[number]) => poses.some(plageDu(a.day_of_week, a.slot_type || 'rdv'))
    setAvailability([...availData.filter(a => !estPose(a)), ...creneauxRef.current.filter(estPose)])
    return true
  }, [setAvailability, creneauxRef, horairesARelire])

  /** Une lecture de la semaine à la fois : la dernière demandée finit la dernière, et reste à l'écran. */
  const lireSemaine = useCallback((fiche: string, amorcer: boolean) => {
    const lecture = lecturesRef.current.then(() => chargerSemaine(fiche, amorcer))
    lecturesRef.current = lecture
    return lecture
  }, [chargerSemaine])

  /** Vrai une fois la semaine lue ; faux si la lecture échoue. */
  const semaineLue = useCallback((fiche: string, amorcer: boolean) => {
    semaineRef.current ??= lireSemaine(fiche, amorcer)
    return semaineRef.current
  }, [lireSemaine])

  /** Avant d'enregistrer : vrai une fois la semaine lue ; faux si la lecture échoue (dit). */
  const semainePrete = useCallback(async (fiche: string) => {
    const lue = await semaineLue(fiche, !estSousCompteSociete(artisan))
    if (!lue) signaler(ECHEC_HORAIRES)
    return lue
  }, [artisan, semaineLue])

  const toggleDayAvailability = useCallback(async (dayOfWeek: number, slotType: SlotType = 'rdv') => {
    const fiche = idFicheDocuments(artisan)
    if (!fiche) return
    setSavingAvail(true)
    // Calcul de l'état courant pour CE slotType (BDD ou défaut) → on envoie l'inverse
    const duJour = plageDu(dayOfWeek, slotType)
    const existing = availability.find(duJour)
    const currentlyActive = existing ? existing.is_available : creneauParDefaut(dayOfWeek, slotType).is_available
    await aLaSuite(`${dayOfWeek}-${slotType}`, async () => {
      const token = await jetonHoraires()
      if (!token || !(await semainePrete(fiche))) return false
      const ecrit = await ecrireHoraires('/api/availability', token, 'POST', {
        artisan_id: fiche, day_of_week: dayOfWeek, slot_type: slotType, is_available: !currentlyActive,
      })
      if (!ecrit.ok) {
        console.error('Toggle error:', ecrit.statut, ecrit.corps.error)
        signalerEchec(ecrit.statut, ecrit.corps)
        if (ecrit.statut === null) horairesARelire()
        return false
      }
      const relus = await lireHoraires<typeof availability>(`/api/availability?artisan_id=${fiche}`)
      if (relus) {
        poserJour(duJour, relus.filter(duJour))
      } else {
        // Enregistré, seule la relecture a échoué : la plage rendue par la route suffit, la prochaine ouverture relit.
        horairesARelire()
        if (ecrit.corps.data) poserJour(duJour, [ecrit.corps.data])
      }
      return true
    })
    setSavingAvail(false)
  }, [artisan, availability, semainePrete, aLaSuite, poserJour, horairesARelire])

  /** Écrit l'heure sur le créneau de ce jour, créé s'il n'existe pas ; faux si rien n'est enregistré (dit). */
  const enregistrerHeure = useCallback(async (fiche: string, { jour, type, champ, heure }: Saisie) => {
    const token = await jetonHoraires()
    if (!token || !(await semainePrete(fiche))) return false
    const duJour = plageDu(jour, type)
    if (!creneauxRef.current.some(duJour)) {
      // Pas de créneau connu ce jour-là : relu avant d'en créer un. S'il existe depuis, l'heure partirait avec l'autre
      // borne et l'ouverture par défaut, par-dessus celles du pro.
      const lus = await lireHoraires<typeof availability>(`/api/availability?artisan_id=${fiche}`)
      if (!lus) {
        signaler(ECHEC_HORAIRES)
        return false
      }
      poserJour(duJour, lus.filter(duJour))
    }
    const existing = creneauxRef.current.find(duJour)
    const ecrit = existing
      ? await ecrireHoraires('/api/availability', token, 'PUT', { availability_id: existing.id, field: champ, value: heure })
      : await ecrireHoraires('/api/availability', token, 'POST', { artisan_id: fiche, ...creneauParDefaut(jour, type), [champ]: heure })
    // Une réponse coupée reste un enregistrement ; le créneau rendu ne sert qu'à montrer celui qui vient d'être créé.
    if (!ecrit.ok || (!existing && !ecrit.corps.data)) {
      console.error('Time error:', ecrit.statut, ecrit.corps.error)
      signalerEchec(ecrit.statut, ecrit.corps)
      if (ecrit.statut === null) horairesARelire()
      return false
    }
    if (existing) setAvailability(creneauxRef.current.map(a => a.id === existing.id ? { ...a, [champ]: heure } : a))
    else poserJour(duJour, [ecrit.corps.data])
    return true
  }, [semainePrete, poserJour, setAvailability, creneauxRef, horairesARelire])

  const updateAvailabilityTime = useCallback(async (jour: number, champ: 'start_time' | 'end_time', heure: string, type: SlotType = 'rdv') => {
    const fiche = idFicheDocuments(artisan)
    if (!fiche || !heure) return
    const saisie: Saisie = { jour, type, champ, heure }
    // Montrée avant toute attente : sinon le champ reprend l'ancienne heure entre deux touches (« 14 » donnait 04:00).
    poserSaisies([...saisiesRef.current.filter(s => s.jour !== jour || s.type !== type || s.champ !== champ), saisie])
    const finDeFrappe = new Promise(suite => setTimeout(suite, DELAI_FRAPPE_MS))
    await aLaSuite(`${jour}-${type}`, async () => {
      await finDeFrappe
      if (!saisiesRef.current.includes(saisie)) return true // une autre l'a remplacée dans ce champ
      const enregistree = await enregistrerHeure(fiche, saisie)
      poserSaisies(saisiesRef.current.filter(s => s !== saisie))
      return enregistree
    })
  }, [artisan, aLaSuite, enregistrerHeure, poserSaisies, saisiesRef])

  /**
   * Relit les prestations par jour avant chaque écriture : elles s'écrivent d'un bloc, et Fixy, un autre appareil ou un
   * autre compte de la société a pu les changer depuis. Faux si la lecture échoue (dit).
   */
  const relirePrestations = useCallback(async (fiche: string, siEchec: TexteDeRepli) => {
    const lues = await lireHoraires<Record<string, string[]>>(`/api/availability-services?artisan_id=${fiche}`)
    if (lues) setDayServices(lues)
    else signaler(siEchec)
    return lues !== null
  }, [setDayServices])

  /** Écrit le réglage d'un bloc, avec tout ce qui est coché et pas encore parti ; faux si rien n'est enregistré (dit). */
  const ecrirePrestations = useCallback((fiche: string, coche?: Coche) => aLaSuite('prestations', async () => {
    const enRoute = cochesRef.current
    if (coche && !enRoute.includes(coche)) return true // partie avec la précédente
    const token = (await relirePrestations(fiche, ECHEC_HORAIRES)) ? await jetonHoraires() : null
    const nouveau = avecCoches(reglageRef.current, enRoute)
    const ecrit = token
      ? await ecrireHoraires('/api/availability-services', token, 'POST', { artisan_id: fiche, dayServices: nouveau })
      : null
    if (ecrit?.ok) {
      setDayServices(nouveau)
      if (typeof ecrit.corps.bio === 'string' && ecrit.corps.bio) setArtisan({ ...artisan, bio: ecrit.corps.bio })
    } else if (ecrit) {
      console.error('DayService save failed:', ecrit.statut, ecrit.corps.error)
      signalerEchec(ecrit.statut, ecrit.corps)
      if (ecrit.statut === null) horairesARelire()
    }
    poserCoches(cochesRef.current.filter(c => !enRoute.includes(c)))
    return Boolean(ecrit?.ok)
  }), [artisan, setArtisan, aLaSuite, relirePrestations, horairesARelire, setDayServices, reglageRef, poserCoches, cochesRef])

  const toggleDayService = useCallback(async (dayOfWeek: number, serviceId: string) => {
    const fiche = idFicheDocuments(artisan)
    if (!artisan || !fiche) return
    // Cocher ou décocher se lit sur l'écran que le pro avait devant lui ; le reste du réglage vient de la base.
    const jour = String(dayOfWeek)
    const coche: Coche = { jour, prestation: serviceId, cochee: !(dayServices[jour] || []).includes(serviceId) }
    poserCoches([...cochesRef.current, coche])
    await ecrirePrestations(fiche, coche)
    localStorage.setItem(`fixit_availability_services_${artisan.id}`, JSON.stringify(reglageRef.current))
  }, [artisan, dayServices, ecrirePrestations, reglageRef, poserCoches, cochesRef])

  // Force-save de l'état dayServices courant (utilisé par bouton "Sauvegarder")
  const saveAllDayServices = useCallback(async () => {
    const fiche = idFicheDocuments(artisan)
    if (!artisan || !fiche) return false
    setSavingAvail(true)
    // Ce qui est encore en route d'abord, et la semaine par défaut si elle reste à créer : « Sauvegardé » ne s'affiche
    // qu'une fois tout enregistré. Un échec est déjà dit.
    const enRoute = await Promise.all(ecrituresRef.current.values())
    const sauvegarde = !enRoute.includes(false) && await semainePrete(fiche) && await ecrirePrestations(fiche)
    setSavingAvail(false)
    return sauvegarde
  }, [artisan, semainePrete, ecrirePrestations])

  const loadCalendarData = useCallback(async (aid: string, amorcer = true) => {
    if (calendarDataLoadedRef.current) return
    calendarDataLoadedRef.current = true
    // Avec la session : le motif et le libellé des absences ne sont rendus qu'au propriétaire de la fiche.
    // Cette lecture attend le jeton du compte : elle part en même temps que les deux autres mais ne les retient pas
    // (session lente à lire → les disponibilités s'affichent quand même).
    const absencesEnCours = lireAbsencesArtisan(aid).then(r => r.json()).catch(() => ({ data: [] }))
    const reglageAvant = reglageRef.current
    const [lue, prestations] = await Promise.all([
      semaineLue(aid, amorcer),
      lireHoraires<typeof dayServices>(`/api/availability-services?artisan_id=${aid}`),
    ])
    // Une lecture en échec se dit, et se refait à la prochaine ouverture.
    if (!lue || !prestations) {
      signaler(ECHEC_LECTURE)
      calendarDataLoadedRef.current = false
    }
    // Relues entre-temps par un clic plus rapide que ce chargement, celles de l'écran sont plus récentes.
    if (prestations && reglageRef.current === reglageAvant) setDayServices(prestations)
    // Une réponse « dates seules » (session illisible ou non reconnue) n'est pas reportée : l'agenda garde les
    // absences détaillées qu'il affiche déjà.
    const absRes = await absencesEnCours
    const apiAbsences = absencesDetaillees(absRes?.data) || []
    return apiAbsences // Return absences so caller can update absences hook
  }, [semaineLue, setDayServices, reglageRef])

  /** Fixy vient de changer la base : ce qui est affiché en est relu ; la prochaine ouverture et le prochain clic la relisent. */
  const rafraichirHoraires = useCallback(async (fiche: string) => {
    horairesARelire()
    if (await lireSemaine(fiche, false)) {
      // Dans la file des écritures, une fois celle en cours finie : son refus, déjà dit, aurait arrêté le « Sauvegarder »
      // suivant. Prestations illisibles : il les relit, rien n'est perdu.
      await ecrituresRef.current.get('prestations')
      await aLaSuite('prestations', () => relirePrestations(fiche, ECHEC_LECTURE).then(() => true))
    } else signaler(ECHEC_LECTURE)
  }, [lireSemaine, aLaSuite, relirePrestations, horairesARelire])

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
    availability,
    dayServices, setDayServices,
    autoAccept, setAutoAccept,
    savingAvail,
    toggleAutoAccept, toggleDayAvailability,
    updateAvailabilityTime, toggleDayService, saveAllDayServices,
    loadCalendarData, rafraichirHoraires, getCalendarHours,
  }
}
