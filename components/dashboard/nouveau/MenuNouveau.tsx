'use client'

import { useEffect, useRef, useState, type FocusEvent, type MouseEvent } from 'react'
import { ChevronDown, Contrast, LogOut, PanelLeftClose, PanelLeftOpen, ShieldHalf } from 'lucide-react'
import LienPanneauAdmin from '@/components/common/LienPanneauAdmin'
import { PRECHARGEMENT_FINAL } from '@/components/dashboard/final/ecrans'
import { useRepereQuiGlisse } from '@/components/dashboard/final/repere-menu'
import { useRubriquesDuMenu } from '@/components/dashboard/final/rubriques-menu'
import { PRECHARGEMENT_ARTISAN, PRECHARGEMENT_SOCIETE, prechargerSection } from '@/components/dashboard/menu-pro/prechargement'
import { estAffichee, garderLeFocusDans } from './garder-le-focus'
import { IconeModule } from './IconeModule'
import { entreeActive, groupeDeLaSection, type GroupeMenuNouveau, type RoleMenu } from './menu-nouveau'
import { useGrandEcran, useMenuBlanc, useMenuReduit, usePetitEcran } from './reglages-affichage'

/** Durée du passage du menu blanc au menu noir (en ms), un peu plus longue que son fondu. */
const FONDU_DU_MENU = 340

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
  /** Design final de la société BTP : le repère jaune glisse vers l'écran qui s'ouvre. */
  designFinal?: boolean
  /** Les groupes suivent l'organisation enregistrée par le compte (lue juste après le premier affichage). */
  rubriquesLues?: boolean
  /** Design final : fois où la recherche rapide a rouvert l'écran déjà affiché. */
  reouvertures?: number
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

/** Couleur du menu, design final seulement : blanc par défaut, noir au choix. Elle change en fondu, le temps du passage. */
function useCouleurDuMenu(designFinal: boolean) {
  const [blanc, basculer] = useMenuBlanc()
  const [enFondu, setEnFondu] = useState(false)
  useEffect(() => {
    if (!enFondu) return
    const minuteur = setTimeout(() => setEnFondu(false), FONDU_DU_MENU)
    return () => clearTimeout(minuteur)
  }, [enFondu, blanc])
  const changer = () => {
    setEnFondu(true)
    basculer()
  }
  return { blanc, changer, classe: `${designFinal && blanc ? ' dn-blanc' : ''}${enFondu ? ' dn-fondu' : ''}` }
}

interface BoutonCouleurProps {
  blanc: boolean
  changer: () => void
  isPt: boolean
}

/** Bouton à côté du logo ; il s'appelle comme la couleur qu'il donne. */
function BoutonCouleur({ blanc, changer, isPt }: Readonly<BoutonCouleurProps>) {
  const [versLeNoir, versLeBlanc] = isPt ? ['Menu preto', 'Menu branco'] : ['Menu noir', 'Menu blanc']
  const libelle = blanc ? versLeNoir : versLeBlanc
  return (
    <button type="button" className="dn-couleur" title={libelle} aria-label={libelle} onClick={changer}>
      <Contrast className="dn-i" aria-hidden="true" />
    </button>
  )
}

/**
 * Menu latéral du nouveau design (maquette « Vitfix Pro Painel », 06/12/2026) : noir, logo VIT FIX, rubriques
 * repliables, menu réduit aux icônes avec bulles, tiroir sur petit écran. Les entrées viennent de menu-nouveau.ts,
 * mêmes droits et mêmes écrans que le menu Rétro.
 */
