// tests/components/mon-profil-envois.test.tsx
//
// « Mon profil » (components/dashboard/SettingsSection.tsx), écran commun à l'artisan et à la société : ce que chaque carte
// envoie, et ce qu'elle dit. L'IBAN part ensuite sur les devis et les factures. Écrits avant de sortir cette logique dans
// des hooks partagés avec le design final (27/12/2026), et passés sur l'ancien code.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  jeton: 'jeton-essai' as string | null,
  updateUser: vi.fn(),
  zones: { regions: ['Norte'], departments: ['13 - Porto'], cities: ['Porto'] } as Record<string, string[]> | null,
}))
vi.mock('@/lib/supabase', () => {
  const requete: Record<string, unknown> = { single: async () => ({ data: { intervention_zones: h.zones, conditions_intervention: null }, error: null }) }
  for (const methode of ['select', 'eq']) requete[methode] = () => requete
  const getSession = async () => ({ data: { session: h.jeton ? { access_token: h.jeton } : null } })
  return { supabase: { from: () => requete, auth: { getSession, updateUser: h.updateUser } } }
})
vi.mock('next/image', async () => {
  const { createElement } = await import('react')
  return { default: ({ src, alt }: { src?: string; alt?: string }) => createElement('img', { src, alt }) }
})
vi.mock('@/lib/images/redimensionner-image', () => ({ redimensionnerImage: async () => ({ dataUrl: 'data:image/webp;base64,AAAA' }) }))
vi.mock('sonner', () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

import { toast } from 'sonner'
import SettingsSection from '@/components/dashboard/SettingsSection'
import { LanguageProvider } from '@/lib/i18n/context'
import { FORMULAIRE, GERANT, image, laisserFinir, MODES, serveurDuProfil } from '../helpers/mon-profil'

type Langue = 'fr' | 'pt'
type Proprietes = React.ComponentProps<typeof SettingsSection>

async function ouvrir(langue: Langue, { orgRole = 'pro_societe', ...reste }: Partial<Proprietes> = {}) {
  const proprietes: Proprietes = {
    artisan: GERANT, initials: 'CE', orgRole, pays: 'PT', settingsForm: FORMULAIRE, setSettingsForm: vi.fn(), savingSettings: false, saveSettings: vi.fn(),
    autoAccept: false, toggleAutoAccept: vi.fn(), profilePhotoPreview: '', setProfilePhotoPreview: vi.fn(), profilePhotoFile: null,
    setProfilePhotoFile: vi.fn(), profilePhotoUploading: false, uploadDocument: vi.fn(), setProfilePhotoUploading: vi.fn(), uploadMsg: null, setUploadMsg: vi.fn(), ...reste,
  }
  const { container } = render(<LanguageProvider initialLocale={langue}><SettingsSection {...proprietes} /></LanguageProvider>)
  await laisserFinir()
  return { container, proprietes }
}
const carteDe = (titre: string): HTMLElement => {
  const trouvee = screen.getAllByText(titre, { exact: false }).map((element) => element.closest<HTMLElement>('.v5-card')).find(Boolean)
  if (!trouvee) throw new Error(`carte « ${titre} » introuvable`)
  return trouvee
}
const boutonDe = (carte: HTMLElement, texte: string): HTMLButtonElement => {
  const trouve = [...carte.querySelectorAll('button')].find((bouton) => bouton.textContent?.includes(texte))
  if (!trouve) throw new Error(`bouton « ${texte} » introuvable`)
  return trouve
}
const saisir = (champ: Element, value: string) => fireEvent.change(champ, { target: { value } })

beforeEach(() => {
  h.jeton = 'jeton-essai'
  h.zones = { regions: ['Norte'], departments: ['13 - Porto'], cities: ['Porto'] }
  h.updateUser.mockReset().mockResolvedValue({ error: null })
  localStorage.clear()
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Mon profil, informations de paiement', () => {
  const PAIEMENT = '/api/artisan-payment-info'

  it.each(['pro_societe', 'artisan'])('%s : tout le tableau des modes part, l’IBAN et le BIC en majuscules, avec les deux cases', async (orgRole) => {
    const envois = serveurDuProfil()
    await ouvrir('pt', { orgRole })
    const carte = carteDe('Informações de pagamento')
    saisir(screen.getByDisplayValue(MODES[0].iban ?? ''), 'pt50 1111 1111')
    saisir(screen.getByDisplayValue('EXEMPTPL'), 'novopt')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pagamento online Stripe' }))
    saisir(screen.getByPlaceholderText('https://buy.stripe.com/...'), 'https://pagar.exemplo.test')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar nas faturas' }))
    fireEvent.click(boutonDe(carte, 'Guardar'))
    await waitFor(() => expect(boutonDe(carte, 'Guardado')).toBeEnabled())

    expect(envois).toEqual([{
      adresse: PAIEMENT,
      corps: {
        paiement_modes: [
          { type: 'virement', iban: 'PT50 1111 1111', bic: 'NOVOPT', titulaire: 'Titular de exemplo', actif: true },
          { type: 'stripe', lien: 'https://pagar.exemplo.test', actif: true }, ...MODES.slice(2),
        ],
        paiement_mention_devis: true, paiement_mention_facture: true,
      },
    }])
    expect(vi.mocked(toast.success).mock.calls).toEqual([['Informações de pagamento guardadas']])
  })

  it.each([
    ['fr', 'refus', { statut: 400, corps: { error: 'IBAN refusé' } }, 'Erreur: IBAN refusé'],
    ['pt', 'coupure', 'coupure', 'Erro ao guardar as informações de pagamento'],
  ] as const)('%s, %s : l’échec se dit, la saisie reste et le bouton se rouvre', async (langue, _cas, reponse, message) => {
    serveurDuProfil({ envois: { [PAIEMENT]: reponse } })
    await ouvrir(langue)
    const carte = carteDe(langue === 'pt' ? 'Informações de pagamento' : 'Informations de paiement')
    saisir(screen.getByDisplayValue('Titular de exemplo'), 'Outro titular')
    fireEvent.click(boutonDe(carte, langue === 'pt' ? 'Guardar' : 'Enregistrer'))
    await waitFor(() => expect(vi.mocked(toast.error).mock.calls).toEqual([[message]]))
    expect(toast.success).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue('Outro titular')).toBeInTheDocument()
    expect(boutonDe(carte, langue === 'pt' ? 'Guardar' : 'Enregistrer')).toBeEnabled()
  })

  it('session perdue : rien ne part', async () => {
    const envois = serveurDuProfil()
    await ouvrir('fr')
    h.jeton = null
    fireEvent.click(boutonDe(carteDe('Informations de paiement'), 'Enregistrer'))
    await waitFor(() => expect(vi.mocked(toast.error).mock.calls).toEqual([['Session expirée']]))
    expect(envois).toEqual([])
  })
})

