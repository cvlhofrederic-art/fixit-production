/**
 * Écran Chantiers (BTP), deux défauts de largeur antérieurs relevés au banc du 18/12/2026 (1366 px, menu ouvert) :
 * 1. Colonne « Avanc. » : la barre .v5-prog-bg, en flex 1 sans largeur minimale, tombait à 0 px (Rétro) ou 4 px
 *    (nouveau design) dans un tableau serré.
 * 2. Fenêtre « Modifier le chantier », ligne d'ajout des « Dépenses du chantier » : les pistes en fr gardaient la
 *    largeur minimale de la liste de TVA (420 à 516 px pour l'option du carburant) ; la fenêtre défilait de côté et
 *    deux champs tombaient à 20-30 px.
 * jsdom ne calcule pas de mise en page : ces tests lisent la règle et le style posés. Le banc Chromium des notes
 * partagées (defauts-anterieurs-banc-largeurs-btp.cjs) en mesure l'effet dans les deux designs.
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

  it('ligne d’ajout des dépenses : pistes sans plancher (minmax(0, …)), le bouton garde sa largeur', () => {
    render(<DepensesObraEditeur depenses={[]} onAjouter={vi.fn(async () => true)} onRetirer={vi.fn(async () => true)} isPt={false} pays="FR" isV5 dl="fr-FR" />)
    const ligne = screen.getByRole('combobox', { name: 'Type de dépense' }).parentElement as HTMLElement
    const pistes = ligne.getAttribute('style')?.match(/grid-template-columns:\s*([^;]+)/)?.[1].trim()
    expect(pistes).toBe('minmax(0, 1.3fr) minmax(0, 1.7fr) minmax(0, 1fr) minmax(0, 1.3fr) minmax(0, 1.2fr) auto')
  })
})
