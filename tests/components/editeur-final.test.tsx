/**
 * Page de l'éditeur de devis et de factures du design final (components/dashboard/final/editeur) : en-tête, indicateurs,
 * étapes, colonne de droite, barre du bas, selon le document et les droits. Les règles de lecture seule tiennent ici : un
 * document émis ne se remplit pas et ne s'enregistre jamais tout seul. L'émission est dans editeur-final-emission.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'

const ecran = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/i18n/context')>()
  return { ...reel, useTranslation: () => ({ t: reel.traducteurPour(ecran.locale), locale: ecran.locale }), useLocale: () => ecran.locale }
})
vi.mock('@/lib/supabase', async () => (await import('../helpers/factures-envois')).supabaseReleve())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/factures-envois')).synchroRelevee())
vi.mock('@/lib/pdf/download-saved-devis', async () => (await import('../helpers/factures-envois')).pdfReleve())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/components/dashboard/final/editeur/sections/Sections', async () => ({ Sections: (await import('../helpers/sonde-editeur')).SectionsDeSonde }))
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: ({ onClose }: { onClose: () => void }) => <button type="button" onClick={onClose}>Analyse ouverte</button> }))

import { ACCEPTE, ENVOYE, REFUSE, SANS_NUMERO } from '../helpers/devis-envois'
import { delaiEcrit, tailleDuTotalDuBas } from '@/components/dashboard/final/editeur/chiffres'
import { arreterLesMinuteurs, attendre, cadre, cliquer, faire, ouvrir } from '../helpers/editeur-final'
import { ferme, indicateurs, paroles, propre } from '../helpers/ecran-final'
import { valider } from '../helpers/gestes-de-liste'
import { ACOMPTE, BROUILLON, EMISE, envois, PAYEE, preparerLeReleve, SOCIETE, type Doc } from '../helpers/factures-envois'
import { lire } from '../helpers/stockage-documents'

beforeEach(() => {
  preparerLeReleve()
  arreterLesMinuteurs()
  vi.clearAllMocks()
  ecran.locale = 'fr'
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState({}, '') })

const barre = (container: HTMLElement) => container.querySelector<HTMLElement>('.oc-barra')!
const boutonsDe = (zone: Element | null) => [...zone!.querySelectorAll('button')].map((b) => `${propre(b.title || b.textContent)}${b.classList.contains('btn-y') ? ' (jaune)' : ''}${b.getAttribute('aria-disabled') ? ' (arrêté)' : ''}`)
const enTete = (container: HTMLElement) => {
  const zone = container.querySelector('.page-head')!
  return { titre: propre(zone.querySelector('h1')!.textContent), etats: [...zone.querySelectorAll('.h1row span')].map((e) => propre(e.textContent)), phrase: propre(zone.querySelector('.sub')!.textContent), boutons: boutonsDe(zone.querySelector('.actions')) }
}
const etapes = (container: HTMLElement) => [...container.querySelectorAll('.oc-ps b')].map((b) => b.textContent)
/** Ce que l'éditeur envoie, sans ce qu'il lit à l'ouverture (rapports, fiche de la société). */
const parti = () => envois.filter(([genre, methode]) => genre !== 'requête' || methode !== 'GET')
/** Réglages de la société, tels que la base les rend. */
const poserLesReglages = (settings: Record<string, unknown>) => {
  const autres = globalThis.fetch
  vi.stubGlobal('fetch', async (adresse: string, options?: RequestInit) => (
    String(adresse).includes('table=settings') ? Response.json({ settings }) : autres(adresse, options)))
}
const synchros = () => envois.filter(([genre]) => genre === 'synchro')

