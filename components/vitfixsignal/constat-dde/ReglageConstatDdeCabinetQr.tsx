'use client'

// ── Vitfix Signal — « Constat dégât des eaux » d'un cabinet : réglage (BROUILLON soumis pour accord) ─────────────
//
// Décision du 07/12/2026 : la proposition du constat amiable dégât des eaux est INACTIVE PAR DÉFAUT et s'active
// cabinet par cabinet, par le super admin (fiche du cabinet, comme les réglages de diffusion et le logo). Deux réglages
// distincts et datés, pour deux accords écrits distincts du cabinet (relecture juridique du 07/12/2026, R7) :
//   - « Activer la proposition » : exige l'adresse du cabinet (inscrite avec son nom dans la rubrique « syndic » du
//     constat) et la case de l'accord écrit, contrôlées ici puis par la route, qui reste juge ;
//   - « Logo sur la page du constat » : case à part, enregistrable sans activer.
// Plan Signal'Eau du 09/12/2026 (tâche 8), dans le même enregistrement :
//   - les deux couleurs de l'outil (nuancier à côté d'une saisie hexadécimale, bouton « Couleurs par défaut ») :
//     normalisées en « #rrggbb » minuscules, contraste contrôlé ici (refus : ratio et règle dans le message relié au
//     champ) puis par la route ; l'aperçu (un titre, un bouton) n'applique que la couleur normalisée, jamais la saisie,
//     par un style en ligne limité à color et background-color ;
//   - la case du lien d'invitation de l'autre partie, décrite par la phrase sur la conservation des réponses.
// Échec d'un enregistrement : couleurs et lien ont pu être écrits avant l'échec du réglage du 07/12/2026. Le réglage est
// donc relu : il devient l'état de référence (badges, « rien à enregistrer »), chaque champ que la base a changé prend la
// valeur relue, les autres gardent la saisie ; le message d'erreur reste.
// Écran sur le modèle de ReglagesDiffusionCabinetQr (mêmes composants, mêmes classes) : aucune apparence nouvelle.
// Textes : propositions à valider (lib/vitfixsignal/constat-dde/textes.ts).

import { useEffect, useId, useState, type CSSProperties } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import { Badge, Bouton, Champ, Encadre, useThemeUi } from '@/components/coproprietaire-dashboard/ui'
import { CLASSES_SAISIE_QR } from '@/components/vitfixsignal/apparence'
import { messageEchecQr } from '@/components/vitfixsignal/messageEchecQr'
import { jourLongParisQr } from '@/lib/vitfixsignal/affichage-ecran-diffusion'
import type { CabinetQr } from '@/lib/vitfixsignal/types'
import { chargerReglageConstatDdeQr, reglerConstatDdeQr, type CodeReglageConstatDdeQr } from '@/lib/vitfixsignal/constat-dde/api-reglage'
import {
  contrasteAfficheQr, controlerCouleurQr, normaliserCouleurQr, type ControleCouleurQr, type RoleCouleurQr,
} from '@/lib/vitfixsignal/constat-dde/couleurs'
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
  /** Saisie hexadécimale telle que tapée ('' : couleur de l'outil) ; normalisée à l'aperçu et à l'envoi. */
  couleurPrincipale: string
  couleurAccent: string
  lien: boolean
}

/** Refus d'une couleur : le champ concerné et son message. */
type ErreurCouleur = { role: RoleCouleurQr; message: string }

const SAISIE_VIDE: Saisie = { adresse: '', accord: false, logo: false, couleurPrincipale: '', couleurAccent: '', lien: false }
/** Le nuancier n'a pas de valeur vide : noir tant qu'aucune couleur lisible n'est saisie. */
const NUANCIER_SANS_COULEUR = '#000000'
/** Texte de l'outil posé sur la couleur principale. */
const TEXTE_SUR_PRINCIPALE = '#ffffff'

const CHAMPS_COULEUR = {
  principale: { etiquette: t.couleurPrincipale, aide: t.couleurPrincipaleAide, nuancier: t.nuancierPrincipale },
  accent: { etiquette: t.couleurAccent, aide: t.couleurAccentAide, nuancier: t.nuancierAccent },
} as const

const saisieDepuis = (r: ReglageConstatDdeQr): Saisie => ({
  adresse: r.adresse, accord: false, logo: r.logo, couleurPrincipale: r.couleurPrincipale ?? '', couleurAccent: r.couleurAccent ?? '', lien: r.lien,
})

