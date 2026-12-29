/**
 * Texte du rapport de fin d'intervention de l'appli des artisans, remis au client. Partagé par la route qui le rédige
 * (lib/rapport-ia.ts) et par le téléphone qui le montre et l'imprime (components/pro-mobile/rapport-enregistre.ts).
 * Il ne dit que le jour, l'adresse, l'artisan et ce que celui-ci a écrit à la fin de l'intervention.
 */
import { dateLisible } from '@/lib/agenda/dates'

export type LangueRapport = 'fr' | 'pt'

export interface DonneesChantier {
  langue: LangueRapport
  /** « AAAA-MM-JJ » */
  jour: string
  // Vides quand le logiciel ne les connaît pas : le texte n'en parle pas.
  adresse?: string | null
  artisan?: string | null
  /** Ce que l'artisan a écrit à la fin de l'intervention : la seule source sur les travaux. */
  note?: string | null
}

export interface ContenuRapportIA {
  introduction: string
  travaux_realises: string
  observations: string
  conclusion: string
  source: 'groq' | 'fallback_structurel'
  genere_par_ia: boolean
}

const DATE = { day: 'numeric', month: 'long', year: 'numeric' } as const
const TEXTES = {
  fr: {
    debut: (jour: string) => `Intervention réalisée le ${dateLisible(jour, 'fr-FR', { weekday: 'long', ...DATE })}`,
    adresse: ", à l'adresse suivante : ", fin: 'Intervention réalisée', artisan: ' par ',
  },
  pt: {
    debut: (jour: string) => `Intervenção realizada a ${dateLisible(jour, 'pt-PT', DATE)}`,
    adresse: ', na seguinte morada: ', fin: 'Intervenção realizada', artisan: ' por ',
  },
}

/** Écrit par la prise de rendez-vous quand le client ne donne pas son adresse. */
const ADRESSE_NON_DONNEE = /^\s*[aà] d[ée]finir\s*$/i

/** Une phrase, avec sa donnée si elle est connue. Un seul point final : « Exemple Lda. » en a déjà un. */
const phrase = (debut: string, liaison: string, donnee: string | null | undefined): string => {
  const connue = donnee?.trim()
  return (connue ? debut + liaison + connue : debut).replace(/\.?$/, '.')
}

/** Pas d'observations : le logiciel n'en connaît pas, l'artisan peut en écrire avant l'envoi. */
export function texteSansIA({ langue, jour, adresse, artisan, note }: DonneesChantier): ContenuRapportIA {
  const textes = TEXTES[langue]
  return {
    introduction: phrase(textes.debut(jour), textes.adresse, ADRESSE_NON_DONNEE.test(adresse ?? '') ? null : adresse),
    travaux_realises: note?.trim() ?? '',
    observations: '',
    conclusion: phrase(textes.fin, textes.artisan, artisan),
    source: 'fallback_structurel',
    genere_par_ia: false,
  }
}
