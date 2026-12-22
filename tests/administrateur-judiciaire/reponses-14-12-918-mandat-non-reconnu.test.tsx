import './fuseau-paris'
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_COPROPRIETES } from '@/components/administrateur-judiciaire/data/coproprietes'
import { DossierJuridictionnelModule } from '@/components/administrateur-judiciaire/modules/pilotage/DossierJuridictionnel'
import { PriseFonctionModule } from '@/components/administrateur-judiciaire/modules/pilotage/PriseFonction'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'
import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { repoMandats } from '@/lib/administrateur-judiciaire/db/repositories'
import { viderBaseLocale } from '@/lib/administrateur-judiciaire/db/reset'
import { initialiserBaseDemo } from '@/lib/administrateur-judiciaire/db/seed-demo'
import { acteExpressNotificationOrdonnance } from '@/lib/administrateur-judiciaire/domain/actes/actes-express'
import { genererActeJuge, type ActeJugeRedige } from '@/lib/administrateur-judiciaire/domain/actes/actes-juge'
import { CLE_STOCKAGE_MODE } from '@/lib/administrateur-judiciaire/mode'
import { useSelectionDossier } from '@/lib/administrateur-judiciaire/selection'
import { revivre, type CasOracle } from './oracle'

/**
 * Réponses du référent métier du 14/12/2026 (#918 · d4, option A) : les textes encore faux d'un mandat que le logiciel ne
 * reconnaît pas (mandat ad hoc, dont « art. 29-1 A à 29-1 C », fondement vide, administrateur ad hoc de l'art. 49) sont
 * corrigés dans une PR à part. D. 1967 art. 59 ne vise que « les cas prévus aux articles 46 à 48 » (vérification de droit
 * du 08/12/2026) ; aucun texte n'est affirmé pour un régime non reconnu : libellé neutre ou marqueur « à compléter »,
 * comme la ligne de la check-list et la demande de rémunération (décision du 08/12/2026). Les régimes reconnus (art. 46,
 * 47 et 29-1) gardent leurs textes, mot pour mot. Données fictives de la démonstration ; ce n'est pas un avis juridique.
 */

const NEUTRE = 'à compléter selon le fondement du mandat'
const NON_RECONNUS = ['', 'Mandat ad hoc', 'Mandataire ad hoc (art. 29-1 A)', 'art. 29-1 C', 'Administrateur ad hoc (art. 49)']

// (2) Acte « Notification d'ordonnance »
const ENTETE_ART_59 = "(art. 59 du décret du 17 mars 1967, dans le mois du prononcé)"
const RECOURS_ART_59 =
  "Conformément à l'article 59 du décret du 17 mars 1967, vous pouvez en référer au président du tribunal judiciaire dans les quinze jours de la présente notification."
const ENTETE_A_COMPLETER = '([À COMPLÉTER : texte et délai de la notification, selon le fondement du mandat])'
const RECOURS_A_COMPLETER =
  "[À COMPLÉTER : voie et délai de recours, selon le fondement du mandat]. Vous pouvez consulter l'ordonnance auprès de notre cabinet."

const villaMontaigne = DEMO_COPROPRIETES.find((copro) => copro.code === 'VM')
if (!villaMontaigne) throw new Error('Villa Montaigne absente de la démonstration.')
const mandatActe = (fondement: string) => ({ ...villaMontaigne, fondement })

