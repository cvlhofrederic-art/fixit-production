'use client'

import { useState, type Dispatch, type SetStateAction } from 'react'
import { useListeLue } from '@/hooks/dashboard/useListeLue'
import type { ResultatFiche } from '@/hooks/dashboard/useMembresBtp'
import type { EquipeBTP } from '@/lib/btp/equipes'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import type { Artisan } from '@/lib/types'

/** Fiche d'une équipe. Aucun champ ne change son chantier : il repart tel quel. */
export type SaisieEquipe = Pick<EquipeBTP, 'nom' | 'metier' | 'chantierId' | 'membreIds'>

const saisieDeLEquipe = (equipe: EquipeBTP | null): SaisieEquipe => (equipe
  ? { nom: equipe.nom, metier: equipe.metier, chantierId: equipe.chantierId, membreIds: equipe.membreIds || [] }
  : { nom: '', metier: '', chantierId: '', membreIds: [] })

export interface EquipesBtp {
  /** Toutes les équipes, dans l'ordre du serveur. */
  equipes: EquipeBTP[]
  /** Première lecture en cours. */
  enLecture: boolean
  /** Faux : la liste est inconnue (pas encore lue, ou lecture ratée), pas vide. */
  lue: boolean
  /** Le serveur n'a rendu que les équipes les plus récentes. */
  coupee: boolean

  /** Équipe dont la fiche est ouverte ; null pour une nouvelle équipe. */
  equipeOuverte: EquipeBTP | null
  /** Fiche en cours. `fermerEquipe` ne l'efface pas ; un enregistrement réussi la remet à zéro. */
  saisie: SaisieEquipe
  setSaisie: Dispatch<SetStateAction<SaisieEquipe>>
  /** Coche ou décoche une personne. Son rattachement par sa propre fiche (Membre.equipeId) n'est pas touché. */
  cocherMembre: (id: string, dansLEquipe: boolean) => void
  /** Remplit la fiche : celle de l'équipe, une fiche vierge pour null, ou la `saisie` qu'on lui rend. */
  ouvrirEquipe: (equipe: EquipeBTP | null, saisie?: SaisieEquipe) => void
  /** Oublie l'équipe ouverte : sans cela, la fiche suivante la modifierait. */
  fermerEquipe: () => void
  enEnregistrement: boolean
  /** Crée ou modifie. En cas d'échec, la saisie et l'équipe ouverte restent. */
  enregistrer: () => Promise<ResultatFiche<'nom'>>
  /** Sans confirmation : à l'écran de la demander. Rend vrai une fois supprimée, faux en cas d'échec (raison déjà affichée). */
  supprimer: (id: string) => Promise<boolean>
}

/** Équipes d'une société BTP : liste, fiche, composition, suppression. Partagé par l'écran Équipes actuel et par le design final. */
export function useEquipesBtp({ artisan }: { artisan: Artisan }): EquipesBtp {
  const lecture = useBTPData<EquipeBTP>({ table: 'equipes', artisanId: artisan?.id || '', userId: artisan?.user_id || '' })
  const { items: equipes, loading, coupee, add, update, remove } = lecture
  const lue = useListeLue(lecture)

  const [equipeOuverte, setEquipeOuverte] = useState<EquipeBTP | null>(null)
  const [saisie, setSaisie] = useState(() => saisieDeLEquipe(null))
  const [enEnregistrement, setEnEnregistrement] = useState(false)

  const ouvrirEquipe = (equipe: EquipeBTP | null, reprise?: SaisieEquipe) => {
    setEquipeOuverte(equipe)
    setSaisie(reprise ?? saisieDeLEquipe(equipe))
  }

  const enregistrer: EquipesBtp['enregistrer'] = async () => {
    if (!saisie.nom.trim()) return { ok: false, raison: 'nom' }
    setEnEnregistrement(true)
    const enregistree = equipeOuverte ? await update(equipeOuverte.id, saisie) : (await add(saisie)) !== null
    setEnEnregistrement(false)
    if (!enregistree) return { ok: false, raison: 'refus' }
    ouvrirEquipe(null)
    return { ok: true }
  }

  return {
    equipes, enLecture: loading, lue, coupee,
    equipeOuverte, saisie, setSaisie,
    cocherMembre: (id, dansLEquipe) => setSaisie(actuelle => ({
      ...actuelle,
      membreIds: dansLEquipe ? [...actuelle.membreIds, id] : actuelle.membreIds.filter(m => m !== id),
    })),
    ouvrirEquipe,
    fermerEquipe: () => setEquipeOuverte(null),
    enEnregistrement, enregistrer,
    supprimer: remove,
  }
}
