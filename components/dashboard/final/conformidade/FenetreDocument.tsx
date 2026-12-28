import { useState } from 'react'
import { BadgeCheck, CalendarClock, ExternalLink, FileText, Flag, Landmark, ShieldCheck, Umbrella } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { useLocale } from '@/lib/i18n/context'
import { originesSupabase, safeOpen, toSafeUrl } from '@/lib/security/safe-url'
import { COUPER } from '../commun/classes'
import { Statut, Tuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { ABSENT, jourMoisAnnee } from '../commun/formats'
import { verificationEnMots, type Verification } from './lecture'
import { libelleDe, validiteEnMots, type LigneDocument } from './lignes'

interface FenetreDocumentProps {
  ligne: LigneDocument
  /** Lien qui s'ouvre aujourd'hui : celui gardé au dépôt ne vaut que 7 jours. */
  lien?: string
  verification?: Verification
  fermer: () => void
}

/** « Voir » : l'image du document, ou son fichier à ouvrir, puis ce que l'écran en sait. */
export default function FenetreDocument({ ligne, lien, verification, fermer }: Readonly<FenetreDocumentProps>) {
  const isPt = useLocale() === 'pt'
  const { nom, organisme, police, etat, echeance } = ligne
  const renseignements = [
    { libelle: isPt ? 'Entidade' : 'Organisme', valeur: organisme, icone: Landmark, teinte: 'm' },
    { libelle: isPt ? 'Estado' : 'Statut', valeur: libelleDe(etat, isPt), icone: Flag, teinte: 'b' },
    { libelle: isPt ? 'Validade' : 'Validité', valeur: echeance ? jourMoisAnnee(dateDeCle(echeance)) : validiteEnMots(ligne, isPt), icone: CalendarClock, teinte: 'a' },
    ...(police ? [{ libelle: isPt ? 'Seguradora' : 'Assureur', valeur: police, icone: Umbrella, teinte: 't' } as const] : []),
    { libelle: isPt ? 'Verificação' : 'Vérification', valeur: verification && <Verdict verification={verification} isPt={isPt} />, icone: BadgeCheck, teinte: 'g' },
  ] as const
  return (
    <Fenetre icone={ShieldCheck} couleur="m" ecran={isPt ? 'Conformidade' : 'Conformité'} titre={nom} large action={isPt ? 'Fechar' : 'Fermer'} fermer={fermer}>
      <Apercu ligne={ligne} lien={lien} isPt={isPt} />
      <dl className="rc-dl cf-dl jn-dl">
        {renseignements.map(({ libelle, valeur, icone, teinte }) => (
          <div key={libelle}><Tuile icone={icone} teinte={teinte} grande /><dt>{libelle}</dt><dd>{valeur || ABSENT}</dd></div>
        ))}
      </dl>
    </Fenetre>
  )
}

function Verdict({ verification, isPt }: Readonly<{ verification: Verification; isPt: boolean }>) {
  return <Statut ton={verification.verdict === 'verifie' ? 'ok' : 'warn'}>{verificationEnMots(verification, isPt)}</Statut>
}

/** Une image se voit ici. Un PDF s'ouvre à part : la règle de sécurité du site interdit de l'afficher dans la page. */
function Apercu({ ligne: { nom, fichier }, lien, isPt }: Readonly<{ ligne: LigneDocument; lien?: string; isPt: boolean }>) {
  const [illisible, setIllisible] = useState(false)
  const [refuse, setRefuse] = useState(false)
  const permises = { allowedOrigins: originesSupabase() }
  const image = fichier?.image && !illisible ? toSafeUrl(lien, permises)?.toString() : undefined
  const depot = fichier?.deposeLe && `${isPt ? 'Carregado a' : 'Déposé le'} ${jourMoisAnnee(fichier.deposeLe)}`
  return (
    <div className="cf-ph">
      {/* Image privée, à lien signé : le redimensionnement de next/image n'y a pas accès. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {image ? <img className="cf-img" src={image} alt={nom} onError={() => setIllisible(true)} /> : <FileText className="i" aria-hidden="true" />}
      <b style={COUPER}>{fichier?.nom || nom}</b>
      {depot && <small>{depot}</small>}
      <button type="button" className="btn btn-sm" onClick={() => setRefuse(!safeOpen(lien, permises))}>
        {isPt ? 'Abrir o ficheiro' : 'Ouvrir le fichier'}<ExternalLink className="i ext" aria-hidden="true" />
      </button>
      {refuse && <p className="cap" role="alert">{isPt ? 'Não foi possível abrir este ficheiro.' : "Ce fichier n'a pas pu être ouvert."}</p>}
    </div>
  )
}
