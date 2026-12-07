import { describe, expect, it } from 'vitest'
import { ETAPES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/formulaire'
import { DUREE_CONSTAT_DDE_JOURS } from '@/lib/vitfixsignal/constat-dde/stockage'
import { JOURS_ANNONCES_CONSTAT_DDE, TEXTES_CONSTAT_DDE as T } from '@/lib/vitfixsignal/constat-dde/textes'

// Règles de fond des textes (relecture juridique du 07/12/2026) : voir l'en-tête de textes.ts.

const feuilles = (v: unknown): string[] => {
  if (typeof v === 'string') return [v]
  if (Array.isArray(v)) return v.flatMap(feuilles)
  if (v && typeof v === 'object') return Object.values(v).flatMap(feuilles)
  return []
}
const TOUS = [...feuilles(T), ...feuilles(ETAPES_CONSTAT_DDE)]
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
    for (const t of TOUS) {
      expect(t).not.toMatch(/devis|partenaire|artisan recommandé|statisti/i)
      expect(t).not.toMatch(/nous (envoyons|transmettons)|sera (envoyé|transmis)/i)
    }
    expect(T.aide.sections.flatMap((s) => s.paragraphes).join(' ')).toContain('Il n’envoie rien : ni à votre assureur, ni à {cabinet}, ni à Vitfix.')
  })

  it('texte unique de la carte : juste aussi pour un incendie', () => {
    expect(T.proposition.titre).toBe('Dégât des eaux dans votre logement ?')
    expect(T.proposition.texte).toContain('facultatif')
    expect(T.proposition.autreSinistre).toContain('incendie')
    expect(T.proposition.autreSinistre).toContain('ne convient pas')
  })

  it('l’effacement automatique annoncé est celui que le stockage applique', () => {
    expect(JOURS_ANNONCES_CONSTAT_DDE).toBe(DUREE_CONSTAT_DDE_JOURS)
    expect(T.reprise.texte).toContain('{jours} jours sans modification')
    expect(T.aide.sections.flatMap((s) => s.paragraphes).join(' ')).toContain('effacées automatiquement après {jours} jours sans modification')
  })

  it('le cabinet peut être concerné et ne voit rien ; son logo ne vaut pas avis', () => {
    const aide = T.aide.sections.flatMap((s) => s.paragraphes).join(' ')
    expect(aide).toContain('la copropriété peut être concernée par le sinistre')
    expect(aide).toContain('{cabinet} ne voit pas ce que vous écrivez dans le constat et ne le vérifie pas')
    expect(aide).toContain('laissez la question sans réponse')
    expect(aide).toContain('Locataire, prévenez aussi votre propriétaire.')
    expect(T.aide.mentionLogo).toContain('Son logo ne vaut ni accord ni avis sur les causes du sinistre.')
    expect(T.aide.mentionFinale).toContain('ni édité ni validé par un assureur ou par l’administration')
  })

  it('les seuls jetons à remplir sont connus', () => {
    const jetons = new Set(TOUS.flatMap((t) => t.match(/\{[a-zA-Z]+\}/g) ?? []))
    expect([...jetons].sort((a, b) => a.localeCompare(b))).toEqual(['{cabinet}', '{date}', '{jours}', '{n}', '{partie}', '{preRempli}', '{total}'])
  })
})
