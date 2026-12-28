// Portail client actuel (components/dashboard/btp/PortailClientSection.tsx) : ce qu'il montre et ce qu'il range dans le
// navigateur, relevé sur l'écran avant que sa logique ne passe dans hooks/dashboard/usePortailClient.ts. Liste illisible :
// portail-client-liste-illisible.test.tsx. Données fictives.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const btp = vi.hoisted(() => ({ items: [] as unknown[], loading: false, demandes: [] as unknown[] }))
vi.mock('sonner', () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: (demande: unknown) => {
    btp.demandes.push(demande)
    return { items: btp.items, loading: btp.loading, error: null }
  },
}))

import PortailClientSection from '@/components/dashboard/btp/PortailClientSection'
import { LanguageProvider } from '@/lib/i18n/context'
import { propre } from '../helpers/ecran-final'

type Langue = 'fr' | 'pt'
const CLE = 'fixit_manual_clients_fiche-1'
const MARQUES = 'fixit_portal_states_fiche-1'

const chantier = (id: string, client: string, champs: object = {}) => ({
  id, client, titre: `Travaux ${id}`, adresse: `${id} rue d’Essai`, dateDebut: '2030-01-10', dateFin: '2030-02-20', budget: '1000', statut: 'En cours',
  description: '', equipe: '', ...champs,
})

const element = (langue: Langue, artisanId = 'fiche-1') => (
  <LanguageProvider initialLocale={langue}><PortailClientSection userId="u1" artisanId={artisanId} orgRole="pro_societe" /></LanguageProvider>
)
const ouvrir = (langue: Langue, items: unknown[], artisanId?: string) => {
  btp.items = items
  return render(element(langue, artisanId))
}
const base = () => JSON.parse(localStorage.getItem(CLE) ?? 'null') as Array<Record<string, unknown>> | null
const cartes = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('.pcli-clients > .v5-card')]
const entete = (carte: HTMLElement) => carte.firstElementChild as HTMLElement
const indicateurs = (container: HTMLElement) => [...container.querySelectorAll('.v5-kpi')].map((e) => [...e.children].map((c) => propre(c.textContent)))

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
  Object.assign(btp, { items: [], loading: false, demandes: [] })
})

describe('Portail client actuel : ce qu’il montre', () => {
  it('lit les chantiers de la société', () => {
    ouvrir('fr', [])
    expect(btp.demandes[0]).toEqual({ table: 'chantiers', artisanId: 'fiche-1', userId: 'u1' })
  })

  it.each([
    ['fr', ['Portails actifs|0|sur 2 clients', 'Clients liés à un chantier|2|3 chantier(s) en cours', 'Dernière consultation|—|Aucune consultation']],
    ['pt', ['Portais ativos|0|de 2 clientes', 'Clientes associados a uma obra|2|3 obra(s) em curso', 'Última consulta|—|Nenhuma consulta']],
  ] as const)('%s : un client par nom écrit pareil, dans l’ordre des chantiers, tous statuts compris ; sans client, le chantier n’est à personne', (langue, attendus) => {
    const { container } = ouvrir(langue, [
      chantier('b', 'Rui Faria', { statut: 'Annulé', budget: '200' }), chantier('a', 'Ana Costa'), chantier('c', 'Rui Faria', { budget: 'abc' }), chantier('d', ''),
      chantier('e', 'Rui Faria', { statut: 'Terminé', budget: '50,5' }),
    ])
    expect(indicateurs(container).map((e) => e.join('|'))).toEqual(attendus)
    const lignes = cartes(container).map((carte) => propre(entete(carte).textContent)?.replace(/[RA](?=Rui|Ana)/, ''))
    const [chantiers, type, etat] = langue === 'pt' ? ['obra(s)', 'Particular', 'Inativo'] : ['chantier(s)', 'Particulier', 'Inactif']
    expect(lignes).toEqual([`Rui Faria${type} 3 ${chantiers}250 €${etat}`, `Ana Costa${type} 1 ${chantiers}${langue === 'pt' ? '1000' : '1 000'} €${etat}`])
  })

  it.each([
    ['Syndic du Parc', 'Syndic', 'Administração', 'syndic'], ['Copropriété Bleue', 'Syndic', 'Administração', 'syndic'], ['SCI du Lac', 'Société', 'Empresa', 'societe'],
    ['Bati SAS', 'Société', 'Empresa', 'societe'], ['Dupré SARL', 'Société', 'Empresa', 'societe'], ['Exemplo, Lda', 'Particulier', 'Particular', 'particulier'],
    ['Condomínio Azul', 'Particulier', 'Particular', 'particulier'],
  ])('type deviné sur le nom : %s', (nom, fr, pt, enregistre) => {
    for (const [langue, mot] of [['fr', fr], ['pt', pt]] as const) {
      localStorage.clear()
      const { container } = ouvrir(langue, [chantier('a', nom)])
      expect(container.querySelector('.pcli-clients .v5-badge')).toHaveTextContent(mot)
      expect(base()?.[0].type).toBe(enregistre)
      cleanup()
    }
  })

  it('un clic déplie un seul client à la fois : contacts du chantier, dates brutes, statut dans la langue', () => {
    const { container } = ouvrir('pt', [
      chantier('a', 'Ana Costa', { client_email: 'ana@example.test', client_phone: '900 000 001', dateFin: '', budget: '' }), chantier('b', 'Rui Faria', { statut: 'Terminé' }),
    ])
    const [ana, rui] = cartes(container)
    fireEvent.click(entete(ana))
    expect(propre(ana.children[1].textContent)).toBe('900 000 001 ana@example.test a rue d’EssaiObras associadas (1)Travaux aEm curso a rue d’Essai 2030-01-10 → ?—')
    fireEvent.click(entete(rui))
    expect(ana.children).toHaveLength(1)
    expect(rui).toHaveTextContent('Concluída')
    fireEvent.click(entete(rui))
    expect(rui.children).toHaveLength(1)
  })

  it('l’interrupteur garde sa marque dans le navigateur, sans déplier le client, et fait paraître trois boutons', () => {
    localStorage.setItem(MARQUES, JSON.stringify({ 'Ana Costa': true, Ancien: true }))
    const { container } = ouvrir('fr', [chantier('a', 'Ana Costa'), chantier('b', 'Rui Faria')])
    expect(indicateurs(container)[0][1]).toBe('1')
    fireEvent.click(screen.getByTitle('Activer le portail'))
    expect(cartes(container)[1].children).toHaveLength(1)
    expect(JSON.parse(localStorage.getItem(MARQUES) ?? '')).toEqual({ 'Ana Costa': true, Ancien: true, 'Rui Faria': true })
    fireEvent.click(entete(cartes(container)[0]))
    expect(screen.getAllByRole('button').map((b) => propre(b.textContent))).toEqual(['Apercu portail', 'Copier le lien d\'acces', 'Envoyer l\'invitation'])
    fireEvent.click(screen.getAllByTitle('Desactiver le portail')[0])
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(indicateurs(container)[0][1]).toBe('1')
  })

  it('marques illisibles : aucune', () => {
    localStorage.setItem(MARQUES, '{')
    expect(indicateurs(ouvrir('fr', [chantier('a', 'Ana Costa')]).container)[0][1]).toBe('0')
  })

  it('pendant la lecture, puis sans aucun client', () => {
    btp.loading = true
    const { container, rerender } = ouvrir('fr', [])
    expect(propre(container.textContent)).toBe('Portail clientChargement...')
    btp.loading = false
    rerender(element('fr'))
    expect(container).toHaveTextContent('Vos clients (0)')
    expect(container).toHaveTextContent('Aucun client associe a vos chantiers.')
  })
})

