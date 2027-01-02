#!/usr/bin/env bash
# Build de production pour la CI, avec reprise CIBLÉE sur l'échec de téléchargement des polices Google.
#
# next/font/google télécharge les fichiers de police (fonts.gstatic.com) à chaque build. Quand ce téléchargement
# échoue, Turbopack s'arrête sur des dizaines d'erreurs « Can't resolve
# '@vercel/turbopack-next/internal/font/google/font' », sans rapport avec le code. Seul ce cas est relancé ;
# toute autre erreur de build fait échouer l'étape immédiatement.
#
# Solution d'attente : la correction de fond (polices auto-hébergées) est à valider avec Frédéric.
set -uo pipefail

# Mémoire de Node : le contrôle de types de next build dépassait la limite par défaut (environ 4 Go sur le runner)
# avec TypeScript 6 (« JavaScript heap out of memory », train #733 du 17/11/2026), puis 6 Go avec les derniers écrans
# du design final (6,3 Go mesurés le 27/12/2026). Les runners GitHub ont 16 Go.
# Une valeur déjà posée dans NODE_OPTIONS est gardée.
case " ${NODE_OPTIONS:-} " in
  *--max-old-space-size*) ;;
  *) export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--max-old-space-size=${MEMOIRE_BUILD_MO:-8192}" ;;
esac
echo "NODE_OPTIONS=${NODE_OPTIONS}"

# Commande de build : npm run build par défaut ; le déploiement passe « npx @opennextjs/cloudflare build »,
# qui lance lui-même next build (mêmes erreurs de polices).
COMMANDE="${COMMANDE_BUILD:-npm run build}"
TENTATIVES="${TENTATIVES_BUILD:-3}"
PAUSE_SECONDES="${PAUSE_BUILD_SECONDES:-30}"
JOURNAL="$(mktemp)"
trap 'rm -f "$JOURNAL"' EXIT

for tentative in $(seq 1 "$TENTATIVES"); do
  if bash -c "$COMMANDE" 2>&1 | tee "$JOURNAL"; then
    exit 0
  fi
  if ! grep -q "internal/font/google/font" "$JOURNAL"; then
    echo "::error::Build de production en échec (cause autre que le téléchargement des polices Google)."
    exit 1
  fi
  if [ "$tentative" -lt "$TENTATIVES" ]; then
    echo "::warning::Polices Google non téléchargées (tentative ${tentative}/${TENTATIVES}) : nouvelle tentative dans ${PAUSE_SECONDES} s."
    sleep "$PAUSE_SECONDES"
  fi
done

echo "::error::Polices Google toujours injoignables après ${TENTATIVES} tentatives."
exit 1
