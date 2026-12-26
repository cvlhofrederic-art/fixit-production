import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_COURRIELS_ALFREDO } from '@/components/administrateur-judiciaire/data/courriels-alfredo'
import { ErreurIANonActivee, MESSAGE_IA_NON_ACTIVEE, fermerNiveauIA, niveauIAOuvert } from '@/components/administrateur-judiciaire/ia/niveau-ia-ouvert'
import { AlfredoCourriersModule } from '@/components/administrateur-judiciaire/modules/agents-ia/AlfredoCourriersModule'
import { MaxJuridiqueModule } from '@/components/administrateur-judiciaire/modules/agents-ia/MaxJuridiqueModule'
import { useAgentIA } from '@/components/administrateur-judiciaire/modules/agents-ia/useAgentIA'
import {
  ErreurOutilIA,
  demanderTexteOutilIA,
  lireFactureIA,
  messageErreurOutilIA,
  type DemandeAnalyseDevis,
  type DemandeRedactionPv,
  type DemandeSaisieFacture,
} from '@/components/administrateur-judiciaire/modules/outils-ia/appelOutilIA'
import { SaisieFacturesModule } from '@/components/administrateur-judiciaire/modules/outils-ia/SaisieFacturesModule'
import { ToastProvider } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { lireNomsConnus } from '@/lib/administrateur-judiciaire/db/noms-connus'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { construireContexteAgent } from '@/lib/administrateur-judiciaire/ia/contexte-agent'
import { EnvoiAnnule, type Confirmer } from '@/lib/administrateur-judiciaire/ia/envoi-ia'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { poserNiveauxIA } from './aide-niveaux-ia'

/**
 * IA par cabinet, en deux niveaux (décision du 18/12/2026) : côté navigateur, RIEN ne part quand le niveau est fermé.
 * - le layout serveur écrit data-ia-texte et data-ia-pieces sur #aj-root ; attribut absent ou autre valeur : fermé ;
 * - niveau « texte » fermé : les agents et le projet de PV ne postent rien, le contexte de la base n'est pas construit ;
 * - niveau « pièces » fermé : la lecture de factures et l'analyse de devis ne postent rien ;
 * - textes affichés (propositions à valider sur captures), sans « momentanément » ni invitation à réessayer ;
 * - le serveur qui répond 403 ia_non_activee (drapeau périmé de la page) produit le même texte.
 * La route est simulée (fetch espionné) ; aucun appel réseau. Données fictives.
 */

vi.mock('@/lib/administrateur-judiciaire/ia/contexte-agent', async (original) => {
  const reel = await original<typeof import('@/lib/administrateur-judiciaire/ia/contexte-agent')>()
  return { ...reel, construireContexteAgent: vi.fn(reel.construireContexteAgent) }
})

vi.mock('@/lib/administrateur-judiciaire/db/noms-connus', async (original) => {
  const reel = await original<typeof import('@/lib/administrateur-judiciaire/db/noms-connus')>()
  return { ...reel, lireNomsConnus: vi.fn(reel.lireNomsConnus) }
})

const PHRASE_TEXTE = 'Les assistants IA ne sont pas activés pour votre cabinet.'
const PHRASE_PIECES = 'La lecture de pièces par l’IA n’est pas activée pour votre cabinet.'

const DEMANDE_PV: DemandeRedactionPv = { tache: 'redaction-pv', copropriete: 'Le Clos des Vignes', resolutions: ['Quitus au syndic'], dateDuJour: '2026-06-04', contexte: {} }
const DEMANDE_DEVIS: DemandeAnalyseDevis = { tache: 'analyse-devis', texte: 'DEVIS Toitures Nord : 120 m² × 95 € HT', dateDuJour: '2026-06-04' }
const DEMANDE_FACTURE: DemandeSaisieFacture = { tache: 'saisie-facture', fichier: 'data:image/png;base64,AAAA', nomFichier: 'facture.png', coproprietes: [] }

const appelRoute = () => {
  const appel = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ text: 'Réponse de l’IA', facture: { fournisseur: 'Plomberie Centrale', montant_ttc: 1100 } }))
  vi.stubGlobal('fetch', appel)
  return appel
}

