// tests/components/vitfixsignal/constat-dde-page-serveur.test.tsx
//
// Page serveur du QR code et réglage « constat amiable dégât des eaux » du cabinet (décision du 07/12/2026) :
//   - le réglage est lu par l'id et le nom du cabinet de la copropriété, dans la langue de la page, APRÈS les contrôles
//     du chemin (jamais pour une page refusée) ;
//   - cabinet qui l'a activé : le composant reçoit le nom et l'adresse du cabinet et l'accord pour son logo, rien d'autre ;
//   - réglage inactif, colonne absente ou erreur (lecture rendue null) : propriétés d'avant, sans clé « constatDde » ;
//   - l'ancienne page /fr|pt/signalement/<jeton>/ (copropriété sans cabinet) ne le lit jamais.
// Lectures serveur simulées ; données fictives.

import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const simul = vi.hoisted(() => ({
  lire: vi.fn(),
  lireConstat: vi.fn(),
  proprietes: [] as Array<Record<string, unknown>>,
}))

vi.mock('@/lib/vitfixsignal/serveur', () => ({ lireCoproprieteEtCabinetParJetonQr: simul.lire }))
vi.mock('@/lib/vitfixsignal/serveur-information', () => ({ informationFormulaireQr: async () => null }))
vi.mock('@/lib/vitfixsignal/serveur-logo', () => ({ lireLogoPageCabinetQr: async () => null }))
vi.mock('@/lib/vitfixsignal/constat-dde/serveur', () => ({ lireConstatDdePageQr: simul.lireConstat }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-locale': 'fr' }) }))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NEXT_NOT_FOUND') },
  permanentRedirect: (url: string) => { throw new Error(`NEXT_REDIRECT_308:${url}`) },
}))
vi.mock('@/components/vitfixsignal/AppSignalementQr', () => ({
  default: (p: Record<string, unknown>) => { simul.proprietes.push(p); return null },
}))

const JETON = '0123456789abcdef0123456789abcdef'
const CONSTAT = {
  cabinetNom: 'Cabinet Exemple', cabinetAdresse: '1 place Fictive, 75000 Paris', logo: true, couleurPrincipale: null, couleurAccent: null, lien: false,
  devis: true,
}
const copro = { id: 'c1', nom: 'Résidence Les Tilleuls', adresse: '12 rue Fictive, 75000 Paris', jeton: JETON, emails_destinataires: [], actif: true, created_at: null, cabinet_id: 'k1' }
const cabinet = (identifiant: string, langue: string | null = 'fr') => ({ id: 'k1', nom: 'Cabinet Exemple', identifiant, langue })

const ouvrir = async (identifiant: string, jeton = JETON) => {
  const { default: Page } = await import('@/app/(commun)/cabinet/[identifiant]/signalement/[jeton]/page')
  return Page({ params: Promise.resolve({ identifiant, jeton }) })
}

beforeEach(() => {
  vi.clearAllMocks()
  simul.proprietes = []
  simul.lireConstat.mockResolvedValue(null)
})

describe('page du chemin client', () => {
  // Revue finale (I2) : l'interrupteur du devis est une variable du serveur, lue avec le réglage. La page doit être
  // rendue à chaque requête : pré-rendue, elle figerait au build la valeur lue ce jour-là.
  it('rendue à la requête, jamais pré-rendue : ce que le serveur lit (réglage, interrupteur du devis) est celui du moment', async () => {
    const page = await import('@/app/(commun)/cabinet/[identifiant]/signalement/[jeton]/page')
    expect(page.dynamic).toBe('force-dynamic')
    expect('revalidate' in page).toBe(false)
    expect('generateStaticParams' in page).toBe(false)
  })

  it('cabinet qui a activé la proposition : le réglage lu est passé au composant, tel quel', async () => {
    simul.lire.mockResolvedValue({ ok: true, copropriete: copro, cabinet: cabinet('cabinet-exemple') })
    simul.lireConstat.mockResolvedValue(CONSTAT)
    render(await ouvrir('cabinet-exemple'))
    expect(simul.lireConstat).toHaveBeenCalledTimes(1)
    expect(simul.lireConstat).toHaveBeenCalledWith({ id: 'k1', nom: 'Cabinet Exemple' }, 'fr')
    expect(simul.proprietes.at(-1)).toMatchObject({ jeton: JETON, langue: 'fr', constatDde: CONSTAT })
  })

  it('langue du cabinet non renseignée : page française, réglage lu en français', async () => {
    simul.lire.mockResolvedValue({ ok: true, copropriete: copro, cabinet: cabinet('cabinet-exemple', null) })
    render(await ouvrir('cabinet-exemple'))
    expect(simul.lireConstat).toHaveBeenCalledWith({ id: 'k1', nom: 'Cabinet Exemple' }, 'fr')
  })

  it('cabinet portugais : la langue de la page est transmise à la lecture (qui ne propose rien hors du français)', async () => {
    simul.lire.mockResolvedValue({ ok: true, copropriete: copro, cabinet: cabinet('cabinet-exemple', 'pt') })
    render(await ouvrir('cabinet-exemple'))
    expect(simul.lireConstat).toHaveBeenCalledWith({ id: 'k1', nom: 'Cabinet Exemple' }, 'pt')
    expect(simul.proprietes.at(-1)).not.toHaveProperty('constatDde')
  })

  it('réglage inactif, colonne absente ou erreur (lecture rendue null) : les propriétés d’avant, sans clé « constatDde »', async () => {
    simul.lire.mockResolvedValue({ ok: true, copropriete: copro, cabinet: cabinet('cabinet-exemple') })
    render(await ouvrir('cabinet-exemple'))
    expect(Object.keys(simul.proprietes.at(-1) ?? {}).sort((a, b) => a.localeCompare(b))).toEqual(['copropriete', 'information', 'jeton', 'langue'])
  })

  it('page refusée (jeton d’un autre cabinet, jeton mal formé) : le réglage n’est jamais lu', async () => {
    simul.lire.mockResolvedValue({ ok: true, copropriete: copro, cabinet: cabinet('autre-cabinet') })
    await expect(ouvrir('cabinet-exemple')).rejects.toThrow('NEXT_NOT_FOUND')
    await expect(ouvrir('cabinet-exemple', 'pas-un-jeton')).rejects.toThrow('NEXT_NOT_FOUND')
    expect(simul.lireConstat).not.toHaveBeenCalled()
  })
})

describe('ancienne page /fr|pt/signalement/<jeton>/ (copropriété sans cabinet)', () => {
  it('aucun réglage lu, aucune proposition', async () => {
    simul.lire.mockResolvedValue({ ok: true, copropriete: { ...copro, cabinet_id: null }, cabinet: null })
    const { default: PageAncienne } = await import('@/app/(commun)/signalement/[jeton]/page')
    render(await PageAncienne({ params: Promise.resolve({ jeton: JETON }) }))
    expect(simul.lireConstat).not.toHaveBeenCalled()
    expect(simul.proprietes.at(-1)).not.toHaveProperty('constatDde')
  })
})
