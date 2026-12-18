'use client'

// ── Vitfix Signal — constat amiable dégât des eaux : signature tracée à l'écran (BROUILLON soumis pour accord) ───
//
// Une zone par partie : chacun trace la sienne, avec le doigt ou la souris ; aucun moyen de « signer pour l'autre »
// (pas de copie d'une zone vers l'autre), et la zone peut rester vide — le document s'imprime alors pour être signé à
// la main, à égalité (décision c-04, relecture juridique du 07/12/2026, condition 15).
// L'image (PNG rogné au tracé) reste dans la page ouverte : elle n'est ni envoyée ni enregistrée sur l'appareil.
// Corrections du 08/12/2026 : la zone redessine l'image déjà tracée quand elle est remontée (« Précédent » puis
// « Suivant », « Modifier mes réponses ») — sans cela la zone paraissait vide alors que la signature partait dans le
// document — et reprend sa taille affichée quand la fenêtre change ou que le téléphone tourne, sans perdre le tracé.
// Tracé repris de l'outil public existant (événements pointer, trait rond de 2,4 px).
// Vague de correction de la tâche 16 du constat Signal'Eau (audit du lot 2) : densité de la zone bornée (B4), et zone en
// lecture seule quand elle porte la signature reçue par un lien (M2) : ni tracé ni effacement, seulement son retrait.
// Correction du tour 1 (S1) : l'image est réduite quand son tracé dépasse le plafond d'une signature de lien (zone plus
// haute que 112 px avec une grande police) ; sans cela l'envoi de la personne invitée était refusé à chaque essai.

