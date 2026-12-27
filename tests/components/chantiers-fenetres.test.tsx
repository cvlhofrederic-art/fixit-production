/**
 * Fenêtres de l'écran Chantiers du design final (components/dashboard/final/chantiers) : créer, modifier, prolonger, supprimer,
 * documents pour l'équipe, associer un devis. Montées avec leur vraie logique ; seuls le serveur et la base sont simulés.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'

vi.mock('@/lib/supabase', async () => (await import('../helpers/serveur-chantiers')).baseSimulee())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

import { toast } from 'sonner'
import { bouton, cliquer, deplier, DOCUMENTS, GARAGE, MEMBRES, ouvrir, preparer, ranger, VILLA, type Langue, type Props } from '../helpers/chantiers-finaux'
import { ferme, paroles, propre } from '../helpers/ecran-final'
import { etat } from '../helpers/serveur-chantiers'

beforeEach(preparer)
afterEach(ranger)

const fenetre = () => screen.getByRole('dialog')
const fenetreOuverte = () => screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')
const champ = (nom: string | RegExp) => within(fenetre()).getByLabelText<HTMLInputElement>(nom)
const dans = (nom: string | RegExp) => within(fenetre()).getByRole('button', { name: nom })
const taper = async (element: HTMLElement, value: string) => { await act(async () => { fireEvent.change(element, { target: { value } }) }) }
const texte = () => propre(fenetreOuverte()?.textContent) ?? ''
const succes = () => vi.mocked(toast.success).mock.calls.map(([message]) => message)
const derniereEcriture = () => etat.ecritures[etat.ecritures.length - 1]
/** Case du calendrier de ce jour : « 2 » et le nombre de personnes attendues. */
const caseDu = (jour: string) => fenetre().querySelector(`[data-jour="${jour}"]`) as HTMLElement
const DEVIS = [
  { id: 'd-7', numero: 'ORC-7', client_name: 'Cliente Beta', client_address: '', total_ht_cents: 300_000, items: [], created_at: '2026-11-01', status: 'sent', lieu_intervention: 'Rua Nova 2, 4700-010 Braga' },
  { id: 'd-9', numero: 'ORC-9', client_name: 'Cliente Alfa', client_address: '', total_ht_cents: 120_000, items: [], created_at: '2026-11-02', status: 'accepted' },
  { id: 'd-8', numero: 'ORC-8', client_name: 'Cliente Gama', client_address: '', total_ht_cents: 50_000, items: [], created_at: '2026-11-03', status: 'sent' },
]
/** La base a ces devis, encore sans chantier ; une liaison réussit. */
const avecDesDevis = () => {
  etat.supabase = (requete) => {
    if (requete.includes('.update(')) return [{ id: 'lié' }]
    return requete.startsWith('devis.') && !requete.includes('chantier_id","is",null') ? DEVIS : []
  }
}
async function modifier(langue: Langue = 'pt', reference = 'CH-005', plus: Parameters<typeof ouvrir>[1] = {}) {
  const ecran = await ouvrir(langue, plus)
  await deplier(reference)
  await cliquer(bouton(langue === 'pt' ? 'Editar' : 'Modifier'))
  return ecran
}

