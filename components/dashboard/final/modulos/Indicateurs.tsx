import { Bot, CheckCheck, EyeOff, Layers } from 'lucide-react'
import type { AgentMenu } from '@/components/dashboard/menu-pro/menu-btp'
import { ABSENT, compte, compteInsecable, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import type { ModuleDuMenu, RubriqueDuMenu } from './lignes'

interface IndicateursProps {
  /** Rubriques du menu, sans « Compte ». */
  rubriques: readonly RubriqueDuMenu[]
  /** Agents IA ouverts à ce compte. */
  agents: readonly AgentMenu[]
  isPt: boolean
}

export default function Indicateurs({ rubriques, agents, isPt }: Readonly<IndicateursProps>) {
  const modules = rubriques.flatMap((rubrique) => rubrique.modules)
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={CheckCheck} ton="ok" libelle={isPt ? 'Módulos ativos' : 'Modules actifs'} {...modulesActifs(modules, isPt)} />
      <Indicateur icone={Layers} libelle={isPt ? 'Categorias' : 'Catégories'} {...nombreDeRubriques(rubriques, isPt)} />
      <Indicateur icone={EyeOff} libelle={isPt ? 'Módulos ocultos' : 'Modules masqués'} {...modulesMasques(modules, isPt)} />
      <Indicateur icone={Bot} libelle={isPt ? 'Agentes IA' : 'Agents IA'} {...agentsOuverts(agents, isPt)} />
    </RangeeIndicateurs>
  )
}

/** Pourquoi un module actif n'est pas au menu passe avant le nombre de modules masqués, que dit déjà le troisième indicateur. */
function presenceAuMenu(fermes: number, masques: number, isPt: boolean): string {
  if (fermes > 0) return isPt ? `${compte(fermes, 'fechado', 'fechados', isPt)} pelas suas permissões` : `${compte(fermes, 'fermé', 'fermés', isPt)} par vos droits`
  if (masques > 0) return isPt ? `${compte(masques, 'oculto', 'ocultos', isPt)} do menu` : `${compte(masques, 'masqué', 'masqués', isPt)} du menu`
  return isPt ? 'todos no menu' : 'tous dans le menu'
}

export function modulesActifs(modules: readonly ModuleDuMenu[], isPt: boolean): Chiffres {
  const actifs = modules.filter(({ actif }) => actif)
  const fermes = actifs.filter(({ ferme }) => ferme).length
  return {
    valeur: actifs.length, complement: <small className="kpi-de">{`/${modules.length}`}</small>,
    legende: presenceAuMenu(fermes, modules.length - actifs.length, isPt),
    graphique: {
      type: 'graduations', couleur: 'g', pourcentage: (actifs.length / (modules.length || 1)) * 100,
      bulle: <><b>{actifs.length}</b> {isPt ? 'de' : 'sur'} <b>{modules.length}</b></>,
    },
  }
}

export function nombreDeRubriques(rubriques: readonly RubriqueDuMenu[], isPt: boolean): Chiffres {
  return {
    valeur: rubriques.length, legende: isPt ? 'ordem do menu lateral' : 'ordre du menu latéral',
    graphique: {
      type: 'parts',
      elements: rubriques.map(({ nom, teinte, modules }) => ({
        valeur: modules.length, couleur: `${teinte}x`,
        bulle: <><b>{nom}</b>{POINT}{compteInsecable(modules.length, isPt ? 'módulo' : 'module', isPt ? 'módulos' : 'modules', isPt)}</>,
      })),
    },
  }
}

/** Rien de masqué : quelques modules visibles donnent leur couleur au graphique. */
const PASTILLES_VISIBLES = 8

export function modulesMasques(modules: readonly ModuleDuMenu[], isPt: boolean): Chiffres {
  const masques = modules.filter(({ actif }) => !actif)
  const pastilles = (montres: readonly ModuleDuMenu[], couleur: string, etat: string) => ({
    type: 'pastilles' as const, elements: montres.map(({ nom }) => ({ couleur, bulle: <><b>{nom}</b>{POINT}{etat}</> })),
  })
  if (masques.length > 0) {
    return { ton: 'warn', valeur: masques.length, legende: masques[0].nom, graphique: pastilles(masques, 'a', isPt ? 'oculto' : 'masqué') }
  }
  // Un module fermé par les droits du compte n'est pas « visible », même allumé.
  const visibles = modules.filter(({ ferme }) => !ferme).slice(0, PASTILLES_VISIBLES)
  return { ton: 'info', valeur: 0, legende: isPt ? 'nada escondido' : 'rien de caché', graphique: pastilles(visibles, 'b', isPt ? 'visível' : 'visible') }
}

export function agentsOuverts(agents: readonly AgentMenu[], isPt: boolean): Chiffres {
  if (agents.length === 0) return { valeur: ABSENT, absent: true, legende: isPt ? 'reservados às contas de gestão' : 'réservés aux comptes de gestion' }
  return {
    valeur: agents.length, legende: isPt ? 'sempre disponíveis' : 'toujours disponibles',
    graphique: { type: 'pastilles', elements: agents.map(({ libelle }) => ({ couleur: 'y', bulle: <b>{libelle}</b> })) },
  }
}