describe('en-tête et étapes', () => {
  it('devis neuf : rien d’enregistré, et cela se dit', () => {
    const { container } = ouvrir()
    expect(enTete(container)).toEqual({
      titre: 'Nouveau devis', etats: ['Brouillon'], boutons: ['Retour à la liste'],
      phrase: "Le brouillon s'enregistre dès qu'un client ou une ligne est renseigné. Le numéro définitif est attribué à la validation.",
    })
    expect(etapes(container)).toEqual(['Objet', 'Client', 'Dates', 'Lignes', 'Phases', 'Paiement'])
  })

  it('facture neuve : le type d’abord, aucune phase', () => {
    const { container } = ouvrir({ genre: 'facture' })
    expect(enTete(container).titre).toBe('Facture')
    expect(etapes(container)).toEqual(['Type', 'Objet', 'Client', 'Dates', 'Lignes', 'Paiement'])
  })

  it('en portugais, tout est en portugais', () => {
    ecran.locale = 'pt'
    const { container } = ouvrir({ fiche: { ...SOCIETE, language: 'pt', country: 'PT' } })
    expect(enTete(container)).toMatchObject({ titre: 'Novo orçamento', etats: ['Rascunho'], boutons: ['Voltar à lista'] })
    expect(etapes(container)).toEqual(['Objeto', 'Cliente', 'Datas', 'Linhas', 'Fases', 'Pagamento'])
    expect(boutonsDe(barre(container))).toEqual(['Guardar rascunho', 'Descarregar PDF', 'Validar e guardar (jaune)'])
    container.querySelector('fieldset')!.remove()
    const francais = paroles(container).filter((texte) => /\b(devis|facture|brouillon|enregistr|télécharg|valider|manquant|analyse|aucune|client\b|dans|sous-total|marge\b|objet\b|objectif)/i.test(texte))
    expect(francais).toEqual([])
  })

  it('le clavier part de l’éditeur, jamais du haut de la page : à l’ouverture, puis quand « Modifier » disparaît', async () => {
    const ecranOuvert = document.createElement('main')
    ecranOuvert.className = 'vfx-main'
    document.body.append(ecranOuvert)
    ouvrir({ ouvert: ENVOYE })
    await attendre(0)
    expect(ecranOuvert).toHaveFocus()
    screen.getByRole('button', { name: 'Modifier' }).focus()
    await cliquer('Modifier')
    expect(ecranOuvert).toHaveFocus()
    ecranOuvert.remove()
  })

  it('l’heure n’apparaît qu’après un vrai enregistrement', async () => {
    const { container } = ouvrir()
    await faire((ed) => ed.setClientFirstName('Léa'))
    expect(enTete(container).phrase).toMatch(/^Le brouillon s'enregistre dès/)
    await attendre(1500)
    expect(lire('drafts')).toHaveLength(1)
    expect(enTete(container).phrase).toBe('Brouillon enregistré à 10:00. Le numéro définitif est attribué à la validation.')
  })

  it('brouillon d’un autre jour : son enregistrement porte sa date', () => {
    const { container } = ouvrir({ ouvert: { ...SANS_NUMERO, savedAt: new Date(2026, 5, 3, 9, 5).toISOString() } })
    expect(enTete(container)).toMatchObject({ titre: 'Brouillon de devis', etats: ['Brouillon'] })
    expect(enTete(container).phrase).toMatch(/^Brouillon enregistré le 03\/06 à 09:05\./)
  })

  it('une étape mène à sa section : elle défile, la déplie, et place le clavier sur le premier champ vide', async () => {
    const { container } = ouvrir()
    container.classList.add('v5-ct')
    const defiler = vi.fn()
    container.scrollTo = defiler as never
    // jsdom ne calcule aucune mise en page : tout y est « caché ».
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body)
    await cliquer(/^Client/)
    const section = container.querySelector('[data-sec="client"]')!
    expect(section).toHaveAttribute('data-ouverte', 'true')
    expect(section).toHaveClass('oc-foco')
    expect(defiler).toHaveBeenCalledTimes(1)
    await attendre(420)
    expect(screen.getByLabelText('Adresse')).toHaveFocus()
    await attendre(1100)
    expect(section).not.toHaveClass('oc-foco')
  })
})

