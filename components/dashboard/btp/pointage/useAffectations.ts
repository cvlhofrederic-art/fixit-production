'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import { adresseComplete, geocoderAdresse, paysDeLAdresse } from '@/lib/btp/geocodage'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { RAYON_PAR_DEFAUT_M, coordonneesValides } from '@/lib/btp/pointage-geo'
import { STATUT_EN_COURS } from '@/lib/btp/pointage-regles'
import type { Artisan } from '@/lib/types'
import { arrierePlanRetireIci } from './arrierePlan'
import {
  arrondiCoordonnee, ecartAvecPositionEnregistreeM, mesurerPositionSurPlace, type EcartPlacement, type MesurePosition,
} from './positionSurPlace'
import {
  confirmationPlacement, confirmationRelocaliser, messageChantierPlace, messageErreurPointage, messagePlacementImpossible, rappelActivation,
} from './textes'
import type { EnvoyerPointage } from './useContextePointage'

export interface ChantierAAffecter {
  id: string
  titre: string
  adresse?: string
  ville?: string
  codePostal?: string
  statut?: string
  latitude?: number | null
  longitude?: number | null
  geoRayonM?: number
  membres_ids?: string[]
}

export interface MembreAAffecter { id: string; prenom?: string; nom?: string; actif?: boolean }
export interface EquipeAAffecter { id: string; nom?: string; chantierId?: string }

interface Brouillon { membres: string[]; equipes: string[]; rayon: number }

const parNom = (a: string, b: string) => a.localeCompare(b, 'fr', { sensitivity: 'base' })
const memes = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(x => b.includes(x))
export const nomMembre = (m: MembreAAffecter) => [m.prenom, m.nom].filter(Boolean).join(' ') || '—'

interface EntreeReglage {
  isPt: boolean
  /** Pays de la société : obligations de l'employeur. */
  pays: PaysObra
  envoyer: EnvoyerPointage
  onModifie: () => Promise<void>
}

/** Activation du pointage automatique pour la société, une fois confirmé que les salariés sont informés. */
export function useReglageAuto({ isPt, pays, envoyer, onModifie }: EntreeReglage) {
  const [confirme, setConfirme] = useState(false)
  const [occupe, setOccupe] = useState(false)
  // Appli Android : le téléphone en poche en est retiré, ni le rappel ni l'état ne l'annoncent.
  const enPoche = !useMemo(arrierePlanRetireIci, [])
  const rappel = rappelActivation(isPt, enPoche, pays)

  const basculer = async (valeur: boolean) => {
    setOccupe(true)
    try {
      const resultat = await envoyer({ action: 'reglage_auto', actif: valeur, confirmation: valeur ? confirme : undefined })
      if (!resultat.ok) {
        toast.error(messageErreurPointage(resultat.code, isPt))
        return
      }
      const active = isPt ? 'Registo automático ativado' : 'Pointage automatique activé'
      const coupee = isPt ? 'Registo automático desativado' : 'Pointage automatique désactivé'
      toast.success(valeur ? active : coupee)
      setConfirme(false)
      await onModifie()
    } finally {
      setOccupe(false)
    }
  }

  return { confirme, setConfirme, occupe, basculer, enPoche, rappel }
}

export interface EntreeAffectations {
  artisan: Artisan
  isPt: boolean
  /** Pays de la société : recherche d'une adresse sans code postal. */
  pays: PaysObra
  affectationIndividuelle: boolean
  onModifie: () => Promise<void>
  /**
   * Prévient l'écran Pointage qu'il reste des affectations modifiées mais pas enregistrées, ou une position en cours de
   * mesure : « Registar horas » de la recherche rapide ne quitte alors pas l'onglet, pour ne rien perdre.
   */
  signalerNonEnregistre?: (oui: boolean) => void
  /** Pose une question avant de changer la position d'un chantier ; celle du navigateur par défaut. */
  confirmer?: (question: string) => boolean | Promise<boolean>
}

const demanderAuNavigateur = (question: string): boolean => window.confirm(question)

/**
 * Affectations du gérant : employés et équipes de chaque chantier en cours, rayon et position GPS (adresse géocodée, ou
 * position du téléphone sur place : positionSurPlace.ts). Écrites par /api/btp comme les écrans Chantiers et Équipes :
 * chantiers_btp.membres_ids et geo_rayon_m, equipes_btp.chantier_id (une équipe est sur un chantier à la fois). Partagé
 * par l'écran actuel et le design final.
 */
