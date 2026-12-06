import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgElectiveModule } from '@/components/administrateur-judiciaire/modules/mandat/AgElectiveModule'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { FormModal } from '@/components/administrateur-judiciaire/ui/FormModal'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { enTeteDuModule } from './en-tete-module'

/**
 * Décision du 30/11/2026 (questions produit, F17) : la liste « Mode d'envoi » de la fenêtre « Convoquer l'AG élective »
 * propose quatre choix (LRE, prestataire qualifié, LRAR sur demande de la voie postale, remise contre émargement) ;
 * l'« accord exprès » n'y figure plus. D. 1967 art. 64, 64-1 et 64-3 relus sur Légifrance le 02/12/2026 (rédaction en
 * vigueur depuis le 25/12/2025).
 * Décision du 02/12/2026 (PR 927, point 1) : la liste s'ouvre sur une ligne vide (avant elle s'ouvrait sur la LRE, qu'on
 * pouvait donc choisir sans y penser), et le champ occupe toute la largeur de la fenêtre.
 * Décision du 03/12/2026, point #927 · c1 A : la ligne vide se lit « — Choisir — » (comme dans la fiche d'un sinistre),
 * et le libellé porte l'étoile rouge des champs obligatoires, comme « Copropriété » et « Date de l'assemblée ». Pas de
 * refus pour l'instant : la fenêtre ne crée encore rien ; le bouton refusera une case vide le jour où elle créera vraiment
 * la convocation.
 */

async function rendre(element: ReactElement, push = vi.fn()): Promise<void> {
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push, dismiss: vi.fn() }}>
        <RoleCabinetContext.Provider value="Direction">{element}</RoleCabinetContext.Provider>
      </ToastContext.Provider>,
    )
  })
}

