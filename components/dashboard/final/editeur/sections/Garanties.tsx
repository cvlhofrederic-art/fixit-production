'use client'

import { MentionsLegalesBtp, texteDesGaranties } from '@/components/devis/MentionsLegalesBtp'
import { useLocale } from '@/lib/i18n/context'
import { COUPER } from '../../commun/classes'
import { useCadre } from '../cadre'
import { Section } from '../Section'
import { ZoneDeTexte } from './lignes/ZoneDeTexte'

/** Une section repliée se résume en une ligne, comme dans la maquette. */
const LONGUEUR_DU_RESUME = 62
export const enUneLigne = (texte: string): string => (
  texte.length > LONGUEUR_DU_RESUME ? `${texte.slice(0, LONGUEUR_DU_RESUME - 1).trimEnd()}…` : texte
)

/** Garanties légales et mentions automatiques : des textes de loi, que le logiciel écrit et que personne ne corrige. */
export function Garanties() {
  const isPt = useLocale() === 'pt'
  const { ed, artisan } = useCadre()
  const garanties = texteDesGaranties({ artisan, langueDoc: ed.langueDoc, clientType: ed.clientType })
  const titre = isPt ? 'GARANTIAS LEGAIS' : 'GARANTIES LÉGALES'
  const clientPt = ed.clientType === 'particulier' ? 'cliente particular' : 'cliente profissional'
  const clientFr = ed.clientType === 'particulier' ? 'client particulier' : 'client professionnel'
  return (
    <Section cle="garanties" titre={titre} resume={<span lang={ed.langueDoc}>{enUneLigne(garanties)}</span>}>
      <ZoneDeTexte value={garanties} readOnly rows={2} lang={ed.langueDoc} aria-label={isPt ? 'Garantias legais' : 'Garanties légales'} />
      <p className="cap">
        {isPt ? `Menção automática no PDF, para um ${clientPt}.` : `Mention automatique sur le PDF, pour un ${clientFr}.`}
      </p>
      <h3 className="oc-h3">{isPt ? 'Menções legais automáticas' : 'Mentions légales automatiques'}</h3>
      <p className="cap" lang={ed.langueDoc} style={COUPER}><MentionsLegalesBtp ed={ed} artisan={artisan} /></p>
    </Section>
  )
}