describe('indicateurs et colonne de droite', () => {
  it('devis neuf : aucun montant, marge à la demande, points à compléter', () => {
    const { container } = ouvrir()
    const [total, marge, conformite, validite] = indicateurs(container)
    expect(total).toBe('Total TTC 0 € 0 € HT')
    expect(marge).toBe('Marge estimée — analyse à la demande')
    expect(conformite).toMatch(/^Conformité \d+ ?\/\d+ manque : /)
    expect(validite).toMatch(/^Validité \d\d\/\d\d dans \d+ jours?$/)
    expect(container.querySelector('.rt-v')).toHaveTextContent("Ajoutez une ligne de main-d'œuvre chiffrée")
    expect(screen.queryByRole('button', { name: 'Analyser la rentabilité' })).not.toBeInTheDocument()
  })

  it('marge : l’objectif est celui des réglages de la société, jamais un chiffre d’office', async () => {
    const bulle = (container: HTMLElement) => container.querySelectorAll('.kpis > .kpi')[1].querySelector('.kx-goal')
    const { container } = ouvrir()
    expect(bulle(container)).toBeNull()
    poserLesReglages({ objectif_marge_pct: 24 })
    const lu = ouvrir()
    await attendre(0)
    expect(bulle(lu.container)).toHaveStyle({ left: '40%' })
    // Un compte sans les réglages ne lit pas l'objectif.
    expect(bulle(ouvrir({ droits: ferme({ modules: ['settings'] }) }).container)).toBeNull()
  })

  it.each([
    ['fr', 'FR', ['Dénomination et SIRET', 'Siège et RCS', 'Médiateur de la consommation']],
    ['fr', 'PT', ['Dénomination et NIPC', 'Siège et alvará', 'Entité RAL']],
    ['pt', 'PT', ['Designação e NIPC', 'Sede e alvará', 'Entidade RAL']],
    ['pt', 'FR', ['Designação e número fiscal', 'Sede e registo comercial', 'Mediador de consumo']],
  ] as const)('conformité, écran %s, société %s : la loi de la société, les mots de l’écran', (locale, pays, attendus) => {
    ecran.locale = locale
    const { container } = ouvrir({ fiche: { ...SOCIETE, language: pays.toLowerCase(), country: pays } })
    const points = [...container.querySelectorAll('#oc-conf li')].map((li) => propre(li.textContent))
    for (const attendu of attendus) expect(points.some((point) => point?.startsWith(attendu)), attendu).toBe(true)
  })

  it('conformité : les rappels de la loi du formulaire actuel, au survol et à la voix', () => {
    const { container } = ouvrir()
    const rappels = container.querySelector('.cf-p + .ax-sr')?.textContent
    expect(rappels).toContain('obligations légales françaises')
    expect(container.querySelector('.cf-p')).toHaveAttribute('title', rappels)
  })

  it.each([
    ['société française, particulier', 'FR', {}, true],
    ['société portugaise', 'PT', {}, false],
    ['client avec un numéro d’entreprise', 'FR', { clientType: 'professionnel', clientSiret: '98765432100011' }, false],
  ])('rétractation, %s', (_cas, pays, plus, dite) => {
    const { container } = ouvrir({ fiche: { ...SOCIETE, language: pays.toLowerCase(), country: pays }, ouvert: { ...SANS_NUMERO, clientType: 'particulier', clientSiret: '', ...plus } })
    expect(container.querySelector('.cf-p + .ax-sr')?.textContent?.includes('rétractation 14 jours')).toBe(dite)
  })

  it('délai de l’aperçu : son unité, en portugais du Portugal', async () => {
    expect([delaiEcrit(3, 'semaines', true), delaiEcrit(1, 'mois', false), delaiEcrit(7, 'calendaires', true), delaiEcrit(1, 'calendaires', true)])
      .toEqual(['3 semanas', '1 mois', '7 dias de calendário', '1 dia de calendário'])
    const { container } = ouvrir()
    await faire((ed) => { ed.setExecutionDelayDays(3); ed.setExecutionDelayType('semaines') })
    expect(container.querySelector('.oc-pmen')).toHaveTextContent("Délai d'exécution : 3 semaines")
  })

  it('résumé : brut, remise, total, une ligne par taux, et le même total partout', () => {
    const { container } = ouvrir({ ouvert: { ...SANS_NUMERO, lines: ENVOYE.lines, materialLines: ENVOYE.materialLines, materialLinesEnabled: true, remiseGlobale: { type: 'pourcentage', valeur: 10 } } })
    const lignes = [...container.querySelectorAll('.oc-rv')].map((l) => propre(l.textContent))
    expect(lignes).toEqual(['Sous-total HT1 500 €', 'Remise globale (10 %)-150 €', 'Total HT1 350 €', 'TVA 10 % sur 450 €45 €', 'TVA 20 % sur 900 €180 €'])
    expect(propre(container.querySelector('.rs-t')!.textContent)).toBe('Total TTC1 575 €')
    expect(propre(container.querySelector('.br-t')!.textContent)).toBe('Total TTC1 575 €')
    expect(propre(container.querySelector('.oc-ptot')!.textContent)).toBe('Total TTC1 575 €')
    expect(indicateurs(container)[0]).toBe('Total TTC 1 575 € 1 350 € HT')
  })

  it('autoliquidation : la mention remplace la taxe, et le total ne se dit plus « TTC »', () => {
    const { container } = ouvrir({ ouvert: { ...SANS_NUMERO, regimeTva: 'autoliquidation_btp', clientType: 'professionnel' } })
    expect(cadre().ed.regimeTva).not.toBe('classique')
    expect([...container.querySelectorAll('.oc-rv')].map((l) => propre(l.textContent)).at(-1)).toBe('TVAAutoliquidation')
    expect(propre(container.querySelector('.rs-t')!.textContent)).toBe('Total net120 €')
  })

  it('un point manquant mène à sa section ; en lecture, il ne se clique pas', async () => {
    const { container, unmount } = ouvrir()
    const point = within(container.querySelector<HTMLElement>('#oc-conf')!).getByRole('button', { name: 'Nom du client' })
    fireEvent.click(point)
    expect(container.querySelector('[data-sec="client"]')).toHaveAttribute('data-ouverte', 'true')
    unmount()
    const emis = ouvrir({ ouvert: ACCEPTE })
    expect(emis.container.querySelectorAll('#oc-conf button')).toHaveLength(0)
  })

  it('l’analyse de rentabilité est celle du logiciel, et se referme', async () => {
    ouvrir({ ouvert: SANS_NUMERO })
    await cliquer('Analyser la rentabilité')
    await cliquer('Analyse ouverte')
    expect(screen.queryByRole('button', { name: 'Analyse ouverte' })).not.toBeInTheDocument()
  })

  it('l’analyse passe devant la page, prend le focus, et Échap la ferme', async () => {
    ouvrir({ ouvert: SANS_NUMERO })
    await cliquer('Analyser la rentabilité')
    const fenetre = screen.getByRole('dialog', { name: 'Rentabilité' })
    expect(fenetre.parentElement!.parentElement).toBe(document.body)
    expect(fenetre.parentElement).toHaveStyle({ position: 'fixed' })
    expect(fenetre).toHaveFocus()
    fireEvent.keyDown(fenetre, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('échéance dépassée d’une facture : rouge tant qu’elle n’est pas payée', () => {
    const { container, unmount } = ouvrir({ genre: 'facture', ouvert: { ...EMISE, docDate: '2026-04-01' } })
    expect(indicateurs(container)[3]).toMatch(/^Échéance \d\d\/\d\d depuis \d+ jours$/)
    expect(container.querySelectorAll('.kpi-ic')[3]).toHaveClass('k-bad')
    unmount()
    expect(indicateurs(ouvrir({ genre: 'facture', ouvert: { ...PAYEE, docDate: '2026-04-01' } }).container)[3]).toMatch(/facture payée$/)
  })

  it.each([['fr', "aujourd'hui"], ['pt', 'hoje']] as const)('facture neuve à payer à réception, écran %s : elle échoit « %s », pas « dans 0 jour »', (locale, mot) => {
    ecran.locale = locale
    expect(indicateurs(ouvrir({ genre: 'facture' }).container)[3]).toMatch(new RegExp(`^(Échéance|Vencimento) \\d\\d/\\d\\d ${mot}$`))
  })

  it('facture émise sans délai de paiement écrit : l’échéance de la liste, pas « à réception » du formulaire', () => {
    const echue = { ...EMISE, docDate: '2026-04-01', paymentDelay: undefined, paymentDue: '2026-05-16' }
    expect(indicateurs(ouvrir({ genre: 'facture', ouvert: echue }).container)[3]).toMatch(/^Échéance 16\/05 /)
  })

  it('l’aperçu suit la saisie ; en lecture, il ouvre le PDF enregistré', async () => {
    const { container } = ouvrir({ ouvert: ACCEPTE })
    expect(container.querySelector('.oc-pb')).toHaveTextContent('DEV-2026-002')
    await cliquer('Ouvrir le PDF')
    expect(parti()).toMatchObject([['aperçu', 'DEV-2026-002', { useBtpDesign: true }]])
  })
})

describe('lecture seule', () => {
  const cas: Array<[nom: string, genre: 'devis' | 'facture', doc: Doc, etat: string, phrase: RegExp, enTete: string[], barre: string[]]> = [
    ['devis envoyé', 'devis', ENVOYE, 'Envoyé', /attente de la réponse du client/, ['Retour à la liste', 'Modifier', 'Dupliquer'], ['Télécharger PDF', 'Envoyer par e-mail', 'Facturer (jaune)']],
    ['devis accepté', 'devis', ACCEPTE, 'Accepté', /Document émis : il ne peut pas être modifié\. Utilisez « Dupliquer »/, ['Retour à la liste', 'Dupliquer'], ['Télécharger PDF', 'Envoyer par e-mail', 'Facturer (jaune)']],
    ['devis signé', 'devis', { ...ACCEPTE, status: 'signed' }, 'Signé', /ne peut pas être modifié/, ['Retour à la liste', 'Dupliquer'], ['Télécharger PDF', 'Envoyer par e-mail', 'Facturer (jaune)']],
    ['devis refusé', 'devis', REFUSE, 'Refusé', /ne peut pas être modifié/, ['Retour à la liste', 'Dupliquer'], ['Télécharger PDF (jaune)', 'Envoyer par e-mail']],
    ['devis expiré', 'devis', { ...ENVOYE, status: 'expired' }, 'Expiré', /ne peut pas être modifié/, ['Retour à la liste', 'Dupliquer'], ['Télécharger PDF', 'Envoyer par e-mail', 'Facturer (jaune)']],
    ['devis annulé', 'devis', { ...ENVOYE, status: 'cancelled' }, 'Annulé', /ne peut pas être modifié/, ['Retour à la liste', 'Dupliquer'], ['Télécharger PDF (jaune)']],
    ['facture émise', 'facture', EMISE, 'Émise', /Pour la corriger, émettez un avoir\./, ['Retour à la liste', 'Avoir'], ['Télécharger PDF', 'Envoyer par e-mail', 'Marquer payée (jaune)']],
    ['facture payée', 'facture', PAYEE, 'Payée', /Pour la corriger, émettez un avoir\./, ['Retour à la liste', 'Avoir'], ['Télécharger PDF (jaune)', 'Envoyer par e-mail']],
    ['facture annulée', 'facture', { ...EMISE, status: 'cancelled' }, 'Annulée', /Facture annulée : elle ne peut pas être modifiée\.$/, ['Retour à la liste'], ['Télécharger PDF (jaune)']],
    ['avoir émis', 'facture', { ...PAYEE, docNumber: 'AV-1', factureSubType: 'avoir', parentInvoiceNumber: 'FACT-9' }, '', /Avoir émis : il ne peut pas être modifié\.$/, ['Retour à la liste'], ['Télécharger PDF (jaune)', 'Envoyer par e-mail']],
  ]

  it.each(cas)('%s : tout se lit, rien ne s’enregistre, ni à l’ouverture, ni après, ni à la fermeture', async (_nom, genre, doc, etat, phrase, boutons, suites) => {
    const avant = JSON.stringify(doc)
    const { container, page } = ouvrir({ genre, ouvert: doc })
    const vue = enTete(container)
    expect(vue.titre).toBe(doc.docNumber)
    if (etat) expect(vue.etats).toEqual([etat])
    expect(vue.phrase).toMatch(phrase)
    expect(vue.boutons).toEqual(boutons)
    expect(boutonsDe(barre(container))).toEqual(suites)
    expect(etapes(container)).toEqual([])
    expect(container.querySelector('fieldset')).toBeDisabled()
    expect(container.querySelector('.oc-ed')).toHaveClass('oc-ro')
    await faire((ed) => { ed.setNotes('glissé'); ed.saveDraft(); return ed.saveAndSend() })
    await attendre(5000)
    await cliquer('Retour à la liste')
    expect(page.fermetures).toBe(1)
    expect(parti()).toEqual([])
    expect(lire('documents')).toEqual([JSON.parse(avant)])
    expect(lire('drafts')).toEqual([])
  })

  it.each([['devis', ENVOYE, 'devis'], ['devis', SANS_NUMERO, 'devis'], ['facture', EMISE, 'factures'], ['facture', BROUILLON, 'factures']] as const)(
    'compte en lecture : %s ouvert, seul le PDF reste', async (genre, doc, module) => {
      const { container } = ouvrir({ genre, ouvert: doc, droits: ferme({ modules: [module, 'factures'] }) })
      expect(enTete(container)).toMatchObject({ phrase: 'Consultation en lecture seule.', boutons: ['Retour à la liste'] })
      expect(enTete(container).etats.at(-1)).toBe('Lecture seule')
      expect(boutonsDe(barre(container))).toEqual(['Télécharger PDF (jaune)'])
      await attendre(5000)
      expect(synchros()).toEqual([])
    })

  it('devis modifiable, factures fermées à ce compte : « Facturer » disparaît', () => {
    const { container } = ouvrir({ ouvert: ACCEPTE, droits: ferme({ modules: ['factures'] }) })
    expect(boutonsDe(barre(container))).toEqual(['Télécharger PDF (jaune)', 'Envoyer par e-mail'])
  })
})

describe('devis envoyé, rouvert par « Modifier »', () => {
  it('rien ne part tout seul ; « Enregistrer les modifications » garde le numéro, l’état et la date d’envoi', async () => {
    const { container } = ouvrir({ ouvert: { ...ENVOYE, status: 'envoye' } })
    await cliquer('Modifier')
    expect(container.querySelector('fieldset')).toBeEnabled()
    expect(boutonsDe(barre(container))).toEqual(['Enregistrer les modifications', 'Télécharger PDF', 'Valider et enregistrer (jaune)'])
    await faire((ed) => ed.setNotes('Accès par la cour'))
    await attendre(5000)
    expect(synchros()).toEqual([])
    await cliquer('Enregistrer les modifications')
    expect(lire('documents')).toHaveLength(1)
    expect(lire('documents')[0]).toMatchObject({ id: ENVOYE.id, docNumber: 'DEV-2026-001', status: 'envoye', sentAt: ENVOYE.sentAt, notes: 'Accès par la cour' })
    expect(lire('drafts')).toEqual([])
  })

  it('quitter avec des changements se confirme, par le bouton comme par le Retour du navigateur', async () => {
    const { page } = ouvrir({ ouvert: ENVOYE })
    await cliquer('Modifier')
    await faire((ed) => ed.setNotes('Accès par la cour'))
    await cliquer('Retour à la liste')
    expect(screen.getByRole('alertdialog', { name: /Quitter sans enregistrer/ })).toBeInTheDocument()
    await cliquer('Annuler')
    expect(page.fermetures).toBe(0)
    act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
    expect(page.fermetures).toBe(0)
    await cliquer('Quitter sans enregistrer')
    expect(page.fermetures).toBe(1)
    expect(synchros()).toEqual([])
  })

  it('sans changement, ou tout enregistré : on quitte sans question', async () => {
    const { page } = ouvrir({ ouvert: { ...ENVOYE, status: 'envoye' } })
    await cliquer('Modifier')
    await faire((ed) => ed.setNotes('Accès par la cour'))
    await cliquer('Enregistrer les modifications')
    await cliquer('Retour à la liste')
    expect(page.fermetures).toBe(1)
  })
})

describe('suites d’un document émis', () => {
  it('« Dupliquer » ouvre une copie sans numéro à la place du devis, et le Retour ferme cette copie', async () => {
    const { page, container } = ouvrir({ ouvert: ACCEPTE })
    await cliquer('Dupliquer')
    expect(page.ouvertures).toHaveLength(1)
    expect(page.ouvertures[0]).toMatchObject({ docTitle: 'Peinture de la cage', isDuplicate: true })
    expect(page.ouvertures[0].id).not.toBe(ACCEPTE.id)
    expect(page.ouvertures[0]).not.toHaveProperty('docNumber')
    expect(enTete(container).titre).toBe('Brouillon de devis')
    expect(page.fermetures).toBe(0)
    act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: {} })) })
    expect(page.fermetures).toBe(1)
  })

  it('« Marquer payée » : la fenêtre de la liste, et l’éditeur montre la facture payée', async () => {
    const { container } = ouvrir({ genre: 'facture', ouvert: ACOMPTE })
    await cliquer('Marquer payée')
    await act(async () => { valider('Enregistrer') })
    await attendre(50)
    expect(enTete(container).etats).toEqual(['Payée'])
    expect(boutonsDe(barre(container))).toEqual(['Télécharger PDF (jaune)', 'Envoyer par e-mail'])
  })

  it('« Avoir » déjà fait : le bouton le dit et n’ouvre rien', async () => {
    const avoir = { ...PAYEE, id: 'avoir', docNumber: 'AV-7', factureSubType: 'avoir', parentInvoiceNumber: 'FACT-2026-001' }
    const { container } = ouvrir({ genre: 'facture', ouvert: EMISE, documents: [EMISE, avoir] })
    expect(screen.getByRole('button', { name: 'Avoir' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'Avoir' })).toHaveAttribute('title', 'L\'avoir AV-7 existe déjà')
    expect(enTete(container).phrase).toBe('Facture émise : elle ne peut pas être modifiée.')
    await cliquer(/^Avoir$/)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('e-mail : le message de la liste', async () => {
    ouvrir({ ouvert: ACCEPTE })
    await cliquer('Envoyer par e-mail')
    expect(parti()[0][0]).toBe('messagerie')
    expect(String(parti()[0][1])).toContain('client@exemple.test')
  })
})

