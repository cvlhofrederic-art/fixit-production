// @vitest-environment jsdom
// tests/components/btp-documents-obra-modal.test.tsx — fenêtre « Documents pour l'équipe » d'une obra, ouverte depuis
// l'écran Obras (18/12/2026). Ce qui est promis : les documents sont rangés par catégorie (matériaux à acheter,
// planning, fiches techniques, autres) ; un document s'envoie avec sa catégorie et son titre, puis apparaît dans la
// liste ; un fichier trop lourd est refusé avant l'envoi ; le retrait se confirme, et Échap ferme d'abord la
// confirmation, puis la fenêtre ; un refus du serveur se dit dans la langue de l'écran ; en portugais, aucun mot
// français. Les appels réseau sont simulés (api-documents-obra) : aucune donnée réelle.

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { toast } from 'sonner'
import type { DocumentObraEcran } from '@/lib/btp/documents-obra'

const LISTE: DocumentObraEcran = {
  id: 'doc-lista', chantierId: 'c-villa', categorie: 'materiais', titre: 'Lista de materiais da semana 51',
  nomFichier: 'lista.pdf', typeMime: 'application/pdf', taille: 2048, creeLe: '2026-12-15T09:00:00Z',
}
const PLANO: DocumentObraEcran = {
  id: 'doc-plano', chantierId: 'c-villa', categorie: 'planeamento', titre: 'Planeamento de dezembro',
  nomFichier: 'plano.png', typeMime: 'image/png', taille: 2.5 * 1024 * 1024, creeLe: '2026-12-16T09:00:00Z',
}
const COLA: DocumentObraEcran = {
  id: 'doc-cola', chantierId: 'c-villa', categorie: 'fichas_tecnicas', titre: 'Cola cimentícia',
  nomFichier: 'cola.pdf', typeMime: 'application/pdf', taille: 512, creeLe: '2026-12-18T09:00:00Z',
}

type Resultat = { ok: true; [cle: string]: unknown } | { ok: false; code: string }

const h = vi.hoisted(() => ({
  listes: [] as Array<Resultat>,
  lectures: [] as string[],
  retraits: [] as string[],
  depots: [] as Array<Record<string, unknown>>,
  depot: { ok: false, code: 'serveur' } as Resultat,
  ouvertures: [] as string[],
  ouverture: { ok: true } as Resultat,
}))

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }))
vi.mock('@/components/dashboard/btp/documents-obra/api-documents-obra', () => ({
  listerDocumentsObra: async (id: string) => {
    h.lectures.push(id)
    return h.listes.shift() ?? { ok: true, disponible: true, documents: [] }
  },
  deposerDocumentObra: async (depot: Record<string, unknown>) => { h.depots.push(depot); return h.depot },
  retirerDocumentObra: async (id: string) => { h.retraits.push(id); return { ok: true } },
  telechargerDocumentObra: async (id: string) => { h.ouvertures.push(`telecharger ${id}`); return h.ouverture },
  ouvrirDocumentObra: async (id: string) => { h.ouvertures.push(`ouvrir ${id}`); return h.ouverture },
}))

const { DocumentsObraModal } = await import('@/components/dashboard/btp/documents-obra/DocumentsObraModal')

const OBRA = { id: 'c-villa', titre: 'Moradia Gaia' }

async function ouvrir(isPt = false, documents: DocumentObraEcran[] = [LISTE, PLANO]) {
  h.listes.push({ ok: true, disponible: true, documents })
  const onClose = vi.fn()
  render(<DocumentsObraModal obra={OBRA} isPt={isPt} onClose={onClose} />)
  if (documents.length > 0) await screen.findByText(documents[0].titre)
  else await screen.findByText(isPt ? 'Ainda nenhum documento para esta obra.' : 'Aucun document pour ce chantier pour l’instant.')
  return onClose
}

const fenetre = () => screen.getByRole('dialog')
const confirmation = () => screen.queryByRole('alertdialog')
const titresDesRubriques = () => [...fenetre().querySelectorAll('section')].map(s => s.querySelector('.v5-st')?.textContent)

function choisirFichier(fichier: File, isPt = false) {
  const champ = screen.getByLabelText(isPt ? 'Ficheiro (PDF, JPG, PNG ou WEBP, 10 MB no máximo)' : 'Fichier (PDF, JPG, PNG ou WEBP, 10 Mo au maximum)')
  fireEvent.change(champ, { target: { files: [fichier] } })
  return champ as HTMLInputElement
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  h.listes.length = 0
  h.lectures.length = 0
  h.retraits.length = 0
  h.depots.length = 0
  h.ouvertures.length = 0
  h.depot = { ok: false, code: 'serveur' }
  h.ouverture = { ok: true }
})

