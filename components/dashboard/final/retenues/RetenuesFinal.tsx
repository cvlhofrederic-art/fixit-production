'use client'

import { useMemo, useState } from 'react'
import { CalendarClock, CircleCheck, Hourglass, Lock, Plus } from 'lucide-react'
import { useRetenues } from '@/hooks/dashboard/useRetenues'
import { dateDeCle } from '@/lib/agenda/dates'
import { jourLocal } from '@/lib/btp/accueil'
import { somme } from '@/lib/btp/painel'
import { retenuesParLiberation, type Retenue } from '@/lib/btp/retenues'
import { useLocale } from '@/lib/i18n/context'
import { CarteAnneau } from '../commun/CarteAnneau'
import { CarteBarres } from '../commun/CarteBarres'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { ABSENT, accorder, compte, euros, jourMoisAnnee, nomCourt, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { donneeOuManque, estManque, indicateurAbsent, type Manque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { useObras } from '../commun/useObras'
import ListeDesRetenues from './ListeDesRetenues'
import { repereDe, STATUTS, type LigneRetenue } from './lignes'
import NouvelleRetenue, { SAISIE_VIDE } from './NouvelleRetenue'

/** Écran Retenues de garantie du design final : l'argent retenu sur chaque chantier, et quand il se libère. */
export default function RetenuesFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const { enLecture: obrasEnLecture, ...chantiers } = useObras({ artisan, droits })
  const { retenues, enLecture, lue, creer, demanderLiberation, liberer } = useRetenues({ userId: artisan.id, authUserId: artisan.user_id })
  const patienceEpuisee = usePatienceEpuisee()
  const [creation, setCreation] = useState(false)
  const [saisie, setSaisie] = useState(SAISIE_VIDE)

  const jour = jourLocal(new Date())
  const { obras, numeros } = chantiers
  const suivies = useMemo(() => {
    const titres = new Map(obras.map(({ id, titre }) => [id, titre]))
    return retenuesParLiberation(retenues, jour).map((retenue): LigneRetenue => {
      const obra = retenue.chantier_id ?? ''
      return { ...retenue, chantier: titres.get(obra) ?? retenue.chantier, numero: numeros.get(obra) }
    })
  }, [retenues, jour, obras, numeros])

  const modifiable = droits.modifie('garanties')
  const lignes = donneeOuManque(modifiable, lue, suivies)
  const pret = patienceEpuisee || !(enLecture || obrasEnLecture)
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Retenções para garantia' : 'Retenues de garantie'}
        sousTitre={isPt ? 'Acompanhamento dos 5% retidos e libertações' : <>Suivi des 5&nbsp;% retenus et des libérations</>}
        rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
        // Une retenue se crée sur un chantier : sans accès aux chantiers, la fenêtre ne pourrait pas aboutir.
        actions={modifiable && droits.ouvre('chantiers') && (
          <button type="button" className="btn btn-y" onClick={() => setCreation(true)}><Plus className="i" aria-hidden="true" />{isPt ? 'Nova retenção' : 'Nouvelle retenue'}</button>
        )}
      />
      {pret ? (
        <>
          <Indicateurs lignes={lignes} isPt={isPt} />
          <ListeDesRetenues retenues={lignes} demanderLiberation={demanderLiberation} liberer={liberer} />
          {!estManque(lignes) && <Graphiques lignes={lignes} isPt={isPt} />}
        </>
      ) : <EnLecture />}
      {creation && <NouvelleRetenue chantiers={chantiers} saisie={saisie} setSaisie={setSaisie} creer={creer} fermer={() => setCreation(false)} />}
    </EcranFinal>
  )
}

const total = (retenues: readonly Retenue[]): number => somme(retenues.map(({ montantRetenu }) => montantRetenu))
const aLiberer = (lignes: readonly LigneRetenue[]) => lignes.filter(({ statut }) => statut !== 'libérée')
const enJours = (jours: number, isPt: boolean): string => compte(jours, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)

