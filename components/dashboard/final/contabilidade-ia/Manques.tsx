'use client'

import { RefreshCw } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { LienEcran, type Aller } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { compte, INSECABLE } from '../commun/formats'
import { estManque, phraseDuManque, type Manque } from '../commun/manque'
import type { LigneCompta } from './lignes'
import type { Contabilidade } from './useContabilidade'

/** Une liste absente : sa raison, et de quoi la redemander si elle n'est pas fermée à ce compte. */
export function NonLu({ manque, relire, children }: Readonly<{ manque: Manque; relire: () => void; children?: string }>) {
  const isPt = useLocale() === 'pt'
  return (
    <EtatVide titre={children ?? phraseDuManque(manque, isPt)}>
      {manque !== 'ferme' && <button type="button" className="btn btn-sm" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>}
    </EtatVide>
  )
}

const LISTES: Readonly<Record<keyof Contabilidade['lectures'], readonly [pt: string, fr: string]>> = {
  factures: ['faturas', 'factures'], depenses: ['despesas', 'dépenses'], fiches: ['fichas das obras', 'fiches des chantiers'],
  charges: ['encargos fixos', 'charges fixes'], reglages: ['perfil fiscal', 'profil fiscal'],
}

/** « Non chargé : factures, dépenses. » ; rien si tout ce que ce compte reçoit est arrivé. */
export function listesNonLues(lectures: Contabilidade['lectures'], isPt: boolean): string | undefined {
  const noms = (Object.keys(LISTES) as (keyof typeof LISTES)[]).filter((cle) => lectures[cle] === 'non lue').map((cle) => LISTES[cle][isPt ? 0 : 1])
  if (noms.length === 0) return undefined
  return `${isPt ? 'Não carregado' : 'Non chargé'}${isPt ? '' : INSECABLE}: ${noms.join(', ')}.`
}

/** Ce que les totaux ne comptent pas, sous le tableau des chantiers. */
export function Reserves({ donnees, lignes, aller }: Readonly<{ donnees: Contabilidade; lignes: readonly LigneCompta[]; aller: Aller }>) {
  const isPt = useLocale() === 'pt'
  const { aRattacher } = donnees
  const sansFacturation = lignes.filter(({ facture }) => facture === null).length
  const phrases = [
    donnees.chantiersCoupes && (isPt ? 'Só as primeiras 100 obras foram carregadas: os totais não são calculados.' : 'Seuls les 100 premiers chantiers sont chargés : les totaux ne sont pas calculés.'),
    !donnees.depensesConnues && (isPt
      ? 'Despesas não carregadas por completo: custos, lucro e margem não são calculados.'
      : 'Dépenses non chargées en entier : coûts, bénéfice et marge ne sont pas calculés.'),
    !estManque(donnees.totaux) && sansFacturation > 0 && (isPt
      ? `${compte(sansFacturation, 'obra em curso sem datas nem fatura, fora', 'obras em curso sem datas nem fatura, fora', isPt)} dos totais: indique as datas na ficha.`
      : `${compte(sansFacturation, 'chantier en cours sans dates ni facture, hors', 'chantiers en cours sans dates ni facture, hors', isPt)} des totaux : indiquez les dates sur la fiche.`),
  ]
  return (
    <>
      {phrases.map((phrase) => phrase && <p key={phrase} className="cap">{phrase}</p>)}
      {aRattacher > 0 && (
        <p className="cap">
          {isPt ? 'Não contadas: ' : `Non comptées${INSECABLE}: `}
          <LienEcran vers="factures" aller={aller}>
            {isPt ? compte(aRattacher, 'fatura por associar a uma obra', 'faturas por associar a uma obra', isPt) : compte(aRattacher, 'facture à rattacher à un chantier', 'factures à rattacher à un chantier', isPt)}
          </LienEcran>
        </p>
      )}
    </>
  )
}
