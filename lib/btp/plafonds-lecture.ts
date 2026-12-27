/**
 * Listes BTP que GET /api/btp renvoie avec un nombre maximal de lignes (constat donnees-btp-10 du 11/11/2026).
 *
 * Au-delà de ce nombre, la route renvoie les mêmes lignes qu'avant (les premières dans son ordre de tri) et le dit
 * dans `plafondsAtteints` (par exemple `{ pointages: 500 }`) ; l'écran prévient alors que la liste et les totaux
 * calculés dessus sont incomplets. Rien n'est supprimé ni masqué de plus : la route signale seulement qu'il existe
 * d'autres lignes. Module sans dépendance, lu par la route (serveur) et par les écrans (navigateur).
 * Le message existe en français et en portugais (27/12/2026 : avant, il s'affichait en français sur /pt).
 */

import type { LangueMessages } from './erreurs-base-btp'

export const PLAFONDS_LECTURE_BTP = {
  chantiers: 200,
  membres: 500,
  pointages: 500,
  depenses: 500,
  situations: 200,
  retenues: 200,
  dc4: 200,
  dce_analyses: 100,
  dpgf: 200,
  rapports: 500,
  rentabilite: 100,
} as const

export type ListePlafonnee = keyof typeof PLAFONDS_LECTURE_BTP

/** Ce que contient chaque liste coupée, et si le nom est féminin (accord de « seuls / seules », « apresentados / apresentadas »). */
interface Contenu { nom: string; feminin: boolean }

const CONTENU: Record<Exclude<ListePlafonnee, 'rentabilite'>, Readonly<Record<LangueMessages, Contenu>>> = {
  chantiers: {
    fr: { nom: 'chantiers les plus récents', feminin: false },
    pt: { nom: 'obras mais recentes', feminin: true },
  },
  membres: {
    fr: { nom: 'premiers membres (ordre alphabétique)', feminin: false },
    pt: { nom: 'primeiros membros (ordem alfabética)', feminin: false },
  },
  pointages: {
    fr: { nom: 'pointages les plus récents', feminin: false },
    pt: { nom: 'registos de horas mais recentes', feminin: false },
  },
  depenses: {
    fr: { nom: 'dépenses les plus récentes', feminin: true },
    pt: { nom: 'despesas mais recentes', feminin: true },
  },
  situations: {
    fr: { nom: 'situations de travaux les plus récentes', feminin: true },
    pt: { nom: 'autos de medição mais recentes', feminin: false },
  },
  retenues: {
    fr: { nom: 'retenues de garantie les plus récentes', feminin: true },
    pt: { nom: 'retenções para garantia mais recentes', feminin: true },
  },
  dc4: {
    fr: { nom: 'sous-traitants les plus récents', feminin: false },
    pt: { nom: 'subempreiteiros mais recentes', feminin: false },
  },
  dce_analyses: {
    fr: { nom: 'analyses de DCE les plus récentes', feminin: true },
    pt: { nom: 'análises de processos de concurso mais recentes', feminin: true },
  },
  dpgf: {
    fr: { nom: 'appels d\'offres les plus récents', feminin: false },
    pt: { nom: 'concursos mais recentes', feminin: false },
  },
  rapports: {
    fr: { nom: 'rapports les plus récents', feminin: false },
    pt: { nom: 'relatórios mais recentes', feminin: false },
  },
}

const phraseEnFrancais = (plafond: number, { nom, feminin }: Contenu): string => {
  const [seuls, affiches, comptes] = feminin ? ['seules', 'affichées', 'comptées'] : ['seuls', 'affichés', 'comptés']
  return `Liste incomplète : ${seuls} les ${plafond} ${nom} sont ${affiches}. Les autres n'apparaissent pas ici et ne sont pas ${comptes} dans les totaux.`
}

const phraseEnPortugais = (plafond: number, { nom, feminin }: Contenu): string => {
  const [apresentados, os, restantes] = feminin ? ['apresentadas', 'as', 'As restantes'] : ['apresentados', 'os', 'Os restantes']
  return `Lista incompleta: só são ${apresentados} ${os} ${plafond} ${nom}. ${restantes} não aparecem aqui nem contam para os totais.`
}

/** Message affiché quand une liste est coupée à `plafond` lignes, dans la langue de l'écran. */
export function messagePlafondAtteint(liste: string, plafond: number, langue: LangueMessages): string {
  if (liste === 'rentabilite') {
    return langue === 'pt'
      ? `Rentabilidade incompleta: só são consideradas ${plafond} obras. As restantes não aparecem aqui nem contam para os totais.`
      : `Rentabilité incomplète : seuls ${plafond} chantiers sont pris en compte. Les autres n'apparaissent ni ici ni dans les totaux.`
  }
  const contenu = CONTENU[liste as keyof typeof CONTENU]
  if (!contenu) {
    return langue === 'pt'
      ? `Lista incompleta: só são apresentadas as primeiras ${plafond} linhas. As restantes não aparecem aqui nem contam para os totais.`
      : `Liste incomplète : seules les ${plafond} premières lignes sont affichées. Les autres n'apparaissent ni ici ni dans les totaux.`
  }
  return langue === 'pt' ? phraseEnPortugais(plafond, contenu.pt) : phraseEnFrancais(plafond, contenu.fr)
}
