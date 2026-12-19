# Compétences des agents pour ZANQA RUSH

Les [sept fiches locales](../AGENTS.md) répartissent le travail entre les agents. Chaque agent vérifie son changement sur la même course d’El Jadida et indique ce qu’il a réellement testé. [Codex](https://developers.openai.com/codex/skills/) reconnaît les consignes locales placées dans `.agents/skills/<nom>/SKILL.md`.

## Domaines à couvrir

Le tableau relie les fichiers de référence du projet communautaire [EL4CTEO, version 2.0.0](https://github.com/EL4CTEO/godot-skills/commit/8da5d1602949421bc4d01958a8382d0a3801976a) aux vérifications propres au jeu. Cette version cible Godot 4.8, la version du moteur examinée ici.

| Spécialité et références | Preuve attendue |
| --- | --- |
| Conduite et [GDScript typé](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-gdscript/SKILL.md) | Comparer `native/race_sim.gd` et `src/sim.js` à 60 pas/s sur les mêmes commandes. Vérifier dérive, choc, recharge et chrono. |
| [3D](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-3d/SKILL.md) et [performances mobiles](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-performance/SKILL.md) | Comparer les mêmes virages en rendu Compatibility, compter les appels de dessin et mesurer le temps par image sur téléphone après 15 minutes. |
| [Réseau ENet](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-networking/SKILL.md) | Vérifier que l’hôte valide les commandes et calcule le classement. Tester à deux et à quatre, avec départ d’un invité et revanche. Évaluer le Bluetooth séparément. |
| [Audio](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-audio/SKILL.md) | Écouter le moteur, les changements de rapport et les chocs dans `native/sound.gd`. Contrôler la saturation, les boucles et la coupure du son. |
| [Tests de régression](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-testing-debug/SKILL.md) | Exécuter les tests autonomes de `native/tests/`. Compléter les essais sans affichage par une vérification visuelle et tactile. Le lanceur tiers cible GdUnit4, absent de ces tests. |
| [Exports](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-export-platforms/SKILL.md) | Contrôler les profils Linux, Windows et Android, puis vérifier qu’une course démarre sur chaque cible. Distinguer un paquet de ressources, un exécutable produit et une version testée sur appareil. |
| [Amélioration continue](innovation.md) | Auditer chaque cycle actif, proposer au moins trois améliorations mesurables et documenter les limites non résolues. |

## Sources complémentaires et précautions

- [Setcode, Godot Gamedev](https://github.com/setcodes/gamedev-skills/blob/096c224aa498a789fa99d476583029fcb9f538e1/skills/godot-gamedev/SKILL.md) complète la revue des scènes, des entrées et des transitions. Les documents de [Setcode](https://github.com/setcodes/gamedev-skills/blob/096c224aa498a789fa99d476583029fcb9f538e1/LICENSE) et d’[EL4CTEO](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/LICENSE) sont sous licence MIT. Conserver les notices lors d’une reprise de contenu substantielle.
- [TheDivergentAI, multijoueur](https://github.com/thedivergentai/Game-Dev-Agentic-Skills/blob/db004d74c40686ca2f7a35fe067b119a9cda593e/skills/godot-multiplayer-networking/SKILL.md) approfondit la correction des écarts entre clients. Consultation uniquement. Vérifier les obligations de sa [licence LGPL-3.0](https://github.com/thedivergentai/Game-Dev-Agentic-Skills/blob/db004d74c40686ca2f7a35fe067b119a9cda593e/LICENSE) avant de réutiliser du code.
- L’[installateur EL4CTEO](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/install/install.sh) peut supprimer des dossiers homonymes et créer des liens dans le profil utilisateur. Privilégier les consignes locales et relire les scripts avant toute exécution. Cette sélection repose sur la lecture des fichiers. Aucun installateur ni script tiers n’a été exécuté pour cette recherche.

## Vérification des exports sur la machine de développement

La procédure de `godot-export-platforms` a été appliquée avec les commandes de Godot 4.8 stable sur une copie temporaire. L’import et les trois exports de ressources `--export-pack` ont réussi. Chaque paquet du premier essai contient le circuit, les deux polices et leurs deux notices. Les scripts de test sont exclus.

| Commande vérifiée | Résultat local | Éléments manquants |
| --- | --- | --- |
| `--export-release Linux` | Échec, aucun exécutable | Modèles Linux x86-64 de Godot 4.8 stable |
| `--export-release Windows` | Échec, aucun fichier EXE | Modèles Windows x86-64 de Godot 4.8 stable |
| `--export-debug Android` | Échec, aucun fichier APK | Modèles Android 4.8 stable, JDK configuré, outils Android `platform-tools` et clé de débogage |

La prochaine vérification consiste à relancer ces commandes sur un environnement équipé, à contrôler les fichiers produits, puis à ouvrir chaque version sur son appareil cible.
