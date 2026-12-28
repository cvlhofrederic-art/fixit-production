// tests/components/sous-traitance-ecran.test.tsx
//
// Écran actuel « Sous-traitance & Appels d'offres » (components/dashboard/btp/SousTraitanceDC4Section.tsx) : ce qu'il envoie,
// ce qu'il exporte et ce qu'il montre, relevé avant la sortie de sa logique dans hooks/dashboard/useSousTraitance.ts et
// hooks/dashboard/useAnalyseDce.ts. Ses défauts y sont relevés tels quels : cet écran ne doit pas bouger.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  locale: 'fr',
  tables: {} as Record<string, unknown[]>,
  lectures: [] as unknown[],
  add: vi.fn(),
  update: vi.fn(),
  fichiers: [] as Array<{ nom: string; blob: Blob }>,
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale, useTranslation: () => ({ t: (cle: string) => cle }) }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: (entree: { table: string }) => {
    etat.lectures.push(entree)
    return {
      items: etat.tables[entree.table] ?? [], loading: false, error: null,
      add: (ligne: unknown) => etat.add(entree.table, ligne), update: (id: string, champs: unknown) => etat.update(entree.table, id, champs),
    }
  },
}))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }) } } }))
vi.mock('@/components/dashboard/btp/ChantierSelect', () => ({
  ChantierSelect: ({ value, onChange }: { value: string; onChange: (id: string, titre: string) => void }) => (
    <button type="button" data-testid="chantier" onClick={() => onChange('obra-1', 'Villa Exemple')}>{value}</button>),
}))

import { SousTraitanceDC4Section } from '@/components/dashboard/btp/SousTraitanceDC4Section'

const contrat = (id: string, plus: Record<string, unknown> = {}) => ({
  id, entreprise: 'Plomberie  Exemple', siret: '00000000000000', responsable: 'Responsable Exemple', email: 'contact@example.com', telephone: '0100000000',
  adresse: '1 rue Exemple', chantier: 'Villa Exemple', lot: 'Plomberie', montantMarche: 12500.5, tauxTVA: 10, statut: 'agréé', dateAgrement: '2030-02-03',
  dc4Genere: false, ...plus,
})
const analyse = (id: string, plus: Record<string, unknown> = {}) => (
  { id, titre: `Analyse ${id}`, country: 'FR', projectType: 'Rénovation', createdAt: '2030-01-05T10:00:00', status: 'done', result: {}, ...plus })

const ouvrir = (plus: Partial<Parameters<typeof SousTraitanceDC4Section>[0]> = {}) => render(
  <SousTraitanceDC4Section userId="fiche-1" authUserId="compte-1" orgRole="pro_societe" pays="FR" {...plus} />).container