describe('Portail client actuel : clients des chantiers recopiés dans la Base clients', () => {
  it.each([
    ['fr', 'Domicile', 'Siège social', 'Client issu des chantiers BTP'], ['pt', 'Domicílio', 'Sede social', 'Cliente proveniente das obras'],
  ] as const)('%s : ajoutés à la suite, champ pour champ, sans toucher aux fiches déjà là', (langue, domicile, siege, origine) => {
    const deja = [{ id: 'm1', name: 'Ana Costa', phone: '900 000 009', notes: 'à garder', autre: { champ: 1 } }, { id: 'm2', name: 'Vieux client' }]
    localStorage.setItem(CLE, JSON.stringify(deja))
    ouvrir(langue, [
      chantier('a', 'Ana Costa'), chantier('b', 'Dupré SARL', { statut: 'Annulé' }), chantier('c', 'Rui Faria', { client_email: 'rui@example.test', client_phone: '900 000 002' }),
      chantier('d', 'Dupré SARL'), chantier('e', 'Syndic du Parc', { adresse: '' }), chantier('f', 'ana costa'),
    ])
    const id = expect.stringMatching(/^chantier_\d+_[0-9a-z]+$/)
    const liste = base() ?? []
    expect(liste).toEqual([
      ...deja,
      { id, name: 'Dupré SARL', email: '', phone: '', type: 'societe', mainAddress: 'b rue d’Essai', mainAddressLabel: siege, notes: `${origine} (Travaux b, Travaux d)`, source: 'manual' },
      { id, name: 'Rui Faria', email: 'rui@example.test', phone: '900 000 002', type: 'particulier', mainAddress: 'c rue d’Essai', mainAddressLabel: domicile, notes: `${origine} (Travaux c)`, source: 'manual' },
      { id, name: 'Syndic du Parc', email: '', phone: '', type: 'syndic', mainAddress: '', mainAddressLabel: domicile, notes: `${origine} (Travaux e)`, source: 'manual' },
      { id, name: 'ana costa', email: '', phone: '', type: 'particulier', mainAddress: 'f rue d’Essai', mainAddressLabel: domicile, notes: `${origine} (Travaux f)`, source: 'manual' },
    ])
    expect(Object.keys(liste[2])).toEqual(['id', 'name', 'email', 'phone', 'type', 'mainAddress', 'mainAddressLabel', 'notes', 'source'])
    expect(new Set(liste.map((fiche) => fiche.id)).size).toBe(6)
  })

  it('tous déjà dans la base, aucun client, ou fiche inconnue : rien n’est écrit', () => {
    localStorage.setItem(CLE, JSON.stringify([{ id: 'm1', name: 'Ana Costa' }]))
    const ecrire = vi.spyOn(Storage.prototype, 'setItem')
    ouvrir('fr', [chantier('a', 'Ana Costa')])
    ouvrir('fr', [])
    ouvrir('fr', [chantier('b', 'Rui Faria')], '')
    expect(ecrire.mock.calls.filter(([cle]) => cle.startsWith('fixit_manual_clients'))).toEqual([])
  })

  it('une nouvelle lecture n’y revient que si le nombre de clients change', () => {
    const { rerender } = ouvrir('fr', [chantier('a', 'Ana Costa')])
    localStorage.setItem(CLE, '[]')
    btp.items = [chantier('b', 'Rui Faria')]
    rerender(element('fr'))
    expect(base()).toEqual([])
    btp.items = [chantier('a', 'Ana Costa'), chantier('b', 'Rui Faria')]
    rerender(element('fr'))
    expect(base()?.map(({ name }) => name)).toEqual(['Ana Costa', 'Rui Faria'])
  })
})
