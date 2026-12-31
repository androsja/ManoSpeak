# INSOR LSC Dictionary Progress Tracker

Generated from `diccionario-basico-lsc-insor-mineducacion.pdf` (PDF page = printed page + 52) cross-referenced with `mobile/assets/data/lsc_linguistic_catalog.json` and `mobile/assets/motions/drafts/`.

To refresh after authoring, approving, or publishing a sign:
```bash
python3 scripts/build-insor-dictionary-index.py
```

## Summary

- **Total INSOR entries:** 1184
- **Approved (`approved`):** 101
- **Legacy approved (`legacy_approved`):** 17
- **Drafts (`draft`):** 3
- **Pending / Blocked in catalog:** 0
- **Not started (`not_started`):** 1063

## Currently In Progress / Pending / Blocked

- **MARTES** — `draft` (`mobile/assets/motions/drafts/family/martes.authoring.json`) | I. HOMBRE > Tiempo: Días de la semana | INSOR p. 131 (PDF p. 183)
- **PAN** — `draft` (`mobile/assets/motions/drafts/food/pan.authoring.json`) | I. HOMBRE > Alimentación: Comidas, bebidas y afines | INSOR p. 70 (PDF p. 122)
- **VIERNES** — `draft` (`mobile/assets/motions/drafts/family/viernes.authoring.json`) | I. HOMBRE > Tiempo: Días de la semana | INSOR p. 132 (PDF p. 184)

## Progress by INSOR Thematic Section

| Thematic Section | Done | In Progress | Not Started | Total |
| --- | ---: | ---: | ---: | ---: |
| I. HOMBRE > Ser humano | 9 | 0 | 18 | 27 |
| I. HOMBRE > Cuerpo humano | 1 | 0 | 33 | 34 |
| I. HOMBRE > Fisiología | 4 | 0 | 25 | 29 |
| I. HOMBRE > Alimentación: Frutas y verduras | 0 | 0 | 30 | 30 |
| I. HOMBRE > Alimentación: Comidas, bebidas y afines | 3 | 1 | 44 | 48 |
| I. HOMBRE > Vestuario | 0 | 0 | 33 | 33 |
| I. HOMBRE > Aseo personal | 0 | 0 | 18 | 18 |
| I. HOMBRE > Salud | 1 | 0 | 25 | 26 |
| I. HOMBRE > Inteligencia | 5 | 0 | 16 | 21 |
| I. HOMBRE > Espacio | 2 | 0 | 12 | 14 |
| I. HOMBRE > Tiempo: Días de la semana | 4 | 2 | 1 | 7 |
| I. HOMBRE > Tiempo: Meses del año | 12 | 0 | 0 | 12 |
| I. HOMBRE > Tiempo: Expresiones de tiempo | 8 | 0 | 26 | 34 |
| I. HOMBRE > Cantidad: Números | 10 | 0 | 15 | 25 |
| I. HOMBRE > Cantidad: Expresiones de cantidad | 1 | 0 | 4 | 5 |
| I. HOMBRE > Características y sentimientos | 3 | 0 | 75 | 78 |
| II. SOCIEDAD > Familia y relaciones personales | 6 | 0 | 22 | 28 |
| II. SOCIEDAD > Actividades: Profesiones y oficios | 1 | 0 | 46 | 47 |
| II. SOCIEDAD > Actividades: Acciones y distracciones | 10 | 0 | 71 | 81 |
| II. SOCIEDAD > Deportes | 0 | 0 | 26 | 26 |
| II. SOCIEDAD > Entorno urbano: Ciudad | 0 | 0 | 49 | 49 |
| II. SOCIEDAD > Transporte | 1 | 0 | 28 | 29 |
| II. SOCIEDAD > Tecnología | 0 | 0 | 16 | 16 |
| II. SOCIEDAD > Hogar y vivienda | 1 | 0 | 83 | 84 |
| II. SOCIEDAD > Instituciones sociales: Administración, gobierno y comercio | 3 | 0 | 59 | 62 |
| II. SOCIEDAD > Educación: Entorno educativo | 1 | 0 | 45 | 46 |
| II. SOCIEDAD > Educación: Útiles escolares | 0 | 0 | 17 | 17 |
| II. SOCIEDAD > Religión | 0 | 0 | 20 | 20 |
| II. SOCIEDAD > Sanciones sociales y vicios | 0 | 0 | 15 | 15 |
| II. SOCIEDAD > Lenguaje y comunicación: Comunicación y afines | 6 | 0 | 34 | 40 |
| II. SOCIEDAD > Cultura sorda | 4 | 0 | 16 | 20 |
| II. SOCIEDAD > Calificar | 4 | 0 | 11 | 15 |
| II. SOCIEDAD > Interrogar | 5 | 0 | 9 | 14 |
| II. SOCIEDAD > Fórmulas de cortesía | 5 | 0 | 11 | 16 |
| III. ENTORNO NATURAL > Naturaleza | 0 | 0 | 21 | 21 |
| III. ENTORNO NATURAL > Animales | 6 | 0 | 32 | 38 |
| III. ENTORNO NATURAL > Geografía | 0 | 0 | 19 | 19 |
| III. ENTORNO NATURAL > Cualidades de objetos | 0 | 0 | 27 | 27 |
| III. ENTORNO NATURAL > Colores | 2 | 0 | 9 | 11 |
| Anexos | 0 | 0 | 2 | 2 |

