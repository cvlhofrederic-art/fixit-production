'use client'

import type { ReactNode } from 'react'
import { Euro, FileText, UserCheck, Users } from 'lucide-react'
import { coutMoyenConnu } from '@/lib/btp/equipes'
import { useLocale } from '@/lib/i18n/context'
import { ABSENT, compteInsecable, nombre, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { nomDuRole } from '../commun/roles'
import { auCentime, nomDeLEquipe, type CarteEquipe, type LigneMembre } from './lignes'
import { PERSONNES_LUES, type DocumentsAConsulter } from './useDocumentsAConsulter'

interface IndicateursDesEquipesProps {
  actifs: readonly LigneMembre[] | Manque
  equipes: readonly CarteEquipe[] | Manque
  documents: DocumentsAConsulter
}

export default function IndicateursDesEquipes({ actifs, equipes, documents }: Readonly<IndicateursDesEquipesProps>) {
  const isPt = useLocale() === 'pt'
  const chiffres = (calculer: (actifs: readonly LigneMembre[]) => Chiffres): Chiffres => (estManque(actifs) ? indicateurAbsent(actifs, isPt) : calculer(actifs))
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={UserCheck} ton="ok" libelle={isPt ? 'Colaboradores ativos' : 'Collaborateurs actifs'} {...chiffres((lignes) => parRole(lignes, isPt))} />
      <Indicateur icone={Users} libelle={isPt ? 'Equipas' : 'Équipes'} {...(estManque(equipes) ? indicateurAbsent(equipes, isPt) : composition(equipes, actifs, isPt))} />
      <Indicateur icone={Euro} ton="info" libelle={isPt ? 'Custo médio real' : 'Coût moyen réel'} {...chiffres((lignes) => coutMoyen(lignes, isPt))} />
      <Indicateur icone={FileText} libelle={isPt ? 'Documentos por consultar' : 'Documents à consulter'} {...chiffres((lignes) => aConsulter(lignes, documents, isPt))} />
    </RangeeIndicateurs>
  )
}

/** Infobulle : « Ana Costa · Chef d'équipe ». */
const bulle = (nom: string, valeur: ReactNode) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>

const PASTILLES: Readonly<Partial<Record<LigneMembre['type'], string>>> = { conducteur_travaux: 'b', chef_chantier: 'a' }

function parRole(actifs: readonly LigneMembre[], isPt: boolean): Chiffres {
  const combien = (type: LigneMembre['type']) => actifs.filter((ligne) => ligne.type === type).length
  return {
    valeur: nombre(actifs.length),
    legende: [
      compteInsecable(combien('chef_chantier'), isPt ? 'encarregado' : "chef d'équipe", isPt ? 'encarregados' : "chefs d'équipe", isPt),
      compteInsecable(combien('ouvrier'), isPt ? 'operário' : 'ouvrier', isPt ? 'operários' : 'ouvriers', isPt),
    ].join(', '),
    graphique: { type: 'pastilles', elements: actifs.map(({ nom, type }) => ({ couleur: PASTILLES[type] ?? 'y', bulle: bulle(nom, nomDuRole(type, isPt)) })) },
  }
}

function composition(equipes: readonly CarteEquipe[], actifs: readonly LigneMembre[] | Manque, isPt: boolean): Chiffres {
  const valeur = nombre(equipes.length)
  // Sans la liste entière des personnes, ni les membres d'une équipe ni ceux qui n'en ont pas ne se comptent.
  if (estManque(actifs)) return { valeur }
  const sansEquipe = actifs.filter((ligne) => ligne.equipes.length === 0).length
  const seuls = compteInsecable(sansEquipe, isPt ? 'pessoa sem equipa' : 'personne sans équipe', isPt ? 'pessoas sem equipa' : 'personnes sans équipe', isPt)
  const tous = isPt ? 'todos com equipa' : 'tous affectés'
  const membre = (n: number) => compteInsecable(n, isPt ? 'membro' : 'membre', isPt ? 'membros' : 'membres', isPt)
  return {
    valeur,
    legende: actifs.length > 0 && (sansEquipe > 0 ? seuls : tous),
    graphique: {
      type: 'barres', valeurs: equipes.map(({ membres }) => membres.length),
      bulle: (i) => bulle(nomDeLEquipe(equipes[i].equipe, isPt), membre(equipes[i].membres.length)),
    },
  }
}

