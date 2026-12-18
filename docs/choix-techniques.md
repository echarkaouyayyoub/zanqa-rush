# Quel moteur pour ZANQA RUSH ?

**Décision recommandée pour Windows, Linux et Android** — Un seul projet **Godot 4 stable**, avec **GDScript typé** pour la conduite, les concurrents, les menus et la logique réseau. Commencer par le Wi-Fi local. Ajouter le Bluetooth avec une petite couche propre à chaque système. Garder la démo JavaScript jouable pendant la transition.

Le premier test du choix sera concret. Un téléphone Android et un PC devront terminer la même course, obtenir le même classement et lancer une revanche. Puis un téléphone devra pouvoir héberger la partie sans PC. Ce document présente le plan du portage. Les résultats mesurés ci-dessous portent uniquement sur la simulation JavaScript.

## Comparaison pour ce jeu

Le coût de migration tient compte du code à réécrire, de la création des circuits et de la maintenance des trois versions. Il s’agit d’une appréciation de projet, sans estimation de délai.

| Solution | Atout pour cette course | Coût et risque |
| --- | --- | --- |
| **Godot 4 et GDScript typé** | Éditeur de scènes 3D et exports [Windows, Linux et Android](https://docs.godotengine.org/en/stable/about/list_of_features.html). [Licence MIT](https://godotengine.org/license/). Le [typage](https://docs.godotengine.org/en/stable/tutorials/scripting/gdscript/static_typing.html) aide à détecter des erreurs et permet certaines optimisations. | **Moyen à élevé.** Porter la conduite, le rendu et l’interface. Préparer l’[export Android](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_android.html) dès la première course. Le Bluetooth reste à intégrer. |
| **Godot avec Rust en complément** | [godot-rust](https://godot-rust.github.io/book/) permet de remplacer une boucle de calcul coûteuse par une bibliothèque native via GDExtension, tout en gardant les scènes. | **Supplémentaire.** Projet communautaire, versions à vérifier et binaires à compiler et tester pour chaque plateforme et architecture. Réserver ce travail à un problème mesuré. |
| **Bevy et Rust** | [Bevy](https://bevy.org/) cible les trois systèmes. Son architecture par entités et composants convient aux simulations qui traitent de nombreux objets. | **Élevé.** Réécrire le jeu en Rust et mettre en place les outils de création de circuits, la [compilation Android](https://bevy.org/learn/migration-guides/0-14-to-0-15/) et les interfaces natives. Le projet documente des [ruptures de compatibilité](https://bevy.org/learn/migration-guides/introduction/). |
| **Unity 6 et C#** | Éditeur 3D, [exports pour les trois systèmes](https://docs.unity3d.com/6000.0/Documentation/Manual/system-requirements.html) et [extensions Java/Kotlin](https://docs.unity.com/en-us/engine/6000.0/manual/platform-specific/android/developing/plugins-for/plugin-types/java-source-plugins). Bon choix si l’équipe maîtrise déjà Unity. | **Moyen à élevé.** Même portage de la logique et du contenu. Vérifier les [conditions de Unity Personal](https://unity.com/products/unity-personal) pour la diffusion. Aucun avantage Bluetooth décisif ici. |
| **JavaScript, WebGL et Node.js** | Démo immédiatement partageable sur le Wi-Fi. Un navigateur suffit à chaque pilote. | **Faible pour les essais.** L’hébergement actuel dépend de Node.js. [Web Bluetooth](https://developer.chrome.com/docs/capabilities/bluetooth) place la page dans le rôle de client BLE en contexte sécurisé. Deux pages seules ne fournissent pas le duel Bluetooth recherché. |

Godot offre le meilleur compromis pour construire des circuits en 3D et itérer avec une petite équipe. Commencer par le [rendu Compatibility](https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html) pour élargir la gamme de téléphones testables. Sur les appareils récents, comparer le rendu Mobile à scène et résolution identiques avant de retenir un second profil graphique.

## La vitesse de Rust changerait-elle la course ?

Rust convient aux calculs intensifs. Dans Godot, les [fonctions internes du moteur](https://docs.godotengine.org/en/stable/tutorials/performance/cpu_optimization.html) gardent la même vitesse quel que soit le langage qui les appelle. Réécrire la conduite en Rust apporterait peu si le téléphone passe l’essentiel du temps à dessiner les bâtiments ou les ombres.

**Mesure de départ sur la démo** — La simulation de quatre voitures pilotées par l’ordinateur a pris **1,17 µs par pas** en médiane des moyennes par course. Le 95ᵉ centile de ces moyennes atteint **1,45 µs**. Cela concerne uniquement la boucle de calcul, sans dessin, audio, entrées physiques ni réseau. On ne peut en déduire ni la fluidité sur Android, ni un classement entre les moteurs.

Protocole reproductible pour la version mesurée de `src/sim.js` (début du SHA-256 `3d6152eb835a`). Linux x64, Xeon Platinum 8573C, Node.js 24.24.0, cinq courses de chauffe puis trente courses de 5 972 pas. Exécuter depuis la racine du projet.

```sh
node --input-type=module <<'JS'
import './src/sim.js';
const bots = Sim.colors.slice(0, 4).map((color, i) =>
  ({ id: String(i), name: 'Pilote' + i, color, bot: true }));
function run() {
  const state = Sim.create(bots);
  let n = 0;
  const start = performance.now();
  while (state.phase !== 'finished' && ++n <= 20000) Sim.step(state, {}, 1 / 60);
  if (state.phase !== 'finished') throw Error('Course inachevée');
  return (performance.now() - start) * 1000 / n;
}
for (let i = 0; i < 5; ++i) run();
const us = Array.from({ length: 30 }, run).sort((a, b) => a - b);
console.log({ mediane_us: (us[14] + us[15]) / 2, p95_us: us[28] });
JS
```

**Règle d’adoption de Rust proposée** — Sur Android, tester pendant 15 minutes un export optimisé avec quatre voitures, le même circuit et les mêmes commandes. Mesurer séparément la simulation, le dessin et les échanges réseau. Viser 60 images/s sur PC et 30 images/s stables sur le téléphone de référence, soit 16,7 et 33,3 ms par image. Si la simulation seule dépasse régulièrement 2 ms par pas après optimisation et compromet ces objectifs, comparer la fonction la plus lente en GDScript et en Rust, appels entre langages compris. Conserver Rust seulement si le gain se retrouve dans le jeu complet.

## Architecture cible et ordre du portage

1. **Conserver la référence jouable.** Extraire de `src/sim.js` les points de piste, secteurs, zones de recharge et paramètres de conduite en JSON. Enregistrer des séquences de commandes et les résultats attendus aux virages, aux chocs et à l’arrivée. Convertir les modèles procéduraux en [glTF/GLB](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/available_formats.html) ou les reconstruire dans Godot. Les scripts de rendu et l’interface HTML nécessitent une adaptation.
2. **Porter une course solo complète.** Séparer la simulation à pas fixe de 60 Hz des scènes 3D et de la caméra. Comparer les trajectoires et les chronos aux enregistrements puis tester le clavier et le tactile. Produire un export pour chaque système avant d’ajouter un deuxième circuit.
3. **Partager une seule simulation en réseau.** Le joueur hôte, sur PC ou téléphone, valide les commandes et calcule le classement. Les clients envoient leurs commandes numérotées. Ils anticipent leur propre mouvement et lissent celui des autres entre les états reçus, initialement 20 fois par seconde. Pour le Wi-Fi, utiliser [ENet sur UDP](https://docs.godotengine.org/en/stable/tutorials/networking/high_level_multiplayer.html). Garantir la livraison des départs et résultats, ignorer les positions dépassées. Le serveur Web HTTP existant et le nouveau protocole ENet ne communiquent pas directement.
4. **Isoler le Bluetooth.** Réutiliser les mêmes messages de jeu sur un flux RFCOMM avec une longueur par message et un identifiant de service commun. Commencer par deux téléphones via un [module Godot en Kotlin](https://docs.godotengine.org/en/stable/tutorials/platform/android/android_plugin.html) et les [sockets Android](https://developer.android.com/develop/connectivity/bluetooth/connect-bluetooth-devices). Ajouter ensuite deux adaptateurs natifs, [Winsock sur Windows](https://learn.microsoft.com/en-us/windows/win32/bluetooth/bluetooth-and-socket) et [BlueZ sur Linux](https://github.com/bluez/bluez/blob/master/doc/org.bluez.ProfileManager.rst). Vérifier chaque combinaison d’appareils, l’appairage et la reconnexion, Wi-Fi et données mobiles coupés. Le Bluetooth ne doit jamais bloquer le mode solo.

Les [essais à mener avant la bêta](recherche.md) complètent ces étapes, notamment pour les autorisations Android et les courses à quatre.