const propre = (texte: string | null | undefined) => (texte ?? '').replace(/\s+/g, ' ').trim()
const appuyer = (nom: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole('button', { name: nom })) })
/** Champ qui suit un libellé ; les libellés de cet écran ne sont pas reliés à leur champ. */
const champ = (libelle: string) => screen.getByText(libelle, { selector: 'label' }).parentElement!.querySelector<HTMLInputElement>('input, select, textarea')!
const ecrire = (libelle: string, value: string) => fireEvent.change(champ(libelle), { target: { value } })
const lireFichier = async () => ({ nom: etat.fichiers[0].nom, type: etat.fichiers[0].blob.type, lignes: propreLignes(await etat.fichiers[0].blob.text()) })
const propreLignes = (texte: string) => texte.split('\n').map((ligne) => ligne.replace(/[\u00a0\u202f]/g, ' '))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2030, 4, 10, 10, 0) })
  Object.assign(etat, { locale: 'fr', tables: {}, lectures: [], fichiers: [] })
  etat.add.mockReset().mockImplementation(async (_table: string, ligne: object) => ({ id: 'nouveau', createdAt: '2030-05-10T10:00:00', ...ligne }))
  etat.update.mockReset().mockResolvedValue(true)
  let dernier: Blob
  URL.createObjectURL = vi.fn((blob: Blob) => { dernier = blob; return 'blob:essai' }) as unknown as typeof URL.createObjectURL
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { etat.fichiers.push({ nom: this.download, blob: dernier }) })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('les sous-traitants', () => {
  it('lit les deux listes de la fiche avec la clé du compte, ou à défaut celle de la fiche', () => {
    ouvrir()
    expect(etat.lectures.slice(0, 2)).toEqual([
      { table: 'dc4', artisanId: 'fiche-1', userId: 'compte-1' }, { table: 'dce_analyses', artisanId: 'fiche-1', userId: 'compte-1' },
    ])
    etat.lectures = []
    ouvrir({ authUserId: '' })
    expect(etat.lectures[0]).toEqual({ table: 'dc4', artisanId: 'fiche-1', userId: 'fiche-1' })
  })

  it('le montant total laisse les refusés de côté', () => {
    etat.tables.dc4 = [contrat('a'), contrat('b', { statut: 'refusé', montantMarche: 900, dc4Genere: true }), contrat('c', { statut: 'en_attente', montantMarche: 100 })]
    const c = ouvrir()
    expect([...c.querySelectorAll('.v5-kpi-v')].map((e) => propre(e.textContent))).toEqual(['1', '1', '1', '12 600,5 €'])
    expect([...c.querySelectorAll('tbody .v5-badge')].map((e) => propre(e.textContent))).toEqual(['Accepté', 'Refusé', 'En attente'])
  })

  it('ajoute la saisie en attente, puis ferme et vide le formulaire', async () => {
    ouvrir()
    await appuyer('+ Nouveau DC4')
    for (const [libelle, valeur] of [
      ['Entreprise', 'Exemple SARL'], ['SIRET / NIF', '123'], ['Responsable', 'R'], ['Email', 'a@example.com'], ['Téléphone', '01'], ['Adresse', 'ici'], ['Lot', 'Peinture'],
      ['Montant HT (€)', '1500.5'], ['TVA', '5.5'],
    ]) ecrire(libelle, valeur)
    fireEvent.click(screen.getByTestId('chantier'))
    await appuyer('Ajouter')
    expect(etat.add.mock.calls).toEqual([['dc4', {
      chantier_id: 'obra-1', entreprise: 'Exemple SARL', siret: '123', responsable: 'R', email: 'a@example.com', telephone: '01', adresse: 'ici', chantier: 'Villa Exemple',
      lot: 'Peinture', montantMarche: 1500.5, tauxTVA: 5.5, statut: 'en_attente', dc4Genere: false,
    }]])
    expect(screen.queryByText('Entreprise', { selector: 'label' })).toBeNull()
    await appuyer('+ Nouveau DC4')
    expect([champ('Entreprise').value, champ('Montant HT (€)').value, champ('TVA').value]).toEqual(['', '0', '20'])
  })

  it('sans chantier, n’envoie pas de rattachement ; refusé ou annulé, garde la saisie', async () => {
    ouvrir({ pays: 'PT' })
    etat.add.mockResolvedValue(null)
    await appuyer('+ Nouveau sous-traitant')
    ecrire('Entreprise', 'Exemple SARL')
    await appuyer('Ajouter')
    expect(etat.add.mock.lastCall?.[1]).toMatchObject({ chantier_id: undefined, chantier: '', tauxTVA: 23 })
    expect(champ('Entreprise').value).toBe('Exemple SARL')
    await appuyer('Annuler')
    await appuyer('+ Nouveau sous-traitant')
    expect(champ('Entreprise').value).toBe('Exemple SARL')
  })

  it('agrée à la date du jour ; seul un contrat agréé a sa fiche', async () => {
    etat.tables.dc4 = [contrat('a', { statut: 'en_attente' }), contrat('b', { statut: 'refusé' })]
    ouvrir()
    expect(screen.queryByRole('button', { name: 'DC4' })).toBeNull()
    await appuyer('Agréer')
    expect(etat.update.mock.calls).toEqual([['dc4', 'a', { statut: 'agréé', dateAgrement: '2030-05-10' }]])
  })
})

