# Guía práctica de Voz y Cuerdas

Voz y Cuerdas sirve para organizar canciones, preparar listas para presentaciones y consultar letras y acordes desde un atril en pantalla. Esta guía resume las funciones principales y las reglas para importar canciones y escribir acordes.

## 1. Inicio y repertorios

En la pantalla inicial puedes entrar a una de estas secciones:

- **Misas:** cantos organizados por parte de la misa, como Entrada, Gloria, Ofertorio y Comunión.
- **Religioso/Gral:** canciones religiosas que no pertenecen a una parte específica de la misa.
- **Eventos:** música para otros eventos y géneros.

Puedes elegir **Modo Solista** o **Modo Trío**. El nombre de bienvenida se puede cambiar tocándolo.

## 2. Biblioteca de canciones

En la biblioteca puedes:

- Buscar por título o tono y filtrar por género.
- Cambiar el orden entre **Nombre** y **Género**.
- Al ordenar por **Nombre**, ver las canciones agrupadas por inicial: A–Z, **Ñ** y **#** para títulos que empiezan con otros caracteres.
- Abrir una canción para verla en el atril, editarla o añadirla a un set list.

La búsqueda y los filtros se aplican a las canciones visibles. Si ordenas por género, se conserva esa vista y no se muestran encabezados alfabéticos.

## 3. Crear o editar una canción

Al agregar o editar una canción puedes indicar el título, la categoría y el tono base. Para cantos de misa también puedes seleccionar la parte correspondiente. En **Detalles opcionales** puedes añadir género, artista, cejilla y notas.

Escribe la letra y los acordes de una de estas formas:

1. **Acordes arriba de la letra:** pon los acordes en una línea y la letra debajo, alineando cada acorde con el lugar donde debe sonar. Usa **Convertir / formatear** para convertirlos; la vista previa muestra el resultado.
2. **ChordPro:** escribe cada acorde entre corchetes justo antes de la palabra donde debe sonar. Ejemplo: `[C7maj]Camino contigo`.

Los botones rápidos insertan acordes según el tono elegido. Los botones `[INTRO]`, `[ESTROFA]`, `[CORO]` y `[PUENTE]` insertan etiquetas de sección.

El formulario puede guardar un borrador local mientras editas, pero para guardar los cambios de la canción debes pulsar **Guardar canción**. Al editar también puedes eliminarla.

## 4. Acordes reconocidos al convertir

La conversión de acordes escritos sobre la letra reconoce:

- **Raíces:** notas de `A` a `G`, con sostenido `#` o bemol `b`: `C`, `F#`, `Bb`.
- **Nombres latinos:** `do`, `re`, `mi`, `fa`, `sol`, `la`, `si`, también con `#` o `b`: `do#`, `sib`.
- **Calidades:** `m`, `maj`, `sus`, `dim`, `aug`, `add`: `Am`, `Cmaj`, `Dsus4`, `Bdim`, `Cadd9`.
- **Extensiones:** números como `D9`, `G13`, `Cmaj7`, `Am7/9`.
- **Séptima mayor:** `Cmaj7`, `CM7`, `C7maj` o `C7M`.
- **Semidisminuidos:** admite alteración entre paréntesis, como `Bm7(b5)`.
- **Alteraciones:** `b` o `#` más un número: `C7b9`, `G7#5`, `E7/b9`.
- **Bajo alternativo:** `/` seguido de una nota, como `Cmaj7/G` o `D9/F#`.
- **Terminación con guion:** se conserva una forma como `Am6-`.

`M7` o `7M` indican séptima mayor; `m7` indica acorde menor. También se aceptan formas comunes con paréntesis alrededor de alteraciones y acordes entre paréntesis en una línea.

La app elimina al importar o convertir el carácter invisible U+200B que algunos editores añaden a las líneas. Si una forma de acorde no se reconoce, revisa el aviso de conversión.

### Límites de notación

- No están cubiertas todas las abreviaturas ni combinaciones de jazz. Por ejemplo, `C7alt` y `C7b9#11` no se reconocen al convertir.
- En modo ChordPro, el texto entre corchetes se conserva, pero la app no valida que cada símbolo sea una notación musical correcta.
- Para transponer, usa raíces reconocibles (`A`–`G`, con `#` o `b`).

## 5. Importar y exportar canciones

Abre **Banco de canciones** desde la biblioteca o el editor.

### Formato sencillo

Escribe el título en la primera línea, seguido por los acordes y la letra. Separa cada canción con al menos cinco líneas vacías:

```text
MI CANCIÓN
G       D7      G
Letra de ejemplo





OTRA CANCIÓN
Em      C
Otra letra
```

Al importar con este formato, se asignan provisionalmente tono `C` y categoría `Eventos`; edítalos después si corresponde. La vista previa muestra qué canciones se agregarán y permite confirmar o cancelar.

### Formato completo

También se acepta el formato detallado que exporta la app, con campos como título, tono, categoría, parte, artista y cejilla. El ID que incluye la exportación permite reconocer canciones al volver a importar. Las coincidencias por ID se omiten por defecto; puedes elegir actualizarlas en la vista previa.

## 6. Set lists y presentaciones

Puedes crear set lists, añadir canciones desde la biblioteca, cambiar su nombre y guardar los cambios. En la configuración puedes permitir canciones repetidas y, para set lists de misa, elegir el tiempo litúrgico y las secciones visibles.

Pulsa **Iniciar Presentación en Atril** para abrir las canciones del set list. En el atril puedes:

- Avanzar o retroceder entre canciones.
- Subir o bajar el tono en semitonos.
- Aumentar o reducir el tamaño de letra.
- Iniciar o detener el auto-scroll y ajustar su velocidad.
- Editar o compartir el enlace de una canción.

## 7. Herramientas

- **Afinador cromático:** usa el micrófono para medir la nota y si está baja, alta o afinada. También ofrece tonos de referencia para las seis cuerdas de guitarra estándar y control de volumen.
- **Grabadora de ensayos:** graba y reproduce audio en el dispositivo y permite descargarlo. La grabación no se sube a la nube; la duración depende del almacenamiento disponible.

## 8. Guardado y sincronización

Los cambios se guardan localmente en el dispositivo. Si la sincronización está configurada, puedes usar **Sincronizar** para compartir repertorio entre dispositivos con la cuenta del dueño. Los cambios pendientes se conservan localmente si no hay conexión y se pueden sincronizar después.
