import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgElectiveModule } from '@/components/administrateur-judiciaire/modules/mandat/AgElectiveModule'
import { CalculateurMajorite } from '@/components/administrateur-judiciaire/modules/mandat/CalculateurMajorite'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'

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
// Libellé du total : réponse du référent métier du 09/12/2026 (#987 · c5 B) ; avant, « Copropriétaires au total (nombre) ».
const TOTAL = 'Membres du syndicat (copropriétaires)'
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

  it('aucune fiche enregistrée et total vide : pas de « Adoptée » sur une base nulle', async () => {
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

/**
 * Réponses du référent métier du 09/12/2026 (#987 · c3 B, c5 B) et du 14/12/2026 (#987 · d1 A, d2 A, d3 A), suite de
 * #987 : libellé et aide du champ du total, une seule mention du nombre de fiches dans le sous-titre, ligne orange quand
 * le total saisi est plus petit que les fiches enregistrées, nombre entier exigé pour les copropriétaires pour.
 */
const ANCIEN_TOTAL = 'Copropriétaires au total (nombre)'
const POUR = 'Copropriétaires pour (nombre)'
const AIDE_TOTAL =
  "Membres du syndicat, présents ou non\u00A0: un par propriétaire distinct. Une personne qui a plusieurs lots, une indivision, un lot en usufruit et nue-propriété, une société\u00A0= un seul. À vérifier\u00A0: un couple pour un lot commun, une société d'attribution, une décision sur des parties communes spéciales."
const MESSAGE_POUR_NON_ENTIER =
  "Copropriétaires pour\u00A0: un nombre entier est attendu (on compte des membres du syndicat). Le résultat s'affiche une fois ce nombre corrigé."
const avertissementTotal = (total: number, fiches: number) =>
  `Total saisi\u00A0: ${total}, moins que les ${fiches} fiches enregistrées. À vérifier\u00A0: une faute de frappe, ou une même personne enregistrée pour plusieurs lots.`
const sousTitre = () => document.querySelector('.panel-head .sub') as HTMLElement
// Testing Library compare le texte normalisé (espaces insécables lues comme des espaces) : repérage par le début, puis
// texte exact par textContent.
const aideTotal = () => screen.queryByText(/^Membres du syndicat, présents ou non/)
const messagePourNonEntier = () => screen.queryByText(/^Copropriétaires pour : un nombre entier/)
const labelDe = (libelle: string) => screen.getByLabelText(libelle).closest('label') as HTMLLabelElement

describe('#987 · c5 B et d1 A — libellé et aide du champ du total', () => {
  it('libellé « Membres du syndicat (copropriétaires) » ; l’ancien libellé n’est plus affiché', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={10} />)
    choisir('art26')
    expect((screen.getByLabelText(TOTAL) as HTMLInputElement).value).toBe('')
    expect(screen.queryByLabelText(ANCIEN_TOTAL)).toBeNull()
    expect(document.body.textContent).not.toContain(ANCIEN_TOTAL)
  })

  it('aide sous le champ du total, texte exact, en gris 12 px, reliée au champ ; tous les champs de la rangée alignés par le haut', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={10} />)
    expect(aideTotal()).toBeNull()
    choisir('art26')
    const aide = aideTotal() as HTMLElement
    expect(aide.textContent).toBe(AIDE_TOTAL)
    expect(labelDe(TOTAL).contains(aide)).toBe(true)
    expect(screen.getByLabelText(TOTAL).compareDocumentPosition(aide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByLabelText(TOTAL).getAttribute('aria-describedby')).toBe(aide.id)
    expect(aide.id).not.toBe('')
    expect(aide.style.fontSize).toBe('12px')
    expect(aide.style.color).toBe('var(--navy-500)')
    expect(aide.style.maxWidth).toBe('360px')
    // Réponse du référent métier du 18/12/2026 (#1024 · c2 A) : la rangée aligne tous ses champs par le haut, pour que
    // l'aide du total ne fasse plus descendre un champ placé sur la même rangée (largeurs moyennes, 900 à 1 270 px).
    const rangee = labelDe(TOTAL).parentElement as HTMLElement
    expect(rangee.style.alignItems).toBe('start')
    const champsDeLaRangee = ['Majorité', 'Voix pour', 'Voix contre', 'Abstentions', POUR, TOTAL, VOTANTS]
    expect(Array.from(rangee.children)).toEqual(champsDeLaRangee.map(labelDe))
    for (const libelle of champsDeLaRangee) expect(labelDe(libelle).style.alignSelf, libelle).toBe('')
    // Une seule aide : pas sur les autres champs.
    expect(screen.getAllByText(/^Membres du syndicat, présents ou non/)).toHaveLength(1)
  })
})

