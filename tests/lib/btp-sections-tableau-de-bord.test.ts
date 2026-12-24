/**
 * Liste des sections ouvertes à une société BTP (lib/btp/sections-tableau-de-bord.ts) : elle doit couvrir, avec les
 * écrans des autres métiers, exactement les sections que la page du tableau de bord sait afficher, et contenir tout ce
 * que le menu et l'en-tête BTP peuvent ouvrir. Sans cette garde, une section ajoutée à la page mais oubliée ici
 * renverrait la société à l'accueil.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import {
  SECTIONS_AUTRES_METIERS, MODULE_DE_LA_SECTION, SECTIONS_SOCIETE_BTP, sectionOuverteAuCompte,
} from '@/lib/btp/sections-tableau-de-bord'
import { ALL_PRO_MODULES } from '@/lib/permissions'
import { useModulesConfig } from '@/hooks/useModulesConfig'
import { ecranDeLaNotification } from '@/components/dashboard/menu-pro/useNotificationsPro'
import type { Notification } from '@/lib/types'

const lire = (chemin: string) => readFileSync(join(process.cwd(), chemin), 'utf8')
const t = (cle: string, repli?: string) => repli ?? cle

describe('sections du tableau de bord ouvertes à une société BTP', () => {
  it('avec les écrans des autres métiers, couvrent exactement les sections de la page, sans recouvrement', () => {
    const page = lire('app/(commun)/pro/dashboard/page.tsx')
    const contenu = page.slice(page.indexOf('<main '), page.indexOf('</main>'))
    const sectionsDeLaPage = new Set([...contenu.matchAll(/activePage === '([a-z0-9_]+)'/g)].map((m) => m[1]))
    expect(sectionsDeLaPage.size).toBeGreaterThan(40)

    expect([...SECTIONS_SOCIETE_BTP].filter((s) => SECTIONS_AUTRES_METIERS.has(s))).toEqual([])
    const couvertes = new Set([...SECTIONS_SOCIETE_BTP, ...SECTIONS_AUTRES_METIERS])
    expect([...sectionsDeLaPage].filter((s) => !couvertes.has(s))).toEqual([])
    expect([...couvertes].filter((s) => !sectionsDeLaPage.has(s))).toEqual([])
  })

  it('contiennent chaque module du menu BTP, en français comme en portugais', () => {
    for (const isPt of [false, true]) {
      const { result } = renderHook(() => useModulesConfig('fiche-1', t, isPt))
      const absents = result.current.ALL_MODULES.map((m) => m.id).filter((id) => !SECTIONS_SOCIETE_BTP.has(id))
      expect(absents, isPt ? 'portugais' : 'français').toEqual([])
    }
  })

  it('contiennent chaque destination du menu et de l’en-tête BTP', () => {
    for (const fichier of ['components/dashboard/V5Sidebar.tsx']) {
      const destinations = [...lire(fichier).matchAll(/navigateTo\('([a-z0-9_]+)'\)/g)].map((m) => m[1])
      expect(destinations.length, fichier).toBeGreaterThan(0)
      expect(destinations.filter((d) => !SECTIONS_SOCIETE_BTP.has(d)), fichier).toEqual([])
    }
  })

  it('contiennent chaque destination fixe du nouveau design (logo, menu du compte, « Voir tous les modules »)', () => {
    // Les entrées du menu viennent des mêmes fonctions que le menu Rétro (menu-pro/menu-btp) ; restent les écrans
    // nommés en dur dans la coquille.
    const fichiers = ['components/dashboard/nouveau/MenuNouveau.tsx', 'components/dashboard/nouveau/EnTeteNouveau.tsx']
    const destinations = fichiers.flatMap((fichier) =>
      [...lire(fichier).matchAll(/(?:navigateTo|allerA|ouvrir)\('([a-z0-9_]+)'\)/g)].map((m) => m[1]))
    expect(new Set(destinations)).toEqual(new Set(['home', 'settings', 'modules', 'help']))
    expect(destinations.filter((d) => !SECTIONS_SOCIETE_BTP.has(d))).toEqual([])
  })

  it('contiennent l’écran ouvert par chaque genre de notification (en-tête des deux designs)', () => {
    // Depuis le 06/12/2026, l'en-tête Rétro (V5Header) et celui du nouveau design ouvrent l'écran que rend
    // ecranDeLaNotification (menu-pro/useNotificationsPro) : on vérifie donc la fonction elle-même, type par type.
    const types = [
      'message', 'booking_message', 'new_booking', 'new_mission', 'planning_change', 'devis_signed',
      'tva_threshold', 'marketplace_offre', 'inconnu', undefined,
    ]
    const notifications = types.map((type) => ({ id: 'n-1', type }) as Notification)
    // Ordre de mission : une notification new_mission qui cite une conversation s'ouvre dans la messagerie.
    notifications.push({
      id: 'n-2', type: 'new_mission',
      data_json: JSON.stringify({ message_type: 'ordre_mission', conversation_id: 'conv-1' }),
    } as Notification)
    const ecrans = notifications.map((n) => ecranDeLaNotification(n))
    expect(ecrans.filter((ecran) => !SECTIONS_SOCIETE_BTP.has(ecran))).toEqual([])
    expect(new Set(ecrans)).toEqual(new Set(['messages', 'calendar', 'devis', 'comptabilite', 'marketplace_btp', 'home']))
  })
})

/** Sections sans module dans la matrice des droits, « prestations » à part (elle suit le module « motifs »). */
const SANS_MODULE_DE_LA_MATRICE = [
  'comm_pro', 'portail_client', 'canal', 'modules', 'help',
  'agent_fixy', 'agent_max', 'agent_lea', 'agent_alfredo', 'agent_tempo', 'espace_salarie',
]