/** Après un échec, réglage relu : un champ que la base a changé (relu ≠ avant) prend la valeur relue ; les autres, la saisie. */
function saisieApresEchec(s: Saisie, avant: ReglageConstatDdeQr, relu: ReglageConstatDdeQr): Saisie {
  const a = saisieDepuis(avant)
  const b = saisieDepuis(relu)
  const champ = <K extends keyof Saisie>(k: K): Saisie[K] => (a[k] === b[k] ? s[k] : b[k])
  return {
    adresse: champ('adresse'), accord: s.accord, logo: champ('logo'),
    couleurPrincipale: champ('couleurPrincipale'), couleurAccent: champ('couleurAccent'), lien: champ('lien'),
  }
}

function messageEchec(code: CodeReglageConstatDdeQr): string {
  if (code === 'interdit' || code === 'non_authentifie') return t.refuse
  if (code === 'invalide') return t.erreur
  if (code === 'couleur_illisible') return t.couleurIllisible
  if (code === 'migration_requise') return t.migrationRequise
  // Seul refus « cabinet incomplet » de cette route : le lien demandé sans contact ni politique du cabinet.
  if (code === 'cabinet_incomplet') return t.lienIncomplet
  return messageEchecQr(code)
}

function messageCouleur(refus: Extract<ControleCouleurQr, { ok: false }>, role: RoleCouleurQr): string {
  if (refus.motif === 'format') return t.couleurFormat
  return remplir(role === 'principale' ? t.couleurPrincipaleIllisible : t.couleurAccentIllisible, { ratio: contrasteAfficheQr(refus.ratio) })
}

/** Couleurs saisies, contrôlées : normalisées (vide : null, couleur de l'outil), ou le refus du premier champ fautif. */
function couleursSaisies(s: Saisie): { ok: true; couleurPrincipale: string | null; couleurAccent: string | null } | { ok: false; erreur: ErreurCouleur } {
  const principale = controlerCouleurQr(s.couleurPrincipale, 'principale')
  if (!principale.ok) return { ok: false, erreur: { role: 'principale', message: messageCouleur(principale, 'principale') } }
  const accent = controlerCouleurQr(s.couleurAccent, 'accent')
  if (!accent.ok) return { ok: false, erreur: { role: 'accent', message: messageCouleur(accent, 'accent') } }
  return { ok: true, couleurPrincipale: principale.couleur, couleurAccent: accent.couleur }
}