import { useEffect, useRef } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import { DENSITE_SIGNATURE_MAX, SIGNATURE_HAUTEUR_MAX, SIGNATURE_LARGEUR_MAX } from '@/lib/vitfixsignal/constat-dde/formes'
import type { PartieSignalEau } from '@/lib/vitfixsignal/signaleau/modele'
import { TEXTES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/textes'
import { CLASSES_LIEN_QR } from '@/components/vitfixsignal/apparence'

const t = TEXTES_CONSTAT_DDE.signature
const ENCRE = '#0a2a6b'
const MARGE = 6

/**
 * Image PNG du tracé, rognée à son contour, puis réduite dans ses proportions si elle dépasse le plafond d'une
 * signature (SIGNATURE_LARGEUR_MAX × SIGNATURE_HAUTEUR_MAX), jamais agrandie ; null si rien n'est tracé (ou si le
 * navigateur ne sait pas lire la zone).
 */
export function imageSignatureConstatDde(zone: HTMLCanvasElement): string | null {
  const contexte = zone.getContext('2d')
  if (!contexte || zone.width === 0 || zone.height === 0) return null
  const { width: l, height: h } = zone
  const pixels = contexte.getImageData(0, 0, l, h).data
  let x0 = l
  let y0 = h
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < l; x++) {
      if (pixels[(y * l + x) * 4 + 3] === 0) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  if (x1 < x0) return null
  x0 = Math.max(0, x0 - MARGE)
  y0 = Math.max(0, y0 - MARGE)
  x1 = Math.min(l, x1 + MARGE)
  y1 = Math.min(h, y1 + MARGE)
  const largeur = x1 - x0
  const hauteur = y1 - y0
  const echelle = Math.min(1, SIGNATURE_LARGEUR_MAX / largeur, SIGNATURE_HAUTEUR_MAX / hauteur)
  const rognee = document.createElement('canvas')
  rognee.width = Math.min(SIGNATURE_LARGEUR_MAX, Math.max(1, Math.round(largeur * echelle)))
  rognee.height = Math.min(SIGNATURE_HAUTEUR_MAX, Math.max(1, Math.round(hauteur * echelle)))
  const sortie = rognee.getContext('2d')
  if (!sortie) return null
  sortie.drawImage(zone, x0, y0, largeur, hauteur, 0, 0, rognee.width, rognee.height)
  return rognee.toDataURL('image/png')
}

export interface PropsSignatureConstatDdeQr {
  partie: PartieSignalEau
  /** Une signature est tracée pour cette partie. */
  signee: boolean
  /** Image déjà tracée (celle rendue par onChange), à redessiner quand la zone est remontée ou change de taille. */
  image?: string | null
  /** Nouveau tracé (image PNG) ou effacement (null). */
  onChange: (image: string | null) => void
  /**
   * Signature reçue par un lien (constat Signal'Eau) : la zone la montre sans pouvoir la changer. Un trait ajouté ou un
   * nouveau tracé passerait sinon pour la signature de la personne invitée. Textes donnés par l'outil ; `onRetirer`
   * est appelé à la place de `onChange`, une fois la zone vidée.
   */
  recue?: { etat: string; retirer: string; onRetirer: () => void }
}

export default function SignatureConstatDdeQr({ partie, signee, image = null, onChange, recue }: Readonly<PropsSignatureConstatDdeQr>) {
  const zone = useRef<HTMLCanvasElement | null>(null)
  const trace = useRef<{ x: number; y: number } | null>(null)
  // Dernière image connue : ce que la zone doit montrer après un remontage ou un changement de taille.
  const derniere = useRef<string | null>(image)
  useEffect(() => {
    derniere.current = image
  }, [image])

  // La zone prend la taille affichée (et la densité de l'écran) : le trait reste net. Changer la taille d'un canvas le
  // vide : l'image connue est alors redessinée, entière et centrée, réduite si la zone est devenue plus petite qu'elle.
  useEffect(() => {
    let tour = 0
    const ajuster = () => {
      const c = zone.current
      const contexte = c?.getContext('2d')
      if (!c || !contexte) return
      const cadre = c.getBoundingClientRect()
      const densite = Math.min(window.devicePixelRatio || 1, DENSITE_SIGNATURE_MAX)
      const largeur = Math.max(1, Math.round(cadre.width * densite))
      const hauteur = Math.max(1, Math.round(cadre.height * densite))
      // Même taille (défilement sur téléphone : la barre d'adresse se replie) : rien à refaire, le tracé est intact.
      if (c.width === largeur && c.height === hauteur) return
      c.width = largeur
      c.height = hauteur
      contexte.scale(densite, densite)
      const source = derniere.current
      if (!source) return
      const ceTour = ++tour
      const dessin = new Image()
      dessin.onload = () => {
        // Un autre changement de taille est arrivé entre-temps : c'est lui qui redessine.
        if (ceTour !== tour) return
        const l0 = dessin.width / densite
        const h0 = dessin.height / densite
        const echelle = Math.min(1, cadre.width / l0, cadre.height / h0)
        const l = l0 * echelle
        const h = h0 * echelle
        contexte.drawImage(dessin, (cadre.width - l) / 2, (cadre.height - h) / 2, l, h)
      }
      dessin.src = source
    }
    ajuster()
    window.addEventListener('resize', ajuster)
    return () => window.removeEventListener('resize', ajuster)
  }, [])

  const position = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const cadre = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - cadre.left, y: e.clientY - cadre.top }
  }
  const commencer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (recue) return
    const contexte = e.currentTarget.getContext('2d')
    if (!contexte) return
    trace.current = position(e)
    e.currentTarget.setPointerCapture?.(e.pointerId)
    contexte.fillStyle = ENCRE
    contexte.beginPath()
    contexte.arc(trace.current.x, trace.current.y, 1.1, 0, 2 * Math.PI)
    contexte.fill()
  }
  const tracer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const contexte = e.currentTarget.getContext('2d')
    if (!contexte || !trace.current) return
    const p = position(e)
    contexte.lineWidth = 2.4
    contexte.lineCap = 'round'
    contexte.lineJoin = 'round'
    contexte.strokeStyle = ENCRE
    contexte.beginPath()
    contexte.moveTo(trace.current.x, trace.current.y)
    contexte.lineTo(p.x, p.y)
    contexte.stroke()
    trace.current = p
  }
  const finir = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!trace.current) return
    trace.current = null
    onChange(imageSignatureConstatDde(e.currentTarget))
  }
  const vider = () => {
    const c = zone.current
    const contexte = c?.getContext('2d')
    if (c && contexte) {
      contexte.save()
      contexte.setTransform(1, 0, 0, 1, 0, 0)
      contexte.clearRect(0, 0, c.width, c.height)
      contexte.restore()
    }
  }
  const effacer = () => {
    vider()
    onChange(null)
  }
  const retirer = () => {
    vider()
    recue?.onRetirer()
  }

  const titre = remplir(t.titre, { partie })
  return (
    <div>
      <p className="mb-2 text-base font-semibold text-[#0D0D0D]">{titre}</p>
      <canvas
        ref={zone}
        role="img"
        aria-label={remplir(t.zone, { partie })}
        className={`block h-28 w-full rounded-lg border-[1.5px] border-dashed border-[#858585] bg-[#FAFAFA] ${recue ? '' : 'touch-none'}`}
        onPointerDown={commencer}
        onPointerMove={tracer}
        onPointerUp={finir}
        onPointerCancel={finir}
      />
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4">
        <p role="status" className="text-sm text-[#555555]">{recue?.etat ?? (signee ? t.signee : t.vide)}</p>
        {recue && <button type="button" className={CLASSES_LIEN_QR} onClick={retirer}>{recue.retirer}</button>}
        {signee && !recue && <button type="button" className={CLASSES_LIEN_QR} onClick={effacer}>{t.effacer}</button>}
      </div>
    </div>
  )
}
