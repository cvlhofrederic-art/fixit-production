/**
 * Écran Aide du tableau de bord pro (components/dashboard/AideSection.tsx), rôle par rôle.
 * - Société BTP (pro_societe, design V5), constat coquille-6 de l'audit du 11/11/2026 : le téléphone affiché était un
 *   numéro d'exemple, l'adresse n'était pas celle du site, et « Ouvrir un ticket » annonçait « Ticket créé — réponse
 *   sous 24h » sans rien transmettre. L'Aide donne l'adresse de contact du site (lib/constants.ts) et le bouton ouvre
 *   un e-mail vers elle.
 * - Artisan (design V5), défauts constatés le 06/12/2026 sur origin/main : le même faux ticket, une autre adresse, le
 *   numéro d'exemple, et l'aide de la société BTP (sous-titre « Société BTP », SIRET, DC4, situations de travaux). Même
 *   correction, et sa propre aide, qui suit son menu (choix du 06/12/2026, délégué par Frédéric).
 * - Autres rôles (conciergerie, gestionnaire : design V22), même constat le 06/12/2026 (« +33 1 80 00 00 00 », faux
 *   ticket, autre adresse) : même correction.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { simulerLocation, type LocationSimulee } from '../helpers/simulations-dashboard'

const mocks = vi.hoisted(() => ({ locale: 'fr', toastInfo: vi.fn() }))

vi.mock('@/lib/i18n/context', () => ({ useLocale: () => mocks.locale }))
vi.mock('sonner', () => ({ toast: { info: mocks.toastInfo, error: vi.fn(), success: vi.fn() } }))

import AideSection from '@/components/dashboard/AideSection'
import { CONTACT_EMAIL } from '@/lib/constants'

let lieu: LocationSimulee

beforeEach(() => {
  vi.clearAllMocks()
  mocks.locale = 'fr'
  lieu = simulerLocation('/fr/pro/dashboard/')
})

afterEach(() => {
  lieu.restaurer()
})

function ouvrirToutesLesQuestions() {
  for (const question of document.querySelectorAll<HTMLElement>('.v5-faq-q')) {
    fireEvent.click(question)
  }
}

/** Questions de la FAQ du design V5, dans l'ordre affiché. */
const questions = (c: HTMLElement) => [...c.querySelectorAll('.v5-faq-q > span:first-child')].map(s => s.textContent)

/** Le bouton du support ouvre un e-mail vers l'adresse du site, avec cet objet, sans faux accusé de réception. */
function verifierEmailAuSupport(nomDuBouton: string, objet: string) {
  fireEvent.click(screen.getByRole('button', { name: nomDuBouton }))
  expect(mocks.toastInfo).not.toHaveBeenCalled()
  expect(lieu.navigations).toHaveLength(1)
  const lien = new URL(lieu.navigations[0])
  expect(lien.protocol).toBe('mailto:')
  expect(lien.pathname).toBe(CONTACT_EMAIL)
  expect(lien.searchParams.get('subject')).toBe(objet)
}

