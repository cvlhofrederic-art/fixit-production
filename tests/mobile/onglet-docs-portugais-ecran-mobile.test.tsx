/**
 * Onglet Docs de l'appli des artisans (app/(commun)/pro/mobile/page.tsx) en portugais, par la page entière : l'onglet, ses
 * trois fenêtres, le devis envoyé au client, le rapport PDF, le profil partagé et les messages (28/12/2026). Un artisan
 * portugais y lisait encore presque tout en français.
 *
 * Le même parcours est fait dans les deux langues : un texte commun aux deux n'a pas été traduit, sauf les mots de COMMUNS.
 * Les données d'essai n'ont pas de mot de deux lettres, pour ne pas se confondre avec les textes de l'écran.
 */
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type MobileDocumentsSection from '@/components/pro-mobile/pages/MobileDocumentsSection'
import { creerBancEcranMobile, lireVraisTextes, simulationsEcranMobile } from '../helpers/ecran-mobile-simule'

type Langue = 'fr' | 'pt'
type Proprietes = ComponentProps<typeof MobileDocumentsSection>
const COMMUNS = new Set(['Agenda', 'Docs', 'Min', 'Max', 'OCR', '📍 GPS'])

const recevoir = vi.fn<(proprietes: Proprietes) => void>()
/** Les dernières propriétés de la section : elles ouvrent les fenêtres de la page. */
const props = () => recevoir.mock.lastCall![0]
const banc = creerBancEcranMobile()
banc.fiche.company_name = '1'
let ecritsPdf: string[] = []
/** jsPDF réduit à ce que le rapport écrit : ses textes et le nom du fichier. */
class PdfDEssai {
  splitTextToSize = (texte: string) => [texte]
  text = (texte: string | string[]) => { ecritsPdf.push(...[texte].flat()) }
  save = (nom: string) => { ecritsPdf.push(nom) }
  setFillColor = () => undefined
  rect = () => undefined
  setFontSize = () => undefined
  setTextColor = () => undefined
  addPage = () => undefined
  addImage = () => undefined
}
const simulations = {
  ...simulationsEcranMobile(banc, Onglet),
  'next/image': () => ({ default: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} /> }),
  jspdf: () => ({ default: PdfDEssai }),
}
for (const [chemin, fabrique] of Object.entries(simulations)) vi.doMock(chemin, fabrique)
const { default: Documents } = await import('@/components/pro-mobile/pages/MobileDocumentsSection')
/** La vraie section, qui note ses propriétés. */
function Onglet(proprietes: Proprietes) {
  if (!('complianceDocs' in proprietes)) return null
  recevoir(proprietes)
  return <Documents {...proprietes} />
}

const dans = (jours: number) => new Date(Date.now() + jours * 86400000).toISOString()
const document_ = (type: string, dateExpiration: string | null, verificationStatus?: string) => ({ id: type, type, dateExpiration, notes: '', addedAt: '', verificationStatus, ocrData: {} })
const photo = { dataUrl: 'data:,', timestamp: '2026-12-20T10:00:00', label: '1' }
const PREUVE = { step: 'signature', beforePhotos: [photo], duringPhotos: [photo], afterPhotos: [photo, photo], description: '1', signature: '1', gpsLat: 1, gpsLng: 1 }

const patienter = () => act(async () => { await new Promise((fin) => setTimeout(fin, 30)) })
const fenetre = () => document.querySelector('.fixed.inset-0')!
const ecrire = (champ: Element, value: string) => fireEvent.change(champ, { target: { value } })
const deposer = async (champ: Element, nom: string) => {
  fireEvent.change(champ, { target: { files: [new File(['1'], nom, { type: 'image/png' })] } })
  await patienter()
}

