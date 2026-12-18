document.addEventListener('DOMContentLoaded', () => {
  const APP_VERSION = '2.0';
  const DEFAULT_GROQ_KEY = '';

  const versionBadge = document.getElementById('appVersion');
  if (versionBadge) versionBadge.innerText = `v${APP_VERSION}`;

  const debugLog = document.getElementById('debugLog');
  const logHistory = [];
  let loadedDocs = [];
  let storedQuestions = [];
  let moodleCategories = [];
  let activeMoodleTabInfo = { url: '', courseId: '', activeCatId: '' };

  function log(msg, type = 'info') {
    const iso = new Date().toISOString();
    const shortTime = new Date().toLocaleTimeString().split(' ')[0];
    logHistory.push(`[${iso}] [${type.toUpperCase()}] ${msg}`);
    if (debugLog) {
      const entry = document.createElement('div');
      entry.className = `log-entry ${type === 'err' ? 'log-err' : type === 'ok' ? 'log-ok' : ''}`;
      entry.innerText = `[${shortTime}] [${type.toUpperCase()}] ${msg}`;
      debugLog.appendChild(entry);
      debugLog.scrollTop = debugLog.scrollHeight;
    }
  }

  window.addEventListener('error', (e) => log(`JS ERROR: ${e.message} (línea ${e.lineno})`, 'err'));
  window.addEventListener('unhandledrejection', (e) => log(`PROMISE ERROR: ${e.reason?.message || e.reason}`, 'err'));

  function escapeHtml(str = '') {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function anonymizePersonalData(text = '') {
    return String(text)
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_ELIMINADO]')
      .replace(/\b[XYZ]?\d{7,8}[A-Za-z]\b/g, '[DNI_ELIMINADO]')
      .replace(/(?:\+34[\s.-]?)?[6789]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b/g, '[TEL_ELIMINADO]')
      .replace(/^\s*(autor|author|alumn[oa]|nombre|apellidos|estudiante|entregado por|realizado por)\s*[:=-].*$/gim, '$1: [DATO_ELIMINADO]');
  }

  function parseAiJson(rawContent = '') {
    let cleaned = String(rawContent)
      .replace(/```json|```/gi, '')
      .trim();

    try {
      return JSON.parse(cleaned);
    } catch {}

    const firstBracket = cleaned.indexOf('[');
    const lastBracket = cleaned.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      cleaned = cleaned.slice(firstBracket, lastBracket + 1);
      try {
        return JSON.parse(cleaned);
      } catch {}
    }

    cleaned = cleaned.replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(cleaned);
  }

  function saveDocsToStorage() {
    chrome.storage.local.set({
      loadedDocs: loadedDocs.map((d) => ({
        name: d.name,
        text: d.text.slice(0, 12000),
        langs: d.langs,
        count: d.count,
        focus: ['code', 'practice'].includes(d.focus) ? d.focus : 'theory'
      }))
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.storedQuestions) {
      storedQuestions = Array.isArray(changes.storedQuestions.newValue) ? changes.storedQuestions.newValue : [];
      renderBank();
      log(`Banco actualizado desde Vista Examen (${storedQuestions.length} preguntas).`, 'ok');
    }
  });

  log(`Iniciado Constructor Moodle Cuestionarios v${APP_VERSION}`, 'ok');

  const defaultGradeEl = document.getElementById('defaultGrade');
  const chkPenaltyEl = document.getElementById('chkPenalty');
  const penaltyPercentEl = document.getElementById('penaltyPercent');

  function syncPenaltyInput() {
    if (penaltyPercentEl && chkPenaltyEl) {
      penaltyPercentEl.disabled = !chkPenaltyEl.checked;
    }
  }

  chrome.storage.local.get(
    ['storedQuestions', 'loadedDocs', 'aiProvider', 'aiKey', 'aiModel', 'defaultGrade', 'enablePenalty', 'penaltyPercent'],
    (res) => {
      if (Array.isArray(res.storedQuestions)) storedQuestions = res.storedQuestions;
      if (Array.isArray(res.loadedDocs)) loadedDocs = res.loadedDocs;

      const providerEl = document.getElementById('aiProvider');
      const keyEl = document.getElementById('aiKey');
      const modelEl = document.getElementById('aiModel');

      if (providerEl) providerEl.value = res.aiProvider || 'groq';
      if (keyEl) keyEl.value = res.aiKey || DEFAULT_GROQ_KEY;
      if (modelEl) modelEl.value = res.aiModel || 'openai/gpt-oss-120b';

      if (defaultGradeEl && res.defaultGrade !== undefined) defaultGradeEl.value = res.defaultGrade;
      if (chkPenaltyEl) chkPenaltyEl.checked = Boolean(res.enablePenalty);
      if (penaltyPercentEl && res.penaltyPercent !== undefined) penaltyPercentEl.value = res.penaltyPercent;
      syncPenaltyInput();

      if (!res.aiKey) {
        chrome.storage.local.set({ aiProvider: 'groq', aiKey: DEFAULT_GROQ_KEY, aiModel: 'openai/gpt-oss-120b' });
      }
      log(`Storage cargado: ${storedQuestions.length} preguntas locales, ${loadedDocs.length} archivos.`);
      renderFileList();
      renderBank();
    }
  );

  defaultGradeEl?.addEventListener('change', (e) => {
    chrome.storage.local.set({ defaultGrade: Math.max(0.25, parseFloat(e.target.value) || 1) });
  });
  chkPenaltyEl?.addEventListener('change', (e) => {
    syncPenaltyInput();
    chrome.storage.local.set({ enablePenalty: Boolean(e.target.checked) });
  });
  penaltyPercentEl?.addEventListener('change', (e) => {
    chrome.storage.local.set({ penaltyPercent: Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)) });
  });

  document.getElementById('aiProvider')?.addEventListener('change', (e) => chrome.storage.local.set({ aiProvider: e.target.value }));
  document.getElementById('aiKey')?.addEventListener('change', (e) => {
    chrome.storage.local.set({ aiKey: e.target.value.trim() });
    log('API Key guardada en storage.');
  });
  document.getElementById('aiModel')?.addEventListener('change', (e) => chrome.storage.local.set({ aiModel: e.target.value }));

  // Pestañas
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(tab.dataset.tab)?.classList.add('active');
    });
  });

  // =========================================================================
  // 1. CATEGORÍAS DE MOODLE
  // =========================================================================
  function updateCatCounter() {
    const checked = document.querySelectorAll('#moodleCatsList input[type="checkbox"]:checked').length;
    const counter = document.getElementById('catSelectedCount');
    if (counter) counter.innerText = `${checked}/${moodleCategories.length}`;
  }

  function renderMoodleCategories() {
    const box = document.getElementById('moodleCatsList');
    const wrapAns = document.getElementById('wrapIncludeAnswers');
    const btnPrint = document.getElementById('btnPrintMoodleCats');
    if (!box || !btnPrint) return;
    box.style.display = 'block';
    if (wrapAns) wrapAns.style.display = 'flex';
    btnPrint.style.display = 'block';
    if (!moodleCategories.length) {
      box.innerHTML = '<span style="color:#94a3b8;">No se detectaron categorías.</span>';
      updateCatCounter();
      return;
    }
    const hasActive = moodleCategories.some((c) => c.isActive);
    box.innerHTML = moodleCategories.map((cat, idx) => `
      <div class="cat-item">
        <input type="checkbox" id="mcat_${idx}" data-idx="${idx}" ${(hasActive ? cat.isActive : idx === 0) ? 'checked' : ''}>
        <label for="mcat_${idx}">${escapeHtml(cat.name)} ${cat.isActive ? '<span class="badge-active">ACTUAL</span>' : ''}</label>
      </div>
    `).join('');
    box.querySelectorAll('input[type="checkbox"]').forEach((c) => c.addEventListener('change', updateCatCounter));
    updateCatCounter();
  }

  document.getElementById('btnCatAll')?.addEventListener('click', () => {
    document.querySelectorAll('#moodleCatsList input[type="checkbox"]').forEach((c) => { c.checked = true; });
    updateCatCounter();
  });
  document.getElementById('btnCatNone')?.addEventListener('click', () => {
    document.querySelectorAll('#moodleCatsList input[type="checkbox"]').forEach((c) => { c.checked = false; });
    updateCatCounter();
  });

  document.getElementById('btnScanMoodleCats')?.addEventListener('click', () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs[0]) return log('ERROR: No se encontró pestaña activa.', 'err');
      chrome.scripting.executeScript({
        target: { tabId: tabs[0].id },
        func: () => {
          const url = new URL(window.location.href);
          const courseId = url.searchParams.get('courseid') || url.searchParams.get('id') || '';
          let activeCatId = '';
          const filterParam = url.searchParams.get('filter');
          if (filterParam) {
            try {
              const vals = JSON.parse(filterParam)?.category?.values;
              if (Array.isArray(vals) && vals.length > 0) activeCatId = String(vals[0]);
            } catch {}
          }
          const cats = [];
          const seen = new Set();
          document.querySelectorAll('select#id_selectacategory, select[name="category"], select[data-field-name="category"], .filter-value select').forEach((sel) => {
            Array.from(sel.options).forEach((opt) => {
              const rawVal = (opt.value || '').trim();
              const label = (opt.textContent || '').replace(/\s+/g, ' ').trim();
              const catId = rawVal.split(',')[0];
              if (!/^\d+$/.test(catId) || seen.has(catId) || !label) return;
              seen.add(catId);
              cats.push({ id: catId, name: label, isActive: activeCatId ? (catId === activeCatId) : Boolean(opt.selected) });
            });
          });
          return { url: window.location.href, courseId, activeCatId, categories: cats };
        }
      }).then((results) => {
        const res = results[0]?.result;
        if (!res) return;
        activeMoodleTabInfo = { url: res.url, courseId: res.courseId, activeCatId: res.activeCatId };
        moodleCategories = res.categories || [];
        log(`Moodle OK | courseId=${res.courseId || 'N/A'} | categorías=${moodleCategories.length}`, 'ok');
        renderMoodleCategories();
      }).catch((err) => log(`ERROR executeScript: ${err.message}`, 'err'));
    });
  });

  // =========================================================================
  // 2. LECTURA DE ARCHIVOS + TEORÍA / CÓDIGO / PRÁCTICA + BOTÓN X
  // =========================================================================
  function detectLanguages(text, fileName = '') {
    const ext = fileName.toLowerCase().split('.').pop();
    const langs = new Set();
    if (['php', 'js', 'sql', 'html', 'css'].includes(ext)) langs.add(ext.toUpperCase());
    if (/<\?php|\$[a-zA-Z_]\w*\s*=|\becho\s+/i.test(text)) langs.add('PHP');
    if (/\b(const|let|var|function|console\.log|document\.querySelector|=>)\b/.test(text)) langs.add('JS');
    if (/\b(SELECT\s+.+\s+FROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|CREATE\s+TABLE|WHERE\s+)/i.test(text)) langs.add('SQL');
    return [...langs];
  }

  function syncTotalFromFiles() {
    if (!loadedDocs.length) return;
    const total = loadedDocs.reduce((sum, d) => sum + (parseInt(d.count, 10) || 0), 0);
    const numEl = document.getElementById('numQuestions');
    if (numEl && total > 0) numEl.value = total;
  }

  document.getElementById('pdfInput')?.addEventListener('change', async (e) => {
    for (const file of Array.from(e.target.files || [])) {
      let text = '';
      if (file.name.toLowerCase().endsWith('.pdf')) {
        const buf = await file.arrayBuffer();
        text = window.LocalPdfExtractor ? await window.LocalPdfExtractor.extractText(buf) : '';
      } else {
        text = await file.text();
      }
      const langs = detectLanguages(text, file.name);
      const isCodeFile = /\.(php|js|sql|html|css)$/i.test(file.name);
      loadedDocs.push({
        name: file.name,
        text: text.slice(0, 18000),
        langs,
        count: 3,
        focus: isCodeFile ? 'code' : 'theory'
      });
      log(`Archivo cargado: ${file.name} (${text.length} chars${langs.length ? ' · ' + langs.join(', ') : ''})`, 'ok');
    }
    e.target.value = '';
    saveDocsToStorage();
    renderFileList();
    syncTotalFromFiles();
    updatePromptBox();
  });

  function renderFileList() {
    const box = document.getElementById('fileList');
    if (!box) return;
    if (!loadedDocs.length) {
      box.innerHTML = '<span style="color:#94a3b8;">No hay archivos cargados todavía.</span>';
      return;
    }
    box.innerHTML = loadedDocs.map((d, idx) => `
      <div class="file-item" style="flex-direction:column; align-items:stretch; gap:4px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <span class="file-name">${escapeHtml(d.name)} ${d.langs.map((l) => `<span class="badge-code">${l}</span>`).join('')}</span>
          <button type="button" class="doc-remove" data-idx="${idx}" title="Quitar archivo" style="border:none; background:#fee2e2; color:#b91c1c; font-weight:700; font-size:10px; line-height:1; padding:2px 5px; border-radius:4px; cursor:pointer; flex-shrink:0;">✕</button>
        </div>
        <div class="file-controls" style="justify-content:space-between;">
          <select class="doc-focus" data-idx="${idx}" style="font-size:10px; padding:2px 4px; border:1px solid #cbd5e1; border-radius:4px;">
            <option value="theory" ${d.focus !== 'code' && d.focus !== 'practice' ? 'selected' : ''}>Teoría</option>
            <option value="code" ${d.focus === 'code' ? 'selected' : ''}>Código</option>
            <option value="practice" ${d.focus === 'practice' ? 'selected' : ''}>Práctica (anon.)</option>
          </select>
          <span style="display:flex; align-items:center; gap:4px;">
            <span style="font-size:10px;color:#64748b;">Preg:</span>
            <input type="number" class="input-sm doc-count" data-idx="${idx}" min="0" max="30" value="${d.count}" style="width:42px;">
          </span>
        </div>
      </div>
    `).join('');

    box.querySelectorAll('.doc-remove').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const i = Number(e.target.dataset.idx);
        const removedName = loadedDocs[i]?.name || 'archivo';
        loadedDocs.splice(i, 1);
        saveDocsToStorage();
        renderFileList();
        syncTotalFromFiles();
        updatePromptBox();
        log(`Archivo eliminado: ${removedName}`);
      });
    });

    box.querySelectorAll('.doc-count').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const i = Number(e.target.dataset.idx);
        loadedDocs[i].count = Math.max(0, parseInt(e.target.value, 10) || 0);
        saveDocsToStorage();
        syncTotalFromFiles();
        updatePromptBox();
      });
    });

    box.querySelectorAll('.doc-focus').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const i = Number(e.target.dataset.idx);
        loadedDocs[i].focus = e.target.value;
        saveDocsToStorage();
        updatePromptBox();
        if (e.target.value === 'practice') {
          log(`"${loadedDocs[i].name}" marcado como Práctica: se anonimizarán datos personales antes de enviar.`, 'ok');
        }
      });
    });
  }

  document.getElementById('btnClearFiles')?.addEventListener('click', () => {
    loadedDocs = [];
    saveDocsToStorage();
    const input = document.getElementById('pdfInput');
    if (input) input.value = '';
    renderFileList();
    log('Lista de archivos vaciada.');
  });

  // =========================================================================
  // 3. CONSTRUCTOR DE PROMPT
  // =========================================================================
  function getSelectedTypes() {
    return Array.from(document.querySelectorAll('.qtype:checked')).map((c) => c.value);
  }

  function buildDefaultPrompt() {
    const types = getSelectedTypes();
    const randomOrder = Boolean(document.getElementById('chkRandomOrder')?.checked);
    const hasPractice = loadedDocs.some((d) => d.focus === 'practice');
    const numTotal = loadedDocs.length
      ? loadedDocs.reduce((s, d) => s + (parseInt(d.count, 10) || 0), 0)
      : (parseInt(document.getElementById('numQuestions')?.value, 10) || 5);

    const distributionText = loadedDocs.length
      ? 'DISTRIBUCIÓN OBLIGATORIA POR ARCHIVO Y ENFOQUE:\n' + loadedDocs.map((d) => {
          const label = d.focus === 'code'
            ? 'SOLO PROGRAMACIÓN / CÓDIGO'
            : d.focus === 'practice'
              ? 'PRÁCTICA DE ALUMNO ANONIMIZADA (ignora cualquier dato personal)'
              : 'SOLO TEORÍA (sin bloques de código)';
          return `- Exactamente ${d.count} pregunta(s) de "${d.name}" -> enfoque: ${label}.`;
        }).join('\n')
      : '';

    const privacyRule = hasPractice
      ? `\nPRIVACIDAD (OBLIGATORIO): algunos archivos son prácticas de alumnado. Ignora y elimina por completo nombres, apellidos, correos, DNI/NIE, teléfonos o cualquier dato personal; no los incluyas en enunciados, código ni retroalimentación.`
      : '';

    const antiTriviaRule = `REGLA ESTRICTA DE CALIDAD (PROHIBIDO):
- NO preguntes nunca por datos arbitrarios de negocio o valores numéricos de ejemplo (ej.: NO preguntes cuál es el valor de la constante IVA, ni el precio de un producto, ni nombres de artículos como HW-01).
- Evalúa SIEMPRE conocimientos reales de la asignatura: sintaxis, alcance de variables, paso por referencia, superglobales, sesiones, estructuras de control, funciones o conceptos teóricos del temario.
- IMPORTANTE PARA JSON VÁLIDO: dentro de los textos y del campo "code" usa comillas simples (') o escapa correctamente las comillas dobles (\\") para que el JSON sea 100% válido.${privacyRule}`;

    const combinedText = loadedDocs
      .map((d) => {
        const safeText = d.focus === 'practice' ? anonymizePersonalData(d.text) : d.text;
        return `--- ARCHIVO: ${d.name} ---\n${safeText}`;
      })
      .join('\n\n');

    return `Genera exactamente ${numTotal} preguntas de examen en español para Moodle basadas en estos archivos.
${antiTriviaRule}
${distributionText}
Tipos permitidos: ${types.join(', ')}.
Orden aleatorio de tipos: ${randomOrder ? 'sí' : 'no'}.

Devuelve ÚNICAMENTE un array JSON válido donde cada objeto tenga:
- "type": uno de [${types.map((t) => `"${t}"`).join(', ')}]
- "focus": "theory", "code" o "practice" según el enfoque indicado para cada archivo
- "name": título corto (ej. "P1 - Alcance de variables")
- "question": enunciado claro
- "code": fragmento de código real o null
- "options": para "multichoice", array de 4 objetos {"text":"...","fraction":100 o 0}
- "answer": para "truefalse" (boolean), para "shortanswer" o "cloze" (string)
- "pairs": para "matching", array de objetos {"sub":"...","ans":"..."}
- "feedback": explicación breve

CONTENIDO:
${combinedText.slice(0, 14000)}`;
  }

  function updatePromptBox() {
    const box = document.getElementById('customPrompt');
    if (box) box.value = buildDefaultPrompt();
  }

  document.getElementById('btnRefreshPrompt')?.addEventListener('click', () => {
    updatePromptBox();
    log('Prompt actualizado con la configuración actual.');
  });
  document.getElementById('btnClearPrompt')?.addEventListener('click', () => {
    const box = document.getElementById('customPrompt');
    if (box) box.value = '';
  });

  // =========================================================================
  // 4. GENERAR PREGUNTAS CON IA
  // =========================================================================
  document.getElementById('btnGenerate')?.addEventListener('click', () => {
    const types = getSelectedTypes();
    if (!types.length) return log('Selecciona al menos un tipo de pregunta.', 'err');

    const num = parseInt(document.getElementById('numQuestions')?.value, 10) || 5;
    const provider = document.getElementById('aiProvider')?.value || 'groq';
    const apiKey = (document.getElementById('aiKey')?.value || DEFAULT_GROQ_KEY).trim();
    const model = document.getElementById('aiModel')?.value || 'openai/gpt-oss-120b';
    const customBox = document.getElementById('customPrompt')?.value.trim();
    const prompt = customBox || buildDefaultPrompt();

    if (!apiKey) return log('Introduce tu API Key de Groq o Gemini.', 'err');
    if (!loadedDocs.length && !customBox) return log('Carga al menos un archivo o escribe un prompt.', 'err');

    const btn = document.getElementById('btnGenerate');
    if (btn) { btn.disabled = true; btn.innerText = `⏳ Generando con ${provider.toUpperCase()}...`; }
    log(`Llamando a ${provider.toUpperCase()} (${model}) para generar ${num} preguntas...`);

    chrome.runtime.sendMessage(
      { type: 'AI_GENERATE_QUESTIONS', provider, apiKey, model, prompt },
      (response) => {
        if (btn) { btn.disabled = false; btn.innerText = '⚡ Generar Preguntas'; }
        if (!response || !response.ok) {
          return log(`ERROR ${provider.toUpperCase()}: ${response?.error || 'Sin respuesta'}`, 'err');
        }
        try {
          const parsed = parseAiJson(response.content);
          if (!Array.isArray(parsed)) throw new Error('La IA no devolvió un array JSON válido.');

          const dGrade = Math.max(0.25, parseFloat(document.getElementById('defaultGrade')?.value) || 1);
          const dEnablePen = Boolean(document.getElementById('chkPenalty')?.checked);
          const dPenPct = Math.min(100, Math.max(0, parseFloat(document.getElementById('penaltyPercent')?.value) || 0));

          const enriched = parsed.map((q) => {
            let inferredFocus = q.focus;
            if (!['theory', 'code', 'practice'].includes(inferredFocus)) {
              inferredFocus = q.code ? 'code' : 'theory';
            }
            return {
              ...q,
              focus: inferredFocus,
              grade: typeof q.grade === 'number' ? q.grade : dGrade,
              penalize: typeof q.penalize === 'boolean' ? q.penalize : dEnablePen,
              penalty: typeof q.penalty === 'number' ? q.penalty : dPenPct
            };
          });

          storedQuestions = [...storedQuestions, ...enriched];
          chrome.storage.local.set({ storedQuestions });
          renderBank();
          log(`${provider.toUpperCase()} generó ${parsed.length} preguntas. Total: ${storedQuestions.length}.`, 'ok');
        } catch (err) {
          log(`ERROR parseando JSON: ${err.message}. Vuelve a pulsar Generar Preguntas.`, 'err');
        }
      }
    );
  });

  function renderBank() {
    const badge = document.getElementById('bankCountBadge');
    const total = document.getElementById('storedTotal');
    const list = document.getElementById('questionList');
    if (badge) badge.innerText = storedQuestions.length;
    if (total) total.innerText = storedQuestions.length;
    if (!list) return;
    if (!storedQuestions.length) {
      list.innerHTML = '<span style="font-size:11px; color:#94a3b8;">Aún no hay preguntas generadas.</span>';
      return;
    }
    list.innerHTML = storedQuestions.map((q, idx) => `
      <div class="q-card">
        <div class="q-head"><span>#${idx + 1} · ${escapeHtml(q.name)}</span><span>${q.type}</span></div>
        <div>${escapeHtml(q.question)}</div>
        ${q.code ? `<pre class="q-code">${escapeHtml(q.code)}</pre>` : ''}
      </div>
    `).join('');
  }

  document.getElementById('btnClearBank')?.addEventListener('click', () => {
    storedQuestions = [];
    chrome.storage.local.set({ storedQuestions });
    renderBank();
    log('Banco local vaciado.');
  });

  // =========================================================================
  // 5. VISTA EXAMEN MOODLE / EDITOR
  // =========================================================================
  function openMoodleExamPreview() {
    const category = document.getElementById('quizCategory')?.value.trim() || 'Test-UT0X-';
    saveDocsToStorage();
    chrome.storage.local.set({ storedQuestions, previewCategory: category }, () => {
      chrome.tabs.create({ url: chrome.runtime.getURL('preview.html') });
      log('Vista Examen Moodle / Editor abierto en nueva pestaña.', 'ok');
    });
  }

  document.getElementById('btnOpenExamPreview')?.addEventListener('click', openMoodleExamPreview);
  document.getElementById('btnOpenExamPreviewFromBank')?.addEventListener('click', openMoodleExamPreview);

  // =========================================================================
  // 6. EXPORTACIÓN MOODLE XML Y FORMATO GIFT EN [HTML] CON NOTA Y PENALIZACIÓN
  // =========================================================================
  function exportMoodleXml() {
    if (!storedQuestions.length) {
      log('No hay preguntas locales para exportar a Moodle XML.', 'err');
      return false;
    }
    const category = document.getElementById('quizCategory')?.value.trim() || 'Test-UT0X-';
    const dGrade = Math.max(0.25, parseFloat(document.getElementById('defaultGrade')?.value) || 1);
    const dEnablePen = Boolean(document.getElementById('chkPenalty')?.checked);
    const dPenPct = Math.min(100, Math.max(0, parseFloat(document.getElementById('penaltyPercent')?.value) || 0));
    const cdata = (s = '') => `<![CDATA[${String(s)}]]>`;

    const xmlItems = storedQuestions.map((q) => {
      const grade = typeof q.grade === 'number' ? q.grade : dGrade;
      const penalize = typeof q.penalize === 'boolean' ? q.penalize : dEnablePen;
      const penPct = typeof q.penalty === 'number' ? q.penalty : dPenPct;
      const moodlePenalty = penalize ? (penPct / 100).toFixed(4) : '0';
      const wrongFraction = penalize ? (-penPct).toString() : '0';

      const qHtml = `<p>${escapeHtml(q.question)}</p>${q.code && q.type !== 'cloze' ? `<pre><code>${escapeHtml(q.code)}</code></pre>` : ''}`;
      const fb = q.feedback ? `<generalfeedback format="html"><text>${cdata(`<p>${escapeHtml(q.feedback)}</p>`)}</text></generalfeedback>` : '';
      const gradingTags = `\n    <defaultgrade>${grade}</defaultgrade>\n    <penalty>${moodlePenalty}</penalty>`;

      if (q.type === 'multichoice' && Array.isArray(q.options)) {
        const optsXml = q.options.map((o) => `
    <answer fraction="${o.fraction > 0 ? 100 : wrongFraction}" format="html"><text>${cdata(`<p>${escapeHtml(o.text)}</p>`)}</text></answer>`).join('');
        return `
  <question type="multichoice">
    <name><text>${cdata(q.name)}</text></name>
    <questiontext format="html"><text>${cdata(qHtml)}</text></questiontext>${fb}${gradingTags}
    <single>true</single><shuffleanswers>true</shuffleanswers>${optsXml}
  </question>`;
      }

      if (q.type === 'truefalse') {
        const isTrue = Boolean(q.answer);
        return `
  <question type="truefalse">
    <name><text>${cdata(q.name)}</text></name>
    <questiontext format="html"><text>${cdata(qHtml)}</text></questiontext>${fb}${gradingTags}
    <answer fraction="${isTrue ? 100 : wrongFraction}"><text>true</text></answer>
    <answer fraction="${isTrue ? wrongFraction : 100}"><text>false</text></answer>
  </question>`;
      }

      if (q.type === 'shortanswer') {
        return `
  <question type="shortanswer">
    <name><text>${cdata(q.name)}</text></name>
    <questiontext format="html"><text>${cdata(qHtml)}</text></questiontext>${fb}${gradingTags}
    <answer fraction="100"><text>${escapeHtml(q.answer || '')}</text></answer>
  </question>`;
      }

      if (q.type === 'matching' && Array.isArray(q.pairs)) {
        const subXml = q.pairs.map((p) => `
    <subquestion format="html"><text>${cdata(`<p>${escapeHtml(p.sub)}</p>`)}</text><answer><text>${escapeHtml(p.ans)}</text></answer></subquestion>`).join('');
        return `
  <question type="matching">
    <name><text>${cdata(q.name)}</text></name>
    <questiontext format="html"><text>${cdata(qHtml)}</text></questiontext>${fb}${gradingTags}${subXml}
  </question>`;
      }

      return `
  <question type="cloze">
    <name><text>${cdata(q.name)}</text></name>
    <questiontext format="html"><text>${cdata(qHtml + (q.code ? `<pre><code>${escapeHtml(q.code)}</code></pre>` : ''))}</text></questiontext>${fb}${gradingTags}
  </question>`;
    }).join('\n');

    const fullXml = `<?xml version="1.0" encoding="UTF-8"?>\n<quiz>\n  <question type="category"><category><text>$course$/${category}</text></category></question>${xmlItems}\n</quiz>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([fullXml], { type: 'application/xml;charset=utf-8' }));
    a.download = `moodle-${category.replace(/\s+/g, '_')}.xml`;
    a.click();
    log(`Exportado XML completo: ${a.download} (${storedQuestions.length} preguntas).`, 'ok');
    return true;
  }

  function exportMoodleGift() {
    if (!storedQuestions.length) return log('No hay preguntas locales para exportar a GIFT.', 'err');
    const category = document.getElementById('quizCategory')?.value.trim() || 'Test-UT0X-';
    const dEnablePen = Boolean(document.getElementById('chkPenalty')?.checked);
    const dPenPct = Math.min(100, Math.max(0, parseFloat(document.getElementById('penaltyPercent')?.value) || 0));

    const gEsc = (s = '') => String(s)
      .replace(/\\/g, '\\\\')
      .replace(/([~=#{}:])/g, '\\$1')
      .replace(/\r?\n/g, '<br>');

    const buildHtmlPrompt = (q) => {
      let html = `<p>${escapeHtml(q.question)}</p>`;
      if (q.code) {
        const codeHtml = escapeHtml(q.code).replace(/\r?\n/g, '<br>');
        html += `<pre><code>${codeHtml}</code></pre>`;
      }
      return `[html]${gEsc(html)}`;
    };

    const blocks = [`$CATEGORY: $course$/${category}\n`];
    storedQuestions.forEach((q) => {
      const title = `::${gEsc(q.name)}:: `;
      const body = buildHtmlPrompt(q);
      const fb = q.feedback ? ` ####[html]${gEsc(`<p>${escapeHtml(q.feedback)}</p>`)}` : '';
      const penalize = typeof q.penalize === 'boolean' ? q.penalize : dEnablePen;
      const penPct = typeof q.penalty === 'number' ? q.penalty : dPenPct;
      const wrongPrefix = penalize && penPct > 0 ? `~%-${penPct}%` : '~';

      if (q.type === 'multichoice' && Array.isArray(q.options)) {
        const opts = q.options.map((o) => `  ${o.fraction > 0 ? '=' : wrongPrefix}[html]${gEsc(escapeHtml(o.text))}`).join('\n');
        blocks.push(`${title}${body} {\n${opts}${fb ? '\n' + fb : ''}\n}\n`);
      } else if (q.type === 'truefalse') {
        blocks.push(`${title}${body} {${q.answer ? 'T' : 'F'}${fb}}\n`);
      } else if (q.type === 'matching' && Array.isArray(q.pairs)) {
        const pairs = q.pairs.map((p) => `  =${gEsc(p.sub)} -> ${gEsc(p.ans)}`).join('\n');
        blocks.push(`${title}${body} {\n${pairs}\n}\n`);
      } else {
        blocks.push(`${title}${body} {=${gEsc(q.answer || '')}${fb}}\n`);
      }
    });

    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([blocks.join('\n')], { type: 'text/plain;charset=utf-8' }));
    a.download = `moodle-${category.replace(/\s+/g, '_')}.gift`;
    a.click();
    log(`Exportado GIFT en HTML: ${a.download} (${storedQuestions.length} preguntas).`, 'ok');
  }

  document.getElementById('btnExportXml')?.addEventListener('click', exportMoodleXml);
  document.getElementById('btnExportXmlFromBank')?.addEventListener('click', exportMoodleXml);
  document.getElementById('btnExportGift')?.addEventListener('click', exportMoodleGift);
  document.getElementById('btnExportGiftFromBank')?.addEventListener('click', exportMoodleGift);

  // =========================================================================
  // 7. IMPORTAR AL BANCO + LEER SECCIONES + CREAR CUESTIONARIO AUTORRELLENO
  // =========================================================================
  function getMoodleCourseContext(callback) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const currentUrl = tabs[0]?.url || activeMoodleTabInfo.url || '';
      try {
        const u = new URL(currentUrl);
        const courseId = u.searchParams.get('courseid') || u.searchParams.get('id') || activeMoodleTabInfo.courseId;
        if (!courseId) {
          log('Abre primero tu curso en Moodle para detectar el courseId.', 'err');
          return callback(null);
        }
        callback({ tabId: tabs[0]?.id, origin: u.origin, courseId });
      } catch {
        log('No se pudo detectar la URL de Moodle en la pestaña activa.', 'err');
        callback(null);
      }
    });
  }

  function importQuestionsToBank() {
    if (!exportMoodleXml()) return;
    getMoodleCourseContext((ctx) => {
      if (!ctx) return;
      const importUrl = `${ctx.origin}/question/bank/importquestions/import.php?courseid=${encodeURIComponent(ctx.courseId)}`;
      chrome.tabs.create({ url: importUrl });
      log(`Abierta importación del Banco de preguntas (curso ${ctx.courseId}).`, 'ok');
    });
  }

  function scanCourseSections() {
    getMoodleCourseContext((ctx) => {
      if (!ctx || !ctx.tabId) return;
      chrome.scripting.executeScript({
        target: { tabId: ctx.tabId },
        func: () => {
          const sections = [];
          const seen = new Set();
          document.querySelectorAll('li[id^="section-"], div[data-sectionid], section[data-sectionid]').forEach((el) => {
            const m = (el.id || '').match(/^section-(\d+)$/);
            const num = m ? m[1] : (el.getAttribute('data-number') || el.getAttribute('data-section') || '');
            if (num === '' || seen.has(num)) return;
            const nameEl = el.querySelector('.sectionname, h3.sectionname, .section-title, h3');
            const title = (nameEl?.textContent || `Sección ${num}`).replace(/\s+/g, ' ').trim();
            seen.add(num);
            sections.push({ num, title });
          });
          return sections.sort((a, b) => Number(a.num) - Number(b.num));
        }
      }).then((results) => {
        const list = results[0]?.result || [];
        const optionsHtml = list.length
          ? list.map((s) => `<option value="${escapeHtml(s.num)}">Sección ${escapeHtml(s.num)}: ${escapeHtml(s.title)}</option>`).join('')
          : '<option value="0">Sección 0 (General)</option>';

        ['courseSectionSelectTop', 'courseSectionSelectBank'].forEach((id) => {
          const sel = document.getElementById(id);
          if (sel) sel.innerHTML = optionsHtml;
        });
        log(list.length ? `Detectadas ${list.length} secciones del curso.` : 'No se detectaron secciones (usa Sección 0 o abre la portada del curso).', list.length ? 'ok' : 'info');
      }).catch((err) => log(`ERROR leyendo secciones: ${err.message}`, 'err'));
    });
  }

  function createQuizInSection(selectId) {
    getMoodleCourseContext((ctx) => {
      if (!ctx) return;
      const section = document.getElementById(selectId)?.value || '0';
      const quizTitle = document.getElementById('quizCategory')?.value.trim() || 'Test-UT0X-';
      const createQuizUrl = `${ctx.origin}/course/modedit.php?add=quiz&type=&course=${encodeURIComponent(ctx.courseId)}&section=${encodeURIComponent(section)}&return=0`;

      chrome.tabs.create({ url: createQuizUrl }, (newTab) => {
        if (!newTab?.id) return;
        const onUpdated = (tabId, changeInfo) => {
          if (tabId === newTab.id && changeInfo.status === 'complete') {
            chrome.tabs.onUpdated.removeListener(onUpdated);
            chrome.scripting.executeScript({
              target: { tabId: newTab.id },
              args: [quizTitle],
              func: (title) => {
                const nameInput = document.querySelector('#id_name, input[name="name"]');
                if (nameInput && !nameInput.value.trim()) {
                  nameInput.value = title;
                  nameInput.dispatchEvent(new Event('input', { bubbles: true }));
                  nameInput.dispatchEvent(new Event('change', { bubbles: true }));
                  nameInput.focus();
                }
              }
            }).catch(() => {});
          }
        };
        chrome.tabs.onUpdated.addListener(onUpdated);
      });
      log(`Abierto Crear Cuestionario en Sección ${section} con título "${quizTitle}".`, 'ok');
    });
  }

  document.getElementById('btnImportToBankTop')?.addEventListener('click', importQuestionsToBank);
  document.getElementById('btnImportToBank')?.addEventListener('click', importQuestionsToBank);
  document.getElementById('btnScanSectionsTop')?.addEventListener('click', scanCourseSections);
  document.getElementById('btnScanSectionsBank')?.addEventListener('click', scanCourseSections);
  document.getElementById('btnCreateQuizSectionTop')?.addEventListener('click', () => createQuizInSection('courseSectionSelectTop'));
  document.getElementById('btnCreateQuizSectionBank')?.addEventListener('click', () => createQuizInSection('courseSectionSelectBank'));

  // Logs
  document.getElementById('btnDownloadLogs')?.addEventListener('click', () => {
    const report = [
      `=== LOGS TÉCNICOS - Constructor Moodle Cuestionarios v${APP_VERSION} ===`,
      `Fecha: ${new Date().toLocaleString()}`,
      `Preguntas locales: ${storedQuestions.length}`,
      `\n=== EVENTOS ===`,
      ...logHistory
    ].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([report], { type: 'text/plain;charset=utf-8' }));
    a.download = `logs-moodle-cuestionarios-v${APP_VERSION}.txt`;
    a.click();
  });
});