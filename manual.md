# Manual de Usuario: Constructor Moodle Cuestionarios (v2.0)

Bienvenido al manual de uso de **Constructor Moodle Cuestionarios**, una extensión de navegador diseñada específicamente para ayudar al profesorado (especialmente de FP: DAW, DAM, ASIR, etc.) a generar, editar, revisar, anonimizar y exportar cuestionarios para Moodle usando Inteligencia Artificial (**Groq** o **Google Gemini**).

---

## 1. Requisitos previos y configuración inicial

Antes de empezar a generar preguntas, asegúrate de configurar el motor de IA en el panel lateral de la extensión:

1. Haz clic en el **icono de la extensión** en la barra del navegador para abrir el panel lateral.
2. Despliega la sección **Motor IA Gratuita (Groq / Gemini)**.
3. Selecciona tu proveedor:
   * **Groq** (por defecto, con `openai/gpt-oss-120b`): muy rápido y gratuito.
   * **Google Gemini** (ej. `gemini-3.5-flash-lite`): ideal si trabajas con bloques grandes de código o prefieres modo JSON estricto.
4. Introduce tu **API Key** (se guarda automáticamente en tu navegador de forma local).

---

## 2. Cargar archivos de estudio o prácticas

En la parte superior del panel lateral puedes subir uno o varios documentos (`.pdf`, `.php`, `.js`, `.sql`, `.html`, `.css`, `.txt`, etc.) que servirán como base para las preguntas.

### Configurar cada archivo
Una vez cargados los archivos, aparecerán en la lista con tres controles individuales:

* **Selector de enfoque**:
  * **Teoría**: genera preguntas conceptuales sin bloques de código.
  * **Código**: genera preguntas técnicas basadas en fragmentos reales de programación (PHP, JS, SQL, etc.).
  * **Práctica (anon.)**: pensado para subir entregas o prácticas de alumnado. **Antes de enviar el texto a la IA**, la extensión limpia automáticamente en tu propio navegador emails, DNI/NIE, teléfonos y cabeceras típicas (`Autor:`, `Alumno:`, `Nombre:`, `Apellidos:`). Además, indica a la IA que ignore cualquier otro dato personal residual.
* **Número de preguntas (`Preg:`)**: define cuántas preguntas exactas se deben generar a partir de ese archivo. El **Total preguntas** se recalcula solo.
* **Botón `✕`**: elimina ese archivo concreto de la lista sin tener que vaciar todos los demás.

---

## 3. Configuración del test

En la sección **Configuración del Test** puedes ajustar las reglas generales del examen:

* **Categoría / Unidad**: nombre de la categoría en el Banco de preguntas de Moodle (ej. `Test-UT01-PHP`). También se usará como título al crear un cuestionario automáticamente en tu curso.
* **Total preguntas (auto por archivo)**: muestra el total que se generará según la suma de tus archivos (o el número manual si no has cargado archivos).
* **Selección aleatoria de tipos**: mezcla aleatoriamente los tipos de pregunta seleccionados.
* **Nota por pregunta**: puntuación por defecto para cada pregunta (ej. `1`, `0.5`, `2`).
* **Penalizar fallos (%)**: si activas la casilla, los fallos restarán el porcentaje indicado en las exportaciones Moodle XML y GIFT.
* **Tipos de pregunta (Moodle)**: marca los formatos que quieres permitir:
  * Opción múltiple (`multichoice`)
  * Verdadero / Falso (`truefalse`)
  * Respuesta corta (`shortanswer`)
  * Emparejamiento (`matching`)
  * Rellenar hueco (`cloze`)

> **Tip:** Si quieres revisar o retocar las instrucciones antes de enviarlas a la IA, despliega **3. Ver / Editar prompt antes de enviar**.

---

## 4. Generar preguntas

1. Pulsa el botón azul **⚡ Generar Preguntas**.
2. En la parte inferior, el **Diagnóstico Técnico** te irá informando del progreso y confirmará cuando las preguntas estén listas.
3. Las preguntas se acumulan en tu **banco local** (pestaña del banco) y no se pierden aunque cierres el panel.

---

## 5. Vista Examen Moodle / Editor

