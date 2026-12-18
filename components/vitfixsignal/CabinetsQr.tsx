'use client'

// ── Vue « Cabinets » de l'espace Vitfix Signal (super admin) ────────────────────────────────────────────────────
//
// Demandes du 10/11/2026 : le premier cabinet client n'est qu'un client parmi d'autres (d'autres domaines
// viendront) et chaque client a son adresse, vitfix.io/<identifiant>/… Chaque cabinet est une ligne saisie ici (jamais dans le
// code) : nom, identifiant du chemin (proposé depuis le nom, aperçu de l'adresse, réservés refusés ; figé dès qu'il a
// une copropriété ou un gestionnaire), langue de la page de signalement, domaines e-mail des gestionnaires (messageries
// publiques refusées). Rattachement DÉFINITIF des copropriétés sans cabinet (avertissement d'abord ; doublon avec le
// cabinet : la copropriété semblable, puis « Ce n'est pas un doublon » ou « Rattacher quand même »). Lien vers le Journal,
// absent de la barre du bas du téléphone.
// PR 3, lot 8 (cahier § 7.4, BROUILLON pour Frédéric) : « Diffusion d'informations » sur chaque cabinet ouvre ses
// réglages de diffusion et l'activation (ReglagesDiffusionCabinetQr, route D-R8).
// Correctif du 13/11/2026 (« les listes ne se rafraîchissent pas ») : création, modification et rattachement attendent
// la liste rechargée (onModifie) avant de fermer la fenêtre et d'annoncer leur succès, occupés jusque-là ; rechargement
// en échec : le succès reste annoncé au-dessus de l'erreur de chargement. Les réglages de diffusion n'en ont pas besoin :
// leur fenêtre affiche les réglages rendus par le serveur, que la liste des cabinets ne montre pas.
// Logo du cabinet (demande du 13/11/2026, BROUILLON pour Frédéric) : « Logo » sur chaque cabinet ouvre sa
// fenêtre (LogoCabinetQr : logo actuel, nouveau fichier converti en PNG sur l'appareil, retrait) ; une ligne de la carte
// dit s'il en a un.
// Bureaux du cabinet (migration 20261119, écran E1 du plan des bureaux, BROUILLON soumis avant fusion) : « Bureaux (n) » sur
// chaque cabinet (n : bureaux fermés compris ; 0 tant que la réponse n'en porte pas) ouvre sa fenêtre (BureauxCabinetQr :
// liste, ajout, renommage, fermeture, réouverture). La fenêtre reste ouverte d'une action à l'autre : chaque action relit
// la liste des cabinets (compteur) et son annonce reste dans la vue, au-dessus d'une erreur de chargement éventuelle.
// Relecture en échec, fenêtre des bureaux ouverte : la vue passe à l'erreur, la fenêtre est fermée (sinon « Réessayer »
// la rouvrirait sans demande) et le focus va à « Réessayer » (le bouton « Bureaux (n) » qui l'a ouverte n'est plus affiché).
// Constat dégât des eaux (décision du 07/12/2026, BROUILLON soumis pour accord) : « Constat dégât des eaux » sur chaque
// cabinet ouvre son réglage (ReglageConstatDdeCabinetQr : proposition inactive par défaut, adresse du cabinet, accords).
// Comme les réglages de diffusion, sa fenêtre affiche ce que le serveur rend : la liste des cabinets n'est pas relue.

