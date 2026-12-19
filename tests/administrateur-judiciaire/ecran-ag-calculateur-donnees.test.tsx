import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CalculateurMajorite } from '@/components/administrateur-judiciaire/modules/mandat/CalculateurMajorite'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'

/**
 * Décision du 02/12/2026 (page « Décisions du 30/11 », point #927 · 2, réponse A) : le calculateur de majorité de l'AG
 * élective demande la case « travaux du f de l'art. 25 », le nombre total de copropriétaires et le nombre de présents,
 * représentés ou votants par correspondance. Avec ces données, il conclut ; champs vides (par défaut), il garde le
 * comportement de #927 (décision F20).
 */

async function rendre(element: ReactElement): Promise<void> {
  await act(async () => {
    render(
      <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
        <RoleCabinetContext.Provider value="Direction">{element}</RoleCabinetContext.Provider>
      </ToastContext.Provider>,
    )
  })
}

afterEach(cleanup)

const CASE_F = "Travaux du f de l'art. 25"
const TOTAL = 'Copropriétaires au total (nombre)'
const VOTANTS = 'Présents, représentés ou votants par correspondance (nombre)'
const MESSAGE_INCOHERENTS =
  'Nombres de copropriétaires incohérents\u00A0: les copropriétaires pour ne peuvent pas dépasser les présents, représentés ou votants par correspondance, ni ceux-ci le total\u00A0; le total compte au moins un copropriétaire et tous sont des nombres entiers. Le total et les présents ne sont pas pris en compte.'

const saisir = (libelle: string, valeur: string) => fireEvent.change(screen.getByLabelText(libelle), { target: { value: valeur } })
const choisir = (majorite: string) => fireEvent.change(screen.getByRole('combobox', { name: 'Majorité' }), { target: { value: majorite } })
const passerelle = (article: 'Art. 25-1' | 'Art. 26-1') => (screen.getByText(article).parentElement as HTMLElement).textContent
const resultat = () => screen.getByText(/^(Adoptée|Rejetée|À vérifier)$/).textContent

describe('#927 · 2 A — case « travaux du f de l’art. 25 »', () => {
  it('demandée en art. 25 seulement, non cochée par défaut', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={40} />)
    const caseF = screen.getByRole('checkbox', { name: CASE_F }) as HTMLInputElement
    expect(caseF.checked).toBe(false)
    for (const majorite of ['art24', 'art26', 'unanimite']) {
      choisir(majorite)
      expect(screen.queryByRole('checkbox', { name: CASE_F }), majorite).toBeNull()
    }
    choisir('art25')
    expect(screen.getByRole('checkbox', { name: CASE_F })).toBeTruthy()
  })

  it('sous le tiers : non cochée, texte de #927 ; cochée, la nouvelle assemblée est ouverte', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={40} />)
    saisir('Voix pour', '3000')
    saisir('Voix contre', '6000')
    expect(passerelle('Art. 25-1')).toBe(
      "Art. 25-1 · Moins du tiers des voix : pas de second vote immédiat. Pour les seuls travaux du f de l'art. 25 (économies d'énergie, réduction des émissions de gaz à effet de serre), une nouvelle assemblée, convoquée dans les trois mois sur un projet identique, peut statuer à la majorité de l'art. 24.",
    )
    fireEvent.click(screen.getByRole('checkbox', { name: CASE_F }))
    expect(passerelle('Art. 25-1')).toBe(
      "Art. 25-1 · Moins du tiers des voix : pas de second vote immédiat. Travaux du f de l'art. 25 : une nouvelle assemblée, convoquée dans les trois mois sur un projet identique, peut statuer à la majorité de l'art. 24.",
    )
    expect(resultat()).toBe('Rejetée')
  })
})