async function reinitialiserBase() {
  localStorage.removeItem(CLE_STOCKAGE_MODE)
  await viderBaseLocale()
  await initialiserBaseDemo()
  useDonneesStore.setState({ loading: false })
  await useDonneesStore.getState().loadAll()
}

function envoyer(question: string) {
  const champ = screen.getAllByRole('textbox').find((el) => el.getAttribute('aria-label')?.startsWith('Question à')) as HTMLInputElement
  fireEvent.change(champ, { target: { value: question } })
  fireEvent.submit(champ.closest('form') as HTMLFormElement)
}

afterEach(() => {
  vi.unstubAllGlobals()
  poserNiveauxIA(null)
})

describe('niveauIAOuvert — lecture des attributs de #aj-root', () => {
  it('racine absente : fermé', () => {
    poserNiveauxIA(null)
    expect(niveauIAOuvert('texte')).toBe(false)
    expect(niveauIAOuvert('pieces')).toBe(false)
  })

  it('« oui » ouvre le niveau, « non » le ferme, chacun pour soi', () => {
    poserNiveauxIA({ texte: true, pieces: false })
    expect(niveauIAOuvert('texte')).toBe(true)
    expect(niveauIAOuvert('pieces')).toBe(false)
    poserNiveauxIA({ texte: false, pieces: true })
    expect(niveauIAOuvert('texte')).toBe(false)
    expect(niveauIAOuvert('pieces')).toBe(true)
  })

  it('attribut absent ou valeur inconnue : fermé', () => {
    poserNiveauxIA({ texte: true, pieces: true })
    const racine = document.getElementById('aj-root') as HTMLElement
    racine.removeAttribute('data-ia-texte')
    racine.setAttribute('data-ia-pieces', 'true')
    expect(niveauIAOuvert('texte')).toBe(false)
    expect(niveauIAOuvert('pieces')).toBe(false)
  })

  it('fermerNiveauIA ferme le seul niveau nommé, pour la durée de la page ; sans racine, ne fait rien', () => {
    poserNiveauxIA({ texte: true, pieces: true })
    fermerNiveauIA('pieces')
    expect(niveauIAOuvert('pieces')).toBe(false)
    expect(niveauIAOuvert('texte')).toBe(true)
    expect(document.getElementById('aj-root')?.getAttribute('data-ia-pieces')).toBe('non')
    poserNiveauxIA(null)
    expect(() => fermerNiveauIA('texte')).not.toThrow()
    expect(document.getElementById('aj-root')).toBeNull()
  })
})

describe('textes proposés (à valider sur captures)', () => {
  it('deux phrases, sans « momentanément », sans invitation à réessayer, sans nom de rôle interne', () => {
    expect(MESSAGE_IA_NON_ACTIVEE).toEqual({ texte: PHRASE_TEXTE, pieces: PHRASE_PIECES })
    for (const phrase of Object.values(MESSAGE_IA_NON_ACTIVEE)) {
      expect(phrase).not.toMatch(/momentan|[Rr]éessa|syndic|super|admin|titulaire|membre/)
    }
  })

  it('messageErreurOutilIA : la phrase du niveau ; les autres messages inchangés', () => {
    expect(messageErreurOutilIA(new ErreurOutilIA(403, 'ia_non_activee', 'texte'))).toBe(PHRASE_TEXTE)
    expect(messageErreurOutilIA(new ErreurOutilIA(403, 'ia_non_activee', 'pieces'))).toBe(PHRASE_PIECES)
    expect(messageErreurOutilIA(new ErreurOutilIA(403, 'acces_refuse'))).toBe('L’assistant IA est momentanément indisponible. Réessayez dans un instant.')
    expect(messageErreurOutilIA(new ErreurOutilIA(502, 'ia_indisponible'))).toBe('L’assistant IA est momentanément indisponible. Réessayez dans un instant.')
    expect(messageErreurOutilIA(new ErreurOutilIA(401, null))).toBe('Session expirée : reconnectez-vous pour utiliser l’assistant IA.')
    expect(messageErreurOutilIA(new ErreurOutilIA(429, null))).toBe('Trop de demandes en peu de temps : réessayez dans une minute.')
    expect(messageErreurOutilIA(new ErreurOutilIA(0, 'reseau'))).toBe('Connexion impossible : vérifiez le réseau, puis réessayez.')
  })
})

