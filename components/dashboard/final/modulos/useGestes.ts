import { useRef, type DragEvent } from 'react'
import { toast } from 'sonner'
import type { ModCategory } from '@/hooks/useModuleCategories'
import type { GesteEnregistre, useOrganisationMenu } from '@/hooks/dashboard/useOrganisationMenu'
import { accorder, INSECABLE, POINT } from '../commun/formats'
import { nomDeLaRubrique, placeDeLaRubrique, placeDuModule, type ModuleDuMenu, type RubriqueDuMenu } from './lignes'

/** Un seul message à la fois : le suivant prend sa place, et « Annuler » disparaît dès qu'autre chose a changé. */
const MESSAGE = 'organisation-du-menu'

const NON_GARDE = {
  pt: 'O menu mudou, mas este navegador não conseguiu guardá-lo (armazenamento cheio ou bloqueado): a alteração perde-se ao sair.',
  fr: "Le menu a changé, mais ce navigateur n'a pas pu l'enregistrer (stockage plein ou bloqué) : la modification sera perdue en quittant.",
}

interface Annulation { label: string; onClick: () => void }

function annoncer(geste: GesteEnregistre, texte: string, isPt: boolean, annulation?: Annulation): void {
  if (!geste.enregistre) toast.error(NON_GARDE[isPt ? 'pt' : 'fr'], { id: MESSAGE, action: undefined })
  else toast.success(texte, { id: MESSAGE, action: annulation })
}

const entreGuillemets = (nom: string, isPt: boolean): string => (isPt ? `«${nom}»` : `«${INSECABLE}${nom}${INSECABLE}»`)

const placeEcrite = (place: number, isPt: boolean): string => `${isPt ? 'posição' : 'place'} ${place}`

/** « · dans « Commercial » » s'il change de rubrique, « · place 3 » sinon ; rien s'il est resté où il était. */
function arriveeDuModule(avant: readonly ModCategory[], apres: readonly ModCategory[], modId: string, isPt: boolean): string | null {
  const [depart, arrivee] = [placeDuModule(avant, modId), placeDuModule(apres, modId)]
  if (!depart || !arrivee) return null
  if (depart.rubrique.id !== arrivee.rubrique.id) return `${isPt ? 'em' : 'dans'} ${entreGuillemets(nomDeLaRubrique(arrivee.rubrique, isPt), isPt)}`
  return depart.place === arrivee.place ? null : placeEcrite(arrivee.place, isPt)
}