Pulsa el botón verde **👁️ Vista Examen Moodle / Editar** para abrir una pestaña completa con el aspecto visual de un cuestionario real de Moodle.

### Qué puedes hacer en el Editor:
* **Ver el enfoque de cada pregunta**: cada tarjeta muestra una etiqueta clara (`📖 Teoría`, `💻 Código`, `🧪 Práctica` o `📥 Importada`).
* **Reordenar arrastrando**: mantén pulsado el botón **`⠿ Arrastrar`** en el recuadro lateral de cualquier pregunta y suéltala donde quieras colocarla. El nuevo orden se guarda automáticamente.
* **Modo Edición (`✏️ Modo Edición`)**: te permite modificar el título, el enunciado, el bloque de código, las opciones, marcar cuál es la respuesta correcta, cambiar el enfoque (`Teoría`, `Código`, `Práctica`, `Importada`), la nota y la penalización. Cuando termines, pulsa **💾 Guardar cambios**.
* **Sustituir una pregunta (`🔄 Sustituir por nueva`)**: si una pregunta no te convence, elige el archivo, enfoque y tipo en su propia barra inferior y pulsa el botón para que la IA genere solo esa pregunta de nuevo sin tocar el resto del examen.
* **Añadir al final (`➕ Generar pregunta`)**: en el panel verde inferior puedes pedir una pregunta extra de cualquier archivo y tipo. **La extensión recuerda tu última selección** de archivo, enfoque y tipo para que puedas pedir varias seguidas cómodamente.
* **Carro de preguntas guardadas (`🛒 Guardar en carro`)**: si te gusta una pregunta pero quieres probar otra o guardarla para más adelante, mándala al carro. Desde el panel morado inferior podrás volver a añadirla al final del examen cuando quieras.
* **Importar desde Moodle (`📥 Importar XML / GIFT`)**: pulsa este botón en la barra superior para cargar un fichero `.xml` o `.gift` previamente descargado de Moodle y **agregar sus preguntas al final del editor** sin borrar las que ya tienes.
* **Borrar todo (`🗑️ Borrar todo`)**: elimina todas las preguntas del editor (previa confirmación) para empezar un cuestionario desde cero.
* **Imprimir / PDF (`🖨️ Imprimir / PDF`)**: imprime el examen limpio, ocultando automáticamente botones, barras de herramientas y paneles de edición.

---

## 6. Exportar e importar en Moodle

Una vez tengas tu cuestionario listo en el Editor o en el Banco local, vuelve al panel lateral:

### Opción A: Descargar archivos
* **Exportar XML (`.xml`)**: formato recomendado para Moodle. Conserva perfectamente el formato HTML, los bloques de código, la retroalimentación, las notas por pregunta y las penalizaciones.
* **Exportar GIFT (`.gift`)**: formato de texto ligero en HTML compatible con importaciones rápidas.

### Opción B: Subir y crear directamente en tu curso
1. Abre la página principal de tu curso en Moodle en la pestaña activa del navegador.
2. Pulsa **1. Importar Preguntas al Banco**: descargará automáticamente el archivo XML y te abrirá directamente la pantalla de importación del banco de preguntas de tu curso.
3. Pulsa **🔍 Leer Secciones** para detectar todos los temas/secciones de tu curso en el desplegable.
4. Elige la sección donde quieres crear el examen y pulsa **2. Crear Cuestionario en Sección**: abrirá el formulario de creación de cuestionario de Moodle y autorrellenará el título con el nombre de tu categoría.

---

## 7. Solución de problemas y logs

En la parte inferior del panel lateral tienes el recuadro de **Diagnóstico Técnico**:
* Si la IA devuelve un JSON incompleto o cortado, vuelve a pulsar **⚡ Generar Preguntas** o prueba a cambiar el proveedor a **Google Gemini (`gemini-3.5-flash-lite`)**.
* Si necesitas revisar un fallo o compartirlo para soporte, pulsa **📥 Descargar Logs** para guardar un informe `.txt` con los eventos de la sesión.


## Casos de uso reales

A continuación se muestran ejemplos prácticos de cómo aprovechar **Constructor Moodle Cuestionarios v2.0** en el día a día docente:

### 1. Examen mixto de teoría y código (DAW / DAM / ASIR)
* **Situación:** Tienes los apuntes de una unidad en PDF (`UT03_Sesiones.pdf`) y un par de scripts de ejemplo en PHP (`login.php`, `carrito.php`).
* **Cómo hacerlo:**
  1. Carga los tres archivos en el panel lateral.
  2. Marca el PDF como **Teoría** (4 preguntas) y los archivos `.php` como **Código** (3 preguntas cada uno).
  3. Pulsa **Generar Preguntas** y abre la **Vista Examen Moodle / Editar** para revisar las 10 preguntas.
* **Resultado:** Obtendrás 4 preguntas conceptuales sin código y 6 con fragmentos reales de PHP listas para exportar a XML o GIFT.

### 2. Evaluación a partir de prácticas entregadas por el alumnado
* **Situación:** Quieres generar preguntas de repaso o defensa oral basándote en una práctica entregada por un estudiante, sin exponer sus datos personales.
* **Cómo hacerlo:**
  1. Sube el archivo de la práctica (PDF o código) y cambia su selector de enfoque a **Práctica (anon.)**.
  2. Genera las preguntas con normalidad.
* **Resultado:** Antes de enviar el texto a la IA, la extensión sustituye automáticamente correos, DNI/NIE, teléfonos y cabeceras de autor/alumno por `[DATO_ELIMINADO]`, e indica a la IA que evalúe solo los conceptos técnicos.

### 3. Ampliar o mejorar un cuestionario antiguo descargado de Moodle
* **Situación:** Ya tienes un examen de otro curso en formato `.xml` o `.gift` y quieres añadirle preguntas nuevas actualizadas o cambiar alguna que quedó obsoleta.
* **Cómo hacerlo:**
  1. Abre la **Vista Examen Moodle / Editar** (incluso con 0 preguntas locales).
  2. Pulsa **Importar XML / GIFT** en la barra superior y selecciona tu archivo.
  3. Reordena arrastrando, borra las preguntas antiguas o usa **Sustituir por nueva** / **Añadir al final** con los archivos de este curso.
* **Resultado:** Consigues una versión actualizada del examen antiguo en minutos, sin tener que rehacerlo a mano en Moodle.

### 4. Preparar dos modelos de examen (A y B) usando el Carro
* **Situación:** Necesitas guardar preguntas buenas para reutilizarlas en un examen de recuperación o en otro grupo mientras depuras el examen principal.
* **Cómo hacerlo:**
  1. En la **Vista Examen Moodle / Editar**, pulsa **Guardar en carro** en las preguntas que quieras conservar antes de sustituirlas o borrarlas.
  2. Exporta el modelo A.
  3. Pulsa **Borrar todo**, añade las preguntas guardadas desde el **Carro** y genera unas pocas nuevas para completar el modelo B.
* **Resultado:** Reutilizas preguntas validadas en segundos sin perderlas al limpiar el editor.

### 5. Control de calidad y edición rápida de puntuaciones y penalizaciones
* **Situación:** El departamento acuerda que las preguntas de opción múltiple valgan `0,5` puntos y penalicen un `25%` por fallo, pero las de verdadero/falso no penalicen.
* **Cómo hacerlo:**
  1. Activa **Modo Edición** en la **Vista Examen Moodle / Editar**.
  2. Ajusta la **Nota**, la casilla **Penaliza** y el **%** de forma individual en cada tarjeta y pulsa **Guardar cambios**.
  3. Exporta en **Moodle XML (`.xml`)** para conservar exactamente esas notas y penalizaciones en Moodle.
* **Resultado:** El banco de preguntas se importa en Moodle ya configurado con el criterio de calificación exacto.

### 6. Imprimir un banco existente de Moodle en papel (con o sin soluciones)
* **Situación:** Necesitas pasar a papel varias categorías de un curso ya creado en Moodle.
* **Cómo hacerlo:**
  1. Abre el banco de preguntas de tu curso en Moodle y pulsa **Escanear categorías** en el panel lateral.
  2. Selecciona las categorías deseadas, marca o desmarca si quieres incluir respuestas y pulsa el botón de impresión.
* **Resultado:** Generas una versión limpia para imprimir o guardar en PDF directamente desde el navegador.