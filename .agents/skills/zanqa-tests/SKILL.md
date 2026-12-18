---
name: zanqa-tests
description: Tester les écrans, les commandes et le plaisir de conduite de ZANQA RUSH. Utiliser pour reproduire un défaut, vérifier un correctif ou préparer un essai avec des amis.
---

# Essais de jeu

1. Reproduire depuis un menu propre en notant appareil, version, commandes et comportement attendu. Vérifier le premier tour, le classement personnel et la revanche. Regrouper les retours humains séparément des tests simulés.
2. Avec les tests SceneTree du dépôt, envoyer une pression via le bouton réel, maintenir deux doigts distincts et glisser du gaz au frein. Vérifier une perte de focus et la reprise en solo puis en réseau.
3. Exécuter `node --test tests/*.test.mjs`, `node tools/bake.mjs`, puis `godot --headless --path native --script res://tests/test_app.gd`. Signaler les erreurs de script et les fuites au-delà du simple code de sortie. Utiliser `docs/game-design.md` pour les essais humains.

Consulter les références techniques Godot 4.8 en fonction du problème. Employer les commandes du dépôt pour les tests.

[godot-testing-debug](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-testing-debug/SKILL.md)
