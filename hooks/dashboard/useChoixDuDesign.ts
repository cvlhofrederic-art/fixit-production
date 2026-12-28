'use client'

import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { useLibelleRaccourciRecherche } from '@/components/dashboard/menu-pro/raccourci-recherche'
import { useDesignPro } from '@/hooks/useDesignPro'
import { focusDuChoixAReprendre, type DesignPro, type EspaceDesign } from '@/lib/design-pro/preference'

interface ChoixDesign {
  valeur: DesignPro
  fr: { nom: string; description: string }
  pt: { nom: string; description: string }
}

/** Designs proposés dans chaque espace, dans l'ordre de la carte : le nouveau de cet espace, puis le Rétro. */
const CHOIX: Readonly<Record<EspaceDesign, readonly ChoixDesign[]>> = {
  artisan: [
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
  ],
  societe: [
    {
      valeur: 'final',
      fr: { nom: 'Nouveau', description: 'Le nouveau design de Vitfix Pro, sur ordinateur et sur téléphone.' },
      pt: { nom: 'Novo', description: 'O novo design do Vitfix Pro, no computador e no telemóvel.' },
    },
    // Le premier, pas celui de la veille : avant le final, une société avait celui au menu noir.
    {
      valeur: 'retro',
      fr: { nom: 'Rétro', description: 'Le premier design : menu clair, en-tête simple.' },
      pt: { nom: 'Retro', description: 'O primeiro design: menu claro, cabeçalho simples.' },
    },
  ],
}

const GESTES = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const
const TEMPS_DU_CHARGEMENT = 5000

/**
 * Le bouton coché prend le focus, donc ramène la page à lui, et garde sa place pendant que l'écran finit de se charger :
 * au téléphone, les cartes du dessus grandissent et le pousseraient hors de vue. S'arrête au premier geste.
 */
function reprendreLaPlace(coche: HTMLElement): void {
  coche.focus()
  const zone = coche.closest('.v5-ct')
  if (!zone || typeof ResizeObserver !== 'function') return
  const hauteur = () => coche.getBoundingClientRect().top
  const place = hauteur()
  const fin = new AbortController()
  const observateur = new ResizeObserver(() => {
    if (coche.isConnected) zone.scrollTop += hauteur() - place
    else fin.abort()
  })
  fin.signal.addEventListener('abort', () => observateur.disconnect())
  for (const bloc of zone.children) observateur.observe(bloc)
  for (const geste of GESTES) document.addEventListener(geste, () => fin.abort(), { capture: true, passive: true, signal: fin.signal })
  setTimeout(() => fin.abort(), TEMPS_DU_CHARGEMENT)
}

/**
 * Designs proposés à ce compte, celui qu'il voit, et de quoi en changer. `coche` se pose sur le bouton coché : quand le
 * choix a fermé la carte de l'autre design, celle qui s'ouvre à sa place y ramène la page et le clavier.
 */
export function useChoixDuDesign(isPt: boolean, espace: EspaceDesign) {
  const [design, choisirDesign] = useDesignPro(espace)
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

  const coche = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const libre = !document.activeElement || document.activeElement === document.body
    if (focusDuChoixAReprendre() && libre && coche.current) reprendreLaPlace(coche.current)
  }, [])

  return {
    design, choisir, coche,
    choix: CHOIX[espace].map(({ valeur, fr, pt }) => {
      const { nom, description } = isPt ? pt : fr
      return { valeur, nom, description: description.replace('Ctrl K', raccourci) }
    }),
  }
}
