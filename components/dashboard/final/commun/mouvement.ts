/**
 * Mouvement du design final (maquette du 23/12/2026) : une seule grammaire pour tous les écrans. Le filet jaune d'un
 * titre se trace, les montants comptent, les lignes arrivent, les barres se remplissent ; un bloc hors de l'écran attend
 * d'être visible.
 *
 * React rend toujours l'état final ; une animation ne fait que s'y ajouter. Sans animation (réglage « réduire les
 * animations » du système, navigateur sans Web Animations, tests), l'écran est donc complet tout de suite.
 */

import { grouperMilliers } from './formats'
import { mouvementReduit, SORTIE } from './pastille'

export const RESSORT = 'cubic-bezier(.34,1.56,.64,1)'
export const SYMETRIQUE = 'cubic-bezier(.65,0,.35,1)'

/** Anime un élément, avec la courbe d'arrivée et 600 ms par défaut. Rien si l'élément manque ou si le mouvement est réduit. */
export function animer(element: Element | null | undefined, etapes: Keyframe[], options: KeyframeAnimationOptions = {}): Animation | null {
  if (!element || mouvementReduit()) return null
  return element.animate(etapes, { duration: 600, easing: SORTIE, fill: 'backwards', ...options })
}

/** Une étape par image, jusqu'à `duree` ms ; `avancer` reçoit la part écoulée, de 0 à 1. S'arrête dès que `vivant` est faux. */
export function derouler(duree: number, avancer: (part: number) => void, vivant: () => boolean = () => true): void {
  const debut = performance.now()
  const image = (instant: number) => {
    if (!vivant()) return
    const part = Math.min(1, Math.max(0, (instant - debut) / duree))
    avancer(part)
    if (part < 1) requestAnimationFrame(image)
  }
  requestAnimationFrame(image)
}

/** Accélère puis ralentit : passage d'une vue à l'autre d'un graphique. */
export const adoucir = (part: number): number => (part < 0.5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2)

// ── Compteurs ────────────────────────────────────────────────────────────────

const SIGNES = new Set(['', '-', '−', '+'])
const UNITES = new Set(['', '€', '€/h', '%', 'h', 'p.p.', 'pts'])

interface NombreEcrit {
  valeur: number
  avant: string
  apres: string
  decimales: number
  /** Entre les milliers ; absent sous mille. */
  separateur: string | undefined
}

/** Lit « 1 234 € », « 12,5% » ou « -3 » ; null si le texte dit autre chose qu'un nombre et son unité. */
export function lireNombre(texte: string): NombreEcrit | null {
  const trouve = /\d[\d\s.]*(?:,\d+)?/.exec(texte)
  if (!trouve) return null
  const brut = trouve[0].trimEnd()
  const avant = texte.slice(0, trouve.index)
  const apres = texte.slice(trouve.index + brut.length)
  if (!SIGNES.has(avant.trim()) || !UNITES.has(apres.trim())) return null
  const [entier = '', reste = ''] = brut.split(',')
  return {
    valeur: Number.parseFloat(`${entier.replace(/\D/g, '')}.${reste || '0'}`),
    avant, apres, decimales: reste.length, separateur: /\D/.exec(entier)?.[0],
  }
}

/**
 * Le nombre à compter dans l'élément. Aucun si React l'écrit en plusieurs morceaux (« {n} % ») : le compte n'écrit que
 * dans le premier, et l'unité se lirait deux fois.
 */
function nombreACompter(element: Element): NombreEcrit | null {
  const dUnSeulTenant = element.childNodes.length === 1 && element.firstChild instanceof Text
  return dUnSeulTenant ? lireNombre(element.textContent ?? '') : null
}

/** Écrit une valeur dans la forme lue : même signe, mêmes décimales, mêmes milliers, même unité. */
function ecrireComme(lu: NombreEcrit, valeur: number): string {
  const [entier = '0', reste] = valeur.toFixed(lu.decimales).split('.')
  return lu.avant + grouperMilliers(entier, lu.separateur) + (reste ? `,${reste}` : '') + lu.apres
}

