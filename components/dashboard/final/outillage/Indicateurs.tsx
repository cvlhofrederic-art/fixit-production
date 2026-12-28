import { ClipboardCheck, Hammer, Truck, Wrench } from 'lucide-react'
import type { VerificationOutillage } from '@/hooks/dashboard/useVerificationOutillage'
import { dateDeCle } from '@/lib/agenda/dates'
import { responsableDe } from '@/lib/btp/outillage-ecran'
import type { ChantierOutillage, ContexteOutillage, EtatVerification } from '@/lib/btp/outillage-regles'
import type { ContenuBulle, FicheBulle } from '../commun/Bulle'
import { accorder, compte, compteInsecable, INSECABLE, jourMois, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { indicateurAbsent } from '../commun/manque'
import {
  aReparer, etatAffiche, lieuDeLOutil, nomDeLEtat, precisions, quantiteTotale, repartitionParLieu, titreDuChantier, vendrediCourt, type Lieux,
} from './lignes'

/** Bulle d'un chantier ; absente si ce compte ne le lit pas. */
export type FicheDe = (chantierId: string) => FicheBulle | undefined

interface IndicateursProps {
  lieux: Lieux
  verification: VerificationOutillage
  numeros: ReadonlyMap<string, string>
  ficheDe: FicheDe
}

/** Vérifications de la semaine pour tous ; l'inventaire, seul le compte qui le tient le reçoit. */
export default function Indicateurs({ lieux, verification, numeros, ficheDe }: Readonly<IndicateursProps>) {
  const { contexte, isPt } = lieux
  const fiches = contexte.chantiers.map(({ id }) => ficheDe(id))
  const ficheDuRang = (rang: number): ContenuBulle | undefined => {
    const fiche = fiches[rang]
    return fiche && { fiches: [fiche] }
  }
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur
        icone={ClipboardCheck} libelle={isPt ? 'Obras verificadas' : 'Chantiers vérifiés'} fiches={fiches.filter((fiche) => fiche !== undefined)} contenuDe={ficheDuRang}
        {...chantiersVerifies(contexte, verification, numeros, isPt, (rang) => fiches[rang] !== undefined)}
      />
      {contexte.gestion && (
        <>
          <Indicateur icone={Hammer} libelle={isPt ? 'Ferramentas' : 'Outils'} {...outilsParLieu(contexte, isPt)} />
          <Indicateur icone={Truck} ton="ok" libelle={isPt ? 'Viaturas' : 'Véhicules'} {...vehicules(contexte, isPt)} />
          <Indicateur icone={Wrench} libelle={isPt ? 'A reparar' : 'À réparer'} {...reparations(lieux)} />
        </>
      )}
    </RangeeIndicateurs>
  )
}

/** Infobulle : « CH-001 · Vérifiée ». */
const bulleDe = (nom: string, valeur: string) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>

const COULEURS_DES_ETATS: Readonly<Record<EtatVerification, string>> = { faite: 'g', a_faire: 'a', en_retard: 'r', prochaine: 'b', sans_outils: 'n' }

export function chantiersVerifies(
  { chantiers, vendredi }: ContexteOutillage, { faites, manquantsSemaine, ficheEnDefaut }: VerificationOutillage, numeros: ReadonlyMap<string, string>, isPt: boolean,
  sOuvre: (rang: number) => boolean = () => false,
): Chiffres {
  // Compte sans fiche employé : le serveur ne lui rend aucun chantier, « 0/0 » serait faux.
  if (ficheEnDefaut) return indicateurAbsent('ferme', isPt)
  const pastille = ({ id, titre, etat }: ChantierOutillage, rang: number) => {
    const nom = numeros.get(id) ?? titreDuChantier(titre, isPt)
    const { texte } = etatAffiche(etat, vendredi, isPt)
    return { couleur: COULEURS_DES_ETATS[etat], bulle: bulleDe(nom, texte), ouvre: sOuvre(rang) ? `${nom} · ${texte}` : undefined }
  }
  const jour = jourMois(dateDeCle(vendredi))
  return {
    ton: chantiers.length > 0 && faites.length === chantiers.length ? 'ok' : 'info',
    valeur: faites.length, complement: <small className="kpi-de">{`/${chantiers.length}`}</small>,
    legende: precisions([
      isPt ? `semana de sexta-feira ${jour}` : `semaine du vendredi ${jour}`,
      manquantsSemaine > 0 && (isPt ? `${manquantsSemaine} em falta` : compte(manquantsSemaine, 'manquant', 'manquants', isPt)),
    ]),
    graphique: { type: 'pastilles', elements: chantiers.map((chantier, rang) => pastille(chantier, rang)) },
  }
}