## Next Signs to Continue (Partially Completed Sections)

Sections where Vozual already has approved signs, showing the next `not_started` INSOR entries in page order:

- **I. HOMBRE > Ser humano** (9/27): `BEBÉ` (p.6/PDF 58), `CADA-UNO` (p.6/PDF 58), `ELLAS-ELLOS` (p.7/PDF 59), `ELLOS-DOS/USTEDES-DOS` (p.7/PDF 59), `ÉL-ELLA` (p.7/PDF 59), `HOMBRE` (p.8/PDF 60) (+12 more)
- **I. HOMBRE > Cuerpo humano** (1/34): `BIGOTE` (p.17/PDF 69), `BOCA` (p.18/PDF 70), `BRAZO` (p.18/PDF 70), `CABELLO` (p.18/PDF 70), `CABEZA` (p.19/PDF 71), `CALVO` (p.19/PDF 71) (+27 more)
- **I. HOMBRE > Fisiología** (4/29): `ASUSTARSE` (p.31/PDF 83), `CAMINAR` (p.31/PDF 83), `CANSADO` (p.32/PDF 84), `CORRER` (p.33/PDF 85), `CRECER` (p.33/PDF 85), `DÉBIL` (p.33/PDF 85) (+19 more)
- **I. HOMBRE > Alimentación: Comidas, bebidas y afines** (3/48): `ACEITE` (p.57/PDF 109), `ÁCIDO` (p.57/PDF 109), `ALMUERZO` (p.58/PDF 110), `AREPA` (p.58/PDF 110), `AROMÁTICA/TÉ` (p.59/PDF 111), `ARROZ` (p.59/PDF 111) (+38 more)
- **I. HOMBRE > Salud** (1/26): `ACNÉ` (p.103/PDF 155), `ALGODÓN` (p.104/PDF 156), `CÁNCER` (p.104/PDF 156), `CIRUGÍA` (p.105/PDF 157), `DESMAYARSE` (p.105/PDF 157), `DIARREA` (p.106/PDF 158) (+19 more)
- **I. HOMBRE > Inteligencia** (5/21): `ATENCIÓN` (p.115/PDF 167), `CREER` (p.116/PDF 168), `DECIDIR` (p.116/PDF 168), `DEFENDER` (p.117/PDF 169), `DESCUBRIR` (p.117/PDF 169), `DUDAR` (p.117/PDF 169) (+10 more)
- **I. HOMBRE > Espacio** (2/14): `ABAJO` (p.125/PDF 177), `ADELANTE` (p.125/PDF 177), `ADENTRO` (p.126/PDF 178), `AFUERA` (p.126/PDF 178), `ARRIBA` (p.127/PDF 179), `CERCA` (p.128/PDF 180) (+6 more)
- **I. HOMBRE > Tiempo: Días de la semana** (4/7): `DOMINGO` (p.133/PDF 185)
- **I. HOMBRE > Tiempo: Expresiones de tiempo** (8/34): `A-VECES` (p.141/PDF 193), `AÑO` (p.143/PDF 195), `AÑO-PASADO` (p.143/PDF 195), `DE-PRONTO` (p.144/PDF 196), `DEPRONTO` (p.144/PDF 196), `DÍA` (p.145/PDF 197) (+20 more)
- **I. HOMBRE > Cantidad: Números** (10/25): `ONCE` (p.158/PDF 210), `CATORCE` (p.159/PDF 211), `DOCE` (p.159/PDF 211), `TRECE` (p.159/PDF 211), `DIECISIETE` (p.160/PDF 212), `DIECISÉIS` (p.160/PDF 212) (+9 more)
- **I. HOMBRE > Cantidad: Expresiones de cantidad** (1/5): `MÁS` (p.165/PDF 217), `MENOS` (p.166/PDF 218), `NADA` (p.167/PDF 219), `POCO` (p.167/PDF 219)
- **I. HOMBRE > Características y sentimientos** (3/78): `ABRAZAR` (p.169/PDF 221), `ABURRIDO` (p.170/PDF 222), `AMABLE` (p.171/PDF 223), `ÁGIL` (p.171/PDF 223), `AMAR/AMOR` (p.172/PDF 224), `AUTORITARIO` (p.172/PDF 224) (+69 more)
- **II. SOCIEDAD > Familia y relaciones personales** (6/28): `CASARSE/CASADO` (p.206/PDF 258), `CUÑADO` (p.207/PDF 259), `ESPOSO` (p.207/PDF 259), `FAMILIA` (p.207/PDF 259), `HIJO` (p.208/PDF 260), `HOGAR` (p.208/PDF 260) (+16 more)
- **II. SOCIEDAD > Actividades: Profesiones y oficios** (1/47): `ABOGADO` (p.219/PDF 271), `ACTIVIDAD` (p.220/PDF 272), `ACTOR` (p.220/PDF 272), `ARQUITECTO` (p.220/PDF 272), `ARTE` (p.221/PDF 273), `CAJERO` (p.221/PDF 273) (+40 more)
- **II. SOCIEDAD > Actividades: Acciones y distracciones** (10/81): `ABANDONAR` (p.239/PDF 291), `ABRIR` (p.240/PDF 292), `ACEPTAR` (p.240/PDF 292), `ACOMPAÑAR` (p.240/PDF 292), `ACOSTUMBRAR` (p.241/PDF 293), `AGREGAR` (p.241/PDF 293) (+65 more)
- **II. SOCIEDAD > Transporte** (1/29): `ACELERAR` (p.307/PDF 359), `AMBULANCIA` (p.307/PDF 359), `AVIÓN` (p.308/PDF 360), `BARCO` (p.308/PDF 360), `BICICLETA` (p.308/PDF 360), `BUS` (p.309/PDF 361) (+22 more)
- **II. SOCIEDAD > Hogar y vivienda** (1/84): `ALCOBA` (p.327/PDF 379), `ALICATE` (p.328/PDF 380), `ALMOHADA` (p.328/PDF 380), `APAGAR-LA-LUZ` (p.329/PDF 381), `APARTAMENTO` (p.329/PDF 381), `ARMARIO` (p.330/PDF 382) (+77 more)
- **II. SOCIEDAD > Instituciones sociales: Administración, gobierno y comercio** (3/62): `ADMINISTRAR` (p.369/PDF 421), `AHORRAR/AHORRO` (p.369/PDF 421), `ALCALDE` (p.370/PDF 422), `ASOCIACIÓN` (p.370/PDF 422), `BANDERA` (p.370/PDF 422), `BARATO` (p.371/PDF 423) (+53 more)
- **II. SOCIEDAD > Educación: Entorno educativo** (1/46): `BACHILLERATO` (p.395/PDF 447), `BIBLIOTECA` (p.395/PDF 447), `BILINGÜISMO` (p.396/PDF 448), `BIOLOGÍA` (p.396/PDF 448), `CALIFICACIÓN` (p.397/PDF 449), `CALIFICAR` (p.397/PDF 449) (+39 more)
- **II. SOCIEDAD > Lenguaje y comunicación: Comunicación y afines** (6/40): `ACONSEJAR` (p.443/PDF 495), `APARTE` (p.443/PDF 495), `CHISME` (p.444/PDF 496), `COMUNICAR/COMUNICACIÓN` (p.444/PDF 496), `CONTAR` (p.445/PDF 497), `CORREO` (p.445/PDF 497) (+28 more)
- **II. SOCIEDAD > Cultura sorda** (4/20): `ALFABETO-MANUAL` (p.463/PDF 515), `ASORVAL` (p.463/PDF 515), `AUDIOMETRÍA` (p.464/PDF 516), `AUDÍFONO` (p.464/PDF 516), `COPIAR` (p.465/PDF 517), `FENASCOL` (p.465/PDF 517) (+10 more)
- **II. SOCIEDAD > Calificar** (4/15): `CUIDADO` (p.473/PDF 525), `DIFÍCIL` (p.474/PDF 526), `FÁCIL` (p.474/PDF 526), `IMPORTANTE` (p.475/PDF 527), `IMPOSIBLE` (p.475/PDF 527), `MEJOR` (p.476/PDF 528) (+5 more)
- **II. SOCIEDAD > Interrogar** (5/14): `¿CÓMO SABER?` (p.479/PDF 531), `¿CUÁL-DE-LOS-DOS?` (p.480/PDF 532), `¿CUÁL?` (p.480/PDF 532), `¿DÓNDE?` (p.481/PDF 533), `¿PARA-QUÉ?` (p.481/PDF 533), `¿QUÉ-ES-ESO?` (p.482/PDF 534) (+3 more)
- **II. SOCIEDAD > Fórmulas de cortesía** (5/16): `AGRADECER/DECIRGRACIAS/GRACIAS A` (p.485/PDF 537), `BIENVENIDO` (p.486/PDF 538), `¿CÓMO-ESTÁ?` (p.488/PDF 540), `DE-NADA` (p.489/PDF 541), `DECIR-ADIÓS` (p.489/PDF 541), `DECIR-HOLA` (p.489/PDF 541) (+5 more)
- **III. ENTORNO NATURAL > Animales** (6/38): `ACUARIO` (p.505/PDF 557), `ANIMAL` (p.506/PDF 558), `ARAÑA` (p.506/PDF 558), `BALLENA` (p.506/PDF 558), `BURRO` (p.507/PDF 559), `CARACOL` (p.508/PDF 560) (+26 more)
- **III. ENTORNO NATURAL > Colores** (2/11): `AMARILLO` (p.543/PDF 595), `ANARANJADO` (p.543/PDF 595), `AZUL` (p.544/PDF 596), `CAFÉ` (p.544/PDF 596), `COLOR` (p.545/PDF 597), `GRIS` (p.545/PDF 597) (+3 more)
