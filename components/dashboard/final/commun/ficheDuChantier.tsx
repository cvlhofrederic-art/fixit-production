import type { ReactNode } from 'react'
import { Eye, Flag, HardHat } from 'lucide-react'
import { libelleStatut } from '@/lib/btp/liste-chantiers'
import { Appeler, VoirSurLaCarte, type FicheBulle } from './Bulle'
import { TONS_DES_STATUTS, type Chantier } from './chantier'
import { Statut, urgenceDe } from './Etiquettes'
import { compteInsecable, INSECABLE, jourCourt, jourMois, jourMoisAnnee, nomCourt } from './formats'

/** Couleur de la bulle, selon l'urgence du chantier. */
const EN_RETARD = '#E5484D'
const BIENTOT = '#E08A00'
const AUCUNE_URGENCE = '#C79B00'

/** « 3 dias úteis », « 3 j ouvrés » ; un chantier qui travaille aussi le week-end compte ses jours de travail. */
export function joursPerdusEnBref({ joursPerdus, joursOuvres }: Pick<Chantier, 'joursPerdus' | 'joursOuvres'>, isPt: boolean): string {
  if (isPt) return joursOuvres ? compteInsecable(joursPerdus, 'dia útil', 'dias úteis', true) : compteInsecable(joursPerdus, 'dia de trabalho', 'dias de trabalho', true)
  return joursOuvres ? compteInsecable(joursPerdus, 'j ouvré', 'j ouvrés', false) : compteInsecable(joursPerdus, 'j de travail', 'j de travail', false)
}

function delaiDeLaBulle(chantier: Chantier, isPt: boolean): string {
  const { enRetard, joursRestants: jours } = chantier
  if (enRetard) return `${joursPerdusEnBref(chantier, isPt)} ${isPt ? 'de atraso' : 'de retard'}`
  if (jours < 0) return isPt ? 'Prazo terminado' : 'Délai dépassé'
  if (jours === 0) return isPt ? 'Termina hoje' : "Finit aujourd'hui"
  if (jours === 1) return isPt ? 'Termina amanhã' : 'Finit demain'
  return isPt ? `Faltam ${jours} dias` : `Encore ${jours}${INSECABLE}jours`
}

/** Le délai tant qu'il court ; une fois le chantier fini ou annulé, son statut. */
function delaiOuStatut(chantier: Chantier, isPt: boolean): ReactNode {
  const { actif, statut, fin, joursRestants, enRetard } = chantier
  if (!actif) return <Statut ton={TONS_DES_STATUTS[statut]}>{libelleStatut(statut, isPt)}</Statut>
  return fin && <span className="due"><b className={`dz-${urgenceDe(joursRestants, enRetard)}`}>{delaiDeLaBulle(chantier, isPt)}</b></span>
}

function couleurDe({ enRetard, actif, fin, joursRestants }: Chantier): string {
  if (enRetard) return EN_RETARD
  return actif && fin && urgenceDe(joursRestants, false) === 'soon' ? BIENTOT : AUCUNE_URGENCE
}

function periodeDe({ debut, fin }: Chantier, isPt: boolean): string | undefined {
  if (!debut || !fin) return undefined
  return `${jourMois(debut)} ${isPt ? 'a' : 'au'} ${jourMoisAnnee(fin)}`
}

/** Le client et l'adresse, avec de quoi appeler et se rendre sur place. */
function coordonneesDe({ client, telephone, adresse }: Chantier, isPt: boolean): FicheBulle['lignes'] {
  return [
    { libelle: isPt ? 'Cliente' : 'Client', valeur: client },
    { libelle: isPt ? 'Telefone' : 'Téléphone', valeur: telephone, action: telephone && <Appeler numero={telephone} /> },
    {
      libelle: isPt ? 'Morada da obra' : 'Adresse du chantier', valeur: adresse,
      // Une ville seule ne mène pas au chantier.
      action: /\d/.test(adresse) && <VoirSurLaCarte adresse={adresse} />,
    },
  ]
}

interface OptionsFiche {
  isPt: boolean
  /** Ce que montre l'écran à cet endroit : le début ou la fin du chantier (par défaut). */
  moment?: 'debut' | 'fin'
  /** Montre le chantier dans la liste ; absent si ce compte n'ouvre pas Chantiers. */
  voir?: (id: string) => void
}

/** Bulle d'un chantier, la même sur tous les écrans : ce que ce compte ne reçoit pas (client, numéro) n'y a pas de ligne. */
export function ficheDuChantier(chantier: Chantier, { isPt, moment = 'fin', voir }: OptionsFiche): FicheBulle {
  const { id, numero, titre, statut, chef, equipe, travaux, avancement } = chantier
  const date = moment === 'debut' ? chantier.debut : chantier.fin
  const nomDuMoment = moment === 'debut' ? ['Início', 'Début'] : ['Fim', 'Fin']
  return {
    cle: id, icone: moment === 'debut' ? HardHat : Flag, couleur: couleurDe(chantier), titre: nomCourt(titre),
    detail: <>{numero && <b className="ref">{numero}</b>}<span>{libelleStatut(statut, isPt)}</span></>,
    quand: date && (
      <>
        <b>{nomDuMoment[isPt ? 0 : 1]}</b><span>{`${jourCourt(date, isPt)}${INSECABLE}${jourMoisAnnee(date)}`}</span>
        {delaiOuStatut(chantier, isPt)}
      </>
    ),
    lignes: coordonneesDe(chantier, isPt),
    avancement: statut === 'En cours' || statut === 'Terminé' ? avancement ?? undefined : undefined,
    informations: [
      { libelle: isPt ? 'Encarregado' : "Chef d'équipe", valeur: chef === null ? aAttribuer(isPt) : chef },
      { libelle: isPt ? 'Equipa' : 'Équipe', valeur: equipe },
      { libelle: isPt ? 'Período' : 'Période', valeur: periodeDe(chantier, isPt) },
      { libelle: isPt ? 'Trabalhos' : 'Travaux', valeur: travaux },
    ],
    actions: voir && (
      <button type="button" className="btn" onClick={() => voir(id)}><Eye className="i" aria-hidden="true" />{isPt ? 'Ver a obra' : 'Voir le chantier'}</button>
    ),
  }
}

const aAttribuer = (isPt: boolean): string => (isPt ? 'Por atribuir' : 'À attribuer')