describe('la fiche exportée', () => {
  it.each([['fr', '10/05/2030', '12 500,5'], ['pt', '10/05/2030', '12 500,5']])('société française, écran en %s : le DC4, en français', async (locale, jour, montant) => {
    etat.locale = locale
    etat.tables.dc4 = [contrat('a', { dateAgrement: '' })]
    ouvrir()
    await appuyer('DC4')
    const trait = '═'.repeat(55)
    expect(await lireFichier()).toEqual({ nom: 'DC4_Plomberie_Exemple.txt', type: 'text/plain;charset=utf-8', lignes: [
      trait, '         DC4 — ACTE SPÉCIAL DE SOUS-TRAITANCE', '        (Art. 114 du Code de la commande publique)', trait,
      '', `Date : ${jour}`, '', '── IDENTIFICATION DU MARCHÉ ──', 'Chantier : Villa Exemple', 'Lot concerné : Plomberie',
      '', '── SOUS-TRAITANT DÉSIGNÉ ──', 'Entreprise : Plomberie  Exemple', 'SIRET : 00000000000000', 'Représentant : Responsable Exemple', 'Adresse : 1 rue Exemple',
      'Contact : contact@example.com | 0100000000', '', '── CONDITIONS FINANCIÈRES ──', `Montant HT : ${montant} €`, 'TVA (10%) : 1 250,05 €'.replace('1 250', locale === 'pt' ? '1250' : '1 250'),
      `Montant TTC : 13 750,55 €`, 'Date agrément : —', '', '── PAIEMENT DIRECT ──', 'Le sous-traitant bénéficie du paiement direct.',
      'Caution personnelle et solidaire : ☐ OUI  ☐ NON', '', '── SIGNATURES ──', '', "Le maître d'ouvrage : _________________________", '',
      "L'entreprise principale : _________________________", '', 'Le sous-traitant : _________________________', '', trait,
    ] })
    expect(etat.update.mock.calls).toEqual([['dc4', 'a', { dc4Genere: true }]])
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:essai')
  })

  it.each([['fr', 'Fiche'], ['pt', 'Ficha']])('société portugaise, écran en %s : la fiche, en portugais', async (locale, bouton) => {
    etat.locale = locale
    etat.tables.dc4 = [contrat('a')]
    ouvrir({ pays: 'PT' })
    await appuyer(bouton)
    const { nom, lignes } = await lireFichier()
    expect(nom).toBe('Ficha_subempreitada_Plomberie_Exemple.txt')
    const trait = '═'.repeat(55)
    expect(lignes).toEqual([
      trait, '                FICHA DE SUBEMPREITADA', trait, '', 'Data: 10/05/2030', '', '── IDENTIFICAÇÃO DA OBRA ──', 'Obra: Villa Exemple', 'Lote: Plomberie',
      '', '── SUBEMPREITEIRO ──', 'Empresa: Plomberie  Exemple', 'NIF: 00000000000000', 'Representante: Responsable Exemple', 'Morada: 1 rue Exemple',
      'Contacto: contact@example.com | 0100000000', '', '── CONDIÇÕES FINANCEIRAS ──', 'Montante s/ IVA: 12 500,5 €', 'IVA (10%): 1250,05 €', 'Montante c/ IVA: 13 750,55 €',
      'Data de aprovação: 2030-02-03', '', '── PAGAMENTO ──', 'Pagamento direto ao subempreiteiro: ☐ SIM  ☐ NÃO', 'Fiança pessoal e solidária: ☐ SIM  ☐ NÃO',
      '', '── ASSINATURAS ──', '', 'O dono de obra: _________________________', '', 'O empreiteiro principal: _________________________', '',
      'O subempreiteiro: _________________________', '', trait,
    ])
  })
})

