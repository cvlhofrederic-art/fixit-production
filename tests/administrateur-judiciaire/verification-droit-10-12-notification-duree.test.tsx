import './fuseau-paris'
import 'fake-indexeddb/auto'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { repondreAgentSimule } from '@/components/administrateur-judiciaire/modules/agents-ia/AgentChatPage'
import { AgElectiveModule } from '@/components/administrateur-judiciaire/modules/mandat/AgElectiveModule'
import { RoleCabinetContext } from '@/components/administrateur-judiciaire/shell/RoleCabinetContext'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'

/**
 * Deuxième vérification de droit du 10/12/2026 : notification de l'ordonnance, durée de la mission et majorités.
 * Décret du 17 mars 1967 (art. 46, 47, 49, 59, 61-9, 62-5, 64, 64-1, versions au 10/12/2026) et loi du 10 juillet 1965
 * (art. 17, 24, 25, 25-1, 29-1, 29-1 B). Le régime dépend du mandat : syndic désigné par le juge, administrateur
 * provisoire faute de syndic, administrateur provisoire de l'art. 29-1, mandataire ad hoc, administrateur ad hoc.
 */

const NOTIFICATION =
  "Cela dépend du mandat. Syndic désigné par le juge ou administrateur provisoire faute de syndic (art. 46 et 47 du décret du 17 mars 1967) : vous notifiez l'ordonnance à tous les copropriétaires dans le mois de son prononcé, par lettre recommandée électronique ou par le procédé d'un prestataire de services de confiance qualifié (art. 64), ou par lettre recommandée avec demande d'avis de réception à ceux qui ont demandé la voie postale (art. 64-1) ; ils peuvent en référer au président du tribunal judiciaire dans les quinze jours de la notification (art. 59). Administrateur provisoire de l'article 29-1 de la loi du 10 juillet 1965 : vous portez la décision à la connaissance des copropriétaires dans le mois de son prononcé, par remise contre émargement, par lettre recommandée avec demande d'avis de réception ou par voie électronique après accord du copropriétaire, avec la mention de recours exigée par l'art. 62-5. Mandataire ad hoc : sans délai, par remise contre émargement ou par lettre recommandée avec demande d'avis de réception, en reproduisant l'article du code de procédure civile indiqué à l'art. 61-9. Administrateur ad hoc (art. 49) : aucun texte du décret n'impose de notifier l'ordonnance à tous les copropriétaires."

const DUREE =
  "La durée dépend du mandat : l'ordonnance la fixe pour le syndic désigné par le juge, avec prorogation possible (art. 46 du décret du 17 mars 1967), et pour l'administrateur ad hoc, sauf mission limitée à un ou plusieurs objets (art. 49) ; pour l'administrateur provisoire de l'article 29-1 de la loi du 10 juillet 1965, la décision fixe une durée d'au moins douze mois, et le juge peut à tout moment modifier la mission, la prolonger ou y mettre fin. L'administrateur provisoire faute de syndic agit dans les délais fixés par l'ordonnance, et ses fonctions cessent dès que le syndic élu accepte son mandat (art. 47) ; le mandataire ad hoc remet son rapport dans les trois mois, délai renouvelable une fois (art. 29-1 B de la loi). Le délai de deux mois avant la fin ne vaut que pour le syndic désigné par le juge, qui doit convoquer l'assemblée chargée de désigner un syndic (art. 46) ; l'administrateur provisoire faute de syndic la convoque dans les délais de l'ordonnance (art. 47), et pour les autres mandats aucun texte n'impose cette assemblée avant la fin."

const MAJORITE =
  "Le syndic est désigné à la majorité des voix de tous les copropriétaires (art. 25 de la loi du 10 juillet 1965) ; si elle n'est pas atteinte mais que le projet recueille au moins le tiers de ces voix, la même assemblée revote aussitôt à la majorité de l'article 24 (art. 25-1). Si l'assemblée convoquée à cet effet ne nomme pas de syndic, le président du tribunal judiciaire peut en désigner un sur requête (art. 17 de la loi, art. 46 du décret du 17 mars 1967)."

const LEDE =
  "Convocation de l'AG appelée à désigner un syndic — deux mois avant la fin de ses fonctions pour le syndic désigné par le juge (art. 46 du décret du 17 mars 1967), dans les délais fixés par l'ordonnance pour l'administrateur provisoire faute de syndic (art. 47)."

const HONORAIRES =
  "Le président du tribunal judiciaire qui vous a désigné fixe vos honoraires : pour l'art. 29-1 et le mandat ad hoc, selon le décret de 1967 (art. 61-1-5 et 61-1-4) et le barème de l'arrêté du 8 octobre 2015 sous 500 lots ; pour les autres mandats, sur justification de la mission accomplie (C. com. art. R. 814-27). Recours devant le premier président de la cour d'appel, dans le mois de la notification (CPC art. 714 à 718)."

const ANCIENS = ["formes de l'article 64", 'trois ans', '25-1 puis 24', 'art. 17 loi 1965']

afterEach(cleanup)

describe('Assistant juridique : notification, durée, majorité', () => {
  it('notification de l\'ordonnance : le régime dépend du mandat (R1)', () => {
    expect(repondreAgentSimule('juridique', "Comment notifier l'ordonnance ?", 'Alfredo')).toBe(NOTIFICATION)
    expect(repondreAgentSimule('juridique', 'notif', 'Alfredo')).toBe(NOTIFICATION)
  })

  it('durée de la mission : elle dépend du mandat, pas de limite de trois ans (R2)', () => {
    expect(repondreAgentSimule('juridique', 'Quelle est la durée de ma mission ?', 'Alfredo')).toBe(DUREE)
    expect(repondreAgentSimule('juridique', 'Quel délai ?', 'Alfredo')).toBe(DUREE)
  })

  it('majorité : art. 25, revote art. 24 par l\'art. 25-1, désignation sur requête (R3)', () => {
    expect(repondreAgentSimule('juridique', 'Quelle majorité pour le syndic ?', 'Alfredo')).toBe(MAJORITE)
  })

  it('aucune trace des anciens textes', () => {
    const reponses = [
      repondreAgentSimule('juridique', 'notif', 'Alfredo'),
      repondreAgentSimule('juridique', 'durée', 'Alfredo'),
      repondreAgentSimule('juridique', 'majorité', 'Alfredo'),
    ]
    for (const reponse of reponses) {
      for (const ancien of ANCIENS) expect(reponse).not.toContain(ancien)
    }
  })

  it('la réponse « honoraires » de la première vérification ne change pas', () => {
    expect(repondreAgentSimule('juridique', 'Comment sont fixés mes honoraires ?', 'Alfredo')).toBe(HONORAIRES)
  })
})

describe('Écran AG élective : chapeau', () => {
  it('le chapeau distingue le syndic désigné par le juge et l\'administrateur provisoire faute de syndic (A)', async () => {
    await act(async () => {
      render(
        <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
          <RoleCabinetContext.Provider value="Direction">
            <AgElectiveModule />
          </RoleCabinetContext.Provider>
        </ToastContext.Provider>,
      )
    })
    const lede = (document.querySelector('.lede')?.textContent ?? '').replace(/\s+/g, ' ').trim()
    expect(lede).toBe(LEDE)
    for (const ancien of ANCIENS) expect(lede).not.toContain(ancien)
  })
})