/** Un compte en cours. `intact` : React n'a rien écrit dans l'élément depuis le départ. */
interface Compteur { texte: string; noeud: Text; intact: () => boolean; finir: () => void }
const compteurs = new WeakMap<Element, Compteur>()

/**
 * Compte jusqu'au nombre écrit dans l'élément. Le vrai texte revient toujours à la fin, à l'espace près ; si React écrit
 * une nouvelle valeur pendant le compte, c'est elle qui reste.
 *
 * Le compte écrit dans le nœud de React, qu'il ne remplace jamais, suivi d'un témoin invisible. Pour <b>{valeur}</b>, React
 * change le contenu entier dès qu'il y trouve deux nœuds, et le témoin n'y est plus : la nouvelle valeur se reconnaît
 * même si elle est celle que le compte montre à cet instant. Un nombre qui compte s'écrit donc toujours d'un seul tenant.
 */
export function compter(element: Element | null | undefined, retard = 0, duree = 950, depuis = 0): void {
  if (!element || mouvementReduit()) return
  compteurs.get(element)?.finir()
  const lu = nombreACompter(element)
  if (!lu || !Number.isFinite(lu.valeur) || lu.valeur === depuis) return

  // Traduire la page remplacerait le nœud en plein compte : l'écran garderait un nombre faux.
  element.setAttribute('translate', 'no')
  const noeud = element.firstChild as Text
  const texte = noeud.data
  const temoin = document.createComment('')
  let affiche = ''
  const montrer = (valeur: number) => { noeud.nodeValue = affiche = ecrireComme(lu, valeur) }
  montrer(depuis)
  element.append(temoin)
  const compteur: Compteur = {
    texte,
    noeud,
    intact: () => temoin.parentNode === element && noeud.data === affiche,
    finir: () => {
      if (compteurs.get(element) !== compteur) return
      compteurs.delete(element)
      if (compteur.intact()) noeud.nodeValue = texte
      temoin.remove()
    },
  }
  compteurs.set(element, compteur)
  setTimeout(() => {
    derouler(duree, (part) => {
      if (part >= 1) compteur.finir()
      else montrer(depuis + (lu.valeur - depuis) * (1 - (1 - part) ** 4))
    }, () => compteurs.get(element) === compteur && element.isConnected && compteur.intact())
  }, retard)
  // Onglet en arrière-plan : le navigateur ne dessine plus d'images, le vrai montant revient quand même.
  setTimeout(compteur.finir, retard + duree + 400)
}

/** Mesure un élément avec son vrai texte, même pendant qu'il compte. */
export function mesurerAvecTexteFinal<T>(element: Element, mesurer: () => T): T {
  const compteur = compteurs.get(element)
  if (!compteur?.intact()) return mesurer()
  const { noeud, texte } = compteur
  const affiche = noeud.data
  noeud.nodeValue = texte
  const mesure = mesurer()
  noeud.nodeValue = affiche
  return mesure
}

// ── Entrée d'un écran ────────────────────────────────────────────────────────

// Listes de la maquette, tous modules compris : une nouvelle ligne ou carte du design entre sans rien ajouter ici.
const LIGNES =
  'tbody tr,.al,.pl,.conv,.os-c,.os-r,.os-kt,.os-f,.cf-r,.pt-r,.dc-l>li,.ag-cron>li,.ag-lb>li,.ag-pend>li,.cb-ina>li,.aj-passos>li,.aj-faq>details,.aj-ct,.rp-st>li,.pp-cond>li,.ma-dir>li,.md-r,.hr-dia,.am-i,.cia-a,.cia-lea>p,.cb-ev,.cia-l,.agt-ci,.role-i,.mk-bar,.dm-r,.dm-ol>li,.dm-cl>li,.dm-idb,.dm-bx,.dm-rh,.es-it>li,.es-m,.es-tb,.rn-cd>div,.sg-ap,.chip,.agt-q'
