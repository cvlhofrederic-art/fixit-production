'use client'

import { useMemo } from 'react'
import { estLue, type MembrePainel } from '@/hooks/dashboard/usePainelBtp'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import type { EntreeEcran } from './EcranFinal'
import type { RoleEquipe } from './Etiquettes'
import type { Obra } from './useObras'

/** Métiers d'une fiche d'employé qui ont leur couleur. */
const METIERS: ReadonlySet<string> = new Set<RoleEquipe>(['gerant', 'conducteur_travaux', 'chef_chantier', 'secretaire', 'ouvrier'])

export interface Personnel {
  /** Métier d'une personne de la liste ; inconnu si ce compte ne lit pas les fiches. */
  metierDe: (membreId: string | null) => RoleEquipe | undefined
  /** Nom du chef d'équipe d'un chantier : le premier de ses employés à avoir cette fonction. */
  chefDe: (chantierId: string) => string | undefined
  /** Métier d'une personne désignée par son nom, écrit à la main ; inconnu si aucun employé, ou plusieurs métiers, le portent. */
  metierDuNom: (nom: string) => RoleEquipe | undefined
  /** Employés d'un chantier ; vide si ce compte ne reçoit pas la liste entière des employés. */
  equipeDe: (chantierId: string) => { id: string; nom: string }[]
}

const sansCasse = (nom: string): string => nom.replace(/\s+/g, ' ').trim().toLocaleLowerCase()
const metierConnu = (metier: string | undefined): RoleEquipe | undefined => (METIERS.has(metier ?? '') ? metier as RoleEquipe : undefined)

const nomDe = ({ prenom, nom }: MembrePainel): string => [prenom, nom].filter(Boolean).join(' ').trim()

/** Employés de la société, pour dire qui dirige un chantier et colorer un nom selon le métier. Rien ne s'écrit ici. */
export function usePersonnel({ artisan, droits }: Pick<EntreeEcran, 'artisan' | 'droits'>, obras: readonly Obra[]): Personnel & { enLecture: boolean } {
  const compte = artisan.user_id || artisan.id
  // Sans droit sur les équipes, la liste manque : ce n'est pas une panne à annoncer.
  const lecture = useBTPData<MembrePainel>({
    table: 'membres', artisanId: compte, userId: compte, orgRole: 'pro_societe', autoImport: false, annoncerEchecs: false,
  })
  const { items, loading: enLecture } = lecture
  const lisible = droits.ouvre('equipes')
  const entiere = droits.modifie('equipes') && estLue(lecture) && !lecture.coupee
  const fiches = useMemo(() => new Map((lisible ? items : []).map((membre) => [membre.id, membre])), [items, lisible])
  const equipes = useMemo(() => new Map(obras.map(({ id, membres_ids: membres }) => [id, Array.isArray(membres) ? membres : []])), [obras])
  return {
    enLecture,
    metierDe: (id) => metierConnu(fiches.get(id ?? '')?.type_compte),
    metierDuNom: (nom) => {
      const metiers = new Set([...fiches.values()].filter((fiche) => sansCasse(nomDe(fiche)) === sansCasse(nom)).map((fiche) => fiche.type_compte))
      return metiers.size === 1 ? metierConnu([...metiers][0]) : undefined
    },
    chefDe: (chantierId) => {
      const chef = (equipes.get(chantierId) ?? []).map((id) => fiches.get(id)).find((fiche) => fiche?.type_compte === 'chef_chantier')
      return chef && (nomDe(chef) || undefined)
    },
    equipeDe: (chantierId) => (entiere ? equipes.get(chantierId) ?? [] : [])
      .map((id) => fiches.get(id)).flatMap((fiche) => (fiche && fiche.actif !== false && nomDe(fiche) ? [{ id: fiche.id, nom: nomDe(fiche) }] : [])),
  }
}