describe('#927 · 2 A — nombre total de copropriétaires et présents, représentés ou votants par correspondance', () => {
  it('demandés en art. 26 seulement, vides par défaut (le total n’est pas pré-rempli avec les copropriétaires enregistrés)', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={3} />)
    expect(screen.queryByLabelText(TOTAL)).toBeNull()
    expect(screen.queryByLabelText(VOTANTS)).toBeNull()
    choisir('art26')
    expect((screen.getByLabelText(TOTAL) as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText(VOTANTS) as HTMLInputElement).value).toBe('')
  })

  it('art. 26 : « Adoptée » se compte sur le total saisi, plus sur les seuls copropriétaires enregistrés', async () => {
    // 3 copropriétaires enregistrés, dont 2 pour, dans un syndicat qui en compte 40.
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={3} />)
    choisir('art26')
    saisir('Voix pour', '7000')
    saisir('Voix contre', '1000')
    saisir('Copropriétaires pour (nombre)', '2')
    // Total vide : les 3 copropriétaires enregistrés ne disent pas la majorité des membres du syndicat (L. 1965 art. 26,
    // al. 1) ; pas de « Adoptée » (contrôle juridique de la branche) : la condition est énoncée, sans passerelle.
    expect(resultat()).toBe('À vérifier')
    expect(screen.getByText('À vérifier').className).toMatch(/\bamber\b/)
    expect(screen.getByText(/^Membres pour/).textContent).toBe(
      'Membres pour 2 : majorité en nombre atteinte si le syndicat compte 3 copropriétaires au plus (nombre total à saisir) · voix pour 7\u00a0000 sur 10\u00a0000 : 70.0 % (deux tiers requis).',
    )
    expect(screen.queryByText('Art. 26-1')).toBeNull()
    saisir(TOTAL, '3')
    expect(resultat()).toBe('Adoptée')
    saisir(TOTAL, '40')
    expect(resultat()).toBe('Rejetée')
    expect(screen.getByText(/^Membres pour/).textContent).toBe(
      'Membres pour 2 sur 40 (majorité en nombre non atteinte) · voix pour 7\u00a0000 sur 10\u00a0000 : 70.0 % (deux tiers requis).',
    )
    // Votants inconnus : la condition de l'art. 26-1 est énoncée (texte de #927).
    expect(passerelle('Art. 26-1')).toBe(
      "Art. 26-1 · Tiers des voix de tous les copropriétaires atteint. Second vote immédiat à la majorité de l'art. 25, sans nouveau second vote de l'art. 25-1 (D. 1967 art. 19-1), si le nombre de copropriétaires pour (2) atteint la moitié des membres présents, représentés ou ayant voté par correspondance (4 au plus) : à vérifier sur la feuille de présence.",
    )
    saisir(VOTANTS, '4')
    expect(passerelle('Art. 26-1')).toBe(
      "Art. 26-1 · Au moins la moitié des membres présents, représentés ou ayant voté par correspondance et le tiers des voix de tous les copropriétaires : second vote immédiat à la majorité de l'art. 25, sans nouveau second vote de l'art. 25-1 (D. 1967 art. 19-1).",
    )
    saisir(VOTANTS, '5')
    expect(passerelle('Art. 26-1')).toBe("Art. 26-1 · Conditions de l'art. 26-1 non réunies.")
    // Champs vidés : de nouveau à vérifier.
    saisir(VOTANTS, '')
    saisir(TOTAL, '')
    expect(resultat()).toBe('À vérifier')
  })

  it('aucun copropriétaire enregistré (« ? ») et total vide : pas de « Adoptée » sur une base nulle', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={0} />)
    choisir('art26')
    saisir('Voix pour', '7000')
    saisir('Voix contre', '1000')
    saisir('Copropriétaires pour (nombre)', '3')
    expect(resultat()).toBe('À vérifier')
    expect(screen.getByText(/^Membres pour/).textContent).toMatch(/^Membres pour 3 : majorité en nombre atteinte si le syndicat compte 5 copropriétaires au plus \(nombre total à saisir\) · /)
    saisir(TOTAL, '5')
    expect(resultat()).toBe('Adoptée')
    saisir(TOTAL, '6')
    expect(resultat()).toBe('Rejetée')
  })

  it('présents saisis sans total : l’art. 26-1 conclut, « Adoptée » reste compté comme dans #927', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={40} />)
    choisir('art26')
    saisir('Voix pour', '4000')
    saisir('Voix contre', '2000')
    saisir('Copropriétaires pour (nombre)', '12')
    expect(passerelle('Art. 26-1')).toMatch(/\(24 au plus\) : à vérifier sur la feuille de présence\.$/)
    saisir(VOTANTS, '24')
    expect(passerelle('Art. 26-1')).toMatch(/^Art\. 26-1 · Au moins la moitié des membres présents/)
    expect(resultat()).toBe('Rejetée')
  })

  it('nombres incohérents : message, et calcul sans le total ni les présents', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={40} />)
    choisir('art26')
    saisir('Voix pour', '4000')
    saisir('Voix contre', '2000')
    saisir('Copropriétaires pour (nombre)', '12')
    saisir(TOTAL, '40')
    saisir(VOTANTS, '10')
    expect(screen.getByText(/^Nombres de copropriétaires incohérents/).textContent).toBe(MESSAGE_INCOHERENTS)
    expect(passerelle('Art. 26-1')).toMatch(/\(24 au plus\) : à vérifier sur la feuille de présence\.$/)
    saisir(VOTANTS, '24')
    expect(screen.queryByText(/^Nombres de copropriétaires incohérents/)).toBeNull()
    expect(passerelle('Art. 26-1')).toMatch(/^Art\. 26-1 · Au moins la moitié des membres présents/)
    // Hors de l'art. 26, ces nombres ne servent pas : pas de message.
    saisir(VOTANTS, '10')
    expect(screen.getByText(/^Nombres de copropriétaires incohérents/)).toBeTruthy()
    choisir('art25')
    expect(screen.queryByText(/^Nombres de copropriétaires incohérents/)).toBeNull()
  })

  it('total de 0 copropriétaire : message, et le total n’est pas pris en compte (un syndicat compte des membres)', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={40} />)
    choisir('art26')
    saisir('Voix pour', '7000')
    saisir('Voix contre', '1000')
    saisir('Copropriétaires pour (nombre)', '3')
    saisir(TOTAL, '0')
    expect(screen.getByText(/^Nombres de copropriétaires incohérents/).textContent).toBe(MESSAGE_INCOHERENTS)
    // Calcul sans total (décision du 08/12/2026) : deux tiers des voix atteints, à vérifier ; les 40 fiches ne sont pas
    // présentées comme 40 membres.
    expect(screen.getByText(/^Membres pour/).textContent).toBe(
      'Membres pour 3 : majorité en nombre atteinte si le syndicat compte 5 copropriétaires au plus (nombre total à saisir) · voix pour 7\u00a0000 sur 10\u00a0000 : 70.0 % (deux tiers requis).',
    )
    expect(resultat()).toBe('À vérifier')
  })
})

