/** Coordonnées du client lues dans la note d'une demande (lib/coordonnees-client.ts), relevé du 22/12/2026. Données fictives. */
import { describe, expect, it } from 'vitest'
import { coordonneesDeLaNote } from '@/lib/coordonnees-client'

describe('coordonneesDeLaNote', () => {
  it('note de la fiche publique : numéro et adresse entiers, points compris', () => {
    const note = 'Services: Tonte (50 m²). Estimation: 40–75€. Client: Marie Exemple | Tel: 06.00.00.00.00 | Email: marie.exemple@exemple.test | Portail vert. Merci.'
    const { reste, ...client } = coordonneesDeLaNote(note)
    expect(client).toEqual({ nom: 'Marie Exemple', tel: '06.00.00.00.00', email: 'marie.exemple@exemple.test' })
    expect(reste).toMatch(/^Services: Tonte \(50 m²\)\. Estimation: 40–75€\.\s+Portail vert\. Merci\.$/)
  })

  it.each([
    ['civilité avec un point', 'Client: M. Jean Exemple | Tel: 0600000000 | Email: - | Merci.', ['M. Jean Exemple', '0600000000', '', 'Merci.']],
    ['sans e-mail', 'Client: Marie Exemple | Tel: +33 6 00 00 00 00 | Email: - | ', ['Marie Exemple', '+33 6 00 00 00 00', '', '']],
    ['rien de donné', 'Client: N/C | Tél: N/C | Email: N/C', ['', '', '', '']],
    ['étiquettes vides', 'Client: Marie Exemple | Tel: | Email: | Portail vert', ['Marie Exemple', '', '', 'Portail vert']],
    ['rendez-vous de l’agenda', 'Client: Jean Exemple | Tél: 0600000000 | Fuite sous l’évier. Urgent.', ['Jean Exemple', '0600000000', '', 'Fuite sous l’évier. Urgent.']],
    ['rendez-vous de l’écran mobile', 'Client: Jean Exemple. Devis salle de bain', ['Jean Exemple', '', '', 'Devis salle de bain']],
    ['civilité avec un point, écran mobile', 'Client: Sra. Ana Exemplo. Torneira a pingar', ['Sra. Ana Exemplo', '', '', 'Torneira a pingar']],
    ['initiales, écran mobile', 'Client: J.-P. Exemple. Devis', ['J.-P. Exemple', '', '', 'Devis']],
    ['prénom court, écran mobile', 'Client: Ana. Fuite', ['Ana', '', '', 'Fuite']],
    ['civilité seule avec un point, rendez-vous créé par Fixy', 'Client: M. Exemple', ['M. Exemple', '', '', '']],
    ['phrases saisies à la main', 'Client: Jean Exemple. Téléphone: 0600000000. Email: jean@exemple.test. Rappeler lundi.',
      ['Jean Exemple', '0600000000', 'jean@exemple.test', 'Rappeler lundi.']],
    ['« client: » dans le motif libre, avant le nom', 'Motif: digicode du client: 12A4. Client: Marie Exemple | Tel: 0600000000 | Email: -',
      ['Marie Exemple', '0600000000', '', 'Motif: digicode du client: 12A4.']],
    ['« client: » dans une phrase, sans nom', 'Demande du client: passer avant 9 h', ['', '', '', 'Demande du client: passer avant 9 h']],
    ['sans coordonnées', 'Clé chez la voisine', ['', '', '', 'Clé chez la voisine']],
    ['aucune note', null, ['', '', '', '']],
  ])('%s', (_cas, note, [nom, tel, email, reste]) => {
    expect(coordonneesDeLaNote(note)).toEqual({ nom, tel, email, reste })
  })
})
