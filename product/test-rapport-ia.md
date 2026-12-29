# Rapport IA — Scénarios de test manuels

5 scénarios couvrant la mise au propre par l'IA, le texte sans IA, l'édition et les anciens rapports.

Le rapport est remis au client, dans la langue de l'écran (français ou portugais). Le logiciel écrit l'introduction et la
conclusion avec ce qu'il connaît : le jour, l'adresse, l'artisan. Les travaux et les observations viennent de la seule
description de l'artisan. L'IA en corrige les accents, les accords et la ponctuation, et la répartit entre les deux. Si elle
ajoute, perd ou déplace un mot ou un nombre (hors petits mots : le, de, à…), son texte est écarté et la description est
reprise telle quelle.

---

## Scénario A — Chantier avec description (happy path)

1. Ouvrir l'app mobile `/pro/mobile`
2. Démarrer un ProofOfWork sur un booking existant
3. Remplir la description : "3 arbres elagués dans le jardin, branches évacuées, haie a tailler"
4. Prendre les photos avant/après + signature
5. Valider le ProofOfWork

**Vérifications :**
- ✅ Le booking passe à `completed`
- ✅ Un appel non-bloquant à `/api/rapport-ia` est déclenché
- ✅ En DB : `rapport_ia_source` = `'groq'`, `rapport_ia_genere_le` rempli, `rapport_ia_texte_brut` contient le JSON structuré
- ✅ Le bandeau vert "✨ Texte rédigé automatiquement" s'affiche dans la section proof
- ✅ Cliquer "Générer rapport PDF" → le PDF contient Contexte, Travaux réalisés, Conclusion, et Observations si la description en parle
- ✅ Le footer du PDF indique "Rapport généré automatiquement le [date]"
- ✅ Le texte a les mots de la description, dans le même ordre, accents et ponctuation corrigés ; sinon `rapport_ia_source` = `'fallback_structurel'` et la description est reprise telle quelle
- ✅ La haie reste « à tailler »
- ✅ Rien des notes du rendez-vous dans le rapport

---

## Scénario B — Chantier sans description (données minimales)

1. Créer un booking avec un service (ex: "Plomberie")
2. Démarrer un ProofOfWork sans remplir de description
3. Photos + signature → valider

**Vérifications :**
- ✅ `/api/rapport-ia` est appelé, mais pas l'IA : elle ne pourrait qu'inventer
- ✅ `rapport_ia_source` = `'fallback_structurel'` ; le PDF contient Contexte et Conclusion, sans « Travaux réalisés » ni « Observations »
- ✅ La prestation n'apparaît qu'en haut du PDF (« Service : Plomberie »)

---

## Scénario C — Groq indisponible (fallback)

1. Mettre une fausse valeur dans `GROQ_API_KEY` (ex: `gsk_FAKE`)
2. OU mettre `RAPPORT_IA_ACTIF=false` dans `.env.local`
3. Démarrer un ProofOfWork, avec une description → valider

**Vérifications :**
- ✅ La clôture du chantier fonctionne normalement (pas d'erreur)
- ✅ `rapport_ia_source` = `'fallback_structurel'`
- ✅ `rapport_ia_texte_brut` contient les données connues et la description telle quelle
- ✅ Le PDF est généré correctement avec le texte structurel
- ✅ Le bandeau affiche "Texte rédigé automatiquement" (même le fallback)
- ✅ Aucune erreur visible pour l'artisan

---

## Scénario D — Modification du texte IA (édition inline)

1. Compléter le Scénario A
2. Dans la section proof du booking complété, voir le bandeau vert
3. Cliquer "Modifier"
4. Les 4 champs s'ouvrent en édition (introduction, travaux, observations, conclusion)
5. Modifier le texte des travaux réalisés
6. Cliquer "Sauvegarder les modifications"

**Vérifications :**
- ✅ Les modifications sont sauvegardées en DB (`rapport_ia_texte_brut` mis à jour)
- ✅ `rapport_ia_source` passe à `'manuel'` (l'artisan a modifié)
- ✅ Cliquer "Générer rapport PDF" → le PDF contient le texte modifié
- ✅ Le bandeau reste visible après la sauvegarde

---

## Scénario E — Rapport rédigé avant le 29/12/2026

1. Dans l'onglet « Docs », ouvrir une intervention terminée avant cette date, dont le texte n'a jamais été modifié
2. Cliquer "Modifier", puis "Générer rapport PDF"

**Vérifications :**
- ✅ Le bandeau et le PDF montrent le même texte, dans la langue de l'écran : le jour, l'adresse, l'artisan et sa description
- ✅ Rien ne change en DB tant qu'il n'enregistre pas ; ensuite `rapport_ia_source` = `'manuel'`
- ✅ Un texte qu'il avait déjà modifié (`rapport_ia_source` = `'manuel'`) reste tel quel

---

## Notes pour les tests

- **GROQ_API_KEY** : déjà configurée dans `.env.local` (utilisée par Fixy et Léa)
- **RAPPORT_IA_ACTIF** : ajouter `RAPPORT_IA_ACTIF=true` dans `.env.local` pour activer
- **Logs** : surveiller les logs serveur pour `[rapport-ia]` en cas d'erreur Groq
- **Temps de réponse** : Groq (modèle de `lib/constants.ts`) répond en quelques secondes ; l'écran n'attend pas la réponse
- **Rétrocompatibilité** : si `rapport_ia_texte_brut` est null, le PDF utilise `p.description` comme avant