import { useCallback, useEffect, useId, useState } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import { Badge, Bouton, Carte, Champ, Encadre, EtatVide, Modale } from '@/components/coproprietaire-dashboard/ui'
import { CLASSES_SAISIE_QR } from '@/components/vitfixsignal/apparence'
import { ChoixCoproprietesQr } from '@/components/vitfixsignal/ChoixMultipleQr'
import { messageEchecQr } from '@/components/vitfixsignal/messageEchecQr'
import ReglagesDiffusionCabinetQr from '@/components/vitfixsignal/ReglagesDiffusionCabinetQr'
import LogoCabinetQr from '@/components/vitfixsignal/LogoCabinetQr'
import BureauxCabinetQr from '@/components/vitfixsignal/BureauxCabinetQr'
import ReglageConstatDdeCabinetQr from '@/components/vitfixsignal/constat-dde/ReglageConstatDdeCabinetQr'
import { TEXTES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/textes'
import { TEXTES_ECRAN_DIFFUSION_QR as TD } from '@/lib/vitfixsignal/affichage-ecran-diffusion'
import { creerCabinetQr, modifierCabinetQr, rattacherCoproprietesQr, type CodeErreurQr } from '@/lib/vitfixsignal/api'
import { TEXTES_GESTION_QR as G, analyserDomainesQr, apercuCheminCabinetQr, nbBureauxCabinetQr } from '@/lib/vitfixsignal/affichage-gestion'
import { messageErreurTableauQr } from '@/lib/vitfixsignal/affichage'
import { proposerIdentifiantCabinetQr, validerIdentifiantCabinetQr } from '@/lib/vitfixsignal/chemin-cabinet'
import {
  LANGUES_CABINET_QR, type CabinetQr, type CoproprieteQr, type DoublonRenduQr, type LangueCabinetQr, type SaisieCabinetQr,
} from '@/lib/vitfixsignal/types'

const DOMAINES_MAX_QR = 20

export interface PropsCabinetsQr {
  /** null : chargement en cours. */
  cabinets: readonly CabinetQr[] | null
  erreur: CodeErreurQr | null
  coproprietes: readonly CoproprieteQr[]
  /**
   * Un cabinet ou un rattachement a changé : l'espace recharge cabinets, fiches et tableau ; tenue quand ils sont à jour
   * (ou leur échec affiché), au plus tard après DELAI_MAX_LISTES_QR_MS (attenteListesQr), jamais rejetée.
   */
  onModifie: () => Promise<void>
  onReessayer: () => void
  onJournal: () => void
}

type Fenetre =
  | { type: 'creation' } | { type: 'modification'; cabinet: CabinetQr } | { type: 'diffusion'; cabinet: CabinetQr }
  | { type: 'logo'; cabinet: CabinetQr } | { type: 'bureaux'; cabinet: CabinetQr } | { type: 'constat'; cabinet: CabinetQr } | null

export default function CabinetsQr({ cabinets, erreur, coproprietes, onModifie, onReessayer, onJournal }: Readonly<PropsCabinetsQr>) {
  const [fenetre, setFenetre] = useState<Fenetre>(null)
  const [messages, setMessages] = useState<string[]>([])
  // Vrai tant que la vue est en erreur après avoir fermé la fenêtre des bureaux : le focus va à « Réessayer ».
  const [focusReessayer, setFocusReessayer] = useState(false)
  const idReessayer = useId()
  // Stable : la fenêtre des bureaux reste ouverte quand la liste des cabinets est relue (la Modale ne se réinitialise pas).
  const fermer = useCallback(() => setFenetre(null), [])
  const ouvrir = (f: Exclude<Fenetre, null>) => {
    setMessages([])
    setFenetre(f)
  }

  // Ajustement au rendu (aucun rendu intermédiaire) : la relecture en échec ferme la fenêtre des bureaux.
  if (erreur && fenetre?.type === 'bureaux') {
    setFenetre(null)
    setFocusReessayer(true)
  } else if (!erreur && focusReessayer) {
    setFocusReessayer(false)
  }
  // Après le démontage de la fenêtre (qui rend le focus à son bouton d'origine, disparu) : « Réessayer ».
  useEffect(() => {
    if (erreur && focusReessayer) document.getElementById(idReessayer)?.focus()
  }, [erreur, focusReessayer, idReessayer])

  const succes = messages.length > 0 && <Encadre ton="succes">{messages.map((m) => <p key={m}>{m}</p>)}</Encadre>
  // Liste relue en échec après une action réussie : l'action reste annoncée au-dessus de l'erreur de chargement.
  if (erreur) {
    return (
      <div className="space-y-4">
        {succes}
        <Encadre ton="erreur">{messageErreurTableauQr(erreur)}</Encadre>
        <Bouton id={idReessayer} variante="principal" icone="actualiser" onClick={onReessayer}>{G.reessayer}</Bouton>
      </div>
    )
  }
  if (cabinets === null) return <p role="status" className="py-10 text-center text-base text-[#555555]">{G.chargement}</p>

  const sansCabinet = coproprietes.filter((c) => c.cabinet === null)
  return (
    <div className="space-y-6">
      <Carte ton="gris"><p className="text-base text-[#333333]">{G.cabinets.intro}</p></Carte>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Bouton variante="discret" icone="horloge" onClick={onJournal}>{G.cabinets.voirJournal}</Bouton>
        <Bouton variante="or" icone="plus" onClick={() => ouvrir({ type: 'creation' })}>{G.cabinets.nouveau}</Bouton>
      </div>
      {succes}

      {cabinets.length === 0 ? <EtatVide texte={G.cabinets.aucun} icone="documents" /> : (
        <div className="grid gap-4">
          {cabinets.map((c) => (
            <Carte
              key={c.id}
              titre={c.nom}
              sousTitre={remplir(G.cabinets.adresse, { identifiant: c.identifiant })}
              actions={(
                <>
                  {c.identifiantFige && <Badge ton="gris">{G.cabinets.fige}</Badge>}
                  <Bouton variante="secondaire" petit icone="outil" onClick={() => ouvrir({ type: 'modification', cabinet: c })}>{G.cabinets.modifier}</Bouton>
                  <Bouton variante="secondaire" petit icone="annonces" onClick={() => ouvrir({ type: 'diffusion', cabinet: c })}>{TD.reglages.bouton}</Bouton>
                  <Bouton variante="secondaire" petit onClick={() => ouvrir({ type: 'logo', cabinet: c })}>{G.cabinets.logo.bouton}</Bouton>
                  <Bouton variante="secondaire" petit onClick={() => ouvrir({ type: 'bureaux', cabinet: c })}>
                    {remplir(G.bureaux.fenetre.bouton, { n: nbBureauxCabinetQr(c) })}
                  </Bouton>
                  <Bouton variante="secondaire" petit onClick={() => ouvrir({ type: 'constat', cabinet: c })}>{TEXTES_CONSTAT_DDE.reglage.bouton}</Bouton>
                </>
              )}
            >
              <div className="space-y-1 text-sm text-[#555555]">
                <p>{remplir(G.cabinets.langueLigne, { langue: G.cabinets.langues[c.langue] ?? c.langue })}</p>
                <p>{remplir(G.cabinets.domainesLigne, { domaines: c.domaines.length > 0 ? c.domaines.join(', ') : G.cabinets.aucunDomaine })}</p>
                <p>{remplir(G.cabinets.compteurs, { copros: c.nbCoproprietes, gestionnaires: c.nbGestionnaires })}</p>
                <p>{c.logo ? remplir(G.cabinets.logo.ligneAvec, { largeur: c.logo.largeur, hauteur: c.logo.hauteur }) : G.cabinets.logo.ligneSans}</p>
              </div>
            </Carte>
          ))}
        </div>
      )}

      {sansCabinet.length > 0 && cabinets.length > 0 && (
        <RattachementQr
          cabinets={cabinets}
          coproprietes={sansCabinet}
          onFait={async (n) => {
            await onModifie()
            setMessages([remplir(G.cabinets.rattachees, { n })])
          }}
        />
      )}

      {fenetre?.type === 'diffusion' && (
        <Modale titre={remplir(TD.reglages.titre, { cabinet: fenetre.cabinet.nom })} onFermer={fermer} labelFermer={G.fermer}>
          <ReglagesDiffusionCabinetQr key={fenetre.cabinet.id} cabinet={fenetre.cabinet} onFermer={fermer} />
        </Modale>
      )}
      {fenetre?.type === 'constat' && (
        <Modale titre={remplir(TEXTES_CONSTAT_DDE.reglage.titre, { cabinet: fenetre.cabinet.nom })} onFermer={fermer} labelFermer={G.fermer}>
          <ReglageConstatDdeCabinetQr key={fenetre.cabinet.id} cabinet={fenetre.cabinet} onFermer={fermer} />
        </Modale>
      )}
      {fenetre?.type === 'logo' && (
        <Modale titre={remplir(G.cabinets.logo.titre, { cabinet: fenetre.cabinet.nom })} onFermer={fermer} labelFermer={G.fermer}>
          <LogoCabinetQr
            key={fenetre.cabinet.id} cabinet={fenetre.cabinet} onFermer={fermer}
            onEnregistre={async (message) => {
              await onModifie()
              setFenetre(null)
              setMessages([message])
            }}
          />
        </Modale>
      )}
      {fenetre?.type === 'bureaux' && (
        <Modale titre={remplir(G.bureaux.fenetre.titre, { cabinet: fenetre.cabinet.nom })} onFermer={fermer} labelFermer={G.fermer}>
          <BureauxCabinetQr
            key={fenetre.cabinet.id} cabinet={fenetre.cabinet} onFermer={fermer}
            onModifie={async (message) => {
              await onModifie()
              if (message) setMessages([message])
            }}
          />
        </Modale>
      )}
      {(fenetre?.type === 'creation' || fenetre?.type === 'modification') && (
        <Modale titre={fenetre.type === 'creation' ? G.cabinets.titreCreation : G.cabinets.titreModification} onFermer={fermer} labelFermer={G.fermer}>
          <FormulaireCabinetQr
            cabinet={fenetre.type === 'modification' ? fenetre.cabinet : null}
            onFermer={fermer}
            onEnregistre={async (textes) => {
              await onModifie()
              setFenetre(null)
              setMessages(textes)
            }}
          />
        </Modale>
      )}
    </div>
  )
}

// ── Fenêtre de création / modification ───────────────────────────────────────

interface PropsFormulaire {
  /** null : création. */
  cabinet: CabinetQr | null
  onFermer: () => void
  /** Enregistré : tenue une fois la liste à jour (la fenêtre reste occupée jusque-là). */
  onEnregistre: (messages: string[]) => Promise<void>
}

const memesDomaines = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((d, i) => d === b[i])

function FormulaireCabinetQr({ cabinet, onFermer, onEnregistre }: Readonly<PropsFormulaire>) {
  const idBase = useId()
  const [nom, setNom] = useState(cabinet?.nom ?? '')
  const [identifiant, setIdentifiant] = useState(cabinet?.identifiant ?? '')
  // L'identifiant suit le nom tant qu'il n'a pas été saisi à la main (création seulement).
  const [identifiantSaisi, setIdentifiantSaisi] = useState(cabinet !== null)
  const [langue, setLangue] = useState<LangueCabinetQr>(cabinet?.langue ?? 'fr')
  const [domaines, setDomaines] = useState(cabinet?.domaines.join(', ') ?? '')
  const [erreur, setErreur] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)
  const fige = cabinet?.identifiantFige === true
  const identifiantPropre = identifiant.trim().toLowerCase()

  const changerNom = (valeur: string) => {
    setNom(valeur)
    if (!identifiantSaisi) setIdentifiant(proposerIdentifiantCabinetQr(valeur))
  }

  const enregistrer = async () => {
    if (occupe) return
    const nomPropre = nom.trim()
    if (!nomPropre) return setErreur(G.cabinets.nomRequis)
    if (!fige) {
      const v = validerIdentifiantCabinetQr(identifiantPropre)
      if (!v.ok) return setErreur(v.raison === 'reserve' ? G.cabinets.identifiantReserve : G.cabinets.identifiantFormat)
    }
    const analyse = analyserDomainesQr(domaines)
    if (analyse.invalides.length > 0) return setErreur(remplir(G.cabinets.domainesInvalides, { liste: analyse.invalides.join(', ') }))
    if (analyse.domaines.length > DOMAINES_MAX_QR) return setErreur(G.cabinets.domainesTrop)

    let modification: Partial<SaisieCabinetQr> | null = null
    if (cabinet) {
      modification = {}
      if (nomPropre !== cabinet.nom) modification.nom = nomPropre
      if (!fige && identifiantPropre !== cabinet.identifiant) modification.identifiant = identifiantPropre
      if (langue !== cabinet.langue) modification.langue = langue
      if (!memesDomaines(analyse.domaines, cabinet.domaines)) modification.domaines = analyse.domaines
      if (Object.keys(modification).length === 0) return onFermer()
    }

    setErreur(null)
    setOccupe(true)
    const r = cabinet && modification
      ? await modifierCabinetQr(cabinet.id, modification)
      : await creerCabinetQr({ nom: nomPropre, identifiant: identifiantPropre, langue, domaines: analyse.domaines })
    if (!r.ok) {
      setOccupe(false)
      return setErreur(messageEchecQr(r.code))
    }
    const horsDomaines = r.fichesHorsDomaines.map((f) => f.nom ?? G.fiche.ancien)
    // Enregistré : la fenêtre reste occupée (aucun nouvel envoi) jusqu'à la liste à jour, puis elle se ferme.
    await onEnregistre([
      cabinet ? G.cabinets.modifie : G.cabinets.cree,
      ...(horsDomaines.length > 0 ? [remplir(G.cabinets.fichesHorsDomaines, { noms: horsDomaines.join(', ') })] : []),
    ])
    setOccupe(false)
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void enregistrer() }} aria-busy={occupe}>
      <Champ id={`${idBase}-nom`} etiquette={G.cabinets.nom}>
        <input id={`${idBase}-nom`} value={nom} onChange={(e) => changerNom(e.target.value)} maxLength={200} required className={CLASSES_SAISIE_QR} />
      </Champ>
      <Champ
        id={`${idBase}-identifiant`}
        etiquette={G.cabinets.identifiant}
        aide={fige ? G.cabinets.identifiantFige : remplir(G.cabinets.identifiantAide, { apercu: apercuCheminCabinetQr(identifiantPropre) })}
      >
        <input
          id={`${idBase}-identifiant`} value={identifiant} disabled={fige} maxLength={40} autoComplete="off" spellCheck={false}
          aria-describedby={`${idBase}-identifiant-aide`}
          onChange={(e) => { setIdentifiantSaisi(true); setIdentifiant(e.target.value) }}
          className={`${CLASSES_SAISIE_QR} disabled:bg-[#EFEFEF] disabled:text-[#555555]`}
        />
      </Champ>
      <Champ id={`${idBase}-langue`} etiquette={G.cabinets.langue}>
        <select id={`${idBase}-langue`} value={langue} onChange={(e) => setLangue(e.target.value === 'pt' ? 'pt' : 'fr')} className={CLASSES_SAISIE_QR}>
          {LANGUES_CABINET_QR.map((l) => <option key={l} value={l}>{G.cabinets.langues[l]}</option>)}
        </select>
      </Champ>
      <Champ id={`${idBase}-domaines`} etiquette={G.cabinets.domaines} aide={G.cabinets.domainesAide}>
        <input
          id={`${idBase}-domaines`} value={domaines} onChange={(e) => setDomaines(e.target.value)} autoComplete="off" spellCheck={false}
          aria-describedby={`${idBase}-domaines-aide`} className={CLASSES_SAISIE_QR}
        />
      </Champ>

      {erreur && <Encadre ton="erreur">{erreur}</Encadre>}

      <div className="flex flex-col gap-3 sm:flex-row">
        <Bouton variante="principal" type="submit" disabled={occupe} className="flex-1">{cabinet ? G.enregistrer : G.cabinets.creer}</Bouton>
        <Bouton variante="secondaire" onClick={onFermer} disabled={occupe} className="flex-1">{G.annuler}</Bouton>
      </div>
    </form>
  )
}

