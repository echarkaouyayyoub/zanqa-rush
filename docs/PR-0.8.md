# PR · El Jadida 0.8 — sprint urbain libre

## Intention
Intégration et révision de l'ajout A→B→A de la PR #8, à partir de la version 0.7 locale : seule activité accessible, une compétition contre trois IA dans les rues d'El Jadida. Données OSM embarquées ; conduite inertielle et différenciée, collisions, animation, son, caméra, façades, surfaces, carte et classement adaptés au repère urbain.

## Validation
- Node : 81/81 tests (anciens et nouveaux, dont données, géométrie, conduite, rendu, audio et UI ville).
- Godot 4.8 headless : 13 suites de régression et de ville, dont app, city08 et city_render08. Test de pilote natif sur parcours réel ; export PCK et chargement de contrôle.
- Banc indépendant : 20/21 IA terminent sur sept tirages et 6/7 pilotes externes contrôlés par commandes (pas test humain). Les délais et blocages ponctuels aux demi-tours restent à améliorer.
- Images du moteur 3D rendues sur EGL/Mesa logiciel ; pas de mesure de FPS sur GPU physique ni de test Android/Windows.

## Limites
Données OSM (ODbL), altitude plate, dimensions de chaussée adaptées, façades et hauteurs estimées, voitures originales inspirées des modèles de série. Simulation physique approximative et non homologuée. LAN historique inaccessible dans le nouveau mode. Voir docs/innovation.md et data/LICENCE-CITY.md.
