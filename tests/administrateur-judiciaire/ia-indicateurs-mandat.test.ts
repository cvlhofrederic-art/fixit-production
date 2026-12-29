import './fuseau-paris'
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEMO_COPROPRIETES } from '@/components/administrateur-judiciaire/data/coproprietes'
import { repoCoproprietes, repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { fusionnerCoproMandat, type CoproprieteVue } from '@/lib/administrateur-judiciaire/domain/coproprietes'
import { construireFiche360Copropriete, type Fiche360Copropriete } from '@/lib/administrateur-judiciaire/domain/fiche-360'
import type { IntentionFixy } from '@/lib/administrateur-judiciaire/domain/fixy/intentions'
import { repondreDemandeFixy, type DonneesFixy } from '@/lib/administrateur-judiciaire/domain/fixy/reponses'
import { indicateursTransmis, textePastillesMandat } from '@/lib/administrateur-judiciaire/domain/indicateurs-transmis'
import { indicateursDeLaVue, LIBELLES_INDICATEURS_MANDAT } from '@/lib/administrateur-judiciaire/domain/statut-mandat'
import { construireContexteAgent } from '@/lib/administrateur-judiciaire/ia/contexte-agent'
import { construireContextePv } from '@/lib/administrateur-judiciaire/ia/outils'
import { CLE_STOCKAGE_MODE, DATE_DEMO_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Décision du 02/12/2026 (#927 · 5, réponse A du référent métier), partie « assistants IA » : les assistants reçoivent les
 * pastilles calculées du mandat, telles que l'écran les affiche à côté du statut (« Fin de mission proche »,
 * « Prorogation demandée » avec la date de la demande, « Notification en cours »), par la fonction de l'écran
 * (statut-mandat.indicateursDeLaVue) : ils suivent donc ses règles, celle d'un mandat archivé comprise (PR 960). Aucune
 * donnée personnelle : des libellés et une date de procédure.
 * Démonstration (jour du 04/06/2026) : Le Clos des Vignes (fin de mission le 22/07/2026), Les Tilleuls (demande du
 * 20/04/2026), Villa Montaigne (notification en cours), Le Méridien (aucune).
 */

let vues: CoproprieteVue[] = []
const vue = (code: string): CoproprieteVue => {
  const trouvee = vues.find((candidate) => candidate.code === code)
  if (!trouvee) throw new Error(`copropriété ${code} introuvable`)
  return trouvee
}

beforeEach(async () => {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  const [copros, mandats] = await Promise.all([repoCoproprietes.list(), repoMandats.list()])
  vues = copros.map((copro) => fusionnerCoproMandat(copro, mandats.find((mandat) => mandat.coproprieteId === copro.id)))
})

describe('pastilles transmises (domaine)', () => {
  it('les pastilles de l’écran, dans son ordre, et la date de la demande avec « Prorogation demandée »', () => {
    expect(indicateursTransmis(vue('LM'), DATE_DEMO_ISO)).toEqual({ indicateurs: [] })
    expect(indicateursTransmis(vue('CV'), DATE_DEMO_ISO)).toEqual({ indicateurs: ['Fin de mission proche'] })
    expect(indicateursTransmis(vue('TL'), DATE_DEMO_ISO)).toEqual({
      indicateurs: ['Prorogation demandée'],
      prorogationDemandeeLe: '2026-04-20',
    })
    expect(indicateursTransmis(vue('VM'), DATE_DEMO_ISO)).toEqual({ indicateurs: ['Notification en cours'] })
    expect(indicateursTransmis({ ...vue('VM'), echeance: new Date(2026, 6, 1), prorogationDemandeeLe: new Date(2026, 4, 2) }, DATE_DEMO_ISO)).toEqual({
      indicateurs: ['Fin de mission proche', 'Prorogation demandée', 'Notification en cours'],
      prorogationDemandeeLe: '2026-05-02',
    })
  })

  it('même calcul que l’écran, sur la vue entière (statut compris) : un mandat archivé suit la règle de l’écran', () => {
    for (const statut of ['En gestion', 'Archivé', 'En clôture'])
      for (const code of ['LM', 'CV', 'TL', 'VM']) {
        const copro = { ...vue(code), statut }
        const transmis = indicateursTransmis(copro, DATE_DEMO_ISO)
        expect(transmis.indicateurs).toEqual(indicateursDeLaVue(copro, DATE_DEMO_ISO).map((i) => LIBELLES_INDICATEURS_MANDAT[i]))
        expect(Object.hasOwn(transmis, 'prorogationDemandeeLe')).toBe(transmis.indicateurs.includes('Prorogation demandée'))
      }
  })

  it('une demande datée après le jour de référence ne fonde aucune pastille, sa date n’est pas transmise', () => {
    expect(indicateursTransmis({ ...vue('TL'), prorogationDemandeeLe: new Date(2026, 5, 10) }, DATE_DEMO_ISO)).toEqual({ indicateurs: [] })
  })

  it('vue de démonstration (dates « JJ/MM/AAAA ») : même résultat', () => {
    const tilleuls = DEMO_COPROPRIETES.find((copro) => copro.code === 'TL')
    if (!tilleuls) throw new Error('Les Tilleuls introuvables')
    expect(indicateursTransmis(tilleuls, DATE_DEMO_ISO)).toEqual({ indicateurs: ['Prorogation demandée'], prorogationDemandeeLe: '2026-04-20' })
  })

  it('texte des pastilles pour une réponse : libellés séparés par « · », date de la demande en « JJ/MM/AAAA »', () => {
    expect(textePastillesMandat(vue('LM'), DATE_DEMO_ISO)).toBe('')
    expect(textePastillesMandat(vue('TL'), DATE_DEMO_ISO)).toBe('Prorogation demandée le 20/04/2026')
    expect(textePastillesMandat({ ...vue('VM'), echeance: new Date(2026, 6, 1), prorogationDemandeeLe: new Date(2026, 4, 2) }, DATE_DEMO_ISO)).toBe(
      'Fin de mission proche · Prorogation demandée le 02/05/2026 · Notification en cours',
    )
  })
})

const vide = { lots: [], coproprietaires: [], prestataires: [], echeances: [], taches: [], notifications: [], contrats: [], impayes: [] }

describe('contexte des agents (Fixy, Max, Léa, Tempo, Alfredo)', () => {
  it('chaque mandat porte ses pastilles à côté du statut, et la date de la demande de prorogation quand elle en fonde une', () => {
    const contexte = construireContexteAgent({ aujourdhui: DATE_DEMO_ISO, mode: 'demo', coproprieteSelectionnee: '', copros: vues, ...vide }) as {
      coproprietes: Array<{ code: string; mandat: Record<string, unknown> }>
    }
    const mandat = (code: string) => contexte.coproprietes.find((copro) => copro.code === code)?.mandat
    expect(mandat('TL')).toMatchObject({ statut: 'En gestion', indicateurs: ['Prorogation demandée'], prorogationDemandeeLe: '2026-04-20' })
    expect(mandat('CV')).toMatchObject({ statut: 'En gestion', indicateurs: ['Fin de mission proche'] })
    expect(mandat('VM')).toMatchObject({ statut: 'En gestion', indicateurs: ['Notification en cours'] })
    expect(mandat('LM')).toMatchObject({ statut: 'En gestion', indicateurs: [] })
    for (const code of ['LM', 'CV', 'VM']) expect(Object.hasOwn(mandat(code) as object, 'prorogationDemandeeLe')).toBe(false)
  })

  it('aucune autre donnée n’est ajoutée au mandat transmis', () => {
    const contexte = construireContexteAgent({ aujourdhui: DATE_DEMO_ISO, mode: 'reel', coproprieteSelectionnee: '', copros: [vue('TL')], ...vide }) as {
      coproprietes: Array<{ mandat: Record<string, unknown> }>
    }
    expect(Object.keys(contexte.coproprietes[0].mandat).sort()).toEqual(
      [
        'fondement',
        'motif',
        'tribunal',
        'rg',
        'ordonnance',
        'dureeMois',
        'finDeMission',
        'statut',
        'indicateurs',
        'prorogationDemandeeLe',
        'notificationOrdonnance',
      ].sort(),
    )
  })
})

describe('contexte du projet de procès-verbal (outil IA)', () => {
  it('le mandat de la copropriété choisie porte ses pastilles et la date de la demande', () => {
    const contexte = construireContextePv({ aujourdhui: DATE_DEMO_ISO, mode: 'demo', copropriete: 'Copropriété Les Tilleuls', copros: vues }) as {
      copropriete: { mandat: Record<string, unknown> }
    }
    expect(contexte.copropriete.mandat).toMatchObject({
      statut: 'En gestion',
      indicateurs: ['Prorogation demandée'],
      prorogationDemandeeLe: '2026-04-20',
    })
    const meridien = construireContextePv({ aujourdhui: DATE_DEMO_ISO, mode: 'demo', copropriete: 'Résidence Le Méridien', copros: vues }) as {
      copropriete: { mandat: Record<string, unknown> }
    }
    expect(meridien.copropriete.mandat).toMatchObject({ indicateurs: [] })
    expect(Object.hasOwn(meridien.copropriete.mandat, 'prorogationDemandeeLe')).toBe(false)
  })
})

describe('réponse de Fixy sur une copropriété', () => {
  const intention = (code: string, label: string): IntentionFixy => ({
    texte: label,
    cible: { id: `copro:${code}`, type: 'copro', label, sub: '', icon: 'building', route: 'fiche360', selection: { code } },
    detail: null,
    confiance: 'forte',
    type: 'copro',
  })

  const reponseSur = (copro: CoproprieteVue): string => {
    const fiche = construireFiche360Copropriete(
      copro,
      { lots: [], coproprietaires: [], echeances: [], contrats: [], sinistres: [], prestataires: [] },
      DATE_DEMO_ISO,
    ) as Fiche360Copropriete
    const donnees: DonneesFixy = {
      reference: DATE_DEMO_ISO,
      ficheCopro: (code) => (code === copro.code ? fiche : null),
      fichePersonne: () => null,
      copros: [{ code: copro.code, nom: copro.nom }],
      ordresDeService: [],
      impayes: [],
    }
    return repondreDemandeFixy(intention(copro.code, copro.nom), donnees).lignes[1]
  }

  it('la ligne du mandat donne les pastilles après le statut', () => {
    expect(reponseSur(vue('TL'))).toMatch(/· notification Effectuée · statut En gestion · Prorogation demandée le 20\/04\/2026\.$/)
    expect(reponseSur(vue('CV'))).toMatch(/· statut En gestion · Fin de mission proche\.$/)
    expect(reponseSur(vue('VM'))).toMatch(/· notification En cours · statut En gestion · Notification en cours\.$/)
  })

  it('sans pastille : la ligne ne change pas', () => {
    expect(reponseSur(vue('LM'))).toMatch(/· notification Effectuée · statut En gestion\.$/)
  })
})
