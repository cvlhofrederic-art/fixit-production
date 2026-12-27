'use client'

import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { agentsDuMenu } from '@/components/dashboard/menu-pro/menu-btp'
import { useOrganisationMenu } from '@/hooks/dashboard/useOrganisationMenu'
import type { ModCategory } from '@/hooks/useModuleCategories'
import type { ModuleConfig, ModuleDef } from '@/hooks/useModulesConfig'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { useSecondClicEcarte } from '../commun/secondClic'
import { useTelephone } from '../commun/useTelephone'
import CarteRubrique from './CarteRubrique'
import Indicateurs from './Indicateurs'
import LigneModule, { type CommandeDePlace } from './LigneModule'
import { rubriquesDuMenu, type RubriqueDuMenu } from './lignes'
import { useGestes } from './useGestes'

interface ModulosFinalProps extends EntreeEcran {
  /** Tous les modules de ce compte, dans sa langue et pour son pays. */
  definitions: ModuleDef[]
  modulesConfig: ModuleConfig[]
  saveModulesConfig: (config: ModuleConfig[]) => unknown
  categories: ModCategory[]
  setCategories: (suivantes: ModCategory[]) => unknown
  /** L'organisation du compte est lue : avant, un geste enregistrerait celle d'un compte neuf à sa place. */
  rubriquesLues: boolean
}

/** Écran Modules du design final : ce que montre le menu latéral, et dans quel ordre. */
export default function ModulosFinal(props: Readonly<ModulosFinalProps>) {
  const { rubrique, aller, rubriquesLues } = props
  const isPt = useLocale() === 'pt'
  return (
    <EcranFinal pret={rubriquesLues}>
      <EnTeteEcran
        titre={isPt ? 'Módulos' : 'Modules'} rubrique={rubrique} aller={aller}
        sousTitre={isPt
          ? 'Ative, desative e reorganize os seus módulos por categoria. O menu lateral é atualizado de imediato.'
          : 'Activez, désactivez et réorganisez vos modules par catégorie. Le menu latéral est mis à jour immédiatement.'}
      />
      {rubriquesLues ? <Organisation {...props} isPt={isPt} /> : <EnLecture />}
    </EcranFinal>
  )
}

function Organisation({
  definitions, modulesConfig, saveModulesConfig, categories, setCategories, droits, isPt,
}: Readonly<ModulosFinalProps & { isPt: boolean }>) {
  const organisation = useOrganisationMenu({ ALL_MODULES: definitions, categories, setCategories, saveModulesConfig, isPt, verrouillesAllumes: true })
  const gestes = useGestes(organisation, isPt)
  const telephone = useTelephone()
  const [nommee, setNommee] = useState<string | null>(null)
  const { zone, suivre } = useClavierQuiSuit()
  // Double clic sur une croix ou une flèche : tout se déplace au premier, le second masquerait ou supprimerait ce qui a pris la place.
  const ecarterLeSecondClic = useSecondClicEcarte(categories.map(({ id, modules }) => [id, ...modules.map((module) => module.id)].join()).join(';'))
  const rubriques = useMemo(
    () => rubriquesDuMenu({ categories, modulesConfig, definitions, ouvre: droits.ouvre, isPt }), [categories, modulesConfig, definitions, droits, isPt])
  const auMenu = rubriques.filter((rubrique) => rubrique.auMenu)
  const agents = agentsDuMenu(isPt, false).filter(({ id }) => droits.ouvre(id))
  const nomDe = (id: string) => `[data-md-catc="${CSS.escape(id)}"] .md-nm`

  const finirLeNom = (rubrique: RubriqueDuMenu) => (saisie: string | null, auClavier: boolean) => {
    setNommee(null)
    if (auClavier) suivre(nomDe(rubrique.id))
    if (saisie !== null) gestes.renommer(rubrique, saisie)
  }
  const supprimer = (rubrique: RubriqueDuMenu) => {
    const rang = rubriques.indexOf(rubrique)
    const voisine = rubriques[rang + 1] ?? rubriques[rang - 1]
    if (voisine) suivre(nomDe(voisine.id))
    gestes.supprimer(rubrique)
  }

  return (
    <>
      <Indicateurs rubriques={auMenu} agents={agents} isPt={isPt} />
      <div className="card md-bar">
        <b>{isPt ? 'Organização do menu' : 'Organisation du menu'}</b>
        {!telephone && (
          <span className="cap" style={{ flex: 1, minWidth: 0 }}>
            {isPt ? 'Arraste e largue, escreva um número para reordenar ou utilize as setas' : 'Glissez-déposez, tapez un numéro pour réordonner, ou utilisez les flèches'}
          </span>
        )}
        <div className="md-act">
          <button className="btn btn-sm" type="button" onClickCapture={ecarterLeSecondClic} onClick={() => setNommee(gestes.ajouter())}>{isPt ? '+ Categoria' : '+ Catégorie'}</button>
          <button className="btn btn-sm" type="button" onClick={gestes.retablir}>{isPt ? '↻ Repor' : '↻ Rétablir'}</button>
        </div>
      </div>
      <div className="md-cats" ref={zone} onClickCapture={ecarterLeSecondClic}>
        {rubriques.map((rubrique) => {
          const { id } = rubrique
          return (
            <CarteRubrique
              key={id} rubrique={rubrique} isPt={isPt} telephone={telephone} derniere={rubrique.auMenu && auMenu.length === 1}
              visee={rubrique.auMenu && organisation.dragHoverCat === id} survolee={organisation.dragModHoverCat === id}
              enNommage={nommee === id} nommer={() => setNommee(id)} nommee={finirLeNom(rubrique)}
              plier={() => gestes.plier(id)} supprimer={() => supprimer(rubrique)}
              depot={{
                onDragOver: (e) => organisation.onBlockDragOver(e, id), onDragLeave: (e) => organisation.onBlockDragLeave(e, id),
                onDrop: (e) => gestes.deposer(e, rubrique, rubriques),
              }}
              glisser={{
                onDragStart: (e) => { e.dataTransfer.setData('text/plain', rubrique.nom); organisation.onCatDragStart(e, id) },
                onDragEnd: organisation.clearDrag,
              }}
            >
              <ModulesDeLaRubrique rubrique={rubrique} organisation={organisation} gestes={gestes} suivre={suivre} isPt={isPt} telephone={telephone} />
            </CarteRubrique>
          )
        })}
      </div>
    </>
  )
}

