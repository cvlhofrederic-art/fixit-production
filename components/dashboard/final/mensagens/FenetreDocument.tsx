import { useState } from 'react'
import { CalendarDays, Contact, Euro, FileText, Info, Send } from 'lucide-react'
import { documentsPourPreRemplissage, type DocumentEnregistre } from '@/components/dashboard/messagerie/documents-enregistres'
import { cleDate } from '@/lib/agenda/dates'
import { lireMontantSaisi } from '@/lib/btp/saisie-depense-obra'
import { formaterMontantDocumentPro, libelleDocumentPro, TYPES_DOCUMENT_PRO, type DocumentPro, type TypeDocumentPro } from '@/lib/messagerie-pro'
import { documentMessageProSchema } from '@/lib/validation'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { INSECABLE } from '../commun/formats'

interface FenetreDocumentProps {
  contact: string
  documentsEnregistres: DocumentEnregistre[] | undefined
  /** Rend ce qu'il faut dire si le document n'est pas parti. */
  envoyer: (document: DocumentPro) => Promise<string | undefined>
  fermer: () => void
  isPt: boolean
}

interface Saisie { reference: string; montant: string; description: string; date: string }

/** Ce qui est saisi, repris d'un document enregistré ou refusé. */
function useDocument({ documentsEnregistres, envoyer, isPt }: Readonly<Omit<FenetreDocumentProps, 'contact' | 'fermer'>>) {
  const [type, setType] = useState<TypeDocumentPro>('devis')
  const [saisie, setSaisie] = useState<Saisie>(() => ({ reference: '', montant: '', description: '', date: cleDate(new Date()) }))
  const [repris, setRepris] = useState('')
  const [fautes, setFautes] = useState<ReadonlySet<unknown>>(new Set())
  const [erreur, setErreur] = useState<string>()
  const enregistres = type === 'rapport' ? [] : documentsPourPreRemplissage(documentsEnregistres, type, 'pro_societe')
  const changer = (plus: Partial<Saisie>) => setSaisie((avant) => ({ ...avant, ...plus }))

  const changerType = (valeur: string) => {
    const choisi = TYPES_DOCUMENT_PRO.find((un) => un === valeur)
    if (!choisi) return
    setType(choisi)
    setRepris('')
    setFautes(new Set())
  }
  const reprendre = (cle: string) => {
    setRepris(cle)
    const document = enregistres.find((un) => un.cle === cle)
    if (!document) return
    const { reference, montant_ttc: montant, description, date } = document
    setSaisie((avant) => ({ reference, montant: montant.toFixed(2).replace('.', ','), description: description || avant.description, date: date || avant.date }))
    setFautes(new Set())
  }
  const valider = async () => {
    const { reference, montant, description, date } = saisie
    const lu = documentMessageProSchema.safeParse({ type, reference, description, date, ...(type === 'rapport' ? {} : { montant_ttc: lireMontantSaisi(montant) }) })
    if (!lu.success) {
      setFautes(new Set(lu.error.issues.map(({ path }) => path[0])))
      setErreur(isPt ? 'Preencha os campos a vermelho.' : 'Remplissez les champs en rouge.')
      return
    }
    setFautes(new Set())
    setErreur(await envoyer(lu.data))
  }
  return { type, changerType, saisie, changer, enregistres, repris, reprendre, fautes, erreur, valider }
}

const exempleDeReference = (isPt: boolean): string => `Ex.${isPt ? ': ORC' : INSECABLE + ': DEV'}-${new Date().getFullYear()}-001`

/** Une carte (numéro, montant, date) envoyée au donneur d'ordre ; le PDF, lui, ne part pas. */
export function FenetreDocument({ contact, fermer, isPt, ...entree }: Readonly<FenetreDocumentProps>) {
  const { type, changerType, saisie, changer, enregistres, repris, reprendre, fautes, erreur, valider } = useDocument({ ...entree, isPt })
  const langue = isPt ? 'pt' : 'fr'
  const rapport = isPt ? 'Relatório da intervenção' : "Rapport d'intervention"
  const description = isPt ? 'Descrição' : 'Description'
  return (
    <Fenetre
      ecran={isPt ? 'Mensagens' : 'Messages'} titre={`${isPt ? 'Enviar um documento' : 'Envoyer un document'} · ${contact}`} icone={Send} couleur="b"
      action={isPt ? 'Enviar' : 'Envoyer'} avecAnnuler erreur={erreur} fermer={fermer} valider={valider}
    >
      <div id="dc-box">
        <Champ genre="liste" icone={FileText} couleur="b" libelle={isPt ? 'Tipo de documento' : 'Type de document'} value={type} onChange={(e) => changerType(e.target.value)}>
          {TYPES_DOCUMENT_PRO.map((un) => <option key={un} value={un}>{libelleDocumentPro(un, langue)}</option>)}
        </Champ>
        {enregistres.length > 0 && (
          <Champ genre="liste" icone={FileText} couleur="b" libelle={isPt ? 'Preencher a partir de um documento guardado' : "Remplir à partir d'un document enregistré"} value={repris} onChange={(e) => reprendre(e.target.value)}>
            <option value="">{isPt ? 'Escolher…' : 'Choisir…'}</option>
            {enregistres.map(({ cle, reference, montant_ttc: montant, description: objet }) => (
              <option key={cle} value={cle}>{[reference, formaterMontantDocumentPro(montant, langue), objet].filter(Boolean).join(' · ')}</option>
            ))}
          </Champ>
        )}
        <div className="oc-g2">
          <Champ required icone={Contact} couleur="m" placeholder={exempleDeReference(isPt)} libelle={isPt ? 'Referência' : 'Référence'} maxLength={60} autoComplete="off" enErreur={fautes.has('reference')} value={saisie.reference} onChange={(e) => changer({ reference: e.target.value })} />
          {type !== 'rapport' && (
            <Champ required icone={Euro} couleur="g" libelle={isPt ? 'Montante c/ IVA (€)' : 'Montant TTC (€)'} inputMode="decimal" autoComplete="off" enErreur={fautes.has('montant_ttc')} value={saisie.montant} onChange={(e) => changer({ montant: e.target.value })} />
          )}
        </div>
        <Champ genre="texte" required icone={FileText} couleur="a" libelle={type === 'rapport' ? rapport : description} maxLength={4000} rows={3} enErreur={fautes.has('description')} value={saisie.description} onChange={(e) => changer({ description: e.target.value })} />
        <Champ type="date" required icone={CalendarDays} couleur="b" libelle={isPt ? 'Data' : 'Date'} enErreur={fautes.has('date')} value={saisie.date} onChange={(e) => changer({ date: e.target.value })} />
        <p className="jn-nt">
          <Info className="i" aria-hidden="true" />
          <span>{isPt ? 'O destinatário recebe um cartão com estas informações. O PDF não é anexado.' : "Le destinataire reçoit une carte avec ces informations. Le PDF n'est pas joint."}</span>
        </p>
      </div>
    </Fenetre>
  )
}
