import { migrerFichesCoproprietaires } from '@/lib/administrateur-judiciaire/db/migration-d2'
import { libelleFicheEcartee, motifLisible, type FicheEcarteeDetaillee } from '@/lib/administrateur-judiciaire/domain/migration-d2'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'

/**
 * Action du bouton « Reprendre les fiches de toutes les copropriétés » (bandeau RepriseFiches), commune aux écrans
 * « Appels de fonds » et « Lots & copropriétaires » : sortie telle quelle de l'écran des appels le 18/12/2026, sans
 * changement de texte. Rend le titre et le texte du message de succès ; un refus est une erreur, que l'écran affiche.
 */

const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? 's' : ''}`

/**
 * Motifs nommés dans le message de la reprise ; les suivants : « Et N autres. », nouvelle phrase après le point du dernier
 * motif (la liste complète reste dans l'encadré).
 */
const MOTIFS_DANS_LE_MESSAGE = 3

/** Fiches écartées par la reprise, avec le code de leur syndicat et leur motif (décisions du 22/11 et du 26/11/2026) ; vide sinon. */
function motifsDesEcartees(ecartees: readonly FicheEcarteeDetaillee[], codeDe: (coproprieteId: string | null) => string | undefined): string {
  if (ecartees.length === 0) return ''
  const titre = ecartees.length > 1 ? 'Fiches écartées' : 'Fiche écartée'
  const lignes = ecartees.slice(0, MOTIFS_DANS_LE_MESSAGE).map((e) => {
    const code = codeDe(e.coproprieteId)
    return libelleFicheEcartee({ ...e, motif: motifLisible(e.motif, code) }, code)
  })
  const reste = ecartees.length - lignes.length
  const suite = reste > 0 ? ` Et ${pluriel(reste, 'autre')}.` : ''
  return ` ${titre} : ${lignes.join(' ')}${suite}`
}

export async function reprendreFiches(codeDe: (coproprieteId: string | null) => string | undefined): Promise<{ title: string; desc: string }> {
  const { creees, ecartees, lotsARegulariser } = await migrerFichesCoproprietaires({ aujourdhui: AUJOURDHUI_ISO })
  return {
    title: 'Fiches reprises',
    desc: `${pluriel(creees.length, 'fiche')} ${creees.length > 1 ? 'reprises' : 'reprise'} en identités, comptes et positions (toutes copropriétés) ; ${pluriel(ecartees.length, 'fiche')} ${ecartees.length > 1 ? 'écartées' : 'écartée'} ; ${pluriel(lotsARegulariser.length, 'lot')} à régulariser.${motifsDesEcartees(ecartees, codeDe)}`,
  }
}