/**
 * Décision du 08/12/2026 (vérification de droit, Q9 et Q10) : une fiche ne vaut pas un membre (une personne à plusieurs
 * lots, une indivision ont plusieurs fiches). Sans le total, « Rejetée » n'est sûr que sous les deux tiers des voix ; dès
 * les deux tiers, « À vérifier », et le nombre de fiches n'est plus affiché comme un nombre de membres.
 */
describe('décision du 08/12/2026 — art. 26 sans total : une fiche ne vaut pas un membre', () => {
  it('10 fiches, 4 pour, deux tiers des voix, total vide : « À vérifier », sans « sur 10 » ni passerelle ; total 6 saisi : « Adoptée »', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={10} />)
    choisir('art26')
    saisir('Voix pour', '7000')
    saisir('Voix contre', '1000')
    saisir('Copropriétaires pour (nombre)', '4')
    expect(resultat()).toBe('À vérifier')
    expect(screen.getByText(/^Membres pour/).textContent).toBe(
      'Membres pour 4 : majorité en nombre atteinte si le syndicat compte 7 copropriétaires au plus (nombre total à saisir) · voix pour 7\u00a0000 sur 10\u00a0000 : 70.0 % (deux tiers requis).',
    )
    expect(screen.queryByText('Art. 26-1')).toBeNull()
    saisir(TOTAL, '6')
    expect(resultat()).toBe('Adoptée')
    saisir(TOTAL, '8')
    expect(resultat()).toBe('Rejetée')
    expect(screen.getByText(/^Membres pour/).textContent).toBe(
      'Membres pour 4 sur 8 (majorité en nombre non atteinte) · voix pour 7\u00a0000 sur 10\u00a0000 : 70.0 % (deux tiers requis).',
    )
  })

  it('total vide, sous les deux tiers : « Rejetée », passerelle gardée ; aucun copropriétaire pour : « Rejetée », sans « sur 10 »', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={10} />)
    choisir('art26')
    saisir('Voix pour', '4000')
    saisir('Voix contre', '2000')
    saisir('Copropriétaires pour (nombre)', '4')
    expect(resultat()).toBe('Rejetée')
    expect(passerelle('Art. 26-1')).toMatch(/\(8 au plus\) : à vérifier sur la feuille de présence\.$/)
    saisir('Voix pour', '7000')
    saisir('Copropriétaires pour (nombre)', '')
    expect(resultat()).toBe('Rejetée')
    expect(screen.getByText(/^Membres pour/).textContent).toBe(
      'Membres pour 0 (majorité en nombre non atteinte) · voix pour 7\u00a0000 sur 10\u00a0000 : 70.0 % (deux tiers requis).',
    )
  })
})