describe("l'analyse d'un dossier", () => {
  const requetes = vi.fn()
  const repondre = (corps: unknown, status = 200) => requetes.mockImplementation(async () => Response.json(corps, { status }))
  const lancer = async () => {
    await appuyer('Analyse DCE / IA')
    ecrire('Titre du marché *', ' École ')
    ecrire('Description du projet *', 'Ravalement')
    ecrire('Type de projet', 'VRD')
    ecrire('Budget estimé (€)', '1200.5')
    ecrire('Date limite de remise', '2030-06-01')
    ecrire('Lots (1 par ligne)', 'Peinture\n\n  Façade  ')
    await appuyer(/Lancer l'analyse IA/)
  }
  beforeEach(() => {
    requetes.mockReset()
    vi.spyOn(globalThis, 'fetch').mockImplementation(requetes)
  })

  it('enregistre l’analyse en cours, envoie le dossier, puis enregistre et ouvre le résultat', async () => {
    repondre({ analysis: { scoring: { technique: 72, prix: 0 }, strategie: 'Réponse', exigences: { delai: 3 } } })
    const c = ouvrir()
    await lancer()
    expect(etat.add.mock.calls).toEqual([['dce_analyses', { titre: ' École ', country: 'FR', projectType: 'VRD', status: 'pending' }]])
    const [url, init] = requetes.mock.lastCall as [string, RequestInit]
    expect([url, init.method, init.headers]).toEqual(['/api/dce-analyse', 'POST', { 'Content-Type': 'application/json', Authorization: 'Bearer jeton-essai' }])
    // La route attend « intitule » et refuse donc cet envoi ; l'écran actuel garde ce défaut.
    expect(JSON.parse(String(init.body))).toEqual({
      country: 'FR', projectType: 'VRD', projectDescription: 'Ravalement', budget: 1200.5, deadline: '2030-06-01',
      lots: [{ numero: '1', designation: 'Peinture' }, { numero: '2', designation: 'Façade' }],
    })
    expect(etat.update.mock.calls).toEqual([['dce_analyses', 'nouveau', { result: { scoring: { technique: 72, prix: 0 }, strategie: 'Réponse', exigences: { delai: 3 } }, status: 'done' }]])
    expect([...c.querySelectorAll('.v5-kpi-v')].map((e) => propre(e.textContent))).toEqual(['72/100', '—/100', '—%'])
    expect([...c.querySelectorAll('.v5-card')].map((e) => propre(e.textContent))).toEqual(['Exigences{ "delai": 3 }', 'Stratégie de réponseRéponse'])
    await appuyer('← Retour')
    expect(champ('Titre du marché *').value).toBe(' École ')
  })

  it.each([
    ['le refus du serveur', () => repondre({ error: 'Budget manquant' }, 400), 'Budget manquant'],
    ['une réponse sans analyse', () => repondre({}), 'Erreur inconnue'],
    ['une panne du réseau', () => requetes.mockRejectedValue(new TypeError('Failed to fetch')), 'TypeError: Failed to fetch'],
  ])('enregistre et montre %s', async (_nom, preparer, error) => {
    preparer()
    const c = ouvrir()
    await lancer()
    expect(etat.update.mock.calls).toEqual([['dce_analyses', 'nouveau', { result: { error }, status: 'error' }]])
    expect(propre(c.querySelector('.v5-al.err')?.textContent)).toBe(error)
  })

  it('analyse non créée : rien ne part ; sans titre ou sans description : le bouton est grisé', async () => {
    etat.add.mockResolvedValue(null)
    ouvrir()
    await lancer()
    expect(requetes).not.toHaveBeenCalled()
    ecrire('Titre du marché *', '  ')
    expect(screen.getByRole('button', { name: /Lancer l'analyse IA/ })).toBeDisabled()
  })

  it('attend la réponse bouton grisé, puis revient à l’onglet de l’analyse', async () => {
    let finir: (reponse: Response) => void = () => {}
    requetes.mockImplementation(() => new Promise<Response>((fini) => { finir = fini }))
    ouvrir()
    await lancer()
    expect(screen.getByRole('button', { name: /Analyse en cours/ })).toBeDisabled()
    await appuyer('Mémoire technique')
    await act(async () => { finir(Response.json({ analysis: { strategie: 'Réponse' } })) })
    expect(screen.getByText('Stratégie de réponse')).toBeInTheDocument()
  })

  it('seule une analyse terminée s’ouvre', async () => {
    etat.tables.dce_analyses = [analyse('1', { status: 'error', result: { error: 'Panne' } }), analyse('2')]
    ouvrir()
    await appuyer('Analyse DCE / IA')
    fireEvent.click(screen.getByText('Analyse 1'))
    expect(screen.queryByRole('button', { name: '← Retour' })).toBeNull()
    fireEvent.click(screen.getByText('Analyse 2'))
    expect(screen.getByRole('button', { name: '← Retour' })).toBeInTheDocument()
  })
})

describe('le mémoire technique et la liste de contrôle', () => {
  const rubriques = (c: HTMLElement) => [...c.querySelectorAll('.v5-card')].slice(0, -1).map((carte) => [
    carte.querySelector('.v5-st')?.textContent, carte.querySelectorAll('input').length, propre(carte.querySelector('label')?.textContent)])

  it.each([
    ['FR', 'fr', 'Checklist dépôt', [['Administratif', 9, 'DC1 — Lettre de candidature'], ['Technique', 7, 'Mémoire technique complet'], ['Financier', 5, 'DPGF / BPU complété'], ['Avant dépôt', 6, 'Signature du candidat sur tous les documents']],
      [['Habilitação', 6, 'Alvará de construção válido'], ['Técnico', 6, 'Memória descritiva técnica'], ['Financeiro', 4, 'Mapa de quantidades preenchido'], ['Antes da submissão', 4, 'Assinaturas em todos os documentos']]],
    ['PT', 'pt', 'Lista de verificação', [['Administrativo', 9, 'Carta de candidatura'], ['Proposta técnica', 7, 'Memória descritiva completa'], ['Proposta financeira', 5, 'Mapa de quantidades e lista de preços unitários preenchidos'], ['Antes do envio', 6, 'Assinatura do candidato em todos os documentos']],
      [['Habilitação', 6, 'Alvará de construção válido'], ['Técnico', 6, 'Memória descritiva técnica'], ['Financeiro', 4, 'Mapa de quantidades preenchido'], ['Antes da submissão', 4, 'Assinaturas em todos os documentos']]],
    ['PT', 'fr', 'Checklist dépôt', null,
      [['Habilitation', 6, 'Alvará de construction en cours de validité'], ['Dossier technique', 6, 'Mémoire descriptif technique'], ['Dossier financier', 4, 'Bordereau des quantités complété'], ['Avant la remise', 4, 'Signatures sur tous les documents']]],
  ] as const)('société %s, écran en %s : les listes des deux pays', async (pays, locale, onglet, france, portugal) => {
    etat.locale = locale
    const c = ouvrir({ pays })
    await appuyer(onglet)
    await appuyer('Portugal')
    expect(rubriques(c)).toEqual(portugal)
    await appuyer(/^Fran(ce|ça)$/)
    if (france) expect(rubriques(c)).toEqual(france)
    expect(c.querySelectorAll('input:checked')).toHaveLength(0)
  })

  it('compte les cases cochées, et les garde d’un pays à l’autre', async () => {
    const c = ouvrir()
    await appuyer('Checklist dépôt')
    fireEvent.click(screen.getByLabelText('DQE si demandé'))
    const carte = screen.getByText('Financier').closest<HTMLElement>('.v5-card')!
    expect(within(carte).getByText('1/5')).toBeInTheDocument()
    expect(propre(c.querySelector('.v5-card:last-child')?.textContent)).toBe('Progression globale4%')
    await appuyer('Portugal')
    expect(propre(c.querySelector('.v5-card:last-child')?.textContent)).toBe('Progression globale0%')
    await appuyer('France')
    expect(screen.getByLabelText('DQE si demandé')).toBeChecked()
  })

  it.each([
    ['FR', 'fr', 'certifications (Qualibat, RGE…)', 'nuisances sonores, PPSPS,', 'du CCTP et'],
    ['PT', 'fr', 'certifications (alvará)', 'nuisances sonores, plan de sécurité et de santé,', 'du cahier des charges et'],
    ['PT', 'pt', 'certificações (alvará)', 'ruído, plano de segurança e saúde,', 'do caderno de encargos e'],
    ['FR', 'pt', 'certificações (Qualibat, RGE…)', 'ruído, plano de segurança (PPSPS),', 'do caderno de encargos (CCTP) e'],
  ] as const)('mémoire d’une société %s, écran en %s : huit parties, pièces du pays', async (pays, locale, certifications, securite, cahier) => {
    etat.locale = locale
    const c = ouvrir({ pays })
    await appuyer(locale === 'fr' ? 'Mémoire technique' : 'Memória descritiva')
    expect(c.querySelectorAll('.v5-card > div:not(.v5-st)')).toHaveLength(8)
    expect(propre(c.textContent)).toContain(certifications)
    expect(propre(c.textContent)).toContain(securite)
    expect(propre(c.querySelector('.v5-al.warn')?.textContent)).toContain(cahier)
  })
})
