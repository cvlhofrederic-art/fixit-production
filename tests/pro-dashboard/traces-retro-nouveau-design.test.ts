import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Traces du design Rétro dans le nouveau design (17/12/2026) : design-nouveau.css les reprend aux formes et couleurs de
 * la maquette. Ces tests gardent le périmètre, sans mesurer le rendu (le banc navigateur l'a fait) : chaque règle de la
 * section vit sous la racine du nouveau design, les classes posées pour lui ne sont stylées nulle part ailleurs, les
 * variables de couleur ajoutées n'existent qu'en nouveau design (le Rétro lit la valeur de repli, sa couleur d'avant),
 * les émojis mis à part restent neutres en Rétro, et les neutralisations de la feuille Rétro ne valent plus que pour lui.
 */
const racine = process.cwd()
const lire = (chemin: string) => readFileSync(join(racine, chemin), 'utf8').replaceAll('\r\n', '\n')

const feuille = lire('app/(commun)/pro/dashboard/design-nouveau.css')
const debut = feuille.indexOf('/* ═══ Traces du design Rétro (17/12/2026)')
const fin = feuille.indexOf('/* Bulle de Fixy', debut)
const section = feuille.slice(debut, fin)

/** Coupe une liste de sélecteurs aux virgules de premier niveau (pas celles de :is() ou :not()). */
function decouper(liste: string): string[] {
  const morceaux: string[] = []
  let profondeur = 0
  let courant = ''
  for (const c of liste) {
    if (c === '(') profondeur++
    if (c === ')') profondeur--
    if (c === ',' && profondeur === 0) {
      morceaux.push(courant.trim())
      courant = ''
    } else {
      courant += c
    }
  }
  if (courant.trim()) morceaux.push(courant.trim())
  return morceaux
}

/** Règles d'une feuille, commentaires retirés : sélecteurs et corps. */
function regles(css: string): Array<{ selecteurs: string[]; corps: string }> {
  return [...css.replaceAll(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(regle => ({ selecteurs: decouper(regle[1]), corps: regle[2] }))
}

const reglesSection = regles(section)
const selecteurs = reglesSection.flatMap(regle => regle.selecteurs)

/** Corps des règles dont un sélecteur répond au critère (plusieurs règles : corps mis bout à bout). */
function corpsDe(critere: (selecteur: string) => boolean): string {
  return reglesSection.filter(regle => regle.selecteurs.some(critere)).map(regle => regle.corps).join('\n')
}

/** Fichiers du dépôt qui portent l'une des extensions (hors node_modules et builds). */
function fichiers(dossier: string, extensions: string[]): string[] {
  return readdirSync(join(racine, dossier), { withFileTypes: true }).flatMap(entree => {
    const chemin = `${dossier}/${entree.name}`
    if (entree.isDirectory()) return ['node_modules', '.next', '.open-next'].includes(entree.name) ? [] : fichiers(chemin, extensions)
    return extensions.some(extension => entree.name.endsWith(extension)) ? [chemin] : []
  })
}

/** CSS d'un fichier, commentaires retirés : la feuille entière, ou les blocs <style> (styled-jsx compris) d'un composant. */
function cssDe(chemin: string): string {
  const texte = lire(chemin)
  const css = chemin.endsWith('.css') ? texte : [...texte.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(bloc => bloc[1]).join('\n')
  return css.replaceAll(/\/\*[\s\S]*?\*\//g, '')
}

const composants = fichiers('components', ['.tsx']).map(chemin => ({ chemin, texte: lire(chemin) }))

/** Classes que le nouveau design est seul à styler (sans effet en Rétro). */
const CLASSES = [
  'emoji-retro', 'accueil-synthese', 'accueil-jour', 'puces-choix', 'wallet-etiquette', 'meteo-kpi', 'fen-rapide-voile',
  'fen-rapide-titre', 'v7-msg-vide', 'ag-fleche', 'astuce', 'lea-entete', 'lea-question', 'lea-halo', 'devis-total',
  'cpta-vues', 'contas-titre',
  // Seconde passe (17/12/2026) : écrans que le premier inventaire n'avait pas relus.
  'rn-niveau', 'frais-ligne', 'lea-bulle', 'fen-carte', 'fermer-fenetre', 'fen-rapide-pied', 'fen-rapide-bloc', 'ag-alerte',
  'etat-vide', 'etat-vide-ic', 'etat-vide-t', 'carte-tableau', 'bandeau-ecran', 'seg-portee', 'petit-titre', 'parr-legende',
  'aide-texte', 'aide-champ', 'bande-etat', 'bulle-agenda', 'pastille-ronde', 'encadre-doux', 'liste-suggestions',
  'parr-lien', 'pastille-bloc', 'photos-chantier', 'mp-barre', 'ag-agenda', 'canal-contacts', 'canal-pro', 'fixy-fenetre',
  'fixy-entete', 'vide-court', 'tuile-chiffre',
  // Banc du 17/12/2026 : graphique de Statistiques, Mon profil.
  'ch-bar', 'ch-bar-v', 'ch-bar-lb', 'libelle-champ', 'bouton-fichier', 'champ-lien', 'bouton-copier',
  // Relectures du 18/12/2026 : absences du mois et de la semaine de l'agenda, encadré d'impact de la Météo.
  'pastille-mois', 'absence-entete', 'impact-meteo',
  // Étiquettes jaunes (18/12/2026) : bandeau d'en-tête écrit en ligne, effacé sous l'étiquette ; titre des modules ;
  // profil fiscal du BTP (rembourrage écrit en ligne gardé pour le Rétro).
  'carte-entete', 'titre-modules', 'carte-profil-fiscal',
  // Troisième passe (18/12/2026) : états avec données (lignes, détails, fenêtres remplies).
  'agd-ev', 'agd-journee', 'agd-legende', 'agd-mois', 'agd-mois-texte', 'agd-rdv-corps', 'agd-rdv-motif',
  'appro-meilleur', 'bot-action', 'bot-aide', 'chant-adresse', 'chant-docs', 'chant-docs-btn', 'chant-docs-vide',
  'chant-ecart', 'chant-etat', 'chant-pastille', 'chant-statut', 'chant-statut-lu', 'chrono-detail', 'clients-fiche',
  'compta-charge-val', 'compta-lea-aide', 'compta-lea-role', 'compta-tva-solde', 'comptes-aide', 'comptes-avatar',
  'comptes-pastille', 'comptes-restaurer', 'comptes-sous-info', 'cond-apercu', 'conformite-verif', 'cpro-entete',
  'cpro-heure', 'cpro-nom', 'dep-conta', 'dep-liste', 'devart-desc', 'devart-desc-btns', 'devart-etapes',
  'devart-import', 'devart-nom-table', 'devart-pastille', 'devart-photos', 'devart-resultat', 'devart-scanner',
  'devart-table-perso', 'devart-tva-mention', 'devbtp-ajout-table', 'devbtp-alerte', 'devbtp-alerte-jaune',
  'devbtp-bascule', 'devbtp-choix', 'devbtp-detail', 'devbtp-etapes', 'devbtp-liste', 'devbtp-photos', 'devbtp-pied',
  'devbtp-titre-table', 'docs-indice', 'eq-choix-membres', 'eq-decomposition', 'eq-finances', 'eq-inactif',
  'eq-mode-calcul', 'eq-rubrique', 'eq-source', 'eq-sous-info', 'eqj-bloc', 'eqj-jour', 'eqj-note', 'factures-valider',
  'gantt-cadre', 'gantt-col-titre', 'gantt-compteur', 'gantt-etiquette', 'gantt-intitule', 'gantt-mois', 'gantt-pct',
  'gantt-pied', 'gantt-piste', 'gantt-reessayer', 'gantt-sous-info', 'gantt-statut', 'gantt-titre', 'hor-lot',
  'mkt-compteur', 'mkt-date', 'mkt-ecran', 'mkt-ligne', 'mkt-suppr', 'motifs-etape-txt', 'msg-compteur', 'msg-doc-date',
  'msg-doc-libelle', 'msg-heure', 'msg-puce', 'mtc-detail', 'mtc-jour', 'ndf-mois', 'ndf-vignette', 'pcli-clients',
  'pcli-etat', 'pcli-explication', 'pcli-sous-info', 'pipe-total', 'prestbtp-ajout', 'prestbtp-etape', 'profil-logo',
  'profil-suggestions', 'rap-photo-date', 'rap-sugg-tel', 'rent-barre', 'rent-col', 'rent-petit', 'rfq-cadre',
  'rfq-extrait', 'rfq-message', 'rfq-nb', 'rfq-retirer', 'salarie-detail', 'stats-legende', 'stt-cand-info',
  'stt-cand-nom', 'stt-jours', 'stt-offre-ligne', 'stt-proposition', 'stt-sous-ligne', 'tdb-pct', 'tdb-piste',
  // Décisions au mieux (18/12/2026) : points tranchés sur la demande de Frédéric (« fais au mieux »).
  'devart-conformite', 'stt-offre-titre', 'lea-avatar-utilisateur', 'profil-options-auto',
]

/** Variables de couleur ajoutées les 17 et 18/12/2026 : déclarées par le seul bloc .v5-app.dn-app. */
const VARIABLES = [
  '--tv-toggle-off', '--tv-info', '--tv-info-bg', '--tv-warn', '--tv-warn-bg', '--tv-vio', '--tv-vio-bg', '--tv-av-g',
  '--tv-av-b', '--tv-av-o', '--tv-av-y', '--tv-avatar-bg', '--tv-avatar-text', '--tv-warn-ink',
  '--tv-absence-bg',
]

describe('traces du design Rétro, reprises par le nouveau design seulement', () => {
  it('chaque règle de la section est sous la racine du nouveau design (aucune ne vise le Rétro)', () => {
    expect(debut).toBeGreaterThan(-1)
    expect(fin).toBeGreaterThan(debut)
    expect(selecteurs.length).toBeGreaterThan(300)
    // La racine elle-même (police et couleur du texte) ; les notifications (sonner) sont rendues hors de la racine : leur
    // règle exige qu'elle soit à l'écran.
    const horsRacine = selecteurs.filter(s => s !== '#artisan-dashboard-v5.dn-app' && !s.startsWith('.v5-app.dn-app ')
      && !s.startsWith('#artisan-dashboard-v5.dn-app ') && !s.startsWith('body:has(#artisan-dashboard-v5.dn-app) '))
    expect(horsRacine).toEqual([])
  })

  it("les formulaires de devis passent devant le Rétro : règles ancrées sur l'identifiant, !important où il en met", () => {
    // dashboard-v5.css style .devis-create par l'identifiant et souvent en !important ; DevisFactureFormBTP par
    // styled-jsx (classes jsx-…) : une règle de classe seule ne changerait rien.
    const formulaires = selecteurs.filter(s => /\.(devis-create|dvbtp-root)\b/.test(s))
    expect(formulaires.length).toBeGreaterThan(60)
    expect(formulaires.filter(s => !s.startsWith('#artisan-dashboard-v5.dn-app '))).toEqual([])
    const titre = corpsDe(s => s === '#artisan-dashboard-v5.dn-app .devis-create .v22-card-title')
    expect(titre).toContain('font-size: 12px !important')
    expect(titre).toContain('text-transform: uppercase')
    expect(corpsDe(s => s === '#artisan-dashboard-v5.dn-app .dvbtp-root .dv-apercu::before')).toContain('content: none')
  })

  it('les classes posées pour le nouveau design ne sont stylées que par design-nouveau.css', () => {
    const autres = [...fichiers('app', ['.css', '.tsx']), ...fichiers('components', ['.css', '.tsx'])]
      .filter(chemin => !chemin.endsWith('design-nouveau.css'))
      .map(chemin => ({ chemin, css: cssDe(chemin) }))
    for (const classe of CLASSES) {
      const motif = new RegExp(String.raw`\.${classe}(?![\w-])`)
      expect(autres.filter(autre => motif.test(autre.css)).map(autre => autre.chemin), classe).toEqual([])
      expect(selecteurs.some(s => motif.test(s)), `${classe} stylée par la section`).toBe(true)
      const posee = new RegExp(String.raw`className=(?:"[^"]*|\{[^}]*)\b${classe}(?![\w-])`)
      expect(composants.some(composant => posee.test(composant.texte)), `${classe} posée par un composant`).toBe(true)
    }
  })

  it("les variables de couleur ajoutées n'existent qu'en nouveau design, et les écrans gardent leur couleur Rétro en repli", () => {
    const bloc = feuille.slice(feuille.indexOf('.v5-app.dn-app {'), feuille.indexOf('}', feuille.indexOf('.v5-app.dn-app {')))
    const sources = [...fichiers('app', ['.css', '.tsx', '.ts']), ...fichiers('components', ['.css', '.tsx', '.ts']), ...fichiers('lib', ['.css', '.ts', '.tsx'])]
      .map(chemin => ({ chemin, texte: lire(chemin) }))
    for (const variable of VARIABLES) {
      const declaration = new RegExp(String.raw`${variable}\s*:`)
      expect(bloc, variable).toMatch(declaration)
      expect(sources.filter(source => declaration.test(source.texte)).map(source => source.chemin), variable)
        .toEqual(['app/(commun)/pro/dashboard/design-nouveau.css'])
    }
    // Un var(--tv-…) de ces variables sans valeur de repli laisserait le Rétro sans couleur.
    const sansRepli = /var\(--tv-(?:info|warn|vio|av-[gboy]|avatar-(?:bg|text)|toggle-off)(?:-bg)?\)/
    expect(composants.filter(composant => sansRepli.test(composant.texte)).map(composant => composant.chemin)).toEqual([])
    expect(lire('components/dashboard/ChantiersBTPV2.tsx')).toContain("if (pct >= 70) return 'var(--tv-av-g, #66BB6A)'")
    expect(lire('components/dashboard/MessagerieArtisan.tsx')).toContain('background: `var(--tv-avatar-bg, ${avatarCol.bg})`')
    expect(corpsDe(s => s === '#artisan-dashboard-v5.dn-app .v22-toggle-off')).toContain('var(--tv-toggle-off)')
  })

  it('la feuille Rétro ne neutralise plus les arrondis et le jaune du nouveau design', () => {
    const surcharges = lire('app/(commun)/pro/dashboard/dashboard-v5-overrides.css')
    for (const attribut of ['border-radius: 10px', 'background: var(--v22-yellow)', 'border-radius: 12px', 'border-radius: 16px', 'border-radius: 8px']) {
      expect(surcharges, attribut).toContain(`#artisan-dashboard-v5:where(:not(.dn-app)) [style*="${attribut}"]`)
      expect(surcharges, attribut).not.toContain(`#artisan-dashboard-v5 [style*="${attribut}"]`)
    }
    expect(surcharges).toContain('#artisan-dashboard-v5:where(:not(.dn-app)) .rounded-xl { border-radius: 6px; }')
    expect(surcharges).toContain('#artisan-dashboard-v5:where(:not(.dn-app)) .rounded-lg { border-radius: 6px; }')
  })

  it("encadré TVA : l'émoji de tête de chaque titre est séparé, et le nouveau design le masque", () => {
    // ComptabiliteSection coupe le titre après son premier mot quand il commence par un symbole (U+2190 et au-delà) :
    // tous les titres de lib/tva-thresholds.ts, ceux des sociétés (pays et langue) et ceux d'un artisan qui facture la TVA
    // doivent commencer par « émoji + espace ».
    const titres = [...lire('lib/tva-thresholds.ts').matchAll(/title: \{ fr: [`']([^`']+)[`'], pt: [`']([^`']+)[`'] \}/g)]
      .flatMap(titre => [titre[1], titre[2]])
    const comptabilite = lire('components/dashboard/ComptabiliteSection.tsx')
    expect(comptabilite).toContain('assujettiALaTva(textesFiscaux.assujetti, ')
    expect(comptabilite).toContain('assujettiALaTva(tvaDeLArtisan.titre, ')
    expect(comptabilite).toContain('title: { fr: titre, pt: titre }')
    const textes = lire('components/dashboard/comptabilite-textes-fiscaux.ts')
    const societe = [...textes.matchAll(/assujetti: '([^']+)'/g)].map(titre => titre[1])
    expect(societe).toHaveLength(4)
    const artisan = [...textes.slice(textes.indexOf('TVA_DE_L_ARTISAN')).matchAll(/titre: '(\S+ [^']*(?:TVA|IVA)[^']*)'/g)].map(titre => titre[1]).slice(0, 2)
    expect(artisan).toHaveLength(2)
    titres.push(...societe, ...artisan)
    expect(titres).toHaveLength(22)
    for (const titre of titres) {
      // Tête du titre : un émoji (éventuellement suivi du sélecteur de variante U+FE0F), aucune lettre.
      const tete = [...titre.slice(0, titre.indexOf(' '))]
      expect(tete.length, titre).toBeGreaterThan(0)
      expect(tete.every(caractere => caractere.codePointAt(0)! >= 0x2190), titre).toBe(true)
    }
    expect(comptabilite).toContain('{finEmojiTva > 0 && <span className="emoji-retro emoji-titre">{titreTva.slice(0, finEmojiTva)}</span>}{titreTva.slice(finEmojiTva)}')
    expect(corpsDe(s => s === '.v5-app.dn-app .emoji-retro')).toContain('display: none')
  })

  it('en Rétro, un émoji mis à part se lit et se place comme avant (.emoji-titre)', () => {
    // Sans cette règle, l'élément prend la hauteur de ligne des span (globals.css) et devient un élément de plus dans
    // les titres en flex : 1 à 3 px de décalage, mesurés au banc.
    const regle = regles(lire('app/(commun)/pro/dashboard/dashboard-v5-overrides.css')).filter(r => r.selecteurs.includes('.emoji-titre'))
    expect(regle).toHaveLength(1)
    // Une seule classe de spécificité : la règle du nouveau design (.v5-app.dn-app .emoji-retro) passe devant.
    expect(regle[0].selecteurs).toEqual(['.emoji-titre'])
    expect(regle[0].corps).toContain('display: contents')
    expect(regle[0].corps).toContain('line-height: inherit')
    // Chaque émoji enveloppé pour le nouveau design porte les deux classes. Les trois éléments qui existaient déjà
    // (tuiles et encadré de Comptabilité, icône des horaires) n'ont que emoji-retro : leur rendu Rétro reste le leur.
    expect(composants.filter(c => c.texte.includes('<span className="emoji-retro">')).map(c => c.chemin)).toEqual([])
    const titres = composants.reduce((n, c) => n + c.texte.split('<span className="emoji-retro emoji-titre">').length - 1, 0)
    expect(titres).toBeGreaterThanOrEqual(38)
  })

  it('les reprises de la relecture tiennent (interrupteur, total, flèches, notifications, tuiles, accueil)', () => {
    // Interrupteur « vente hors établissement » : orange en Rétro, vert allumé comme les autres en nouveau design.
    expect(corpsDe(s => s === '#artisan-dashboard-v5.dn-app .v22-toggle-on-orange')).toContain('var(--tv-toggle-on)')
    // Bande du total : la règle des lignes du formulaire (13 px, plus précise) l'épargne.
    expect(selecteurs).toContain('#artisan-dashboard-v5.dn-app .devis-create .v22-card-body > div[style*="justify-content: space-between"]:not(.devis-total)')
    expect(corpsDe(s => s === '#artisan-dashboard-v5.dn-app .devis-create .devis-total')).toContain('font-size: 14px !important')
    // Flèches des agendas : sans l'écart de .v5-btn, le chevron est centré.
    expect(corpsDe(s => s === '.v5-app.dn-app .ag-fleche')).toContain('gap: 0')
    // Bouton d'action des notifications : jaune sur le bandeau noir.
    expect(corpsDe(s => s.endsWith('[data-styled="true"] [data-button]'))).toContain('background: #FFD200')
    // Focus clavier des notifications : la règle du bandeau remplace l'anneau de sonner, d'où un contour à la place.
    expect(corpsDe(s => s.endsWith('[data-styled="true"]:focus-visible'))).toContain('outline: 2px solid #0D0D0D')
    expect(corpsDe(s => s.endsWith(':is([data-button], [data-close-button]):focus-visible'))).toContain('outline: 2px solid #FFD200')
    // Interrupteur sur écran tactile : 46 x 26 malgré la règle des 44 px de globals.css (sinon un disque).
    expect(section).toContain('@media (pointer: coarse) {\n  #artisan-dashboard-v5.dn-app .v22-toggle { min-height: 0; min-width: 0; }\n}')
    // Croix des notifications sur écran tactile : 28 px au lieu d'un disque de 44 px qui mordait sur le titre.
    expect(section).toContain('@media (pointer: coarse) {\n  body:has(#artisan-dashboard-v5.dn-app) [data-sonner-toaster] [data-sonner-toast][data-styled="true"] [data-close-button] { width: 28px; height: 28px; min-height: 0; min-width: 0; }\n}')
    // Bordure gauche en ligne : React l'écrit border-left dans l'attribut style, jamais borderLeft.
    expect(selecteurs.filter(s => s.includes('[style*="borderLeft"]'))).toEqual([])
    expect(selecteurs).toContain('#artisan-dashboard-v5.dn-app .v22-stat[style*="border-left"]')
    // Accueil : la valeur se réduit dans une carte étroite au lieu de se couper (numéro de devis sur une tablette).
    expect(corpsDe(s => s === '#artisan-dashboard-v5.dn-app .accueil-synthese > .v5-card')).toContain('container-type: inline-size')
    expect(corpsDe(s => s === '#artisan-dashboard-v5.dn-app .accueil-synthese > .v5-card > div:nth-child(2)')).toContain('font-size: min(32px, 11.5cqi) !important')
  })

  it('seconde passe : couleurs des écrans en repli Rétro, règles reprises (fenêtres, états vides, frais, Fixy, agents IA)', () => {
    // Toute couleur --tv-… lue par le code garde sa valeur Rétro en repli, et aucune de ces variables n'est déclarée
    // ailleurs que dans design-nouveau.css : le Rétro lit toujours le repli.
    const code = [...fichiers('app', ['.tsx', '.ts']), ...fichiers('components', ['.tsx', '.ts']), ...fichiers('lib', ['.ts', '.tsx'])]
      .map(chemin => ({ chemin, texte: lire(chemin) }))
    expect(code.filter(c => /var\(--tv-[a-z-]+\)/.test(c.texte)).map(c => c.chemin)).toEqual([])
    const feuilles = [...fichiers('app', ['.css']), ...fichiers('components', ['.css'])]
      .filter(chemin => !chemin.endsWith('design-nouveau.css'))
      .map(chemin => ({ chemin, texte: lire(chemin) }))
    expect([...code, ...feuilles].filter(c => /['"`]?--tv-[a-z-]+['"`]?\s*:/.test(c.texte)).map(c => c.chemin)).toEqual([])
    // Dans design-nouveau.css, seul le bloc .v5-app.dn-app en déclare (une règle sous .v5-app seul vaudrait en Rétro) ; le
    // code n'en pose aucune (setProperty, clé calculée) ; les feuilles Rétro qui en lisent gardent un repli.
    expect(regles(feuille).filter(r => /--tv-[a-z-]+\s*:/.test(r.corps)).map(r => r.selecteurs.join(', '))).toEqual(['.v5-app.dn-app'])
    expect(code.filter(c => /['"`]--tv-/.test(c.texte)).map(c => c.chemin)).toEqual([])
    expect(feuilles.filter(c => /var\(--tv-[a-z-]+\)/.test(c.texte)).map(c => c.chemin)).toEqual([])
    // Rentabilité : l'état du bloc (ok, moyen, risque) vient du statut, aux couleurs de la maquette.
    expect(lire('components/dashboard/RentabiliteChantierSection.tsx')).toContain('rn-niveau ${NIVEAU_RN[res.statut]}')
    for (const niveau of ['ok', 'moyen', 'risque']) expect(selecteurs).toContain(`#artisan-dashboard-v5.dn-app .rn-niveau.${niveau}`)
    // Titres des fenêtres en 800 ; bordures gauches écrites en ligne retirées des cartes et des tuiles.
    expect(corpsDe(s => s === '#artisan-dashboard-v5.dn-app .fen-rapide-titre')).toContain('font-weight: 800 !important')
    expect(selecteurs).toContain('#artisan-dashboard-v5.dn-app .v5-card[style*="border-left"]')
    expect(selecteurs).toContain('#artisan-dashboard-v5.dn-app .v5-kpi[style*="border-left"]')
    // États vides : texte des enfants (span compris), sauf une alerte ou une carte posée dedans.
    expect(selecteurs).toContain('#artisan-dashboard-v5.dn-app .etat-vide > :is(p, div, span):not(.etat-vide-ic, .etat-vide-t, .v5-al, .v5-card)')
    // Lignes de frais : fond et filet écrits en ligne, d'où !important.
    expect(corpsDe(s => s === '#artisan-dashboard-v5.dn-app .frais-ligne')).toContain('background: #FAFAF7 !important')
    // Fixy : règle ancrée sur l'identifiant, sinon le gris commun aux deux designs (#artisan-dashboard-v5 .border-gray-200)
    // garde la bordure.
    expect(corpsDe(s => s === '#artisan-dashboard-v5.dn-app .fixy-fenetre')).toContain('border-color: var(--dn-line)')
    // Agents IA du BTP : les variables de la page du syndic prennent les couleurs de la maquette.
    expect(corpsDe(s => s === '.v5-app.dn-app [data-agent-btp]')).toContain('--v54-gold-700: var(--dn-yellow)')
    // Accueil : les six petits états vides des cartes.
    expect(lire('components/dashboard/HomeSection.tsx').split('className="vide-court"')).toHaveLength(7)
  })

  it("aucune classe de ce lot sur une ligne cliquable sans clavier (règle S1082 de Sonar)", () => {
    // Modifier une telle ligne ferait passer son alerte dans le code nouveau : la classe va sur un parent (grille de
    // l'accueil, voile des fenêtres) et la ligne cliquable reste celle d'origine.
    const cliquable = /<(?:div|span|li|td|tr|p|img)\b[^>]*\bonClick=/
    const fautives = composants.flatMap(({ chemin, texte }) => texte.split('\n')
      .filter(ligne => cliquable.test(ligne) && !/onKey(?:Down|Up|Press)=/.test(ligne))
      .filter(ligne => CLASSES.some(classe => new RegExp(String.raw`\b${classe}(?![\w-])`).test(ligne)))
      .map(ligne => `${chemin} : ${ligne.trim().slice(0, 90)}`))
    expect(fautives).toEqual([])
  })

  it('aucun sélecteur en double dans design-nouveau.css, hors @media (règle S4666 de Sonar)', () => {
    const horsAtRegles = feuille.replaceAll(/\/\*[\s\S]*?\*\//g, '')
      .replaceAll(/@(?:media|supports)[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '')
      .replaceAll(/@font-face\s*\{[^{}]*\}/g, '')
    const listes = regles(horsAtRegles).map(regle => regle.selecteurs.map(s => s.replaceAll(/\s+/g, ' ')).sort().join(', '))
    expect(listes.length).toBeGreaterThan(700)
    expect(listes.filter((liste, i) => listes.indexOf(liste) !== i)).toEqual([])
  })

  it("étiquettes jaunes des titres de carte et logo d'un seul tenant (18/12/2026)", () => {
    const toutes = regles(feuille)
    const corps = (selecteur: string) => toutes.filter(r => r.selecteurs.includes(selecteur)).map(r => r.corps).join('\n')
    // Logo : « FIX » (balise b) reste dans la police du logo. Sans cela, la police du texte, posée en !important sur
    // tout élément du nouveau design, le remplaçait et le navigateur le penchait lui-même.
    expect(corps('.dn-app .dn-logo b')).toContain('font-family: var(--dn-display) !important')
    // Étiquette : jaune, en capitales, collée au coin de la carte, et seulement sous la racine du nouveau design.
    const etiquette = toutes.find(r => r.selecteurs.includes('#artisan-dashboard-v5.dn-app .dvbtp-root .dv-section > .dv-section-t:first-child') && r.corps.includes('background'))
    expect(etiquette?.corps).toContain('background: var(--dn-yellow) !important')
    expect(etiquette?.corps).toContain('text-transform: uppercase !important')
    expect(etiquette?.corps).toContain('border-radius: var(--dn-r) 0 12px 0')
    expect(etiquette?.selecteurs.every(s => s.startsWith('#artisan-dashboard-v5.dn-app '))).toBe(true)
    // Carte de module (22 px) : l'étiquette annule le rembourrage ; une carte à rembourrage écrit en ligne n'en a pas.
    expect(etiquette?.selecteurs.every(s => !s.includes(':where(') || s.includes(':not([style*="padding"])'))).toBe(true)
    // Ni carte vide, ni fenêtre (son titre reste celui de la fenêtre), ni plages d'intervention (rembourrage propre).
    expect(etiquette?.selecteurs.filter(s => s.includes(':where(')).every(s => s.includes(':not(.etat-vide):not(.fen-carte):not(.h-card)'))).toBe(true)
    // Bandeau d'en-tête écrit en ligne (.carte-entete) et résumés de Contas (10 px 14 px) : l'étiquette rejoint le coin.
    expect(etiquette?.selecteurs).toContain('#artisan-dashboard-v5.dn-app .v5-card > .carte-entete:first-child > .v5-st:first-child')
    expect(etiquette?.selecteurs).toContain('#artisan-dashboard-v5.dn-app .v5-card[style*="padding: 10px 14px"] > .v5-st:first-child')
    expect(corps('#artisan-dashboard-v5.dn-app .v5-card > .carte-entete:first-child')).toContain('border-bottom: 0 !important')
    expect(corps('#artisan-dashboard-v5.dn-app .v5-card[style*="padding: 10px 14px"] > .v5-st:first-child')).toContain('margin: -10px 0 10px -14px !important')
    // Cartes à rembourrage ou bandeau propres : Horaires (BTP et artisan), graphique du CA, modules, parrainage, Bourse
    // aux marchés (v22).
    for (const selecteur of [
      '.v5-card.h-card > .h-card-h:first-child > .v5-st:first-child', '.h2-card > .h2-sec > .h2-sec-l:first-child > .h2-sec-t',
      '.cpta-chart-card > .cpta-chart-title:first-child',
      '.v5-card .titre-modules', '.v5-card > .parr-legende:first-child',
      '.v22-card:not(.devis-create .v22-card) > .v22-card-head:first-child > .v22-card-title:first-child',
    ]) expect(etiquette?.selecteurs, selecteur).toContain(`#artisan-dashboard-v5.dn-app ${selecteur}`)
    // Contenu sous un bandeau effacé : sans rembourrage propre, à 22 px du bord comme dans les autres cartes.
    expect(corps('#artisan-dashboard-v5.dn-app .v5-card:not(.carte-tableau) > .carte-entete:first-child + [style*="padding"]')).toContain('padding: 0 !important')
    // Horaires de l'artisan : la rangée du titre passe en tête de la carte, au-dessus de l'astuce, seulement avec :has()
    // (sans lui, elle recouvrirait l'astuce) ; le recul est porté par le bloc du titre, sinon l'étiquette passe à la ligne.
    expect(corps('#artisan-dashboard-v5.dn-app .h2-card:has(> .h2-sec) > .h2-sec')).toContain('order: -1')
    expect(toutes.filter(r => r.selecteurs.some(s => s.includes('.h2-card > .h2-sec')) && /\border\s*:|\bmargin/.test(r.corps)).map(r => r.selecteurs.join(', '))).toEqual([])
    expect(corps('#artisan-dashboard-v5.dn-app .h2-card:has(> .h2-sec) > .h2-sec > .h2-sec-l:first-child')).toContain('margin-left: -22px')
    // Bandeaux effacés et rangée des Modules : les actions passent à la ligne plutôt que de déborder.
    expect(corps('#artisan-dashboard-v5.dn-app .v5-card > .carte-entete:first-child')).toContain('flex-wrap: wrap')
    expect(corps('#artisan-dashboard-v5.dn-app .v5-card > .carte-entete:first-child')).toContain('column-gap: 8px')
    expect(corps('#artisan-dashboard-v5.dn-app .v5-card > div:first-child:has(> div:first-child > .titre-modules:first-child)')).toContain('flex-wrap: wrap')
    // Rembourrage écrit en rem (Modules, parrainage) : le recul aussi, pour rester au coin avec une police agrandie.
    expect(corps('#artisan-dashboard-v5.dn-app .v5-card .titre-modules')).toContain('-1.25rem')
    expect(corps('#artisan-dashboard-v5.dn-app .v5-card > .parr-legende:first-child')).toContain('-1.25rem')
    // Bourse : compteur dans sa casse ; corps sans rembourrage décollé de l'étiquette.
    const v22 = '#artisan-dashboard-v5.dn-app .v22-card:not(.devis-create .v22-card) > .v22-card-head:first-child'
    expect(corps(v22 + ' > .v22-card-title:first-child > span[style*="background"]')).toContain('text-transform: none')
    expect(corps(v22 + ':has(> .v22-card-title:first-child) + [style*="padding: 0px"]')).toContain('margin-top: 10px')
    // Profil fiscal du BTP : son rembourrage écrit en ligne reste (Rétro identique), l'étiquette se cale dessus.
    expect(etiquette?.selecteurs).toContain('#artisan-dashboard-v5.dn-app .v5-card.carte-profil-fiscal > .v5-st:first-child')
    expect(lire('components/dashboard/ComptaBTPSection.tsx')).toContain('<div className={isV5 ? "v5-card carte-profil-fiscal" : "v22-card"} style={{ padding: 20 }}>')
    // Lien logé dans un titre (« Voir tout → » de l'accueil) : hors de l'étiquette, en haut à droite de la carte.
    const action = toutes.find(r => r.selecteurs.some(s => s.endsWith('> .v5-st:first-child[style*="flex"] > [style*="margin-left: auto"]')))
    expect(action?.corps).toContain('position: absolute')
    // Mon profil : la carte perd le rembourrage de 22 px des cartes du nouveau design, son en-tête s'efface.
    expect(corps('.v5-app.dn-app .set-layout .v5-card')).toContain('padding: 0')
    expect(corps('.v5-app.dn-app .set-layout .v5-card > div:first-child')).toContain('padding: 0')
  })
})
