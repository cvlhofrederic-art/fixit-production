/** Un chantier du design final : sa description, commune à tous les écrans, et la bulle qui le montre. */
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { semaineEnMots } from '@/components/dashboard/final/chantiers/lignes'
import { decrireChantier, delaiEnMots, type ContexteChantiers } from '@/components/dashboard/final/commun/chantier'
import { etatDuDocument, etatPourLeChantier } from '@/components/dashboard/final/commun/etatsDesDocuments'
import { ficheDuChantier } from '@/components/dashboard/final/commun/ficheDuChantier'
import type { Obra } from '@/components/dashboard/final/commun/useObras'
import { LanguageProvider } from '@/lib/i18n/context'
import { propre } from '../helpers/ecran-final'

const OBRA = {
  id: 'o-1', titre: 'Terraço · Casa Lilás', client: 'Cliente Alfa', adresse: 'Rua do Ensaio 1', ville: 'Porto', codePostal: '4000-001', dateDebut: '2026-11-30', dateFin: '2026-12-18',
  statut: 'En cours', equipe: '', budget: '1000', membres_ids: ['m-1'],
} as unknown as Obra
const CONTEXTE: ContexteChantiers = {
  aujourdhui: new Date(2026, 11, 2), paysSociete: 'PT', numeros: new Map([['o-1', 'CH-001']]),
  employes: [{ id: 'm-1', prenom: 'João', nom: 'Peixoto', type_compte: 'chef_chantier' }],
}
const decrire = (champs: Record<string, unknown> = {}, contexte: Partial<ContexteChantiers> = {}) => decrireChantier({ ...OBRA, ...champs } as Obra, { ...CONTEXTE, ...contexte })

describe('décrire un chantier', () => {
  it('numéro, chef, adresse, délai et avancement', () => {
    expect(decrire()).toMatchObject({ numero: 'CH-001', chef: 'João Peixoto', adresse: 'Rua do Ensaio 1, 4000-001 Porto', joursRestants: 16, actif: true, enRetard: false, joursOuvres: true })
    expect(decrire({ dateDebut: '', dateFin: '' })).toMatchObject({ debut: null, fin: null, joursRestants: 0, avancement: null })
    expect(decrire({ dateFin: '2026-11-27', dateDebut: '2026-11-20' })).toMatchObject({ enRetard: true, joursPerdus: 2 })
  })

  it('chef : aucun de désigné n’est pas « employés non lus »', () => {
    expect(decrire({ membres_ids: [] }).chef).toBeNull()
    expect(decrire({}, { employes: undefined }).chef).toBeUndefined()
  })

  it('équipe : celles envoyées sur le chantier ; l’ancienne fiche n’en donne une que si c’est un nom', () => {
    const equipes = [{ nom: 'Equipa Norte', chantierId: 'o-1' }, { nom: 'Equipa Sul', chantierId: 'o-2' }]
    expect(decrire({ equipe: 'Equipa antiga' }, { equipes }).equipe).toBe('Equipa Norte')
    expect(decrire({ equipe: 'Equipa antiga' }).equipe).toBe('Equipa antiga')
    expect(decrire({ equipe: '4' }).equipe).toBeUndefined()
  })

  it('délai en toutes lettres : pas de retard pour un chantier pas encore commencé', () => {
    const passe = decrire({ statut: 'En attente', dateDebut: '2026-11-20', dateFin: '2026-11-27' })
    expect(delaiEnMots(passe, passe.joursRestants, true)).toBe('Prazo terminado')
    expect(delaiEnMots(passe, passe.joursRestants, false)).toBe('Délai dépassé')
    const enRetard = decrire({ dateFin: '2026-11-27', dateDebut: '2026-11-20' })
    expect(delaiEnMots(enRetard, enRetard.joursRestants, false)).toMatch(/^En retard de 2\s?jours ouvrés$/)
  })

  it('semaine de travail', () => {
    expect([semaineEnMots([1, 2, 3, 4, 5], false), semaineEnMots([1, 2, 3, 4, 5, 6], true)]).toEqual(['Lun à ven', 'Seg a Sáb'])
    expect(semaineEnMots([2, 3, 4, 5, 6], false)).toBe('Mar Mer Jeu Ven Sam')
    expect(semaineEnMots([1, 3], true)).toBe('Seg Qua')
  })
})