describe('Mon profil, zones d’intervention', () => {
  it('recherche, ajout au clavier et retrait : la liste entière part, et reste sur le poste', async () => {
    const envois = serveurDuProfil()
    await ouvrir('pt')
    const carte = carteDe('Zonas de intervenção')
    fireEvent.click(boutonDe(carte, 'Localidade'))
    const recherche = screen.getByPlaceholderText('Porto, Gaia, Matosinhos, Campanhã…')
    saisir(recherche, 'penafiel')
    const [premiere, deuxieme] = within(screen.getByRole('listbox')).getAllByRole('option').map((option) => option.querySelector('span')?.textContent)
    fireEvent.keyDown(recherche, { key: 'ArrowDown' })
    fireEvent.keyDown(recherche, { key: 'Enter' })
    saisir(recherche, 'penafiel')
    fireEvent.click(boutonDe(carte, '+ Adicionar'))
    fireEvent.click(boutonDe(carte, '×'))
    fireEvent.click(boutonDe(carte, 'Guardar as zonas'))
    await waitFor(() => expect(vi.mocked(toast.success).mock.calls).toEqual([['Zonas de intervenção guardadas']]))

    const cities = [deuxieme, premiere]
    expect(envois).toEqual([{ adresse: '/api/artisan-settings', corps: { intervention_zones: { regions: ['Norte'], departments: ['13 - Porto'], cities } } }])
    expect(JSON.parse(localStorage.getItem('vitfix_intervention_zones') ?? '')).toEqual({ regions: ['Norte'], depts: ['13 - Porto'], cities })
  })

  it('« Repor » vide la sélection sans rien envoyer ; l’enregistrement suivant l’efface', async () => {
    const envois = serveurDuProfil()
    await ouvrir('pt')
    const carte = carteDe('Zonas de intervenção')
    fireEvent.click(boutonDe(carte, 'Repor'))
    expect(carte.querySelectorAll('.set-zone-tag')).toHaveLength(0)
    expect(envois).toEqual([])
    fireEvent.click(boutonDe(carte, 'Guardar as zonas'))
    await waitFor(() => expect(envois).toEqual([{ adresse: '/api/artisan-settings', corps: { intervention_zones: { regions: [], departments: [], cities: [] } } }]))
  })

  it.each([
    ['fr', { statut: 500, corps: {} }, 'Erreur lors de la sauvegarde'],
    ['pt', 'coupure', 'Erro de rede ao guardar'],
  ] as const)('%s : un échec se dit', async (langue, reponse, message) => {
    serveurDuProfil({ envois: { '/api/artisan-settings': reponse } })
    await ouvrir(langue)
    fireEvent.click(boutonDe(carteDe(langue === 'pt' ? 'Zonas de intervenção' : 'Zones d'), langue === 'pt' ? 'Guardar as zonas' : 'Enregistrer les zones'))
    await waitFor(() => expect(vi.mocked(toast.error).mock.calls).toEqual([[message]]))
  })
})

