/**
 * Écran Chantiers (BTP), deux défauts de largeur antérieurs relevés au banc du 18/12/2026 :
 * 1. Colonne « Avanc. » : la barre .v5-prog-bg, en flex 1 sans largeur minimale, tombait à quelques pixels dans un
 *    tableau serré (0 à 4 px selon le design et la largeur de la carte).
 * 2. Fenêtre « Modifier le chantier », ligne d'ajout des « Dépenses du chantier » : les pistes en fr gardaient la
 *    largeur minimale de la liste de TVA (420 px en Rétro, 513 à 516 px dans le nouveau design pour l'option du
 *    carburant) ; la fenêtre défilait de côté et deux champs tombaient à 20-30 px.
 * jsdom ne calcule pas de mise en page : ces tests lisent la règle et le style posés. Un banc Chromium hors dépôt
 * (feuilles de style réelles, dans les deux designs) en a mesuré l'effet : barre à 40 px, ligne d'ajout sans
 * débordement dans la fenêtre de 600 px.
 * Puis, décision de Frédéric du 18/12/2026, la ligne d'ajout passe sur deux lignes, chacune à la ligne sur un écran
 * étroit. Même banc : deux lignes à 600 px, date de 177 à 183 px ; trois lignes sur téléphone (343 px), date de 185 à
 * 204 px ; aucun champ tronqué (date naturelle : 125 px en Rétro, 152 px dans le nouveau design). Sur une ligne : date
 * de 77 à 81 px à 600 px, de 30 à 33 px sur téléphone.
 * Relecture adverse du même soir : sur deux lignes, la liste de TVA gardait 152 à 158 px à 600 px, quand sa plus longue
 * option en demande de 309 à 513 (gazole à 50 % au Portugal, carburant à 80 % en France, selon la langue et le design).
 * Trois rangées : type, description et montant ; la TVA seule, étirée ; la date et le bouton. Même banc : rien de
 * tronqué à 600 ni à 900 px (TVA de 524 à 526 px à 600 px) ; sur téléphone, la TVA garde toute la largeur (267 à
 * 269 px), sans débordement.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

import { DepensesObraEditeur } from '@/components/dashboard/btp/DepensesObraEditeur'

afterEach(cleanup)

describe('Chantiers BTP : largeurs minimales', () => {
  it('la barre d’avancement garde une largeur minimale (dashboard-v5.css)', () => {
    const css = readFileSync(path.join(process.cwd(), 'app/(commun)/pro/dashboard/dashboard-v5.css'), 'utf8')
    const regle = /^\.v5-prog-bg \{([^}]*)\}/m.exec(css)?.[1] ?? ''
    expect(regle).toContain('flex: 1')
    expect(regle).toMatch(/min-width: 40px/)
  })

  it('ligne d’ajout des dépenses : trois rangées, la TVA seule, champs sans plancher, date d’au moins 155 px', () => {
    render(<DepensesObraEditeur depenses={[]} onAjouter={vi.fn(async () => true)} onRetirer={vi.fn(async () => true)} isPt={false} pays="FR" isV5 dl="fr-FR" />)
    const type = screen.getByRole('combobox', { name: 'Type de dépense' })
    const description = screen.getByRole('textbox', { name: 'Description de la dépense' })
    const montant = screen.getByRole('textbox', { name: 'Montant payé (€)' })
    const tva = screen.getByRole('combobox', { name: 'Le montant comprend-il la TVA ?' })
    const date = screen.getByLabelText('Date de la dépense')
    const bouton = screen.getByRole('button', { name: /Ajouter/ })
    // Première rangée : type, description et montant ; puis la TVA seule, directement dans la colonne (étirée à sa
    // largeur) ; puis la date et le bouton. L'ordre du DOM, celui du clavier, ne change pas.
    const colonne = tva.parentElement as HTMLElement
    for (const champ of [description, montant]) expect(champ.parentElement).toBe(type.parentElement)
    expect(bouton.parentElement).toBe(date.parentElement)
    expect(Array.from(colonne.children)).toEqual([type.parentElement, tva, date.parentElement])
    expect(colonne.style.flexDirection).toBe('column')
    for (const rangee of [type.parentElement, date.parentElement] as HTMLElement[]) {
      expect(rangee.style.display).toBe('flex')
      expect(rangee.style.flexWrap).toBe('wrap')
    }
    // Sans plancher (min-width 0) : une liste n'impose pas la largeur de sa plus longue option à sa rangée. La TVA, seule
    // dans la colonne, prend la largeur de la fenêtre : ni base ni plancher à elle.
    for (const champ of [type, description, montant, date]) expect(champ.getAttribute('style')).toMatch(/min-width: 0/)
    expect(tva.getAttribute('style')).toBeNull()
    expect(date.style.flex).toBe('1 1 155px')
  })
})
