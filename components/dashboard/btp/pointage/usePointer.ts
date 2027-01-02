'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CONFIRMATION_ARRIVEE_MS, CONFIRMATION_DEPART_MS, distanceAuChantierM, type ChantierPointable } from '@/lib/btp/pointage-geo'
import { chantierPointable, type ChantierDuTelephone, type ContextePointage } from '@/lib/btp/pointage-regles'
import {
  messageAutoDesactive, messageErreurPointage, messageErreurPointageManuel, messageRemplaceParArrierePlan, messageSortieSansTrace,
} from './textes'
import { messageArriveeDetectee, messageAttenteManuel, messageChantierBloque, messageSortieDeZone, texteStatut } from './textesPointer'
import type { CorpsPointage, EnvoyerPointage } from './useContextePointage'
import { useArrierePlan } from './useArrierePlan'
import { usePointageAuto } from './usePointageAuto'

export interface EntreePointer {
  contexte: ContextePointage
  isPt: boolean
  envoyer: EnvoyerPointage
  recharger: () => Promise<void>
}

interface AnnonceAuto {
  cle: 'arrivee' | 'depart' | 'sortie' | 'bloque' | 'avis'
  ton: 'info' | 'warn'
  texte: string
}

const aujourdhui = (instant: number): string => {
  const d = new Date(instant)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Lundi de la semaine de l'instant (heure locale), au format AAAA-MM-JJ. */
const lundi = (instant: number): string => {
  const d = new Date(instant)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return aujourdhui(d.getTime())
}

/** Instant (heure locale du téléphone) d'une date AAAA-MM-JJ et d'une heure HH:MM[:SS] ; NaN si illisible. */
const instantLocal = (date: string, heure: string): number => {
  const secondes = /^\d{2}:\d{2}:\d{2}/.test(heure) ? heure.slice(0, 8) : `${heure.slice(0, 5)}:00`
  return Date.parse(`${date}T${secondes}`)
}

const chrono = (secondes: number): string => {
  const s = Math.max(0, secondes)
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(n => String(n).padStart(2, '0')).join(':')
}

/** Refus qui viennent d'un changement fait par le gérant entre-temps : on relit le contexte (la détection suit). */
const REFUS_QUI_CHANGENT_LE_CONTEXTE = new Set([
  'pointage_auto_desactive', 'chantier_non_affecte', 'chantier_sans_position', 'fiche_absente', 'fiche_ambigue', 'pointage_different',
])

/**
 * Pointage de la personne connectée (employé ou gérant ayant sa fiche dans Équipes), sur les chantiers en cours qui lui
 * sont affectés : automatique dans le rayon du chantier, ou à la main. Partagé par l'écran actuel et le design final ; un
 * seul des deux est monté, sinon une arrivée serait pointée deux fois. Le téléphone ne termine tout seul qu'un pointage
 * commencé automatiquement ; un pointage commencé à la main se termine à la main.
 */
export function usePointer({ contexte, isPt, envoyer, recharger }: EntreePointer) {
  const enCours = contexte.pointageEnCours
  const [avis, setAvis] = useState<string | null>(null)
  const [actionManuelle, setActionManuelle] = useState(false)
  const [maintenant, setMaintenant] = useState(() => Date.now())

  const chantiersPointables = useMemo(
    () => contexte.chantiers.map(chantierPointable).filter((c): c is ChantierPointable => c !== null),
    [contexte.chantiers],
  )
  // Pointage commencé à la main : le mode automatique attend qu'il soit terminé à la main.
  const pointageManuelEnCours = enCours !== null && enCours.mode !== 'geo_auto'

  const pointerArrivee = useCallback(async (chantierId: string, observeA: number) => {
    const resultat = await envoyer({ action: 'arrivee', chantierId, mode: 'geo_auto', observeA })
    if (!resultat.ok) {
      setAvis(messageErreurPointage(resultat.code, isPt))
      if (REFUS_QUI_CHANGENT_LE_CONTEXTE.has(resultat.code)) await recharger()
      return false
    }
    setAvis(null)
    toast.success(isPt ? 'Chegada registada automaticamente' : 'Arrivée pointée automatiquement')
    await recharger()
    return true
  }, [envoyer, isPt, recharger])

  const pointerDepart = useCallback(async (chantierId: string, observeA: number) => {
    const resultat = await envoyer({ action: 'depart', chantierId, mode: 'geo_auto', observeA })
    if (!resultat.ok && resultat.code !== 'aucun_pointage_en_cours') {
      setAvis(messageErreurPointage(resultat.code, isPt))
      if (REFUS_QUI_CHANGENT_LE_CONTEXTE.has(resultat.code)) await recharger()
      return false
    }
    setAvis(null)
    if (resultat.ok) toast.success(isPt ? 'Saída registada automaticamente' : 'Départ pointé automatiquement')
    await recharger()
    return true
  }, [envoyer, isPt, recharger])

  // Appli Vitfix Pro : pointage téléphone en poche. Quand il est actif sur ce téléphone, le système suit les zones des
  // chantiers et le pointage page ouverte s'efface (un seul des deux pointe, jamais les deux à la fois).
  const arrierePlan = useArrierePlan({ contexte, chantiers: chantiersPointables, envoyer, recharger, isPt })
  // Tant que ce téléphone est enregistré pour pointer en arrière-plan, la page ouverte ne pointe pas, même autorisation
  // « Toujours » retirée ou zones indisponibles : un pointage qu'elle ouvrirait primerait sur les envois du téléphone et
  // ne serait refermé par personne. En attendant, l'employé pointe à la main.
  const pointeEnArrierePlan = arrierePlan.ici

  const auto = usePointageAuto({
    autorise: contexte.pointageAutoActive && contexte.rattachement === 'relie' && chantiersPointables.length > 0
      && !pointageManuelEnCours && !pointeEnArrierePlan,
    chantiers: chantiersPointables,
    chantierActifId: enCours?.mode === 'geo_auto' ? enCours.chantierId : null,
    chantierEnCoursId: enCours?.chantierId ?? null,
    pointerArrivee,
    pointerDepart,
  })

  const autoActif = auto.statut === 'actif' || auto.statut === 'recherche' || auto.statut === 'indisponible'
  useEffect(() => {
    if (!enCours && !autoActif) return
    const minuteur = setInterval(() => setMaintenant(Date.now()), 1000)
    return () => clearInterval(minuteur)
  }, [enCours, autoActif])

  const manuel = async (corps: CorpsPointage, succes: string) => {
    setActionManuelle(true)
    try {
      const resultat = await envoyer(corps)
      if (!resultat.ok) {
        toast.error(messageErreurPointageManuel(resultat.code, isPt))
        // Changement fait ailleurs entre-temps (gérant, autre appareil, minuit passé page ouverte) : on relit l'écran.
        if (REFUS_QUI_CHANGENT_LE_CONTEXTE.has(resultat.code) || resultat.code === 'aucun_pointage_en_cours') await recharger()
        return
      }
      toast.success(succes)
      await recharger()
    } finally {
      setActionManuelle(false)
    }
  }

  /** Fin à la main ; après une coupure du suivi, la dernière présence vue part avec, pour une note au gérant. */
  const terminer = () => {
    const corps: Extract<CorpsPointage, { action: 'depart' }> = { action: 'depart', mode: 'manuel' }
    if (enCours?.mode === 'geo_auto' && auto.etat.sortieSansTrace && auto.etat.derniereDansZone !== null) {
      corps.derniereVue = auto.etat.derniereDansZone
    }
    void manuel(corps, isPt ? 'Saída registada' : 'Départ pointé')
  }

  const pointerIci = (chantierId: string) => {
    void manuel({ action: 'arrivee', chantierId, mode: 'manuel' }, isPt ? 'Chegada registada' : 'Arrivée pointée')
  }

  const debutEnCours = enCours ? instantLocal(enCours.date, enCours.heureArrivee) : Number.NaN
  const ecoule = Number.isFinite(debutEnCours) ? Math.floor((maintenant - debutEnCours) / 1000) : 0
  const candidat = auto.etat.candidat ? contexte.chantiers.find(c => c.id === auto.etat.candidat?.chantierId) : undefined
  const chantierBloque = autoActif && auto.etat.chantierBloque ? contexte.chantiers.find(c => c.id === auto.etat.chantierBloque) : undefined
  const resteArrivee = auto.etat.candidat ? Math.ceil((CONFIRMATION_ARRIVEE_MS - (maintenant - auto.etat.candidat.depuis)) / 1000) : 0
  const resteDepart = auto.etat.horsZoneDepuis === null ? 0 : Math.ceil((CONFIRMATION_DEPART_MS - (maintenant - auto.etat.horsZoneDepuis)) / 1000)

  // Le pointage page ouverte n'a pas de commandes : mode coupé par le gérant, ou téléphone en poche actif ici.
  const autoProposee = contexte.pointageAutoActive && !pointeEnArrierePlan
  const texteAuto = (): string => {
    if (pointeEnArrierePlan) return messageRemplaceParArrierePlan(arrierePlan.etat !== 'actif', isPt)
    if (!contexte.pointageAutoActive) return messageAutoDesactive(contexte.gerant, isPt)
    return pointageManuelEnCours ? messageAttenteManuel(isPt) : texteStatut(auto.statut, isPt)
  }
  /** Ce que la détection vient de voir, ou d'essuyer : arrivée ou sortie en attente, départ à terminer à la main, refus. */
  const annoncesAuto = (): AnnonceAuto[] => {
    const annonces: AnnonceAuto[] = []
    if (candidat && resteArrivee > 0) annonces.push({ cle: 'arrivee', ton: 'info', texte: messageArriveeDetectee(candidat.titre, resteArrivee, isPt) })
    if (enCours && auto.etat.horsZoneDepuis !== null && resteDepart > 0) annonces.push({ cle: 'depart', ton: 'warn', texte: messageSortieDeZone(resteDepart, isPt) })
    if (enCours && auto.etat.sortieSansTrace) annonces.push({ cle: 'sortie', ton: 'warn', texte: messageSortieSansTrace(auto.etat.derniereDansZone, isPt) })
    if (!enCours && chantierBloque) annonces.push({ cle: 'bloque', ton: 'info', texte: messageChantierBloque(chantierBloque.titre, isPt) })
    if (avis) annonces.push({ cle: 'avis', ton: 'warn', texte: avis })
    return annonces
  }

  /** Ce qu'un chantier de la liste doit montrer ; la distance ne quitte pas le téléphone. */
  const situationDe = (chantier: ChantierDuTelephone) => {
    const pointable = chantiersPointables.find(c => c.id === chantier.id)
    const distance = pointable && auto.lecture ? distanceAuChantierM(auto.lecture, pointable) : null
    return {
      localise: pointable !== undefined,
      distance,
      surPlace: distance !== null && distance <= chantier.rayonM,
      actif: enCours?.chantierId === chantier.id,
    }
  }

  const jour = aujourdhui(maintenant)
  const debutSemaine = lundi(maintenant)
  const heuresJour = contexte.historique.filter(p => p.date === jour).reduce((s, p) => s + p.heuresTravaillees, 0)
  const heuresSemaine = contexte.historique.filter(p => p.date >= debutSemaine).reduce((s, p) => s + p.heuresTravaillees, 0)

  return {
    enCours, chrono: chrono(ecoule), actionManuelle, pointerIci, terminer, situationDe,
    arrierePlan, auto, autoActif, autoProposee, autoPossible: chantiersPointables.length > 0 && !pointageManuelEnCours,
    texteAuto: texteAuto(), annonces: annoncesAuto(),
    jour, heuresJour, heuresSemaine,
  }
}

export type Pointer = ReturnType<typeof usePointer>
