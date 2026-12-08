import { describe, expect, it } from 'vitest'
import { TYPES_PROBLEME } from '@/lib/coproprietaire/textes'
import { TYPES_CONSTAT_DDE, estTypeSinistreConstatDde, proposerConstatDde } from '@/lib/vitfixsignal/constat-dde/declenchement'

// Décision du 07/12/2026 : la confirmation propose le constat amiable dégât des eaux quand les QUATRE conditions sont
// réunies — page en français, signalement sur le logement, type « plomberie » ou « sinistre », réglage du cabinet actif.

const PLOMBERIE = 'Plomberie (fuite, colonne, robinetterie)'
const SINISTRE = 'Sinistre (dégât des eaux, incendie)'

describe('proposition du constat dégât des eaux : conditions d’affichage', () => {
  it('les deux types qui déclenchent sont des libellés exacts de la liste française du formulaire', () => {
    expect([...TYPES_CONSTAT_DDE]).toEqual([PLOMBERIE, SINISTRE])
    for (const type of TYPES_CONSTAT_DDE) expect(TYPES_PROBLEME.fr).toContain(type)
  })

  const langues = ['fr', 'pt'] as const
  const lieux = ['logement', 'communes'] as const
  const types = [PLOMBERIE, 'Ascenseur'] as const
  const reglages = [true, false] as const
  const combinaisons = langues.flatMap((langue) => lieux.flatMap((lieu) => types.flatMap((type) => reglages.map((active) => ({ langue, lieu, type, active })))))

  it('seize combinaisons : une seule propose le constat', () => {
    expect(combinaisons).toHaveLength(16)
    const proposees = combinaisons.filter((c) => proposerConstatDde(c))
    expect(proposees).toEqual([{ langue: 'fr', lieu: 'logement', type: PLOMBERIE, active: true }])
  })

  it.each(combinaisons)('langue $langue, lieu $lieu, type $type, réglage $active', (c) => {
    const attendu = c.langue === 'fr' && c.lieu === 'logement' && c.type === PLOMBERIE && c.active
    expect(proposerConstatDde(c)).toBe(attendu)
  })

  it('le type « sinistre » déclenche aussi ; aucun autre type de la liste ne déclenche', () => {
    const base = { langue: 'fr', lieu: 'logement', active: true } as const
    expect(proposerConstatDde({ ...base, type: SINISTRE })).toBe(true)
    const autres = TYPES_PROBLEME.fr.filter((t) => t !== PLOMBERIE && t !== SINISTRE)
    expect(autres.length).toBeGreaterThan(5)
    for (const type of autres) expect(proposerConstatDde({ ...base, type })).toBe(false)
  })

  it('lieu ou type non renseigné, libellé portugais du même type : pas de proposition', () => {
    const base = { langue: 'fr', lieu: 'logement', type: PLOMBERIE, active: true } as const
    expect(proposerConstatDde({ ...base, lieu: '' })).toBe(false)
    expect(proposerConstatDde({ ...base, type: '' })).toBe(false)
    expect(proposerConstatDde({ ...base, type: TYPES_PROBLEME.pt[0] })).toBe(false)
  })
})

// Demande du 08/12/2026 : le type « sinistre » couvre aussi l'incendie, le bris de glace… La carte demande d'abord de quel
// sinistre il s'agit ; le constat n'est proposé que pour un dégât des eaux. Cette fonction dit quand poser la question.
describe('type « sinistre » : la carte demande d’abord quel sinistre', () => {
  it('vrai pour le seul libellé « Sinistre (… » de la liste française', () => {
    expect(estTypeSinistreConstatDde(SINISTRE)).toBe(true)
    expect(TYPES_PROBLEME.fr.filter((t) => estTypeSinistreConstatDde(t))).toEqual([SINISTRE])
  })

  it('faux pour la plomberie, un type vide ou le libellé portugais', () => {
    expect(estTypeSinistreConstatDde(PLOMBERIE)).toBe(false)
    expect(estTypeSinistreConstatDde('')).toBe(false)
    expect(estTypeSinistreConstatDde(TYPES_PROBLEME.pt[TYPES_PROBLEME.fr.indexOf(SINISTRE)])).toBe(false)
  })
})
