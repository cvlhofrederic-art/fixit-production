'use client'

import { useEffect, useState } from 'react'
import { cleDate } from '@/lib/agenda/dates'
import { pointagesEnCsv, STATUT_EN_COURS } from '@/lib/btp/pointage-regles'
import { calculerHeures, type PointageLu } from '@/lib/btp/pointages-historique'

export interface ChantierDeLaSaisie { id: string; titre: string; statut?: string }
export interface MembreDeLaSaisie { id: string; prenom?: string; nom?: string; actif?: boolean; typeCompte?: string }

const saisieVide = () => ({
  employe: '', membreId: '', poste: '', chantier: '', chantierId: '',
  date: cleDate(new Date()), heureArrivee: '08:00', heureDepart: '17:00', pauseMinutes: 60, notes: '',
})
export type SaisieDuPointage = ReturnType<typeof saisieVide>

export const nomDuMembre = ({ prenom, nom }: MembreDeLaSaisie): string => [prenom, nom].filter(Boolean).join(' ')

interface EntreeSaisie {
  ajouter: (pointage: Partial<PointageLu>) => Promise<unknown>
  chantiers: readonly ChantierDeLaSaisie[]
  membres: readonly MembreDeLaSaisie[]
  /** « Registar horas » de la recherche rapide : la saisie à la main s'ouvre, comme par « Pointer manuellement ». */
  saisieDemandee?: boolean
  saisieServie?: () => void
}

/**
 * Pointage saisi à la main par le gérant : la saisie garde la personne et le chantier choisis (membre_id, chantier_id).
 * Fermée sans enregistrer, elle se rouvre telle quelle. Partagé par l'écran actuel et le design final.
 */
export function useSaisiePointage({ ajouter, chantiers, membres: toutes, saisieDemandee = false, saisieServie }: EntreeSaisie) {
  const [ouverte, setOuverte] = useState(false)
  const [saisie, setSaisie] = useState(saisieVide)

  // La saisie s'ouvre pendant le rendu où la demande arrive (état ajusté sur changement de prop, sans effet qui
  // rendrait l'onglet deux fois) ; Pointage est prévenu ensuite que la demande est prise.
  const [demandeVue, setDemandeVue] = useState(false)
  if (saisieDemandee !== demandeVue) {
    setDemandeVue(saisieDemandee)
    if (saisieDemandee) setOuverte(true)
  }
  useEffect(() => {
    if (saisieDemandee) saisieServie?.()
  }, [saisieDemandee, saisieServie])

  const enCours = chantiers.filter(c => c.statut === STATUT_EN_COURS)
  const membres = toutes.filter(m => m.actif !== false)
  const heures = calculerHeures(saisie.heureArrivee, saisie.heureDepart, saisie.pauseMinutes)
  const changer = (changements: Partial<SaisieDuPointage>) => setSaisie({ ...saisie, ...changements })

  return {
    ouverte,
    ouvrir: () => setOuverte(true),
    fermer: () => setOuverte(false),
    saisie, changer, heures,
    /** Chantiers en cours et personnes actives ; une liste vide laisse saisir un nom. */
    chantiers: enCours, membres,
    choisirMembre: (id: string) => {
      const membre = membres.find(m => m.id === id)
      changer({ membreId: membre?.id || '', employe: membre ? nomDuMembre(membre) : '', poste: membre?.typeCompte || saisie.poste })
    },
    choisirChantier: (id: string) => {
      const chantier = enCours.find(c => c.id === id)
      changer({ chantierId: chantier?.id || '', chantier: chantier?.titre || '' })
    },
    /** Vrai une fois enregistré : la saisie se ferme et se vide. En cas d'échec, elle reste. */
    enregistrer: async (): Promise<boolean> => {
      const ajout = await ajouter({ ...saisie, heuresTravaillees: Math.round(heures * 100) / 100 } as Partial<PointageLu>)
      if (!ajout) return false
      setOuverte(false)
      setSaisie(saisieVide())
      return true
    },
  }
}

export type SaisiePointage = ReturnType<typeof useSaisiePointage>

/** Télécharge les pointages montrés, pour un tableur ; `jour` : la date du nom du fichier. */
export function exporterPointages(pointages: readonly PointageLu[], jour: string, isPt: boolean): void {
  const csv = pointagesEnCsv(pointages.map(p => ({
    date: p.date,
    employe: p.employe,
    chantier: p.chantier || '',
    heureArrivee: p.heureArrivee || '',
    heureDepart: p.heureDepart || '',
    heuresTravaillees: p.heuresTravaillees || 0,
    mode: p.mode || 'manuel',
  })), isPt)
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  const lien = document.createElement('a')
  lien.href = url
  lien.download = `${isPt ? 'registos_de_horas' : 'pointages'}_${jour}.csv`
  lien.click()
  URL.revokeObjectURL(url)
}