describe('#918 · d4 (2) — acte « Notification d’ordonnance » d’un mandat non reconnu : l’art. 59 n’est plus cité', () => {
  it.each(NON_RECONNUS.map((f) => [f]))('fondement « %s » : marqueurs à compléter, ni l’art. 59 ni l’art. 62-5', (fondement) => {
    const { body } = acteExpressNotificationOrdonnance(mandatActe(fondement))
    expect(body).toContain(`NOTIFICATION DE L'ORDONNANCE DE DÉSIGNATION\n${ENTETE_A_COMPLETER}\n`)
    expect(body).toContain(RECOURS_A_COMPLETER)
    expect(body).not.toMatch(/art(icle|\.) (59|62-5)/)
    expect(body).not.toContain('quinze jours')
  })

  it('art. 46 et art. 47 : art. 59 et recours de quinze jours inchangés ; art. 29-1 : art. 62-5 inchangé', () => {
    for (const fondement of ['art. 46 — carence', 'Administrateur provisoire (art. 47)']) {
      const { body } = acteExpressNotificationOrdonnance(mandatActe(fondement))
      expect(body).toContain(ENTETE_ART_59)
      expect(body).toContain(`${RECOURS_ART_59} Vous pouvez consulter l'ordonnance auprès de notre cabinet.`)
    }
    const { body } = acteExpressNotificationOrdonnance(mandatActe('art. 29-1 — difficulté'))
    expect(body).toContain('(art. 62-5 du décret du 17 mars 1967, dans le mois du prononcé)')
    expect(body).toContain("Conformément à l'article 62-5 du décret du 17 mars 1967, s'agissant d'une ordonnance sur requête")
  })
})

// (4) et (6) Dossier du juge
const actes = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'actes.json'), 'utf8')) as CasOracle[]

/** Rejoue un cas de la fixture oracle (fiche fictive de la maquette), notification enregistrée comme faite, pour un fondement donné. */
function rapportAuJuge(fondement: string): ActeJugeRedige {
  const cas = actes.find((c) => c.fn === 'genererActeJuge')
  if (!cas) throw new Error('Cas oracle genererActeJuge introuvable.')
  const [fiche, impayes, params, reference] = revivre(cas.args) as Parameters<typeof genererActeJuge>
  return genererActeJuge(
    { ...fiche, vue: { ...fiche.vue, fondement, notifOrdonnance: 'Effectuée' } },
    impayes,
    { ...params, type: 'rapport_etape' },
    reference,
  )
}

describe('#918 · d4 (4) et (6) — rapport au juge d’un mandat non reconnu', () => {
  it.each(NON_RECONNUS.map((f) => [f]))('fondement « %s » : qualité « mandataire de justice », sans l’art. 46', (fondement) => {
    const { texte } = rapportAuJuge(fondement)
    expect(texte).toMatch(/^Établi le \d{2}\/\d{2}\/\d{4} par Cabinet Delaunay, mandataire de justice$/m)
    expect(texte).toContain('désigné en qualité de mandataire de justice du syndicat des copropriétaires')
    expect(texte).toMatch(/^Cabinet Delaunay · mandataire de justice$/m)
    expect(texte).not.toContain('syndic judiciaire (décret du 17 mars 1967, art. 46)')
  })

  it.each(NON_RECONNUS.map((f) => [f]))('fondement « %s », notification faite : aucun article cité', (fondement) => {
    const { texte } = rapportAuJuge(fondement)
    expect(texte).toMatch(/^L'ordonnance a été notifiée à l'ensemble des copropriétaires\.$/m)
    expect(texte).not.toContain('(décret du 17 mars 1967, art. 59)')
  })

  it('régimes reconnus : qualité et article de la notification inchangés', () => {
    const sj = rapportAuJuge('art. 46 — carence').texte
    expect(sj).toContain('par Cabinet Delaunay, syndic judiciaire (décret du 17 mars 1967, art. 46)')
    expect(sj).toContain("L'ordonnance a été notifiée à l'ensemble des copropriétaires (décret du 17 mars 1967, art. 59).")
    const ap47 = rapportAuJuge('Administrateur provisoire (art. 47)').texte
    expect(ap47).toContain('administrateur provisoire (décret du 17 mars 1967, art. 47)')
    expect(ap47).toContain("L'ordonnance a été notifiée à l'ensemble des copropriétaires (décret du 17 mars 1967, art. 59).")
    const ap291 = rapportAuJuge('art. 29-1 — difficulté').texte
    expect(ap291).toContain('administrateur provisoire (loi du 10 juillet 1965, art. 29-1)')
    expect(ap291).toContain("L'ordonnance a été notifiée à l'ensemble des copropriétaires (décret du 17 mars 1967, art. 62-5).")
  })
})

