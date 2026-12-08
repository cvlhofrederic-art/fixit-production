'use client'

// ── Vitfix Signal — constat amiable dégât des eaux : signature tracée à l'écran (BROUILLON soumis pour accord) ───
//
// Une zone par partie : chacun trace la sienne, avec le doigt ou la souris ; aucun moyen de « signer pour l'autre »
// (pas de copie d'une zone vers l'autre), et la zone peut rester vide — le document s'imprime alors pour être signé à
// la main, à égalité (décision c-04, relecture juridique du 07/12/2026, condition 15).
// L'image (PNG rogné au tracé) reste dans la page ouverte : elle n'est ni envoyée ni enregistrée sur l'appareil.
// Tracé repris de l'outil public existant (événements pointer, trait rond de 2,4 px).

import { useEffect, useRef } from 'react'
import { remplir } from '@/lib/coproprietaire/textes'
import type { PartieConstatDde } from '@/lib/vitfixsignal/constat-dde/formulaire'
import { TEXTES_CONSTAT_DDE } from '@/lib/vitfixsignal/constat-dde/textes'
import { CLASSES_LIEN_QR } from '@/components/vitfixsignal/apparence'

const t = TEXTES_CONSTAT_DDE.signature
const ENCRE = '#0a2a6b'
const MARGE = 6

/** Image PNG du tracé, rognée à son contour ; null si rien n'est tracé (ou si le navigateur ne sait pas lire la zone). */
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
  const rognee = document.createElement('canvas')
  rognee.width = x1 - x0
  rognee.height = y1 - y0
  const sortie = rognee.getContext('2d')
  if (!sortie) return null
  sortie.drawImage(zone, x0, y0, rognee.width, rognee.height, 0, 0, rognee.width, rognee.height)
  return rognee.toDataURL('image/png')
}

export interface PropsSignatureConstatDdeQr {
  partie: PartieConstatDde
  /** Une signature est tracée pour cette partie. */
  signee: boolean
  /** Nouveau tracé (image PNG) ou effacement (null). */
  onChange: (image: string | null) => void
}

export default function SignatureConstatDdeQr({ partie, signee, onChange }: Readonly<PropsSignatureConstatDdeQr>) {
  const zone = useRef<HTMLCanvasElement | null>(null)
  const trace = useRef<{ x: number; y: number } | null>(null)

  // La zone prend la taille affichée (et la densité de l'écran) à son premier affichage : le trait reste net.
  useEffect(() => {
    const c = zone.current
    const contexte = c?.getContext('2d')
    if (!c || !contexte) return
    const cadre = c.getBoundingClientRect()
    const densite = window.devicePixelRatio || 1
    c.width = Math.max(1, Math.round(cadre.width * densite))
    c.height = Math.max(1, Math.round(cadre.height * densite))
    contexte.scale(densite, densite)
  }, [])

  const position = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const cadre = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - cadre.left, y: e.clientY - cadre.top }
  }
  const commencer = (e: React.PointerEvent<HTMLCanvasElement>) => {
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
  const effacer = () => {
    const c = zone.current
    const contexte = c?.getContext('2d')
    if (c && contexte) {
      contexte.save()
      contexte.setTransform(1, 0, 0, 1, 0, 0)
      contexte.clearRect(0, 0, c.width, c.height)
      contexte.restore()
    }
    onChange(null)
  }

  const titre = remplir(t.titre, { partie })
  return (
    <div>
      <p className="mb-2 text-base font-semibold text-[#0D0D0D]">{titre}</p>
      <canvas
        ref={zone}
        role="img"
        aria-label={remplir(t.zone, { partie })}
        className="block h-28 w-full touch-none rounded-lg border-[1.5px] border-dashed border-[#858585] bg-[#FAFAFA]"
        onPointerDown={commencer}
        onPointerMove={tracer}
        onPointerUp={finir}
        onPointerCancel={finir}
      />
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4">
        <p role="status" className="text-sm text-[#555555]">{signee ? t.signee : t.vide}</p>
        {signee && <button type="button" className={CLASSES_LIEN_QR} onClick={effacer}>{t.effacer}</button>}
      </div>
    </div>
  )
}
