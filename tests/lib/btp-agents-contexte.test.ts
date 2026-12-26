// tests/lib/btp-agents-contexte.test.ts
//
// Agents IA du logiciel BTP (28/11/2026) : ce que chaque agent reçoit de la société. Une liste que le compte ne voit
// pas, ou qui n'a pas pu être lue, n'est jamais donnée pour vide ; aucun salaire, coût horaire, téléphone ni e-mail
// d'employé n'est transmis ; l'action de Fixy n'est ouverte qu'à un compte qui peut créer un chantier.

import { describe, expect, it } from 'vitest'
import {
  CHANTIER_NON_VISIBLE, LISTES_PAR_AGENT, SANS_CHANTIER, construireContexteAgentBtp, resumerDepenses, resumerHeures,
  resumerMembres, resumerChantiers,
  type Lecture, type ListeContexte,
} from '@/lib/btp/agents/contexte'
import { construirePromptAgentBtp, dateDuJour, formaterContexte, tableDesDates } from '@/lib/btp/agents/prompts'
import { AGENTS_BTP, agentDeLaSection, sectionDeLAgent, SECTIONS_AGENTS_BTP } from '@/lib/btp/agents/agents'
import { AUTOLIQUIDACAO_IVA_PT, IVA_OBRAS_PT, TITULO_EMPREITEIRO_PT } from '@/lib/droit-travaux-pt'

const AUJOURDHUI = '2026-11-28'

const chantiers = [
  { id: 'c1', titre: 'Villa Dupont', client: 'M. Dupont', ville: 'Lyon', statut: 'En cours', date_debut: '2026-11-02', date_fin: '2026-12-20', budget: 48000, montant_facture: 12000, membres_ids: ['m1'] },
  { id: 'c2', titre: 'Rénovation école', statut: 'Terminé', budget: '9000' },
]
const membres = [
  { id: 'm1', prenom: 'Paulo', nom: 'Silva', role_perso: 'Chef de chantier', telephone: '0612345678', email: 'paulo@example.com', cout_horaire: 32, salaire_brut_mensuel: 2900, actif: true },
  { id: 'm2', prenom: 'Ana', nom: 'Costa', type_compte: 'ouvrier', actif: false },
]

const lu = (lignes: Record<string, unknown>[], coupee = false): Lecture => ({ lignes, coupee })

describe('sections et agents', () => {
  it('cinq agents dans l’ordre du syndic, une section chacun', () => {
    expect([...AGENTS_BTP]).toEqual(['fixy', 'max', 'lea', 'alfredo', 'tempo'])
    expect(SECTIONS_AGENTS_BTP).toEqual(['agent_fixy', 'agent_max', 'agent_lea', 'agent_alfredo', 'agent_tempo'])
    for (const agent of AGENTS_BTP) expect(agentDeLaSection(sectionDeLAgent(agent))).toBe(agent)
    expect(agentDeLaSection('chantiers')).toBeNull()
  })
})

