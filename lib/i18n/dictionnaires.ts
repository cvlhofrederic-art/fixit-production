import type { Locale } from './config'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'
import en from '@/locales/en.json'
import nl from '@/locales/nl.json'
import es from '@/locales/es.json'

type Dictionnaire = Record<string, unknown>

const estObjet = (valeur: unknown): valeur is Dictionnaire =>
  typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur)

// nl.json et es.json ne traduisent que l'interface commune des pages /nl/ et /es/ (en-tête, pied, bandeau des cookies…) :
// toute clé absente ou vide y reprend la valeur anglaise.
function completer(partiel: Dictionnaire, base: Dictionnaire): Dictionnaire {
  const resultat: Dictionnaire = { ...base }
  for (const [cle, valeur] of Object.entries(partiel)) {
    const valeurDeBase = base[cle]
    if (estObjet(valeur) && estObjet(valeurDeBase)) resultat[cle] = completer(valeur, valeurDeBase)
    else if (valeur !== '') resultat[cle] = valeur
  }
  return resultat
}

// Dictionnaires de traduction, communs au contexte client (context.tsx) et au rendu serveur (server.ts).
export const dictionaries: Record<Locale, Dictionnaire> = { fr, pt, en, nl: completer(nl, en), es: completer(es, en) }