// (1), (3) et (5) Écrans « Prise de fonction » et « Dossier juridictionnel », Villa Montaigne (fondement écrit pour l'essai)
const push = vi.fn()

async function rendre(element: ReactElement): Promise<void> {
  await act(async () => {
    render(<ToastContext.Provider value={{ push, dismiss: vi.fn() }}>{element}</ToastContext.Provider>)
  })
}

/** Le mandat de démonstration de Villa Montaigne (C4) reçoit le fondement donné ; le store relit la base. */
async function fonderVillaMontaigne(fondement: string): Promise<void> {
  const mandat = (await repoMandats.list()).find((m) => m.coproprieteId === 'C4')
  if (!mandat) throw new Error('Mandat de démonstration de Villa Montaigne introuvable.')
  await repoMandats.update(mandat.id, { fondement })
  useDonneesStore.setState({ loaded: false, loading: false })
  await useDonneesStore.getState().loadAll()
}

/** Chiffre du haut (Kpis) dont le libellé est donné : nombre et ligne du dessous. */
const chiffre = (libelle: string): { num: string; sub: string } => {
  const carte = Array.from(document.querySelectorAll('.kpi')).find((k) => k.querySelector('.lbl')?.textContent === libelle)
  if (!carte) throw new Error(`Chiffre « ${libelle} » introuvable`)
  return { num: carte.querySelector('.num')?.textContent ?? '', sub: carte.querySelector('.sub')?.textContent ?? '' }
}

/** Document « Rapport de prise de fonction » poussé par le bouton « Exporter l'état ». */
const rapportPriseFonction = (): { meta: string; lines: unknown[] } => {
  push.mockClear()
  fireEvent.click(screen.getByRole('button', { name: "Exporter l'état" }))
  expect(push).toHaveBeenCalledTimes(1)
  return push.mock.calls[0][0] as { meta: string; lines: unknown[] }
}

