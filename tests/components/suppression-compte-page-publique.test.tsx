// tests/components/suppression-compte-page-publique.test.tsx
//
// Page publique de suppression du compte Vitfix Pro, exigée par Google Play (décision de Frédéric du 26/11/2026 ;
// https://support.google.com/googleplay/android-developer/answer/13327111) : components/legal/SuppressionCompte.tsx,
// servie en français sous /fr/confidentialite/suppression-compte/ (app/(commun), par réécriture) et en portugais sous
// /pt/privacidade/eliminar-conta/ (app/pt). Vérifié ici :
// - servie sans connexion : le middleware la laisse passer, sans lire de session ;
// - complète : l'appli (Vitfix Pro) et l'éditeur (Vitfix) nommés, les étapes en tête avec les libellés réels des
//   réglages et de la page « Mes données » (locales/*.json) et le mot de confirmation que cette page attend, un lien vers
//   elle, l'e-mail contact@vitfix.io et aucune autre adresse, ce qui est effacé, ce qui est gardé et combien de temps
//   (30 jours de la politique de confidentialité, 10 ans pour les devis et factures), le cas d'un compte qui en détient ;
// - exacte (relecture adverse du 26/11/2026) : rien d'effacé que la route n'efface (ni fichiers ni suivi GPS, ni charges
//   fixes, qui bloquent la suppression) ; gardés et dits : fichiers déposés, fiche d'équipe et pointages d'un salarié,
//   journal de sécurité (1 an) ; refus étendu aux données de chantier d'une société ;
// - reliée à sa jumelle dans l'autre langue ; aperçu de partage (openGraph) propre à la page ;
// - jamais indexée, canonical sur elle-même, sans hreflang, hors des sitemaps ;
// - portugais européen sur la page PT.
import React from 'react'
import { render } from '@testing-library/react'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Metadata } from 'next'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'
import {
  CHEMIN_MES_DONNEES,
  CHEMIN_PAGE_SUPPRESSION,
  CHEMIN_POLITIQUE_CONFIDENTIALITE,
  LIBELLE_SUPPRIMER_MON_COMPTE,
  MOT_CONFIRMATION_SUPPRESSION,
  type LangueSuppression,
} from '@/lib/suppression-compte'
import PageFr, { metadata as metadataFr } from '@/app/(commun)/confidentialite/suppression-compte/page'
import PagePt, { metadata as metadataPt } from '@/app/pt/privacidade/eliminar-conta/page'
import { metadata as metadataLayoutConfidentialite } from '@/app/(commun)/confidentialite/layout'

let appelsGetUser = 0
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => {
        appelsGetUser += 1
        return { data: { user: null } }
      },
    },
  }),
}))
// Sitemap des fiches (id 4), importé avec les sitemaps FR statiques : jamais appelé ici.
vi.mock('@/lib/supabase-server-component', () => ({ createServerSupabaseClient: vi.fn() }))

const { middleware } = await import('@/middleware')

const LANGUES: ReadonlyArray<LangueSuppression> = ['fr', 'pt']
const PAGES: Record<LangueSuppression, () => React.ReactElement> = { fr: PageFr, pt: PagePt }
const METADONNEES: Record<LangueSuppression, Metadata> = { fr: metadataFr, pt: metadataPt }
const LOCALES = { fr, pt }

