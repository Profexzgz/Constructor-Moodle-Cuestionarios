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