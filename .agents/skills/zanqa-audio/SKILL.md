---
name: zanqa-audio
description: Vérifier et améliorer le son de ZANQA RUSH. Utiliser pour le régime du moteur, les transitions de vitesse, les pneus, les collisions et les interruptions Android.
---

# Son moteur

1. Suivre le chemin de la vitesse en km/h depuis les interfaces vers `native/sound.gd` ou `src/audio.js`. Maintenir les boucles sans réinitialiser l’oscillateur à chaque image. Tester la montée et la descente de rapport autour des seuils.
2. Alterner accélération, freinage, dérapage, boost puis pause. Vérifier la libération des voix après plusieurs revanches. Séparer la suspension de l’application et la préférence de mise en sourdine.
3. Exécuter `godot --headless --path native --script res://tests/test_app.gd`. Réserver les conclusions sur la saturation, le volume et la qualité du son à une écoute réelle. Noter les haut-parleurs ou le casque utilisés.

Consulter les références techniques Godot 4.8 en fonction du problème. Employer les commandes du dépôt pour les tests.

[godot-audio](https://github.com/EL4CTEO/godot-skills/blob/8da5d1602949421bc4d01958a8382d0a3801976a/skills/godot-audio/SKILL.md)