/** Textes visibles, plus ceux des champs, des images et des boutons. */
function textesAffiches(): string[] {
  return [...document.body.querySelectorAll('*')].flatMap((element) => [
    ...['placeholder', 'aria-label', 'alt', 'title'].map((attribut) => element.getAttribute(attribut) ?? ''),
    [...element.childNodes].filter((noeud) => noeud.nodeType === Node.TEXT_NODE).map((noeud) => noeud.textContent).join('').trim(),
  ])
}

async function ouvrir(langue: Langue): Promise<void> {
  await lireVraisTextes(banc, langue)
  const { default: MobileDashboard } = await import('@/app/(commun)/pro/mobile/page')
  render(<MobileDashboard />)
  fireEvent.click(await screen.findByText('Docs', {}, { timeout: 5000 }))
  await patienter()
}

/** Remplit et génère le devis rapide ; rend les liens d'envoi, décodés. */
function genererDevis(): string[] {
  act(() => props().setShowDevisModal(true))
  for (const champ of fenetre().querySelectorAll('input, textarea')) ecrire(champ, '100')
  fireEvent.click([...fenetre().querySelectorAll('button')].at(-1)!)
  return [...fenetre().querySelectorAll('a')].map((lien) => decodeURIComponent(lien.getAttribute('href')!))
}

async function prendrePhoto(reponse?: { status: number; error?: string }): Promise<void> {
  vi.stubGlobal('fetch', vi.fn(async () => {
    if (!reponse) throw new Error('réseau coupé')
    return { ok: reponse.status === 200, status: reponse.status, json: async () => ({ error: reponse.error }) }
  }))
  await deposer(document.querySelector('label input[type=file]')!, '1.png')
}

/** Le parcours entier dans une langue ; rend tous les textes lus en chemin. */
async function parcourir(langue: Langue): Promise<Set<string>> {
  const lus: string[] = []
  const lire = () => lus.push(...textesAffiches())
  // Onglet vide, puis chaque fenêtre.
  localStorage.setItem(`fixit_modules_artisan_${banc.fiche.id}`, JSON.stringify({ devis_rapide: true, compliance_wallet: true, rapport_pdf: true, export_fec: true }))
  await ouvrir(langue)
  lire()
  act(() => props().setMotifModal(true))
  lire()
  act(() => { props().setMotifModal(false); props().setShowComplianceModal(true) })
  for (const nom of ['kbis.png', 'decennale.png', '1.png']) {
    lire()
    await deposer(fenetre().querySelector('input[type=file]')!, nom)
    lire()
  }
  act(() => { props().setShowComplianceModal(false); props().setShowDevisModal(true) })
  lire()
  lus.push(...genererDevis().flatMap((lien) => lien.split('\n')))
  lire()
  cleanup()

  // Onglet plein : preuves, prestations, documents de chaque état ; rapport avec et sans texte rédigé.
  banc.prestations = ['heure', 'm2', 'forfait'].map((unite, i) => ({ id: unite, name: String(i), active: i > 0, price_ttc: 1 }))
  localStorage.setItem(`fixit_service_ranges_${banc.fiche.id}`, JSON.stringify(Object.fromEntries(banc.prestations.map(({ id }) => [id, { priceMin: 1, priceMax: 2, pricingUnit: id }]))))
  localStorage.setItem('fixit_proofs', JSON.stringify([{ ...PREUVE, bookingId: 'rdv', completedAt: '2026-12-20T11:00:00' }, { ...PREUVE, bookingId: 'sans-rdv' }]))
  localStorage.setItem(`fixit_compliance_${banc.fiche.id}`, JSON.stringify([
    document_('decennale', dans(200), 'verified'), document_('kbis', dans(12), 'rejected'), document_('urssaf', dans(1), 'pending'), document_('rge', dans(-3)), document_('carte_pro', null),
  ]))
  banc.rapport = { rapport_ia_texte_brut: JSON.stringify({ introduction: '1', travaux_realises: '1', observations: '1', conclusion: '1', source: 'groq' }), rapport_ia_source: 'groq', rapport_ia_genere_le: '2026-12-29T08:00:00Z' }
  await ouvrir(langue)
  fireEvent.click(document.querySelector('.bg-emerald-50 button')!)
  lire()
  const rapports = [...document.querySelectorAll('button')].filter((bouton) => /PDF/.test(bouton.textContent ?? ''))
  expect(rapports).toHaveLength(2)
  for (const rapport of [banc.rapport, undefined]) {
    banc.rapport = rapport
    for (const bouton of rapports) { fireEvent.click(bouton); await patienter() }
  }
  await act(async () => props().copyComplianceProfile())
  lire()
  await prendrePhoto({ status: 200 })
  await prendrePhoto({ status: 400, error: 'Photo trop volumineuse (max 15 Mo)' })
  await prendrePhoto({ status: 500, error: 'Erreur serveur' })
  await prendrePhoto()
  lus.push(...ecritsPdf, ...textesDonnes())
  return new Set(lus)
}
const textesDonnes = () => [presse, demande, banc.toastSuccess, banc.toastError].flatMap((appel) => appel.mock.calls.flatMap(([texte]) => String(texte).split('\n')))
const presse = vi.fn(async (_texte: string) => undefined)
const demande = vi.fn((_question: string) => '1')