describe('résumés des listes', () => {
  it('les employés ne portent ni salaire, ni coût horaire, ni téléphone, ni e-mail', () => {
    const resume = resumerMembres(membres)
    expect(resume).toEqual([
      { nom: 'Paulo Silva', poste: 'Chef de chantier', actif: true },
      { nom: 'Ana Costa', poste: 'ouvrier', actif: false },
    ])
    const texte = JSON.stringify(resume)
    for (const interdit of ['0612345678', 'paulo@example.com', '32', '2900']) expect(texte).not.toContain(interdit)
  })

  it('un chantier garde ses dates, montants et employés affectés (par leur nom)', () => {
    const [villa, ecole] = resumerChantiers(chantiers, membres)
    expect(villa).toMatchObject({ id: 'c1', titre: 'Villa Dupont', statut: 'En cours', budget: 48000, montantFacture: 12000, membres: ['Paulo Silva'], dateFin: '2026-12-20' })
    expect(ecole).toMatchObject({ titre: 'Rénovation école', statut: 'Terminé', budget: 9000 })
    expect(ecole.membres).toBeUndefined()
  })

  // 26/12/2026 : aucun écran ne remplit ces deux colonnes, à 0 par défaut dans la base. Léa lisait « facturé 0 € » et
  // « acompte reçu 0 € » sur chaque chantier, donc que rien n'était facturé ni encaissé.
  it.each([
    [0, 0], ['0.00', '0.00'], [null, null],
  ])('montant facturé et acompte jamais remplis (%s, %s) : tus, pas donnés pour nuls', (montant_facture, acompte_recu) => {
    const lignes = [{ ...chantiers[0], montant_facture, acompte_recu }]
    const [villa] = resumerChantiers(lignes)
    expect(villa.budget).toBe(48000)
    expect(villa).not.toHaveProperty('montantFacture')
    expect(villa).not.toHaveProperty('acompteRecu')
    const ctx = construireContexteAgentBtp({
      agent: 'lea', societe: {}, sousCompte: false, peutCreerChantier: false, aujourdhui: AUJOURDHUI, lectures: { chantiers: lu(lignes) },
    })
    expect(formaterContexte(ctx, 'fr')).not.toMatch(/facturé|acompte reçu/)
    expect(formaterContexte(ctx, 'pt')).not.toMatch(/faturado|adiantamento recebido/)
  })

  it('montant facturé et acompte réels : transmis', () => {
    expect(resumerChantiers([{ ...chantiers[0], montant_facture: '1200.50', acompte_recu: 300 }])[0]).toMatchObject({ montantFacture: 1200.5, acompteRecu: 300 })
  })

  it('heures : 7 jours et 30 jours par chantier, présents du jour, pointages hors période ignorés', () => {
    const heures = resumerHeures([
      { date: '2026-11-28', employe: 'Paulo Silva', chantier_id: 'c1', heure_arrivee: '08:00' },
      { date: '2026-11-27', employe: 'Paulo Silva', chantier_id: 'c1', heures_travaillees: 8 },
      { date: '2026-11-25', employe: 'Ana Costa', chantier_nom: 'Rénovation école', heure_arrivee: '07:30', heure_depart: '16:30', pause_minutes: 60 },
      { date: '2026-11-10', employe: 'Ana Costa', chantier_id: 'c1', heures_travaillees: 7 },
      { date: '2026-09-01', employe: 'Ana Costa', chantier_id: 'c1', heures_travaillees: 9 },
    ], chantiers, AUJOURDHUI)
    expect(heures.semaineParChantier).toEqual([{ chantier: 'Villa Dupont', heures: 8 }, { chantier: 'Rénovation école', heures: 8 }])
    expect(heures.semaineParEmploye).toEqual([{ employe: 'Paulo Silva', heures: 8 }, { employe: 'Ana Costa', heures: 8 }])
    expect(heures.moisParChantier).toEqual([{ chantier: 'Villa Dupont', heures: 15 }, { chantier: 'Rénovation école', heures: 8 }])
    expect(heures.presentsAujourdhui).toEqual(['Paulo Silva (Villa Dupont)'])
  })

  it('dépenses : total, par chantier, du mois en cours et par catégorie', () => {
    const depenses = resumerDepenses([
      { label: 'Placo', amount: 350.5, category: 'materiaux', chantier_id: 'c1', date: '2026-11-20' },
      { label: 'Location nacelle', amount: '200', category: 'location', chantier_id: 'c1', date: '2026-10-30' },
      { label: 'Carburant', amount: 80, category: 'transport', date: '2026-11-02' },
      { label: 'illisible', amount: 'abc' },
    ], chantiers, AUJOURDHUI)
    expect(depenses.nombre).toBe(3)
    expect(depenses.total).toBe(630.5)
    expect(depenses.parChantier).toEqual([{ chantier: 'Villa Dupont', total: 550.5 }, { chantier: SANS_CHANTIER, total: 80 }])
    // Novembre seulement : la nacelle d'octobre n'y est pas.
    expect(depenses.moisEnCoursParChantier).toEqual([{ chantier: 'Villa Dupont', total: 350.5 }, { chantier: SANS_CHANTIER, total: 80 }])
    expect(depenses.parCategorie[0]).toEqual({ categorie: 'materiaux', total: 350.5 })
    expect(depenses.dernieres).toHaveLength(3)
  })

  it('dépense d’un chantier que le compte ne voit pas : jamais « sans chantier » (relecture du 28/11)', () => {
    // Comptable : dépenses ouvertes, chantiers fermés (aucun chantier lu) ; deux dépenses rattachées à deux chantiers.
    const depenses = resumerDepenses([
      { label: 'Ciment', amount: 1200, chantier_id: 'c-x', date: '2026-11-10' },
      { label: 'Sable', amount: 800, chantier_id: 'c-y', date: '2026-11-11' },
    ], [], AUJOURDHUI)
    expect(depenses.parChantier).toEqual([{ chantier: CHANTIER_NON_VISIBLE, total: 2000 }])
    const ctx = construireContexteAgentBtp({
      agent: 'lea', societe: {}, sousCompte: true, peutCreerChantier: false, aujourdhui: AUJOURDHUI,
      lectures: {
        chantiers: null,
        depenses: lu([{ label: 'Ciment', amount: 1200, chantier_id: 'c-x', date: '2026-11-10' }]),
      },
    })
    const fr = formaterContexte(ctx, 'fr')
    expect(fr).toContain('Par chantier : (chantier non visible pour ce compte) 1')
    expect(fr).not.toContain('(sans chantier)')
    expect(formaterContexte(ctx, 'pt')).toContain('Por obra : (obra não visível para esta conta) 1')
  })

  it('dépenses coupées : les totaux sont annoncés comme partiels', () => {
    const ctx = (coupee: boolean) => construireContexteAgentBtp({
      agent: 'lea', societe: {}, sousCompte: false, peutCreerChantier: false, aujourdhui: AUJOURDHUI,
      lectures: { chantiers: lu(chantiers), depenses: lu([{ label: 'Placo', amount: 10, chantier_id: 'c1' }], coupee) },
    })
    expect(formaterContexte(ctx(true), 'fr')).toContain('calculé sur les 1 dépenses les plus récentes seulement (liste coupée)')
    expect(formaterContexte(ctx(false), 'fr')).toContain('Calculé sur les 1 dépenses enregistrées.')
    expect(formaterContexte(ctx(true), 'pt')).toContain('os totais são parciais')
  })
})

