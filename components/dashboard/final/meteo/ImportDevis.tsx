'use client'

import { FileText, MapPin } from 'lucide-react'
import { toast } from 'sonner'
import { libelleChoixDevis, LIEUX_METEO_MAX, type LieuMeteoDevis } from '@/lib/btp/lieu-devis'
import type { DevisChoix } from '@/lib/btp/meteo-lieux'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'

interface ImportDevisProps {
  /** null : en lecture. */
  devis: readonly DevisChoix[] | null
  enErreur: boolean
  /** Du plus ancien au dernier importé. */
  lieux: readonly LieuMeteoDevis[]
  /** Devis choisi, gardé par l'écran si la fenêtre se referme. */
  choisi?: string
  choisir: (id: string) => void
  importer: (devis: DevisChoix) => void
  fermer: () => void
}

/** Suit la météo du lieu d'un devis qui n'est pas encore un chantier. */
export default function ImportDevis({ devis, enErreur, lieux, choisi, choisir, importer, fermer }: Readonly<ImportDevisProps>) {
  const isPt = useLocale() === 'pt'
  const proposes = devis ?? []
  const retenu: DevisChoix | undefined = proposes.find(({ id }) => id === choisi) ?? proposes[0]
  const dejaSuivi = lieux.some(({ devisId }) => devisId === retenu?.id)
  const remplace = lieux.length >= LIEUX_METEO_MAX && !dejaSuivi ? lieux[0] : undefined
  const valider = () => {
    if (!retenu) return
    importer(retenu)
    toast.success(messageDeReussite(retenu, dejaSuivi, isPt))
    fermer()
  }
  return (
    <Fenetre
      ecran={isPt ? 'Meteorologia' : 'Météo'} titre={isPt ? 'Importar morada de um orçamento' : "Importer l'adresse d'un devis"} icone={MapPin} couleur="p"
      action={retenu && (isPt ? 'Importar' : 'Importer')} fermer={fermer} valider={valider}
    >
      <div className="dlg-fields">
        {/* Toujours là, même sans devis : le focus reste dans la fenêtre pendant la lecture. */}
        <Champ genre="liste" libelle={isPt ? 'Orçamento' : 'Devis'} icone={FileText} couleur="b" value={retenu?.id ?? ''} onChange={(e) => choisir(e.target.value)}>
          {!retenu && <option value="">{absence(devis, enErreur, isPt)}</option>}
          {proposes.map((d) => <option key={d.id} value={d.id}>{libelleChoixDevis(d, d.lieu, isPt)}</option>)}
        </Champ>
        {retenu && <p className="cap" style={{ overflowWrap: 'anywhere' }}>{isPt ? 'Morada: ' : 'Adresse : '}{retenu.lieu.texte}</p>}
        {!retenu && devis && <p className="cap" role="status">{absence(devis, enErreur, isPt)}</p>}
        {/* Rien à perdre : seul un lecteur d'écran entend l'aide, que la maquette n'a pas. Un lieu qui part se montre. */}
        {retenu && <p className={remplace ? 'cap' : 'ax-sr'}>{aide(remplace, isPt)}</p>}
      </div>
    </Fenetre>
  )
}

function absence(devis: ImportDevisProps['devis'], enErreur: boolean, isPt: boolean): string {
  if (!devis) return isPt ? 'A carregar os orçamentos…' : 'Chargement des devis…'
  if (enErreur) return isPt ? 'Não foi possível carregar os orçamentos. Feche e tente novamente.' : 'Impossible de charger les devis. Fermez puis réessayez.'
  return isPt ? 'Nenhum orçamento com local de intervenção ou morada do cliente.' : "Aucun devis avec un lieu d'intervention ou une adresse de client."
}

function aide(remplace: LieuMeteoDevis | undefined, isPt: boolean): string {
  const base = isPt ? 'O orçamento não é alterado.' : "Le devis n'est pas modifié."
  if (!remplace) return base
  const { numero } = remplace
  return isPt
    ? `${base} Já segue ${LIEUX_METEO_MAX} locais: o mais antigo${numero && ` (${numero})`} será retirado.`
    : `${base} Vous suivez déjà ${LIEUX_METEO_MAX} adresses : la plus ancienne${numero && ` (${numero})`} sera retirée.`
}

function messageDeReussite({ numero, lieu: { source } }: DevisChoix, dejaSuivi: boolean, isPt: boolean): string {
  if (isPt) {
    const morada = `Morada ${numero ? `de ${numero}` : 'do orçamento'} ${dejaSuivi ? 'atualizada' : 'adicionada aos locais seguidos'}`
    return source === 'client' ? `${morada}. Sem local de intervenção no orçamento: é a morada do cliente.` : morada
  }
  const adresse = `Adresse ${numero ? `de ${numero}` : 'du devis'} ${dejaSuivi ? 'mise à jour' : 'ajoutée aux lieux suivis'}`
  return source === 'client' ? `${adresse}. Pas de lieu d'intervention sur ce devis : c'est l'adresse du client.` : adresse
}
