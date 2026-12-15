'use client'

import { useEffect, useRef, useState, type FocusEvent, type MouseEvent } from 'react'
import { ChevronDown, LogOut, PanelLeftClose, PanelLeftOpen, ShieldHalf } from 'lucide-react'
import LienPanneauAdmin from '@/components/common/LienPanneauAdmin'
import { PRECHARGEMENT_ARTISAN, PRECHARGEMENT_SOCIETE, prechargerSection } from '@/components/dashboard/menu-pro/prechargement'
import { garderLeFocusDans } from './garder-le-focus'
import { IconeModule } from './IconeModule'
import { entreeActive, groupeDeLaSection, type GroupeMenuNouveau, type RoleMenu } from './menu-nouveau'
import { useGrandEcran, useMenuReduit, usePetitEcran, useRubriquesRepliees } from './reglages-affichage'

interface MenuNouveauProps {
  orgRole: RoleMenu
  groupes: ReadonlyArray<GroupeMenuNouveau>
  activePage: string
  navigateTo: (page: string) => void
  /** Ouvre la fenêtre de confirmation de la déconnexion. */
  demanderDeconnexion: () => void
  isPt: boolean
  /** Menu ouvert sur un petit écran (tiroir). */
  ouvert: boolean
  fermer: () => void
}

interface Bulle {
  texte: string
  gauche: number
  haut: number
}

/** Nombre exact d'une pastille (elle s'arrête à 99+), lu avec le libellé de l'entrée. */
function lectureDeLaPastille(nombre: number, documents: boolean, isPt: boolean): string {
  const un = nombre === 1
  if (documents) {
    if (isPt) return un ? ', 1 novo documento' : `, ${nombre} novos documentos`
    return un ? ', 1 nouveau document' : `, ${nombre} nouveaux documents`
  }
  if (isPt) return un ? ', 1 pendente' : `, ${nombre} pendentes`
  return `, ${nombre} en attente`
}

/**
 * Menu latéral du nouveau design (maquette « Vitfix Pro Painel », 06/12/2026) : noir, logo VIT FIX, rubriques
 * repliables, menu réduit aux icônes avec bulles, tiroir sur petit écran. Les entrées viennent de menu-nouveau.ts,
 * mêmes droits et mêmes écrans que le menu Rétro.
 */
