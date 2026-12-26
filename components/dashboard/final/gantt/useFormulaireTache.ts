import { useState } from 'react'
import { useNouvelleTache } from '@/hooks/dashboard/useNouvelleTache'
import { cleDate } from '@/lib/agenda/dates'
import type { SaisieTache } from '@/lib/btp/taches-gantt'
import { jourDecale } from '../commun/echelle'
import type { ChantierDate } from './lignes'

interface EntreeFormulaire extends Omit<Parameters<typeof useNouvelleTache>[0], 'sousTaches' | 'ajouter'> {
  planning: Pick<Parameters<typeof useNouvelleTache>[0], 'sousTaches' | 'ajouter'>
  /** Chantiers qu'on peut planifier. */
  chantiers: readonly ChantierDate[]
  aujourdhui: Date
}

/** Le premier jour du chantier s'il est à venir, sinon demain ; et la couleur du chantier. */
function propositions({ debut, couleur }: ChantierDate, aujourdhui: Date): Pick<SaisieTache, 'debut' | 'fin' | 'couleur'> {
  const jour = cleDate(debut > aujourdhui ? debut : jourDecale(aujourdhui, 1))
  return { debut: jour, fin: jour, couleur }
}

/**
 * Saisie d'une nouvelle tâche, tenue par l'écran : une fenêtre refermée garde ce qui y a été écrit. Le chantier choisi
 * propose un jour et une couleur ; un champ rempli à la main n'est plus jamais remplacé.
 */
export function useFormulaireTache({ planning, chantiers, aujourdhui, ...entree }: EntreeFormulaire) {
  const tache = useNouvelleTache({ ...entree, ...planning })
  const [touches, setTouches] = useState<ReadonlySet<keyof SaisieTache>>(new Set())
  const chantier = chantiers.find(({ id }) => id === tache.saisie.chantierId)

  const choisirChantier = (choisi: ChantierDate) => {
    const proposes = Object.entries(propositions(choisi, aujourdhui))
    tache.choisirObra(choisi.id, Object.fromEntries(proposes.filter(([champ]) => !touches.has(champ as keyof SaisieTache))))
  }
  return {
    ...tache, chantier,
    /** À l'ouverture : la saisie déjà commencée, sinon `voulu`, le chantier montré, ou le premier. */
    ouvrir: (voulu: ChantierDate | undefined) => {
      const premier = voulu ?? chantiers[0]
      if (premier && (touches.size === 0 || !chantier)) choisirChantier(premier)
    },
    choisirChantier: (id: string) => {
      const choisi = chantiers.find((autre) => autre.id === id)
      if (!choisi) return
      // Un autre chantier que celui proposé : c'est déjà une saisie.
      setTouches((avant) => new Set([...avant, 'chantierId']))
      choisirChantier(choisi)
    },
    modifier: (champs: Partial<SaisieTache>) => {
      setTouches((avant) => new Set([...avant, ...(Object.keys(champs) as (keyof SaisieTache)[])]))
      tache.modifier(champs)
    },
    valider: () => {
      const faite = tache.valider()
      if (faite) setTouches(new Set())
      return faite
    },
  }
}

export type FormulaireTache = ReturnType<typeof useFormulaireTache>
