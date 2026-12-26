'use client'

import { Banknote, Euro, Info, Landmark, Layers, Percent, Plus, Timer } from 'lucide-react'
import { DELAIS_PAIEMENT, ESCOMPTES, MODES_PAIEMENT } from '@/lib/btp/editeur-devis'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../../commun/Champ'
import { POINT } from '../../commun/formats'
import { inviteDuChamp, useCadre } from '../cadre'
import { Section } from '../Section'

/** Options d'une liste : les valeurs du logiciel, et celle du document si elle n'en fait pas partie (document importé). */
function Options({ valeurs, actuelle }: Readonly<{ valeurs: readonly string[]; actuelle: string }>) {
  const { tx } = useCadre().ed
  const toutes = actuelle && !valeurs.includes(actuelle) ? [actuelle, ...valeurs] : valeurs
  return toutes.map((valeur) => <option key={valeur} value={valeur}>{tx(valeur)}</option>)
}

/** Conditions de paiement : les cinq mentions que porte le document, et l'IBAN de « Mon profil ». */
export function Paiement() {
  const isPt = useLocale() === 'pt'
  const { ed, lecture } = useCadre()
  const { tx, langueDoc, setPaymentDelay } = ed
  const vide = inviteDuChamp(lecture, isPt)
  const [comptant, trenteJours, finDeMois] = DELAIS_PAIEMENT
  const suggestions = [
    { delai: comptant, nom: isPt ? 'Pronto pagamento' : 'À réception' },
    { delai: trenteJours, nom: isPt ? '30 dias' : '30 jours' },
    { delai: finDeMois, nom: tx(finDeMois) },
  ]
  // Loi du pays de la société, dans la langue de l'écran. Le Portugal n'oblige pas à mentionner un escompte nul.
  const loiDesPenalites = langueDoc === 'pt' ? 'DL n.º 62/2013' : 'art. L. 441-10'
  const escompteObligatoire = isPt ? 'art. L. 441-9: obrigatório mesmo se for nulo' : 'art. L. 441-9 : obligatoire même si nul'

  return (
    <Section cle="paiement" titre={isPt ? 'CONDIÇÕES DE PAGAMENTO' : 'CONDITIONS DE PAIEMENT'}>
      {!lecture && (
        <div className="oc-sug">
          {suggestions.map(({ delai, nom }) => (
            <button key={delai} type="button" className="chip" onClick={() => setPaymentDelay(delai)}><Plus className="i" aria-hidden="true" /><span>{nom}</span></button>
          ))}
        </div>
      )}
      <div className="oc-g2">
        <Champ
          genre="liste" icone={Banknote} couleur="g" required libelle={isPt ? 'Meio de pagamento aceite' : 'Mode de paiement accepté'}
          value={ed.paymentMode} onChange={(e) => ed.setPaymentMode(e.target.value)}
        >
          <Options valeurs={MODES_PAIEMENT} actuelle={ed.paymentMode} />
        </Champ>
        <Champ
          genre="liste" icone={Timer} couleur="b" required libelle={isPt ? 'Prazo de pagamento' : 'Délai de paiement'}
          value={ed.paymentDelay} onChange={(e) => setPaymentDelay(e.target.value)}
        >
          <Options valeurs={DELAIS_PAIEMENT} actuelle={ed.paymentDelay} />
        </Champ>
        <Champ
          icone={Percent} couleur="y" required libelle={isPt ? 'Juros de mora' : 'Pénalités de retard'} aide={loiDesPenalites}
          value={ed.penaltyRate} placeholder={vide} onChange={(e) => ed.setPenaltyRate(e.target.value)}
        />
        <Champ
          icone={Euro} couleur="g" required libelle={isPt ? 'Custos de cobrança' : 'Frais de recouvrement'}
          aide={isPt ? 'Indemnização forfetária' : 'Indemnité forfaitaire'}
          value={ed.recoveryFee} placeholder={vide} onChange={(e) => ed.setRecoveryFee(e.target.value)}
        />
      </div>
      <Champ
        genre="liste" icone={Layers} couleur="v" required libelle={isPt ? 'Desconto por pagamento antecipado' : 'Escompte pour paiement anticipé'}
        aide={langueDoc === 'pt' ? undefined : escompteObligatoire} value={ed.escompte} onChange={(e) => ed.setEscompte(e.target.value)}
      >
        <Options valeurs={ESCOMPTES} actuelle={ed.escompte} />
      </Champ>
      <Iban />
    </Section>
  )
}

const ESPACE = { margin: '12px 0 0' }

/** Ce que le PDF imprimera du compte bancaire. Rien ne se corrige ici : tout vient de « Mon profil ». */
function Iban() {
  const isPt = useLocale() === 'pt'
  const { ribMasque, profileIban, profileBic } = useCadre().ed
  if (ribMasque) {
    return (
      <p className="cap jn-nt" style={ESPACE}>
        <Info className="i" aria-hidden="true" />
        {isPt ? 'O IBAN não será acrescentado: a sua apresentação está desativada em «O meu perfil».' : "L'IBAN ne sera pas ajouté : son affichage est décoché dans Mon profil."}
      </p>
    )
  }
  const compteBancaire = [profileIban, profileBic && `BIC ${profileBic}`].filter(Boolean).join(POINT)
  return (
    <p className="cap jn-nt" style={ESPACE}>
      <Landmark className="i" aria-hidden="true" />
      {compteBancaire && <b>{compteBancaire}{' '}</b>}
      {isPt
        ? 'O IBAN é acrescentado automaticamente no rodapé do PDF, a partir de «O meu perfil».'
        : "L'IBAN est ajouté automatiquement au pied du PDF, depuis Mon profil."}
    </p>
  )
}