describe('nouveau chantier', () => {
  it('créé : enregistré « En attente », annoncé, puis montré dans la liste malgré le filtre', async () => {
    await ouvrir()
    await cliquer(bouton(/^Concluídas/))
    await cliquer(bouton('Nova obra'))
    await taper(champ(/^Nome da obra/), 'Moradia nova')
    await taper(champ('Cliente / Dono de obra'), 'Cliente livre')
    await taper(champ('Valor s/ IVA (€)'), '2500.50')
    await cliquer(dans('Criar obra'))
    expect(etat.ecritures[0]).toMatchObject({ action: 'insert', data: { titre: 'Moradia nova', client: 'Cliente livre', statut: 'En attente' } })
    expect(succes()).toEqual(['Obra criada'])
    expect(fenetreOuverte()).toBeNull()
    expect(document.querySelector('tr.ob-r.ax-h')?.textContent).toContain('Moradia nova')
    expect(document.querySelector('.ob-det')).not.toBeNull()
  })

  it('sans nom : la fenêtre le demande et y met le curseur ; une ville vide n’empêche rien', async () => {
    await ouvrir('fr')
    await cliquer(bouton('Nouveau chantier'))
    await cliquer(dans('Créer un chantier'))
    expect(screen.getByRole('alert')).toHaveTextContent('Indiquez le nom du chantier.')
    expect(champ(/^Nom du chantier/)).toHaveFocus()
    expect(etat.ecritures).toHaveLength(0)
    await taper(champ(/^Nom du chantier/), 'Maison')
    expect(screen.queryByRole('alert')).toBeNull()
    await cliquer(dans('Créer un chantier'))
    expect(etat.ecritures).toHaveLength(1)
  })

  it('refusé : la raison s’affiche, la fenêtre et la saisie restent ; rien n’est annoncé', async () => {
    await ouvrir()
    await cliquer(bouton('Nova obra'))
    await taper(champ(/^Nome da obra/), 'Moradia nova')
    etat.refus = 'Limite atingido'
    await cliquer(dans('Criar obra'))
    expect(toast.error).toHaveBeenCalled()
    expect(champ(/^Nome da obra/)).toHaveValue('Moradia nova')
    expect(succes()).toEqual([])
  })

  it('fermée puis rouverte : la saisie revient et cela se dit ; « Recomeçar do zero » la vide ; créée, elle ne revient plus', async () => {
    await ouvrir()
    await cliquer(bouton('Nova obra'))
    expect(texte()).not.toContain('Recomeçar')
    await taper(champ(/^Nome da obra/), 'Moradia nova')
    await cliquer(dans('Fechar'))
    await cliquer(bouton('Nova obra'))
    expect(champ(/^Nome da obra/)).toHaveValue('Moradia nova')
    await cliquer(dans('Recomeçar do zero'))
    expect(champ(/^Nome da obra/)).toHaveValue('')
    await taper(champ(/^Nome da obra/), 'Outra obra')
    await cliquer(dans('Criar obra'))
    await cliquer(bouton('Nova obra'))
    expect(champ(/^Nome da obra/)).toHaveValue('')
    expect(texte()).not.toContain('Recomeçar')
  })

  it('d’après un devis : ses champs se remplissent, et il est rattaché au chantier créé', async () => {
    avecDesDevis()
    await ouvrir()
    await cliquer(bouton('Nova obra'))
    const devis = champ('Importar de um orçamento existente')
    expect(within(devis).getAllByRole('option').map((e) => propre(e.textContent))).toEqual([
      'Sem orçamento', 'ORC-7 · Cliente Beta · 3 000 € · Enviado', 'ORC-9 · Cliente Alfa · 1 200 € · Aceite', 'ORC-8 · Cliente Gama · 500 € · Enviado',
    ])
    await taper(devis, 'd-9')
    expect(champ('Cliente / Dono de obra')).toHaveValue('Cliente Alfa')
    expect(champ('Valor s/ IVA (€)')).toHaveValue(1_200)
    await taper(champ(/^Nome da obra/), 'Moradia nova')
    await cliquer(dans('Criar obra'))
    expect(succes()).toContain('Obra criada')
    expect(vi.mocked(toast.success).mock.calls.concat(vi.mocked(toast.info).mock.calls).join(' ')).toContain('ORC-9')
  })

  it('devis fermés à ce compte : pas de liste où en choisir un', async () => {
    await ouvrir('pt', { droits: ferme({ ecrans: ['devis'], modules: ['devis'] }) })
    await cliquer(bouton('Nova obra'))
    expect(within(fenetre()).queryByLabelText('Importar de um orçamento existente')).toBeNull()
  })

  it('« Sans devis » : le chantier ne sera pas rattaché, les champs remplis restent', async () => {
    avecDesDevis()
    await ouvrir('fr')
    await cliquer(bouton('Nouveau chantier'))
    const devis = champ('Importer depuis un devis existant')
    await taper(devis, 'd-9')
    await taper(devis, '')
    expect(devis).toHaveValue('')
    expect(champ("Client / Maître d'ouvrage")).toHaveValue('Cliente Alfa')
  })

  it('dépenses : à saisir une fois le chantier créé, et cela se dit ; comptabilité fermée, rien', async () => {
    const { unmount } = await ouvrir('fr')
    await cliquer(bouton('Nouveau chantier'))
    expect(texte()).toContain('Créez le chantier, puis rouvrez-le')
    unmount()
    await ouvrir('fr', { droits: ferme({ modules: ['compta_btp'] }) })
    await cliquer(bouton('Nouveau chantier'))
    expect(texte()).not.toContain('Dépenses du chantier')
  })

  it('demandé par la recherche rapide : la fenêtre s’ouvre ; une fenêtre déjà ouverte reste, avec sa saisie', async () => {
    const { changer } = await ouvrir('pt', { creationDemandee: true })
    expect(fenetre()).toHaveAccessibleName('Nova obra')
    await cliquer(dans('Fechar'))
    await changer({ creationDemandee: false })
    await deplier('CH-005')
    await cliquer(bouton('Editar'))
    await taper(champ(/^Nome da obra/), 'A meio')
    await changer({ creationDemandee: true })
    expect(fenetre()).toHaveAccessibleName('Editar obra')
    expect(champ(/^Nome da obra/)).toHaveValue('A meio')
  })

  it('en français : pas un mot de portugais', async () => {
    await ouvrir('fr')
    await cliquer(bouton('Nouveau chantier'))
    const portugais = /\b(obras?|atraso|dias?|orçamento|valor|equipa|morada|feriado|nenhum|cidade|guardar|adicionar)\b/i
    expect(paroles(fenetre()).filter((mot) => portugais.test(mot))).toEqual([])
  })
})

