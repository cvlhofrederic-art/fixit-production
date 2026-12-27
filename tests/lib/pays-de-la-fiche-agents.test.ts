// tests/lib/pays-de-la-fiche-agents.test.ts
//
// Agents IA du logiciel BTP (24/12/2026) : la réponse suit la langue de l'écran ; le droit, les taxes, les normes et les
// organismes suivent le pays de la fiche de la société. Fiche inconnue : le pays de la langue. Les routes qui lisent ce
// pays en base : tests/api/pays-de-la-fiche-agents.test.ts.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { TEXTES_AGENTS_BTP, textesAgentBtp } from '@/components/dashboard/btp/agents-ia/agents-btp.messages'
import { AGENTS_BTP, type AgentBtp } from '@/lib/btp/agents/agents'
import type { ContexteAgentBtp } from '@/lib/btp/agents/contexte'
import { construirePromptAgentBtp } from '@/lib/btp/agents/prompts'
import type { Country } from '@/lib/config/companyTypes'

type Langue = 'fr' | 'pt'

const prompt = (agent: AgentBtp, langue: Langue, pays?: Country) => {
  const contexte: ContexteAgentBtp = { societe: { nom: 'Essai', formeJuridique: 'Essai', ...(pays ? { pays } : {}) }, sousCompte: false, peutCreerChantier: true }
  return construirePromptAgentBtp(agent, langue, contexte, '2026-11-28')
}
const empreinte = (texte: string) => createHash('sha256').update(texte).digest('hex').slice(0, 16)

/**
 * Consignes d'une société dont l'écran est dans la langue du pays, telles qu'avant le 24/12/2026 (contrôlées au caractère
 * près contre l'ancien fichier). Une consigne modifiée volontairement change son empreinte : la recopier du message d'échec.
 */
const EMPREINTES: Record<Langue, Record<AgentBtp, string>> = {
  fr: { fixy: 'e2b4b3b09dfb9658', max: '6186c607991d8400', lea: '8c041d6a799751ba', alfredo: 'ddc57fa2e6387a15', tempo: '728f8a7f47b7b95f' },
  pt: { fixy: '77d5706f34e0dc67', max: '8ff45ce39e86c9af', lea: 'c9b186dab73be00c', alfredo: '800f6286b67f030e', tempo: 'd187c58a99454353' },
}

describe('écran dans la langue du pays : consignes inchangées', () => {
  it.each(AGENTS_BTP)('%s', (agent) => {
    expect(empreinte(prompt(agent, 'fr', 'FR'))).toBe(EMPREINTES.fr[agent])
    expect(empreinte(prompt(agent, 'pt', 'PT'))).toBe(EMPREINTES.pt[agent])
    // Pays de la fiche inconnu : celui de la langue.
    expect(prompt(agent, 'fr')).toBe(prompt(agent, 'fr', 'FR'))
    expect(prompt(agent, 'pt')).toBe(prompt(agent, 'pt', 'PT'))
  })
})

describe('société portugaise, écran en français', () => {
  it.each(AGENTS_BTP)('%s répond en français, avec les règles du Portugal', (agent) => {
    const texte = prompt(agent, 'fr', 'PT')
    expect(texte).toContain('Réponds en français')
    expect(texte).toContain('L’entreprise est établie au Portugal ; l’interlocuteur lit le français.')
    expect(texte).not.toMatch(/établie en France|Kbis|Légifrance|l’expert-comptable/)
  })

  it('Max : normes, autorisations, contrats et textes officiels du Portugal', () => {
    const texte = prompt('max', 'fr', 'PT')
    for (const mot of ['NP EN', 'Eurocodes', 'RJUE', 'alvará et certificado de empreiteiro (IMPIC)', 'Código dos Contratos Públicos', 'contrat d’empreitada du Code civil portugais', 'auto-liquidation dans la construction', 'contabilista certificado', 'Diário da República']) {
      expect(texte).toContain(mot)
    }
    expect(texte).not.toMatch(/NF P 03-001|CCAG|dommages-ouvrage|DT-DICT/)
  })

  it('Léa renvoie au contabilista certificado, Alfredo demande la certidão permanente', () => {
    expect(prompt('lea', 'fr', 'PT')).toContain('recommande la validation par le contabilista certificado')
    expect(prompt('lea', 'fr', 'PT')).toContain('TVA portugaise (IVA)')
    expect(prompt('alfredo', 'fr', 'PT')).toContain('certidão permanente')
  })
})

describe('société française, écran en portugais', () => {
  it.each(AGENTS_BTP)('%s répond en portugais, avec les règles de la France', (agent) => {
    const texte = prompt(agent, 'pt', 'FR')
    expect(texte).toContain('Responde em português europeu')
    expect(texte).toContain('A empresa está estabelecida em França; o interlocutor lê português.')
    expect(texte).not.toMatch(/estabelecida em Portugal|Diário da República|RJUE|contabilista certificado/)
  })

  it('aucun agent ne reçoit les règles portugaises des travaux', () => {
    for (const agent of AGENTS_BTP) expect(prompt(agent, 'pt', 'FR')).not.toMatch(/Obras em Portugal|certificado de empreiteiro|verba 2\.\d/)
  })

  it('Max : normes, garanties, contrats et textes officiels de la France', () => {
    const texte = prompt('max', 'pt', 'FR')
    for (const mot of ['DTU', 'normas NF', 'parfait achèvement, biennale, décennale', 'dommages-ouvrage', 'subempreitadas (lei francesa de 31 de dezembro de 1975)', 'TVA francesa', 'Légifrance', 'expert-comptable']) {
      expect(texte).toContain(mot)
    }
    expect(texte).not.toMatch(/Código dos Contratos Públicos|Código Civil/)
  })

  it('Léa renvoie à l’expert-comptable, Alfredo demande le Kbis', () => {
    expect(prompt('lea', 'pt', 'FR')).toContain('recomenda a validação pelo expert-comptable')
    expect(prompt('alfredo', 'pt', 'FR')).toContain('Kbis')
  })
})

describe('page d’un agent : accueil et questions proposées', () => {
  it('Max : sujets du pays de la fiche, mots de l’écran', () => {
    const lire = (langue: Langue, pays?: Country) => JSON.stringify(textesAgentBtp('max', langue, pays))
    expect(lire('fr', 'PT')).toContain('au Portugal')
    expect(lire('fr', 'PT')).not.toMatch(/DTU|décennale/)
    expect(lire('pt', 'FR')).toMatch(/DTU.*garantia decenal francesa/)
  })

  it.each(AGENTS_BTP)('%s : écran dans la langue du pays ou pays inconnu, textes inchangés', (agent) => {
    for (const [langue, pays] of [['fr', 'FR'], ['pt', 'PT'], ['fr', undefined], ['pt', undefined]] as const) {
      expect(textesAgentBtp(agent, langue, pays)).toBe(TEXTES_AGENTS_BTP[langue][agent])
    }
  })

  it('la page donne ce pays', () => {
    const page = readFileSync(path.join(process.cwd(), 'app/(commun)/pro/dashboard/page.tsx'), 'utf8')
    const balise = page.split('<AgentsIaBtp')[1]
    expect(balise.slice(0, balise.indexOf('/>'))).toContain('pays={paysSociete}')
  })
})

it('aucun taux ni montant écrit dans les règles de pays ajoutées', () => {
  for (const [langue, pays] of [['fr', 'PT'], ['pt', 'FR']] as const) {
    expect(prompt('max', langue, pays)).not.toMatch(/\d+([.,]\d+)? ?(%|€)/)
  }
})
