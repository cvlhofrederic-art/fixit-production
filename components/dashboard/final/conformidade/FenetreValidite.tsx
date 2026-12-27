import { useState } from 'react'
import { Calendar } from 'lucide-react'
import { dateDeCle, dateValide } from '@/lib/agenda/dates'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { COUPER } from '../commun/classes'
import { Fenetre } from '../commun/Fenetre'
import { jourMoisAnnee } from '../commun/formats'
import type { Suivi } from './depots'
import type { LigneDocument } from './lignes'

interface FenetreValiditeProps {
  ligne: LigneDocument
  /** Dépôt fini de ce fichier, s'il vient d'être fait : la date qu'on y a lue, et celle du fichier remplacé. */
  suivi?: Suivi
  /** Rend vrai une fois la date enregistrée ; vide, elle retire celle du document. */
  enregistrer: (date: string) => boolean
  fermer: () => void
}

/** Une année tapée à deux chiffres (« 27 ») donne l'an 27 : ce n'est pas une date de validité. */
const plausible = (date: string) => date === '' || (date >= '2000' && date < '2100')

/** Date de validité d'un document. « Annuler » ne change rien. */
export default function FenetreValidite({ ligne, suivi, enregistrer, fermer }: Readonly<FenetreValiditeProps>) {
  const isPt = useLocale() === 'pt'
  const lue = dateLue(suivi)
  // Tant qu'on n'y touche pas, le champ suit le document : un dépôt peut finir pendant que la fenêtre est ouverte.
  const [saisie, setSaisie] = useState<string>()
  const date = saisie ?? ligne.echeance ?? lue ?? ''
  const [erreur, setErreur] = useState<string>()
  const valider = () => {
    // Vide, la date enregistrée est retirée ; s'il n'y en a pas, c'est un oubli.
    if (!date && !ligne.echeance) setErreur(isPt ? 'Indique a data de validade.' : 'Indiquez la date de validité.')
    else if (!plausible(date)) setErreur(isPt ? 'Verifique o ano.' : "Vérifiez l'année.")
    else if (enregistrer(date)) fermer()
  }
  return (
    <Fenetre
      icone={Calendar} couleur="b" ecran={isPt ? 'Conformidade' : 'Conformité'} titre={isPt ? 'Data de validade' : 'Date de validité'} avecAnnuler
      action={isPt ? 'Guardar' : 'Enregistrer'} fermer={fermer} valider={valider} erreur={erreur}
    >
      <p className="dlg-p" style={COUPER}><b>{ligne.nom}</b></p>
      <Champ
        type="date" libelle={isPt ? 'Válido até' : "Valide jusqu'au"} icone={Calendar} couleur="b" value={date} enErreur={erreur !== undefined}
        aide={aides(ligne, suivi, lue, isPt).join(' ')} onChange={(e) => { setSaisie(e.target.value); setErreur(undefined) }}
      />
    </Fenetre>
  )
}

/** Date lue dans le PDF, si elle existe au calendrier. */
export function dateLue(suivi: Suivi | undefined): string | undefined {
  const lue = suivi?.lecture?.extractedData?.validTo
  return typeof lue === 'string' && dateValide(lue) ? lue : undefined
}

/** D'où vient la date proposée, ou pourquoi il n'y en a pas, puis la durée habituelle du document. */
function aides({ echeance, duree, sansDuree }: LigneDocument, suivi: Suivi | undefined, lue: string | undefined, isPt: boolean): string[] {
  const phrases: string[] = []
  if (suivi && !echeance) phrases.push(origine(suivi, lue, isPt))
  const ancienne = suivi?.ancienneDate
  if (ancienne && !echeance && dateValide(ancienne)) {
    const le = jourMoisAnnee(dateDeCle(ancienne))
    phrases.push(isPt ? `A data anterior (${le}) era a do ficheiro substituído.` : `L'ancienne date (${le}) était celle du fichier remplacé.`)
  }
  // « Durée du contrat », « Par chantier » : la majuscule n'a plus lieu d'être ici.
  const habituelle = duree.charAt(0).toLowerCase() + duree.slice(1)
  if (duree && !sansDuree) phrases.push(isPt ? `Duração habitual: ${habituelle}.` : `Durée habituelle : ${habituelle}.`)
  return phrases
}

function origine({ pdf }: Suivi, lue: string | undefined, isPt: boolean): string {
  if (lue) return isPt ? 'Data lida no documento: confirme-a.' : 'Date lue dans le document : vérifiez-la.'
  if (pdf) return isPt ? 'Nenhuma data foi lida neste documento.' : "Aucune date n'a été lue dans ce document."
  return isPt ? 'A data só é lida num PDF: indique-a.' : 'La date ne se lit que dans un PDF : indiquez-la.'
}