describe('contexte d’un agent', () => {
  const base = { societe: { nom: 'BTP Test', formeJuridique: 'SARL' }, sousCompte: false, aujourdhui: AUJOURDHUI }

  it('chaque agent ne reçoit que ses listes', () => {
    const lectures = Object.fromEntries(
      (['chantiers', 'membres', 'equipes', 'pointages', 'depenses', 'rapports', 'situations', 'retenues', 'charges_fixes'] as ListeContexte[])
        .map((cle) => [cle, lu([])]),
    )
    const max = construireContexteAgentBtp({ ...base, agent: 'max', lectures, peutCreerChantier: true })
    expect(max.chantiers?.etat).toBe('ok')
    expect(max.membres).toBeUndefined()
    expect(max.depenses).toBeUndefined()
    // L'action n'appartient qu'à Fixy.
    expect(max.peutCreerChantier).toBe(false)
    const lea = construireContexteAgentBtp({ ...base, agent: 'lea', lectures, peutCreerChantier: true })
    expect(Object.keys(lea).filter((k) => !['societe', 'sousCompte', 'peutCreerChantier'].includes(k)).sort((a, b) => a.localeCompare(b)))
      .toEqual(['chantiers', 'chargesFixes', 'depenses', 'heures', 'retenues', 'situations'])
    expect(LISTES_PAR_AGENT.lea).not.toContain('membres')
  })

  it('liste non accessible ou en échec : dite telle quelle, jamais « aucun »', () => {
    const ctx = construireContexteAgentBtp({
      ...base, agent: 'fixy', peutCreerChantier: true,
      lectures: { chantiers: lu(chantiers), membres: null, equipes: null, pointages: 'erreur', depenses: lu([]), rapports: lu([], true) },
    })
    expect(ctx.membres).toEqual({ etat: 'inaccessible' })
    expect(ctx.heures).toEqual({ etat: 'indisponible' })
    const texte = formaterContexte(ctx, 'fr')
    expect(texte).toContain('### Employés\n(non accessible à ce compte')
    expect(texte).toContain('### Heures pointées\n(momentanément indisponible')
    expect(texte).toContain('### Rapports de chantier récents (0)\n(aucun)\n(liste coupée')
    expect(texte).toContain('[En cours] Villa Dupont — client M. Dupont — Lyon — du 2026-11-02 au 2026-12-20')
  })

  it('en portugais, les statuts des obras sont ceux de l’écran (Em curso, Concluída)', () => {
    const ctx = construireContexteAgentBtp({ ...base, agent: 'tempo', peutCreerChantier: false, lectures: { chantiers: lu(chantiers) } })
    const texte = formaterContexte(ctx, 'pt')
    expect(texte).toContain('[Em curso] Villa Dupont')
    expect(texte).toContain('[Concluída] Rénovation école')
  })
})

