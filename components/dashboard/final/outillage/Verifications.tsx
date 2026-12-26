import { ClipboardCheck } from 'lucide-react'
import type { VerificationOutillage } from '@/hooks/dashboard/useVerificationOutillage'
import type { ChantierOutillage, ContexteOutillage, OutilEcran, VerificationEcran } from '@/lib/btp/outillage-regles'
import { classes } from '../commun/classes'
import { Role, Statut, Tuile } from '../commun/Etiquettes'
import { INSECABLE } from '../commun/formats'
import { metierDe } from '../commun/metiers'
import {
  aUnProbleme, bilanDe, derniereVerificationDe, enElements, enOutils, etatAffiche, jourDeLaVerification, messageDuRefus, ouAbsent, precisions, titreDuChantier,
} from './lignes'
import type { Personnel } from '../commun/usePersonnel'

interface VerificationsProps {
  contexte: ContexteOutillage
  verification: VerificationOutillage
  numeros: ReadonlyMap<string, string>
  chefDe: Personnel['chefDe']
  verifier: (chantierId: string) => void
  isPt: boolean
}

/** Onglet « Vérification du vendredi » : une carte par chantier en cours, tous pour la gestion, les siens pour un responsable. */
export default function Verifications({ contexte, verification, numeros, chefDe, verifier, isPt }: Readonly<VerificationsProps>) {
  const { ficheEnDefaut, outilsDuChantier } = verification
  if (ficheEnDefaut) return <div className="card"><p className="vazio" role="status">{messageDuRefus(ficheEnDefaut, isPt)}</p></div>
  if (contexte.chantiers.length === 0) return <div className="card"><p className="vazio">{sansChantier(contexte.gestion, isPt)}</p></div>
  return (
    <div className="fv-g">
      {contexte.chantiers.map((chantier) => (
        <CarteDuChantier
          key={chantier.id} chantier={chantier} outils={outilsDuChantier(chantier.id)} vendredi={contexte.vendredi} numero={numeros.get(chantier.id)}
          chef={chefDe(chantier.id)} derniere={derniereVerificationDe(chantier.id, contexte)} verifier={() => verifier(chantier.id)} isPt={isPt}
        />
      ))}
    </div>
  )
}

function sansChantier(gestion: boolean, isPt: boolean): string {
  if (gestion) return isPt ? 'Nenhuma obra em curso.' : 'Aucun chantier en cours.'
  return isPt
    ? 'Não lhe está atribuída nenhuma obra em curso. Se pensa que é um erro, avise o seu responsável.'
    : "Aucun chantier en cours ne vous est affecté. Si vous pensez que c'est une erreur, prévenez votre responsable."
}

interface CarteProps {
  chantier: ChantierOutillage
  outils: readonly OutilEcran[]
  vendredi: string
  numero?: string
  chef?: string
  derniere?: VerificationEcran
  verifier: () => void
  isPt: boolean
}

function CarteDuChantier({ chantier, outils, vendredi, numero, chef, derniere, verifier, isPt }: Readonly<CarteProps>) {
  const { ton, texte } = etatAffiche(chantier.etat, vendredi, isPt)
  const titre = titreDuChantier(chantier.titre, isPt)
  // Un véhicule sur place se vérifie aussi : le mot « outils » serait alors faux.
  const combien = outils.some(({ type }) => type === 'vehicule') ? enElements(outils.length, isPt) : enOutils(outils.length, isPt)
  const faite = chantier.etat === 'faite'
  const verifierMaintenant = isPt ? 'Verificar agora' : 'Vérifier maintenant'
  const verifierDeNouveau = isPt ? 'Verificar de novo' : 'Vérifier de nouveau'
  const geste = faite ? verifierDeNouveau : verifierMaintenant
  return (
    <article className="card fv-c">
      <div className="fv-h">
        <Tuile {...metierDe(titre)} />
        {numero && <b className="ref">{numero}</b>}
        <Statut ton={ton}>{texte}</Statut>
      </div>
      <h3>{titre}</h3>
      <p className="cap fv-cap">
        <span>{combien} {isPt ? 'na obra' : 'sur le chantier'}</span>
        {chef && <Role type="chef_chantier">{chef}</Role>}
      </p>
      <Resultat derniere={derniere} isPt={isPt} />
      <button type="button" className={faite ? 'btn' : 'btn btn-y'} aria-label={`${geste} ${numero ?? titre}`} onClick={verifier}>
        <ClipboardCheck className="i" aria-hidden="true" />{geste}
      </button>
    </article>
  )
}

function Resultat({ derniere, isPt }: Readonly<{ derniere?: VerificationEcran; isPt: boolean }>) {
  if (!derniere) return <p className="fv-res nada">{isPt ? 'Ainda sem verificação' : 'Pas encore vérifié'}</p>
  const par = isPt ? `Verificada por ${ouAbsent(derniere.par)}:` : `Vérifié par ${ouAbsent(derniere.par)}${INSECABLE}:`
  return (
    <p className={classes('fv-res', aUnProbleme(derniere) && 'mau')}>
      {par} {bilanDe(derniere, isPt)}
      <small>{precisions([jourDeLaVerification(derniere.le, isPt), derniere.observations])}</small>
    </p>
  )
}