interface ModulesDeLaRubriqueProps {
  rubrique: RubriqueDuMenu
  organisation: ReturnType<typeof useOrganisationMenu>
  gestes: ReturnType<typeof useGestes>
  suivre: (selecteur: string) => void
  isPt: boolean
  telephone: boolean
}

function ModulesDeLaRubrique({ rubrique: { id: catId, modules, auMenu }, organisation, gestes, suivre, isPt, telephone }: Readonly<ModulesDeLaRubriqueProps>) {
  const { dragHoverRow, dragModHoverCat, draggingRow } = organisation
  // Le dernier repère reste en mémoire quand le module passe au-dessus d'une autre rubrique, où il ne vaut plus.
  const survolee = dragModHoverCat === catId && dragHoverRow?.catId === catId && dragHoverRow.modId !== draggingRow ? dragHoverRow : null
  const suivreLaLigne = (modId: string, commande: CommandeDePlace) => suivre(`[data-md="${CSS.escape(modId)}"] [data-commande="${commande}"]`)
  return (
    <>
      {!auMenu && (
        <p className="cap" style={{ margin: '4px 8px 6px' }}>
          {isPt ? 'Estes módulos não estão em nenhuma categoria do menu: mova-os para uma delas para os ver aí.' : "Ces modules ne sont dans aucune catégorie du menu : déplacez-les dans l'une d'elles pour les y voir."}
        </p>
      )}
      {modules.length === 0 && <p className="md-vz">{isPt ? 'Nenhum módulo: arraste um para aqui' : 'Aucun module : glissez-en un ici'}</p>}
      {modules.map((ligne, rang) => (
        <LigneModule
          key={ligne.id} ligne={ligne} place={rang + 1} total={modules.length} isPt={isPt} telephone={telephone} glissee={draggingRow === ligne.id}
          repere={survolee?.modId === ligne.id ? survolee.pos : undefined}
          monter={() => { if (gestes.monter(catId, ligne)) suivreLaLigne(ligne.id, 'monter') }}
          descendre={() => { if (gestes.descendre(catId, ligne)) suivreLaLigne(ligne.id, 'descendre') }}
          placer={(place, garderLeClavier) => { if (gestes.placer(catId, ligne, place) && garderLeClavier) suivreLaLigne(ligne.id, 'place') }}
          allumer={(actif) => gestes.allumer(catId, ligne, actif)}
          glisser={{
            onDragStart: (e) => { e.dataTransfer.setData('text/plain', ligne.nom); organisation.onModDragStart(e, catId, ligne.id) },
            onDragEnd: organisation.clearDrag,
            onDragOver: (e) => organisation.onRowDragOver(e, catId, ligne.id),
          }}
        />
      ))}
    </>
  )
}

/** Après un geste, le clavier retrouve sa commande là où elle est passée ; arrivée en bout de liste, la commande voisine. */
function useClavierQuiSuit() {
  const zone = useRef<HTMLDivElement>(null)
  const cible = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (!cible.current) return
    const commande = zone.current?.querySelector<HTMLElement>(cible.current)
    cible.current = null
    if (!commande?.matches(':disabled')) commande?.focus()
    else commande.closest('.md-r')?.querySelector<HTMLElement>('button[data-commande]:enabled, .md-pos')?.focus()
  })
  return { zone, suivre: (selecteur: string) => { cible.current = selecteur } }
}