describe('prompts', () => {
  const lectures = { chantiers: lu(chantiers) }
  const ctx = (peutCreerChantier: boolean) =>
    construireContexteAgentBtp({ agent: 'fixy', lectures, societe: { nom: 'BTP Test' }, sousCompte: false, peutCreerChantier, aujourdhui: AUJOURDHUI })

  it('Fixy décrit la balise de création de chantier seulement si le compte peut créer', () => {
    const avec = construirePromptAgentBtp('fixy', 'fr', ctx(true), AUJOURDHUI)
    expect(avec).toContain('##ACTION##{"type":"create_chantier"')
    expect(avec).toContain('"demain" = 2026-11-29 (dimanche)')
    const sans = construirePromptAgentBtp('fixy', 'fr', ctx(false), AUJOURDHUI)
    expect(sans).not.toContain('##ACTION##{')
    expect(sans).toContain('ne propose jamais d’action')
  })

  it('les autres agents n’ont aucune action ; Max renvoie toujours au texte officiel', () => {
    for (const agent of ['max', 'lea', 'alfredo', 'tempo'] as const) {
      const prompt = construirePromptAgentBtp(agent, 'fr', ctx(true), AUJOURDHUI)
      expect(prompt, agent).not.toContain('##ACTION##')
    }
    expect(construirePromptAgentBtp('max', 'fr', ctx(true), AUJOURDHUI)).toContain('« À vérifier »')
    expect(construirePromptAgentBtp('max', 'pt', ctx(true), AUJOURDHUI)).toContain('«A verificar»')
  })

  it('Alfredo dit que la boîte e-mail n’est pas reliée (il rédige, il n’envoie pas)', () => {
    expect(construirePromptAgentBtp('alfredo', 'fr', ctx(true), AUJOURDHUI)).toContain('tu n’envoies rien')
    expect(construirePromptAgentBtp('alfredo', 'pt', ctx(true), AUJOURDHUI)).toContain('não envias nada')
  })

  it('prompt portugais en portugais européen, avec la date du jour', () => {
    const prompt = construirePromptAgentBtp('lea', 'pt', ctx(true), AUJOURDHUI)
    expect(prompt).toContain('português europeu')
    expect(prompt).toContain('Data de hoje: 2026-11-28.')
    expect(prompt).toContain('Empresa: BTP Test.')
  })

  it('Fixy, Max et Léa en portugais : règles vérifiées des travaux ; rien en français ni pour les autres agents', () => {
    const regles = [
      `- Título do empreiteiro: ${TITULO_EMPREITEIRO_PT}.`,
      `- IVA nas obras: ${IVA_OBRAS_PT}.`,
      `- Autoliquidação (art. 2.º n.º 1 alínea j) do Código do IVA): ${AUTOLIQUIDACAO_IVA_PT}.`,
    ]
    for (const agent of AGENTS_BTP) {
      const pt = construirePromptAgentBtp(agent, 'pt', ctx(true), AUJOURDHUI)
      const fr = construirePromptAgentBtp(agent, 'fr', ctx(true), AUJOURDHUI)
      for (const regle of regles) {
        expect(pt.includes(regle), `${agent} pt : ${regle.slice(0, 40)}`).toBe(['fixy', 'max', 'lea'].includes(agent))
        expect(fr.includes(regle), `${agent} fr : ${regle.slice(0, 40)}`).toBe(false)
      }
    }
  })

  it('date du jour dans le fuseau du pays, table des 7 jours suivants', () => {
    // 23 h 30 UTC le 28 novembre : déjà le 29 à Paris (UTC+1 en hiver), encore le 28 à Lisbonne (UTC en hiver).
    const instant = new Date('2026-11-28T23:30:00Z')
    expect(dateDuJour('fr', instant)).toBe('2026-11-29')
    expect(dateDuJour('pt', instant)).toBe('2026-11-28')
    const table = tableDesDates('2026-11-28', 'pt')
    expect(table).toContain('"hoje" = 2026-11-28 (sábado)')
    expect(table.split('\n')).toHaveLength(8)
  })
})