describe('période du chantier', () => {
  it('début et durée donnent la fin ; la fin se change aussi à la main, et le résumé suit', async () => {
    await ouvrir('fr')
    await cliquer(bouton('Nouveau chantier'))
    expect(champ(/^Durée/)).toBeDisabled()
    expect(texte()).toContain("Durée : indiquez d'abord la date de début")
    await taper(champ('Date de début'), '2027-02-01')
    await taper(champ(/^Durée/), '3')
    expect(champ('Date de fin')).toHaveValue('2027-02-03')
    expect(texte()).toContain('Durée : 3 jours ouvrés · Lun à ven · fin le Mer 03/02/2027')
    // Vidée pour être retapée, la durée ne se remplit pas toute seule ; quittée vide, elle revient.
    await taper(champ(/^Durée/), '')
    expect(champ(/^Durée/)).toHaveValue(null)
    fireEvent.blur(champ(/^Durée/))
    expect(champ(/^Durée/)).toHaveValue(3)
    await taper(champ('Date de fin'), '2027-02-05')
    expect(texte()).toContain('Durée : 5 jours ouvrés')
    await taper(champ('Date de fin'), '2027-01-05')
    expect(texte()).toContain('la date de fin est avant la date de début')
  })

  it('fiche laissée avec une fin seule : le début d’un autre chantier, changé entre-temps, ne la déplace pas', async () => {
    await ouvrir()
    await cliquer(bouton('Nova obra'))
    await taper(champ(/^Data de fim/), '2027-01-29')
    await cliquer(dans('Fechar'))
    await deplier('CH-005')
    await cliquer(bouton('Editar'))
    await taper(champ(/^Data de início/), '2026-12-01')
    await cliquer(dans('Fechar'))
    await cliquer(bouton('Nova obra'))
    await taper(champ(/^Data de início/), '2027-01-04')
    expect(champ(/^Data de fim/)).toHaveValue('2027-01-29')
  })

  it('samedi travaillé : le nombre de jours reste et la fin avance ; le dernier jour coché ne se retire pas', async () => {
    await ouvrir()
    await cliquer(bouton('Nova obra'))
    await taper(champ('Data de início'), '2027-02-05')
    await taper(champ(/^Duração/), '2')
    expect(champ('Data de fim')).toHaveValue('2027-02-08')
    await cliquer(champ(/^sábado/i))
    expect(champ('Data de fim')).toHaveValue('2027-02-06')
    for (const jour of [/^segunda/i, /^terça/i, /^quarta/i, /^quinta/i, /^sexta/i]) await cliquer(champ(jour))
    expect(champ(/^sábado/i)).toBeDisabled()
  })
})