export default function MenuNouveau({
  orgRole, groupes, activePage, navigateTo, demanderDeconnexion, isPt, ouvert, fermer, designFinal = false, rubriquesLues = true,
  reouvertures = 0,
}: Readonly<MenuNouveauProps>) {
  const [reduit, basculerReduit] = useMenuReduit()
  const couleur = useCouleurDuMenu(designFinal)
  const grandEcran = useGrandEcran()
  const petitEcran = usePetitEcran()
  // Le menu réduit n'existe que sur grand écran : dans le tiroir, le réglage de l'ordinateur ne change rien.
  const mini = reduit && grandEcran
  // Tiroir ouvert (petit écran) : la page est sous le voile, Tab reste dans le menu.
  const tiroir = ouvert && petitEcran
  const [bulle, setBulle] = useState<Bulle | null>(null)
  const asideRef = useRef<HTMLElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const carteSociete = designFinal ? PRECHARGEMENT_FINAL : PRECHARGEMENT_SOCIETE
  const carte = orgRole === 'pro_societe' ? carteSociete : PRECHARGEMENT_ARTISAN
  const ouverture = `${activePage} ${reouvertures}`
  const { estRepliee, basculerRubrique } = useRubriquesDuMenu({
    ouverture, rubriqueOuverte: groupeDeLaSection(groupes, orgRole, activePage), designFinal, reduit: mini, rubriquesLues,
  })

  useRepereQuiGlisse(navRef, designFinal)

  // Entrée de l'écran ouvert toujours visible dans le menu ; design final : aussi une fois rangée par le compte.
  const rangeeParLeCompte = designFinal && rubriquesLues
  useEffect(() => {
    const actif = navRef.current?.querySelector<HTMLElement>('.dn-item.on')
    actif?.scrollIntoView?.({ block: 'nearest' })
  }, [ouverture, rangeeParLeCompte])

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
    const ouverte = nav?.querySelector<HTMLElement>('.dn-item.on')
    // Design final : sa rubrique peut être repliée ; le focus va alors sur le titre de la rubrique.
    const cible = ouverte && !estAffichee(ouverte)
      ? ouverte.closest('.dn-grp')?.querySelector<HTMLElement>('.dn-grp-h')
      : ouverte ?? nav?.querySelector<HTMLElement>('.dn-item')
    cible?.focus()
    return () => {
      const actif = document.activeElement
      const resteDansLeMenu = actif === document.body || !!aside?.contains(actif)
      if (precedent && document.contains(precedent) && resteDansLeMenu) precedent.focus()
    }
  }, [ouvert])

  const tr = (pt: string, fr: string) => (isPt ? pt : fr)
  /** Dans le menu blanc, une icône a la couleur de sa rubrique, ou la sienne pour un agent. */
  const famille = (id: string) => (designFinal ? id : undefined)
  const libellePanneauAdmin = tr('Painel de administração', 'Panneau admin')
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
  const gestesDeLaBulle = { onMouseEnter: montrerBulle, onMouseLeave: cacherBulle, onFocus: montrerBulle, onBlur: cacherBulle }

  const ouvrir = (section: string) => {
    cacherBulle()
    navigateTo(section)
  }

  return (
    <aside
      id="dn-menu-principal"
      ref={asideRef}
      className={`dn-side${mini ? ' mini' : ''}${ouvert ? ' ouvert' : ''}${couleur.classe}`}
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
      {designFinal && <BoutonCouleur blanc={couleur.blanc} changer={couleur.changer} isPt={isPt} />}

      <nav className="dn-nav" ref={navRef} aria-label={isPt ? 'Módulos' : 'Modules'} onScroll={cacherBulle}>
        {groupes.map(groupe => {
          const replie = estRepliee(groupe.id)
          return (
            <div
              key={groupe.id} className={`dn-grp${replie ? ' closed' : ''}${groupe.compte ? ' dn-grp-compte' : ''}`}
              data-famille={famille(groupe.id)}
            >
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
                      data-famille={famille(entree.id)}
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
                    <LienPanneauAdmin className="dn-item" {...(designFinal && { 'data-libelle': libellePanneauAdmin, ...gestesDeLaBulle })}>
                      <ShieldHalf className="dn-i" aria-hidden="true" />
                      <span className="dn-l">{libellePanneauAdmin}</span>
                    </LienPanneauAdmin>
                    <button
                      type="button"
                      className="dn-item danger"
                      data-libelle={isPt ? 'Sair' : 'Déconnexion'}
                      onClick={() => { cacherBulle(); demanderDeconnexion() }}
                      {...gestesDeLaBulle}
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
            {...(designFinal && gestesDeLaBulle)}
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