export function useAffectations({
  artisan, isPt, pays, affectationIndividuelle, onModifie, signalerNonEnregistre, confirmer = demanderAuNavigateur,
}: EntreeAffectations) {
  const userId = artisan?.user_id || ''
  const chantiersBtp = useBTPData<ChantierAAffecter>({ table: 'chantiers', artisanId: artisan?.id || '', userId })
  const membresBtp = useBTPData<MembreAAffecter>({ table: 'membres', artisanId: artisan?.id || '', userId })
  const equipesBtp = useBTPData<EquipeAAffecter>({ table: 'equipes', artisanId: artisan?.id || '', userId })
  const [brouillons, setBrouillons] = useState<Record<string, Brouillon>>({})
  const [occupe, setOccupe] = useState<string | null>(null)
  /** Chantier dont la position est en cours de mesure par « Placer à ma position actuelle » (une seule à la fois). */
  const [mesureEnCours, setMesureEnCours] = useState<string | null>(null)
  /** Arrêt de la mesure en cours : onglet quitté, plus de question ni d'écriture. */
  const abandonRef = useRef<AbortController | null>(null)
  useEffect(() => () => abandonRef.current?.abort(), [])

  const chantiers = useMemo(
    () => chantiersBtp.items.filter(c => c.statut === STATUT_EN_COURS).sort((a, b) => parNom(a.titre || '', b.titre || '')),
    [chantiersBtp.items],
  )
  const membres = useMemo(
    () => membresBtp.items.filter(m => m.actif !== false).sort((a, b) => parNom(nomMembre(a), nomMembre(b))),
    [membresBtp.items],
  )
  const equipes = useMemo(() => [...equipesBtp.items].sort((a, b) => parNom(a.nom || '', b.nom || '')), [equipesBtp.items])
  const titreChantier = (id: string | undefined) => chantiersBtp.items.find(c => c.id === id)?.titre || '—'

  const initial = (c: ChantierAAffecter): Brouillon => ({
    membres: Array.isArray(c.membres_ids) ? c.membres_ids : [],
    equipes: equipes.filter(e => e.chantierId === c.id).map(e => e.id),
    rayon: c.geoRayonM || RAYON_PAR_DEFAUT_M,
  })
  const brouillon = (c: ChantierAAffecter) => brouillons[c.id] ?? initial(c)
  const modifie = (c: ChantierAAffecter) => {
    const b = brouillons[c.id]
    if (!b) return false
    const i = initial(c)
    return !memes(b.membres, i.membres) || !memes(b.equipes, i.equipes) || b.rayon !== i.rayon
  }
  const changer = (c: ChantierAAffecter, modification: (b: Brouillon) => Brouillon) =>
    setBrouillons(prev => ({ ...prev, [c.id]: modification(prev[c.id] ?? initial(c)) }))
  const basculer = (liste: string[], id: string) => (liste.includes(id) ? liste.filter(x => x !== id) : [...liste, id])
  const oublier = (id: string) => setBrouillons(prev => {
    const reste = { ...prev }
    delete reste[id]
    return reste
  })

  const enregistrer = async (c: ChantierAAffecter) => {
    const b = brouillon(c)
    const i = initial(c)
    setOccupe(c.id)
    try {
      let ok = true
      const changements: Partial<ChantierAAffecter> = {}
      if (b.rayon !== i.rayon) changements.geoRayonM = b.rayon
      if (affectationIndividuelle && !memes(b.membres, i.membres)) changements.membres_ids = b.membres
      if (Object.keys(changements).length > 0) ok = await chantiersBtp.update(c.id, changements)
      for (const equipe of equipes) {
        const avant = i.equipes.includes(equipe.id)
        const apres = b.equipes.includes(equipe.id)
        if (avant !== apres) ok = (await equipesBtp.update(equipe.id, { chantierId: apres ? c.id : '' })) && ok
      }
      if (!ok) {
        toast.error(isPt ? 'Algumas alterações não foram guardadas.' : 'Certaines modifications n’ont pas été enregistrées.')
        return
      }
      oublier(c.id)
      toast.success(isPt ? 'Atribuições guardadas' : 'Affectations enregistrées')
      await onModifie()
    } finally {
      setOccupe(null)
    }
  }

  const localiser = async (c: ChantierAAffecter) => {
    const adresse = adresseComplete(c)
    if (!adresse) {
      toast.error(isPt ? 'Indique a morada da obra no módulo Obras.' : 'Indiquez l’adresse du chantier dans le module Chantiers.')
      return
    }
    // Une position existante, peut-être posée sur place, ne se remplace pas sur un toucher à côté.
    if (coordonneesValides(c.latitude, c.longitude)) {
      const reponse = confirmer(confirmationRelocaliser(c.titre, isPt))
      if (!(typeof reponse === 'boolean' ? reponse : await reponse)) return
    }
    setOccupe(c.id)
    try {
      const position = await geocoderAdresse(c, paysDeLAdresse(c, pays))
      if (!position?.precise) {
        // Introuvable, centre de la commune ou rue d'une autre commune : le pointage se déclencherait au mauvais endroit.
        toast.error(isPt
          ? 'Morada não encontrada com precisão: indique o número, a rua e o código postal no módulo Obras.'
          : 'Adresse introuvable avec précision : indiquez le numéro, la rue et le code postal dans le module Chantiers.')
        return
      }
      if (await chantiersBtp.update(c.id, { latitude: position.latitude, longitude: position.longitude })) {
        toast.success(isPt ? 'Posição GPS registada' : 'Position GPS enregistrée')
        await onModifie()
      } else {
        toast.error(isPt ? 'A posição não foi guardada.' : 'La position n’a pas été enregistrée.')
      }
    } finally {
      setOccupe(null)
    }
  }

  /**
   * Repère de la confirmation : la position enregistrée du chantier ; à défaut, son adresse géocodée avec précision,
   * pour ne pas placer par mégarde au bureau un chantier qui n'a pas encore de position.
   */
  const ecartPourConfirmation = async (c: ChantierAAffecter, mesure: MesurePosition): Promise<EcartPlacement | null> => {
    const depuisPosition = ecartAvecPositionEnregistreeM(mesure, c.latitude, c.longitude)
    if (depuisPosition !== null) return { metres: depuisPosition, reference: 'position' }
    if (!adresseComplete(c)) return null
    const adresse = await geocoderAdresse(c, paysDeLAdresse(c, pays))
    if (!adresse?.precise) return null
    const depuisAdresse = ecartAvecPositionEnregistreeM(mesure, adresse.latitude, adresse.longitude)
    return depuisAdresse === null ? null : { metres: depuisAdresse, reference: 'adresse' }
  }

  /** Le gérant, sur le chantier, en pose le point GPS là où il se trouve (plus juste que l'adresse pour 50 m). */
  const placerIci = async (c: ChantierAAffecter) => {
    const abandon = new AbortController()
    abandonRef.current = abandon
    setOccupe(c.id)
    setMesureEnCours(c.id)
    try {
      const resultat = await mesurerPositionSurPlace(typeof navigator === 'undefined' ? undefined : navigator.geolocation, abandon.signal)
      if (abandon.signal.aborted) return
      setMesureEnCours(null)
      if (!resultat.ok) {
        toast.error(messagePlacementImpossible(resultat.raison, resultat.precisionM, isPt))
        return
      }
      const { mesure } = resultat
      const ecart = await ecartPourConfirmation(c, mesure)
      if (abandon.signal.aborted) return
      const reponse = confirmer(confirmationPlacement(c.titre, mesure.precisionM, ecart, isPt))
      if (!(typeof reponse === 'boolean' ? reponse : await reponse)) return
      const position = { latitude: arrondiCoordonnee(mesure.latitude), longitude: arrondiCoordonnee(mesure.longitude) }
      if (await chantiersBtp.update(c.id, position)) {
        toast.success(messageChantierPlace(mesure.precisionM, isPt))
        await onModifie()
      } else {
        toast.error(isPt ? 'A posição não foi guardada.' : 'La position n’a pas été enregistrée.')
      }
    } finally {
      if (abandonRef.current === abandon) abandonRef.current = null
      if (!abandon.signal.aborted) {
        setMesureEnCours(null)
        setOccupe(null)
      }
    }
  }

  const lienEmployes = typeof window === 'undefined' ? '' : `${window.location.origin}/${isPt ? 'pt' : 'fr'}/pro/dashboard/?p=pointage`

  // Remis à faux quand l'onglet se ferme : rien ne reste alors à perdre.
  const nonEnregistre = chantiers.some(modifie) || mesureEnCours !== null
  useEffect(() => {
    signalerNonEnregistre?.(nonEnregistre)
    return () => signalerNonEnregistre?.(false)
  }, [nonEnregistre, signalerNonEnregistre])

  return {
    enLecture: chantiersBtp.loading || membresBtp.loading || equipesBtp.loading,
    chantiers, membres, equipes, titreChantier,
    brouillon, modifie,
    changerRayon: (c: ChantierAAffecter, rayon: number) => changer(c, prev => ({ ...prev, rayon })),
    basculerMembre: (c: ChantierAAffecter, id: string) => changer(c, prev => ({ ...prev, membres: basculer(prev.membres, id) })),
    basculerEquipe: (c: ChantierAAffecter, id: string) => changer(c, prev => ({ ...prev, equipes: basculer(prev.equipes, id) })),
    oublier, enregistrer, localiser, placerIci,
    occupe, mesureEnCours, lienEmployes,
  }
}

export type Affectations = ReturnType<typeof useAffectations>
