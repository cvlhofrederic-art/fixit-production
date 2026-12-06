# Base géographique du concelho d'Águeda

Date : 06/12/2026. Demande de Frédéric (cahier « SEO local — Concelho de Águeda ») : recenser toutes les localités du
concelho, les rattacher à leur freguesia actuelle et historique, et s'en servir pour le SEO d'Águeda sans pages satellites.

- Données : `data/seo/agueda-localidades.json` (généré, ne pas éditer à la main).
- Construction : `node scripts/seo/agueda-localidades.mjs` ; `--verifier` échoue si le fichier ne correspond plus aux sources.
- Sources figées : `fontes/` (instantanés du 06/12/2026, un fichier par source, voir plus bas).
- Lecture en TypeScript : `lib/data/agueda-localidades.ts` (tests et scripts seulement, pas dans les pages : 160 Ko).
- Garde-fous : `tests/seo/agueda-localidades.test.ts`.
- Mots-clés : `docs/seo/agueda-palavras-chave/`.

## Ce que la base sert à faire, et ce qu'elle ne fait pas

**Aucune page par localité ni par freguesia.** L'autocomplétion Google ne renvoie aucune requête « service + freguesia » ni
« service + lugar » à Águeda (700 requêtes, `docs/seo/agueda-palavras-chave/`), le site a déjà refusé les pages par freguesia
et les listes de villages (instructions du 13/10/2026, §3.2), et Google range ces séries dans les « doorway pages ». Les petits
lieux restent donc dans les sections de leur freguesia, sur les pages existantes, et seulement quand un fait les justifie.

La base sert à :

1. **vérifier chaque lieu que les pages nomment** : un test confronte les aldeias citées dans les sections de freguesias des
   pages de service d'Águeda et les cartes « Freguesias » de la page ville à la base (le lieu existe, dans la freguesia de la
   section). Il a trouvé en production « Gandra » au lieu de « Gândara » (lugar de Valongo do Vouga) : le texte reprenait la
   graphie de la ficha du projet de recuperação de la Câmara, alors que sa page « Lugares », les CTT (3750-825) et la
   Wikipédia écrivent « Gândara » : corrigé. Les cartes « Freguesias » de la page ville déclarent leurs lieux dans le test
   (`LUGARES_DAS_CARTAS`) ;
2. **écrire du contenu local sourcé** : les sections « Desafios de construção » et « Freguesias » de `/pt/cidade/agueda/`
   avaient sept textes sans source (pavilhões industriais à moderniser, humidade das caves, amplitude térmica et
   isolamento, festivais, restauro et iluminação pública du centre, « canalização adaptada » à Fermentelos, électriciens de
   Recardães) ; elles reprennent maintenant les faits sourcés des pages de service (part de floresta par freguesia et point
   culminant du PMDFCI 2021-2030, faixas de gestão de combustível, Pateira, incêndios de 2024, zones industrielles) ;
3. **contrôler la freguesia d'un chantier réel** saisi dans `data/seo/local-proof.json` (champ `freguesia`, lieu-dit compris) :
   le nom doit exister dans la base (variantes d'accent et d'écriture reconnues) ; c'est ainsi que les villages entreront
   dans les pages, par de vrais travaux.

## Sources (consultées le 06/12/2026)