const CARTES = '.card,.fo-c,.rf-c,.pp-c,.qa,.pp-col'
/** Cartes d'une photo, d'une référence ou d'une annonce. */
const CARTES_A_IMAGE = '.fo-c,.rf-c,.mk-c,.mk-m'
const GROUPES =
  '.kpis,.stats,.mini3,.r11,.r3,.ax-row,.ag-two,.cia-top,.rn-top,.cb-top,.pt-txt,.pp-two,.aj-grid,.aj-col,.pf-grid,.pf-col,.es-g,.es-col,#es-res,.es-r2,.md-cats,.am-wrap,.am-list,.am-side,.cb-cards,.fv-g,.mt-g,.fo-g,.rf-grid,.bo-grid,.mk-grid,.mk-list,.rc-grid,.rn-grid,.sg-g,.qa-grid,.ma-g,.cia-ef,.teams,.agt-page,.kb'
const BARRES_D_OUTILS = '.toolbar,.tog3,.eq-tabs,.es-top,.chips,.ft-chips'
const PASTILLES = '.due b,.st,.bdg,.etq,.papel,.kpi-d,.bo-p,.pill,.cf-v'
const REMPLISSAGES = '.meter i,.oc-bar i,.mk-bar i b,.pf-bar i'
const NOMBRES =
  '.mb-v b,.sint b,.tot>b,.cf-pct,.cf-cnt b,.cb-k>b,.ft-rec b,.cia-tot b,.prog>b,.am-cum-t b,.cia-res b,.tc b'
const ICONES = '.kpi-ic,.big-ic,.aj-ic,.svc-ic,.rn-nota,.rh-ic'

/** Lignes animées dans une carte ; les suivantes s'affichent avec elle. */
const LIGNES_ANIMEES = 14

const tous = (racine: Element, selecteur: string): HTMLElement[] => Array.from(racine.querySelectorAll<HTMLElement>(selecteur))
const estAffiche = (element: HTMLElement): boolean => !element.hidden && element.getClientRects().length > 0

const apparaitre = (element: Element | null, retard: number, duree: number) =>
  animer(element, [{ opacity: 0 }, { opacity: 1 }], { delay: retard, duration: duree })
export const surgir = (element: Element | null, retard: number, echelle = 0.5) =>
  animer(element, [{ opacity: 0, transform: `scale(${echelle})` }, { opacity: 1, transform: 'scale(1)' }], { delay: retard, duration: 420, easing: RESSORT })
const tournerIcone = (element: Element | null, retard: number) =>
  animer(element, [{ transform: 'scale(0) rotate(-40deg)' }, { transform: 'none' }], { delay: retard, duration: 560, easing: RESSORT })
export const glisser = (element: Element | null, retard: number, x: number, duree = 520) =>
  animer(element, [{ opacity: 0, transform: `translate(${x}px,0)` }, { opacity: 1, transform: 'none' }], { delay: retard, duration: duree })
/** Une barre monte de sa base, dépasse un peu sa hauteur, puis s'y pose. */
export const monter = (barre: Element | null, retard: number) =>
  animer(barre, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1.04)', offset: 0.72 }, { transform: 'scaleY(1)' }], { delay: retard, duration: 760 })
/** L'élément se découvre de gauche à droite. */
const devoiler = (element: Element, retard: number, duree: number, easing = SORTIE) =>
  animer(element, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }], { delay: retard, duration: duree, easing })
const remplir = (element: HTMLElement, retard: number) => {
  if (element.style.width) animer(element, [{ width: '0%' }, { width: element.style.width }], { delay: retard, duration: 1050 })
}

/** Entrées propres à un composant (graphiques) : jouées avec le bloc qui les contient. */
const entreesPropres = new Map<Element, (retard: number) => void>()