describe('#1024 · 03 B — une seule ligne sous les champs : copropriétaires pour et présents se comptent comme le total', () => {
  const MENTION = 'Copropriétaires pour et présents\u00A0: en membres du syndicat, comme le total.'
  const mention = () => screen.queryByText(/^Copropriétaires pour et présents/)

  it('art. 26 : une ligne sous la rangée, texte exact, en gris 12 px, reliée aux deux champs ; la rangée ne change pas', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={10} />)
    expect(mention()).toBeNull()
    choisir('art26')
    const ligne = mention() as HTMLElement
    expect(ligne.textContent).toBe(MENTION)
    expect(ligne.style.fontSize).toBe('12px')
    expect(ligne.style.color).toBe('var(--navy-500)')
    const rangee = labelDe(TOTAL).parentElement as HTMLElement
    expect(rangee.nextElementSibling).toBe(ligne)
    expect(rangee.children).toHaveLength(7)
    expect(ligne.id).not.toBe('')
    for (const libelle of [POUR, VOTANTS]) expect(screen.getByLabelText(libelle).getAttribute('aria-describedby'), libelle).toBe(ligne.id)
    // Le total garde sa propre aide.
    expect(screen.getByLabelText(TOTAL).getAttribute('aria-describedby')).toBe((aideTotal() as HTMLElement).id)
  })

  it.each(['art24', 'art25'])('%s : pas de ligne, ces champs ne sont pas affichés', async (majorite) => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={10} />)
    choisir('art26')
    choisir(majorite)
    expect(mention()).toBeNull()
  })
})

describe('#987 · d2 A — une seule mention du nombre de fiches, après le nom de la copropriété', () => {
  it('sous-titre : voix, source, articles ; plus de « N copropriétaires » ; « 25-1 » et « 26-1 » tenus sur une ligne', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={10} source="Copropriété fictive · 10 fiches enregistrées" />)
    expect(sousTitre().textContent).toBe(
      '10\u00a0000 voix · Copropriété fictive · 10 fiches enregistrées · L. 1965 art. 24, 25, 25-1, 26, 26-1',
    )
    const tenus = Array.from(sousTitre().querySelectorAll('span')).filter((span) => span.style.whiteSpace === 'nowrap')
    expect(tenus.map((span) => span.textContent)).toEqual(['25-1', '26-1'])
  })

  it('sans source : voix et articles seulement (plus de « ? copropriétaires »)', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} />)
    expect(sousTitre().textContent).toBe('10\u00a0000 voix · L. 1965 art. 24, 25, 25-1, 26, 26-1')
  })

  describe('écran « AG élective », base de démonstration', () => {
    afterEach(() => useSelectionDossier.setState({ code: null, coproprietaireId: null }))

    it('la source dit « N fiches enregistrées » après le nom de la copropriété, une seule fois', async () => {
      useSelectionDossier.setState({ code: null, coproprietaireId: null })
      await viderBaseLocale()
      await initialiserBaseDemo()
      useDonneesStore.setState({ loading: false })
      await useDonneesStore.getState().loadAll()
      await rendre(<AgElectiveModule />)
      const panneau = screen.getByText('Calculateur de majorité').closest('.panel') as HTMLElement
      const texte = (panneau.querySelector('.panel-head .sub') as HTMLElement).textContent ?? ''
      expect(texte).toMatch(/^[\d\u00a0]+ voix · Le Clos des Vignes · \d+ fiches? enregistrées? · L\. 1965 art\. 24, 25, 25-1, 26, 26-1$/)
      expect(texte).not.toMatch(/copropriétaire/)
    })
  })
})