describe('outils IA — aucun envoi quand le niveau est fermé', () => {
  const refuse = (niveau: 'texte' | 'pieces') => expect.objectContaining({ name: 'ErreurOutilIA', statut: 403, code: 'ia_non_activee', niveau })

  it('« texte » fermé : le projet de PV ne poste rien', async () => {
    const appel = appelRoute()
    poserNiveauxIA({ texte: false, pieces: true })
    await expect(demanderTexteOutilIA(DEMANDE_PV)).rejects.toEqual(refuse('texte'))
    expect(appel).not.toHaveBeenCalled()
  })

  it('« pièces » fermé : ni la facture ni le devis ne partent', async () => {
    const appel = appelRoute()
    poserNiveauxIA({ texte: true, pieces: false })
    await expect(lireFactureIA(DEMANDE_FACTURE)).rejects.toEqual(refuse('pieces'))
    await expect(demanderTexteOutilIA(DEMANDE_DEVIS)).rejects.toEqual(refuse('pieces'))
    expect(appel).not.toHaveBeenCalled()
  })

  it('« texte » ouvert et « pièces » fermé : le PV poste, la facture ne poste pas', async () => {
    const appel = appelRoute()
    poserNiveauxIA({ texte: true, pieces: false })
    expect(await demanderTexteOutilIA(DEMANDE_PV)).toBe('Réponse de l’IA')
    await expect(lireFactureIA(DEMANDE_FACTURE)).rejects.toEqual(refuse('pieces'))
    expect(appel).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(appel.mock.calls[0][1]?.body)).tache).toBe('redaction-pv')
  })

  it('racine absente (attributs jamais posés) : rien ne part', async () => {
    const appel = appelRoute()
    await expect(demanderTexteOutilIA(DEMANDE_PV)).rejects.toEqual(refuse('texte'))
    await expect(demanderTexteOutilIA(DEMANDE_DEVIS)).rejects.toEqual(refuse('pieces'))
    expect(appel).not.toHaveBeenCalled()
  })

  it('drapeau périmé : le serveur répond 403 ia_non_activee, même erreur et même phrase', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'ia_non_activee' }, { status: 403 })))
    poserNiveauxIA({ texte: true, pieces: true })
    const erreur = await lireFactureIA(DEMANDE_FACTURE).catch((e: unknown) => e)
    expect(erreur).toEqual(refuse('pieces'))
    expect(messageErreurOutilIA(erreur)).toBe(PHRASE_PIECES)
    expect(messageErreurOutilIA(await demanderTexteOutilIA(DEMANDE_PV).catch((e: unknown) => e))).toBe(PHRASE_TEXTE)
  })

  it('drapeau périmé : le 403 ia_non_activee ferme le niveau dans la page, le second essai ne poste plus', async () => {
    const appel = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ error: 'ia_non_activee' }, { status: 403 }))
    vi.stubGlobal('fetch', appel)
    poserNiveauxIA({ texte: true, pieces: true })
    await expect(lireFactureIA(DEMANDE_FACTURE)).rejects.toEqual(refuse('pieces'))
    expect(appel).toHaveBeenCalledTimes(1)
    await expect(lireFactureIA(DEMANDE_FACTURE)).rejects.toEqual(refuse('pieces'))
    await expect(demanderTexteOutilIA(DEMANDE_DEVIS)).rejects.toEqual(refuse('pieces'))
    expect(appel).toHaveBeenCalledTimes(1)
    // Le niveau « texte » n'a pas été refusé : il reste ouvert, jusqu'à son propre refus.
    expect(niveauIAOuvert('texte')).toBe(true)
    await expect(demanderTexteOutilIA(DEMANDE_PV)).rejects.toEqual(refuse('texte'))
    await expect(demanderTexteOutilIA(DEMANDE_PV)).rejects.toEqual(refuse('texte'))
    expect(appel).toHaveBeenCalledTimes(2)
  })

  it('un autre refus (403 acces_refuse, 502) ne ferme pas le niveau', async () => {
    const appel = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ error: 'acces_refuse' }, { status: 403 }))
    vi.stubGlobal('fetch', appel)
    poserNiveauxIA({ texte: true, pieces: true })
    await expect(lireFactureIA(DEMANDE_FACTURE)).rejects.toMatchObject({ code: 'acces_refuse' })
    appel.mockImplementation(async () => Response.json({ error: 'ia_indisponible' }, { status: 502 }))
    await expect(lireFactureIA(DEMANDE_FACTURE)).rejects.toMatchObject({ statut: 502 })
    expect(niveauIAOuvert('pieces')).toBe(true)
    expect(appel).toHaveBeenCalledTimes(2)
  })
})