describe('Aide — société BTP', () => {
  it('affiche l’adresse de contact du site, sans numéro d’exemple, et « Ouvrir un ticket » écrit à cette adresse', () => {
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="pro_societe" />)

    expect(CONTACT_EMAIL).toBe('contact@vitfix.io')
    expect(container.textContent).toContain(CONTACT_EMAIL)
    expect(container.textContent).not.toContain('04 91 00 00 00')
    expect(container.textContent).not.toContain('support@vitfix.io')
    verifierEmailAuSupport('Ouvrir un ticket', 'Demande d’assistance — Société BTP')
  })

  it('la réponse « Comment contacter le support ? » donne la même adresse, sans téléphone', () => {
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="pro_societe" />)
    fireEvent.click(screen.getByText('Comment contacter le support ?'))
    const reponse = container.querySelector('.v5-faq-a')
    expect(reponse?.textContent).toContain(CONTACT_EMAIL)
    expect(reponse?.textContent).not.toMatch(/Tél|04 91|support@/)
    // Aucune autre réponse ne porte de numéro d'exemple.
    ouvrirToutesLesQuestions()
    expect(container.textContent).not.toContain('04 91 00 00 00')
  })

  it('garde son propre contenu : sous-titre « Société BTP », guide et questions de la société', () => {
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="pro_societe" />)
    expect(container.querySelector('.v5-pg-t p')?.textContent).toBe("Centre d'assistance VITFIX — Société BTP")
    expect(container.textContent).toContain('Complétez votre profil entreprise (SIRET, certifications, effectif)')
    expect(screen.getByText('Comment remplir un formulaire DC4 ?')).toBeInTheDocument()
  })

  it('en portugais : même adresse, et l’e-mail s’ouvre avec un objet en portugais', () => {
    mocks.locale = 'pt'
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="pro_societe" />)
    expect(container.textContent).toContain(CONTACT_EMAIL)
    expect(container.textContent).not.toContain('support@vitfix.io')
    verifierEmailAuSupport('Abrir pedido de suporte', 'Pedido de assistência: empresa de construção')
  })

  it('questions de la société, dans chaque langue', () => {
    const francais = render(<AideSection navigateTo={vi.fn()} orgRole="pro_societe" />)
    expect(questions(francais.container)).toEqual([
      'Comment créer une situation de travaux ?',
      'Comment fonctionne le pointage GPS ?',
      'Comment remplir un formulaire DC4 ?',
      "Comment suivre la rentabilité d'un chantier ?",
      'Comment contacter le support ?',
    ])
    francais.unmount()
    mocks.locale = 'pt'
    const portugais = render(<AideSection navigateTo={vi.fn()} orgRole="pro_societe" />)
    expect(questions(portugais.container)).toEqual([
      'Como criar um auto de medição?',
      'Como funciona o registo de presenças por GPS?',
      'Como preencher um formulário de subempreitada?',
      'Como acompanhar a rentabilidade de uma obra?',
      'Como contactar o suporte?',
    ])
  })

  it('société portugaise lue en français : NIF/NIPC, et un sous-traitant au lieu du DC4 français', () => {
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="pro_societe" pays="PT" />)
    expect(container.textContent).toContain('Complétez votre profil entreprise (NIF/NIPC, certifications, effectif)')
    expect(questions(container)[2]).toBe('Comment enregistrer un sous-traitant ?')
    ouvrirToutesLesQuestions()
    expect(container.textContent).not.toContain('DC4')
  })

  it('société française lue en portugais : son SIRET', () => {
    mocks.locale = 'pt'
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="pro_societe" pays="FR" />)
    expect(container.textContent).toContain('Complete o seu perfil de empresa (SIRET, certificações, colaboradores)')
  })

  it('une seule réponse ouverte à la fois ; un second clic la referme', () => {
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="pro_societe" />)
    const reponses = () => [...container.querySelectorAll('.v5-faq-a')].map((reponse) => reponse.textContent)
    expect(reponses()).toEqual([])
    fireEvent.click(screen.getByText('Comment remplir un formulaire DC4 ?'))
    expect(reponses()).toEqual([expect.stringContaining('format réglementaire des marchés publics')])
    fireEvent.click(screen.getByText('Comment fonctionne le pointage GPS ?'))
    expect(reponses()).toEqual([expect.stringContaining('Chaque employé pointe')])
    fireEvent.click(screen.getByText('Comment fonctionne le pointage GPS ?'))
    expect(reponses()).toEqual([])
  })
})