describe('DocumentsObraModal : liste par catégorie', () => {
  it('lit les documents de l’obra et les range par catégorie, avec date et taille', async () => {
    await ouvrir(false, [PLANO, COLA, LISTE])
    expect(h.lectures).toEqual(['c-villa'])
    expect(screen.getByText('Documents pour l’équipe : Moradia Gaia')).toBeTruthy()
    expect(titresDesRubriques()).toEqual(['Matériaux à acheter', 'Planning', 'Fiches techniques et mode d’emploi'])
    const ligne = screen.getByText('Lista de materiais da semana 51').closest('li') as HTMLElement
    expect(ligne.textContent).toMatch(/Ajouté le \d{2}\/\d{2}\/2026 · 2 Ko/)
  })

  it('aucun document : le dit, et le formulaire d’envoi reste là', async () => {
    await ouvrir(false, [])
    expect(screen.getByText('Aucun document pour ce chantier pour l’instant.')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Envoyer à l’équipe/ })).toBeTruthy()
  })

  it('« Télécharger » et « Ouvrir » appellent le document ; un refus se dit dans la langue de l’écran', async () => {
    await ouvrir()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger Lista de materiais da semana 51' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ouvrir Planeamento de dezembro' })) })
    expect(h.ouvertures).toEqual(['telecharger doc-lista', 'ouvrir doc-plano'])
    expect(toast.error).not.toHaveBeenCalled()
    h.ouverture = { ok: false, code: 'introuvable' }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Télécharger Lista de materiais da semana 51' })) })
    expect(toast.error).toHaveBeenCalledWith('Document introuvable : il a peut-être été retiré.')
  })
})

describe('DocumentsObraModal : lecture impossible', () => {
  it('droits illisibles : le message, puis « Réessayer » relit la liste', async () => {
    h.listes.push({ ok: false, code: 'perimetre_illisible' }, { ok: true, disponible: true, documents: [LISTE] })
    render(<DocumentsObraModal obra={OBRA} isPt={false} onClose={vi.fn()} />)
    await screen.findByText('Votre accès à la société n\'a pas pu être vérifié pour le moment. Réessayez dans un instant.')
    expect(screen.queryByRole('button', { name: /Envoyer à l’équipe/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await screen.findByText('Lista de materiais da semana 51')
    expect(h.lectures).toEqual(['c-villa', 'c-villa'])
  })

  it('migration non appliquée : le dit, sans bouton « Réessayer » ni formulaire', async () => {
    h.listes.push({ ok: true, disponible: false, documents: [] })
    render(<DocumentsObraModal obra={OBRA} isPt={false} onClose={vi.fn()} />)
    await screen.findByText('Les documents pour l’équipe ne sont pas encore activés sur le serveur.')
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Envoyer à l’équipe/ })).toBeNull()
  })
})

describe('DocumentsObraModal : envoi', () => {
  it('envoie le fichier avec sa catégorie et son titre, puis l’ajoute à sa rubrique', async () => {
    await ouvrir()
    const envoyer = screen.getByRole('button', { name: /Envoyer à l’équipe/ }) as HTMLButtonElement
    expect(envoyer.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Type de document'), { target: { value: 'fichas_tecnicas' } })
    fireEvent.change(screen.getByLabelText('Titre (facultatif)'), { target: { value: 'Cola cimentícia' } })
    const fichier = new File(['%PDF-1.7'], 'cola.pdf', { type: 'application/pdf' })
    const champ = choisirFichier(fichier)
    expect(envoyer.disabled).toBe(false)
    h.depot = { ok: true, document: COLA }
    await act(async () => { fireEvent.click(envoyer) })
    expect(h.depots).toHaveLength(1)
    expect(h.depots[0]).toEqual({ chantierId: 'c-villa', categorie: 'fichas_tecnicas', fichier, titre: 'Cola cimentícia', isPt: false })
    expect(h.depots[0].fichier).toBe(fichier)
    expect(toast.success).toHaveBeenCalledWith('Document envoyé.')
    expect(titresDesRubriques()).toEqual(['Matériaux à acheter', 'Planning', 'Fiches techniques et mode d’emploi'])
    expect(champ.value).toBe('')
    expect((screen.getByLabelText('Titre (facultatif)') as HTMLInputElement).value).toBe('')
    // Plus de fichier choisi : rien ne peut être renvoyé une seconde fois par erreur.
    expect(envoyer.disabled).toBe(true)
  })

  it('titre laissé vide : le texte indicatif annonce le titre que prendra le document (le nom du fichier)', async () => {
    await ouvrir(true)
    const titre = screen.getByLabelText('Título (opcional)') as HTMLInputElement
    expect(titre.placeholder).toBe('Por omissão: o nome do ficheiro')
    choisirFichier(new File(['%PDF-1.7'], 'Ficha_tecnica_cimento.pdf', { type: 'application/pdf' }), true)
    expect(titre.placeholder).toBe('Ficha tecnica cimento')
  })

  it('fenêtre et confirmation au style des autres fenêtres de l’écran Obras (nouveau design)', async () => {
    await ouvrir()
    expect(fenetre()).toHaveClass('v5-card', 'fen-carte')
    expect(screen.getByText('Documents pour l’équipe : Moradia Gaia')).toHaveClass('fen-rapide-titre')
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Lista de materiais da semana 51' }))
    expect(confirmation()).toHaveClass('v5-card', 'fen-carte')
  })

  it('refus du serveur : le motif, la liste ne change pas', async () => {
    await ouvrir()
    choisirFichier(new File(['<html>'], 'lista.pdf', { type: 'application/pdf' }))
    h.depot = { ok: false, code: 'type_refuse' }
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Envoyer à l’équipe/ })) })
    expect(toast.error).toHaveBeenCalledWith('Format refusé : PDF, JPEG, PNG ou WEBP seulement.')
    expect(titresDesRubriques()).toEqual(['Matériaux à acheter', 'Planning'])
  })

  it('fichier de plus de 10 Mo : refusé avant l’envoi', async () => {
    await ouvrir()
    const gros = new File(['x'], 'plano.pdf', { type: 'application/pdf' })
    Object.defineProperty(gros, 'size', { value: 10 * 1024 * 1024 + 1 })
    choisirFichier(gros)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Envoyer à l’équipe/ })) })
    expect(toast.error).toHaveBeenCalledWith('Fichier trop lourd : 10 Mo au maximum.')
    expect(h.depots).toEqual([])
  })
})