describe('écrans en démonstration — IA non activée', () => {
  beforeEach(reinitialiserBase)

  it('useAgentIA, « texte » fermé : rejet, aucun envoi, contexte de la base non construit', async () => {
    const appel = appelRoute()
    poserNiveauxIA({ texte: false, pieces: true })
    vi.mocked(construireContexteAgent).mockClear()
    const { result } = renderHook(() => useAgentIA())
    const erreur = await result.current('fixy', 'Point du jour ?').catch((e: unknown) => e)
    expect(erreur).toBeInstanceOf(ErreurIANonActivee)
    expect((erreur as ErreurIANonActivee).niveau).toBe('texte')
    expect(appel).not.toHaveBeenCalled()
    expect(construireContexteAgent).not.toHaveBeenCalled()
  })

  it('niveau fermé et mot douteux : aucun nom lu, aucune fenêtre, aucun envoi ; niveau ouvert : la fenêtre s’ouvre', async () => {
    const appel = appelRoute()
    // « Mercier » : nom de famille seul d'un copropriétaire de la démonstration, donc un mot douteux.
    const douteux = 'Mercier a-t-il payé ?'
    const confirmer = vi.fn<Confirmer>(async () => null)
    const { result } = renderHook(() => useAgentIA())
    const essais = [
      () => result.current('fixy', douteux, { confirmer }),
      () => demanderTexteOutilIA({ ...DEMANDE_PV, resolutions: [douteux] }, undefined, confirmer),
      () => demanderTexteOutilIA({ ...DEMANDE_DEVIS, texte: douteux }, undefined, confirmer),
    ]
    poserNiveauxIA({ texte: false, pieces: false })
    vi.mocked(lireNomsConnus).mockClear()
    for (const essai of essais) await expect(essai()).rejects.not.toBeInstanceOf(EnvoiAnnule)
    expect(lireNomsConnus).not.toHaveBeenCalled()
    expect(confirmer).not.toHaveBeenCalled()
    poserNiveauxIA({ texte: true, pieces: true })
    for (const essai of essais) await expect(essai()).rejects.toBeInstanceOf(EnvoiAnnule)
    expect(lireNomsConnus).toHaveBeenCalled()
    expect(confirmer).toHaveBeenCalledTimes(essais.length)
    expect(appel).not.toHaveBeenCalled()
  })

  it('useAgentIA, « texte » ouvert : la question part, avec le contexte', async () => {
    const appel = appelRoute()
    poserNiveauxIA({ texte: true, pieces: false })
    const { result } = renderHook(() => useAgentIA())
    expect(await result.current('fixy', 'Point du jour ?')).toBe('Réponse de l’IA')
    expect(appel).toHaveBeenCalledTimes(1)
  })

  it('useAgentIA, drapeau périmé : le 403 ia_non_activee du serveur donne le même rejet', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'ia_non_activee' }, { status: 403 })))
    poserNiveauxIA({ texte: true, pieces: true })
    const { result } = renderHook(() => useAgentIA())
    await expect(result.current('max', 'Quelle majorité ?')).rejects.toBeInstanceOf(ErreurIANonActivee)
  })

  it('useAgentIA, drapeau périmé : le second essai ne reposte pas le contexte de la base', async () => {
    const appel = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ error: 'ia_non_activee' }, { status: 403 }))
    vi.stubGlobal('fetch', appel)
    poserNiveauxIA({ texte: true, pieces: true })
    const { result } = renderHook(() => useAgentIA())
    await expect(result.current('max', 'Quelle majorité ?')).rejects.toBeInstanceOf(ErreurIANonActivee)
    expect(appel).toHaveBeenCalledTimes(1)
    vi.mocked(construireContexteAgent).mockClear()
    await expect(result.current('fixy', 'Point du jour ?')).rejects.toBeInstanceOf(ErreurIANonActivee)
    expect(appel).toHaveBeenCalledTimes(1)
    expect(construireContexteAgent).not.toHaveBeenCalled()
    expect(niveauIAOuvert('pieces')).toBe(true)
  })

  it('useAgentIA : une panne (502) ne ferme pas le niveau', async () => {
    const appel = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ error: 'ia_indisponible' }, { status: 502 }))
    vi.stubGlobal('fetch', appel)
    poserNiveauxIA({ texte: true, pieces: true })
    const { result } = renderHook(() => useAgentIA())
    await expect(result.current('max', 'Quelle majorité ?')).rejects.toThrow('HTTP 502')
    await expect(result.current('max', 'Quelle majorité ?')).rejects.toThrow('HTTP 502')
    expect(appel).toHaveBeenCalledTimes(2)
  })

  it('agent en démonstration : réponse type locale et toast proposé, aucun envoi', async () => {
    const appel = appelRoute()
    poserNiveauxIA({ texte: false, pieces: false })
    await act(async () => {
      render(<ToastProvider><MaxJuridiqueModule /></ToastProvider>)
    })
    envoyer('Quelle majorité pour désigner le syndic ?')
    expect(await screen.findByText('Réponse de démonstration')).toBeInTheDocument()
    expect(screen.getByText(`${PHRASE_TEXTE.slice(0, -1)} : réponse type affichée.`)).toBeInTheDocument()
    expect(screen.queryByText('Max rédige sa réponse…')).toBeNull()
    expect(document.body.textContent).not.toMatch(/momentanément|Réessayez/)
    expect(appel).not.toHaveBeenCalled()
  })

  it('Alfredo : brouillon inchangé, un seul toast (aucune rédaction annoncée), aucun envoi', async () => {
    const appel = appelRoute()
    poserNiveauxIA({ texte: false, pieces: true })
    const brouillon = DEMO_COURRIELS_ALFREDO[0].draft.slice(0, 30)
    await act(async () => {
      render(<ToastProvider><AlfredoCourriersModule /></ToastProvider>)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
    })
    expect(await screen.findByText('Brouillon inchangé')).toBeInTheDocument()
    expect(screen.getByText(PHRASE_TEXTE)).toBeInTheDocument()
    // Pas de « Nouveau brouillon » avant le refus : il annoncerait une rédaction qui n'a pas lieu.
    expect(document.querySelectorAll('.vfx-toast')).toHaveLength(1)
    expect(screen.queryByText('Nouveau brouillon')).toBeNull()
    expect(screen.queryByText(/Alfredo rédige/)).toBeNull()
    expect(screen.getByText((_, el) => el?.className === 'alf-draft' && !!el.textContent?.includes(brouillon))).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/momentanément/)
    expect(appel).not.toHaveBeenCalled()
  })

  it('Alfredo, « texte » ouvert : « Nouveau brouillon » annoncé comme avant, puis le brouillon de l’IA', async () => {
    const appel = appelRoute()
    poserNiveauxIA({ texte: true, pieces: false })
    await act(async () => {
      render(<ToastProvider><AlfredoCourriersModule /></ToastProvider>)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
    })
    expect(await screen.findByText('Brouillon régénéré')).toBeInTheDocument()
    expect(screen.getByText('Nouveau brouillon')).toBeInTheDocument()
    expect(screen.getByText('Alfredo rédige une nouvelle proposition…')).toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.className === 'alf-draft' && !!el.textContent?.includes('Réponse de l’IA'))).toBeInTheDocument()
    expect(appel).toHaveBeenCalledTimes(1)
  })

  it('Alfredo, drapeau périmé : après le premier refus du serveur, le clic suivant n’annonce plus de rédaction', async () => {
    const appel = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ error: 'ia_non_activee' }, { status: 403 }))
    vi.stubGlobal('fetch', appel)
    poserNiveauxIA({ texte: true, pieces: true })
    await act(async () => {
      render(<ToastProvider><AlfredoCourriersModule /></ToastProvider>)
    })
    // Premier essai : la page croyait le niveau ouvert, l'annonce part avant le refus (seul cas restant, une fois par page).
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
    })
    expect(await screen.findByText('Brouillon inchangé')).toBeInTheDocument()
    expect(screen.getByText('Nouveau brouillon')).toBeInTheDocument()
    expect(appel).toHaveBeenCalledTimes(1)
    // Toasts fermés (la pile n'en garde que trois : un ancien pourrait masquer une nouvelle annonce).
    for (const fermer of screen.getAllByRole('button', { name: 'Fermer' })) fireEvent.click(fermer)
    expect(document.querySelectorAll('.vfx-toast')).toHaveLength(0)
    // Second essai : le niveau est fermé dans la page, ni annonce ni envoi.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Régénérer' }))
    })
    expect(await screen.findByText('Brouillon inchangé')).toBeInTheDocument()
    expect(document.querySelectorAll('.vfx-toast')).toHaveLength(1)
    expect(screen.queryByText('Nouveau brouillon')).toBeNull()
    expect(appel).toHaveBeenCalledTimes(1)
  })

  it('lecture de factures, « pièces » fermé : le fichier est lu sur l’appareil, rien ne part, toast proposé', async () => {
    const appel = appelRoute()
    poserNiveauxIA({ texte: true, pieces: false })
    await act(async () => {
      render(<ToastProvider><SaisieFacturesModule /></ToastProvider>)
    })
    const champ = document.querySelector('input[type="file"]') as HTMLInputElement
    await act(async () => {
      fireEvent.change(champ, { target: { files: [new File(['contenu-png'], 'facture.png', { type: 'image/png' })] } })
    })
    expect(await screen.findByText('Lecture impossible')).toBeInTheDocument()
    expect(screen.getByText(PHRASE_PIECES)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(appel).not.toHaveBeenCalled()
  })
})

