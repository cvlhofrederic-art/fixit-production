'use client'

import { toast } from 'sonner'
import { useLibelleRaccourciRecherche } from '@/components/dashboard/menu-pro/raccourci-recherche'
import { useDesignPro } from '@/hooks/useDesignPro'
import { designAffiche, type DesignPro } from '@/lib/design-pro/preference'

interface ChoixDesign {
  valeur: DesignPro
  fr: { nom: string; description: string }
  pt: { nom: string; description: string }
}

const CHOIX: ReadonlyArray<ChoixDesign> = [
  {
    valeur: 'nouveau',
    fr: { nom: 'Nouveau', description: 'Menu noir, cartes blanches, recherche rapide Ctrl K.' },
    pt: { nom: 'Novo', description: 'Menu preto, cartões brancos, pesquisa rápida Ctrl K.' },
  },
  {
    valeur: 'retro',
    fr: { nom: 'Rétro', description: 'Le design d’avant : menu clair, en-tête simple.' },
    pt: { nom: 'Retro', description: 'O design anterior: menu claro, cabeçalho simples.' },
  },
  // Proposé au super admin seul, dans l'espace société (designFinalPermis, décidé par la page).
  {
    valeur: 'final',
    fr: { nom: 'Final', description: 'Visible de vous seul. Les écrans pas encore refaits gardent le design Nouveau.' },
    pt: { nom: 'Final', description: 'Visível só para si. Os ecrãs ainda por refazer mantêm o design Novo.' },
  },
]

/** Designs proposés à ce compte, celui qu'il voit, et de quoi en changer. */
export function useChoixDuDesign(isPt: boolean, finalPermis: boolean) {
  const [choixDuCompte, choisirDesign] = useDesignPro()
  const design = designAffiche(choixDuCompte, finalPermis)
  // ⌘K sur Mac, Ctrl K ailleurs : le raccourci que la barre du haut du nouveau design accepte.
  const raccourci = useLibelleRaccourciRecherche()

  const choisir = (valeur: DesignPro) => {
    if (valeur === design) return
    const enregistre = choisirDesign(valeur)
    if (!enregistre) {
      toast.info(isPt
        ? 'Design aplicado só a esta página: o navegador não deixa guardar a escolha.'
        : 'Design appliqué à cette page seulement : le navigateur ne permet pas d’enregistrer ce choix.')
    }
  }

  return {
    design, choisir,
    choix: CHOIX.filter(({ valeur }) => valeur !== 'final' || finalPermis).map(({ valeur, fr, pt }) => {
      const { nom, description } = isPt ? pt : fr
      return { valeur, nom, description: description.replace('Ctrl K', raccourci) }
    }),
  }
}