describe('#987 · c3 B — total saisi plus petit que les fiches enregistrées : ligne orange', () => {
  it('ligne orange sous les champs, texte exact ; le résultat ne change pas', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={3} />)
    choisir('art26')
    saisir('Voix pour', '7000')
    saisir('Voix contre', '1000')
    saisir(POUR, '2')
    expect(screen.queryByText(/^Total saisi/)).toBeNull()
    saisir(TOTAL, '2')
    const ligne = screen.getByText(/^Total saisi/)
    expect(ligne.textContent).toBe(avertissementTotal(2, 3))
    expect(ligne.style.color).toBe('var(--amber-700)')
    expect(ligne.style.fontSize).toBe('12px')
    expect(resultat()).toBe('Adoptée')
    expect(screen.getByText(/^Membres pour/).textContent).toMatch(/^Membres pour 2 sur 2 \(majorité en nombre atteinte\) · /)
    // Total égal ou plus grand que les fiches : pas de ligne.
    saisir(TOTAL, '3')
    expect(screen.queryByText(/^Total saisi/)).toBeNull()
    saisir(TOTAL, '40')
    expect(screen.queryByText(/^Total saisi/)).toBeNull()
  })

  it('total incohérent (laissé de côté) : le message rouge seul ; hors de l’art. 26 : pas de ligne', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={3} />)
    choisir('art26')
    saisir('Voix pour', '7000')
    saisir('Voix contre', '1000')
    saisir(POUR, '2')
    saisir(TOTAL, '1')
    expect(screen.getByText(/^Nombres de copropriétaires incohérents/).textContent).toBe(MESSAGE_INCOHERENTS)
    expect(screen.queryByText(/^Total saisi/)).toBeNull()
    saisir(TOTAL, '2')
    expect(screen.getByText(/^Total saisi/)).toBeTruthy()
    choisir('art25')
    expect(screen.queryByText(/^Total saisi/)).toBeNull()
  })
})

describe('#987 · d3 A — copropriétaires pour : nombre entier exigé, même sans total', () => {
  it('0,3 sans total : message rouge, pas de résultat ; corrigé, le résultat revient', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={10} />)
    choisir('art26')
    saisir('Voix pour', '7000')
    saisir('Voix contre', '1000')
    saisir(POUR, '0.3')
    const message = messagePourNonEntier() as HTMLElement
    expect(message.textContent).toBe(MESSAGE_POUR_NON_ENTIER)
    expect(message.style.color).toBe('var(--rust-700)')
    expect(message.style.fontSize).toBe('12px')
    expect(screen.queryByText(/^(Adoptée|Rejetée|À vérifier)$/)).toBeNull()
    expect(screen.queryByText(/^Membres pour/)).toBeNull()
    expect(document.body.textContent).not.toMatch(/copropriétaire au plus/)
    saisir(POUR, '1.5')
    expect(messagePourNonEntier()?.textContent).toBe(MESSAGE_POUR_NON_ENTIER)
    expect(screen.queryByText(/^(Adoptée|Rejetée|À vérifier)$/)).toBeNull()
    saisir(POUR, '4')
    expect(messagePourNonEntier()).toBeNull()
    expect(resultat()).toBe('À vérifier')
  })

  it('0,3 avec un total plus petit que les fiches : ce message seul (ni celui des nombres incohérents, ni la ligne orange), pas de résultat', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={10} />)
    choisir('art26')
    saisir('Voix pour', '7000')
    saisir('Voix contre', '1000')
    saisir(POUR, '0.3')
    // Total de 5 pour 10 fiches : pris en compte, il afficherait la ligne orange ; laissé de côté, elle n'apparaît pas.
    saisir(TOTAL, '5')
    expect(messagePourNonEntier()?.textContent).toBe(MESSAGE_POUR_NON_ENTIER)
    expect(screen.queryByText(/^Nombres de copropriétaires incohérents/)).toBeNull()
    expect(screen.queryByText(/^Total saisi/)).toBeNull()
    expect(screen.queryByText(/^(Adoptée|Rejetée|À vérifier)$/)).toBeNull()
  })

  it('hors de l’art. 26, le nombre de copropriétaires pour ne sert pas : ni message, ni changement du résultat', async () => {
    await rendre(<CalculateurMajorite voixTotales={10000} membresTotaux={10} />)
    choisir('art26')
    saisir('Voix pour', '7000')
    saisir('Voix contre', '1000')
    saisir(POUR, '0.3')
    choisir('art25')
    expect(messagePourNonEntier()).toBeNull()
    expect(resultat()).toBe('Adoptée')
  })
})
