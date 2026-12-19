# Production-car silhouette studies (0.7)

The new drivable vehicles are original procedural meshes, informed by real vehicle proportions. They are not licensed OEM CAD models, official digital replicas, or assets imported from any other game. The complex curves, details, interior, paint and lighting are stylised. Model identities are selections in the roster; the models themselves omit trademarks and manufacturer's badges. Body deformation and the damage system use simplified gameplay fields, not the detailed crash structure of the corresponding vehicles.

| Reference generation | Length | Body width (without mirrors) | Height | Wheelbase |
| --- | ---: | ---: | ---: | ---: |
| Volkswagen Golf VII GTI | 4268 mm | 1799 mm | 1442 mm | 2637 mm |
| BMW M3 (E46) coupé | 4492 mm | 1780 mm | 1372 mm | 2731 mm |
| Ford Mustang GT fastback (S550, 2015) | 4784 mm | 1915 mm | 1381 mm | 2720 mm |

Reference dimensions: [Volkswagen Newsroom — Golf VII GTI data](https://www.volkswagen-newsroom.com/en/vehicle-data-golf-7-gti-profile-20033), [BMW technical training — E46 M3 Complete Vehicle](https://bmwtechinfo.bmwgroup.com/tech_training_manual/ST041%20E46%20M%20Complete%20Vehicle.pdf), [Ford — 2015 Mustang technical specifications](https://media.ford.com/content/dam/fordmedia/North%20America/US/2015_Specs/2015_Mustang_Specs.pdf). Dimensions may vary by market, fitment and measurement method. In-game mirrors, independent bumper trim, lights, exhaust tips and wheel fitment may extend beyond the nominal body envelope.

Each model has distinct canopy/deck proportions, body shoulders, nose, grille, light clusters, rims, exhausts and pane geometry. The painted surfaces use smoothed normals and rounded bumper stations; the trim preserves crisp edges. The game uses the same model generator for WebGL and native Godot. Each vehicle has its own wheelbase, track widths and tyre radius for wheel steering/spin visualisation, its own fracture replacement facets and sparse bodywork deformation fields. Original ZR-27 remains available and is the fallback for an unrecognised model identity.