const parHeure = (montant: number): string => `${auCentime(montant)}/h`

/** Une personne sans salaire enregistré a un coût inconnu : elle n'entre pas dans la moyenne, et la légende le dit. */
function coutMoyen(actifs: readonly LigneMembre[], isPt: boolean): Chiffres {
  const { moyenne, connus } = coutMoyenConnu(actifs.map(({ membre }) => membre))
  if (moyenne === null) return { valeur: ABSENT, absent: true, legende: isPt ? 'nenhum salário indicado' : 'aucun salaire renseigné' }
  const comprises = isPt ? 'com encargos' : 'charges comprises'
  const chiffrees = actifs.flatMap(({ nom, coutReelH }) => (coutReelH === undefined ? [] : [{ nom, cout: coutReelH }])).sort((a, b) => b.cout - a.cout)
  const surQui = isPt ? `em ${connus} de ${actifs.length} pessoas` : `sur ${compteInsecable(connus, 'personne', 'personnes', isPt)} sur ${actifs.length}`
  return {
    valeur: parHeure(moyenne),
    legende: connus === actifs.length ? comprises : `${comprises}, ${surQui}`,
    graphique: { type: 'barres', valeurs: chiffrees.map(({ cout }) => cout), bulle: (i) => bulle(chiffrees[i].nom, parHeure(chiffrees[i].cout)) },
  }
}

const POURQUOI_PAS = {
  'en lecture': { pt: 'a carregar…', fr: 'chargement…' },
  'non lu': { pt: 'Não carregado', fr: 'Non chargé' },
  'trop de personnes': { pt: `mais de ${PERSONNES_LUES} pessoas: ver cada ficha`, fr: `plus de ${PERSONNES_LUES} personnes : voir chacune` },
} as const

function aConsulter(actifs: readonly LigneMembre[], { parPersonne, etat }: DocumentsAConsulter, isPt: boolean): Chiffres {
  if (etat !== 'lu') return { valeur: ABSENT, absent: true, legende: POURQUOI_PAS[etat][isPt ? 'pt' : 'fr'] }
  // Ceux à qui il reste le plus à lire d'abord.
  const recus = actifs.map(({ id, nom }) => ({ nom, ...(parPersonne.get(id) ?? { recus: 0, aConsulter: 0 }) })).sort((a, b) => b.aConsulter - a.aConsulter)
  const concernes = recus.filter((personne) => personne.aConsulter > 0).length
  const concernesFr = concernes > 1 ? 'collaborateurs concernés' : 'collaborateur concerné'
  const total = recus.reduce((somme, personne) => somme + personne.aConsulter, 0)
  return {
    ton: total > 0 ? 'warn' : 'ok', valeur: nombre(total),
    legende: isPt
      ? `para ${compteInsecable(concernes, 'colaborador', 'colaboradores', isPt)}`
      : `${nombre(concernes)} ${concernesFr}`,
    graphique: { type: 'pastilles', elements: recus.map((personne) => ({ couleur: personne.aConsulter > 0 ? 'a' : 'g', bulle: bulle(personne.nom, resteALire(personne, isPt)) })) },
  }
}

const RIEN = { sans: { pt: 'sem documentos', fr: 'aucun document' }, lu: { pt: 'tudo consultado', fr: 'tout est lu' } } as const
function resteALire({ recus, aConsulter: reste }: { recus: number; aConsulter: number }, isPt: boolean): string {
  if (reste > 0) return `${nombre(reste)} ${isPt ? 'por consultar' : 'à consulter'}`
  return RIEN[recus > 0 ? 'lu' : 'sans'][isPt ? 'pt' : 'fr']
}