| Code | Source | Rôle | Fichier |
|---|---|---|---|
| `camara` | [Câmara Municipal de Águeda](https://www.cm-agueda.pt/pages/84), pages des 20 freguesias (rubrique « Lugares », pages 84 à 103) | liste officielle des lugares par freguesia historique | `fontes/camara-municipal-lugares.json` |
| `ctt` | Désignations postales des CTT du concelho, relevé de [postalcodes.pt](https://www.postalcodes.pt/concelho/01-01) (3 pages) | codes postaux ; le bloc 3750-xxx du premier code donne la freguesia historique en zone rurale | `fontes/ctt-designacoes-postais.json` |
| `osm` | [OpenStreetMap](https://www.openstreetmap.org/copyright) par l'API Overpass : `place=*` et `landuse=industrial` nommés dans chaque freguesia (polygones `admin_level=8`) | coordonnées, type de lieu, freguesia actuelle | `fontes/osm-lugares.json` |
| `wikipedia` | pt.wikipedia.org, section « Lugares » des articles de freguesia (noms seulement) | confirmation, lieux de plus | `fontes/wikipedia-lugares.json` |
| `documentos` | [Déclaration environnementale AAE433](https://apambiente.pt/sites/default/files/_SNIAMB_Avaliacao_Gestao_Ambiental/AAE/Declaracoes_ambientais/DA%20AAE433%20PP%20Parque%20Empresarial%20do%20Casar%C3%A3o.pdf) (APA) et [hasta pública des lots](https://www.cm-agueda.pt/cmagueda/uploads/writer_file/document/9101/hasta_publica_programa_procedimento.pdf) (Câmara) | existence du Parque Empresarial do Casarão | lien dans `references` |
| `lei-25-a-2025` | [Lei n.º 25-A/2025](https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/legislacao/diplomas_legislativos/Documents/lei-25-a-2025.pdf) | les 15 freguesias en vigueur depuis les autárquicas de 2025 | — |
| `pedido` | liste de Frédéric (cahier du 06/12/2026), classée par freguesia historique | contrôle : jamais comptée comme confirmation | `fontes/pedido-2026-12-06.json` |

INE et DGT (CAOP 2025) : les limites de freguesia d'OSM au Portugal viennent de la CAOP ; le code du município (0101,
DICOFRE 0101xx) est celui de l'INE. Aucun fichier propre n'a été relevé pour ces deux sources.

Licences : les coordonnées et rattachements tirés d'OSM sont sous licence ODbL 1.0 (© OpenStreetMap contributors) ; la base,
qui en dérive, est diffusée sous la même licence (`license_note` du fichier). De Wikipédia, seuls des noms de lieux sont repris.

## Règles de construction

- **Une fiche par lieu et par freguesia historique.** Les variantes d'écriture d'un même lieu sont fusionnées en alias
  (accents, « S. » / « São », « d' » / « de », pluriels, coquilles d'une source) ; la forme affichée est celle de la Câmara,
  sinon des CTT, sinon d'OSM.
- **`verified`** : au moins deux familles de sources indépendantes placent le lieu dans la même freguesia, et aucune ne le
  place ailleurs. Familles : les listes (Câmara et Wikipédia, qui ne comptent que pour une : la section « Lugares » de la
  Wikipédia reprend souvent la page de la Câmara : mêmes noms, dans le même ordre, pour la plupart des freguesias), les CTT, OSM,
  les documents officiels. Pour les CTT, seul compte un code dont le bloc correspond à la freguesia ; ces blocs sont déduits
  de l'ensemble des désignations rurales : ils prouvent un voisinage postal, pas un rattachement officiel.
- **Homonymes** (même nom, freguesias différentes) : fiches distinctes ; le slug nu revient à la fiche la mieux établie, les
  autres prennent le nom de leur freguesia (`borralha-aguada-de-baixo`).
- **Lieux à cheval** cités par deux freguesias pour un même lieu (preuve dans `note`) : une seule fiche, avec
  `other_historical_parishes`.
- **Écarts faibles** (dans `note`, sans bloquer `verified`) : code postal dans le bloc d'une freguesia voisine alors que la
  Câmara, OSM ou Wikipédia confirment ; Wikipédia qui range un lieu dans l'autre freguesia de la même union de 2013 à 2025.
- **Lieux connus du seul OSM dans une union actuelle** : freguesia historique déduite du lugar le plus proche, noté à vérifier.
- **Trofa** : `trofa-agueda`, alias « Trofa (Águeda) », note « ne pas confondre avec le município da Trofa (distrito do Porto) ».
  L'autocomplétion confirme que les internautes ajoutent « agueda » pour les distinguer.
- **Écartés** (liste dans `excluded`) : 9 lieux marqués « lugar extinto » par Wikipédia (tous à Valongo do Vouga) ; la Zona
  Industrial de Oiã (Oliveira do Bairro, polygone OSM qui touche Fermentelos) ; 3 « Espaço Atividades Economicas » sans nom
  (Belazaima do Chão, Barrô, Agadão).

## Comptes

| | Nombre |
|---|---|
| Fiches au total | **319** |
| Concelho | 1 |
| Freguesias en vigueur | **15** (11 freguesias simples + 4 uniões) |
| Freguesias historiques (avant 2013) | **20** (les 11 simples + 9 fiches « former_parish » des 4 uniões) |
| Lieux (hors concelho et freguesias) | **294**, dont 193 vérifiés et 101 à vérifier |
| — ville | 1 (Águeda) |
| — bourgs (`town`) | 4 (Aguada de Cima, Fermentelos, Mourisca do Vouga, Valongo do Vouga) |
| — villages (`village`) | 16 |
| — hameaux (`hamlet`) | 114 |
| — quartiers (`neighbourhood`) | 16 |
| — lieux-dits (`locality`) | 19 |
| — lieux sans type OSM (`place`) | 118 (cités par la Câmara, les CTT ou Wikipédia, absents d'OSM : souvent des hameaux) |
| — zones d'activités (`industrial_area`) | **6** (Giesteira, EN 1 Norte, EN 1 Sul, Parque Empresarial do Casarão, EAE de Fermentelos, EAE de Travassô) |
| Avec code postal / avec coordonnées | 187 / 175 |

Les types `village`, `hamlet`, `locality`, `neighbourhood` sont ceux d'OSM (`type_source: "osm"`), pas une classification
officielle : le Portugal n'en publie pas sous le niveau de la freguesia.

### Par freguesia historique (lieux, dont vérifiés)

Agadão 17 (16) · Aguada de Baixo 13 (5) · Aguada de Cima 33 (19) · Águeda 34 (20) · Barrô 2 (2) · Belazaima do Chão 7 (6) ·
Borralha 23 (2) · Castanheira do Vouga 14 (12) · Espinhel 9 (7) · Fermentelos 5 (1) · Lamas do Vouga 5 (2) · Macieira de
Alcoba 4 (4) · Macinhata do Vouga 24 (18) · Óis da Ribeira 1 (1) · Préstimo 23 (21) · Recardães 21 (16) · Segadães 6 (4) ·
Travassô 5 (4) · Trofa 7 (5) · Valongo do Vouga 35 (24). Zones d'activités à part (6, dont 4 vérifiées).

Barrô, Fermentelos et Óis da Ribeira : la page de la Câmara ne cite que la sede (et Carqueijo à Barrô) ; les quatre autres lieux de Fermentelos viennent du seul OSM.

## Liste de Frédéric : contrôle

- 179 noms (169 distincts) : **tous retrouvés** dans la base. Les 10 noms qu'elle donne dans deux freguesias sont des lieux à
  cheval (une fiche) ou des homonymes (deux fiches) : Póvoa de São Domingos, Póvoa do Vale do Trigo, Paredes, Randam, Vascos,
  Pedaçães (à cheval) ; Vale do Lobo, Redonda, Salgueiro, Aldeia (homonymes).
- « Aguieira » (à rattacher) : **Valongo do Vouga** (Câmara, CTT 3750-761, OSM, Wikipédia).
- « Borralha » classée à Aguada de Baixo : c'est bien un **second lieu** (désignation CTT 3750-031, bloc d'Aguada de Baixo),
  distinct de Borralha, siège de la freguesia (3750-851) ; à confirmer sur place (une seule source indépendante).
- Variantes fusionnées avec les sources : Povinha → Povinho, Chouzinha → Chousinha, Serrascosa → Quinta da Serrascosa,
  Vale Égua → Vale de Égua, Cabeço Cão → Cabeço do Cão, Lanhezes → Lanheses, Moitedo → Moutedo, Santa Rita → Lavagadas
  (« Luvegadas (Santa Rita) » chez les CTT), Mesa → Mesa do Vouga, Póvoa das Laceiras → Póvoa da Laceira.

## Localités découvertes en plus de la liste

115 lieux, hors zones d'activités, que la liste ne donne pas dans leur freguesia (Aguieira, qu'elle donne « à rattacher »,
compte comme donnée) : les 20 sièges de freguesia (la liste ne les reprend pas comme lieux) et 95 autres. Parmi ces 95,
11 sont homonymes d'une autre fiche de la base : 6 d'un lieu que la liste cite dans une autre freguesia (Urgueira et Veiga
à Águeda ; Brejo et Lomba à Borralha ; Carvalhal et Foz à Macinhata do Vouga) et 5 d'un lieu qu'elle ne cite nulle part
(Outeiro à Aguada de Cima, Águeda et Valongo do Vouga ; Casais à Borralha et à Valongo do Vouga). Zones d'activités absentes
de la liste : Parque Empresarial do Casarão, EAE de Fermentelos, EAE de Travassô. Liste obtenue en croisant
`fontes/pedido-2026-12-06.json` avec la base, freguesia historique par freguesia historique. * = à vérifier :

- **Aguada de Baixo** : Bicarenho*, Póvoa da Bruxa*, Póvoa da Raposa*, Póvoa do Nascido*, Póvoa do Salgueiro*, Vale do Mouro*,
  Vidoeiro*
- **Aguada de Cima** : Bairro de Santa Eulália*, Cabeço da Igreja*, Cabeço de Lama*, Miragaia*, Outeiro*, Póvoa do Teso*,
  Teso*, Vila*
- **Águeda** : Alagoa*, Alagoa Oriente*, Ameal, Barril*, Caldeireiro*, Cimo da Aldeia*, Lapas de São Pedro*, Ninho de Águia,
  Outeiro*, Pessegueiro*, Quinta do Atalho*, Regote*, São Pedro, Urgueira*, Vale de Erva, Vale Durão*, Vale Verde, Veiga*,
  Venda Nova*
- **Belazaima do Chão** : Belazaima-a-Velha, Cabeço Santo*, Cepos
- **Borralha** (absente de la liste) : Agueiro*, Alteiralto*, Alto do Vale do Grou*, Amaínho*, Brejo*, Candam, Carrasqueira*,
  Casais*, Casarão*, Castelo*, Castinceira*, Catraia*, Chapado*, Horta Velha*, Lomba*, Machuqueira*, Nova Borralha*,
  Pinheirais*, Redolho*, São Tiago*, Vale do Forno*, Vista*
- **Castanheira do Vouga** : Falgueirinho*, Fontao* (graphie OSM, peut-être « Fontão »)
- **Espinhel** : Pista do Salgueiró*, Quinta do Morangal*
- **Fermentelos** : Bico*, Cepo Mouro*, Coção*, Porto da Minhoteira*
- **Lamas do Vouga** : Vila Verde*
- **Macinhata do Vouga** : Arrôta da Moita*, Carvalhal*, Cova*, Foz*, Mata do Carvoeiro*, Póvoa*
- **Préstimo** : Bairro Doutor Correia de Sousa*
- **Recardães** : Além da Ponte*, Corga*, Quinta do Barão*
- **Segadães** : Barrosinha, Carvalhais*, Vale*
- **Travassô** : Travassô de Cima*
- **Trofa** : Carrasqueiras*, São Sebastião*
- **Valongo do Vouga** : A-do-Fernando*, Casais*, Cavadinhas*, Covão*, Outeiro*, Picadas*, Quintã*, Quinta da Loba*,
  Val Covo*, Vale das Figueiras*, Vale de Silvares*

## Doublons supprimés

Aucun doublon dans le fichier : 33 lieux portent des variantes fusionnées en alias (champ `aliases`), et 13 lieux à cheval sur
deux freguesias n'ont qu'une fiche (Póvoa de São Domingos, Póvoa do Vale de Trigo, Vale do Grou, Paredes, Sardão, Corça,
Casarão, Vascos, Pedaçães, Junqueiro, Randam, Raso de Paredes, Carvalhal da Portela). Les accents ne donnent jamais deux
fiches : « Agueda », « Belazaima do Chao » sont des alias.

Homonymes gardés distincts (13) : Foz, Lomba, Borralha, Outeiro (trois), Vale do Lobo, Urgueira, Veiga, Brejo, Casais,
Redonda, Carvalhal, Salgueiro, Aldeia.

## À vérifier (101)

- **Câmara et Wikipédia seulement** (48) : la liste de la Wikipédia reprend probablement celle de la Câmara ; ni code postal
  dans le bloc de la freguesia ni nœud OSM dans la freguesia (Vouga, à Lamas do Vouga, a un code du bloc de Macinhata).
  Borralha 14 (une seule désignation postale pour toute l'ancienne freguesia), Aguada de Cima 11, Macinhata do Vouga 5,
  Valongo do Vouga 5, Águeda 4, Aguada de Baixo 4, Lamas do Vouga 2, Segadães 2, Travassô 1.
- **Une seule famille de sources concordante** (45) : 21 que seul OSM connaît (8 à Águeda, quartiers et hameaux de la ville ;
  4 sur les rives de la Pateira à Fermentelos ; les EAE de Fermentelos et de Travassô ; 7 dans la serra et les vallées, à
  Belazaima do Chão, Castanheira do Vouga, Macinhata do Vouga et Valongo do Vouga), 11 que seule la Câmara cite (6 à
  Borralha), 7 que seule la Wikipédia cite, 4 que seuls les CTT connaissent mais que la liste de Frédéric cite aussi (Côvo,
  Borralha d'Aguada de Baixo, Marnel, Horta Nova), et 2 dont le code postal tombe hors du bloc de la freguesia (Alto do Rio,
  Raso de Paredes : « une seule source concordante »).
- **Seulement Wikipédia, homonyme possible** (3) : Urgueira et Veiga rangées à Águeda, Casais à Valongo do Vouga ; les lieux
  connus de ce nom sont à Macieira de Alcoba, Valongo do Vouga et Borralha.
- **Freguesia historique déduite du lieu le plus proche** (5) : Pista do Salgueiró et Quinta do Morangal (Espinhel), Bairro
  Doutor Correia de Sousa (Préstimo), Além da Ponte et Quinta do Barão (Recardães) : OSM ne donne que l'union.

La liste complète, avec le motif de chaque fiche, est dans le champ `to_verify` ; `node scripts/seo/agueda-localidades.mjs`
l'affiche. Une vérification sur place, par Frédéric ou l'équipe, suffit à lever chaque point : corriger alors la source
concernée dans `fontes/` (ou y ajouter une note), relancer le script, puis les tests.

## Mettre la base à jour

1. Relever la source qui a changé et remplacer son fichier dans `fontes/` (même format, date de consultation à jour).
2. `node scripts/seo/agueda-localidades.mjs` : relire les avertissements, les divergences et la liste « À VÉRIFIER ».
3. `node node_modules/vitest/vitest.mjs run tests/seo/agueda-localidades.test.ts`.
