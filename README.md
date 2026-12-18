# 📝 Constructor Moodle Cuestionarios (Extensión Chrome)

Extensión de Chrome (Panel Lateral / Side Panel) para generar exámenes y cuestionarios para **Moodle** a partir de apuntes (PDF, Markdown, texto) y archivos de código (`.php`, `.js`, `.sql`, `.html`, `.css`) usando IA gratuita (**Groq** o **Google Gemini**), con vista previa estilo examen real, edición, exportación compatible y creación guiada en Moodle.

**Versión actual:** `v1.7`

---

## ✨ Novedades y mejoras incluidas

* **Control total por archivo:** Al cargar varios apuntes o scripts, puedes indicar para **cada archivo**:
  * El número exacto de preguntas a generar.
  * El enfoque: **Teoría** (conceptual, sin código) o **Código** (práctico, con bloques de código).
* **Regla anti-trivialidad:** El prompt prohíbe preguntas de relleno sobre datos arbitrarios de negocio (ej.: valor del IVA, precios o códigos de ejemplo) y obliga a evaluar sintaxis, lógica y conceptos reales.
* **Vista Examen Moodle + Editor interactivo (`preview.html`):**
  * Previsualización fiel al aspecto de un examen real de Moodle (enunciado, código, opciones, respuesta correcta y retroalimentación).
  * **Modo Edición** para modificar títulos, enunciados, código, opciones y retroalimentación.
  * **Borrar** cualquier pregunta al instante.
  * **Sustituir por nueva** con IA eligiendo: **archivo de origen**, **enfoque (Teoría / Código)** y **tipo de pregunta** (`multichoice`, `truefalse`, `shortanswer`, `matching` o `cloze`).
* **Exportación dual compatible con Moodle:**
  * **Moodle XML (`.xml`)** listo para importar con formato HTML y bloques de código.
  * **Formato GIFT en `[html]` (`.gift`)**: escapa caracteres especiales y convierte los saltos de línea internos en `<br>` para evitar que el código rompa el archivo al importarlo.
* **Flujo guiado para subir y crear en Moodle:**
  * Valor por defecto `Test-UT0X-` en *Categoría / Unidad*.
  * Botón **1. Importar Preguntas al Banco** que exporta el XML y abre la pantalla de importación del curso activo.
  * Escáner **🔍 Leer Secciones** que detecta los temas/secciones del curso en Moodle y los carga en un desplegable.
  * Botón **2. Crear Cuestionario en Sección** que abre el formulario de nuevo cuestionario en la sección elegida y **autorrellena el nombre** con el título de *Categoría / Unidad*.
* **Utilidades de Banco / PDF:** Escáner de categorías del Banco de preguntas de Moodle y generación de PDF, más consola de diagnóstico técnico y descarga de logs.

---

## 🚀 Instalación en Chrome

1. Clona o descarga este repositorio en una carpeta local.
2. Abre `chrome://extensions/` en Chrome.
3. Activa el **Modo de desarrollador** (esquina superior derecha).
4. Pulsa **Cargar descomprimida** y selecciona la carpeta de la extensión.
5. Después de cualquier cambio en los archivos, pulsa **Recargar (↻)** en la tarjeta de la extensión.

---

## 🛠️ Estructura de archivos

* `manifest.json` — Configuración de la extensión (Manifest V3).
* `background.js` — Comunicación con las APIs de IA (Groq / Gemini).
* `sidepanel.html` / `sidepanel.js` — Panel lateral principal (carga de archivos, configuración, prompt, exportación y utilidades de Moodle).
* `preview.html` / `preview.js` — Vista Examen Moodle, edición, borrado y sustitución de preguntas.
* `pdf.js` — Extracción local de texto desde archivos PDF.
* `versiones.js` — Control de versiones interno.