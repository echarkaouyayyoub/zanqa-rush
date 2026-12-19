# Développement de ZANQA RUSH

Le projet principal est `native/` sous Godot 4.8. Le prototype navigateur permet des essais rapides. Les deux versions réutilisent la géométrie générée à partir de `src/`. Les règles de conduite sont implémentées séparément et leurs résultats sont comparés.

Pour chaque tâche, lire la fiche correspondante dans `.agents/skills/`. En cas de changement transversal, suivre les vérifications des domaines concernés.

| Domaine | Compétence locale |
| --- | --- |
| Conduite, IA, tours et collisions | [zanqa-pilotage](.agents/skills/zanqa-pilotage/SKILL.md) |
| Géométrie, caméra et performances | [zanqa-rendu](.agents/skills/zanqa-rendu/SKILL.md) |
| Wi-Fi local, salons et classement | [zanqa-reseau](.agents/skills/zanqa-reseau/SKILL.md) |
| Bruitages, moteur et interruptions | [zanqa-audio](.agents/skills/zanqa-audio/SKILL.md) |
| Ergonomie et tests de régression | [zanqa-tests](.agents/skills/zanqa-tests/SKILL.md) |
| Amélioration continue, R&D et audit | [zanqa-innovation](.agents/skills/zanqa-innovation/SKILL.md) |
| Recherche de compatibilité et exports | [zanqa-export](.agents/skills/zanqa-export/SKILL.md) |

Utiliser la [sélection technique](docs/skills.md) comme référence. Les guides sont liés à une révision précise. Les tests de ce dépôt sont autonomes. Relire le code d’un nouvel outil avant son utilisation.

## Agent d’amélioration continue — obligatoire à chaque cycle

Au début et à la fin de chaque cycle de développement, attribuer un audit à l’agent `zanqa-innovation` (voir [carnet d’innovation](docs/innovation.md)). Il formule au moins trois propositions complémentaires, notamment une physique, une graphique/performance et une originale de gameplay. Évaluer les propositions et travailler en parallèle si la demande du joueur le permet, puis consigner les décisions et les vérifications. Cet agent intervient lors des sessions actives, pas en arrière-plan entre deux sessions.

## Validation

1. Conserver les changements de chaque fonctionnalité sur une branche dédiée et décrire les tests dans la pull request.
2. Générer les ressources avec `node tools/bake.mjs` avant de tester une scène. Éviter d’éditer les fichiers générés.
3. Préciser la plateforme, le matériel et le mode des tests. Distinguer un contrôle sans affichage, une course simulée, un essai sur deux appareils et une version prête pour une boutique.
4. Pour un nouveau décor, préciser ce qui vient de données géographiques et ce qui relève de la fiction. Documenter l’origine des ressources.
