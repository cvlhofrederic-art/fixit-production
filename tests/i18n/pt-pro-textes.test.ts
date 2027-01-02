// tests/i18n/pt-pro-textes.test.ts
//
// Garde du portugais du tableau de bord pro (/pt/pro/dashboard), après le rapport i18n PT-PT de Frédéric du 17/11/2026.
// On relève, dans les fichiers du tableau de bord, les textes de la branche portugaise (`isPt ? '…' : …`,
// `locale === 'pt' ? '…'`, `pt: '…'`, `labelPt: '…'`) et les valeurs `proDash.*` de locales/pt.json, et on refuse :
// - une espace avant « : », « ; », « ? », « ! » (typographie française) ;
// - un tiret cadratin ou demi-cadratin dans une phrase (seul « — » isolé, valeur vide, est admis) ;
// - un brésilianisme courant ;
// - un sigle ou un mot français (BTP, DC4, DPGF, DCE, SIRET, URSSAF, Kbis, TVA, HT, TTC, RDV, « devis », « chantier »…).
// Un texte qui doit rester tel quel s'ajoute à EXCEPTIONS avec sa raison.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const RACINE = resolve(__dirname, '../..')

const CIBLES = [
  'components/dashboard',
  'components/marches',
  'components/chat/AiChatBot.tsx',
  'components/common/ReceiptScanner.tsx',
  'hooks/useModulesConfig.ts',
  'hooks/useModuleCategories.ts',
  'hooks/useNotifications.ts',
  'hooks/useDashboardMessaging.ts',
  'lib/permissions.ts',
  'lib/wallet-conformite-pt.ts',
  'lib/fiscalite-pt.ts',
  'lib/tva-thresholds.ts',
  'lib/rapport-pdf.ts',
  'lib/chat-parsers.ts',
  // Types de client de la base clients (24/12/2026), sortis de components/dashboard/ClientsSection.tsx.
  'lib/base-clients.ts',
  'lib/btp/accueil.ts',
  'lib/btp/fiche-chantier.ts',
  // Prestations du BTP (24/12/2026) : lots, unités et messages sortis de components/dashboard/PrestationsBTPSection.tsx.
  'lib/btp/prestations.ts',
  'hooks/dashboard/usePrestationsBtp.ts',
  // Écran Obras (26/12/2026) : messages, statuts et libellés sortis de components/dashboard/ChantiersBTPV2.tsx et de ses éditeurs.
  'lib/btp/saisie-depense-obra.ts',
  'lib/btp/import-devis-chantier.ts',
  'lib/btp/documents-chantier.ts',
  'lib/btp/liste-chantiers.ts',
  'lib/btp/journee-equipe.ts',
  'hooks/dashboard/useDocumentsEtEmployes.ts',
  'hooks/dashboard/useFicheChantier.ts',
  'lib/btp/pointage-regles.ts',
  // Écran Contabilidade (26/12/2026) : fichier de l'IVA et messages de Léa sortis de components/dashboard/ComptabiliteSection.tsx.
  'hooks/dashboard/useComptabilite.ts',
  'hooks/dashboard/useAgentComptable.ts',
  // Écran Subempreitadas (26/12/2026) : textes sortis de components/dashboard/btp/SousTraitanceDC4Section.tsx.
  'lib/btp/reponse-appel-offres.ts',
  'lib/btp/analyse-dce.ts',
  'lib/btp/resultat-dce.ts',
  // Écran Orçamentos de fornecedores (26/12/2026) : unités et catégories sorties de components/dashboard/RFQSection.tsx.
  'lib/btp/demandes-de-prix.ts',
  // Documents d'obra pour l'équipe (18/12/2026) : libellés des catégories, vus sur le site et dans l'appli Vitfix Equipa.
  'lib/btp/documents-obra.ts',
  // Appli Vitfix Equipa (fiche Obra, version 1.1) : ses textes et ses messages d'échec, vus par les salariés.
  'apps/equipe/src/textes.ts',
  'apps/equipe/src/erreurs.ts',
  'app/(commun)/pro/dashboard/page.tsx',
  // Conditions d'intervention (délai de visite, début des travaux) : textes PT vus par le client et par le pro.
  'lib/conditions-intervention.ts',
  'components/common/ConditionsInterventionAffichage.tsx',
  // Messages d'échec des écrans BTP (19/12/2026) : refus de /api/btp et messages du hook des données BTP.
  'lib/btp/erreurs-base-btp.ts',
  'lib/hooks/use-btp-data.ts',
  'app/api/btp/route.ts',
  // Avertissements de liste incomplète et échecs d'enregistrement des documents d'une société (27/12/2026).
  'lib/btp/plafonds-lecture.ts',
  'lib/document-sync.ts',
  'lib/documents/messages-refus.ts',
]

