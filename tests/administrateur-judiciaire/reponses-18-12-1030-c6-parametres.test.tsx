import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { GROUPES_PARAMETRES, ParametresModule } from '@/components/administrateur-judiciaire/modules/compte/ParametresModule'
import { ToastContext } from '@/components/administrateur-judiciaire/ui/toast'

/**
 * Réponse du référent métier du 18/12/2026 (#1030 · c6 A) : l'interrupteur « Sauvegarde automatique » de l'écran
 * Paramètres, coché et sans effet, est retiré. Le sous-titre « Authentification et sauvegardes » et les autres
 * réglages ne changent pas.
 */

describe('Paramètres sans « Sauvegarde automatique » (#1030 · c6 A)', () => {
  it('groupes de réglages : « Sécurité & accès » ne garde que la double authentification, le reste inchangé', () => {
    expect(GROUPES_PARAMETRES).toEqual([
      ['Profil du cabinet', 'Cabinet Delaunay · syndic judiciaire', 'team', [["Diffuser sur l'extranet", 'extranet']]],
      [
        'Notifications',
        'Alertes échéances & messages',
        'mail',
        [
          ['E-mail', 'notifEmail'],
          ['SMS', 'notifSms'],
        ],
      ],
      ['Sécurité & accès', 'Authentification et sauvegardes', 'shield', [['Double authentification (2FA)', 'twoFA']]],
      ['Documents', 'Signature & archivage', 'pencil', [['Signature électronique par défaut', 'signature']]],
    ])
  })

  it('écran : plus d’interrupteur « Sauvegarde automatique », 5 interrupteurs dans leur état d’origine', () => {
    render(
      <ToastContext.Provider value={{ push: vi.fn(), dismiss: vi.fn() }}>
        <ParametresModule />
      </ToastContext.Provider>,
    )
    expect(screen.queryByText('Sauvegarde automatique')).toBeNull()
    expect(screen.getByText('Double authentification (2FA)')).toBeTruthy()
    const interrupteurs = screen.getAllByRole('switch')
    expect(interrupteurs).toHaveLength(5)
    // Extranet, e-mail, SMS, double authentification, signature électronique.
    expect(interrupteurs.map((interrupteur) => interrupteur.getAttribute('aria-checked'))).toEqual([
      'true',
      'true',
      'false',
      'true',
      'false',
    ])
  })
})
