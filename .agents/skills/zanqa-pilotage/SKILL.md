---
name: zanqa-pilotage
description: Gérer la simulation, les adversaires et le classement de ZANQA RUSH. Utiliser pour les trajectoires, collisions, tours et recharges de nitro.
---

# Conduite et IA

1. Identifier dans `native/race_sim.gd` et `src/sim.js` la même règle de conduite. Garder les distances en mètres, la vitesse en m/s et la conversion en km/h dans l’interface. Utiliser des identifiants stables pour chaque voiture.
2. Reproduire le problème avec un flux d’entrées à 60 Hz. Examiner la jonction du circuit, le franchissement de ligne au milieu d’un pas et le cas d’un pilote déconnecté. Conserver le temps nul des pilotes hors délai.
3. Comparer la trajectoire des deux moteurs avec `godot --headless --path native --script res://tests/test_sim.gd` et `node --test tests/game.test.mjs`. Après un réglage volontaire, consigner le changement de chrono avant de réviser les valeurs attendues.

Consulter les références techniques Godot 4.8 en fonction du problème. Employer les commandes du dépôt pour les tests.

[godot-gdscript](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-gdscript/SKILL.md)
