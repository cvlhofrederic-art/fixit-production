// Carte d'aperçu d'un document préparé par Fixy (components/chat/DocumentPreviewCard.tsx), décision du 09/12/2026
// (« fais au mieux » de Frédéric) : rien n'est enregistré ni envoyé depuis la carte. « Confirmer » ouvre le devis ou la
// facture prérempli, avec un message qui le dit ; l'étape « envoyer ou garder ? » annonçait un envoi « via la
// messagerie » et un ajout « à vos devis » qui n'avaient jamais lieu. Rapport : ces deux boutons ouvraient un formulaire
// de DEVIS sur ses données ; ils ouvrent la liste des rapports, ou l'y laissent.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import type { Dispatch, SetStateAction } from 'react'
import DocumentPreviewCard from '@/components/chat/DocumentPreviewCard'

type Carte = Parameters<typeof DocumentPreviewCard>[0]
type Message = Carte['msg']

const DONNEES = { docType: 'devis', clientName: 'Dupont', lines: [{ id: 1, description: 'Élagage', qty: 1, unit: 'u', priceHT: 708.33, tvaRate: 20, totalHT: 708.33 }] }

function message(type: 'devis' | 'facture' | 'rapport', status: string): Message {
  return {
    id: 'm1', role: 'assistant', content: 'Voici le document.',
    documentPreview: { type, clientName: 'Dupont', service: 'Élagage', amount: '850€', status, data: { ...DONNEES, docType: type } },
  }
}

/** Monte la carte ; rend les espions et le statut de la carte après le dernier setMessages. */
function monter(msg: Message) {
  const onCreateDevis = vi.fn()
  const onNavigate = vi.fn()
  const addMessage = vi.fn()
  let messages: Message[] = [msg]
  const setMessages = vi.fn((maj: SetStateAction<Message[]>) => {
    messages = typeof maj === 'function' ? maj(messages) : maj
  }) as unknown as Dispatch<SetStateAction<Message[]>>
  render(
    <DocumentPreviewCard
      msg={msg} artisanId="art-carte" onCreateDevis={onCreateDevis} onNavigate={onNavigate}
      setMessages={setMessages} addMessage={addMessage as unknown as Carte['addMessage']}
    />,
  )
  return { onCreateDevis, onNavigate, addMessage, statut: () => messages[0].documentPreview?.status, textes: () => addMessage.mock.calls.map((c) => String(c[1])) }
}

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('carte de Fixy — devis et facture', () => {
  it.each<['devis' | 'facture', string]>([
    ['devis', 'Devis ouvert, pré-rempli.'],
    ['facture', 'Facture ouverte, pré-remplie.'],
  ])('%s : « Confirmer » ouvre le formulaire prérempli et le dit, sans promettre d’envoi', (type, annonce) => {
    const carte = monter(message(type, 'Brouillon'))
    fireEvent.click(screen.getByRole('button', { name: '✅ Confirmer' }))

    expect(carte.onCreateDevis).toHaveBeenCalledTimes(1)
    expect(carte.onCreateDevis).toHaveBeenCalledWith({ ...DONNEES, docType: type })
    expect(carte.statut()).toBe('Ouvert')
    expect(carte.textes()).toHaveLength(1)
    expect(carte.textes()[0]).toContain(annonce)
    expect(carte.textes()[0]).not.toMatch(/envoyée? à|via la messagerie|Ajouté à vos/)
  })

  it('carte ouverte : plus de bouton « envoyer au client » ni « garder »', () => {
    monter(message('devis', 'Ouvert'))
    expect(screen.queryByRole('button', { name: /envoyer au client|garder/ })).toBeNull()
    expect(screen.getByText('📝 Formulaire ouvert')).toBeTruthy()
  })

  it('« Modifier » ouvre aussi le formulaire (inchangé)', () => {
    const carte = monter(message('devis', 'Brouillon'))
    fireEvent.click(screen.getByRole('button', { name: '✏️ Modifier' }))
    expect(carte.onCreateDevis).toHaveBeenCalledWith({ ...DONNEES, docType: 'devis' })
    expect(carte.statut()).toBe('En modification')
  })
})

describe('carte de Fixy — rapport déjà enregistré, « envoyer au client ? »', () => {
  it('« Oui, envoyer au client » : la liste des rapports s’ouvre, aucun formulaire de devis', () => {
    const carte = monter(message('rapport', 'Envoi?'))
    fireEvent.click(screen.getByRole('button', { name: '📤 Oui, envoyer au client' }))

    expect(carte.onCreateDevis).not.toHaveBeenCalled()
    expect(carte.onNavigate).toHaveBeenCalledWith('rapports')
    expect(carte.statut()).toBe('Ouvert')
    expect(carte.textes()[0]).toContain('Rapport ouvert dans vos rapports.')
    expect(carte.textes()[0]).not.toMatch(/envoyé à|via la messagerie/)
  })

  it('« Non, garder » : il reste dans les rapports, aucun formulaire de devis', () => {
    const carte = monter(message('rapport', 'Envoi?'))
    fireEvent.click(screen.getByRole('button', { name: '📁 Non, garder' }))

    expect(carte.onCreateDevis).not.toHaveBeenCalled()
    expect(carte.onNavigate).not.toHaveBeenCalled()
    expect(carte.statut()).toBe('Sauvegardé')
    expect(carte.textes()[0]).toContain('Rapport gardé dans vos rapports.')
  })
})