describe('client du chantier', () => {
  it('renommé : ses factures sans chantier ne compteront plus ici, et cela se dit ; une majuscule n’y change rien', async () => {
    await modifier('fr', 'CH-004', { documents: [{ ...DOCUMENTS[0], chantierId: null, clientName: 'Cliente Beta' }] as unknown as Props['documents'] })
    const client = champ("Client / Maître d'ouvrage")
    expect(client).not.toHaveAccessibleDescription(/ancien client/)
    await taper(client, 'Autre client')
    expect(client).toHaveAccessibleDescription(/au nom de l'ancien client, ne compteront plus pour ce chantier/)
    await taper(client, 'cliente beta')
    expect(client).not.toHaveAccessibleDescription(/ancien client/)
  })

  it('renommé quand ses factures disent leur chantier : rien ne se détache, rien à dire', async () => {
    await modifier()
    await taper(champ('Cliente / Dono de obra'), 'Outro cliente')
    expect(champ('Cliente / Dono de obra')).not.toHaveAccessibleDescription(/cliente anterior/)
  })
})

describe('adresse et position', () => {
  it('code postal du pays du chantier ; « Localizar GPS » attend une adresse', async () => {
    await ouvrir()
    await cliquer(bouton('Nova obra'))
    expect(champ('Código postal')).toHaveAttribute('placeholder', '0000-000')
    expect(dans('Localizar GPS')).toBeDisabled()
    await taper(champ('Cidade'), 'Braga')
    expect(dans('Localizar GPS')).toBeEnabled()
    expect(texte()).toContain('Sem posição GPS')
  })

  it('alerte météo sans position GPS : aucune ne partirait, et cela se dit', async () => {
    await modifier('fr')
    expect(texte()).toContain('41.15000, -8.61000')
    const note = /GPS[^.]*(alerte|position)/
    expect(fenetre().querySelector('output.cap')).toBeNull()
    await cliquer(dans('Fermer'))
    await deplier('CH-004')
    await cliquer(within(document.querySelector('tr[data-for="c-garage"]') as HTMLElement).getByRole('button', { name: 'Modifier' }))
    expect(fenetre().querySelector('output.cap')?.textContent).toMatch(note)
    expect(champ('Alerte météo par notification')).toBeChecked()
  })

  it('adresse d’un devis : à choisir dans la liste, elle remplit la fiche', async () => {
    avecDesDevis()
    await modifier()
    await cliquer(dans('Importar morada de um orçamento'))
    const choix = champ('Orçamento cuja morada importar')
    expect(within(choix).getAllByRole('option')).toHaveLength(2)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await taper(choix, 'd-7')
    expect(champ('Código postal')).toHaveValue('4700-010')
    expect(champ('Cidade')).toHaveValue('Braga')
  })

  it('adresse corrigée d’un chantier déjà placé : garder sa position se demande, et renoncer n’enregistre rien', async () => {
    await modifier()
    await taper(champ('Morada da obra'), 'Rua do Ensaio 3')
    const question = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await cliquer(dans('Guardar'))
    expect(question).toHaveBeenCalledTimes(2)
    expect(etat.ecritures).toHaveLength(0)
    question.mockReturnValue(true)
    await cliquer(dans('Guardar'))
    expect(derniereEcriture()).toMatchObject({ action: 'update', id: 'c-villa', data: { adresse: 'Rua do Ensaio 3' } })
    expect(derniereEcriture().data).not.toHaveProperty('latitude')
  })
})

describe('équipe', () => {
  it('chacun avec son métier et son coût ; coché, ses jours de venue et le coût par jour de l’équipe', async () => {
    await modifier('fr', 'CH-004')
    const [paulo, joao] = fenetre().querySelectorAll('.ob-cw')
    expect(propre(paulo.textContent)).toMatch(/Paulo DuarteOuvrier[\d ,]+ €\/jour$/)
    expect(propre(joao.textContent)).toMatch(/João PeixotoChef d'équipe.*Vient :LunMarMerJeuVen$/)
    expect(texte()).toMatch(/1 employé sélectionné · Coût\/jour : [\d ,]+ €/)
    await cliquer(champ(/Paulo Duarte/))
    expect(texte()).toContain('2 employés sélectionnés')
    await cliquer(within(paulo as HTMLElement).getByRole('button', { name: /^vendredi$/i }))
    await cliquer(dans('Enregistrer'))
    expect(derniereEcriture().data).toMatchObject({ membres_ids: ['m-jean', 'm-paul'], jours_travail: { sauf: { 'm-paul': [5] } } })
  })

  it('parti ou supprimé, mais encore dans l’équipe : montré pour pouvoir être retiré', async () => {
    etat.base.membres = [MEMBRES[1], { ...MEMBRES[0], actif: false }]
    etat.base.chantiers = [{ ...VILLA, membres_ids: ['m-paul', 'm-jean', 'm-disparu'] }]
    await modifier('pt', 'CH-001')
    expect(texte()).toContain('Paulo Duarte · inativo · desmarque para o retirar')
    await cliquer(champ('Colaborador removido · desmarque para o retirar'))
    expect(texte()).not.toContain('Colaborador removido')
  })

  it('employés non lus : personne ne passe pour supprimé', async () => {
    etat.base.membres = null
    await modifier()
    expect(texte()).toContain('Colaboradores não carregados')
    expect(texte()).not.toMatch(/removido|Custo\/dia/)
  })
})

describe('équipe par jour', () => {
  it('un jour se retouche puis se rétablit ; la case le montre et les noms se lisent', async () => {
    await modifier()
    const vendredi = () => caseDu('2026-12-04')
    expect(propre(vendredi().textContent)).toBe('42')
    expect(vendredi()).toHaveAccessibleName('Sex 04/12/2026: Paulo Duarte, João Peixoto')
    await cliquer(vendredi())
    const equipe = within(fenetre()).getByRole('group', { name: /^Equipa de Sex 04\/12\/2026/ })
    await cliquer(within(equipe).getByLabelText(/Paulo Duarte$/))
    expect(vendredi().className).toBe('cd alt sel tem')
    expect(propre(vendredi().textContent)).toBe('41')
    await cliquer(dans(/^Repor a equipa habitual/))
    expect(vendredi().className).toBe('cd sel tem')
    await cliquer(vendredi())
    expect(within(fenetre()).queryByRole('group', { name: /^Equipa de / })).toBeNull()
  })

  it('jour férié travaillé : il se choisit, quelqu’un y est mis, et le clavier y reste', async () => {
    await modifier('fr')
    const ferie = () => caseDu('2026-12-01')
    expect(ferie().parentElement?.className).toBe('cd fer')
    expect(ferie()).toHaveAccessibleName(/^Mar 01\/12\/2026\s: Férié · /)
    await cliquer(ferie())
    expect(ferie()).toHaveFocus()
    await cliquer(within(within(fenetre()).getByRole('group', { name: /^Équipe du Mar 01\/12\/2026/ })).getByLabelText(/João Peixoto$/))
    expect(propre(ferie().textContent)).toBe('11')
    await cliquer(dans('Enregistrer'))
    expect(derniereEcriture()).toMatchObject({ data: { equipe_par_jour: { '2026-12-01': ['m-jean'] } } })
  })

  it('mois entiers, et rien à choisir hors du chantier', async () => {
    await modifier()
    expect([...fenetre().querySelectorAll('.calm > b')].map((e) => e.textContent)).toEqual(['Novembro 2026', 'Dezembro 2026'])
    expect(caseDu('2026-11-29')).toBeNull()
    expect(fenetre().querySelectorAll('.cal-ms [data-jour]')).toHaveLength(5)
  })

  it('jour pointé : qui, combien d’heures, et où cela se corrige', async () => {
    etat.base.pointages = [{ id: 'p-1', chantier_id: 'c-villa', membre_id: 'm-paul', employe: 'Paulo Duarte', date: '2026-11-30', heures_travaillees: 7.5 }]
    await modifier()
    expect(propre(caseDu('2026-11-30').textContent)).toBe('302')
    await cliquer(caseDu('2026-11-30'))
    expect(texte()).toContain('Paulo Duarte 7,5 h + João Peixoto (previsto, sem ponto) — registo de ponto (corrige-se em Registo de horas)')
  })
})

describe('dépenses du chantier', () => {
  const zone = () => within(fenetre()).getByRole('group', { name: /^(Despesas da obra|Dépenses du chantier)/ })
  const lignes = () => within(zone()).queryAllByRole('listitem').map((e) => [...e.querySelectorAll('.dsp > *')].map((c) => propre(c.textContent)))
  const AREIA = { id: 'x-1', chantier_id: 'c-villa', label: 'Areia', category: 'materiaux', amount: 100, date: '2026-12-01', notes: 'Valor pago (com IVA 23%): 123,00 €' }
  const CONTA = { id: 'conta:1', chantier_id: 'c-villa', label: 'Gasóleo', category: 'carburant', amount: 40, date: '2026-12-01', notes: null, origine: 'conta', employe: 'Paulo Duarte', valeur_paga: 49.2 }

  it('chacune avec ce qui a été payé et sa taxe, dans la langue de l’écran ; une note de frais ne se supprime pas ici', async () => {
    etat.base.depenses = [AREIA, { ...AREIA, id: 'x-2', label: '', category: 'inconnue', notes: 'Cartão', amount: 10, date: 'abîmée' }, CONTA]
    await modifier('fr')
    expect(lignes()).toEqual(expect.arrayContaining([
      ['Areia', '123 €', 'TTC, TVA 23 %', '01/12/2026'], ['inconnue', '10 €', 'HT', ''], ['Gasóleo', '49,20 €', 'Note de frais · Paulo Duarte', '01/12/2026'],
    ]))
    expect(within(zone()).getAllByRole('button', { name: /^Supprimer la dépense/ })).toHaveLength(2)
    expect([...zone().querySelectorAll<HTMLElement>('.dsp')].map((e) => propre(e.title))).toEqual(expect.arrayContaining([
      'Matériaux · 100 € HT', 'inconnue · 10 € HT · Cartão', 'Carburant · 40 € HT · Elle se corrige dans Notes de frais.',
    ]))
    expect(propre(zone().textContent)).toContain('Total HT : 150 € (matériaux 100 € · carburant 40 € · ')
  })

  it('saisie sans description en portugais : son type se lit en français', async () => {
    etat.base.depenses = [{ ...AREIA, label: 'Materiais' }]
    await modifier('fr')
    expect(lignes()[0][0]).toBe('Matériaux')
  })

  it('ajout : Entrée l’enregistre tout de suite, sans enregistrer la fiche', async () => {
    await modifier()
    await taper(champ('Valor pago (€)'), '1.230,00')
    expect(propre(zone().textContent)).toContain('Conta 1 000 € (os 230 € de IVA recuperável não contam).')
    await taper(champ('Descrição da despesa'), 'Tijolo')
    await act(async () => { fireEvent.keyDown(champ('Descrição da despesa'), { key: 'Enter' }) })
    expect(etat.ecritures).toHaveLength(1)
    expect(etat.ecritures[0]).toMatchObject({ action: 'insert', data: { chantier_id: 'c-villa', label: 'Tijolo', amount: 1_000, category: 'materiaux' } })
    expect(champ('Valor pago (€)')).toHaveValue('')
    expect(lignes()).toHaveLength(1)
  })

  it('montant illisible ou absent : rien ne part, et cela se dit', async () => {
    await modifier('fr')
    await cliquer(dans('Ajouter'))
    expect(champ('Montant payé (€)')).toBeInvalid()
    await taper(champ('Montant payé (€)'), 'douze')
    await cliquer(dans('Ajouter'))
    expect(propre(zone().textContent)).toContain('Indiquez un montant valide et une date.')
    expect(etat.ecritures).toHaveLength(0)
  })

  it('tapée mais pas ajoutée : enregistrer la fiche le dit au lieu de la perdre', async () => {
    await modifier()
    await taper(champ('Valor pago (€)'), '50')
    await cliquer(dans('Guardar'))
    expect(screen.getByRole('alert')).toHaveTextContent('ainda não foi adicionada')
    expect(champ('Valor pago (€)')).toHaveFocus()
    expect(etat.ecritures).toHaveLength(0)
  })

  it('suppression : demandée sur place ; annulée, rien ne part ; refusée, la question reste', async () => {
    etat.base.depenses = [AREIA]
    await modifier('fr')
    const corbeille = () => dans('Supprimer la dépense Areia')
    const confirmer = () => within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer' })
    corbeille().focus()
    await cliquer(corbeille())
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName(/Supprimer la dépense « Areia »/)
    fireEvent.keyDown(confirmer(), { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(corbeille()).toHaveFocus()
    await cliquer(corbeille())
    etat.refus = 'Refusé'
    await cliquer(confirmer())
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    etat.refus = null
    await cliquer(confirmer())
    expect(derniereEcriture()).toMatchObject({ action: 'delete', id: 'x-1' })
    expect(lignes()).toHaveLength(0)
    // La corbeille a disparu avec sa ligne : le clavier reste dans la fenêtre.
    expect(document.querySelector('.dlg-wrap')?.contains(document.activeElement)).toBe(true)
  })

  it('ajout refusé : les dépenses déjà lues et leur total restent', async () => {
    etat.base.depenses = [AREIA]
    await modifier('fr')
    etat.refus = 'Refusé'
    await taper(champ('Montant payé (€)'), '12')
    await cliquer(dans('Ajouter'))
    expect(champ('Montant payé (€)')).toHaveValue('12')
    expect(propre(zone().textContent)).toContain('Total HT : 100 €')
    expect(propre(zone().textContent)).not.toContain('Non chargé')
  })

  it('liste coupée par le serveur : ce qui est lu se voit, sans total', async () => {
    etat.base.depenses = [AREIA]
    etat.coupees = ['depenses']
    await modifier('fr')
    expect(lignes()).toHaveLength(1)
    expect(propre(zone().textContent)).toContain('Liste incomplète')
    expect(propre(zone().textContent)).not.toContain('Total HT')
  })

  it('non lues : ni liste vide ni estimation', async () => {
    etat.base.depenses = null
    await modifier()
    expect(propre(zone().textContent)).toContain('Não carregado')
    expect(propre(zone().textContent)).not.toMatch(/Total|estimativa/)
  })
})

describe('modifier un chantier', () => {
  it('seul ce qui change part ; rien de changé, rien ne part ; c’est annoncé et la fenêtre se ferme', async () => {
    await modifier('fr')
    await taper(champ('Description'), 'Côté rue')
    await cliquer(dans('Enregistrer'))
    expect(etat.ecritures).toEqual([expect.objectContaining({ id: 'c-villa', data: { description: 'Côté rue' } })])
    expect(succes()).toEqual(['Chantier enregistré'])
    expect(fenetreOuverte()).toBeNull()
    await cliquer(bouton('Modifier'))
    expect(texte()).not.toContain('Revenir à la version enregistrée')
    await cliquer(dans('Enregistrer'))
    expect(etat.ecritures).toHaveLength(1)
  })

  it('pendant l’envoi, ni second envoi ni fermeture', async () => {
    await modifier()
    await taper(champ('Descrição'), 'Lado da rua')
    let repondre = () => undefined as void
    etat.attente = new Promise((resolve) => { repondre = resolve })
    await cliquer(dans('Guardar'))
    fireEvent.submit(fenetre())
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(fenetre()).toBeInTheDocument()
    await act(async () => { repondre() })
    expect(etat.ecritures).toHaveLength(1)
    expect(fenetreOuverte()).toBeNull()
  })

  it('ligne abîmée : sa fiche s’ouvre quand même', async () => {
    etat.base.chantiers = [{ id: 'c-x', titre: null, client: null, adresse: null, description: null, budget: 'à voir', statut: 'inconnu', date_debut: 'hier', date_fin: 5, membres_ids: 'm-paul', equipe_par_jour: 3, jours_travail: [], created_at: null }]
    etat.base.membres = [{ id: 'm-vide' }]
    await modifier('fr', 'CH-001')
    expect(fenetre()).toHaveAccessibleName('Modifier le chantier')
    expect(texte()).toContain('Indiquez les dates de début et de fin')
  })
})

describe('prolonger', () => {
  const prolonger = async (langue: Langue, plus = {}) => {
    await ouvrir(langue, plus)
    await deplier('CH-004')
    await cliquer(bouton(langue === 'pt' ? 'Prolongar' : 'Prolonger'))
  }

  it('fini : le chantier est clôturé d’un geste', async () => {
    await prolonger('pt')
    expect(within(fenetre()).queryByRole('spinbutton')).toBeNull()
    await cliquer(dans('Sim, encerrar a obra'))
    expect(derniereEcriture()).toMatchObject({ id: 'c-garage', data: { statut: 'Terminé' } })
    expect(succes()).toEqual(['Obra encerrada'])
    expect(fenetreOuverte()).toBeNull()
  })

  it('des jours de plus : leur coût et la nouvelle fin se voient avant de valider, depuis aujourd’hui si la fin est passée', async () => {
    await prolonger('fr')
    await cliquer(dans('Non, estimer des jours supplémentaires'))
    expect(champ('Jours ouvrés supplémentaires (1 à 60)')).toHaveFocus()
    await taper(champ('Jours ouvrés supplémentaires (1 à 60)'), '3')
    expect(texte()).toMatch(/Nouveau coût M\.O\.[\d ,]+ €Nouvelle rentabilité-?[\d ,]+ € · -?[\d,]+%/)
    expect(texte()).toMatch(/Fin le 07\/12\/2026 · main-d'œuvre \+[\d ,]+ €/)
    // Une journée de João coûte 315 € : onze du début à la nouvelle fin, dont trois ajoutées.
    const [cout, surcout] = [/M\.O\.([\d ,]+) €/, /\+([\d ,]+) €/].map((motif) => Number(motif.exec(texte())?.[1].replace(/[^\d,]/g, '').replace(',', '.')))
    expect([cout, surcout]).toEqual([3_465, 945])
    await cliquer(within(fenetre()).getByRole('button', { name: 'Prolonger' }))
    expect(derniereEcriture()).toMatchObject({ id: 'c-garage', data: { date_fin: '2026-12-07' } })
    expect(succes()).toEqual(['Chantier prolongé'])
  })

  it('60 jours passent ; refusée par le serveur, la fenêtre reste et rien n’est annoncé', async () => {
    await prolonger('fr')
    await cliquer(dans('Non, estimer des jours supplémentaires'))
    await taper(champ('Jours ouvrés supplémentaires (1 à 60)'), '60')
    etat.refus = 'Réservé au gérant.'
    await cliquer(within(fenetre()).getByRole('button', { name: 'Prolonger' }))
    expect(etat.ecritures).toHaveLength(1)
    expect(fenetreOuverte()).not.toBeNull()
    expect(succes()).toEqual([])
  })

  it.each(['0', '61', '2.5', ''])('« %s » jours : refusé, sans envoi', async (jours) => {
    await prolonger('pt')
    await cliquer(dans('Não, estimar dias suplementares'))
    await taper(champ(/^Dias úteis suplementares/), jours)
    await cliquer(within(fenetre()).getByRole('button', { name: 'Prolongar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Indique entre 1 e 60 dias.')
    expect(etat.ecritures).toHaveLength(0)
  })

  it('employés non lus : aucun coût inventé ; comptabilité fermée : la rentabilité seule manque', async () => {
    const montants = () => [...fenetre().querySelectorAll('.pro-prev b')].map((e) => e.textContent)
    etat.base.membres = null
    await prolonger('fr')
    await cliquer(dans('Non, estimer des jours supplémentaires'))
    expect(montants()).toEqual(['—', '—'])
    expect(texte()).not.toContain('main-d')
  })

  it('comptabilité fermée : la main-d’œuvre se chiffre, pas la rentabilité', async () => {
    await prolonger('fr', { droits: ferme({ modules: ['compta_btp'] }) })
    await cliquer(dans('Non, estimer des jours supplémentaires'))
    const [mo, rentabilite] = [...fenetre().querySelectorAll('.pro-prev b')].map((e) => e.textContent)
    expect(mo).toMatch(/€$/)
    expect(rentabilite).toBe('—')
  })
})

describe('supprimer', () => {
  const supprimer = async (langue: Langue, reference: string) => {
    await ouvrir(langue)
    await deplier(reference)
    await cliquer(bouton(langue === 'pt' ? 'Eliminar' : 'Supprimer'))
  }

  it('déjà facturé : impossible, et la fenêtre dit pourquoi sans rien envoyer', async () => {
    await supprimer('fr', 'CH-005')
    expect(texte()).toContain('Le chantier CH-005 · Terraço · Casa Lilás, Porto a déjà été facturé (FT-7) et ne peut pas être supprimé.')
    expect(within(fenetre()).getAllByRole('button').map((e) => e.getAttribute('aria-label') ?? e.textContent)).toEqual(['Fermer'])
  })

  it('sinon confirmée : elle part une fois, et la ligne disparaît', async () => {
    await supprimer('pt', 'CH-004')
    const question = screen.getByRole('alertdialog')
    expect(propre(question.textContent)).toContain('A obra CH-004 · Garagem será eliminada. Esta ação não pode ser anulada.')
    expect(question.textContent).not.toContain('orçamento')
    const valider = within(question).getByRole('button', { name: 'Eliminar' })
    let repondre = () => undefined as void
    etat.attente = new Promise((resolve) => { repondre = resolve })
    await cliquer(valider)
    await cliquer(valider)
    await act(async () => { repondre() })
    expect(etat.ecritures).toEqual([expect.objectContaining({ action: 'delete', id: 'c-garage' })])
    expect(succes()).toEqual(['Obra eliminada'])
    expect(screen.queryByText('Garagem')).toBeNull()
  })

  it.each([
    [1, 'fr', 'Le devis ORC-0 lié à ce chantier est dissocié : il reste dans Devis, sans chantier.'],
    [2, 'pt', 'Os orçamentos ORC-0, ORC-1 ligados a esta obra ficam desassociados: continuam em Orçamentos, sem obra.'],
  ] as const)('%i devis liés (%s) : ce qu’ils deviennent', async (nombre, langue, attendu) => {
    const lies = Array.from({ length: nombre }, (_, i) => ({ id: `d-${i}`, numero: `ORC-${i}`, client_name: 'X', total_ht_cents: 1, status: 'sent', chantier_id: 'c-garage' }))
    etat.supabase = (requete) => (requete.startsWith('devis.') && requete.includes('chantier_id","is",null') ? lies : [])
    await supprimer(langue, 'CH-004')
    expect(propre(screen.getByRole('alertdialog').textContent)).toContain(attendu)
  })

  it('refusée par le serveur : la raison s’affiche, la fenêtre et le chantier restent', async () => {
    await supprimer('pt', 'CH-004')
    etat.refus = 'Obra com subempreiteiro'
    await cliquer(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar' }))
    expect(toast.error).toHaveBeenCalled()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(succes()).toEqual([])
  })
})

describe('associer un devis', () => {
  const associer = async (langue: Langue) => {
    await ouvrir(langue)
    await deplier('CH-005')
    etat.supabase = (requete) => (requete.includes('.update(') ? [{ id: 'x' }] : DEVIS.map((devis) => ({ ...devis, client_name: devis.id === 'd-8' ? 'CLIENTE ALFA' : 'Cliente Beta' })))
  }

  it('ceux du même client en tête, puis les derniers numéros ; le choix est rattaché', async () => {
    await associer('pt')
    await cliquer(bouton('Associar orçamento'))
    expect(within(champ('Orçamento')).getAllByRole('option').map((e) => (e as HTMLOptionElement).value)).toEqual(['d-8', 'd-9', 'd-7'])
    const demandes: string[] = []
    etat.supabase = (requete) => { demandes.push(requete); return [{ id: 'x' }] }
    await taper(champ('Orçamento'), 'd-7')
    await cliquer(dans('Associar'))
    expect(demandes.find((requete) => requete.includes('.update('))).toContain('.update([{"chantier_id":"c-villa"}]).eq(["id","d-7"])')
    expect(succes()).toEqual(['Orçamento associado à obra'])
    expect(fenetreOuverte()).toBeNull()
  })

  it.each([[49, 49], [50, 51]])('%i devis libres : une liste arrêtée aux plus récents le dit à la fin', async (nombre, options) => {
    etat.supabase = (requete) => (requete.startsWith('devis.') ? Array.from({ length: nombre }, (_, i) => ({ ...DEVIS[0], id: `d-${i}` })) : [])
    await ouvrir('fr')
    await deplier('CH-005')
    await cliquer(bouton('Associer un devis'))
    const choix = within(champ('Devis')).getAllByRole('option')
    expect(choix).toHaveLength(options)
    expect(choix[options - 1].hasAttribute('disabled')).toBe(options > nombre)
    expect(texte().includes('Seulement les 50 devis les plus récents')).toBe(options > nombre)
  })

  it('aucun devis libre : cela se dit, et rien ne se valide', async () => {
    await associer('fr')
    etat.supabase = () => []
    await cliquer(bouton('Associer un devis'))
    expect(champ('Devis')).toHaveDisplayValue('Aucun devis à associer')
    expect(dans('Associer')).toBeDisabled()
  })

  it('liaison refusée : la fenêtre reste', async () => {
    await associer('fr')
    await cliquer(bouton('Associer un devis'))
    etat.supabase = () => []
    await cliquer(dans('Associer'))
    expect(toast.error).toHaveBeenCalledWith('Erreur lors de la liaison')
    expect(fenetre()).toBeInTheDocument()
  })
})

describe('documents pour l’équipe', () => {
  const PLAN = { id: 'doc-1', chantierId: 'c-villa', categorie: 'planeamento', titre: 'Plano da semana', nomFichier: 'plano.pdf', typeMime: 'application/pdf', taille: 2_048, creeLe: '2026-11-20T10:00:00Z' }
  const documents = async (langue: Langue) => {
    await ouvrir(langue)
    await deplier('CH-005')
    await cliquer(bouton(langue === 'pt' ? 'Documentos para a equipa' : "Documents pour l'équipe"))
  }

  it('ceux du chantier, avec de quoi les ouvrir, les télécharger et les retirer après confirmation', async () => {
    etat.documentsObra = [PLAN]
    await documents('fr')
    expect(texte()).toContain('Plano da semanaAjouté le 20/11/2026 · 2 Ko')
    expect(within(fenetre()).getAllByRole('button', { name: /Plano da semana$/ }).map((e) => e.title)).toEqual(['Télécharger', 'Ouvrir', 'Retirer'])
    await cliquer(dans('Retirer Plano da semana'))
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName("Retirer « Plano da semana » ? L'équipe ne le verra plus. Cette action est définitive.")
    expect(etat.ecritures).toHaveLength(0)
    await cliquer(dans('Retirer'))
    expect(etat.ecritures).toEqual([expect.objectContaining({ method: 'DELETE', adresse: expect.stringContaining('doc-1') })])
    expect(texte()).toContain("Aucun document pour ce chantier pour l'instant.")
  })

  it('envoi : un fichier d’abord ; envoyé, il rejoint la liste et la saisie se vide', async () => {
    await documents('pt')
    await cliquer(dans('Enviar à equipa'))
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha um ficheiro.')
    expect(champ(/^Ficheiro/)).toHaveFocus()
    await act(async () => { fireEvent.change(champ(/^Ficheiro/), { target: { files: [new File(['x'], 'lista.pdf', { type: 'application/pdf' })] } }) })
    await taper(champ('Tipo de documento'), 'materiais')
    await taper(champ('Título (opcional)'), 'Lista de compras')
    await cliquer(dans('Enviar à equipa'))
    expect(etat.ecritures).toEqual([expect.objectContaining({ method: 'POST', obra: 'c-villa', categorie: 'materiais', titre: 'Lista de compras' })])
    expect(texte()).toContain('Lista de compras')
    expect(champ('Título (opcional)')).toHaveValue('')
    expect(fenetre()).toBeInTheDocument()
  })

  it('lecture refusée : la raison et « Réessayer », sans formulaire', async () => {
    etat.documentsObra = null
    await documents('fr')
    expect(within(fenetre()).queryByLabelText('Type de document')).toBeNull()
    etat.documentsObra = [PLAN]
    await cliquer(dans('Réessayer'))
    expect(texte()).toContain('Plano da semana')
  })
})

describe('compte sans la base clients', () => {
  it('le client se tape, sans propositions', async () => {
    etat.clients = [{ id: 'k-1', name: 'Cliente da base' }]
    const { unmount } = await ouvrir()
    await cliquer(bouton('Nova obra'))
    expect(fenetre().querySelectorAll('datalist option')).toHaveLength(1)
    unmount()
    await ouvrir('pt', { droits: ferme({ ecrans: ['clients'] }) })
    await cliquer(bouton('Nova obra'))
    expect(fenetre().querySelectorAll('datalist option')).toHaveLength(0)
    expect(GARAGE.client).toBe('Cliente Beta')
  })
})