// ── Rattachement des copropriétés sans cabinet ───────────────────────────────

interface PropsRattachement {
  cabinets: readonly CabinetQr[]
  coproprietes: readonly CoproprieteQr[]
  /** Rattachement fait : tenue une fois la liste à jour (la confirmation reste occupée jusque-là). */
  onFait: (rattachees: number) => Promise<void>
}

function RattachementQr({ cabinets, coproprietes, onFait }: Readonly<PropsRattachement>) {
  const idBase = useId()
  const [selection, setSelection] = useState<string[]>([])
  const [cabinetId, setCabinetId] = useState('')
  const [confirmer, setConfirmer] = useState(false)
  const [doublon, setDoublon] = useState<DoublonRenduQr | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)
  const cible = cabinets.find((c) => c.id === cabinetId) ?? null
  const changer = () => { setConfirmer(false); setDoublon(null) }

  const demander = () => {
    if (selection.length === 0 || !cible) return setErreur(G.cabinets.choisirAuMoinsUne)
    setErreur(null)
    setDoublon(null)
    setConfirmer(true)
  }

  const rattacher = async (drapeaux: { forcerDoublon?: true; confirmerDoublonProbable?: true } = {}) => {
    if (!cible || occupe) return
    setOccupe(true)
    const r = await rattacherCoproprietesQr(cible.id, selection, fetch, drapeaux)
    if (!r.ok) {
      setOccupe(false)
      setConfirmer(false)
      // Doublon avec une copropriété du cabinet (RG-08) : la montrer, et le choix possible (relecture 9).
      if (r.code === 'doublon' && r.doublon) {
        setErreur(null)
        return setDoublon(r.doublon)
      }
      setDoublon(null)
      return setErreur(messageEchecQr(r.code))
    }
    // Rattaché : la confirmation reste occupée (aucun nouvel envoi) jusqu'à la liste à jour.
    await onFait(r.rattachees)
    setOccupe(false)
    setConfirmer(false)
    setSelection([])
    setDoublon(null)
  }

  return (
    <Carte titre={remplir(G.cabinets.sansCabinet, { n: coproprietes.length })} sousTitre={G.cabinets.sansCabinetAide}>
      <div className="space-y-4">
        <ChoixCoproprietesQr
          legende={G.cabinets.choisirCopros} coproprietes={coproprietes} selection={selection}
          onChange={(ids) => { setSelection(ids); changer() }}
        />
        <Champ id={`${idBase}-cabinet`} etiquette={G.cabinets.rattacherA}>
          <select id={`${idBase}-cabinet`} value={cabinetId} onChange={(e) => { setCabinetId(e.target.value); changer() }} className={CLASSES_SAISIE_QR}>
            <option value="">{G.cabinets.choisirCabinet}</option>
            {cabinets.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
        </Champ>
        {erreur && <Encadre ton="erreur">{erreur}</Encadre>}
        {doublon && (
          <Encadre ton="avertissement">
            <p>{remplir(G.copropriete.doublon, { nom: doublon.copropriete.nom, ville: doublon.copropriete.ville || '—' })}</p>
            {doublon.certitude === 'certain' && doublon.critere !== 'nom_code_postal' && <p className="mt-1">{G.copropriete.doublonBloquant}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {doublon.certitude === 'certain' && doublon.critere === 'nom_code_postal' && (
                <Bouton variante="danger" petit disabled={occupe} onClick={() => { void rattacher({ forcerDoublon: true }) }}>{G.cabinets.pasDoublonRattacher}</Bouton>
              )}
              {doublon.certitude === 'probable' && (
                <Bouton variante="danger" petit disabled={occupe} onClick={() => { void rattacher({ confirmerDoublonProbable: true }) }}>{G.cabinets.rattacherQuandMeme}</Bouton>
              )}
            </div>
          </Encadre>
        )}
        {confirmer && cible ? (
          <div className="space-y-3">
            <Encadre ton="avertissement">{remplir(G.cabinets.rattachementAvertissement, { identifiant: cible.identifiant })}</Encadre>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Bouton variante="danger" disabled={occupe} className="flex-1" onClick={() => { void rattacher() }}>{G.cabinets.confirmerRattachement}</Bouton>
              <Bouton variante="secondaire" disabled={occupe} className="flex-1" onClick={() => setConfirmer(false)}>{G.annuler}</Bouton>
            </div>
          </div>
        ) : (
          <Bouton variante="secondaire" icone="immeuble" onClick={demander}>{G.cabinets.rattacher}</Bouton>
        )}
      </div>
    </Carte>
  )
}