describe('DocumentsObraModal : retrait et fermeture', () => {
  it('Échap ferme d’abord la confirmation, puis la fenêtre', async () => {
    const onClose = await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Lista de materiais da semana 51' }))
    expect(confirmation()).not.toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(confirmation()).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    expect(h.retraits).toEqual([])
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('« Annuler » ferme la confirmation sans rien retirer', async () => {
    const onClose = await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Lista de materiais da semana 51' }))
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(confirmation()).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    expect(h.retraits).toEqual([])
  })

  it('« Retirer » appelle la route et enlève le document de la liste', async () => {
    await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Lista de materiais da semana 51' }))
    await act(async () => { fireEvent.click(within(confirmation() as HTMLElement).getByRole('button', { name: 'Retirer' })) })
    expect(h.retraits).toEqual(['doc-lista'])
    expect(confirmation()).toBeNull()
    expect(screen.queryByText('Lista de materiais da semana 51')).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('Document retiré.')
  })

  it('✕ ferme la fenêtre', async () => {
    const onClose = await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('DocumentsObraModal en portugais', () => {
  it('textes en portugais d’Europe, sans mot français ni espace avant la ponctuation', async () => {
    await ouvrir(true)
    const texte = fenetre().textContent ?? ''
    expect(texte).toContain('Documentos para a equipa: Moradia Gaia')
    expect(texte).toContain('aplicação Vitfix Equipa')
    expect(titresDesRubriques()).toEqual(['Materiais a comprar', 'Planeamento'])
    expect(texte).toMatch(/Adicionado a \d{2}\/\d{2}\/2026 · 2,5 MB/)
    expect(texte).toContain('Enviar à equipa')
    expect(texte).toContain('Título (opcional)')
    const etiquettes = [...fenetre().querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).join(' ')
    expect(etiquettes).toContain('Descarregar Lista de materiais da semana 51')
    expect(etiquettes).toContain('Remover Planeamento de dezembro')
    const tout = `${texte} ${etiquettes}`
    for (const mot of ['chantier', 'équipe', 'Télécharger', 'Retirer', 'Ajouté', 'Fichier', 'Titre', 'Envoyer', 'Fermer', 'Ouvrir']) {
      expect(tout, mot).not.toContain(mot)
    }
    expect(tout).not.toMatch(/\s[:;!?]|—/)
  })

  it('confirmation du retrait en portugais', async () => {
    await ouvrir(true)
    fireEvent.click(screen.getByRole('button', { name: 'Remover Lista de materiais da semana 51' }))
    const boite = confirmation() as HTMLElement
    expect(boite.textContent).toContain('A equipa deixa de o ver.')
    expect(within(boite).getByRole('button', { name: 'Cancelar' })).toBeTruthy()
    await act(async () => { fireEvent.click(within(boite).getByRole('button', { name: 'Remover' })) })
    expect(toast.success).toHaveBeenCalledWith('Documento removido.')
  })
})
