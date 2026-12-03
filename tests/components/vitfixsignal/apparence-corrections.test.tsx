// tests/components/vitfixsignal/apparence-corrections.test.tsx
//
// Corrections de la relecture de l'apparence de Vitfix Signal (décision du 02/12/2026). Données fictives.
//   - la page de désinscription ne porte AUCUNE marque Vitfix (décision F3) ;
//   - le logo d'un cabinet reste le premier élément de sa carte, sans bande ni logo Vitfix (décision d-10) ;
//   - les classes qui doivent l'emporter sur app/globals.css (commun au site) portent « ! » ;
//   - étiquettes en capitales seulement pour les étiquettes courtes et fixes.

import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import DesinscriptionDiffusionQr from '@/components/vitfixsignal/DesinscriptionDiffusionQr'
import PagePleineQr from '@/components/vitfixsignal/espace/PagePleineQr'
import { BandeNomQr, THEME_SIGNAL_ESPACE, THEME_SIGNAL_PUBLIC, CLASSES_SAISIE_QR, CLASSES_MENU_QR } from '@/components/vitfixsignal/apparence'

const DOSSIER = path.resolve(__dirname, '../../../components/vitfixsignal')
const lire = (relatif: string) => fs.readFileSync(path.join(DOSSIER, relatif), 'utf8')

describe('désinscription : aucune marque Vitfix (décision F3)', () => {
  const sansMarque = (conteneur: HTMLElement) => {
    expect(conteneur.textContent ?? '').not.toMatch(/vitfix/i)
    for (const el of conteneur.querySelectorAll('[aria-label],[alt],[title]')) {
      for (const attribut of ['aria-label', 'alt', 'title']) expect(el.getAttribute(attribut) ?? '').not.toMatch(/vitfix/i)
    }
    expect(conteneur.querySelector('[role="img"]')).toBeNull()
  }

  it('lien sans jeton (état « inconnu »)', () => {
    window.history.replaceState(null, '', '/cabinet-exemple/desinscription/')
    const { container } = render(<DesinscriptionDiffusionQr identifiant="cabinet-exemple" cabinet={null} />)
    sansMarque(container)
  })

  it('le composant n’importe ni le logo ni la bande Vitfix', () => {
    const source = lire('DesinscriptionDiffusionQr.tsx')
    expect(source).not.toMatch(/LogoVitfixSignal|BandeLogoQr|BandeNomQr/)
    expect(source).toMatch(/BandeNeutreQr/)
  })

  it('fond du gabarit sans coquille : blanc, plus de crème', () => {
    const racine = fs.readFileSync(path.resolve(__dirname, '../../../app/(sans-coquille)/layout.tsx'), 'utf8')
    expect(racine).not.toContain('#F7F4EE')
    const route = fs.readFileSync(path.resolve(__dirname, '../../../app/api/vitfixsignal/desinscription/un-clic/[jeton]/route.ts'), 'utf8')
    expect(route).not.toMatch(/#0D1B2E|#1F2D3D/)
  })
})

describe('bande de la page pleine', () => {
  it('par défaut : le logo Vitfix Signal ; avec bande={null} : aucune bande ; avec le nom d’un cabinet : sans logo Vitfix', () => {
    const defaut = render(<PagePleineQr>x</PagePleineQr>)
    expect(defaut.container.querySelector('[role="img"][aria-label="Vitfix Signal"]')).not.toBeNull()
    defaut.unmount()
    const sans = render(<PagePleineQr bande={null}><span>premier</span></PagePleineQr>)
    expect(sans.container.querySelector('[role="img"]')).toBeNull()
    expect((sans.container.querySelector('.rounded-2xl') as HTMLElement).firstElementChild?.textContent).toBe('premier')
    sans.unmount()
    const nom = render(<PagePleineQr bande={<BandeNomQr nom="Cabinet Exemple" />}>x</PagePleineQr>)
    expect(nom.container.textContent).toContain('Cabinet Exemple')
    expect(nom.container.querySelector('[role="img"]')).toBeNull()
  })
})

describe('classes prioritaires sur app/globals.css', () => {
  const texte = JSON.stringify([THEME_SIGNAL_ESPACE, THEME_SIGNAL_PUBLIC, CLASSES_SAISIE_QR, CLASSES_MENU_QR])
  it('focus : couleur du contour importante (globals.css : #FFC107 sans calque)', () => {
    expect(THEME_SIGNAL_ESPACE.bouton.focus).toContain('focus-visible:outline-[#0D0D0D]!')
    expect(CLASSES_SAISIE_QR).toContain('focus-visible:outline-[#0D0D0D]!')
    expect(CLASSES_MENU_QR.lateral.lien).toContain('focus-visible:outline-[#FFD600]!')
    expect(CLASSES_MENU_QR.bas.focus).toContain('focus-visible:outline-[#FFD600]!')
    expect(texte).not.toMatch(/focus(-visible)?:outline-\[#[0-9A-Fa-f]{6}\](?!!)/)
  })
  it('bouton désactivé : opacité pleine (contraste #6B6B6B sur #EFEFEF) ; texte d’exemple #6B6B6B', () => {
    expect(THEME_SIGNAL_ESPACE.bouton.desactive).toContain('disabled:opacity-100!')
    expect(CLASSES_SAISIE_QR).toContain('placeholder:text-[#6B6B6B]!')
  })
  it('aucun module ne reprend la couleur de focus du site', () => {
    expect(texte).not.toContain('#FFC107')
  })
})

describe('étiquettes en capitales : courtes et fixes seulement', () => {
  it.each([
    ['AssistantImportQr.tsx', 2], ['BureauxCabinetQr.tsx', 1], ['FenetreDepartGestionnaireQr.tsx', 2],
    ['ReglagesDiffusionCabinetQr.tsx', 1], ['ModaleCoproprieteQr.tsx', 2],
  ] as const)('%s : étiquettes à donnée ou en phrase en « question »', (fichier, minimum) => {
    expect((lire(fichier).match(/\bquestion>|\bquestion$/gm) ?? []).length).toBeGreaterThanOrEqual(minimum)
  })
  it('Se déconnecter de l’en-tête en pilule', () => {
    expect(lire('espace/EspaceVitfixSignal.tsx')).toMatch(/className="rounded-\[30px\]!"[^>]*onClick=\{onDeconnexion\}/)
  })
})

describe('logo d’un cabinet : sa place ne change pas', () => {
  it('invitation et confirmation : bande Vitfix seulement sans logo de cabinet', () => {
    for (const f of ['InvitationAccesQr.tsx', 'ConfirmationAdresseQr.tsx']) {
      expect(lire(f)).toMatch(/\{logo \? <ImageLogoCabinetQr[^>]*\/> : <BandeLogoQr \/>\}/)
    }
  })
  it('connexion : bande nulle avec logo, bande au nom du cabinet sinon, logo Vitfix pour la connexion générale', () => {
    expect(lire('espace/ConnexionEspaceQr.tsx')).toMatch(/contexte\.logo \? null : contexte\.cabinet \? <BandeNomQr nom=\{contexte\.nom\} \/> : undefined/)
  })
})
