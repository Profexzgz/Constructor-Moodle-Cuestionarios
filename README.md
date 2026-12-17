# 📝 Constructor Moodle Cuestionarios

Extensión de Chrome (Manifest V3) diseñada para **FP Virtual Aragón** que permite generar, gestionar, exportar e imprimir bancos de preguntas para Moodle desde el panel lateral del navegador.

## 🚀 Características principales

- **Exportación a PDF por categorías de Moodle (`question/edit.php`):**
  - Escanea y lista automáticamente las categorías disponibles en el Banco de preguntas.
  - Detecta y deja preseleccionada únicamente la categoría que tienes filtrada en pantalla.
  - Extrae el contenido completo (enunciados, opciones y código) mediante la vista previa de Moodle (`preview.php`).
  - Incluye opción para **mostrar u ocultar la respuesta correcta** en el PDF generado.
  - Genera una vista limpia lista para imprimir o guardar en PDF con salto de página por categoría.
- **Generación de preguntas desde PDFs/TXTs:**
  - Carga múltiple de documentos de la unidad con extracción de texto local (`pdf.js` propio, con soporte para PDFs comprimidos `FlateDecode`).
  - Detección automática de bloques de código (**PHP**, **JavaScript** y **SQL**).
  - Compatible con tipos de pregunta de Moodle: **Opción múltiple**, **Verdadero/Falso**, **Respuesta corta**, **Emparejamiento** y **Cloze (rellenar huecos)**.
  - Modo de mezcla aleatoria y motor IA opcional (OpenAI o endpoint compatible).
- **Exportación a Moodle XML (`.xml`):**
  - Descarga las preguntas generadas localmente en formato estándar de Moodle para importarlas en bloque desde *Banco de preguntas → Importar*.
- **Diagnóstico técnico integrado:**
  - Consola de logs en tiempo real con captura automática de errores de JavaScript/promesas y descarga de informe técnico (`.txt`).

## 📁 Estructura del proyecto

- `manifest.json` — Configuración de la extensión (Manifest V3 y permisos de `sidePanel`, `scripting`, `storage`).
- `background.js` — Service worker para abrir el panel lateral y gestionar peticiones opcionales a la API de IA.
- `sidepanel.html` — Interfaz del panel lateral (pestañas *Generar Test* y *Banco / PDF*).
- `sidepanel.js` — Lógica de escaneo de categorías, extracción de vistas previas/respuestas correctas, generación local y exportación XML/PDF.
- `pdf.js` — Extractor local ligero de texto para archivos PDF (soporta descompresión nativa con `DecompressionStream`).
- `versiones.js` — Historial de versiones de la extensión.

## 🛠️ Instalación en Google Chrome

1. Clona o descarga este repositorio en tu equipo.
2. Abre Google Chrome y ve a `chrome://extensions/`.
3. Activa el **Modo de desarrollador** (esquina superior derecha).
4. Pulsa en **Cargar descomprimida** y selecciona la carpeta del proyecto.
5. Fija el icono de **Constructor Moodle Cuestionarios** en la barra de herramientas.

## 📌 Uso rápido (PDF por categorías de Moodle)

1. Abre el **Banco de preguntas** de tu curso en Moodle (`question/edit.php`).
2. Haz clic en el icono de la extensión para abrir el panel lateral.
3. Ve a la pestaña **Banco / PDF** y pulsa **Leer Categorías de Moodle**.
4. Marca las categorías que quieras incluir (la activa ya aparecerá marcada) y elige si deseas **Incluir respuesta correcta en el PDF**.
5. Pulsa **Generar PDF (Categorías Seleccionadas)**.