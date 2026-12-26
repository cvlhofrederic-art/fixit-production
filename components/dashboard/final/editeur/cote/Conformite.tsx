import { Check, ShieldCheck, X } from 'lucide-react'
import { Statut } from '../../commun/Etiquettes'
import { COULEURS } from '../../commun/traces'
import { useCadre } from '../cadre'
import { mot, pointsManquants } from '../chiffres'
import { pointsDeConformite } from '../etats'
import { Carte } from './Carte'

/** Le texte garde l'allure de la liste : le bouton n'ajoute que le clic et le clavier. */
const COMME_UN_TEXTE = { font: 'inherit', color: 'inherit', background: 'none', border: 0, padding: 0, textAlign: 'left', textDecoration: 'inherit', cursor: 'pointer' } as const

/** Points contrôlés dans les champs du document ; un point manquant mène à sa section. */
export function Conformite() {
  const { ed, lecture, allerA } = useCadre()
  const isPt = ed.locale === 'pt'
  const points = pointsDeConformite(ed, isPt)
  const bons = points.filter(({ ok }) => ok).length
  const complet = bons === points.length
  return (
    <Carte icone={ShieldCheck} titre={isPt ? 'CONFORMIDADE LEGAL' : 'CONFORMITÉ LÉGALE'}>
      <div className="cf-p">
        <b>{bons}<small>/{points.length}</small></b>
        <span className="cf-b"><i style={{ width: `${(bons / points.length) * 100}%`, background: COULEURS[complet ? 'g' : 'a'] }} /></span>
        <Statut ton={complet ? 'ok' : 'warn'}>{complet ? mot(isPt, 'Pronta', 'Prêt') : pointsManquants(points.length - bons, isPt)}</Statut>
      </div>
      <ul id="oc-conf" className={lecture ? 'oc-conf' : 'oc-conf ir'}>
        {points.map(({ libelle, ok, section }) => (
          <li key={libelle} className={ok ? 'ok' : 'bad'} style={lecture ? { cursor: 'default', textDecoration: 'none' } : undefined}>
            <b>{ok ? <Check className="i" aria-hidden="true" /> : <X className="i" aria-hidden="true" />}</b>
            {ok || lecture ? libelle : <button type="button" style={COMME_UN_TEXTE} onClick={() => allerA(section)}>{libelle}</button>}
            <span className="ax-sr">{ok ? mot(isPt, ': em ordem', ' : en règle') : mot(isPt, ': em falta', ' : manquant')}</span>
          </li>
        ))}
      </ul>
    </Carte>
  )
}
