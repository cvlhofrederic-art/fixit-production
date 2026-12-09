'use client'

// ── Vitfix Signal — « Constat dégât des eaux » d'un cabinet : réglage (BROUILLON soumis pour accord) ─────────────
//
// Décision du 07/12/2026 : la proposition du constat amiable dégât des eaux est INACTIVE PAR DÉFAUT et s'active
// cabinet par cabinet, par le super admin (fiche du cabinet, comme les réglages de diffusion et le logo). Deux réglages
// distincts et datés, pour deux accords écrits distincts du cabinet (relecture juridique du 07/12/2026, R7) :
//   - « Activer la proposition » : exige l'adresse du cabinet (inscrite avec son nom dans la rubrique « syndic » du
//     constat) et la case de l'accord écrit, contrôlées ici puis par la route, qui reste juge ;
//   - « Logo sur la page du constat » : case à part, enregistrable sans activer.
// Écran sur le modèle de ReglagesDiffusionCabinetQr (mêmes composants, mêmes classes) : aucune apparence nouvelle.
// Textes : propositions à valider (lib/vitfixsignal/constat-dde/textes.ts).

import { useEffect, useId, useState } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import { Badge, Bouton, Champ, Encadre } from '@/components/coproprietaire-dashboard/ui'
import { CLASSES_SAISIE_QR } from '@/components/vitfixsignal/apparence'
import { messageEchecQr } from '@/components/vitfixsignal/messageEchecQr'
import { jourLongParisQr } from '@/lib/vitfixsignal/affichage-ecran-diffusion'
import type { CodeErreurQr } from '@/lib/vitfixsignal/api'
import type { CabinetQr } from '@/lib/vitfixsignal/types'
import { chargerReglageConstatDdeQr, reglerConstatDdeQr } from '@/lib/vitfixsignal/constat-dde/api-reglage'
import {
  ADRESSE_CONSTAT_DDE_MAX, adresseConstatDdeValideQr, adresseSaisieConstatDdeQr, type ReglageConstatDdeQr,
} from '@/lib/vitfixsignal/constat-dde/reglage'
import { TEXTES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/textes'

const t = TEXTES_CONSTAT_DDE.reglage

type Lecture =
  | { etat: 'chargement' } | { etat: 'erreur'; message: string } | { etat: 'indisponible' }
  | { etat: 'pret'; reglage: ReglageConstatDdeQr; langue: 'fr' | 'pt' }

interface Saisie {
  adresse: string
  accord: boolean
  logo: boolean
}

const saisieDepuis = (r: ReglageConstatDdeQr): Saisie => ({ adresse: r.adresse, accord: false, logo: r.logo })

function messageEchec(code: CodeErreurQr): string {
  if (code === 'interdit' || code === 'non_authentifie') return t.refuse
  if (code === 'invalide') return t.erreur
  return messageEchecQr(code)
}

export default function ReglageConstatDdeCabinetQr({ cabinet, onFermer }: Readonly<{ cabinet: CabinetQr; onFermer: () => void }>) {
  const idBase = useId()
  const idAdresse = `${idBase}-adresse`
  const [lecture, setLecture] = useState<Lecture>({ etat: 'chargement' })
  const [saisie, setSaisie] = useState<Saisie>({ adresse: '', accord: false, logo: false })
  const [erreur, setErreur] = useState<string | null>(null)
  const [erreurAdresse, setErreurAdresse] = useState<string | null>(null)
  const [succes, setSucces] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)

  // Le focus va au champ refusé, une fois son message rendu.
  useEffect(() => {
    if (erreurAdresse) document.getElementById(idAdresse)?.focus()
  }, [erreurAdresse, idAdresse])

  useEffect(() => {
    let actif = true
    void chargerReglageConstatDdeQr(cabinet.id).then((r) => {
      if (!actif) return
      if (!r.ok) return setLecture(r.code === 'base_absente' ? { etat: 'indisponible' } : { etat: 'erreur', message: messageEchec(r.code) })
      setLecture({ etat: 'pret', reglage: r.reglage, langue: r.langue })
      setSaisie(saisieDepuis(r.reglage))
    })
    return () => { actif = false }
  }, [cabinet.id])

  if (lecture.etat === 'chargement') return <p role="status" className="text-base text-[#555555]">{t.chargement}</p>
  if (lecture.etat === 'erreur' || lecture.etat === 'indisponible') {
    return (
      <div className="space-y-4">
        <Encadre ton="avertissement">{lecture.etat === 'erreur' ? lecture.message : t.indisponible}</Encadre>
        <Bouton variante="secondaire" onClick={onFermer}>{t.fermer}</Bouton>
      </div>
    )
  }

  const r = lecture.reglage
  const changer = (modification: Partial<Saisie>) => {
    setSaisie((s) => ({ ...s, ...modification }))
    setErreur(null)
    setErreurAdresse(null)
    setSucces(null)
  }

  const enregistrer = async (activation?: boolean) => {
    if (occupe) return
    setErreur(null)
    setErreurAdresse(null)
    setSucces(null)
    const adresse = adresseSaisieConstatDdeQr(saisie.adresse)
    const active = activation ?? r.active
    if (!adresseConstatDdeValideQr(adresse)) return setErreurAdresse(t.adresseInvalide)
    if (active && adresse === '') return setErreurAdresse(t.adresseRequise)
    if (active && !r.active && !saisie.accord) return setErreur(t.accordRequis)
    if (active === r.active && saisie.logo === r.logo && adresse === r.adresse) return setSucces(t.rien)
    setOccupe(true)
    const resultat = await reglerConstatDdeQr(cabinet.id, { active, logo: saisie.logo, adresse, accordEcrit: active })
    setOccupe(false)
    if (!resultat.ok) return setErreur(resultat.code === 'base_absente' ? t.indisponible : messageEchec(resultat.code))
    setLecture({ etat: 'pret', reglage: resultat.reglage, langue: lecture.langue })
    setSaisie(saisieDepuis(resultat.reglage))
    if (activation === true) setSucces(t.activee)
    else if (activation === false) setSucces(t.suspendue)
    else setSucces(t.enregistre)
  }

  const decrit = [`${idAdresse}-aide`, erreurAdresse ? `${idAdresse}-erreur` : null].filter((x): x is string => x !== null).join(' ')
  return (
    <form className="max-h-[70vh] space-y-4 overflow-y-auto pr-1" aria-busy={occupe} noValidate onSubmit={(e) => { e.preventDefault(); void enregistrer() }}>
      <p className="text-base text-[#333333]">{t.intro}</p>
      <div className="flex flex-wrap gap-2">
        {r.active && r.activeLe
          ? <Badge ton="vert">{remplir(t.active, { date: jourLongParisQr(r.activeLe) })}</Badge>
          : <Badge ton="gris">{t.inactive}</Badge>}
        {r.logo && r.logoLe
          ? <Badge ton="vert">{remplir(t.logoAccorde, { date: jourLongParisQr(r.logoLe) })}</Badge>
          : <Badge ton="gris">{t.logoSansAccord}</Badge>}
      </div>
      {lecture.langue === 'pt' && <Encadre ton="avertissement">{t.languePt}</Encadre>}

      <div>
        <Champ id={idAdresse} etiquette={t.adresse} aide={t.adresseAide} question>
          <input
            id={idAdresse} type="text" value={saisie.adresse} autoComplete="off" spellCheck={false} className={CLASSES_SAISIE_QR}
            maxLength={ADRESSE_CONSTAT_DDE_MAX} aria-describedby={decrit} aria-invalid={erreurAdresse ? true : undefined}
            onChange={(e) => changer({ adresse: e.target.value })}
          />
        </Champ>
        {erreurAdresse && <div id={`${idAdresse}-erreur`} className="mt-2"><Encadre ton="erreur" role="alert">{erreurAdresse}</Encadre></div>}
      </div>
      <label className="flex min-h-[44px] items-start gap-3 text-base text-[#0D0D0D]">
        <input
          type="checkbox" checked={r.active || saisie.accord} disabled={r.active}
          onChange={(e) => changer({ accord: e.target.checked })} className="mt-1 h-5 w-5 accent-[#0D0D0D]"
        />
        <span>{t.accordProposition}</span>
      </label>
      <label className="flex min-h-[44px] items-start gap-3 text-base text-[#0D0D0D]">
        <input
          type="checkbox" checked={saisie.logo} onChange={(e) => changer({ logo: e.target.checked })} className="mt-1 h-5 w-5 accent-[#0D0D0D]"
        />
        <span>{t.accordLogo}</span>
      </label>

      {erreur && <Encadre ton="erreur" role="alert">{erreur}</Encadre>}
      {succes && <Encadre ton="succes" role="status">{succes}</Encadre>}

      <div className="flex flex-col gap-3 border-t border-[#EFEFEF] pt-4 sm:flex-row sm:flex-wrap">
        <Bouton variante="secondaire" type="submit" disabled={occupe}>{t.enregistrer}</Bouton>
        {r.active ? (
          <Bouton variante="danger" disabled={occupe} onClick={() => { void enregistrer(false) }}>{t.suspendre}</Bouton>
        ) : (
          <Bouton variante="principal" disabled={occupe} onClick={() => { void enregistrer(true) }}>{t.activer}</Bouton>
        )}
        <Bouton variante="discret" onClick={onFermer} disabled={occupe}>{t.fermer}</Bouton>
      </div>
    </form>
  )
}
