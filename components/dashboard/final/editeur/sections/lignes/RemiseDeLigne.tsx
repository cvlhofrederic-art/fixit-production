'use client'

import { useState } from 'react'
import { DecimalInput } from '@/components/common/DecimalInput'
import { useLocale } from '@/lib/i18n/context'
import { parseDecimalInput } from '@/lib/money'
import { convertirRemise, lireRemise, type Remise, type TypeRemise } from '@/lib/remise-commerciale'
import { placeDuNombre } from './ligne'

/** « 12,5 », « 1 200 » : sans décimale inutile. */
export const nombreSaisi = (n: number): string => (n ? n.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) : '0')

interface RemiseDeLigneProps {
  remise: Remise | undefined
  /** Montant de la ligne avant remise : il sert à passer de % à €. */
  base: number
  nom: string
  changer: (remise: Remise | undefined) => void
}

/** Remise d'une ligne, en % ou en € hors taxe. Le changement d'unité ne se montre que pendant la saisie. */
export function RemiseDeLigne({ remise, base, nom, changer }: Readonly<RemiseDeLigneProps>) {
  const isPt = useLocale() === 'pt'
  const actuelle = lireRemise(remise)
  const [typeChoisi, setTypeChoisi] = useState<TypeRemise>(actuelle?.type ?? 'pourcentage')
  const [enSaisie, setEnSaisie] = useState(false)
  const type = actuelle?.type ?? typeChoisi
  const enPourcentage = type === 'pourcentage'
  const autre: TypeRemise = enPourcentage ? 'montant' : 'pourcentage'
  const signe = enPourcentage ? '%' : '€'
  const autreSigne = enPourcentage ? '€' : '%'
  // Le pourcentage est déjà dit par l'étiquette ; un montant porte son signe.
  const suffixe = enPourcentage ? '' : ' €'
  const horsTaxe = enPourcentage ? '' : ' HT'
  const titre = isPt ? `Desconto na linha, em ${signe}` : `Remise sur la ligne, en ${signe}${horsTaxe}`

  const changerDUnite = () => {
    setTypeChoisi(autre)
    if (actuelle) changer(convertirRemise(actuelle, autre, base) ?? undefined)
    // Le champ garde son texte tant qu'il a le clavier : il le rend pour montrer la valeur convertie.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
  }

  return (
    <span
      role="presentation" style={{ position: 'relative', display: 'block' }} onFocus={() => setEnSaisie(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setEnSaisie(false) }}
    >
      <DecimalInput
        className="n" aria-label={nom} title={titre} value={actuelle?.valeur ?? 0}
        format={(n) => nombreSaisi(n) + suffixe} parse={(texte) => parseDecimalInput(texte)} style={placeDuNombre(nombreSaisi(actuelle?.valeur ?? 0) + suffixe, 7)}
        onChangeNumber={(valeur) => changer(lireRemise({ type, valeur }) ?? undefined)}
      />
      {enSaisie && (
        // L'appui laisse le clavier au champ : sinon le bouton disparaîtrait avant le clic (Safari).
        <button
          type="button" className="btn" onMouseDown={(e) => e.preventDefault()} onClick={changerDUnite}
          style={{ position: 'absolute', zIndex: 2, top: '100%', right: 0, height: 26, marginTop: 2, padding: '0 9px', fontSize: 12 }}
        >
          {isPt ? `Passar a ${autreSigne}` : `Passer en ${autreSigne}`}
        </button>
      )}
    </span>
  )
}