/** Infobulle d'une retenue : « Peinture extérieure · 1 234 € ». */
const bulleDe = ({ chantier }: LigneRetenue, valeur: string) => <><b>{nomCourt(chantier)}</b>{POINT}<span>{valeur}</span></>

// ── Indicateurs ──────────────────────────────────────────────────────────────

function Indicateurs({ lignes, isPt }: Readonly<{ lignes: readonly LigneRetenue[] | Manque; isPt: boolean }>) {
  const chiffres = (calculer: (lignes: readonly LigneRetenue[], isPt: boolean) => Chiffres): Chiffres =>
    (estManque(lignes) ? indicateurAbsent(lignes, isPt) : calculer(lignes, isPt))
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Lock} libelle={isPt ? 'Retido' : 'Retenu'} {...chiffres(retenu)} />
      <Indicateur icone={CircleCheck} ton="ok" libelle={isPt ? 'Libertado' : 'Libéré'} {...chiffres(libere)} />
      <Indicateur icone={Hourglass} ton="info" libelle={isPt ? 'Libertação pedida' : 'Libération demandée'} {...chiffres(demande)} />
      <Indicateur icone={CalendarClock} libelle={isPt ? 'Próxima libertação' : 'Prochaine libération'} {...chiffres(prochaine)} />
    </RangeeIndicateurs>
  )
}

/** Ce que les clients gardent encore, libération demandée ou non : l'argent n'est pas rendu. */
function retenu(lignes: readonly LigneRetenue[], isPt: boolean): Chiffres {
  const retenues = aLiberer(lignes).sort((a, b) => b.montantRetenu - a.montantRetenu)
  const montant = total(retenues)
  const chantiers = new Set(retenues.map(({ chantier_id, chantier }) => chantier_id || chantier)).size
  return {
    ton: montant > 0 ? 'warn' : 'ok', valeur: euros(montant),
    legende: `${isPt ? 'em' : 'sur'} ${compte(chantiers, isPt ? 'obra' : 'chantier', isPt ? 'obras' : 'chantiers', isPt)}`,
    graphique: { type: 'parts', elements: retenues.map((retenue) => ({ valeur: retenue.montantRetenu, bulle: bulleDe(retenue, euros(retenue.montantRetenu)) })) },
  }
}

function libere(lignes: readonly LigneRetenue[], isPt: boolean): Chiffres {
  const liberees = lignes.filter(({ statut }) => statut === 'libérée')
  const montant = total(liberees)
  const part = (montant / (total(lignes) || 1)) * 100
  return {
    valeur: euros(montant),
    legende: compte(liberees.length, isPt ? 'retenção libertada' : 'retenue libérée', isPt ? 'retenções libertadas' : 'retenues libérées', isPt),
    graphique: { type: 'graduations', pourcentage: part, couleur: 'g', bulle: <><b>{pourcent(part)}</b> {isPt ? 'das retenções' : 'des retenues'}</> },
  }
}

/** Une pastille par retenue : les demandes d'abord, puis celles qui sont libérées, puis les autres. */
function demande(lignes: readonly LigneRetenue[], isPt: boolean): Chiffres {
  const avecStatut = (cherche: Retenue['statut']) => lignes.filter(({ statut }) => statut === cherche)
  const demandees = avecStatut('mainlevée_demandée')
  const aucune = isPt ? 'nenhum pedido' : 'aucune demande'
  return {
    valeur: demandees.length, legende: demandees.length > 0 ? euros(total(demandees)) : aucune,
    graphique: {
      type: 'pastilles',
      elements: [...demandees, ...avecStatut('libérée'), ...avecStatut('active')].map((retenue) => {
        const { pt, fr, pastille } = STATUTS[retenue.statut]
        return { couleur: pastille, bulle: bulleDe(retenue, isPt ? pt : fr) }
      }),
    },
  }
}