export default function ReglageConstatDdeCabinetQr({ cabinet, onFermer }: Readonly<{ cabinet: CabinetQr; onFermer: () => void }>) {
  const idBase = useId()
  const idAdresse = `${idBase}-adresse`
  const idCouleur: Record<RoleCouleurQr, string> = { principale: `${idBase}-couleur-principale`, accent: `${idBase}-couleur-accent` }
  const idLienAide = `${idBase}-lien-aide`
  const theme = useThemeUi()
  const [lecture, setLecture] = useState<Lecture>({ etat: 'chargement' })
  const [saisie, setSaisie] = useState<Saisie>(SAISIE_VIDE)
  const [erreur, setErreur] = useState<string | null>(null)
  const [erreurAdresse, setErreurAdresse] = useState<string | null>(null)
  const [erreurCouleur, setErreurCouleur] = useState<ErreurCouleur | null>(null)
  const [succes, setSucces] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)

  // Le focus va au champ refusé, une fois son message rendu.
  useEffect(() => {
    if (erreurAdresse) document.getElementById(idAdresse)?.focus()
  }, [erreurAdresse, idAdresse])
  const idCouleurRefusee = erreurCouleur ? idCouleur[erreurCouleur.role] : null
  useEffect(() => {
    if (idCouleurRefusee) document.getElementById(idCouleurRefusee)?.focus()
  }, [erreurCouleur, idCouleurRefusee])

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
    setErreurCouleur(null)
    setSucces(null)
  }
  const changerCouleur = (role: RoleCouleurQr, valeur: string) =>
    changer(role === 'principale' ? { couleurPrincipale: valeur } : { couleurAccent: valeur })

  const enregistrer = async (activation?: boolean) => {
    if (occupe) return
    setErreur(null)
    setErreurAdresse(null)
    setErreurCouleur(null)
    setSucces(null)
    const adresse = adresseSaisieConstatDdeQr(saisie.adresse)
    const active = activation ?? r.active
    if (!adresseConstatDdeValideQr(adresse)) return setErreurAdresse(t.adresseInvalide)
    if (active && adresse === '') return setErreurAdresse(t.adresseRequise)
    const couleurs = couleursSaisies(saisie)
    if (!couleurs.ok) return setErreurCouleur(couleurs.erreur)
    if (active && !r.active && !saisie.accord) return setErreur(t.accordRequis)
    const { couleurPrincipale, couleurAccent } = couleurs
    const inchange = active === r.active && saisie.logo === r.logo && adresse === r.adresse
      && couleurPrincipale === r.couleurPrincipale && couleurAccent === r.couleurAccent && saisie.lien === r.lien
    if (inchange) return setSucces(t.rien)
    setOccupe(true)
    const resultat = await reglerConstatDdeQr(cabinet.id, {
      active, logo: saisie.logo, adresse, accordEcrit: active, couleurPrincipale, couleurAccent, lien: saisie.lien,
    })
    if (!resultat.ok) {
      const message = resultat.code === 'base_absente' ? t.indisponible : messageEchec(resultat.code)
      // Une partie a pu être écrite : la fenêtre montre ce que la base porte (relecture impossible : rien ne change).
      const relu = await chargerReglageConstatDdeQr(cabinet.id)
      setOccupe(false)
      if (relu.ok) {
        setLecture({ etat: 'pret', reglage: relu.reglage, langue: relu.langue })
        setSaisie((s) => saisieApresEchec(s, r, relu.reglage))
      }
      return setErreur(message)
    }
    setOccupe(false)
    setLecture({ etat: 'pret', reglage: resultat.reglage, langue: lecture.langue })
    setSaisie(saisieDepuis(resultat.reglage))
    if (activation === true) setSucces(t.activee)
    else if (activation === false) setSucces(t.suspendue)
    else setSucces(t.enregistre)
  }

  /** Champ d'une couleur : nuancier et saisie hexadécimale, décrits par l'aide et, refusée, par son message. */
  const champCouleur = (role: RoleCouleurQr) => {
    const id = idCouleur[role]
    const champ = CHAMPS_COULEUR[role]
    const valeur = role === 'principale' ? saisie.couleurPrincipale : saisie.couleurAccent
    const refus = erreurCouleur?.role === role ? erreurCouleur.message : null
    const decritCouleur = [`${id}-aide`, refus ? `${id}-erreur` : null].filter((x): x is string => x !== null).join(' ')
    return (
      <div>
        <Champ id={id} etiquette={champ.etiquette} aide={champ.aide} question>
          <div className="flex min-h-[44px] items-start gap-3 text-base text-[#0D0D0D]">
            <input
              type="color" value={normaliserCouleurQr(valeur) ?? NUANCIER_SANS_COULEUR} aria-label={champ.nuancier}
              aria-describedby={decritCouleur} aria-invalid={refus ? true : undefined} onChange={(e) => changerCouleur(role, e.target.value)}
            />
            <input
              id={id} type="text" value={valeur} autoComplete="off" spellCheck={false} className={CLASSES_SAISIE_QR} maxLength={16}
              aria-describedby={decritCouleur} aria-invalid={refus ? true : undefined} onChange={(e) => changerCouleur(role, e.target.value)}
            />
          </div>
        </Champ>
        {refus && <div id={`${id}-erreur`} className="mt-2"><Encadre ton="erreur" role="alert">{refus}</Encadre></div>}
      </div>
    )
  }

  // Aperçu : la couleur normalisée seulement (saisie vide ou illisible : rien d'appliqué).
  const principaleApercu = normaliserCouleurQr(saisie.couleurPrincipale)
  const accentApercu = normaliserCouleurQr(saisie.couleurAccent)
  const styleBouton: CSSProperties | undefined = principaleApercu ? { backgroundColor: principaleApercu, color: TEXTE_SUR_PRINCIPALE } : undefined
  const styleTitre: CSSProperties | undefined = accentApercu ? { color: accentApercu } : undefined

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

      {champCouleur('principale')}
      {champCouleur('accent')}
      <div>
        <Bouton variante="discret" disabled={occupe} onClick={() => changer({ couleurPrincipale: '', couleurAccent: '' })}>{t.couleursDefaut}</Bouton>
      </div>
      <div aria-hidden="true" className="space-y-4">
        <p className="text-base text-[#333333]">{t.apercu}</p>
        <p className={theme.modale.titre} style={styleTitre}>{t.apercuTitre}</p>
        <Bouton variante="discret" tabIndex={-1} style={styleBouton}>{t.apercuBouton}</Bouton>
      </div>
      <div>
        <label className="flex min-h-[44px] items-start gap-3 text-base text-[#0D0D0D]">
          <input
            type="checkbox" checked={saisie.lien} aria-describedby={idLienAide}
            onChange={(e) => changer({ lien: e.target.checked })} className="mt-1 h-5 w-5 accent-[#0D0D0D]"
          />
          <span>{t.lien}</span>
        </label>
        <p id={idLienAide} className={theme.champ.aide}>{t.lienAide}</p>
      </div>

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