// ── Sections que la matrice des droits ne gouverne pas (24/11/2026) ────────────────────────────────────────
//
// Depuis que le tableau de bord vérifie la permission avant d'ouvrir une section, une section sans module
// correspondant serait refusée à tout salarié — et « Mon profil », qui porte le changement de mot de passe,
// l'enfermerait dehors. Ces six-là sont donc laissées ouvertes exprès, plus les cinq pages des agents IA (28/11/2026 :
// ouvertes à tout sous-compte sauf au salarié de terrain, comme la bulle Fixy ; la route /api/btp/agent ne leur
// montre que ce que leurs droits ouvrent). Si une autre apparaît, ce test le dit :
// il faut alors décider, soit lui donner un module, soit l'ajouter ici en connaissance de cause.
// « Mon espace salarié » (espace_salarie, 04/12/2026) : l'espace personnel de chaque employé connecté (ses fiches de
// paie, son contrat, ses droits) ; ouvert à tout sous-compte, salarié de terrain compris, et jamais au gérant
// (SECTIONS_DES_SOUS_COMPTES). Les routes ne lui montrent que SA fiche.
describe('sections sans module de permission', () => {
  const SANS_MODULE = ['prestations', ...SANS_MODULE_DE_LA_MATRICE]

  it('la liste des sections hors matrice est exactement celle-ci', () => {
    const horsMatrice = [...SECTIONS_SOCIETE_BTP].filter((section) => !ALL_PRO_MODULES.includes(section as never))
    expect(horsMatrice.sort()).toEqual([...SANS_MODULE].sort())
  })

  it('« prestations » est l’adresse du module « motifs », et se garde par lui', () => {
    expect(MODULE_DE_LA_SECTION.prestations).toBe('motifs')
    expect(ALL_PRO_MODULES).toContain('motifs')
  })

  it('les sections d’accueil d’un salarié sont, elles, toutes gouvernées', () => {
    for (const section of ['pointage', 'chantiers', 'meteo', 'dictionnaire_materiaux', 'calendar', 'photos_chantier']) {
      expect(SECTIONS_SOCIETE_BTP.has(section)).toBe(true)
      expect(ALL_PRO_MODULES).toContain(section)
    }
  })
})

// La page renvoie sur l'accueil une section fermée au compte ; le Tableau de bord final n'en montre pas non plus le lien.
// Une seule règle pour les deux.
describe('section ouverte ou fermée à un sous-compte', () => {
  const compte = (modules: string[], salarieDeTerrain = false) => ({ proCanAccess: (id: string) => modules.includes(id), salarieDeTerrain })
  const ouvertes = (sections: string[], droits: ReturnType<typeof compte>) => sections.filter((section) => sectionOuverteAuCompte(section, droits))

  it('un module de la matrice suit le droit du compte, sous son propre nom ou sous celui de son adresse', () => {
    expect(ouvertes(['devis', 'factures', 'prestations'], compte(['devis', 'motifs']))).toEqual(['devis', 'prestations'])
    expect(ouvertes(['devis', 'factures', 'prestations'], compte([]))).toEqual([])
  })

  it('hors matrice : ouvertes au bureau ; au salarié de terrain, son espace et l’aide seulement', () => {
    expect(ouvertes(SANS_MODULE_DE_LA_MATRICE, compte([]))).toEqual(SANS_MODULE_DE_LA_MATRICE)
    expect(ouvertes(SANS_MODULE_DE_LA_MATRICE, compte([], true))).toEqual(['help', 'espace_salarie'])
  })
})
