'use client'

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { Search } from 'lucide-react'
import { cleDeRecherche, rechercherModules, type ModuleCherchable } from '@/lib/btp/recherche-modules'
import { textesDeLaCoquille } from '@/components/dashboard/final/noms-menu'
import { garderLeFocusDans } from './garder-le-focus'
import { IconeModule } from './IconeModule'
import type { ActionRapide, IdActionRapide } from './menu-nouveau'

interface PaletteNouveauProps {
  fermer: () => void
  isPt: boolean
  cherchables: ReadonlyArray<ModuleCherchable>
  actions: ReadonlyArray<ActionRapide>
  ouvrirModule: (id: string) => void
  lancerAction: (id: IdActionRapide) => void
  /** Lien « Voir tous les modules » quand rien ne correspond, comme le menu Rétro ; absent pour un salarié de terrain. */
  voirTousLesModules?: () => void
  /**
   * Où rendre le focus à la fermeture, choisi par l'en-tête à l'ouverture (le bouton d'une fenêtre qui s'est fermée
   * pour laisser place à la recherche). À défaut : l'élément qui avait le focus à l'ouverture.
   */
  retourDuFocus?: HTMLElement | null
  /** Design final de la société BTP : textes et mouvements de sa maquette (coquille-finale.css). */
  designFinal?: boolean
}

interface LignePalette {
  cle: string
  icone: string
  libelle: string
  precision: string
  lancer: () => void
}

/**
 * Recherche rapide du nouveau design (Ctrl K) : actions (nouveau devis, nouvelle facture, nouveau rendez-vous) puis
 * modules, avec la même recherche que le menu Rétro (nom, rubrique, description et mots-clés, sans accents). Ne propose
 * que ce que le menu de ce compte montre.
 */