describe('agent en données réelles — IA non activée', () => {
  let Max: typeof MaxJuridiqueModule
  let Toasts: typeof ToastProvider

  beforeAll(async () => {
    cleanup()
    // Le mode est lu au chargement des modules : posé dans le stockage, puis modules rechargés.
    localStorage.setItem(CLE_STOCKAGE_MODE, 'reel')
    vi.resetModules()
    ;({ MaxJuridiqueModule: Max } = await import('@/components/administrateur-judiciaire/modules/agents-ia/MaxJuridiqueModule'))
    ;({ ToastProvider: Toasts } = await import('@/components/administrateur-judiciaire/ui/toast'))
    const { MODE_ACTIF } = await import('@/lib/administrateur-judiciaire/mode')
    expect(MODE_ACTIF).toBe('reel')
    const store = await import('@/lib/administrateur-judiciaire/db/donnees-store')
    store.useDonneesStore.setState({ loading: false })
    await store.useDonneesStore.getState().loadAll()
  })
  afterAll(() => localStorage.removeItem(CLE_STOCKAGE_MODE))

  it('la phrase proposée dans la bulle, aucune réponse type, aucun envoi', async () => {
    const appel = appelRoute()
    poserNiveauxIA({ texte: false, pieces: false })
    await act(async () => {
      render(<Toasts><Max /></Toasts>)
    })
    envoyer('Quelle majorité pour désigner le syndic ?')
    expect(await screen.findByText(PHRASE_TEXTE)).toBeInTheDocument()
    expect(screen.getByText(PHRASE_TEXTE).tagName).toBe('EM')
    expect(screen.queryByText('Réponse de démonstration')).toBeNull()
    expect(document.body.textContent).not.toMatch(/momentanément|Réessayez/)
    expect(appel).not.toHaveBeenCalled()
  })

  it('panne du serveur : le message s’affiche en italique, sans tiret bas autour (décision du 25/12/2026)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'ia_indisponible' }, { status: 502 })))
    poserNiveauxIA({ texte: true, pieces: true })
    await act(async () => {
      render(<Toasts><Max /></Toasts>)
    })
    envoyer('Durée de la mission ?')
    expect((await screen.findByText(/momentanément indisponible/)).outerHTML).toBe('<em>Max (IA) est momentanément indisponible. Réessayez dans un instant.</em>')
  })

  it('drapeau périmé : le 403 ia_non_activee du serveur affiche la même phrase', async () => {
    const appel = vi.fn(async () => Response.json({ error: 'ia_non_activee' }, { status: 403 }))
    vi.stubGlobal('fetch', appel)
    poserNiveauxIA({ texte: true, pieces: true })
    await act(async () => {
      render(<Toasts><Max /></Toasts>)
    })
    envoyer('Durée de la mission ?')
    expect(await screen.findByText(PHRASE_TEXTE)).toBeInTheDocument()
    await waitFor(() => expect(appel).toHaveBeenCalledTimes(1))
    expect(document.body.textContent).not.toMatch(/momentanément|Réessayez/)
    // Seconde question dans la même page : la même phrase, sans nouvel envoi.
    envoyer('Et la majorité ?')
    await waitFor(() => expect(screen.getAllByText(PHRASE_TEXTE)).toHaveLength(2))
    expect(appel).toHaveBeenCalledTimes(1)
  })
})

