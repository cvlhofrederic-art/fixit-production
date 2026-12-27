import { useRef, useState } from 'react'
import { Send } from 'lucide-react'
import { toast } from 'sonner'
import { useLocale } from '@/lib/i18n/context'

interface EnvoiDuDossierProps {
  /** Documents déposés, dont les liens partiront dans l'e-mail. */
  nombre: number
  adresse: string
  setAdresse: (adresse: string) => void
  /** Ouvre l'e-mail dans la messagerie ; sinon, rend la raison à afficher. */
  preparer: () => Promise<string | undefined>
  lectureSeule: boolean
}

/** « Envoyer mon dossier de conformité » : Vitfix prépare l'e-mail, la messagerie de l'utilisateur l'envoie. */
export default function EnvoiDuDossier({ nombre, adresse, setAdresse, preparer, lectureSeule }: Readonly<EnvoiDuDossierProps>) {
  const isPt = useLocale() === 'pt'
  const champ = useRef<HTMLInputElement>(null)
  const [enErreur, setEnErreur] = useState(false)
  const [enCours, setEnCours] = useState(false)
  const envoyer = async () => {
    if (enCours) return
    const correcte = adresse.trim() !== '' && !!champ.current?.validity.valid
    setEnErreur(!correcte)
    if (!correcte) {
      champ.current?.focus()
      toast.error(isPt ? 'Indique um e-mail válido' : 'Indiquez un e-mail valide')
      return
    }
    setEnCours(true)
    const refus = await preparer()
    setEnCours(false)
    if (refus) toast.error(refus)
    else toast.success(messagePret(adresse.trim(), nombre, isPt))
  }
  const invite = isPt ? 'E-mail do destinatário...' : 'E-mail du destinataire...'
  const deposes = isPt ? 'Prepara um e-mail com os links de todos os documentos carregados.' : 'Prépare un e-mail avec les liens de tous les documents déposés.'
  const duree = isPt ? 'Os links abrem durante 7 dias.' : "Les liens s'ouvrent pendant 7 jours."
  return (
    <article className="card cf-dos">
      <h2 className="oc-h">{isPt ? 'ENVIAR O MEU DOSSIER DE CONFORMIDADE' : 'ENVOYER MON DOSSIER DE CONFORMITÉ'}</h2>
      <p className="cap">{deposes} {duree}</p>
      <form className="cf-dr" noValidate onSubmit={(e) => { e.preventDefault(); void envoyer() }}>
        <input
          type="email" ref={champ} placeholder={invite} aria-label={invite.replace('...', '')} autoComplete="email" aria-invalid={enErreur || undefined} disabled={lectureSeule}
          value={adresse} onChange={(e) => { setAdresse(e.target.value); setEnErreur(false) }}
        />
        <button className="btn btn-y" type="submit" disabled={lectureSeule || nombre === 0} aria-disabled={enCours || undefined}>
          <Send className="i" aria-hidden="true" />{isPt ? 'Enviar o dossier' : 'Envoyer le dossier'}
        </button>
      </form>
    </article>
  )
}

/** Rien n'est encore parti : c'est à l'utilisateur d'envoyer. */
function messagePret(adresse: string, nombre: number, isPt: boolean): string {
  if (isPt) return `E-mail preparado para ${adresse} com ${nombre} ${nombre === 1 ? 'documento' : 'documentos'}: envie-o a partir do seu programa de e-mail`
  return `E-mail préparé pour ${adresse} avec ${nombre} ${nombre === 1 ? 'document' : 'documents'} : envoyez-le depuis votre messagerie`
}
