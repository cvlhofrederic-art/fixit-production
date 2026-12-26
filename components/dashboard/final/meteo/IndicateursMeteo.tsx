'use client'

import { CircleCheck, OctagonAlert, TriangleAlert } from 'lucide-react'
import type { TypeMotifAlerte } from '@/lib/btp/alerte-meteo'
import { alertesDe, compterLesAlertes } from '@/lib/btp/meteo-obras'
import { useLocale } from '@/lib/i18n/context'
import { ABSENT, compte, nomCourt, POINT } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres, type TonIndicateur } from '../commun/Indicateurs'
import { indicateurAbsent, type Manque } from '../commun/manque'
import type { Teinte } from '../commun/MiniGraphique'
import { ALERTES, AUCUNE_ALERTE, type Suivi } from './alertes'
import { Flocon } from './flocon'

interface IndicateursMeteoProps {
  /** Chantiers suivis, dans l'ordre des cartes ; un lieu de devis n'est jamais compté. */
  chantiers: readonly Suivi[]
  liste: true | Manque
}

interface Compte { nombre: number; ton: TonIndicateur; couleur: Teinte; legende: string; concerne: (alertes: readonly TypeMotifAlerte[]) => boolean }

/** Combien de chantiers sont tranquilles, en alerte, sous le vent ou sous le gel dans les cinq jours. */
export function IndicateursMeteo({ chantiers, liste }: Readonly<IndicateursMeteoProps>) {
  const isPt = useLocale() === 'pt'
  const { ok, avertissements, vent, gel, sansPrevisions } = compterLesAlertes(chantiers.map(({ jours }) => jours))
  const chiffres = ({ nombre, ton, couleur, legende, concerne }: Compte): Chiffres => {
    if (liste !== true) return indicateurAbsent(liste, isPt)
    if (chantiers.length === 0) return { valeur: 0, ton: 'n', legende }
    if (sansPrevisions === chantiers.length) {
      const enCours = chantiers.some(({ raison }) => !raison)
      return enCours ? { valeur: ABSENT, absent: true, legende: isPt ? 'A carregar…' : 'Chargement…' } : indicateurAbsent('non lue', isPt)
    }
    return {
      // Un zéro ne rassure pas quand il manque des prévisions.
      valeur: nombre, ton: nombre === 0 && sansPrevisions > 0 ? 'n' : ton, legende,
      graphique: {
        type: 'pastilles', ton: couleur,
        elements: chantiers.map((suivi) => ({ couleur: suivi.jours && concerne(alertesDe(suivi.jours)) ? couleur : 'n', bulle: <Bulle suivi={suivi} isPt={isPt} /> })),
      },
    }
  }
  const manquants = `${compte(sansPrevisions, isPt ? 'obra' : 'chantier', isPt ? 'obras' : 'chantiers', isPt)} ${isPt ? 'sem previsões' : 'sans prévisions'}`
  const tranquilles = isPt ? 'Sem alertas nos 5 dias' : 'Aucune alerte sur les 5 jours'
  return (
    <RangeeIndicateurs libelle={isPt ? 'Meteorologia em números' : 'La météo en chiffres'}>
      <Indicateur
        icone={CircleCheck} libelle={isPt ? 'Obras OK' : 'Chantiers OK'}
        {...chiffres({ nombre: ok, ton: 'ok', couleur: 'g', legende: sansPrevisions > 0 ? manquants : tranquilles, concerne: (alertes) => alertes.length === 0 })}
      />
      <Indicateur
        icone={TriangleAlert} libelle={isPt ? 'Avisos' : 'Avertissements'}
        {...chiffres({
          nombre: avertissements, ton: avertissements > 0 ? 'warn' : 'ok', couleur: 'a', concerne: (alertes) => alertes.length > 0,
          legende: isPt ? 'Obras com pelo menos um alerta' : 'Chantiers avec au moins une alerte',
        })}
      />
      <Indicateur
        icone={OctagonAlert} libelle={isPt ? 'Alerta vermelho' : 'Alerte rouge'}
        {...chiffres({
          nombre: vent, ton: vent > 0 ? 'bad' : 'ok', couleur: 'r', concerne: (alertes) => alertes.includes('vent'),
          legende: isPt ? 'Vento acima de 60 km/h' : 'Vent au-dessus de 60 km/h',
        })}
      />
      <Indicateur
        icone={Flocon} libelle={isPt ? 'Dia de gelo previsto' : 'Jour de gel prévu'}
        {...chiffres({
          nombre: gel, ton: 'info', couleur: 'b', concerne: (alertes) => alertes.includes('gel'),
          legende: isPt ? 'Obras com temperatura abaixo de 0 °C' : 'Chantiers avec température sous 0 °C',
        })}
      />
    </RangeeIndicateurs>
  )
}

/** « CH-001 · Pluie » ; sans numéro, le nom du chantier. */
function Bulle({ suivi: { lieu, jours, raison }, isPt }: Readonly<{ suivi: Suivi; isPt: boolean }>) {
  return <><b>{lieu.numero ?? nomCourt(lieu.titre)}</b>{POINT}{etatEnMots(jours, raison, isPt)}</>
}

function etatEnMots(jours: Suivi['jours'], raison: Suivi['raison'], isPt: boolean): string {
  const langue = isPt ? 'pt' : 'fr'
  if (jours) return alertesDe(jours).map((type) => ALERTES[type][langue]).join(', ') || AUCUNE_ALERTE[langue]
  if (raison) return isPt ? 'Previsões indisponíveis' : 'Prévisions indisponibles'
  return isPt ? 'A carregar…' : 'Chargement…'
}