describe('Mon profil, mot de passe', () => {
  const BON = 'Palavra-Longa-123'
  const changer = async (premier: string, second = premier) => {
    serveurDuProfil()
    await ouvrir('fr')
    const [nouveau, confirme] = screen.getAllByPlaceholderText<HTMLInputElement>('••••••••••••')
    saisir(nouveau, premier)
    saisir(confirme, second)
    fireEvent.click(screen.getByRole('button', { name: /Modifier le mot de passe/ }))
    await laisserFinir()
    return [nouveau.value, confirme.value]
  }

  it('part seul, et les deux champs se vident', async () => {
    expect(await changer(BON)).toEqual(['', ''])
    expect(h.updateUser.mock.calls).toEqual([[{ password: BON }]])
    expect(screen.getByText('Mot de passe mis à jour avec succès !')).toBeInTheDocument()
  })

  it.each([
    ['trop simple', 'motdepasse12', 'motdepasse12', 'Le mot de passe doit contenir au moins 12 caractères, 1 majuscule, 1 chiffre et 1 caractère spécial'],
    ['pas confirmé', BON, `${BON}4`, 'Les mots de passe ne correspondent pas'],
  ])('%s : rien ne part, et la raison se lit', async (_cas, premier, second, message) => {
    expect(await changer(premier, second)).toEqual([premier, second])
    expect(h.updateUser).not.toHaveBeenCalled()
    expect(screen.getByText(message)).toBeInTheDocument()
  })

  it('refusé par le service, puis coupure : les champs restent', async () => {
    h.updateUser.mockResolvedValueOnce({ error: { message: 'Password refused' } })
    expect(await changer(BON)).toEqual([BON, BON])
    expect(screen.getByText('Password refused')).toBeInTheDocument()
    h.updateUser.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fireEvent.click(screen.getByRole('button', { name: /Modifier le mot de passe/ }))
    expect(await screen.findByText('Une erreur est survenue lors de la mise à jour')).toBeInTheDocument()
  })
})

describe('Mon profil, photo et logo', () => {
  const MO = 1024 * 1024
  const CAS = [
    { nom: 'photo', rang: 0, field: 'profile_photo_url', maximum: 10, trop: 'Foto demasiado pesada (máx. 10 MB)', fait: '✅ Foto guardada!' },
    { nom: 'logo', rang: 1, field: 'logo_url', maximum: 2, trop: 'Logótipo demasiado pesado (máx. 2 MB)', fait: '✅ Logótipo guardado!' },
  ]
  const choisir = async (rang: number, octets: number) => {
    const { container, proprietes } = await ouvrir('pt')
    fireEvent.change(container.querySelectorAll('input[type="file"]')[rang], { target: { files: [image(octets)] } })
    await laisserFinir()
    return { container, message: vi.mocked(proprietes.setUploadMsg).mock.calls, apercu: vi.mocked(proprietes.setProfilePhotoPreview).mock.calls }
  }

  it.each(CAS)('$nom : réduit, envoyé et montré tout de suite', async ({ rang, field, maximum, fait }) => {
    const envois = serveurDuProfil()
    const { container, message, apercu } = await choisir(rang, maximum * MO)
    expect(envois).toEqual([{ adresse: '/api/save-logo', corps: { base64: 'data:image/webp;base64,AAAA', field } }])
    expect(message).toEqual([[{ text: fait, type: 'success' }]])
    const montre = field === 'logo_url' ? container.querySelector('.profil-logo img')?.getAttribute('src') : apercu[0][0]
    expect(montre).toBe('data:image/webp;base64,AAAA')
  })

  it.each(CAS)('$nom : trop lourd, rien ne part', async ({ rang, maximum, trop }) => {
    const envois = serveurDuProfil()
    const { message } = await choisir(rang, maximum * MO + 1)
    expect(envois).toEqual([])
    expect(message).toEqual([[{ text: trop, type: 'error' }]])
  })

  it.each(CAS)('$nom : refus du serveur, puis coupure, dits à l’écran', async ({ rang }) => {
    serveurDuProfil({ envois: { '/api/save-logo': { statut: 429, corps: { error: 'Trop d’envois' } } } })
    expect((await choisir(rang, 10)).message).toEqual([[{ text: '❌ Trop d’envois', type: 'error' }]])
    cleanup()
    serveurDuProfil({ envois: { '/api/save-logo': 'coupure' } })
    expect((await choisir(rang, 10)).message).toEqual([[{ text: '❌ Failed to fetch', type: 'error' }]])
  })
})
