/**
 * Écran Modules : les mêmes gestes, dans l'ancien écran et dans celui du design final, enregistrent le même contenu, octet
 * pour octet, sous les deux clés du compte. Un compte passe d'un design à l'autre et garde son menu.
 *
 * Suites de gestes tirées au hasard, toujours les mêmes ; `SUITES_MODULES=200` en joue davantage.
 */
import { cleanup, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
const etat = vi.hoisted(() => ({ locale: 'fr' as 'pt' | 'fr' }))
vi.mock('@/lib/i18n/context', () => ({
  useTranslation: () => ({ t: (cle: string) => cle }),
  useLocale: () => etat.locale,
}))

import ModulosFinal from '@/components/dashboard/final/modulos/ModulosFinal'
import ModulesSection from '@/components/dashboard/ModulesSection'
import type { ModCategory } from '@/hooks/useModuleCategories'
import type { Artisan } from '@/lib/types'
import { toutOuvrir } from '../helpers/ecran-final'
import { contenuBrut, glisser, monterLeReglage } from '../helpers/organisation-du-menu'

const SUITES = Number(process.env.SUITES_MODULES ?? 8)
const GESTES_PAR_SUITE = 8

type Moitie = 'haute' | 'basse'
type Geste =
  | { genre: 'monter' | 'descendre' | 'allumer'; rubrique: string; ligne: string }
  | { genre: 'placer'; rubrique: string; ligne: string; saisie: string }
  | { genre: 'plier' | 'supprimer'; rubrique: string }
  | { genre: 'renommer'; rubrique: string; nom: string }
  | { genre: 'ajouter' | 'retablir' }
  | { genre: 'glisser un module'; rubrique: string; ligne: string; vers: string; survolee?: string; moitie: Moitie }
  | { genre: 'glisser une rubrique'; rubrique: string; vers: string }

/** Où cliquer pour chaque geste : le même parcours pour les deux écrans. */
interface Pilote {
  carte: (rubrique: string) => Element
  ligne: (rubrique: string, ligne: string) => Element
  enTete: string
  fleches: [monter: string, descendre: string]
  place: string
  plier: string
  supprimer: string
  boutons: [ajouter: string, retablir: string]
  nommer: (carte: Element, nom: string) => void
  container: HTMLElement
}

const saisir = (champ: Element, value: string) => {
  fireEvent.change(champ, { target: { value } })
  fireEvent.blur(champ)
}

function jouer(p: Pilote, geste: Geste): void {
  const cliquer = (bloc: Element, selecteur: string) => fireEvent.click(bloc.querySelector(selecteur)!)
  switch (geste.genre) {
    case 'monter': return void cliquer(p.ligne(geste.rubrique, geste.ligne), p.fleches[0])
    case 'descendre': return void cliquer(p.ligne(geste.rubrique, geste.ligne), p.fleches[1])
    case 'allumer': return void cliquer(p.ligne(geste.rubrique, geste.ligne), 'input[type=checkbox]')
    case 'placer': return saisir(p.ligne(geste.rubrique, geste.ligne).querySelector(p.place)!, geste.saisie)
    case 'plier': return void cliquer(p.carte(geste.rubrique), p.plier)
    case 'supprimer': return void cliquer(p.carte(geste.rubrique), p.supprimer)
    case 'renommer': return p.nommer(p.carte(geste.rubrique), geste.nom)
    case 'ajouter': return void cliquer(p.container, p.boutons[0])
    case 'retablir': return void cliquer(p.container, p.boutons[1])
    case 'glisser un module': {
      const cible = p.carte(geste.vers)
      const survole = geste.survolee ? p.ligne(geste.vers, geste.survolee) : cible.querySelector(p.enTete)!
      return glisser(p.ligne(geste.rubrique, geste.ligne), survole, geste.moitie, cible)
    }
    default: {
      const cible = p.carte(geste.vers)
      return glisser(p.carte(geste.rubrique).querySelector(p.enTete)!, cible, 'basse', cible)
    }
  }
}

/** Tirage reproductible (générateur congruentiel). */
function tirage(graine: number) {
  let suite = graine
  const entier = (borne: number) => {
    suite = (suite * 1_103_515_245 + 12_345) % 2_147_483_648
    return Math.floor((suite / 2_147_483_648) * borne)
  }
  return { entier, un: <T,>(liste: readonly T[]): T => liste[entier(liste.length)] }
}

function tirerUnGeste(rubriques: readonly ModCategory[], { entier, un }: ReturnType<typeof tirage>): Geste {
  const auMenu = rubriques.filter(({ id }) => id !== 'cat-compte')
  // L'ancien écran retire les lignes d'une rubrique réduite, et le premier module ne s'éteint plus dans le nouveau.
  const ouvertes = rubriques.filter(({ open, modules }) => open && modules.length > 0)
  const rubrique = un(auMenu).id
  if (ouvertes.length > 0 && entier(10) < 7) {
    const depuis = un(ouvertes)
    const ligne = un(depuis.modules).id
    const commun = { rubrique: depuis.id, ligne }
    const vers = un(rubriques)
    const autres = vers.open ? vers.modules.filter(({ id }) => id !== ligne) : []
    return un<Geste>([
      { genre: 'monter', ...commun }, { genre: 'descendre', ...commun }, { genre: 'placer', ...commun, saisie: String(entier(14)) },
      ligne === 'home' || ligne === 'settings' ? { genre: 'monter', ...commun } : { genre: 'allumer', ...commun },
      { genre: 'glisser un module', ...commun, vers: vers.id, survolee: autres.length > 0 && entier(4) > 0 ? un(autres).id : undefined, moitie: un<Moitie>(['haute', 'basse']) },
    ])
  }
  return un<Geste>([
    { genre: 'plier', rubrique: un(rubriques).id }, { genre: 'renommer', rubrique, nom: un(['Ateliê', "L'équipe", 'Área 3', 'x'.repeat(40)]) },
    { genre: 'ajouter' }, auMenu.length > 1 ? { genre: 'supprimer', rubrique } : { genre: 'ajouter' },
    { genre: 'glisser une rubrique', rubrique, vers: un(auMenu).id }, entier(6) === 0 ? { genre: 'retablir' } : { genre: 'plier', rubrique },
  ])
}

async function ouvrirLesDeux() {
  const isPt = etat.locale === 'pt'
  const ancien = await monterLeReglage('ancien', isPt, ({ rubriquesLues: _lues, ...reglages }) => (
    <ModulesSection orgRole="pro_societe" reorderModuleTo={vi.fn()} {...reglages} />))
  const final = await monterLeReglage('final', isPt, ({ ALL_MODULES, ...reglages }) => (
    <ModulosFinal artisan={{ id: 'final' } as unknown as Artisan} droits={toutOuvrir} aller={vi.fn()} definitions={ALL_MODULES} {...reglages} />))
  const carteAncienne = (id: string) => ancien.container.querySelectorAll('.mc-cat')[ancien.reglages().categories.findIndex((r) => r.id === id)]
  const pilotes: Record<'ancien' | 'final', Pilote> = {
    ancien: {
      container: ancien.container, carte: carteAncienne,
      ligne: (id, ligne) => carteAncienne(id).querySelectorAll('.mc-row')[
        ancien.reglages().categories.find((r) => r.id === id)!.modules.findIndex((m) => m.id === ligne)],
      enTete: '.mc-cat-hdr', fleches: ['.mc-arrow:first-child', '.mc-arrow:last-child'], place: '.mc-pos', plier: '.mc-cat-toggle',
      supprimer: '.mc-cat-del', boutons: ['.v5-btn-p', '.v5-btn-sm:not(.v5-btn-p)'],
      nommer: (carte, nom) => saisir(carte.querySelector('.mc-cat-name')!, nom),
    },
    final: {
      container: final.container, carte: (id) => final.container.querySelector(`[data-md-catc="${id}"]`)!,
      ligne: (id, ligne) => final.container.querySelector(`[data-md-catc="${id}"] [data-md="${ligne}"]`)!,
      enTete: '.md-h', fleches: ['[data-commande=monter]', '[data-commande=descendre]'], place: '.md-pos', plier: '[data-md-col]',
      supprimer: '.md-x', boutons: ['.md-act .btn:first-child', '.md-act .btn:last-child'],
      nommer: (carte, nom) => {
        const bouton = carte.querySelector('.md-nm')
        if (bouton) fireEvent.click(bouton)
        saisir(carte.querySelector('.md-ren')!, nom)
      },
    },
  }
  return { ancien, final, pilotes }
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'], now: 1_900_000_000_000 })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it.each(['fr', 'pt'] as const)('%s : les mêmes gestes enregistrent le même contenu dans les deux designs', async (langue) => {
  etat.locale = langue
  const { ancien, final, pilotes } = await ouvrirLesDeux()
  let instant = 1_900_000_000_000
  let ecritures = 0
  for (let suite = 0; suite < SUITES; suite += 1) {
    const hasard = tirage(suite * 7919 + (langue === 'pt' ? 1 : 2))
    const joues: string[] = []
    for (let i = 0; i < GESTES_PAR_SUITE; i += 1) {
      const geste: Geste = i === 0 ? { genre: 'retablir' } : tirerUnGeste(final.reglages().categories, hasard)
      joues.push(JSON.stringify(geste))
      instant += 1
      vi.setSystemTime(instant)
      const avant = contenuBrut('final')[0]
      jouer(pilotes.ancien, geste)
      jouer(pilotes.final, geste)
      if (contenuBrut('final')[0] !== avant) ecritures += 1
      expect(contenuBrut('final'), joues.join('\n')).toEqual(contenuBrut('ancien'))
      expect(final.reglages().categories, joues.join('\n')).toEqual(ancien.reglages().categories)
    }
  }
  // La comparaison ne vaut que si les gestes changent vraiment quelque chose.
  expect(ecritures).toBeGreaterThan(SUITES * 3)
}, 600_000)