describe('#918 · d4 (1), (3) et (5) — écrans d’un mandat non reconnu', () => {
  beforeEach(async () => {
    localStorage.removeItem(CLE_STOCKAGE_MODE)
    await viderBaseLocale()
    await initialiserBaseDemo()
    useDonneesStore.setState({ loaded: false, loading: false })
    await useDonneesStore.getState().loadAll()
    useSelectionDossier.setState({ code: 'VM', coproprietaireId: null })
  })
  afterEach(() => {
    cleanup()
    useSelectionDossier.setState({ code: null, coproprietaireId: null })
  })

  it.each(NON_RECONNUS.map((f) => [f]))('Prise de fonction, fondement « %s » : indicateur de la notification neutre, comme la ligne de la check-list', async (fondement) => {
    await fonderVillaMontaigne(fondement)
    await rendre(<PriseFonctionModule />)
    expect(chiffre("Notification de l'ordonnance")).toEqual({ num: '—', sub: NEUTRE })
    expect(document.body.textContent).not.toContain('art. 59')
  })

  it('Prise de fonction, art. 46 (démonstration) : indicateur inchangé', async () => {
    await rendre(<PriseFonctionModule />)
    const { sub } = chiffre("Notification de l'ordonnance")
    expect(sub).toMatch(/^D\. 1967 art\. 59, dernier al\. · /)
  })

  it('Rapport de prise de fonction, mandat ad hoc : ni l’administrateur provisoire ni l’art. 29-1', async () => {
    await fonderVillaMontaigne('Mandataire ad hoc (art. 29-1 A)')
    await rendre(<PriseFonctionModule />)
    const { meta, lines } = rapportPriseFonction()
    expect(meta).toBe('Ordonnance du 28/04/2026 · Mandataire ad hoc (art. 29-1 A)')
    expect(lines[0]).toBe('État des lieux dressé à la prise de fonction du mandataire de justice.')
  })

  it('Rapport de prise de fonction, fondement vide : ni le syndic judiciaire ni l’art. 46', async () => {
    await fonderVillaMontaigne('')
    await rendre(<PriseFonctionModule />)
    const { meta, lines } = rapportPriseFonction()
    expect(meta).toBe('Ordonnance du 28/04/2026 · fondement à compléter')
    expect(lines[0]).toBe('État des lieux dressé à la prise de fonction du mandataire de justice.')
  })

  it('Rapport de prise de fonction, régimes reconnus : inchangé', async () => {
    await rendre(<PriseFonctionModule />)
    const sj = rapportPriseFonction()
    expect(sj.meta).toBe('Ordonnance du 28/04/2026 · D. 1967 art. 46')
    expect(sj.lines[0]).toBe('État des lieux dressé à la prise de fonction du syndic judiciaire.')
    cleanup()
    await fonderVillaMontaigne('art. 29-1 — difficulté')
    await rendre(<PriseFonctionModule />)
    const ap291 = rapportPriseFonction()
    expect(ap291.meta).toBe('Ordonnance du 28/04/2026 · L. 1965 art. 29-1')
    expect(ap291.lines[0]).toBe("État des lieux dressé à la prise de fonction de l'administrateur provisoire.")
  })

  it('Dossier juridictionnel, mandat ad hoc : le fondement saisi, aucun texte de l’administration provisoire de l’art. 29-1', async () => {
    await fonderVillaMontaigne('Mandataire ad hoc (art. 29-1 A)')
    await rendre(<DossierJuridictionnelModule />)
    const bandeau = document.querySelector('.alert')
    expect(bandeau?.querySelector('b')?.textContent).toBe('Mandataire ad hoc (art. 29-1 A) — TJ Nanterre')
    expect(bandeau?.querySelector('p')?.textContent).toBe(
      'Désignation sur le fondement : Mandataire ad hoc (art. 29-1 A). RG 26/01044 · ordonnance du 28/04/2026 · durée 9 mois, fin le 28/01/2027.',
    )
    const texte = document.body.textContent ?? ''
    expect(texte).toContain('Notification aux copropriétaires')
    expect(texte).toContain('Ordonnance de désignation — Mandataire ad hoc (art. 29-1 A)')
    expect(texte).not.toMatch(/Administrateur provisoire|29-1 et s\.|29-1 I|62-5|art\. 59|minimum légal/)
  })

  it('Dossier juridictionnel, fondement vide : ni le syndic judiciaire ni l’art. 46', async () => {
    await fonderVillaMontaigne('')
    await rendre(<DossierJuridictionnelModule />)
    const bandeau = document.querySelector('.alert')
    expect(bandeau?.querySelector('b')?.textContent).toBe('Fondement à compléter — TJ Nanterre')
    expect(bandeau?.querySelector('p')?.textContent).toMatch(/^Désignation sur le fondement : à compléter\. RG /)
    expect(document.body.textContent).not.toMatch(/Syndic judiciaire|art\. 46|art\. 59/)
  })

  it('Dossier juridictionnel, art. 46 (démonstration) : bandeau et notification inchangés', async () => {
    await rendre(<DossierJuridictionnelModule />)
    const bandeau = document.querySelector('.alert')
    expect(bandeau?.querySelector('b')?.textContent).toBe('Syndic judiciaire — TJ Nanterre')
    expect(bandeau?.querySelector('p')?.textContent).toMatch(/^Désignation sur le fondement : L\. 1965 art\. 17 · D\. 1967 art\. 46\. RG /)
    expect(document.body.textContent).toContain('Notification aux copropriétaires (art. 59 décret)')
  })
})
