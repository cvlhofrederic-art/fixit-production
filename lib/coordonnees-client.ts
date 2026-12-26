/**
 * Coordonnées du client lues dans la note d'une demande. La fiche publique écrit « Client: … | Tel: … | Email: … | son
 * message », l'agenda « Client: … | Tél: … | note », l'écran mobile « Client: …. note ».
 */
// Un point suivi d'un chiffre est dans le numéro, un point suivi d'une lettre dans l'adresse ; sinon, il finit la phrase.
const TELEPHONE = /T[ée]l(?:[ée]phone)?:\s*((?:[^|.\n]|\.\d)*)\.?/i
const EMAIL = /Email:\s*((?:[^|.\s]|\.[^|\s])*)\.?/i

export function coordonneesDeLaNote(note: string | null | undefined) {
  const texte = note || ''
  // Le nom va jusqu'au « | » ; dans une note sans « | », au premier point, sauf après une civilité ou une initiale en tête.
  // « Client: » a toujours sa majuscule : « digicode du client: 12A4 » est une phrase.
  const nom = texte.includes('|')
    ? /Client:\s*([^|\n]+)/
    : /Client:\s*((?:-?(?:Mr|Mme|Mlle|Sr|Sra|Dr|Dra|[A-Z])\. ?)*[^.\n]+)\.?/
  const lire = (motif: RegExp) => {
    const valeur = motif.exec(texte)?.[1].trim() ?? ''
    return valeur === '-' || valeur === 'N/C' ? '' : valeur // écrit quand le client n'en donne pas
  }
  return {
    nom: lire(nom),
    tel: lire(TELEPHONE),
    email: lire(EMAIL),
    reste: texte.replace(nom, '').replace(TELEPHONE, '').replace(EMAIL, '').replaceAll('|', '').trim(),
  }
}
