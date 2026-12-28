'use client'

import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { COUPER } from '../commun/classes'
import { LienEcran, type Aller } from '../commun/EcranFinal'
import { Statut } from '../commun/Etiquettes'
import { ABSENT, euros } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import { natureEnMots } from '../commun/natures'
import { ZoneQuiDefile } from '../commun/ZoneQuiDefile'
import { dansLEtape, estARelancer, ETAPES, totalDe, type Affaire, type Etape, type Famille } from './lignes'

interface ColonnesProps {
  /** Affaires de chaque famille de documents, ou pourquoi elles manquent. */
  affaires: Readonly<Record<Famille, readonly Affaire[] | Manque>>
  aller: Aller
}

/** Une colonne par étape, de la gauche vers la droite ; trop larges pour l'écran, elles défilent. */
export function Colonnes({ affaires, aller }: Readonly<ColonnesProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <ZoneQuiDefile classe="kb pp-kb" libelle={isPt ? 'Etapas do pipeline' : 'Étapes du pipeline'}>
      {ETAPES.map((etape) => {
        const deLaFamille = affaires[etape.famille]
        return <Colonne key={etape.id} etape={etape} affaires={estManque(deLaFamille) ? deLaFamille : dansLEtape(deLaFamille, etape.id)} aller={aller} />
      })}
    </ZoneQuiDefile>
  )
}

function Colonne({ etape, affaires, aller }: Readonly<{ etape: Etape; affaires: readonly Affaire[] | Manque; aller: Aller }>) {
  const isPt = useLocale() === 'pt'
  const nom = isPt ? etape.pt : etape.fr
  const manque = estManque(affaires)
  const horsTaxes = isPt ? 's/ IVA' : 'HT'
  const vide = isPt ? 'Sem negócios' : 'Aucune affaire'
  const phrase = manque ? phraseDuManque(affaires, isPt) : vide
  return (
    <section className="kcol pp-col" aria-label={nom}>
      {/* aria-level : sous le titre de l'écran, il n'y a pas de titre intermédiaire. */}
      <h3 aria-level={2}><span className={`pp-n ${etape.ton}`}>{nom}</span><span className="kcount">{manque ? ABSENT : affaires.length}</span></h3>
      <p className="pp-tot">{manque ? ABSENT : `${euros(totalDe(affaires))} ${horsTaxes}`}</p>
      {manque || affaires.length === 0
        ? <p className="vazio">{phrase}</p>
        : affaires.map((affaire) => <Carte key={affaire.cle} affaire={affaire} ecran={etape.famille} aller={aller} />)}
    </section>
  )
}

/** « 17 400 € » : au-delà, l'étiquette « À relancer » sortirait de la carte ; elle passe alors sous le montant. */
const MONTANT_COURT = 8

/** Une affaire ; elle ouvre l'écran où se trouve son document. Son étape vient du statut : la carte ne se déplace pas. */
function Carte({ affaire, ecran, aller }: Readonly<{ affaire: Affaire; ecran: Famille; aller: Aller }>) {
  const isPt = useLocale() === 'pt'
  const { client, nature, objet } = affaire
  // « Acompte · Peinture intérieure » : une facture dit d'abord ce qu'elle règle.
  const travaux = [nature && natureEnMots(nature, isPt), objet].filter(Boolean).join(' · ') || ABSENT
  const montant = euros(affaire.montant)
  return (
    <LienEcran className="kcard pp-c" vers={ecran} aller={aller} draggable={false}>
      <span className="pp-cl"><Avatar className="mg-av" nom={client} /><b style={COUPER}>{client}</b></span>
      <span className="pp-o" style={COUPER}>{travaux}</span>
      <span className="pp-ft" style={montant.length > MONTANT_COURT ? { flexWrap: 'wrap' } : undefined}><em>{montant}</em>{estARelancer(affaire) && <Statut ton="warn">{isPt ? 'A relançar' : 'À relancer'}</Statut>}</span>
    </LienEcran>
  )
}
