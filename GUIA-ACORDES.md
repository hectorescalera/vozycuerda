# Guía práctica de Voz y Cuerdas: acordes

## ¿Qué hace el programa?

Voz y Cuerdas ayuda a organizar canciones y usarlas durante una presentación. Puedes guardar canciones con letra y acordes, ordenarlas en repertorios o listas para una celebración, y abrirlas para seguir la letra mientras tocas. También puedes cambiar el tono de una canción desde la app.

## Cómo escribir los acordes

Hay dos formas de introducir la letra y los acordes:

1. **Acordes encima de la letra:** escribe una línea de acordes y debajo la línea de letra correspondiente. Alinea cada acorde con el lugar donde debe sonar. Luego usa **Convertir / formatear** o guarda la canción.
2. **ChordPro:** escribe cada acorde entre corchetes, junto a la palabra donde debe sonar. Por ejemplo: `[C7maj]Camino contigo`.

La app convierte las líneas de acordes reconocidas a ChordPro, formato que asocia cada acorde con su posición en la letra.

## Acordes que reconoce al convertir

La conversión usa estas reglas:

- **Raíz:** una nota de `A` a `G`, con sostenido `#` o bemol `b` opcional: `C`, `F#`, `Bb`.
- **Nombres latinos:** también acepta `do`, `re`, `mi`, `fa`, `sol`, `la` y `si`, con `#` o `b` opcional. Por ejemplo, `do#` o `sib`. Los convierte a su nota equivalente.
- **Calidades:** `m`, `maj`, `sus`, `dim`, `aug` y `add`. Por ejemplo: `Am`, `Cmaj`, `Dsus4`, `Bdim`, `Cadd9`.
- **Extensiones numéricas:** se aceptan números después de la raíz o de una calidad: `D9`, `G13`, `Cmaj7`.
- **Séptima mayor:** puedes escribirla como `Cmaj7`, `CM7` o `C7maj`.
- **Una alteración numérica:** puedes agregar `b` o `#` seguido de un número: `C7b9`, `G7#5`.
- **Bajo alternativo:** puedes añadir `/` y una nota para indicar el bajo: `Cmaj7/G`, `D9/F#`.

Las letras de las raíces y las abreviaturas se reconocen sin distinguir entre mayúsculas y minúsculas, salvo que `M7` se usa como abreviatura de `maj7`; en cambio, `m7` significa menor.

### Ejemplos para conversión

```text
C7maj       D9       G13
Camino      contigo  con fe
```

La separación entre los acordes debe corresponder a su posición sobre la letra. Si una línea contiene una forma que no reconoce o no puede asociar con la letra de abajo, la app muestra un aviso para que la revises.

## Límites y recomendaciones

- La conversión admite **una alteración numérica** por acorde; por ejemplo, reconoce `C7b9`, pero no combinaciones como `C7b9#11`.
- No reconoce todas las abreviaturas de jazz; por ejemplo, `C7alt` no forma parte de las formas descritas arriba.
- En modo ChordPro, la app conserva el contenido escrito entre corchetes, pero no comprueba que cada símbolo sea una notación musical válida. Para cambiar el tono, usa raíces de nota reconocibles (`A`–`G`, con `#` o `b`).
- Para evitar dudas, usa las formas habituales como `Cmaj7`, `C7b9`, `D9` y `G13`.
