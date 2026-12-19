import { describe, expect, it } from 'vitest'
import { TYPES_PROBLEME, TYPES_PROBLEME_RETIRES } from '@/lib/coproprietaire/textes'
import { TYPES_CONSTAT_DDE, proposerConstatDde } from '@/lib/vitfixsignal/constat-dde/declenchement'

// Décision du 07/12/2026 : la confirmation propose le constat amiable dégât des eaux quand les QUATRE conditions sont
// réunies — page en français, signalement sur le logement, type « plomberie » ou « dégât des eaux », réglage du cabinet
// actif. Demande du 09/12/2026 : la liste du formulaire sépare le dégât des eaux des autres sinistres (incendie, bris de
// glace…), pour qui le constat ne convient pas.

const PLOMBERIE = 'Plomberie (fuite, colonne, robinetterie)'
const DEGAT_DES_EAUX = 'Dégât des eaux (fuite, inondation)'
const AUTRE_SINISTRE = 'Incendie ou autre sinistre (bris de glace, tempête…)'
const ANCIEN_SINISTRE = 'Sinistre (dégât des eaux, incendie)'

describe('liste « Quel est le type de problème ? » : dégât des eaux séparé des autres sinistres (09/12/2026)', () => {
  it('les deux lignes remplacent l’ancienne « Sinistre (dégât des eaux, incendie) », à son rang', () => {
    const i = TYPES_PROBLEME.fr.indexOf(DEGAT_DES_EAUX)
    expect(i).toBeGreaterThan(0)
    expect(TYPES_PROBLEME.fr[i + 1]).toBe(AUTRE_SINISTRE)
    expect(TYPES_PROBLEME.fr[i - 1]).toBe('Gros œuvre (fissure, infiltration)')
    expect(TYPES_PROBLEME.fr).not.toContain(ANCIEN_SINISTRE)
  })

  it('liste portugaise de même longueur, mêmes rangs (la carte « déjà signalé » passe d’une langue à l’autre)', () => {
    expect(TYPES_PROBLEME.pt).toHaveLength(TYPES_PROBLEME.fr.length)
    const i = TYPES_PROBLEME.fr.indexOf(DEGAT_DES_EAUX)
    expect(TYPES_PROBLEME.pt[i]).toBe('Danos por água (fuga, inundação)')
    expect(TYPES_PROBLEME.pt[i + 1]).toBe('Incêndio ou outro sinistro (quebra de vidros, tempestade…)')
    expect(TYPES_PROBLEME.pt).not.toContain('Sinistro (inundação, incêndio)')
  })

  it('les anciens libellés restent connus, alignés en français et en portugais', () => {
    expect(TYPES_PROBLEME_RETIRES.fr).toEqual([ANCIEN_SINISTRE])
    expect(TYPES_PROBLEME_RETIRES.pt).toEqual(['Sinistro (inundação, incêndio)'])
  })
})

describe('proposition du constat dégât des eaux : conditions d’affichage', () => {
  it('les deux types qui déclenchent sont des libellés exacts de la liste française du formulaire', () => {
    expect([...TYPES_CONSTAT_DDE]).toEqual([PLOMBERIE, DEGAT_DES_EAUX])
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

  it('le type « dégât des eaux » déclenche aussi ; aucun autre type de la liste ne déclenche, ni un incendie', () => {
    const base = { langue: 'fr', lieu: 'logement', active: true } as const
    expect(proposerConstatDde({ ...base, type: DEGAT_DES_EAUX })).toBe(true)
    expect(proposerConstatDde({ ...base, type: AUTRE_SINISTRE })).toBe(false)
    const autres = TYPES_PROBLEME.fr.filter((t) => t !== PLOMBERIE && t !== DEGAT_DES_EAUX)
    expect(autres.length).toBeGreaterThan(5)
    for (const type of autres) expect(proposerConstatDde({ ...base, type })).toBe(false)
  })

  it('l’ancien libellé « Sinistre (dégât des eaux, incendie) » ne déclenche plus rien', () => {
    expect(proposerConstatDde({ langue: 'fr', lieu: 'logement', active: true, type: ANCIEN_SINISTRE })).toBe(false)
  })

  it('lieu ou type non renseigné, libellé portugais du même type : pas de proposition', () => {
    const base = { langue: 'fr', lieu: 'logement', type: PLOMBERIE, active: true } as const
    expect(proposerConstatDde({ ...base, lieu: '' })).toBe(false)
    expect(proposerConstatDde({ ...base, type: '' })).toBe(false)
    expect(proposerConstatDde({ ...base, type: TYPES_PROBLEME.pt[0] })).toBe(false)
    expect(proposerConstatDde({ ...base, type: TYPES_PROBLEME.pt[TYPES_PROBLEME.fr.indexOf(DEGAT_DES_EAUX)] })).toBe(false)
  })
})