// Ce que la page doit dire, langue par langue (tout le reste est lu dans locales/*.json ou lib/suppression-compte.ts).
interface Attendu {
  editeur: string
  delai: string
  dixAns: string
  unAn: string
  effaceTitre: string
  conserveTitre: string
  documentsTitre: string
  /** Jamais dans « Ce qui est effacé » : la route ne les efface pas. */
  jamaisEfface: RegExp
  /** Dits dans « Ce qui est conservé ». */
  conserve: string[]
  /** Données d'une société qui bloquent aussi la suppression en ligne. */
  donneesChantier: string[]
  jumelle: string
  localeOg: string
}
const ATTENDU: Record<LangueSuppression, Attendu> = {
  fr: {
    editeur: 'publiée par Vitfix',
    delai: '30 jours',
    dixAns: '10 ans',
    unAn: '1 an',
    effaceTitre: 'Ce qui est effacé',
    conserveTitre: 'Ce qui est conservé, et combien de temps',
    documentsTitre: 'Si la suppression en ligne est refusée',
    jamaisEfface: /GPS|position|charges fixes|photo|logo|fichier|justificatif/i,
    conserve: ['Fichiers déposés', 'justificatifs d’inscription', 'suivi GPS', 'votre fiche dans son équipe', 'vos pointages', 'Journal de sécurité', 'adresse IP'],
    donneesChantier: ['devis ou des factures', 'pointages', 'dépenses', 'situations de travaux', 'retenues de garantie', 'DC4', 'charges fixes', 'Bourse aux Marchés'],
    jumelle: 'Versão portuguesa',
    localeOg: 'fr_FR',
  },
  pt: {
    editeur: 'publicada pela Vitfix',
    delai: '30 dias',
    dixAns: '10 anos',
    unAn: '1 ano',
    effaceTitre: 'O que é eliminado',
    conserveTitre: 'O que é conservado e durante quanto tempo',
    documentsTitre: 'Se a eliminação online for recusada',
    jamaisEfface: /GPS|localiza|encargos fixos|fotografia|logótipo|ficheiro|documentos da inscrição/i,
    conserve: ['Ficheiros enviados', 'documentos da inscrição', 'seguimento GPS', 'a sua ficha na equipa', 'os seus registos de ponto', 'Registo de segurança', 'endereço IP'],
    donneesChantier: ['orçamentos ou faturas', 'registos de ponto', 'despesas', 'autos de medição', 'retenções de garantia', 'DC4', 'encargos fixos', 'Bolsa de Mercados'],
    jumelle: 'Version française',
    localeOg: 'pt_PT',
  },
}

const afficher = (langue: LangueSuppression) => render(React.createElement(PAGES[langue])).container
const texte = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim()
const sectionTitree = (racine: Element, titre: string) => {
  const section = [...racine.querySelectorAll('section')].find((s) => texte(s.querySelector('h2') ?? s) === titre)
  expect(section, titre).toBeTruthy()
  return section!
}

beforeEach(() => {
  appelsGetUser = 0
})

