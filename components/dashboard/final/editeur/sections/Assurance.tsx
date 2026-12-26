'use client'

import { Link, ShieldCheck } from 'lucide-react'
import { TYPES_ASSURANCE } from '@/lib/btp/editeur-devis'
import { Champ } from '../../commun/Champ'
import { POINT } from '../../commun/formats'
import { useCadre } from '../cadre'
import { Section } from '../Section'
import { ChampTexte } from './ChampsDuDocument'
import { ASSURANCE_OBLIGATOIRE, MEDIATEUR_OBLIGATOIRE, useTextes, type TexteDeDroit } from './textes'

/** Obligation légale rappelée sous les champs qui y répondent. */
function Obligation({ textes: [titre, texte] }: Readonly<{ textes: readonly [TexteDeDroit, TexteDeDroit] }>) {
  const { lecture } = useCadre()
  const { droit } = useTextes()
  if (lecture) return null
  return <p className="cap ft-sub"><b>{droit(titre)}</b><br />{droit(texte)}</p>
}

/** Assurance professionnelle et médiateur de la consommation, repris du profil ou des derniers documents. */
export function Assurance() {
  const { ed } = useCadre()
  const { isPt, tx, exemple, enPortugal, exempleDe } = useTextes()
  const mediateur = [ed.mediatorName, ed.mediatorUrl].filter((texte) => texte.trim() !== '')
  const police = [ed.insuranceName, ed.insuranceNumber].filter((texte) => texte.trim() !== '')
  return (
    <Section
      cle="assurance" titre={isPt ? 'SEGURO & MEDIAÇÃO' : 'ASSURANCE ET MÉDIATION'}
      resume={(police.length > 0 ? police : mediateur).join(POINT)} entamee={police.length + mediateur.length > 0}
    >
      <div className="oc-g2">
        <ChampTexte libelle={isPt ? 'Seguradora' : 'Assureur'} requis icone={ShieldCheck} couleur="t" exemple={exempleDe('Ex : MAAF Assurances')} valeur={ed.insuranceName} changer={ed.setInsuranceName} />
        <ChampTexte libelle={isPt ? 'Apólice n.º' : 'Police n°'} requis icone={ShieldCheck} couleur="t" exemple={exemple('police')} valeur={ed.insuranceNumber} changer={ed.setInsuranceNumber} />
        <ChampTexte
          libelle={isPt ? 'Cobertura' : 'Couverture'} requis icone={ShieldCheck} couleur="t" exemple={enPortugal ? 'Portugal continental' : 'France métropolitaine'}
          valeur={ed.insuranceCoverage} changer={ed.setInsuranceCoverage}
        />
        <Champ
          genre="liste" libelle={tx("Type d'assurance")} required icone={ShieldCheck} couleur="t" value={ed.insuranceType}
          onChange={({ target }) => {
            const choisi = TYPES_ASSURANCE.find(({ value }) => value === target.value)
            if (choisi) ed.setInsuranceType(choisi.value)
          }}
        >
          {TYPES_ASSURANCE.map(({ value, label }) => <option key={value} value={value}>{tx(label)}</option>)}
        </Champ>
      </div>
      <Obligation textes={ASSURANCE_OBLIGATOIRE} />
      <div className="oc-g2 ft-sub">
        <ChampTexte
          libelle={enPortugal && !isPt ? "Nom de l'entité RAL" : tx('Nom du médiateur')} icone={ShieldCheck} couleur="t" exemple={exempleDe('Ex : Médiation de la consommation — CNPM')}
          valeur={ed.mediatorName} changer={ed.setMediatorName}
        />
        <ChampTexte
          libelle={enPortugal && !isPt ? "Site web de l'entité RAL" : tx('Site web du médiateur')} icone={Link} couleur="b" exemple={exemple('siteMediateur')}
          valeur={ed.mediatorUrl} changer={ed.setMediatorUrl}
        />
      </div>
      <Obligation textes={MEDIATEUR_OBLIGATOIRE} />
    </Section>
  )
}