beforeEach(() => {
  localStorage.clear()
  ecritsPdf = []
  banc.prestations = []
  banc.rapport = undefined
  banc.reservations = [{ id: 'rdv', artisan_id: banc.fiche.id, status: 'confirmed', booking_date: '2026-12-29', price_ttc: 1250.5 }]
  for (const appel of [presse, demande, banc.toastSuccess, banc.toastError]) appel.mockClear()
  vi.stubGlobal('prompt', demande)
  vi.stubGlobal('navigator', {
    ...navigator, clipboard: { writeText: presse },
    geolocation: { getCurrentPosition: (trouve: (lieu: object) => void) => trouve({ coords: { latitude: 1, longitude: 1 } }) },
  })
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) })))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('onglet Docs de l’appli en portugais', () => {
  it('aucun texte français : l’onglet, ses fenêtres, le devis, le rapport, le profil et les messages', async () => {
    const francais = await parcourir('fr')
    cleanup()
    localStorage.clear()
    ecritsPdf = []
    banc.prestations = []
    for (const appel of [presse, demande, banc.toastSuccess, banc.toastError]) appel.mockClear()
    const portugais = await parcourir('pt')
    expect(portugais.size).toBeGreaterThan(150)
    expect([...portugais].filter((texte) => /\p{L}{2}/u.test(texte) && francais.has(texte) && !COMMUNS.has(texte))).toEqual([])
  })

  it('devis : SMS et e-mail en portugais, objet compris', async () => {
    await ouvrir('pt')
    const [sms, courriel] = genererDevis()
    expect(sms).toMatch(/^sms:\?body=📋 ORÇAMENTO DEV-\d{6}\n[^]+\nPara aceitar, responda SIM\.$/)
    expect(courriel).toMatch(/^mailto:\?subject=Orçamento: 100&body=📋 ORÇAMENTO /)
  })

  // La route des photos répond en français : l'écran français garde sa réponse, l'écran portugais donne la sienne.
  it.each([
    ['fr', 400, 'Photo trop volumineuse (max 15 Mo)'],
    ['pt', 400, 'Foto recusada: use uma imagem JPEG, PNG, GIF ou WebP até 15 MB.'],
    ['pt', 500, 'Não foi possível guardar a foto. Tente novamente.'],
  ] as const)('photo refusée par le serveur, écran « %s », %i', async (langue, status, message) => {
    await ouvrir(langue)
    await prendrePhoto({ status, error: 'Photo trop volumineuse (max 15 Mo)' })
    await waitFor(() => expect(banc.toastError).toHaveBeenCalledWith(message))
    expect(banc.toastError).toHaveBeenCalledOnce()
  })
})