export default function MenuNouveau({ orgRole, groupes, activePage, navigateTo, demanderDeconnexion, isPt, ouvert, fermer }: Readonly<MenuNouveauProps>) {
  const [reduit, basculerReduit] = useMenuReduit()
  const [repliees, basculerRubrique] = useRubriquesRepliees()
  const grandEcran = useGrandEcran()
  const petitEcran = usePetitEcran()
  // Le menu réduit n'existe que sur grand écran : dans le tiroir, le réglage de l'ordinateur ne change rien.
  const mini = reduit && grandEcran
  // Tiroir ouvert (petit écran) : la page est sous le voile, Tab reste dans le menu.
  const tiroir = ouvert && petitEcran
  const [bulle, setBulle] = useState<Bulle | null>(null)
  const asideRef = useRef<HTMLElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const carte = orgRole === 'pro_societe' ? PRECHARGEMENT_SOCIETE : PRECHARGEMENT_ARTISAN
  // La rubrique de l'écran ouvert reste dépliée, même repliée auparavant.
  const rubriqueOuverte = groupeDeLaSection(groupes, orgRole, activePage)

  // Entrée de l'écran ouvert toujours visible dans le menu.
  useEffect(() => {
    const actif = navRef.current?.querySelector<HTMLElement>('.dn-item.on')
    actif?.scrollIntoView?.({ block: 'nearest' })
  }, [activePage])

  // Échap referme le tiroir (petit écran).
  useEffect(() => {
    if (!ouvert) return
    const surTouche = (e: KeyboardEvent) => { if (e.key === 'Escape') fermer() }
    globalThis.addEventListener('keydown', surTouche)
    return () => globalThis.removeEventListener('keydown', surTouche)
  }, [ouvert, fermer])

  // Tiroir ouvert : le focus y entre (sur l'écran ouvert) ; refermé, il revient là où il était (le bouton du menu),
  // sauf s'il est allé ailleurs entre-temps.
  useEffect(() => {
    if (!ouvert) return
    const precedent = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const aside = asideRef.current
    const nav = navRef.current
    const cible = nav?.querySelector<HTMLElement>('.dn-item.on') ?? nav?.querySelector<HTMLElement>('.dn-item')
    cible?.focus()
    return () => {
      const actif = document.activeElement
      const resteDansLeMenu = actif === document.body || !!aside?.contains(actif)
      if (precedent && document.contains(precedent) && resteDansLeMenu) precedent.focus()
    }
  }, [ouvert])

  const tr = (pt: string, fr: string) => (isPt ? pt : fr)
  const libelleReduire = reduit ? tr('Expandir menu', 'Agrandir le menu') : tr('Recolher menu', 'Réduire le menu')

  /** Bulle du libellé : menu réduit, ou libellé coupé faute de place. */
  const montrerBulle = (e: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    // Pas de bulle dans le tiroir : libellés en entier, et rien ne surgit quand il s'ouvre sur l'écran en cours.
    if (!grandEcran) { setBulle(null); return }
    const element = e.currentTarget
    const libelle = element.querySelector<HTMLElement>('.dn-l')
    const coupe = !!libelle && libelle.scrollWidth > libelle.clientWidth + 1
    if (!mini && !coupe) { setBulle(null); return }
    const r = element.getBoundingClientRect()
    setBulle({ texte: element.dataset.libelle ?? '', gauche: Math.round(r.right + 12), haut: Math.round(r.top + r.height / 2) })
  }
  const cacherBulle = () => setBulle(null)

  const ouvrir = (section: string) => {
    cacherBulle()
    navigateTo(section)
  }

  return (
    <aside
      id="dn-menu-principal"
      ref={asideRef}
      className={`dn-side${mini ? ' mini' : ''}${ouvert ? ' ouvert' : ''}`}
      aria-label="Menu principal"
      onKeyDown={tiroir ? garderLeFocusDans : undefined}
      // Tiroir fermé (petit écran) : hors d'atteinte dès la fermeture, pendant qu'il glisse hors de l'écran ; le focus
      // ne peut pas y revenir (la recherche rapide ouverte depuis le tiroir le rend alors au bouton du menu).
      inert={petitEcran && !ouvert}
    >
      <button type="button" className="dn-brand" onClick={() => ouvrir('home')} aria-label={isPt ? 'Vitfix, ir para o Painel' : 'Vitfix, aller au tableau de bord'}>
        <span className="dn-logo" aria-hidden="true">VIT<b>FIX</b></span>
        <span className="dn-logo-mini" aria-hidden="true">V<b>F</b></span>
      </button>

      <nav className="dn-nav" ref={navRef} aria-label={isPt ? 'Módulos' : 'Modules'} onScroll={cacherBulle}>
        {groupes.map(groupe => {
          const replie = repliees.has(groupe.id) && groupe.id !== rubriqueOuverte
          return (
            <div key={groupe.id} className={`dn-grp${replie ? ' closed' : ''}${groupe.compte ? ' dn-grp-compte' : ''}`}>
              <button
                type="button"
                className="dn-grp-h"
                aria-expanded={!replie}
                tabIndex={mini ? -1 : undefined}
                onClick={() => basculerRubrique(groupe.id)}
              >
                {groupe.nom}
                <ChevronDown className="dn-i" aria-hidden="true" />
              </button>
              <div className="dn-grp-items">
                {groupe.entrees.map(entree => {
                  const actif = entreeActive(orgRole, entree.id, activePage)
                  return (
                    <button
                      key={entree.id}
                      type="button"
                      className={`dn-item${actif ? ' on' : ''}`}
                      aria-current={actif ? 'page' : undefined}
                      data-libelle={entree.libelle}
                      onClick={() => ouvrir(entree.section)}
                      onMouseEnter={e => { prechargerSection(carte, entree.id); montrerBulle(e) }}
                      onMouseLeave={cacherBulle}
                      onFocus={e => { prechargerSection(carte, entree.id); montrerBulle(e) }}
                      onBlur={cacherBulle}
                    >
                      <IconeModule id={entree.id} />
                      <span className="dn-l">{entree.libelle}</span>
                      {entree.badge != null && entree.badge > 0 && (
                        <>
                          <em className="dn-nl" aria-hidden="true">{entree.badge > 99 ? '99+' : entree.badge}</em>
                          <span className="dn-sr">{lectureDeLaPastille(entree.badge, !!entree.badgeDocuments, isPt)}</span>
                        </>
                      )}
                      {entree.pastille && <em className="dn-dot" aria-hidden="true" />}
                    </button>
                  )
                })}
                {groupe.compte && (
                  <>
                    {/* Super_admin (ou « vue en tant que ») seulement, comme dans le menu Rétro. */}
                    <LienPanneauAdmin className="dn-item">
                      <ShieldHalf className="dn-i" aria-hidden="true" />
                      <span className="dn-l">{isPt ? 'Painel de administração' : 'Panneau admin'}</span>
                    </LienPanneauAdmin>
                    <button
                      type="button"
                      className="dn-item danger"
                      data-libelle={isPt ? 'Sair' : 'Déconnexion'}
                      onClick={() => { cacherBulle(); demanderDeconnexion() }}
                      onMouseEnter={montrerBulle}
                      onMouseLeave={cacherBulle}
                      onFocus={montrerBulle}
                      onBlur={cacherBulle}
                    >
                      <LogOut className="dn-i" aria-hidden="true" />
                      <span className="dn-l">{isPt ? 'Sair' : 'Déconnexion'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )
        })}
      </nav>

      {/* « Réduire le menu » : grand écran seulement (le tiroir n'a pas de menu réduit). */}
      {grandEcran && (
        <div className="dn-side-foot">
          <button
            type="button"
            className="dn-item"
            data-libelle={libelleReduire}
            aria-label={libelleReduire}
            onClick={() => { cacherBulle(); basculerReduit() }}
            onMouseEnter={montrerBulle}
            onMouseLeave={cacherBulle}
          >
            {reduit ? <PanelLeftOpen className="dn-i" aria-hidden="true" /> : <PanelLeftClose className="dn-i" aria-hidden="true" />}
            <span className="dn-l">{libelleReduire}</span>
          </button>
        </div>
      )}

      {bulle && (
        <div className="dn-tip" role="tooltip" style={{ left: bulle.gauche, top: bulle.haut }}>{bulle.texte}</div>
      )}
    </aside>
  )
}
