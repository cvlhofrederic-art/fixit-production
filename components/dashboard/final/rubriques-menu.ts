import { useEffect, useEffectEvent, useState } from 'react'
import { useRubriquesRepliees } from '@/components/dashboard/nouveau/reglages-affichage'

interface MenuAffiche {
  /** Change à chaque ouverture d'un écran, y compris quand la recherche rapide rouvre celui qui est affiché. */
  ouverture: string
  /** Rubrique de l'écran ouvert, null s'il n'est pas dans le menu. */
  rubriqueOuverte: string | null
  designFinal: boolean
  /** Menu réduit aux icônes : toutes ses entrées se voient, rien ne s'y replie ni ne s'y déplie. */
  reduit: boolean
  /** Faux tant que le menu montre les rubriques d'origine, pas encore celles que le compte a rangées. */
  rubriquesLues: boolean
}

interface RubriquesDuMenu {
  estRepliee: (id: string) => boolean
  /** Clic sur le titre d'une rubrique. */
  basculerRubrique: (id: string) => void
}

/**
 * Rubriques repliées du menu latéral. Design actuel : celle de l'écran ouvert reste dépliée. Design final, comme sa
 * maquette : elle se replie comme les autres ; un écran qui s'ouvre déplie la sienne, sauf dans le menu réduit, et elle
 * le reste ensuite.
 */
export function useRubriquesDuMenu({ ouverture, rubriqueOuverte, designFinal, reduit, rubriquesLues }: MenuAffiche): RubriquesDuMenu {
  const [repliees, basculer] = useRubriquesRepliees()
  // Rubrique de l'écran ouvert touchée, ou écran ouvert dans le menu réduit : plus rien ne la tient dépliée, jusqu'à la
  // prochaine ouverture.
  const [lachee, setLachee] = useState(reduit)
  const [ouvertureConnue, setOuvertureConnue] = useState(ouverture)
  if (ouvertureConnue !== ouverture) {
    setOuvertureConnue(ouverture)
    setLachee(reduit)
  }
  const tenueDepliee = designFinal && lachee ? null : rubriqueOuverte
  const estRepliee = (id: string) => repliees.has(id) && id !== tenueDepliee

  const garderDepliee = useEffectEvent(() => {
    if (tenueDepliee && repliees.has(tenueDepliee)) basculer(tenueDepliee)
  })
  useEffect(() => { if (designFinal && rubriquesLues) garderDepliee() }, [ouverture, designFinal, rubriquesLues])

  const basculerRubrique = (id: string) => {
    if (designFinal && id === rubriqueOuverte) setLachee(true)
    // Rubrique tenue dépliée alors qu'elle est retenue repliée : le clic la replie, sans rien changer à ce qui est retenu.
    const dejaRetenu = designFinal && repliees.has(id) !== estRepliee(id)
    if (!dejaRetenu) basculer(id)
  }
  return { estRepliee, basculerRubrique }
}