describe.each(LANGUES)('page publique de suppression du compte (%s)', (langue) => {
  const l = LOCALES[langue]
  const attendu = ATTENDU[langue]

  it('nomme l’application (Vitfix Pro) et son éditeur (Vitfix)', () => {
    const racine = afficher(langue)
    const titres = racine.querySelectorAll('h1')
    expect(titres).toHaveLength(1)
    expect(texte(titres[0])).toContain('Vitfix Pro')
    expect(texte(racine)).toContain(attendu.editeur)
  })

  it('met les étapes en tête, avec les libellés réels des réglages et de « Mes données » et le mot attendu', () => {
    const racine = afficher(langue)
    const premiere = racine.querySelector('section')!
    const etapes = [...premiere.querySelectorAll('ol > li')].map(texte)
    expect(etapes).toHaveLength(4)
    // Avant toute autre liste de la page.
    expect(racine.querySelector('ol, ul')?.tagName).toBe('OL')
    const toutes = etapes.join(' ')
    for (const libelle of [
      l.mob.nav.account, // onglet des réglages de l'espace mobile
      l.proDash.myProfile, // « Mon profil » du tableau de bord
      l.proDash.settings.securityTitle, // carte où se trouve le lien
      LIBELLE_SUPPRIMER_MON_COMPTE[langue], // lien des réglages
      l.rgpd.title, // titre de la page « Mes données »
      l.rgpd.deleteButton,
      l.rgpd.confirmDelete,
      MOT_CONFIRMATION_SUPPRESSION[langue],
    ]) {
      expect(toutes, libelle).toContain(libelle)
    }
    // Le libellé du lien des réglages est celui du bouton de la page « Mes données ».
    expect(LIBELLE_SUPPRIMER_MON_COMPTE[langue]).toBe(l.rgpd.deleteButton)
    // La consigne de la page « Mes données » annonce le même mot.
    expect(l.rgpd.deleteConfirmPrompt).toContain(MOT_CONFIRMATION_SUPPRESSION[langue])
    // Lien vers la page « Mes données » de la même langue, dans la section des étapes (adresse écrite en clair).
    expect(CHEMIN_MES_DONNEES[langue]).toBe({ fr: '/fr/confidentialite/mes-donnees/', pt: '/pt/privacidade/meus-dados/' }[langue])
    const lien = premiere.querySelector(`a[href="${CHEMIN_MES_DONNEES[langue]}"]`)
    expect(lien).not.toBeNull()
    expect(texte(lien!)).toBe(l.rgpd.title)
  })

  it('par e-mail : contact@vitfix.io, et aucune autre adresse sur la page', () => {
    const racine = afficher(langue)
    const adresses = texte(racine).match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []
    expect(adresses.length).toBeGreaterThanOrEqual(2)
    expect([...new Set(adresses)]).toEqual(['contact@vitfix.io'])
    const liens = [...racine.querySelectorAll('a[href^="mailto:"]')].map((a) => a.getAttribute('href') ?? '')
    expect(liens.length).toBeGreaterThanOrEqual(2)
    for (const href of liens) expect(href).toMatch(/^mailto:contact@vitfix\.io\?subject=[^@]*Vitfix%20Pro$/)
  })

  it('ce qui est effacé, ce qui est gardé et combien de temps', () => {
    const racine = afficher(langue)
    const efface = sectionTitree(racine, attendu.effaceTitre)
    expect(efface.querySelectorAll('li').length).toBeGreaterThanOrEqual(3)
    // Délai repris de la politique de confidentialité, qui dit la même chose.
    expect(texte(efface)).toContain(attendu.delai)
    expect(l.privacy.retention.p1).toContain(attendu.delai)
    const conserve = sectionTitree(racine, attendu.conserveTitre)
    expect(texte(conserve)).toContain(attendu.dixAns)
    const documents = sectionTitree(racine, attendu.documentsTitre)
    expect(texte(documents)).toContain(attendu.dixAns)
    expect(texte(documents)).toContain('contact@vitfix.io')
    // Renvoi vers la politique de confidentialité de la même langue.
    expect(racine.querySelector(`a[href="${CHEMIN_POLITIQUE_CONFIDENTIALITE[langue]}"]`)).not.toBeNull()
  })

  // Relecture adverse du 26/11/2026 : la route n'efface que des tables (aucun fichier du stockage, ni la session de
  // suivi GPS du seau « tracking ») ; la base refuse de supprimer une société qui a des charges fixes ou des données de
  // chantier (ON DELETE RESTRICT) ; la fiche d'équipe et les pointages d'un salarié restent à la société ; la route écrit
  // le journal de sécurité (IP, date) avant la suppression.
  it('n’annonce effacé que ce que la route efface, et dit ce qui reste', () => {
    const racine = afficher(langue)
    expect(texte(sectionTitree(racine, attendu.effaceTitre))).not.toMatch(attendu.jamaisEfface)
    const conserve = texte(sectionTitree(racine, attendu.conserveTitre))
    for (const mention of attendu.conserve) expect(conserve, mention).toContain(mention)
    expect(conserve).toContain(attendu.unAn)
    const documents = texte(sectionTitree(racine, attendu.documentsTitre))
    for (const donnee of attendu.donneesChantier) expect(documents, donnee).toContain(donnee)
  })

  it('reliée à sa jumelle dans l’autre langue, sous le titre', () => {
    const racine = afficher(langue)
    const autre: LangueSuppression = langue === 'fr' ? 'pt' : 'fr'
    const lien = racine.querySelector(`a[href="${CHEMIN_PAGE_SUPPRESSION[autre]}"]`)
    expect(lien).not.toBeNull()
    expect(lien!.getAttribute('lang')).toBe(autre)
    expect(texte(lien!)).toBe(attendu.jumelle)
    // Avant la première section (les étapes).
    expect(lien!.compareDocumentPosition(racine.querySelector('section')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('métadonnées : jamais indexée (liens suivis), canonical sur elle-même, sans hreflang, la marque une fois', () => {
    const metadata = METADONNEES[langue]
    expect(metadata.robots).toEqual({ index: false, follow: true })
    // alternates déclaré par la page : il remplace celui du layout racine PT (hreflang) et du layout FR (canonical).
    expect(metadata.alternates).toEqual({ canonical: `https://vitfix.io${CHEMIN_PAGE_SUPPRESSION[langue]}` })
    // Adresses données à Google Play, écrites en clair : un changement de la constante se voit ici.
    expect(CHEMIN_PAGE_SUPPRESSION[langue]).toBe({ fr: '/fr/confidentialite/suppression-compte/', pt: '/pt/privacidade/eliminar-conta/' }[langue])
    const titre = metadata.title as { absolute: string }
    expect(titre.absolute).toContain('Vitfix Pro')
    expect(titre.absolute.match(/vitfix|fixit/gi)).toHaveLength(1)
    expect(typeof metadata.description).toBe('string')
    // Aperçu de partage propre à la page : sans lui, celui de l'accueil du layout racine.
    expect(metadata.openGraph).toMatchObject({
      title: expect.stringContaining('Vitfix Pro'),
      description: metadata.description,
      url: `https://vitfix.io${CHEMIN_PAGE_SUPPRESSION[langue]}`,
      locale: attendu.localeOg,
      type: 'website',
    })
  })

  it('servie sans connexion : le middleware la laisse passer, sans lire de session', async () => {
    const reponse = await middleware(new NextRequest(`https://vitfix.io${CHEMIN_PAGE_SUPPRESSION[langue]}`))
    expect(reponse.status).toBe(200)
    expect(reponse.headers.get('location')).toBeNull()
    expect(appelsGetUser).toBe(0)
  })
})

describe('page publique de suppression du compte : FR sous le layout de la politique, hors sitemaps, PT européen', () => {
  it('FR : la page remplace l’indexation et la canonical du layout de /fr/confidentialite/', () => {
    const fusion: Metadata = { ...metadataLayoutConfidentialite, ...metadataFr }
    expect(fusion.robots).toEqual({ index: false, follow: true })
    expect(fusion.alternates?.canonical).toBe('https://vitfix.io/fr/confidentialite/suppression-compte/')
  })

  it('hors des sitemaps PT et des sitemaps FR statiques', async () => {
    const { getAllPtSitemapUrls } = await import('@/lib/sitemap-pt-pages')
    const urls = getAllPtSitemapUrls('https://vitfix.io').map(({ url }) => url)
    expect(urls.length).toBeGreaterThan(100)
    expect(urls.filter((url) => /eliminar-conta|suppression-compte/.test(url))).toEqual([])
    const { GET } = await import('@/app/sitemap/[id]/route')
    for (const id of ['0', '2', '3']) {
      const xml = await (await GET(new Request(`https://vitfix.io/sitemap/${id}.xml`), { params: Promise.resolve({ id }) })).text()
      expect(xml, id).toContain('<loc>')
      expect(xml, id).not.toMatch(/eliminar-conta|suppression-compte/)
    }
  })

  it('PT : ni mot français, ni brésilianisme', () => {
    const contenu = texte(afficher('pt'))
    const fautes = [
      /\b(votre|vos|Supprimer|compte|données|devis|factures|Écrivez)\b/u,
      /(?<![\p{L}])(você|excluir|deletar|celular|tela|cadastro|registro|senha|usuários?|equipe|contato|arquivo|baixar)(?![\p{L}])/iu,
    ].filter((motif) => motif.test(contenu))
    expect(fautes).toEqual([])
  })
})