// Hors sujet ou sujets exclus par Frédéric (devis, factures, PDF) : relus à part.
const IGNORES = [
  /components\/dashboard\/documents\//,
  /components\/dashboard\/DevisSection\.tsx$/,
  /components\/dashboard\/FacturesSection\.tsx$/,
  /components\/dashboard\/btp\/RentabiliteDevisModal\.tsx$/,
  /components\/dashboard\/(ConciergerieSections|GestionnaireSections)\.tsx$/,
  /components\/dashboard\/DeclarationSocialeSection\.tsx$/, // plus importé nulle part
]

// Textes portugais admis malgré une règle, avec la raison.
const EXCEPTIONS: ReadonlyArray<{ fichier: RegExp; texte: RegExp; raison: string }> = [
  // Société française dont l'écran est en portugais (24/12/2026) : ces noms officiels n'ont pas d'équivalent portugais.
  { fichier: /btp\/SousTraitanceDC4Section\.tsx$/, texte: /^DC4( gerados)?$/, raison: 'formulaire français de sous-traitance' },
  { fichier: /ajuda\/questions\.ts$/, texte: /(?:^Como preencher um formulário DC4\?|com os elementos do DC4, para assinar\.)$/, raison: 'formulaire français de sous-traitance' },
  { fichier: /comptabilite-textes-fiscaux\.ts$/, texte: /^URSSAF est\. \(/, raison: 'organisme français des cotisations' },
  { fichier: /contas\/textes\.ts$/, texte: /^Sem fatura em nome da empresa, a TVA não se recupera/, raison: 'taxe française' },
  { fichier: /contas\/textes\.ts$/, texte: /^Esta conta não tem comprovativo: .* a URSSAF pode sujeitar/, raison: 'organisme français des cotisations' },
  { fichier: /reglages-textes-legaux\.ts$/, texte: /^Informações legais \(Kbis\)$/, raison: 'extrait français du registre du commerce' },
]

const DEFAUTS: ReadonlyArray<[string, RegExp]> = [
  ['espace avant ponctuation', /\S[ \u00a0\u202f]+[:;!?](?=\s|$)/],
  ['tiret long dans une phrase', /\S\s*[—–]\s*\S|[—–]\s*\S|\S\s*[—–]/],
  // Bornes de mot Unicode (\b ne connaît que l'ASCII : « você », « dossiê » lui échappaient) ; majuscules comprises.
  ['brésilianisme', /(?<![\p{L}\p{N}_])(você|vocês|arquivo|celular|tela|usuário|usuários|equipe|registro|contato|salvar|baixar|cadastr\p{L}*|planilha|gerenciar|gerenciamento|aplicativo|excluir|deletar|econômic\p{L}*|dossiê)(?![\p{L}\p{N}_])|(^|[^Oo] )Meu perfil/iu],
  ['français', /\b(BTP|DC4|DPGF|DCE|SIRET|SIREN|URSSAF|Kbis|TVA|TTC|RDV|devis|chantier|chantiers|facture|votre|vos|Nouveau|Nouvelle|Aucun|Aucune|Chargement|Ajouter|Supprimer|Enregistrer|Télécharger|Créer|Rechercher)\b|\bHT\b/],
]

function fichiersCibles(): string[] {
  const liste: string[] = []
  const parcourir = (chemin: string) => {
    const absolu = join(RACINE, chemin)
    if (statSync(absolu).isDirectory()) {
      for (const nom of readdirSync(absolu)) parcourir(join(chemin, nom))
      return
    }
    const rel = relative(RACINE, absolu).split('\\').join('/')
    if (!/\.(tsx?|ts)$/.test(rel) || /\.test\./.test(rel)) return
    if (IGNORES.some(motif => motif.test(rel))) return
    liste.push(rel)
  }
  CIBLES.forEach(parcourir)
  return liste
}

// Retire les expressions `${…}` d'un gabarit (ternaires imbriqués, appels) : seul le texte fixe est contrôlé.
function texteFixe(gabarit: string): string {
  let sortie = ''
  let profondeur = 0
  for (let i = 0; i < gabarit.length; i++) {
    if (profondeur === 0 && gabarit[i] === '$' && gabarit[i + 1] === '{') { profondeur = 1; i++; sortie += '\u0000'; continue }
    if (profondeur > 0) {
      if (gabarit[i] === '{') profondeur++
      else if (gabarit[i] === '}') profondeur--
      continue
    }
    sortie += gabarit[i]
  }
  return sortie
}

const LITTERAL = String.raw`'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|` + '`(?:[^`\\\\]|\\\\.)*`'
const LITTERAL_G = new RegExp(LITTERAL, 'g')
// Condition « portugais » d'un ternaire : isPt, l'alias `pt` (AiChatBot), locale === 'pt'…
const CONDITION_PT = String.raw`(?:isPt|_isPt|estPt|(?<![\w.$])pt|locale\s*===\s*'pt'|lang(?:ue)?\s*===\s*'pt')\s*\?(?!\?)\s*`
const MOTIFS_PT = [
  // isPt ? 'texte'
  new RegExp(CONDITION_PT + '(' + LITTERAL + ')', 'g'),
  // pt: 'texte', labelPt: 'texte', titrePt: 'texte'…
  new RegExp(String.raw`(?<![\w.$])(?:pt|[a-z]\w*Pt)\s*:\s*(` + LITTERAL + ')', 'g'),
]
// isPt ? ( … ) : ternaire imbriqué (« isPt ? (isBtp ? '…' : '…') ») ; isPt ? <>…</> : fragment JSX.
const GROUPE_PT = new RegExp(CONDITION_PT + '(?=[(<])', 'g')
// Ligne précédente (fin d'espaces retirée) terminée par la condition : le ternaire continue sur cette ligne.
const FIN_CONDITION_PT = /(?:isPt|(?<![\w.$])pt|=== 'pt')\)?$/
// Tables portugaises sur plusieurs lignes : `const X_PT = { … }` ou `[ … ]`, `pt: { … }` ou `[ … ]`.
const DEBUT_TABLE_PT = /(?:\bconst\s+[A-Z0-9_]+_PT\b[^=]*=|(?<![\w.$])pt\s*:)\s*([{[])/

interface Releve { fichier: string; ligne: number; defaut: string; texte: string }

/** La ligne sans son commentaire de fin (« // … » hors d'une chaîne). */
function sansCommentaire(ligne: string): string {
  let i = ligne.indexOf('//')
  while (i >= 0) {
    const avant = ligne.slice(0, i)
    const pair = (c: string) => avant.split(c).length % 2 === 1
    if (pair("'") && pair('"') && pair('`') && !avant.endsWith(':')) return avant
    i = ligne.indexOf('//', i + 2)
  }
  return ligne
}

/** Ce qui suit `debut` : groupe entre parenthèses (équilibré sur la ligne) ou fragment JSX jusqu'à sa fermeture. */
function groupe(ligne: string, debut: number): { litteraux: string[]; texteJsx: string } {
  if (ligne[debut] === '(') {
    let profondeur = 0
    let fin = ligne.length
    for (let i = debut; i < ligne.length; i++) {
      if (ligne[i] === '(') profondeur++
      else if (ligne[i] === ')' && --profondeur === 0) { fin = i; break }
    }
    // Les opérandes d'une comparaison (« d.docType === 'devis' ») sont des valeurs, pas du texte affiché.
    const dedans = ligne.slice(debut + 1, fin)
    const litteraux = [...dedans.matchAll(LITTERAL_G)]
      .filter(m => !/[=!]==?$/.test(dedans.slice(0, m.index).trimEnd()) && !/^[=!]==?/.test(dedans.slice((m.index ?? 0) + m[0].length).trimStart()))
      .map(m => m[0])
    return { litteraux, texteJsx: '' }
  }
  const balise = /^<([\w.]*)/.exec(ligne.slice(debut))?.[1] ?? ''
  const fermeture = balise ? `</${balise}>` : '</>'
  const finFragment = ligne.indexOf(fermeture, debut)
  const fragment = ligne.slice(debut, finFragment < 0 ? ligne.length : finFragment + fermeture.length)
  // Texte du fragment : expressions {…} et balises retirées ; les littéraux des expressions ({'>'}) sont examinés aussi.
  const litteraux = [...fragment.matchAll(/\{([^{}]*)\}/g)].flatMap(m => m[1].match(LITTERAL_G) ?? [])
  const texteJsx = fragment.replace(/\{[^{}]*\}/g, ' ').replace(/<[^>]*>/g, ' ')
  return { litteraux, texteJsx }
}

function relever(fichier: string): Releve[] {
  const lignes = readFileSync(join(RACINE, fichier), 'utf8').split(/\r?\n/)
  const releves: Releve[] = []
  const examinerTexte = (texte: string, ligne: number) => {
    for (const [defaut, motif] of DEFAUTS) {
      if (!motif.test(texte)) continue
      if (EXCEPTIONS.some(e => e.fichier.test(fichier) && e.texte.test(texte))) continue
      releves.push({ fichier, ligne, defaut, texte: texte.trim().slice(0, 120) })
    }
  }
  const examiner = (litteral: string, ligne: number) => {
    const brut = litteral.slice(1, -1)
    examinerTexte(litteral.startsWith('`') ? texteFixe(brut) : brut, ligne)
  }
  const examinerLigne = (ligne: string, numero: number) => {
    for (const motif of MOTIFS_PT) {
      for (const trouve of ligne.matchAll(motif)) examiner(trouve[1], numero)
    }
    for (const trouve of ligne.matchAll(GROUPE_PT)) {
      const { litteraux, texteJsx } = groupe(ligne, (trouve.index ?? 0) + trouve[0].length)
      litteraux.forEach(l => examiner(l, numero))
      if (texteJsx.trim()) examinerTexte(texteJsx, numero)
    }
  }

  let profondeurTable = 0
  lignes.forEach((brute, i) => {
    const debut = brute.trim()
    if (debut.startsWith('//') || debut.startsWith('*') || debut.startsWith('/*')) return
    const ligne = sansCommentaire(brute)

    // Dans une table portugaise : chaque valeur (un littéral qui n'est pas une clé « '…': ») est du texte portugais.
    const table = profondeurTable === 0 ? DEBUT_TABLE_PT.exec(ligne) : null
    if (profondeurTable > 0 || table) {
      const contenu = table ? ligne.slice((table.index ?? 0) + table[0].length - 1) : ligne
      for (const m of contenu.matchAll(LITTERAL_G)) {
        const apres = contenu.slice((m.index ?? 0) + m[0].length)
        if (!/^\s*:/.test(apres)) examiner(m[0], i + 1)
      }
      const sansTextes = contenu.replace(LITTERAL_G, '""')
      for (const c of sansTextes) {
        if (c === '{' || c === '[' || c === '(') profondeurTable++
        else if (c === '}' || c === ']' || c === ')') profondeurTable = Math.max(0, profondeurTable - 1)
      }
      return
    }

    if (i > 0 && /^\s*\?(?!\?)/.test(ligne) && FIN_CONDITION_PT.test(sansCommentaire(lignes[i - 1]).trimEnd())) {
      examinerLigne(`isPt ${ligne.trim()}`, i + 1)
      return
    }
    examinerLigne(ligne, i + 1)
  })
  return releves
}

describe('portugais du tableau de bord pro : branches PT du code', () => {
  const fichiers = fichiersCibles()

  it('les fichiers du tableau de bord sont bien trouvés', () => {
    expect(fichiers.length).toBeGreaterThan(40)
    expect(fichiers).toContain('components/dashboard/V5Sidebar.tsx')
  })

  it('aucun texte portugais fautif', () => {
    const releves = fichiers.flatMap(relever)
    expect(releves.map(r => `${r.fichier}:${r.ligne} [${r.defaut}] ${r.texte}`)).toEqual([])
  })
})

// Messages d'échec des écrans BTP (19/12/2026) : chaque texte a sa version portugaise (paire `fr: '…', pt: '…'`),
// non vide et distincte du français. Avant, une société portugaise lisait sur /pt « Ce chantier ne peut pas être
// supprimé… » ; ces fichiers n'avaient alors aucune paire. Le nombre de paires relevé le 19/12/2026 sert de minimum :
// ce test échoue si des messages repassent au français seul ; à ajuster quand un message est retiré ou déplacé exprès.
// Les constantes typées `Traductions` (tables du module, messages du hook) ne compilent pas sans portugais ; un nouveau
// `refus('…')` ou `new ErreurEcriture(e, '…')` de la route en français seul n'est vu par aucun garde. La qualité du
// portugais (typographie, brésilianismes, mots français) est contrôlée plus haut, ces fichiers étant dans CIBLES.
describe('portugais du tableau de bord pro : messages d’échec des écrans BTP', () => {
  const PAIRE = new RegExp(String.raw`(?<![\w.$])fr\s*:\s*(` + LITTERAL + String.raw`)\s*,\s*pt\s*:\s*(` + LITTERAL + ')', 'g')
  /** Texte d'un littéral, sans ses guillemets : `'Erro'` et `"Erro"` sont le même texte. */
  const texte = (litteral: string) => litteral.slice(1, -1)
  const MINIMUM: Record<string, number> = { 'lib/btp/erreurs-base-btp.ts': 28, 'lib/hooks/use-btp-data.ts': 7, 'app/api/btp/route.ts': 2 }

  for (const [fichier, minimum] of Object.entries(MINIMUM)) {
    it(`${fichier} : au moins ${minimum} messages en paires français-portugais, portugais non vide et distinct`, () => {
      const paires = [...readFileSync(join(RACINE, fichier), 'utf8').matchAll(PAIRE)].map(m => ({ fr: texte(m[1]), pt: texte(m[2]) }))
      expect(paires.length).toBeGreaterThanOrEqual(minimum)
      expect(paires.filter(p => p.pt.trim() === '' || p.pt === p.fr)).toEqual([])
    })
  }
})

// Onglet Docs de l'appli des artisans (28/12/2026) : il était presque tout en français. Le reste de `mob` n'est pas contrôlé.
const ONGLET_DOCS = ['docs', 'report', 'reportText', 'services', 'quickQuote', 'sitePhotos', 'wallet']

describe('portugais du pro : locales/pt.json', () => {
  it.each(['proDash', ...ONGLET_DOCS.map((groupe) => `mob.${groupe}`)])('aucune valeur %s.* fautive', (racine) => {
    const pt = JSON.parse(readFileSync(join(RACINE, 'locales/pt.json'), 'utf8')) as Record<string, unknown>
    const groupe = racine.split('.').reduce<unknown>((noeud, cle) => (noeud as Record<string, unknown>)[cle], pt)
    expect(groupe).toBeTypeOf('object')
    const fautes: string[] = []
    const parcourir = (noeud: unknown, chemin: string) => {
      if (typeof noeud === 'string') {
        for (const [defaut, motif] of DEFAUTS) if (motif.test(noeud)) fautes.push(`${chemin} [${defaut}] ${noeud.slice(0, 100)}`)
        return
      }
      if (noeud && typeof noeud === 'object') for (const [cle, valeur] of Object.entries(noeud)) parcourir(valeur, `${chemin}.${cle}`)
    }
    parcourir(groupe, racine)
    expect(fautes).toEqual([])
  })
})