describe('état d’un document', () => {
  it('un statut accentué d’une ancienne ligne se lit comme les autres', () => {
    expect(etatDuDocument({ docType: 'devis', docNumber: 'D-1', status: 'accepté' })).toMatchObject({ fr: 'Accepté', pt: 'Aceite', ton: 'ok' })
    expect(etatDuDocument({ docType: 'facture', docNumber: 'F-1', status: 'payée' })).toMatchObject({ fr: 'Payée', ton: 'ok' })
    expect(etatDuDocument({ docType: 'facture', docNumber: 'F-1', status: 'paye' })).toMatchObject({ fr: 'Payée', pt: 'Paga', ton: 'ok' })
    expect(etatDuDocument({ docType: 'facture', docNumber: 'F-1', status: 'autre' })).toMatchObject({ fr: 'Émise', ton: 'info' })
  })

  it('sous un chantier : le devis accepté lui est attribué, la facture émise reste à payer, pas un avoir', () => {
    const vu = (docType: string, status: string, factureSubType?: string) => {
      const { fr, pt, ton } = etatPourLeChantier({ docType, docNumber: 'N-1', status, factureSubType })
      return [fr, pt, ton]
    }
    for (const status of ['accepted', 'signed', 'signe']) expect(vu('devis', status)).toEqual(['Attribué', 'Adjudicado', 'ok'])
    expect([vu('devis', 'sent'), vu('devis', 'rejected')]).toEqual([['Envoyé', 'Enviado', 'info'], ['Refusé', 'Recusado', 'bad']])
    expect([vu('facture', 'pending'), vu('facture', 'pending', 'acompte')]).toEqual([['À payer', 'Por pagar', 'warn'], ['À payer', 'Por pagar', 'warn']])
    expect(vu('facture', 'pending', 'avoir')).toEqual(['Émise', 'Emitida', 'info'])
    expect([vu('facture', 'paid'), vu('facture', 'overdue')]).toEqual([['Payée', 'Paga', 'ok'], ['Échue', 'Vencida', 'bad']])
    expect(vu('facture', 'draft')).toEqual(['Brouillon', 'Rascunho', 'mute'])
  })
})

describe('bulle d’un chantier', () => {
  const quand = (fiche: ReturnType<typeof ficheDuChantier>) => {
    const { container, unmount } = render(<LanguageProvider initialLocale="fr">{fiche.quand}</LanguageProvider>)
    const lu = propre(container.textContent)
    unmount()
    return lu
  }
  const valeurs = (liste: ReturnType<typeof ficheDuChantier>['lignes']) => Object.fromEntries((liste ?? []).map(({ libelle, valeur }) => [libelle, valeur]))

  it('fin et délai, ou début ; un chantier terminé dit son statut au lieu d’un délai', () => {
    expect(quand(ficheDuChantier(decrire(), { isPt: false }))).toMatch(/^Fin.*18\/12\/2026.*Encore 16 jours$/)
    expect(quand(ficheDuChantier(decrire(), { isPt: true, moment: 'debut' }))).toMatch(/^Início.*30\/11\/2026/)
    expect(quand(ficheDuChantier(decrire({ statut: 'Terminé' }), { isPt: false }))).toMatch(/Terminé$/)
    expect(quand(ficheDuChantier(decrire({ dateFin: '2026-11-27', dateDebut: '2026-11-20' }), { isPt: true }))).toMatch(/2 dias úteis de atraso$/)
  })

  it('ce que ce compte ne reçoit pas n’a pas de ligne, et sans droit d’ouvrir Chantiers pas de bouton', () => {
    const fiche = ficheDuChantier(decrire({ client: '' }, { employes: undefined }), { isPt: false })
    expect(valeurs(fiche.lignes)).toEqual({ Client: '', Téléphone: undefined, 'Adresse du chantier': 'Rua do Ensaio 1, 4000-001 Porto' })
    expect(fiche.informations?.find(({ libelle }) => libelle === "Chef d'équipe")?.valeur).toBeUndefined()
    expect(fiche.actions).toBeFalsy()
    // Chef pas désigné : cela se dit.
    expect(ficheDuChantier(decrire({ membres_ids: [] }), { isPt: true }).informations?.[0].valeur).toBe('Por atribuir')
  })

  it('téléphone à appeler, adresse sur la carte ; une ville seule n’y mène pas', () => {
    const { lignes = [] } = ficheDuChantier(decrire({}, { telephoneDe: () => '912 345 678' }), { isPt: true })
    render(<LanguageProvider initialLocale="pt">{lignes.map(({ libelle, action }) => <p key={libelle}>{action}</p>)}</LanguageProvider>)
    expect(screen.getAllByRole('link')).toHaveLength(2)
    const sansRue = ficheDuChantier(decrire({ adresse: '', codePostal: '' }), { isPt: true })
    expect(sansRue.lignes?.[2]).toMatchObject({ valeur: 'Porto', action: false })
  })
})