export default function PaletteNouveau({
  fermer, isPt, cherchables, actions, ouvrirModule, lancerAction, voirTousLesModules, retourDuFocus, designFinal = false,
}: Readonly<PaletteNouveauProps>) {
  const [requete, setRequete] = useState('')
  /** Ligne choisie au clavier ou à la souris ; null = la ligne de départ de la recherche en cours. */
  const [indexChoisi, setIndexChoisi] = useState<number | null>(null)
  const champRef = useRef<HTMLInputElement>(null)
  const listeRef = useRef<HTMLDivElement>(null)
  // Lu une seule fois, à l'ouverture.
  const retourDuFocusRef = useRef(retourDuFocus)

  useEffect(() => {
    const actif = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const precedent = retourDuFocusRef.current ?? actif
    champRef.current?.focus()
    // Pas de retour dans une partie devenue inerte entre-temps (tiroir du menu refermé par le module choisi) : le focus
    // reste où elle l'a laissé (le bouton du menu).
    return () => { if (precedent && document.contains(precedent) && !precedent.closest('[inert]')) precedent.focus() }
  }, [])

  const { elements, nbActions, indexDeDepart } = useMemo(() => {
    const libelleAction = isPt ? 'Ação' : 'Action'
    const resultatActions = rechercherModules(requete, actions.map(a => ({
      id: a.id, libelle: a.libelle, rubrique: isPt ? 'Ações' : 'Actions', description: a.motsCles,
    })))
    const resultatModules = rechercherModules(requete, cherchables)
    const actionsRetenues = resultatActions.active ? actions.filter(a => resultatActions.ids.includes(a.id)) : [...actions]
    let modulesRetenus = resultatModules.active ? cherchables.filter(m => resultatModules.ids.includes(m.id)) : [...cherchables]
    // La meilleure correspondance d'abord parmi les modules.
    if (resultatModules.meilleur) {
      const meilleur = modulesRetenus.find(m => m.id === resultatModules.meilleur)
      if (meilleur) modulesRetenus = [meilleur, ...modulesRetenus.filter(m => m !== meilleur)]
    }
    const liste: LignePalette[] = [
      ...actionsRetenues.map(a => ({ cle: `a-${a.id}`, icone: a.module, libelle: a.libelle, precision: libelleAction, lancer: () => lancerAction(a.id) })),
      ...modulesRetenus.map(m => ({ cle: `m-${m.id}`, icone: m.id, libelle: m.libelle, precision: m.rubrique, lancer: () => ouvrirModule(m.id) })),
    ]
    // Nom de module tapé en entier : Entrée ouvre ce module plutôt que l'action placée au-dessus.
    const cleRequete = cleDeRecherche(requete)
    const exact = cleRequete !== '' && modulesRetenus.length > 0 && cleDeRecherche(modulesRetenus[0].libelle) === cleRequete
    return { elements: liste, nbActions: actionsRetenues.length, indexDeDepart: exact ? actionsRetenues.length : 0 }
  }, [requete, actions, cherchables, isPt, lancerAction, ouvrirModule])

  const indexActif = indexChoisi !== null && indexChoisi < elements.length ? indexChoisi : indexDeDepart
  const setIndexActif = (calcul: (index: number) => number) => setIndexChoisi(calcul(indexActif))

  useEffect(() => {
    listeRef.current?.querySelector<HTMLElement>(`[data-index="${indexActif}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [indexActif])

  const lancer = (index: number) => {
    const element = elements[index]
    if (!element) return
    fermer()
    element.lancer()
  }

  const surTouche = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && elements.length > 0) { e.preventDefault(); setIndexActif(i => (i + 1) % elements.length) }
    else if (e.key === 'ArrowUp' && elements.length > 0) { e.preventDefault(); setIndexActif(i => (i - 1 + elements.length) % elements.length) }
    else if (e.key === 'Enter') { e.preventDefault(); lancer(indexActif) }
  }

  /**
   * Échap ferme, d'où que vienne la touche, et ne va pas plus loin (le tiroir du menu, ouvert dessous sur petit écran,
   * ne se ferme pas avec) ; Tab reste dans la fenêtre (le voile cache la page).
   */
  const surToucheFenetre = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      fermer()
      return
    }
    garderLeFocusDans(e)
  }

  /** Clic dans la fenêtre hors d'une commande (titres de groupe, aide du bas) : le champ garde le focus, donc le clavier. */
  const garderLeChamp = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target instanceof Element && e.target.closest('input, button, a[href], select, textarea')) return
    e.preventDefault()
  }

  // Les lignes se parcourent aux flèches depuis le champ, qui garde le focus (hors de Tab, et un clic ne le lui
  // retire pas).
  const ligne = (element: LignePalette, index: number) => (
    <button
      key={element.cle}
      type="button"
      role="option"
      tabIndex={-1}
      onMouseDown={e => e.preventDefault()}
      id={`dn-pal-o-${index}`}
      data-index={index}
      aria-selected={index === indexActif}
      className={`dn-pal-o${index === indexActif ? ' act' : ''}`}
      onMouseMove={() => { if (index !== indexActif) setIndexChoisi(index) }}
      onClick={() => lancer(index)}
    >
      <span className="dn-ic"><IconeModule id={element.icone} /></span>
      <span className="dn-pal-l">{element.libelle}</span>
      <small>{element.precision}</small>
    </button>
  )

  /** Groupe nommé de la liste (Actions, Modules) : seules ses lignes sont lues par un lecteur d'écran. */
  const groupe = (nom: string, debut: number, fin: number) => (
    <div role="group" aria-label={nom}>
      <div className="dn-pal-g" aria-hidden="true">{nom}</div>
      {elements.slice(debut, fin).map((element, i) => ligne(element, debut + i))}
    </div>
  )

  const { rechercher: titre, echap, entree } = textesDeLaCoquille(isPt, designFinal)
  const resultats = elements.length > 0
  return (
    <div className={designFinal ? 'dn-pal dn-final' : 'dn-pal'} role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) fermer() }}>
      <div className="dn-pal-box" role="dialog" aria-modal="true" aria-label={titre} onKeyDown={surToucheFenetre} onMouseDown={garderLeChamp}>
        <div className="dn-pal-in">
          <Search className="dn-i" aria-hidden="true" />
          <input
            ref={champRef}
            type="text"
            value={requete}
            onChange={e => { setRequete(e.target.value); setIndexChoisi(null) }}
            onKeyDown={surTouche}
            placeholder={titre}
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-expanded={resultats}
            aria-controls={resultats ? 'dn-pal-liste' : undefined}
            aria-activedescendant={resultats ? `dn-pal-o-${indexActif}` : undefined}
            aria-label={isPt ? 'Pesquisar' : 'Rechercher'}
          />
          <kbd>{echap}</kbd>
        </div>
        <div className="dn-pal-list" ref={listeRef}>
          {resultats ? (
            <div id="dn-pal-liste" role="listbox" aria-label={titre}>
              {nbActions > 0 && groupe(isPt ? 'Ações' : 'Actions', 0, nbActions)}
              {elements.length > nbActions && groupe(isPt ? 'Módulos' : 'Modules', nbActions, elements.length)}
            </div>
          ) : (
            <div className="dn-pal-none">
              <output>
                {isPt ? `Nenhum resultado para «${requete.trim()}».` : `Aucun résultat pour « ${requete.trim()} ».`}
              </output>
              {voirTousLesModules && (
                <button type="button" className="dn-pal-tous" onClick={() => { fermer(); voirTousLesModules() }}>
                  {isPt ? 'Ver todos os módulos' : 'Voir tous les modules'}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="dn-pal-foot" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> {isPt ? 'navegar' : 'naviguer'}</span>
          <span><kbd>{entree}</kbd> {isPt ? 'abrir' : 'ouvrir'}</span>
          <span><kbd>{echap}</kbd> {isPt ? 'fechar' : 'fermer'}</span>
        </div>
      </div>
    </div>
  )
}