/** Le composant déclare comment son élément entre, par `useEntree` ; rend l'annulation. */
export function declarerEntree(element: Element, jouer: (retard: number) => void): () => void {
  entreesPropres.set(element, jouer)
  return () => { entreesPropres.delete(element) }
}

function jouerEntreesPropres(bloc: Element, retard: number): void {
  for (const [element, jouer] of entreesPropres) if (bloc.contains(element)) jouer(retard)
}

export function entrerLigne(ligne: HTMLElement, retard: number): void {
  if (ligne.matches('.al,.cia-a')) {
    glisser(ligne, retard, 16)
    animer(ligne.querySelector('.al-ic,.i'), [{ transform: 'scale(.3) rotate(-25deg)' }, { transform: 'none' }], { delay: retard + 120, duration: 520, easing: RESSORT })
  } else if (ligne.matches('.chip,.agt-q')) {
    animer(ligne, [{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { delay: retard, duration: 320 })
  } else if (ligne.matches('.pl')) {
    surgir(ligne.querySelector('.dp'), retard, 0.4)
    glisser(ligne.querySelector('.pl-t'), retard + 90, -8, 480)
  } else if (ligne.matches('.aj-passos>li,.rp-st>li')) {
    surgir(ligne.querySelector(':scope>b'), retard, 0.2)
    glisser(ligne.querySelector(':scope>div,:scope>span'), retard + 120, 10)
  } else {
    glisser(ligne, retard, -12)
  }
  tous(ligne, PASTILLES).slice(0, 3).forEach((pastille, i) => surgir(pastille, retard + 220 + i * 60))
  tous(ligne, REMPLISSAGES).forEach((barre) => remplir(barre, retard + 160))
  tous(ligne, '.prog>b').forEach((pourcentage) => compter(pourcentage, retard + 160, 1050))
  const enRetard = ligne.querySelector('.due .dz-late')
  if (enRetard) setTimeout(() => enRetard.classList.add('ax-ping'), retard + 950)
}

/** L'image d'une carte se découvre de haut en bas, son icône s'y pose, puis ses étiquettes arrivent. */
function decouvrirImage(carte: Element, retard: number): void {
  const image = carte.querySelector('.fo-img,.rf-img,.mk-img')
  if (!image) return
  animer(image, [{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)' }], { delay: retard, duration: 720, easing: SYMETRIQUE })
  animer(image.querySelector('.i'), [{ opacity: 0, transform: 'scale(.4) rotate(-12deg)' }, { opacity: 1, transform: 'none' }], { delay: retard + 380, duration: 560, easing: RESSORT })
  tous(carte, '.pill,.rf-cat,.st').slice(0, 3).forEach((etiquette, i) => surgir(etiquette, retard + 520 + i * 60, 0.7))
}

/**
 * Calendrier de l'Agenda. Un jour ou une semaine : les dates arrivent, puis chaque rendez-vous se déroule du haut vers le bas,
 * colonne après colonne. Un mois : les cases se posent en diagonale, puis leurs lignes glissent.
 */
export function entrerAgenda(carte: Element, retard: number): void {
  tous(carte, '.agg-hd span').forEach((date, i) => animer(date, [{ opacity: 0 }, { opacity: 1 }], { delay: retard + i * 35, duration: 320 }))
  tous(carte, '.agg-col').forEach((colonne, i) => tous(colonne, '.ag-ev').forEach((rendezVous, k) => animer(rendezVous, [
    { opacity: 0.2, clipPath: 'inset(0 0 100% 0 round 8px)' }, { opacity: 1, clipPath: 'inset(0 0 0% 0 round 8px)' },
  ], { delay: retard + 140 + i * 70 + k * 60, duration: 560 })))
  tous(carte, '.agm-c').forEach((jour, i) => {
    const depart = retard + (i % 7) * 22 + Math.floor(i / 7) * 45
    animer(jour, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: jour.matches('.out') ? 0.45 : 1, transform: 'none' }], { delay: depart, duration: 380 })
    tous(jour, '.agm-e,.agm-o').forEach((ligne, k) => animer(ligne, [
      { opacity: 0, transform: 'translateX(-6px)' }, { opacity: ligne.matches('.term,.canc') ? 0.6 : 1, transform: 'none' },
    ], { delay: depart + 200 + k * 50, duration: 320 }))
  })
}

/** Lignes animées d'une frise ; les suivantes sont sous le bord de l'écran. */
const LIGNES_D_UNE_FRISE = 48

/**
 * Frise d'un planning : à chaque ligne, le nom arrive, la barre se découvre depuis sa gauche, puis viennent le losange de fin
 * et le pourcentage. Plus une barre commence tard, plus elle attend : la frise se remplit dans le sens du temps.
 */
export function entrerFrise(carte: Element, retard: number): void {
  const zone = (carte.closest('.v5-ct') ?? document.documentElement).getBoundingClientRect()
  const visibles = tous(carte, '.pg-r:not(.pg-h)').filter((ligne) => {
    const { top, bottom, height } = ligne.getBoundingClientRect()
    return height > 0 && bottom > zone.top && top < zone.bottom
  })
  visibles.slice(0, LIGNES_D_UNE_FRISE).forEach((ligne, i) => {
    const barre = ligne.querySelector<HTMLElement>('.pg-bo,.pg-bt')
    const depart = retard + i * 14
    const dansLeTemps = depart + (Number.parseFloat(barre?.style.left ?? '') || 0) * 9
    tous(ligne, '.pg-l>*').forEach((nom) => glisser(nom, depart, -8, 420))
    if (barre) devoiler(barre, dansLeTemps + 120, barre.matches('.pg-bo') ? 900 : 620)
    animer(ligne.querySelector('.pg-j'), [{ opacity: 0, transform: 'rotate(45deg) scale(0)' }, { opacity: 1, transform: 'rotate(45deg) scale(1)' }], { delay: dansLeTemps + 780, duration: 420, easing: RESSORT })
    apparaitre(ligne.querySelector('.pg-p'), dansLeTemps + 860, 320)
  })
  animer(carte.querySelector('.pg-now'), [{ clipPath: 'inset(-30px -80px 100% -80px)' }, { clipPath: 'inset(-30px -80px 0% -80px)' }], { delay: retard + 260, duration: 900, easing: SYMETRIQUE })
}

/** Contenu d'une carte, dans l'ordre de lecture. */
function entrerContenu(bloc: HTMLElement, retard: number, estVisible: (element: Element, marge?: number) => boolean): void {
  const lignes = bloc.matches(LIGNES) ? [] : tous(bloc, LIGNES).filter((ligne) => {
    // Le tableau caché d'un graphique, pour les lecteurs d'écran, n'a rien à montrer.
    const parente = ligne.parentElement?.closest(`${LIGNES},.ax-sr`)
    return estAffiche(ligne) && !(parente && bloc.contains(parente))
  })
  const horsLignes = (selecteur: string) => tous(bloc, selecteur).filter((e) => !lignes.some((ligne) => ligne.contains(e)))
  const carte = bloc.matches('.card')

  const titres = [...tous(bloc, '.card-h'), ...(carte ? tous(bloc, ':scope>.card-t:first-child') : [])]
  titres.forEach((titre, i) => animer(titre, [{ backgroundSize: '0% 1px' }, { backgroundSize: '100% 1px' }], { delay: retard + i * 90, duration: 760, easing: SYMETRIQUE }))
  if (carte) tous(bloc, ':scope>.oc-h:first-child').forEach((etiquette) => devoiler(etiquette, retard, 560))

  const filtres = lignes.filter((ligne) => ligne.matches('.chip'))
  filtres.slice(0, 30).forEach((filtre, i) => entrerLigne(filtre, retard + i * 22))
  lignes.filter((ligne) => !ligne.matches('.chip,.agt-q') && estVisible(ligne, 60)).slice(0, LIGNES_ANIMEES)
    .forEach((ligne, i) => entrerLigne(ligne, retard + 40 + i * 38))

  horsLignes(REMPLISSAGES).forEach((barre, i) => remplir(barre, retard + 200 + i * 40))
  horsLignes('.mb-bar,.rn-bar').forEach((bande) => devoiler(bande, retard + 200, 900, SYMETRIQUE))
  horsLignes(NOMBRES).slice(0, 12).forEach((valeur, i) => compter(valeur, retard + 120 + i * 70, 1000))
  horsLignes(ICONES).filter((e) => estVisible(e)).slice(0, 12).forEach((icone, i) => tournerIcone(icone, retard + 100 + i * 45))
  horsLignes('.st,.papel,.bdg').filter((e) => estVisible(e)).slice(0, 8).forEach((etiquette, i) => surgir(etiquette, retard + 260 + i * 60, 0.6))
  if (bloc.matches(CARTES_A_IMAGE)) decouvrirImage(bloc, retard)
  if (bloc.matches('.qa')) tournerIcone(bloc.querySelector('.ic'), retard)
  if (bloc.matches('.mt-c')) entrerPrevisions(bloc, retard)
  if (bloc.matches('.pg-card')) entrerFrise(bloc, retard)
  if (bloc.matches('.am-det')) entrerEtapes(bloc, retard)
  if (bloc.matches('.ag-card')) entrerAgenda(bloc, retard)
  if (bloc.matches('.agt-main')) entrerAgent(bloc, retard)
}

/** Accueil d'un agent IA : son portrait bondit, sa phrase s'écrit, puis les questions montent. Une conversation déjà commencée : ses bulles. */
export function entrerAgent(carte: Element, retard: number): void {
  const accueil = carte.querySelector('.agt-ola')
  if (!accueil) {
    arriverBulles(tous(carte, '.agt-m').slice(-BULLES_ANIMEES), retard)
    return
  }
  animer(accueil.querySelector('.agt-av'), [{ opacity: 0, transform: 'translateY(26px) scale(.5)' }, { opacity: 1, transform: 'none' }], { delay: retard, duration: 720, easing: RESSORT })
  const phrase = accueil.querySelector(':scope>p')
  if (phrase) devoiler(phrase, retard + 320, 900, 'steps(26)')
  tous(accueil, '.agt-q').forEach((question, i) => animer(question, [
    { opacity: 0, transform: 'translate(0,10px)' }, { opacity: 1, transform: 'none' },
  ], { delay: retard + 900 + i * 90, duration: 440 }))
}

/** Dernières bulles d'une conversation qui s'ouvre ; les autres sont plus haut, hors de vue. */
const BULLES_ANIMEES = 8

/** Chaque bulle vient de son côté : la question de droite, la réponse de gauche. */
export function arriverBulles(bulles: readonly HTMLElement[], retard: number): void {
  bulles.forEach((bulle, i) => {
    const deMoi = bulle.matches('.eu')
    bulle.style.transformOrigin = deMoi ? '100% 100%' : '0 100%'
    animer(bulle, [
      { opacity: 0, transform: `translate(${deMoi ? 18 : -18}px,10px) scale(.96)` }, { opacity: 1, transform: 'none' },
    ], { delay: retard + i * 80, duration: 480 })
  })
}

/** Parties animées d'une réponse ; la suite d'une longue réponse s'affiche avec elle. */
const PARTIES_D_UNE_REPONSE = 26

/** La réponse remplace les points d'attente, et ses lignes arrivent l'une après l'autre. */
export function arriverReponse(bulle: Element): void {
  const contenu = bulle.querySelector('.agt-b')
  if (!contenu) return
  animer(contenu, [{ opacity: 0.3 }, { opacity: 1 }], { duration: 260 })
  tous(contenu, 'li,p,tbody tr,.agt-card,.agt-doc,.agt-mail,.agt-dia,.agt-go').slice(0, PARTIES_D_UNE_REPONSE)
    .forEach((partie, i) => glisser(partie, 60 + i * 55, -6, 380))
}

/** Les étapes d'une situation de travaux se posent l'une après l'autre : le point, puis son nom. */
function entrerEtapes(carte: HTMLElement, retard: number): void {
  tous(carte, '.am-steps li').forEach((etape, i) => {
    surgir(etape.querySelector('.dot'), retard + 120 + i * 130, 0.3)
    apparaitre(etape.querySelector('.am-s>span:last-child'), retard + 220 + i * 130, 300)
  })
}

/** Les jours d'une carte météo montent l'un après l'autre, l'icône du temps tourne en se posant, puis vient la consigne. */
function entrerPrevisions(carte: HTMLElement, retard: number): void {
  tous(carte, '.mt-day').forEach((jour, i) => {
    animer(jour, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { delay: retard + i * 55, duration: 460 })
    animer(jour.querySelector('.i'), [{ transform: 'scale(.3) rotate(-50deg)' }, { transform: 'none' }], { delay: retard + 140 + i * 55, duration: 620, easing: RESSORT })
  })
  apparaitre(carte.querySelector('.mt-imp'), retard + 380, 400)
}

function entrerIndicateur(carte: HTMLElement, retard: number): void {
  animer(carte, [{ opacity: 0, transform: 'translateY(18px) scale(.985)' }, { opacity: 1, transform: 'none' }], { delay: retard })
  tournerIcone(carte.querySelector('.kpi-ic,:scope>.ic'), retard + 200)
  compter(carte.querySelector('.kpi-v>b,.stat-t .n'), retard + 120, 1000)
  tous(carte, '.kpi-d,.kpi-v>.st').forEach((etiquette) => surgir(etiquette, retard + 520, 0.6))
  tous(carte, REMPLISSAGES).forEach((barre) => remplir(barre, retard + 260))
  jouerEntreesPropres(carte, retard + 260)
}

/** Cartes animées dans une colonne du pipeline ; les suivantes s'affichent avec elle. */
const CARTES_D_UNE_COLONNE = 8

/** Une colonne du pipeline monte, même très haute ; son nombre compte, puis ses cartes arrivent l'une après l'autre. */
function entrerColonne(colonne: HTMLElement, retard: number, arrive: boolean, estVisible: (element: Element) => boolean): void {
  const lever = (element: HTMLElement, delay: number, y: number, duration: number) =>
    animer(element, [{ opacity: 0, transform: `translate(0,${y}px)` }, { opacity: 1, transform: 'none' }], { delay, duration })
  if (arrive) lever(colonne, retard, 18, 640)
  compter(colonne.querySelector('.kcount'), retard + 200, 700)
  tous(colonne, '.pp-c').filter((carte) => estVisible(carte)).slice(0, CARTES_D_UNE_COLONNE)
    .forEach((carte, i) => lever(carte, retard + 160 + i * 60, 16, 520))
}

/** Un bloc de l'écran : indicateur, carte ou groupe simple. `monter` : il arrive avec l'écran, au lieu d'y être déjà posé. */
function entrerBloc(bloc: HTMLElement, retard: number, monter: boolean, zone: Element, estVisible: (element: Element, marge?: number) => boolean): void {
  if (bloc.matches('.kpi,.stat')) { entrerIndicateur(bloc, retard); return }
  if (bloc.matches('.pp-col')) { entrerColonne(bloc, retard, monter, estVisible); return }
  const carte = bloc.matches(CARTES)
  const tresHaut = bloc.offsetHeight > zone.clientHeight * 1.5
  if (monter && carte && !tresHaut) {
    const reduction = bloc.offsetHeight < 420 ? ' scale(.985)' : ''
    animer(bloc, [{ opacity: 0, transform: `translateY(18px)${reduction}` }, { opacity: 1, transform: 'none' }], { delay: retard, duration: 640 })
  } else if (monter && !carte && !bloc.matches(BARRES_D_OUTILS)) {
    apparaitre(bloc, retard, 420)
  }
  const arrive = monter && !tresHaut
  if (carte || bloc.querySelector(LIGNES)) entrerContenu(bloc, retard + (arrive ? 160 : 0), estVisible)
  jouerEntreesPropres(bloc, retard + (arrive ? 260 : 80))
}

/** Blocs d'un écran, groupes ouverts, dans l'ordre du HTML ; l'en-tête a son entrée à lui. */
function blocsDe(vue: HTMLElement): HTMLElement[] {
  const blocs: HTMLElement[] = []
  const ouvrir = (element: Element) => {
    if (element.matches(GROUPES)) Array.from(element.children).forEach(ouvrir)
    else if (element instanceof HTMLElement && !element.matches('.page-head') && estAffiche(element)) blocs.push(element)
  }
  Array.from(vue.children).forEach(ouvrir)
  return blocs
}

/** L'en-tête de l'écran : le titre monte derrière un masque, le reste apparaît. */
export function entrerEnTete(vue: HTMLElement): void {
  const enTete = vue.querySelector('.page-head')
  if (!enTete || mouvementReduit()) return
  const rangee = enTete.querySelector('.h1row')
  const montee = animer(rangee?.querySelector('h1'), [{ transform: 'translateY(110%)' }, { transform: 'none' }], { duration: 700 })
  if (rangee && montee) {
    const retirerLeMasque = () => rangee.classList.remove('ax-clip')
    rangee.classList.add('ax-clip')
    montee.finished.then(retirerLeMasque, retirerLeMasque)
  }
  apparaitre(enTete.querySelector('.crumb'), 0, 360)
  apparaitre(enTete.querySelector('.sub'), 220, 500)
  tous(enTete, '.actions>*').forEach((bouton, i) =>
    animer(bouton, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { delay: 160 + i * 60, duration: 420 }))
}

/**
 * Les blocs de l'écran, du haut à gauche vers le bas à droite. Ceux qui sont sous le bord de l'écran attendent d'y arriver
 * et ne jouent qu'une fois. Rend l'arrêt, pour un écran quitté avant.
 */
export function entrerBlocs(vue: HTMLElement): () => void {
  if (mouvementReduit() || typeof IntersectionObserver !== 'function') return () => {}
  const zoneQuiDefile = vue.closest('.v5-ct')
  const zone = zoneQuiDefile ?? document.documentElement
  const bords = zone.getBoundingClientRect()
  const estVisible = (element: Element, marge = 0) => {
    const r = element.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && r.bottom > bords.top - marge && r.top < bords.bottom + marge
  }

  const places = blocsDe(vue).map((bloc) => ({ bloc, place: bloc.getBoundingClientRect() }))
  const visibles = places.filter(({ bloc }) => estVisible(bloc))
    .sort((a, b) => Math.round((a.place.top - b.place.top) / 24) || a.place.left - b.place.left)
  visibles.forEach(({ bloc }, i) => entrerBloc(bloc, 40 + Math.min(i, 9) * 60, true, zone, estVisible))

  const attendus = places.map(({ bloc }) => bloc).filter((bloc) => !visibles.some((v) => v.bloc === bloc))
  const guetteur = new IntersectionObserver((entrees) => {
    entrees.filter((e) => e.isIntersecting)
      .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
      .forEach(({ target }, i) => {
        guetteur.unobserve(target)
        target.classList.remove('ax-wait')
        if (target instanceof HTMLElement) entrerBloc(target, Math.min(i, 6) * 70, target.matches('.kpi,.stat'), zone, estVisible)
      })
  }, { root: zoneQuiDefile })
  attendus.forEach((bloc) => {
    bloc.classList.add('ax-wait')
    guetteur.observe(bloc)
  })
  return () => {
    guetteur.disconnect()
    attendus.forEach((bloc) => bloc.classList.remove('ax-wait'))
  }
}