type LigneDatee = LigneRetenue & { joursRestants: number }
/** Retenues à libérer dont la date est connue, la plus proche d'abord. */
const calendrier = (lignes: readonly LigneRetenue[]) => aLiberer(lignes).filter((ligne): ligne is LigneDatee => ligne.joursRestants !== null)

/** Temps qui reste avant la libération ; le jour venu, la retenue est à libérer. */
function delai(jours: number, isPt: boolean): string {
  if (jours > 0) return enJours(jours, isPt)
  return isPt ? 'por libertar' : 'à libérer'
}

function prochaine(lignes: readonly LigneRetenue[], isPt: boolean): Chiffres {
  const attendues = calendrier(lignes)
  if (attendues.length === 0) return { valeur: ABSENT, absent: true }
  const graphique: Chiffres['graphique'] = {
    type: 'barres', valeurs: attendues.map(({ joursRestants }) => Math.max(1, joursRestants)),
    bulle: (i) => bulleDe(attendues[i], delai(attendues[i].joursRestants, isPt)),
  }
  const echues = attendues.filter(({ joursRestants }) => joursRestants <= 0)
  if (echues.length > 0) {
    const mot = isPt ? accorder(echues.length, 'retenção por libertar', 'retenções por libertar', true) : accorder(echues.length, 'retenue à libérer', 'retenues à libérer', false)
    return { ton: 'warn', valeur: isPt ? 'Agora' : 'Maintenant', legende: `${echues.length} ${mot} · ${euros(total(echues))}`, graphique }
  }
  const [{ joursRestants, numero, liberation }] = attendues
  return { valeur: enJours(joursRestants, isPt), legende: <>{numero}{numero && POINT}{jourMoisAnnee(dateDeCle(liberation))}</>, graphique }
}

// ── Calendrier et montant par statut ─────────────────────────────────────────

/** Une libération s'annonce dans ce délai, en jours. */
const BIENTOT = 90

function Graphiques({ lignes, isPt }: Readonly<{ lignes: readonly LigneRetenue[]; isPt: boolean }>) {
  const attendues = calendrier(lignes)
  if (attendues.length === 0) return null
  const bientot = total(attendues.filter(({ joursRestants }) => joursRestants <= BIENTOT))
  const alerte = bientot > 0 && (isPt ? ` · ${euros(bientot)} a libertar nos próximos ${BIENTOT} dias` : ` · ${euros(bientot)} à libérer dans les ${BIENTOT} prochains jours`)
  const parts = Object.entries(STATUTS).map(([cle, { pt, fr, couleur }]) => {
    const valeur = total(lignes.filter(({ statut }) => statut === cle))
    return { cle, libelle: isPt ? pt : fr, texte: euros(valeur), couleur, valeur }
  }).filter(({ valeur }) => valeur > 0)
  return (
    <section className="es-r2 mt2">
      <CarteBarres
        titre={isPt ? 'Calendário das libertações' : 'Calendrier des libérations'} surCent
        sousTitre={`${isPt ? 'Um ano após o fim dos trabalhos' : 'Un an après la fin des travaux'}${alerte || ''}`}
        barres={attendues.map((ligne) => {
          const { id, chantier, joursRestants, montantRetenu, liberation } = ligne
          const { icone, teinte } = metierDe(chantier)
          const repere = repereDe(ligne)
          const dans = isPt ? 'daqui a' : 'dans'
          return {
            cle: id, icone, teinte, libelle: nomCourt(chantier), valeur: Math.max(0, Math.min(100, ((365 - joursRestants) / 365) * 100)),
            precision: <>{repere}{repere && POINT}{joursRestants > 0 && `${dans} `}{delai(joursRestants, isPt)}{POINT}{euros(montantRetenu)}</>,
            texte: jourMoisAnnee(dateDeCle(liberation)),
          }
        })}
      />
      <CarteAnneau titre={isPt ? 'Montante por estado' : 'Montant par statut'} parts={parts} total={euros(total(lignes))} legende={isPt ? 'retidos' : 'retenus au total'} />
    </section>
  )
}
