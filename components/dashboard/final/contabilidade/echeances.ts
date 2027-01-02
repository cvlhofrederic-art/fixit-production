import type { Country } from '@/lib/config/companyTypes'
import { moisDeLaProchaineCa3 } from '@/lib/fiscalite-fr'
import { trimestreEnMots } from './periode'
import type { Mots } from './mots'

interface Echeance {
  /** 1 à 12. */
  mois: number
  jour: number
  /** Dernier jour possible, quand il change avec l'entreprise ou l'année : compté une fois `jour` passé. */
  dernierJour?: number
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

/** La CA3 se dépose au mois ou au trimestre, selon l'entreprise : celles des trimestres, et la prochaine si son mois est entre deux. */
const ca3 = (aujourdhui: Date): Echeance[] => [...new Set([moisDeLaProchaineCa3(aujourdhui) % 12 + 1, 1, 4, 7, 10])].map((mois) => ({
  mois, jour: 15, dernierJour: 24, tva: true,
  titre: mois % 3 === 1
    ? { pt: 'Declaração de IVA francesa (CA3), de 15 a 24 consoante a empresa', fr: "Déclaration de TVA (CA3), du 15 au 24 selon l'entreprise" }
    : { pt: 'Declaração mensal de IVA francesa (CA3), de 15 a 24 consoante a empresa', fr: "Déclaration mensuelle de TVA (CA3), du 15 au 24 selon l'entreprise" },
}))

/**
 * Échéances d'une société que le logiciel connaît déjà : au Portugal, celles de lib/fiscalite-pt.ts ; en France, celles de
 * lib/fiscalite-fr.ts, la TVA à part. Aucune autre ne s'ajoute ici sans l'accord d'un comptable.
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
    { mois: 3, jour: 15, titre: { pt: '1.º pagamento por conta do IS', fr: "1er acompte d'IS" } },
    { mois: 5, jour: 18, dernierJour: 20, titre: { pt: 'Liasse fiscale (modelo 2065), de 18 a 20 de maio consoante o ano', fr: "Liasse fiscale (formulaire 2065), du 18 au 20 mai selon l'année" } },
    { mois: 6, jour: 15, titre: { pt: '2.º pagamento por conta do IS', fr: "2e acompte d'IS" } },
    { mois: 9, jour: 15, titre: { pt: '3.º pagamento por conta do IS', fr: "3e acompte d'IS" } },
    { mois: 12, jour: 15, titre: { pt: '4.º pagamento por conta do IS', fr: "4e acompte d'IS" } },
  ],
}

export interface EcheanceDatee extends Omit<Echeance, 'mois' | 'jour' | 'dernierJour'> {
  date: Date
}

/** Les échéances des douze mois qui viennent, la plus proche d'abord ; celle d'aujourd'hui en est. */
export function prochainesEcheances(pays: Country, aujourdhui: Date): EcheanceDatee[] {
  const annee = aujourdhui.getFullYear()
  const echeances = pays === 'FR' ? [...ca3(aujourdhui), ...ECHEANCES.FR] : ECHEANCES.PT
  return echeances.map(({ mois, jour, dernierJour = jour, ...reste }) => {
    const deLAnnee = [new Date(annee, mois - 1, jour), new Date(annee, mois - 1, dernierJour)]
    return { ...reste, date: deLAnnee.find((date) => date >= aujourdhui) ?? new Date(annee + 1, mois - 1, jour) }
  }).sort((a, b) => a.date.getTime() - b.date.getTime())
}