describe('garde de sources — pas de troisième appel qui échapperait au contrôle du niveau', () => {
  it('dans components/administrateur-judiciaire, seuls useAgentIA.ts et appelOutilIA.ts appellent la couche d’envoi, et aucun fichier ne nomme les routes d’IA', () => {
    const dossier = join(__dirname, '..', '..', 'components', 'administrateur-judiciaire')
    const quiContiennent = (motif: RegExp) =>
      readdirSync(dossier, { recursive: true })
        .map(String)
        .filter((fichier) => /\.tsx?$/.test(fichier))
        .filter((fichier) => motif.test(readFileSync(join(dossier, fichier), 'utf8')))
        .map((fichier) => fichier.replaceAll('\\', '/'))
        .sort()
    expect(quiContiennent(/\bposterIA\(/)).toEqual(['modules/agents-ia/useAgentIA.ts', 'modules/outils-ia/appelOutilIA.ts'])
    // Les routes ne sont nommées que par la couche d'envoi (lib/administrateur-judiciaire/ia/envoi-ia.ts, garde-envoi-ia).
    expect(quiContiennent(/['"`]\/api\/administrateur-judiciaire\/(agent|outils)\b/)).toEqual([])
  })

  it('le contrôle du niveau précède la lecture de la base et l’envoi, dans les deux fichiers', () => {
    const dossier = join(__dirname, '..', '..', 'components', 'administrateur-judiciaire', 'modules')
    const agent = readFileSync(join(dossier, 'agents-ia', 'useAgentIA.ts'), 'utf8')
    expect(agent.indexOf("niveauIAOuvert('texte')")).toBeGreaterThan(-1)
    expect(agent.indexOf("niveauIAOuvert('texte')")).toBeLessThan(agent.indexOf('donnees.copros'))
    expect(agent.indexOf("niveauIAOuvert('texte')")).toBeLessThan(agent.indexOf('posterIA('))
    const outils = readFileSync(join(dossier, 'outils-ia', 'appelOutilIA.ts'), 'utf8')
    expect(outils.indexOf('niveauIAOuvert(niveau)')).toBeGreaterThan(-1)
    expect(outils.indexOf('niveauIAOuvert(niveau)')).toBeLessThan(outils.indexOf('posterIA('))
  })
})
