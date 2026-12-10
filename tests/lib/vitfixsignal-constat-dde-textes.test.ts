import { describe, expect, it } from 'vitest'
import { DUREE_CONSTAT_DDE_JOURS } from '@/lib/vitfixsignal/constat-dde/stockage'
import { JOURS_ANNONCES_CONSTAT_DDE, TEXTES_CONSTAT_DDE as T } from '@/lib/vitfixsignal/constat-dde/textes'

// Règles de fond des textes (relecture juridique du 07/12/2026) : voir l'en-tête de textes.ts.

const feuilles = (v: unknown): string[] => {
  if (typeof v === 'string') return [v]
  if (Array.isArray(v)) return v.flatMap(feuilles)
  if (v && typeof v === 'object') return Object.values(v).flatMap(feuilles)
  return []
}
const TOUS = feuilles(T)
const phrases = TOUS.flatMap((t) => t.split(/(?<=[.?!])\s+/))

describe('constat dégât des eaux : textes', () => {
  it('ni le nom de la convention entre assureurs, ni seuil en euros', () => {
    for (const t of TOUS) {
      expect(t).not.toMatch(/irsi/i)
      expect(t).not.toMatch(/convention/i)
      expect(t).not.toMatch(/€|euros?/i)
    }
  })

  it('« 5 jours ouvrés » n’est jamais donné comme le délai : seulement comme le minimum que la loi impose au contrat', () => {
    const avec = phrases.filter((p) => /5\s+jours/.test(p))
    expect(avec).toHaveLength(2)
    for (const p of avec) {
      expect(p).toMatch(/minimum|ne peut pas être inférieur/)
      expect(p).toMatch(/contrat/)
      expect(p).not.toMatch(/vous (avez|disposez)|sous 5 jours|dans les 5 jours/i)
    }
  })

  it('aucune promesse d’envoi, aucun devis, aucun partenaire, aucune statistique', () => {
    // Seule exception (décision du 10/12/2026) : l'introduction du réglage, lue par le super admin, dit qu'une demande
    // de devis part à Vitfix. Aucun texte montré au résident ne nomme un devis ici.
    for (const t of TOUS.filter((texte) => texte !== T.reglage.intro)) expect(t).not.toMatch(/devis/i)
    expect(T.reglage.intro.match(/devis/gi)).toHaveLength(1)
    for (const t of TOUS) {
      expect(t).not.toMatch(/partenaire|artisan recommandé|statisti/i)
      expect(t).not.toMatch(/nous (envoyons|transmettons)|sera (envoyé|transmis)/i)
    }
    // Ce que l'outil envoie est dit par les textes de Signal'Eau (lien, invitation, devis) : plus aucune phrase de
    // l'ancien outil, que rien n'affichait plus, ne dit ici « il n'envoie rien » (tâche 16).
    for (const t of TOUS) expect(t).not.toMatch(/n[’']envoie rien/)
  })

  it('carte de proposition : un seul texte, sans question ni phrase sur l’incendie (liste séparée le 09/12/2026)', () => {
    expect(T.proposition.titre).toBe('Dégât des eaux dans votre logement ?')
    expect(T.proposition.texte).toContain('facultatif')
    expect(Object.keys(T.proposition)).toEqual(['titre', 'texte', 'bouton', 'delai'])
  })

  it('la durée annoncée est celle que le stockage applique, et le texte dit ce qui se passe vraiment', () => {
    expect(JOURS_ANNONCES_CONSTAT_DDE).toBe(DUREE_CONSTAT_DDE_JOURS)
    // Corrections du 08/12/2026 : la purge n'a lieu qu'à l'ouverture d'une page de signalement, et le navigateur peut
    // effacer plus tôt ; aucun texte ne promet un effacement « automatique après 30 jours ».
    const exact = 'Elles sont gardées {jours} jours au plus après votre dernière modification ; passé ce délai, elles sont effacées dès que vous rouvrez une page de signalement. Votre navigateur peut aussi les effacer plus tôt.'
    expect(T.reprise.texte).toContain(exact)
    expect(T.aide.sections.flatMap((s) => s.paragraphes).join(' ')).toContain(exact)
    for (const t of TOUS) expect(t).not.toMatch(/effacées? automatiquement|sans modification/)
  })

  // Relecture juridique de la tâche 16 (I1, m2) : avec un lien, les réponses que l'autre partie peut lire sont aussi en ligne.
  it('carte de reprise et lien en cours : jamais « sur ce téléphone seulement » ; ce qui est gardé en ligne, et jusqu’à quand', () => {
    expect(T.reprise.texte).toBe('Vos réponses sont enregistrées sur ce téléphone. Elles sont gardées {jours} jours au plus après votre dernière modification ; passé ce délai, elles sont effacées dès que vous rouvrez une page de signalement. Votre navigateur peut aussi les effacer plus tôt. Si vous avez créé un lien pour l’autre partie, celles qu’elle peut lire sont aussi gardées en ligne jusqu’à la fermeture ou l’annulation du lien, et au plus tard jusqu’au lendemain de son expiration.')
    expect(T.lienEnCours.effacement).toBe('Le lien envoyé pour l’autre partie sera aussi annulé, et les réponses gardées en ligne effacées.')
    expect(T.lienEnCours.annulationEchouee).toBe('Vos réponses sont effacées de ce téléphone, mais le lien n’a pas pu être annulé : il reste utilisable jusqu’au {echeance}, et les réponses envoyées avec lui restent gardées en ligne jusqu’au lendemain de cette date au plus tard.')
    for (const t of TOUS) expect(t).not.toMatch(/sur ce téléphone seulement/)
  })

  it('le cabinet « gère l’immeuble » : jamais « syndic de l’immeuble » (il peut être administrateur provisoire)', () => {
    expect(T.aide.sections.flatMap((s) => s.paragraphes).join(' ')).toContain('et {cabinet}, qui gère l’immeuble, si les parties communes sont concernées.')
    // « syndic » ne reste que là où c'est la rubrique du modèle : « syndic ou gérant », rubrique « syndic ».
    for (const t of TOUS) expect(t).not.toMatch(/syndic de l[’']immeuble/i)
    for (const t of feuilles(T)) {
      for (const m of t.match(/[^.;:]*syndic[^.;:]*/gi) ?? []) expect(m).toMatch(/syndic ou (du |au |le )?gérant|rubrique « syndic »/i)
    }
  })

  it('après l’effacement : le PDF déjà téléchargé reste sur le téléphone, à supprimer soi-même', () => {
    expect(T.effacement.fait).toBe('Vos réponses ont été effacées de ce téléphone. Si vous avez téléchargé le constat, le fichier PDF reste dans les téléchargements de votre téléphone : supprimez-le vous-même.')
  })

  it('réponses coupées dans le document : l’avertissement nomme les questions', () => {
    expect(T.document.coupes).toBe('Certaines réponses sont trop longues pour leur case et sont coupées dans le document : {liste}. Raccourcissez-les, ou complétez à la main après impression.')
  })

  it('aide : ce que le cabinet voit du constat n’est plus dit ici (faux quand il est invité par un lien) ; l’outil n’est validé par personne', () => {
    const aide = T.aide.sections.flatMap((s) => s.paragraphes).join(' ')
    // Paragraphes de l'ancien outil que plus aucun écran n'affichait (tâche 16) : Signal'Eau écrit les siens.
    expect(aide).not.toMatch(/ne voit pas ce que vous écrivez|ne le vérifie pas/)
    expect(T.aide.sections.find((s) => s.titre === 'L’outil de constat')?.paragraphes).toHaveLength(2)
    expect(aide).toContain('Locataire, prévenez aussi votre propriétaire.')
    expect(T.aide.mentionFinale).toContain('ni édité ni validé par un assureur ou par l’administration')
  })

  it('les seuls jetons à remplir sont connus', () => {
    const jetons = new Set(TOUS.flatMap((t) => t.match(/\{[a-zA-Z]+\}/g) ?? []))
    expect([...jetons].sort((a, b) => a.localeCompare(b))).toEqual(['{cabinet}', '{date}', '{echeance}', '{jours}', '{liste}', '{n}', '{partie}', '{preRempli}', '{ratio}', '{total}'])
  })
})