const ouvrirConvocation = (): HTMLElement => {
  fireEvent.click(screen.getAllByRole('button', { name: /Convoquer l'AG/ })[0])
  return screen.getByRole('dialog')
}

const listeModeEnvoi = (boite: HTMLElement) => within(boite).getByLabelText(/Mode d'envoi/) as HTMLSelectElement

afterEach(cleanup)

describe('F17 — liste « Mode d’envoi » de la convocation de l’AG', () => {
  it('propose une ligne vide « — Choisir — », puis les quatre choix de la décision, dans l’ordre (c1 A)', async () => {
    await rendre(<AgElectiveModule />)
    const boite = ouvrirConvocation()
    const options = Array.from(listeModeEnvoi(boite).options).map((o) => o.textContent)
    expect(options).toEqual([
      '— Choisir —',
      'Voie électronique : LRE (D. 1967 art. 64, 1°)',
      'Voie électronique : prestataire qualifié (art. 64, 2°)',
      'LRAR (voie postale demandée, art. 64-1)',
      'Remise contre émargement (art. 64-3)',
    ])
    expect(boite.textContent).not.toMatch(/accord exprès/)
  })

  it('s’ouvre sur la ligne vide, aussi après un choix et une réouverture', async () => {
    await rendre(<AgElectiveModule />)
    const boite = ouvrirConvocation()
    expect(listeModeEnvoi(boite).value).toBe('')
    expect(listeModeEnvoi(boite).selectedIndex).toBe(0)
    fireEvent.change(listeModeEnvoi(boite), { target: { value: 'Remise contre émargement (art. 64-3)' } })
    expect(listeModeEnvoi(boite).value).toBe('Remise contre émargement (art. 64-3)')
    fireEvent.click(within(boite).getByRole('button', { name: 'Annuler' }))
    const rouverte = listeModeEnvoi(ouvrirConvocation())
    expect(rouverte.value).toBe('')
    expect(rouverte.selectedOptions[0]?.textContent).toBe('— Choisir —')
  })

  it('le libellé « Mode d’envoi » porte l’étoile rouge des champs obligatoires, comme les autres de la fenêtre (c1 A)', async () => {
    await rendre(<AgElectiveModule />)
    const boite = ouvrirConvocation()
    const obligatoires = Array.from(boite.querySelectorAll('.field'))
      .filter((champ) => champ.querySelector('label > .field-req'))
      .map((champ) => champ.querySelector('label')?.textContent?.replaceAll('*', ''))
    expect(obligatoires).toEqual(['Copropriété', "Date de l'assemblée", "Mode d'envoi"])
    const etoile = within(boite).getByText(/Mode d'envoi/, { selector: 'label' }).querySelector('.field-req')
    expect(etoile?.textContent).toBe('*')
    expect(etoile?.getAttribute('aria-hidden')).toBe('true')
    expect(listeModeEnvoi(boite).getAttribute('aria-required')).toBe('true')
  })

  it('« Générer la convocation » ne refuse pas encore une case vide : la fenêtre se ferme sur « Simulation » (c1 A)', async () => {
    const push = vi.fn()
    await rendre(<AgElectiveModule />, push)
    const boite = ouvrirConvocation()
    expect(listeModeEnvoi(boite).value).toBe('')
    fireEvent.click(within(boite).getByRole('button', { name: 'Générer la convocation' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ title: 'Simulation' }))
  })

  it('le champ occupe toute la largeur ; « Délai de convocation » passe dessous, en demi-largeur', async () => {
    await rendre(<AgElectiveModule />)
    const boite = ouvrirConvocation()
    const champs = Array.from(boite.querySelectorAll('.field')).map((champ) => [
      champ.querySelector('label')?.textContent?.replaceAll('*', ''),
      champ.classList.contains('field-full'),
    ])
    expect(champs).toEqual([
      ['Copropriété', true],
      ["Date de l'assemblée", false],
      ['Lieu', false],
      ["Mode d'envoi", true],
      ['Délai de convocation', false],
      ['Observations', true],
    ])
  })

  it('l’en-tête de voie-notification.ts porte la décision, et plus la question', () => {
    const { texte } = enTeteDuModule('voie-notification')
    expect(texte).toMatch(/Décision du 30\/11\/2026 \(questions produit, F17\)/)
    expect(texte).toMatch(/« Voie électronique : LRE \(D\. 1967 art\. 64, 1°\) », « Voie électronique : prestataire qualifié \(art\. 64, 2°\) », « LRAR \(voie postale demandée, art\. 64-1\) », « Remise contre émargement \(art\. 64-3\) »/)
    expect(texte).not.toMatch(/est à revoir avec/)
    // La seule question encore ouverte de cet en-tête est close : plus aucune marque rouge.
    expect(texte).not.toMatch(/🔴/)
  })
})

describe('FormModal — liste avec texte d’invite (décision du 03/12/2026, point #927 · c1 A)', () => {
  const rendreFenetre = (onDone: (valeurs: Record<string, string>) => void) =>
    render(
      <FormModal
        open
        onClose={vi.fn()}
        fields={[
          { label: 'Avec invite', type: 'select', options: ['Premier', 'Second'], placeholder: '— Choisir —' },
          { label: 'Sans invite', type: 'select', options: ['Premier', 'Second'] },
        ]}
        onDone={onDone}
      />,
    )

  it('s’ouvre sur la ligne d’invite, de valeur vide, et transmet une valeur vide si rien n’est choisi', () => {
    const onDone = vi.fn()
    rendreFenetre(onDone)
    const avec = screen.getByLabelText('Avec invite') as HTMLSelectElement
    expect(Array.from(avec.options).map((o) => [o.value, o.textContent])).toEqual([
      ['', '— Choisir —'],
      ['Premier', 'Premier'],
      ['Second', 'Second'],
    ])
    expect(avec.value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    expect(onDone).toHaveBeenCalledWith({ 'cm-0': '', 'cm-1': 'Premier' })
  })

  it('transmet le choix fait ; une liste sans invite garde sa première option, comme avant', () => {
    const onDone = vi.fn()
    rendreFenetre(onDone)
    const sans = screen.getByLabelText('Sans invite') as HTMLSelectElement
    expect(Array.from(sans.options).map((o) => o.textContent)).toEqual(['Premier', 'Second'])
    expect(sans.value).toBe('Premier')
    fireEvent.change(screen.getByLabelText('Avec invite'), { target: { value: 'Second' } })
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    expect(onDone).toHaveBeenCalledWith({ 'cm-0': 'Second', 'cm-1': 'Premier' })
  })
})
