import type { Country } from '@/lib/config/companyTypes'
import { trimestreEnMots } from './periode'
import type { Mots } from './mots'

interface Echeance {
  /** 1 à 12. */
  mois: number
  jour: number
  /** Déclaration de TVA : la carte « Prochaine déclaration » montre la première. */
  tva?: true
  titre: Mots
}

const tvaTrimestrielle = (trimestre: number, mois: number): Echeance => ({
  mois, jour: 20, tva: true,
  titre: {
    pt: `Declaração periódica de IVA · ${trimestreEnMots(trimestre, true)}`,
    fr: `Déclaration périodique de TVA · ${trimestreEnMots(trimestre, false)}`,
  },
})

/**
 * Échéances d'une société que le logiciel connaît déjà : au Portugal, celles de lib/fiscalite-pt.ts ; en France, celles de
 * l'autre écran Comptabilité (comptabilite-textes-fiscaux.ts). Aucune autre ne s'ajoute ici sans l'accord d'un comptable.
 */
const ECHEANCES: Readonly<Record<Country, readonly Echeance[]>> = {
  PT: [
    tvaTrimestrielle(3, 2), tvaTrimestrielle(0, 5), tvaTrimestrielle(1, 8), tvaTrimestrielle(2, 11),
    { mois: 5, jour: 31, titre: { pt: 'Declaração Modelo 22 (IRC)', fr: 'Déclaration Modèle 22 (IRC)' } },
    { mois: 7, jour: 31, titre: { pt: '1.º pagamento por conta de IRC', fr: "1er acompte d'IRC" } },
    { mois: 9, jour: 30, titre: { pt: '2.º pagamento por conta de IRC', fr: "2e acompte d'IRC" } },
    { mois: 12, jour: 15, titre: { pt: '3.º pagamento por conta de IRC', fr: "3e acompte d'IRC" } },
  ],
  FR: [
    ...[{ mois: 1, jour: 31 }, { mois: 4, jour: 30 }, { mois: 7, jour: 31 }, { mois: 10, jour: 31 }].map((date): Echeance => ({
      ...date, tva: true, titre: { pt: 'Declaração de IVA francesa e pagamento por conta do IS', fr: "Déclaration de TVA et acompte d'IS" },
    })),
    { mois: 3, jour: 15, titre: { pt: '1.º pagamento por conta do IS', fr: "1er acompte d'IS" } },
    { mois: 4, jour: 30, titre: { pt: 'Liasse fiscale (modelo 2065)', fr: 'Liasse fiscale (formulaire 2065)' } },
    { mois: 5, jour: 15, tva: true, titre: { pt: 'Declaração de IVA francesa (CA3)', fr: 'Déclaration de TVA (CA3)' } },
  ],
}

export interface EcheanceDatee extends Omit<Echeance, 'mois' | 'jour'> {
  date: Date
}

/** Les échéances des douze mois qui viennent, la plus proche d'abord ; celle d'aujourd'hui en est. */
export function prochainesEcheances(pays: Country, aujourdhui: Date): EcheanceDatee[] {
  const annee = aujourdhui.getFullYear()
  return ECHEANCES[pays].map(({ mois, jour, ...reste }) => {
    const date = new Date(annee, mois - 1, jour)
    return { ...reste, date: date < aujourdhui ? new Date(annee + 1, mois - 1, jour) : date }
  }).sort((a, b) => a.date.getTime() - b.date.getTime())
}