describe('barre du bas', () => {
  it('un long montant rapetisse au téléphone, un montant court garde la taille de la feuille', () => {
    expect(tailleDuTotalDuBas('100 €')).toBeUndefined()
    expect(tailleDuTotalDuBas('9 253,80 €')).toBe('clamp(10px, 4.2vw, 19px)')
    expect(tailleDuTotalDuBas('1 046 913 581,30 €')).toBe('clamp(10px, 2.3vw, 19px)')
  })
})

describe('bulle de l’assistant', () => {
  it('au téléphone, elle laisse la barre libre, puis redescend à la fermeture ; ailleurs, elle ne bouge pas', () => {
    const largeur = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(390)
    const { unmount, page: { degagerLeBas } } = ouvrir()
    expect(degagerLeBas).toHaveBeenLastCalledWith(88)
    largeur.mockReturnValue(1366)
    fireEvent(window, new Event('resize'))
    expect(degagerLeBas).toHaveBeenLastCalledWith(0)
    largeur.mockReturnValue(390)
    fireEvent(window, new Event('resize'))
    expect(degagerLeBas).toHaveBeenLastCalledWith(88)
    unmount()
    expect(degagerLeBas).toHaveBeenLastCalledWith(0)
  })
})

describe('fermer pendant la saisie', () => {
  it('le brouillon en attente part tout de suite, et ne rouvre rien', async () => {
    const { page } = ouvrir({ ouvert: SANS_NUMERO })
    await faire((ed) => ed.setNotes('Accès par la cour'))
    await cliquer('Retour à la liste')
    expect(lire('drafts')).toHaveLength(1)
    expect(lire('drafts')[0]).toMatchObject({ id: SANS_NUMERO.id, notes: 'Accès par la cour', status: 'brouillon' })
    expect(page.liste).toHaveLength(1)
    expect(page.liste[0]).toMatchObject({ notes: 'Accès par la cour' })
    expect(page.ouvert).toBe(SANS_NUMERO)
  })

  it('page rechargée : le brouillon part aussi, une seule fois', async () => {
    ouvrir({ ouvert: SANS_NUMERO })
    await faire((ed) => ed.setNotes('Accès par la cour'))
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    await attendre(5000)
    expect(synchros()).toHaveLength(1)
    expect(lire('drafts')[0]).toMatchObject({ notes: 'Accès par la cour' })
  })
})
