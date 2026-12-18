// Avatars robot centralisés — chaque agent a son image dédiée dans public/
// Pattern : <img src="/{agent}-avatar.webp"> + borderRadius conditionnel
// `src` (Fixy, Léa) : image d'un autre logiciel pour un écran partagé, ex. les avatars du BTP Pro
// (lib/btp/agents/avatars.ts) dans la bulle Fixy et la Comptabilité d'une société. Sans `src` : image habituelle.

// ═══ FIXY — Robot jaune avec loupes (secrétaire IA, recherche) ═══
export function FixyAvatar({ size = 40, src }: { size?: number; src?: string }) {
  return (
    <img
      src={src ?? '/fixy-avatar.webp'}
      alt="Fixy — Secrétaire IA"
      width={size}
      height={size}
      style={{ width: size, height: size, objectFit: 'cover', borderRadius: size > 36 ? 12 : 8 }}
      draggable={false}
    />
  )
}

// ═══ MAX — Mascotte 3D : robot bleu, toge avocat, toque, lunettes, livre ═══
export function MaxAvatar({ size = 40 }: { size?: number }) {
  return (
    <img
      src="/max-avatar.webp"
      alt="Max — Expert-Conseil IA"
      width={size}
      height={size}
      style={{ width: size, height: size, objectFit: 'cover', borderRadius: size > 36 ? 12 : 8 }}
      draggable={false}
    />
  )
}

// ═══ LÉA — Robot 3D experte comptable ═══
export function LeaAvatar({ size = 40, src }: { size?: number; src?: string }) {
  return (
    <img
      src={src ?? '/lea-avatar.webp'}
      alt="Léa — Experte Comptable IA"
      width={size}
      height={size}
      style={{ width: size, height: size, objectFit: 'cover', borderRadius: size > 36 ? 12 : 8 }}
      draggable={false}
    />
  )
}

// ═══ ALFREDO — Robot détective steampunk gestionnaire emails ═══
export function AlfredoAvatar({ size = 40 }: { size?: number }) {
  return (
    <img
      src="/alfredo-avatar.png"
      alt="Alfredo — Gestionnaire Emails IA"
      width={size}
      height={size}
      style={{ width: size, height: size, objectFit: 'cover', borderRadius: size > 36 ? 12 : 8 }}
      draggable={false}
    />
  )
}

// ═══ TEMPO — Robot automatisations & tâches récurrentes ═══
export function TempoAvatar({ size = 40 }: { size?: number }) {
  return (
    <img
      src="/tempo-avatar.png"
      alt="Tempo — Agent Automatisations IA"
      width={size}
      height={size}
      style={{ width: size, height: size, objectFit: 'cover', borderRadius: size > 36 ? 12 : 8 }}
      draggable={false}
    />
  )
}
