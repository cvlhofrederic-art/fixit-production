// @vitest-environment node
// tests/lib/syndic-ordres-module-judiciaire.test.ts — marque et filtres des ordres de service du module judiciaire
// (décision du 18/12/2026 : ces ordres sont écartés des lecteurs de l'espace Syndic).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  FILTRE_MESSAGES_HORS_MODULE, FILTRE_MISSIONS_HORS_MODULE, MARQUE_ORDRE_JUDICIAIRE, estMarqueReservee, estMissionDuModule, messagesHorsModule,
} from '@/lib/syndic/ordres-module-judiciaire'
import { ORIGINE_ADMINISTRATEUR_JUDICIAIRE } from '@/lib/administrateur-judiciaire/ordres-prestataire'

describe('marque des ordres du module judiciaire', () => {
  it('une seule valeur, partagée avec le module', () => {
    expect(MARQUE_ORDRE_JUDICIAIRE).toBe('administrateur_judiciaire')
    expect(ORIGINE_ADMINISTRATEUR_JUDICIAIRE).toBe(MARQUE_ORDRE_JUDICIAIRE)
  })

  it('isolement du module : son fichier de règles n’importe que des types de lib/syndic (rien à l’exécution)', () => {
    const source = readFileSync(join(process.cwd(), 'lib/administrateur-judiciaire/ordres-prestataire.ts'), 'utf8')
    const imports = source.split('\n').filter((l) => /from '@\/lib\/syndic\//.test(l))
    expect(imports.length).toBeGreaterThan(0)
    for (const ligne of imports) expect(ligne).toMatch(/^(import|export) type /)
  })

  it('les deux filtres sont des constantes, mot pour mot, et gardent les valeurs NULL', () => {
    expect(FILTRE_MISSIONS_HORS_MODULE).toBe('demandeur_role.is.null,demandeur_role.neq.administrateur_judiciaire')
    expect(FILTRE_MESSAGES_HORS_MODULE).toBe('metadata->>origine.is.null,metadata->>origine.neq.administrateur_judiciaire')
  })

  it('estMarqueReservee : la marque, même avec des espaces ou des majuscules', () => {
    for (const v of ['administrateur_judiciaire', '  administrateur_judiciaire ', 'Administrateur_Judiciaire', 'ADMINISTRATEUR_JUDICIAIRE\n']) {
      expect(estMarqueReservee(v), JSON.stringify(v)).toBe(true)
    }
    for (const v of ['coproprio', 'locataire', 'technicien', 'administrateur', 'administrateur_judiciaire_2', '', null, undefined, 12, {}]) {
      expect(estMarqueReservee(v), JSON.stringify(v)).toBe(false)
    }
  })

  it('estMissionDuModule : égalité exacte avec la marque', () => {
    expect(estMissionDuModule({ demandeur_role: 'administrateur_judiciaire' })).toBe(true)
    expect(estMissionDuModule({ demandeur_role: 'coproprio' })).toBe(false)
    expect(estMissionDuModule({ demandeur_role: null })).toBe(false)
    expect(estMissionDuModule({})).toBe(false)
  })
})

// ── Canal « Professionnels » : quels messages d'une conversation partagée restent visibles dans l'espace Syndic ──
describe('messagesHorsModule — règle du Canal', () => {
  const PRESTATAIRE = 'presta-1'
  const SYNDIC = 'syndic-1'
  let minute = 0
  type Message = { id: string; type: string; sender_id: string; metadata: Record<string, unknown> | null; created_at: string }
  const heure = () => `2026-12-02T08:${String(minute++).padStart(2, '0')}:00Z`
  const message = (id: string, type: string, sender_id: string, metadata: Record<string, unknown> | null): Message =>
    ({ id, type, sender_id, metadata, created_at: heure() })
  const ordreSyndic = (id: string) => message(id, 'ordre_mission', SYNDIC, { cote: 'donneur_ordre', syndic_mission_id: `mission-${id}` })
  const ordreModule = (id: string) => message(id, 'ordre_mission', SYNDIC, { cote: 'donneur_ordre', syndic_mission_id: `mission-${id}`, origine: MARQUE_ORDRE_JUDICIAIRE })
  const reponseModule = (id: string) => message(id, 'text', SYNDIC, { cote: 'donneur_ordre', syndic_mission_id: 'mission-x', origine: MARQUE_ORDRE_JUDICIAIRE })
  const suite = (id: string, ordreId: string) => message(id, 'system', PRESTATAIRE, { cote: 'artisan', ordre_message_id: ordreId })
  const duSyndic = (id: string) => message(id, 'text', SYNDIC, { cote: 'donneur_ordre' })
  const duPrestataire = (id: string) => message(id, 'text', PRESTATAIRE, { cote: 'artisan' })
  const devis = (id: string) => message(id, 'text', PRESTATAIRE, { cote: 'artisan', document: { type: 'devis', reference: 'D-2026-077' } })
  const marquesDe = (messages: Message[]) =>
    messages.filter((m) => m.metadata?.origine === MARQUE_ORDRE_JUDICIAIRE).map(({ id, type, created_at }) => ({ id, type, created_at }))
  /** Ce que la route passe à la règle : la fenêtre sans les messages marqués (écartés à la requête), et les marques. */
  const gardes = (messages: Message[], artisanId = PRESTATAIRE) =>
    messagesHorsModule(messages.filter((m) => m.metadata?.origine !== MARQUE_ORDRE_JUDICIAIRE), marquesDe(messages), artisanId).map((m) => m.id)

  it('conversation mixte : l’ordre du Syndic et son fil gardés ; l’ordre du module, son acceptation et son devis écartés', () => {
    minute = 0
    const messages = [
      ordreSyndic('s1'), suite('s1-acceptee', 's1'), duPrestataire('p1'),
      ordreModule('j1'), suite('j1-acceptee', 'j1'), devis('p2'),
      suite('s1-terminee', 's1'),
    ]
    expect(gardes(messages)).toEqual(['s1', 's1-acceptee', 'p1', 's1-terminee'])
  })

  it('filet : un message marqué resté dans la fenêtre est écarté', () => {
    minute = 0
    const messages = [ordreSyndic('s1'), ordreModule('j1'), reponseModule('j2')]
    expect(messagesHorsModule(messages, marquesDe(messages), PRESTATAIRE).map((m) => m.id)).toEqual(['s1'])
  })

  it('exemple de la critique : question du Syndic après l’ordre du module, puis réponse du prestataire — toutes deux gardées', () => {
    minute = 0
    const messages = [ordreModule('j1'), suite('j1-acceptee', 'j1'), duSyndic('q'), duPrestataire('r')]
    expect(gardes(messages)).toEqual(['q', 'r'])
  })

  it('réponse du prestataire après une réponse du module : écartée, même si le Syndic avait écrit avant', () => {
    minute = 0
    const messages = [ordreModule('j1'), duSyndic('q'), duPrestataire('r1'), reponseModule('j2'), duPrestataire('r2')]
    expect(gardes(messages)).toEqual(['q', 'r1'])
  })

  it('anciens messages sans cote : classés par sender_id', () => {
    minute = 0
    expect(gardes([ordreModule('j1'), message('r', 'text', PRESTATAIRE, {})])).toEqual([])
    minute = 0
    expect(gardes([ordreModule('j1'), message('q', 'text', SYNDIC, null), message('r', 'text', PRESTATAIRE, {})])).toEqual(['q', 'r'])
  })

  it('compte de démonstration (même compte des deux côtés) : le côté écrit dans le message décide', () => {
    minute = 0
    const MEME = 'compte-demo'
    const messages = [
      message('j1', 'ordre_mission', MEME, { cote: 'donneur_ordre', origine: MARQUE_ORDRE_JUDICIAIRE }),
      message('r1', 'text', MEME, { cote: 'artisan' }),
      message('q', 'text', MEME, { cote: 'donneur_ordre' }),
      message('r2', 'text', MEME, { cote: 'artisan' }),
    ]
    expect(gardes(messages, MEME)).toEqual(['q', 'r2'])
  })

  it('fenêtre saturée : pas de message du Syndic avant la réponse, mais une marque antérieure hors fenêtre — écartée', () => {
    const fenetre = [{ id: 'r', type: 'text', sender_id: PRESTATAIRE, metadata: { cote: 'artisan' }, created_at: '2026-12-05T10:00:00Z' }]
    const marques = [{ id: 'j1', type: 'ordre_mission', created_at: '2026-11-20T10:00:00Z' }]
    expect(messagesHorsModule(fenetre, marques, PRESTATAIRE)).toEqual([])
    // Sans aucune marque antérieure, la même réponse reste visible.
    expect(messagesHorsModule(fenetre, [{ id: 'j9', type: 'ordre_mission', created_at: '2026-12-06T10:00:00Z' }], PRESTATAIRE)).toHaveLength(1)
    expect(messagesHorsModule(fenetre, [], PRESTATAIRE)).toHaveLength(1)
  })

  it('une suite rattachée à un ordre du Syndic reste gardée après un ordre du module', () => {
    minute = 0
    const messages = [ordreSyndic('s1'), ordreModule('j1'), suite('s1-demarree', 's1')]
    expect(gardes(messages)).toEqual(['s1', 's1-demarree'])
  })

  // ── Retours de relecture du 19/12/2026 ──
  describe('suite rattachée à un ordre : elle porte le contexte de son ordre', () => {
    const facture = (id: string) => message(id, 'text', PRESTATAIRE, { cote: 'artisan', document: { type: 'facture', reference: 'F-2026-120' } })

    it('facture et rapport envoyés après la fin d’une mission du Syndic : gardés, même si un ordre du module est passé entre-temps', () => {
      minute = 0
      const messages = [ordreSyndic('s1'), suite('s1-acceptee', 's1'), ordreModule('j1'), suite('s1-terminee', 's1'), facture('facture'), devis('rapport')]
      expect(gardes(messages)).toEqual(['s1', 's1-acceptee', 's1-terminee', 'facture', 'rapport'])
    })

    it('devis envoyé après l’acceptation d’un ordre du module : écarté', () => {
      minute = 0
      expect(gardes([ordreSyndic('s1'), ordreModule('j1'), suite('j1-acceptee', 'j1'), devis('devis')])).toEqual(['s1'])
    })

    it('devis envoyé après l’acceptation d’un ordre du module : écarté, même si le Syndic a écrit entre l’ordre et l’acceptation', () => {
      minute = 0
      expect(gardes([ordreModule('j1'), duSyndic('q'), suite('j1-acceptee', 'j1'), devis('devis')])).toEqual(['q'])
    })
  })

  describe('messages du chat de rendez-vous recopiés dans la conversation (metadata.booking_id)', () => {
    const recopie = (id: string, rendezVous: string, cote: 'donneur_ordre' | 'artisan') =>
      message(id, 'text', cote === 'artisan' ? PRESTATAIRE : SYNDIC, { booking_id: rendezVous, source: 'booking_message', original_type: 'text', cote })
    const marqueOrdre = { id: 'j1', type: 'ordre_mission', created_at: '2026-12-02T07:00:00Z', rendezVousId: 'rdv-module' }

    it('rendez-vous d’un ordre du module : la recopie est écartée et ne compte pas comme message du Syndic — la réponse et le devis qui suivent sont écartés', () => {
      minute = 0
      const fenetre = [recopie('bm-1', 'rdv-module', 'donneur_ordre'), duPrestataire('rep-1'), devis('devis-1')]
      expect(messagesHorsModule(fenetre, [marqueOrdre], PRESTATAIRE)).toEqual([])
    })

    it('recopie côté prestataire du même rendez-vous : écartée, et le contexte reste celui du module', () => {
      minute = 0
      const fenetre = [duSyndic('q'), recopie('bm-2', 'rdv-module', 'artisan'), duPrestataire('rep-2')]
      expect(messagesHorsModule(fenetre, [marqueOrdre], PRESTATAIRE).map((m) => m.id)).toEqual(['q'])
    })

    it('rendez-vous d’une mission du Syndic : la recopie reste visible, avec la réponse qui suit', () => {
      minute = 0
      const fenetre = [recopie('bm-3', 'rdv-syndic', 'donneur_ordre'), duPrestataire('rep-3')]
      expect(messagesHorsModule(fenetre, [marqueOrdre], PRESTATAIRE).map((m) => m.id)).toEqual(['bm-3', 'rep-3'])
    })
  })

  describe('marques lues incomplètes (plafond de lecture atteint) : le doute ferme', () => {
    const MARQUES = [{ id: 'j9', type: 'ordre_mission', created_at: '2026-12-01T00:00:00Z' }]

    it('suite rattachée à un ordre absent de la fenêtre et des marques : écartée', () => {
      minute = 0
      const fenetre = [suite('acc-1', 'ordre-module-ancien')]
      expect(messagesHorsModule(fenetre, MARQUES, PRESTATAIRE, false)).toEqual([])
      // Marques complètes : l'ordre absent ne peut être qu'un ancien ordre du Syndic, la suite reste visible.
      expect(messagesHorsModule(fenetre, MARQUES, PRESTATAIRE)).toHaveLength(1)
    })

    it('suite rattachée à un ordre du Syndic présent dans la fenêtre : gardée', () => {
      minute = 0
      const fenetre = [ordreSyndic('s1'), suite('s1-acceptee', 's1')]
      expect(messagesHorsModule(fenetre, MARQUES, PRESTATAIRE, false).map((m) => m.id)).toEqual(['s1', 's1-acceptee'])
    })

    it('message libre du prestataire sans message du Syndic avant lui : écarté, même sans marque connue', () => {
      const fenetre = [{ id: 'r', type: 'text', sender_id: PRESTATAIRE, metadata: { cote: 'artisan' }, created_at: '2026-11-01T10:00:00Z' }]
      expect(messagesHorsModule(fenetre, [], PRESTATAIRE, false)).toEqual([])
      expect(messagesHorsModule(fenetre, [], PRESTATAIRE)).toHaveLength(1)
    })
  })
})