const LIEUX_DES_OUTILS = {
  chantier: { couleur: 'yx', pt: 'Nas obras', fr: 'Sur les chantiers' },
  depot: { couleur: 'mx', pt: 'No armazém', fr: "À l'entrepôt" },
  viatura: { couleur: 'bx', pt: 'Nas viaturas', fr: 'Dans les véhicules' },
  point: { couleur: 'vx', pt: 'Nos pontos de obra', fr: 'Aux points de chantier' },
} as const

export function outilsParLieu({ outils: elements }: ContexteOutillage, isPt: boolean): Chiffres {
  const outils = elements.filter(({ type }) => type === 'outil')
  const enUnites = (n: number) => compteInsecable(n, isPt ? 'unidade' : 'unité', isPt ? 'unidades' : 'unités', isPt)
  return {
    valeur: outils.length, legende: enUnites(quantiteTotale(outils)),
    graphique: {
      type: 'parts',
      elements: [...repartitionParLieu(outils)].filter(([, unites]) => unites > 0).map(([type, unites]) => {
        const { couleur, pt, fr } = LIEUX_DES_OUTILS[type]
        return { valeur: unites, couleur, bulle: bulleDe(isPt ? pt : fr, enUnites(unites)) }
      }),
    },
  }
}

export function vehicules(contexte: ContexteOutillage, isPt: boolean): Chiffres {
  const viaturas = contexte.outils.filter(({ type }) => type === 'vehicule')
  const pannes = new Set(aReparer(contexte).map(({ element }) => element.id))
  const enPanne = viaturas.filter(({ id }) => pannes.has(id)).length
  let legende = isPt ? 'todas operacionais' : 'tous opérationnels'
  if (viaturas.length === 0) legende = isPt ? 'nenhuma viatura' : 'aucun véhicule'
  else if (enPanne > 0) legende = isPt ? `${enPanne} ${accorder(enPanne, 'avariada', 'avariadas', isPt)}` : `${enPanne} en panne`
  return {
    valeur: viaturas.length, legende,
    graphique: {
      type: 'pastilles',
      elements: viaturas.map((viatura) => {
        const responsable = responsableDe(viatura, contexte, isPt)
        const [couleur, etat] = pannes.has(viatura.id) ? ['r', 'en_panne' as const] : ['g', 'ok' as const]
        const nomme = responsable && responsable !== 'inactif' ? responsable.nom : nomDeLEtat(etat, isPt)
        return { couleur, bulle: bulleDe(viatura.nom, nomme) }
      }),
    },
  }
}

/** Ce qui est en panne, d'après la fiche ou la dernière vérification ; l'infobulle dit où, et depuis quel vendredi. */
export function reparations(lieux: Lieux): Chiffres {
  const { contexte, isPt } = lieux
  const enPanne = aReparer(contexte)
  if (enPanne.length === 0) {
    return {
      ton: 'ok', valeur: 0, legende: isPt ? 'nenhuma avaria' : 'aucune panne',
      graphique: { type: 'graduations', pourcentage: 100, couleur: 'g', bulle: isPt ? 'tudo operacional' : 'tout est opérationnel' },
    }
  }
  return {
    ton: 'bad', valeur: enPanne.length, legende: enPanne[0].element.nom,
    graphique: {
      type: 'pastilles',
      elements: enPanne.map(({ element, signalee }) => {
        const quand = signalee && `${isPt ? 'assinalada' : 'signalé'}${INSECABLE}${vendrediCourt(signalee, isPt)}`
        return { couleur: 'r', bulle: bulleDe(element.nom, precisions([lieuDeLOutil(element, lieux).nom, quand])) }
      }),
    },
  }
}
