# El Jadida · réseau urbain (0.10)

**© OpenStreetMap contributors** — [attribution et copyright](https://www.openstreetmap.org/copyright) ; données dérivées sous **Open Database License (ODbL) 1.0**.
[Texte de la licence](https://opendatacommons.org/licenses/odbl/1-0/).

## Source et emprise

Le jeu charge hors ligne un extrait réel d'OpenStreetMap téléchargé le 19 décembre 2026 depuis son [API cartographique 0.6](https://api.openstreetmap.org/api/0.6/map), en 16 tuiles rectangulaires. Chaque URL exacte et SHA-256 du XML source figure dans `source.tiles` de `data/city.geo.json`.

L'emprise complète correspond à celle proposée dans le code utilisateur (commit `2373f831a41aae00ab20ee470afc32f12e9c2c68`) :
**[-8.56, 33.19, -8.445, 33.278]** (ouest, sud, est, nord, WGS84), soit environ **10,69 × 9,79 km**, El Jadida et périphérie. Elle ne correspond pas à la limite administrative exacte de la ville.

- 7 420 géométries de voies ; 57 140 segments ; 52 774 nœuds utiles, dont 52 252 dans la plus grande composante topologique (99,01 %).
- Environ 1 032 km d'axes de voies et chemins cumulés, sans confondre cette longueur avec les dimensions de la carte.
- 10 884 empreintes de bâtiments, 1 876 surfaces (parcs, plages, zones agricoles et autres), murs historiques et repères cartographiés.
- Trait de côte complet dans l'emprise, un polygone de terre calculé à partir de la côte orientée.

## Transformations et limites

- Déduplication par identifiants OSM de nœuds et de ways. Créer une jonction seulement si le nœud est commun dans les données ; les intersections dessinées sans nœud commun ne créent pas de liaison topologique. Les extrémités coupées par le cadre utilisent des nœuds synthétiques de frontière. Les petites composantes disjointes restent dans l'extrait ; les départs et arrivées accessibles se basent sur le réseau principal.
- Projection locale équirectangulaire, X vers l'est, Z vers le sud. Origine à l'avenue Mohammed VI (longitude -8,4996542, latitude 33,2496777), comme la version 0.7. Pas de données topographiques ni de couches d'altitude : le relief et les ponts ne sont pas reproduits en 3D à leur altitude réelle.
- Les chemins, pistes et passages piétons traversables dans la compétition fictive peuvent être élargis : en 0.9, chaussée minimale de 5,8 / 9,5 / 12,5 m selon la catégorie, plus des accotements praticables de 0,4 / 0,65 / 0,75 m de chaque côté. Ces largeurs de jeu ne modifient pas les axes ni les données OSM brutes. Les emprises bâties qui empiètent sur ces surfaces sont retaillées ou, exceptionnellement, omises. Les escaliers cartographiés, corridors, zones en projet, accès privés/fermés et restrictions d'accès explicites sur voies motorisées ne sont pas retenus. Les chaussées sont ouvertes dans les deux sens dans ce jeu. Ce n'est pas un système de navigation automobile réelle ni un itinéraire routier autorisé.
- Largeurs mesurées si renseignées, autrement estimées à partir de la catégorie ou du nombre de voies. Le graphe ne modélise pas toutes les restrictions et obstacles à la circulation réelle. 
- Les coordonnées et empreintes existantes viennent de la carte. Les hauteurs non renseignées, matériaux, détails de façade, mobilier, signalétique, végétation restent des interprétations artistiques. Cette base ne contient pas de phototextures ni de capture Google Maps.
- Sur les 7 420 voies, 2 181 sont munies d’une valeur OSM de surface : les valeurs renseignées sont regroupées en six catégories de simulation et les 5 239 voies sans valeur reçoivent par défaut l’asphalte. Ce défaut est une estimation, pas une observation réelle. Les accotements gardent leur propre comportement.
- Les métadonnées d'édition d'OpenStreetMap (utilisateurs, UID, changesets, etc.) ne sont pas réutilisées.

## Régénérer

Télécharger les 16 XML depuis les URLs listées dans `data/city.geo.json` et vérifier leurs SHA-256 si une reproduction exacte est souhaitée. Les données OSM évoluent ; une récupération ultérieure peut modifier la carte.

```sh
python3 tools/import-city-osm.py --bbox -8.56 33.19 -8.445 33.278 /chemin/des/16-extraits/*.osm
node tools/prepare-city.mjs
node tools/bake.mjs
node tools/build.mjs
```

`data/city.geo.json` contient la base licenciée. `tools/prepare-city.mjs` génère les représentations identiques côté navigateur et Godot (`src/el-jadida-data.js` et `native/generated/city.json`). L'importateur Overpass `tools/import-city.mjs` historique est conservé pour ses tests et pour les graphes routiers simples ; le nouveau rendu utilise l'import XML avec empreintes et surfaces.

Conserver la mention d'OpenStreetMap et les notices de licence lorsque les données ou cartes produites sont distribuées.