describe('texte du rapport de fin d’intervention : le même dans le bandeau et dans le PDF', () => {
  const ENREGISTRE = { introduction: 'Contexte gardé.', travaux_realises: 'Travaux gardés.', observations: 'Observations gardées.', conclusion: 'Conclusion gardée.' }
  const champs = () => [...document.querySelectorAll<HTMLTextAreaElement>('.bg-emerald-50 textarea')].map((champ) => champ.value)

  /** Ouvre le rapport d'une intervention du 20/12/2026 ; rend les parties du bandeau et les lignes du PDF. */
  async function rapport(langue: Langue, source: string, genereLe: string | null, texte = JSON.stringify({ ...ENREGISTRE, source: 'groq' })) {
    localStorage.setItem(`fixit_modules_artisan_${banc.fiche.id}`, JSON.stringify({ rapport_pdf: true }))
    localStorage.setItem('fixit_proofs', JSON.stringify([{ ...PREUVE, bookingId: 'rdv', completedAt: '2026-12-20T11:00:00', description: ' joint 32 changé ' }]))
    banc.rapport = { address: '1 rue de l’Exemple, Marseille', rapport_ia_texte_brut: texte, rapport_ia_source: source, rapport_ia_genere_le: genereLe }
    await ouvrir(langue)
    const modifier = document.querySelector('.bg-emerald-50 button')
    if (modifier) fireEvent.click(modifier)
    fireEvent.click([...document.querySelectorAll('button')].find((bouton) => /PDF/.test(bouton.textContent ?? ''))!)
    await patienter()
    return { bandeau: champs(), pdf: ecritsPdf }
  }

  it.each([
    ['fr', 'groq', '2026-12-20T11:00:05.123456+00:00', 'Intervention réalisée le dimanche 20 décembre 2026, à l\'adresse suivante : 1 rue de l’Exemple, Marseille.', 'Intervention réalisée par 1.'],
    ['fr', 'fallback_structurel', '2026-12-28T20:00:00Z', 'Intervention réalisée le dimanche 20 décembre 2026, à l\'adresse suivante : 1 rue de l’Exemple, Marseille.', 'Intervention réalisée par 1.'],
    ['pt', 'groq', null, 'Intervenção realizada a 20 de dezembro de 2026, na seguinte morada: 1 rue de l’Exemple, Marseille.', 'Intervenção realizada por 1.'],
  ] as const)('texte automatique d’avant la rédaction actuelle (%s, %s, %s) : refait avec la description de l’artisan', async (langue, source, genereLe, introduction, conclusion) => {
    const { bandeau, pdf } = await rapport(langue, source, genereLe)
    expect(bandeau).toEqual([introduction, 'joint 32 changé', '', conclusion])
    expect(pdf).toEqual(expect.arrayContaining([introduction, 'joint 32 changé', conclusion]))
    expect(pdf.join('\n')).not.toMatch(/gardé/)
  })

  it.each([
    ['manuel', '2026-12-20T11:00:05.123456+00:00'],
    ['manuel', null],
    ['groq', '2026-12-29T08:00:00.5+00:00'],
    ['fallback_structurel', '2026-12-29T00:00:00Z'],
  ])('texte corrigé par l’artisan, ou de la rédaction actuelle (%s, %s) : tel quel', async (source, genereLe) => {
    const { bandeau, pdf } = await rapport('fr', source, genereLe)
    expect(bandeau).toEqual(Object.values(ENREGISTRE))
    expect(pdf).toEqual(expect.arrayContaining(Object.values(ENREGISTRE)))
    expect(pdf).not.toContain('joint 32 changé')
  })

  it.each(['', '{', 'null'])('texte absent ou illisible (« %s ») : pas de bandeau, le PDF reprend la description', async (texte) => {
    const { bandeau, pdf } = await rapport('fr', 'groq', '2026-12-29T08:00:00Z', texte)
    expect(document.querySelector('.bg-emerald-50')).toBeNull()
    expect(bandeau).toEqual([])
    expect(pdf).toContain(' joint 32 changé ')
  })
})