describe('Aide — artisan', () => {
  it('portugais : « Abrir pedido de suporte » abre um e-mail para o endereço de contacto do site, sem falso aviso', () => {
    mocks.locale = 'pt'
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="artisan" />)
    expect(container.textContent).toContain(CONTACT_EMAIL)
    expect(container.textContent).not.toContain('support@vitfix.io')
    verifierEmailAuSupport('Abrir pedido de suporte', 'Pedido de assistência: profissional')
  })

  it('français : adresse du site, aucun numéro d’exemple, « Ouvrir un ticket » écrit à cette adresse', () => {
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="artisan" />)
    expect(container.textContent).toContain(CONTACT_EMAIL)
    expect(container.textContent).not.toContain('04 91 00 00 00')
    expect(container.textContent).not.toContain('support@vitfix.io')
    verifierEmailAuSupport('Ouvrir un ticket', 'Demande d’assistance — Artisan')
  })

  it('la réponse « Comment contacter le support ? » donne la même adresse, sans téléphone', () => {
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="artisan" />)
    fireEvent.click(screen.getByText('Comment contacter le support ?'))
    const reponse = container.querySelector('.v5-faq-a')
    expect(reponse?.textContent).toContain(CONTACT_EMAIL)
    expect(reponse?.textContent).not.toMatch(/Tél|04 91|support@/)
  })

  it('français : l’aide de l’artisan, plus celle de la société BTP', () => {
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="artisan" />)
    expect(container.querySelector('.v5-pg-t p')?.textContent).toBe("Centre d'assistance VITFIX — Artisan")
    expect(container.textContent).toContain('Complétez Mon profil (coordonnées de votre entreprise)')
    expect(container.textContent).toContain('Déposez vos documents de conformité (Profil Pro → Conformité)')
    expect(questions(container)).toEqual([
      'Comment créer un devis ?',
      'Comment activer ou désactiver un module ?',
      'Comment suivre mes documents de conformité ?',
      'Où voir mes rendez-vous ?',
      'Comment contacter le support ?',
    ])
    // Le bouton cité est celui de l'écran Devis du design V5 (proDash.devis.creerDevisV5).
    fireEvent.click(screen.getByText('Comment créer un devis ?'))
    expect(container.querySelector('.v5-faq-a')?.textContent).toBe('Dans Devis (Commercial), cliquez sur + Créer un devis, puis renseignez le client et les prestations.')
    for (const texteBtp of ['Société BTP', 'SIRET', 'DC4', 'situation', 'pointage GPS']) {
      expect(container.textContent).not.toContain(texteBtp)
    }
  })

  it('portugais : a ajuda do profissional, já não a da empresa de construção', () => {
    mocks.locale = 'pt'
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="artisan" />)
    expect(container.querySelector('.v5-pg-t p')?.textContent).toBe('Centro de assistência VITFIX para profissionais')
    expect(container.textContent).toContain('Complete O meu perfil (contactos da sua empresa)')
    expect(questions(container)).toEqual([
      'Como criar um orçamento?',
      'Como ativar ou desativar um módulo?',
      'Como acompanhar os meus documentos de conformidade?',
      'Onde vejo as minhas marcações?',
      'Como contactar o suporte?',
    ])
    fireEvent.click(screen.getByText('Como criar um orçamento?'))
    expect(container.querySelector('.v5-faq-a')?.textContent).toContain('+ Criar um orçamento')
    for (const textoBtp of ['empresas de construção', 'NIF/NIPC', 'autos de medição', 'ubempreitada', 'GPS']) {
      expect(container.textContent).not.toContain(textoBtp)
    }
  })
})

describe('Aide — autres rôles (design V22)', () => {
  for (const orgRole of ['pro_gestionnaire', 'pro_conciergerie'] as const) {
    it(`${orgRole} : adresse du site, aucun numéro d’exemple, « Ouvrir un ticket » écrit à cette adresse`, () => {
      const { container } = render(<AideSection navigateTo={vi.fn()} orgRole={orgRole} />)
      expect(container.querySelector('.v22-page-title')?.textContent).toBe('Aide')
      expect(container.textContent).toContain(CONTACT_EMAIL)
      expect(container.textContent).not.toContain('support@vitfix.io')
      expect(container.textContent).not.toContain('+33 1 80 00 00 00')
      expect(container.textContent).not.toContain('Téléphone')
      verifierEmailAuSupport('Ouvrir un ticket', 'Demande d’assistance')
    })
  }

  it('portugais : mesmo endereço, sem telefone de exemplo, e-mail com assunto em português', () => {
    mocks.locale = 'pt'
    const { container } = render(<AideSection navigateTo={vi.fn()} orgRole="pro_gestionnaire" />)
    expect(container.textContent).toContain(CONTACT_EMAIL)
    expect(container.textContent).not.toContain('Telefone')
    verifierEmailAuSupport('Abrir pedido de suporte', 'Pedido de assistência')
  })
})