/** Les gestes de l'écran : chacun s'enregistre tout de suite, puis dit ce qu'il a changé. */
export function useGestes(organisation: ReturnType<typeof useOrganisationMenu>, isPt: boolean) {
  const { categories } = organisation
  /** Ce que « Annuler » remet après un rétablissement. */
  const avantLeRetour = useRef<ModCategory[] | null>(null)
  const direLeModule = (geste: GesteEnregistre | null, { id, nom }: Pick<ModuleDuMenu, 'id' | 'nom'>): boolean => {
    const arrivee = geste && arriveeDuModule(categories, geste.apres, id, isPt)
    if (arrivee) annoncer(geste, `${isPt ? 'Módulo movido:' : 'Module déplacé :'} ${nom}${POINT}${arrivee}`, isPt)
    return !!arrivee
  }
  const direLaRubrique = (geste: GesteEnregistre | null, catId: string, nom: string) => {
    if (geste) annoncer(geste, `${isPt ? 'Categoria movida:' : 'Catégorie déplacée :'} ${nom}${POINT}${placeEcrite(placeDeLaRubrique(geste.apres, catId), isPt)}`, isPt)
  }

  return {
    monter: (catId: string, module: ModuleDuMenu) => direLeModule(organisation.moveModUp(catId, module.id), module),
    descendre: (catId: string, module: ModuleDuMenu) => direLeModule(organisation.moveModDown(catId, module.id), module),
    placer: (catId: string, module: ModuleDuMenu, place: number) => direLeModule(organisation.moveModToPos(catId, module.id, place), module),

    allumer: (catId: string, { id, nom }: ModuleDuMenu, actif: boolean) => {
      const geste = organisation.toggleMod(catId, id, actif)
      if (actif) annoncer(geste, `${isPt ? 'Módulo ativado:' : 'Module activé :'} ${nom}`, isPt)
      else annoncer(geste, `${isPt ? 'Módulo ocultado:' : 'Module masqué :'} ${nom}`, isPt)
    },

    plier: (catId: string) => {
      const geste = organisation.toggleCatOpen(catId)
      // Se voit à l'écran : seul un échec se dit.
      if (!geste.enregistre) annoncer(geste, '', isPt)
    },

    /** Le nom affiché n'est pas toujours celui qui est enregistré : revalidé sans changement, il ne s'écrit pas. */
    renommer: ({ id, nom }: RubriqueDuMenu, saisie: string) => {
      const voulu = saisie.trim()
      if (!voulu || voulu === nom) return
      const geste = organisation.renameCat(id, voulu)
      const suivante = geste.apres.find((rubrique) => rubrique.id === id)
      const nouveau = suivante ? nomDeLaRubrique(suivante, isPt) : nom
      if (nouveau !== nom) annoncer(geste, `${isPt ? 'Categoria renomeada:' : 'Catégorie renommée :'} ${nouveau}`, isPt)
    },

    /** Rend l'identifiant de la nouvelle rubrique, à nommer tout de suite. */
    ajouter: (): string => {
      const { id, ...geste } = organisation.addCategory()
      annoncer(geste, isPt ? 'Categoria criada' : 'Catégorie créée', isPt)
      return id
    },

    supprimer: ({ id, nom, modules }: RubriqueDuMenu) => {
      const geste = organisation.deleteCategory(id)
      if (!geste) return
      const faite = `${isPt ? 'Categoria' : 'Catégorie'} ${entreGuillemets(nom, isPt)} ${isPt ? 'eliminada' : 'supprimée'}`
      const passes = isPt
        ? `${modules.length} ${accorder(modules.length, 'módulo passou', 'módulos passaram', isPt)} para`
        : `${modules.length} ${accorder(modules.length, 'module passé', 'modules passés', isPt)} dans`
      annoncer(geste, modules.length > 0 ? `${faite}${POINT}${passes} ${entreGuillemets(nomDeLaRubrique(geste.apres[0], isPt), isPt)}` : faite, isPt)
    },

    retablir: () => {
      const geste = organisation.resetAll()
      // Second appui (un double clic, par exemple) : le menu est déjà celui d'origine, c'est toujours celui d'avant qu'on peut retrouver.
      if (JSON.stringify(geste.apres) !== JSON.stringify(categories)) avantLeRetour.current = categories
      const avant = avantLeRetour.current
      const annuler = avant ? {
        label: isPt ? 'Anular' : 'Annuler',
        onClick: () => annoncer(organisation.commit(avant), isPt ? 'Organização anterior reposta' : 'Organisation précédente remise', isPt),
      } : undefined
      annoncer(geste, isPt ? 'Organização por defeito reposta' : 'Organisation par défaut rétablie', isPt, annuler)
    },

    /** Lâcher un module ou une rubrique sur une rubrique. */
    deposer: (e: DragEvent, { id: catId, auMenu }: RubriqueDuMenu, rubriques: readonly RubriqueDuMenu[]) => {
      const { draggingRow, dragHoverRow, dragCatId } = organisation
      const surLuiMeme = !!draggingRow && dragHoverRow?.catId === catId && dragHoverRow.modId === draggingRow
      // Geste abandonné : lâché sur lui-même, un module filerait en fin de liste ; « Compte » n'a pas de place à céder.
      if (surLuiMeme || (!draggingRow && !auMenu)) {
        e.preventDefault()
        organisation.clearDrag()
        return
      }
      const depart = dragCatId.current
      const geste = organisation.onBlockDrop(e, catId)
      const glisse = rubriques.flatMap(({ modules }) => modules).find(({ id }) => id === draggingRow)
      if (glisse) direLeModule(geste, glisse)
      else if (depart) direLaRubrique(geste, depart, rubriques.find(({ id }) => id === depart)?.nom ?? '')
    },
  }
}

export type Gestes = ReturnType<typeof useGestes>
