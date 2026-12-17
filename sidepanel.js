document.addEventListener('DOMContentLoaded', () => {
  const APP_VERSION = (typeof EXTENSION_VERSION_DATA !== 'undefined') ? EXTENSION_VERSION_DATA.current : '1.1';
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
    const line = `[${iso}] [${type.toUpperCase()}] ${msg}`;
    logHistory.push(line);

    if (debugLog) {
      const entry = document.createElement('div');
      entry.className = `log-entry ${type === 'err' ? 'log-err' : type === 'ok' ? 'log-ok' : ''}`;
      entry.innerText = `[${shortTime}] [${type.toUpperCase()}] ${msg}`;
      debugLog.appendChild(entry);
      debugLog.scrollTop = debugLog.scrollHeight;
    }
  }

  // Captura global de errores no controlados para que siempre aparezcan en el log
  window.addEventListener('error', (e) => {
    log(`JS ERROR: ${e.message} (línea ${e.lineno}, col ${e.colno})`, 'err');
  });
  window.addEventListener('unhandledrejection', (e) => {
    log(`PROMISE ERROR: ${e.reason?.message || e.reason}`, 'err');
  });

  function escapeHtml(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  log(`Iniciado Constructor Moodle Cuestionarios v${APP_VERSION}`, 'ok');

  chrome.storage.local.get(['storedQuestions', 'aiUrl', 'aiKey', 'aiModel'], (res) => {
    if (Array.isArray(res.storedQuestions)) storedQuestions = res.storedQuestions;
    const aiUrlEl = document.getElementById('aiUrl');
    const aiKeyEl = document.getElementById('aiKey');
    const aiModelEl = document.getElementById('aiModel');
    if (res.aiUrl && aiUrlEl) aiUrlEl.value = res.aiUrl;
    if (res.aiKey && aiKeyEl) aiKeyEl.value = res.aiKey;
    if (res.aiModel && aiModelEl) aiModelEl.value = res.aiModel;
    log(`Storage cargado: ${storedQuestions.length} preguntas locales.`);
    renderBank();
  });

  // Control de pestañas
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      const targetPanel = document.getElementById(tab.dataset.tab);
      if (targetPanel) targetPanel.classList.add('active');
      log(`Cambio de pestaña -> ${tab.innerText.trim()}`);
    });
  });

  // =========================================================================
  // 1. LECTURA DE CATEGORÍAS DE MOODLE (/question/edit.php)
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
    box.innerHTML = moodleCategories.map((cat, idx) => {
      const checked = hasActive ? cat.isActive : (idx === 0);
      return `
        <div class="cat-item">
          <input type="checkbox" id="mcat_${idx}" data-idx="${idx}" ${checked ? 'checked' : ''}>
          <label for="mcat_${idx}">
            ${escapeHtml(cat.name)}
            ${cat.isActive ? '<span class="badge-active">ACTUAL</span>' : ''}
          </label>
        </div>
      `;
    }).join('');

    box.querySelectorAll('input[type="checkbox"]').forEach((chk) => {
      chk.addEventListener('change', updateCatCounter);
    });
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
      if (!tabs[0]) {
        log('ERROR: No se encontró pestaña activa.', 'err');
        return;
      }

      const tab = tabs[0];
      log(`Escaneando categorías en: ${tab.url}`);

      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const url = new URL(window.location.href);
          const courseId = url.searchParams.get('courseid') || '';

          let activeCatId = '';
          const filterParam = url.searchParams.get('filter');
          if (filterParam) {
            try {
              const parsed = JSON.parse(filterParam);
              const vals = parsed?.category?.values;
              if (Array.isArray(vals) && vals.length > 0) activeCatId = String(vals[0]);
            } catch {}
          }
          if (!activeCatId && url.searchParams.get('cat')) {
            activeCatId = String(url.searchParams.get('cat').split(',')[0]);
          }

          const cats = [];
          const seen = new Set();

          const selects = document.querySelectorAll(
            'select#id_selectacategory, select[name="category"], select[data-field-name="category"], .filter-value select'
          );

          selects.forEach((sel) => {
            Array.from(sel.options).forEach((opt) => {
              const rawVal = (opt.value || '').trim();
              const label = (opt.textContent || '').replace(/\s+/g, ' ').trim();
              if (!rawVal || !label || label.toLowerCase().includes('seleccionar')) return;
              const catId = rawVal.split(',')[0];
              if (!/^\d+$/.test(catId) || seen.has(catId)) return;
              seen.add(catId);
              cats.push({
                id: catId,
                name: label,
                isActive: activeCatId ? (catId === activeCatId) : Boolean(opt.selected)
              });
            });
          });

          if (cats.length === 0) {
            const rows = document.querySelectorAll('#categoryquestions tbody tr');
            if (rows.length > 0) {
              cats.push({
                id: activeCatId || 'current',
                name: `Categoría visible en pantalla (${rows.length} preguntas)`,
                isActive: true
              });
            }
          }

          return {
            ok: true,
            url: window.location.href,
            courseId,
            activeCatId,
            categories: cats,
            visibleRows: document.querySelectorAll('#categoryquestions tbody tr').length
          };
        }
      }).then((results) => {
        const res = results[0]?.result;
        if (!res) {
          log('ERROR: El script no devolvió datos desde Moodle.', 'err');
          return;
        }

        activeMoodleTabInfo = {
          url: res.url,
          courseId: res.courseId,
          activeCatId: res.activeCatId
        };
        moodleCategories = res.categories || [];
        log(`Moodle OK | courseId=${res.courseId || 'N/A'} | catActiva=${res.activeCatId || 'N/A'} | filas=${res.visibleRows} | categorías=${moodleCategories.length}`, 'ok');

        if (!moodleCategories.length) {
          log('No se detectaron categorías. Abre Banco de preguntas (question/edit.php).', 'err');
          return;
        }
        renderMoodleCategories();
      }).catch((err) => log(`ERROR executeScript: ${err.message}`, 'err'));
    });
  });

  // =========================================================================
  // 2. IMPRIMIR PDF POR CATEGORÍAS (CON OPCIÓN DE RESPUESTA CORRECTA)
  // =========================================================================
  document.getElementById('btnPrintMoodleCats')?.addEventListener('click', () => {
    const selectedIdxs = Array.from(document.querySelectorAll('#moodleCatsList input[type="checkbox"]:checked'))
      .map((c) => parseInt(c.dataset.idx, 10));
    const selectedCats = selectedIdxs.map((i) => moodleCategories[i]).filter(Boolean);
    const includeAnswers = Boolean(document.getElementById('chkIncludeAnswers')?.checked);

    if (!selectedCats.length) {
      log('Marca al menos 1 categoría para generar el PDF.', 'err');
      return;
    }

    log(`Extrayendo ${selectedCats.length} categoría(s) | incluirRespuestas=${includeAnswers}...`);

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs[0]) {
        log('ERROR: Pestaña activa no encontrada.', 'err');
        return;
      }

      chrome.scripting.executeScript({
        target: { tabId: tabs[0].id },
        func: async (cats, courseId, withAnswers) => {
          const sections = [];
          const stats = { fetchedPreviews: 0, answersFound: 0, previewErrors: 0, missingId: 0 };

          function cleanFormulation(el) {
            el.querySelectorAll('script, style, .accesshide, .qtype_multichoice_clearchoice, .im-controls, a[href*="clearchoice"]').forEach((n) => n.remove());
            el.querySelectorAll('legend').forEach((n) => n.remove());
            return el.innerHTML;
          }

          for (const cat of cats) {
            let doc = document;

            if (cat.id !== 'current' && !cat.isActive && courseId) {
              const filterObj = {
                category: { name: 'category', jointype: 1, values: [parseInt(cat.id, 10)] }
              };
              const targetUrl = `${window.location.origin}/question/edit.php?courseid=${encodeURIComponent(courseId)}&filter=${encodeURIComponent(JSON.stringify(filterObj))}&qperpage=100`;
              try {
                const res = await fetch(targetUrl, { credentials: 'include' });
                const html = await res.text();
                doc = new DOMParser().parseFromString(html, 'text/html');
              } catch (e) {
                console.error('Error fetch categoría:', cat.id, e);
              }
            }

            const rows = Array.from(doc.querySelectorAll('#categoryquestions tbody tr'));
            const questions = [];

            for (let i = 0; i < rows.length; i++) {
              const tr = rows[i];

              const nameEl = tr.querySelector(
                '.questionname a, .questionname, td.questionname, a[href*="editquestion"], span.questionname'
              );
              let name = nameEl ? nameEl.innerText.replace(/\s+/g, ' ').trim() : '';

              let qId = '';
              const chk = tr.querySelector('input[type="checkbox"][name^="q"]');
              if (chk) qId = chk.name.replace(/^q/, '');
              if (!qId) {
                const editLink = tr.querySelector('a[href*="id="]');
                const m = editLink?.getAttribute('href')?.match(/[?&]id=(\d+)/);
                if (m) qId = m[1];
              }

              let qHtml = '';
              let correctAnswer = '';

              if (qId) {
                try {
                  const prevUrl = `${window.location.origin}/question/bank/previewquestion/preview.php?id=${qId}&courseid=${encodeURIComponent(courseId)}`;
                  const prevRes = await fetch(prevUrl, { credentials: 'include' });
                  if (prevRes.ok) {
                    const prevHtml = await prevRes.text();
                    const prevDoc = new DOMParser().parseFromString(prevHtml, 'text/html');
                    const qBox = prevDoc.querySelector('.que .formulation, .qtext');
                    if (qBox) {
                      qHtml = cleanFormulation(qBox);
                      stats.fetchedPreviews++;
                    }
                    if (!name || name.toLowerCase() === 'editar pregunta') {
                      const h = prevDoc.querySelector('.page-header-headings h1, h2');
                      if (h) name = h.innerText.replace(/\s+/g, ' ').trim();
                    }

                    if (withAnswers) {
                      const ra = prevDoc.querySelector('.rightanswer');
                      if (ra) {
                        correctAnswer = ra.innerText.replace(/\s+/g, ' ').trim();
                      } else {
                        const form = prevDoc.querySelector('form#responseform, form[action*="preview.php"]');
                        const fillBtn =
                          prevDoc.querySelector('input[name="fillcorrect"], button[name="fillcorrect"], input[name="fill"], button[name="fill"]') ||
                          Array.from(prevDoc.querySelectorAll('input[type="submit"], button[type="submit"]'))
                            .find((b) => /rellenar|fill/i.test((b.value || '') + ' ' + (b.innerText || '')));

                        if (form && fillBtn) {
                          const fd = new FormData(form);
                          if (fillBtn.name) fd.set(fillBtn.name, fillBtn.value || '1');
                          const actionUrl = form.getAttribute('action')
                            ? new URL(form.getAttribute('action'), prevUrl).href
                            : prevUrl;

                          const resFill = await fetch(actionUrl, {
                            method: 'POST',
                            body: fd,
                            credentials: 'include'
                          });
                          if (resFill.ok) {
                            const fillHtml = await resFill.text();
                            const fillDoc = new DOMParser().parseFromString(fillHtml, 'text/html');
                            const qBoxFilled = fillDoc.querySelector('.que .formulation, .qtext');
                            if (qBoxFilled) {
                              qHtml = cleanFormulation(qBoxFilled);
                            }

                            const checkedInputs = Array.from(fillDoc.querySelectorAll('.que .answer input:checked'));
                            if (checkedInputs.length > 0) {
                              const labels = checkedInputs.map((inp) => {
                                const lbl = (inp.id ? fillDoc.querySelector(`label[for="${inp.id}"]`) : null) || inp.closest('div, p, li');
                                return lbl ? lbl.innerText.replace(/\s+/g, ' ').trim() : '';
                              }).filter(Boolean);
                              if (labels.length > 0) correctAnswer = labels.join(' | ');
                            }

                            if (!correctAnswer) {
                              const raFill = fillDoc.querySelector('.rightanswer');
                              if (raFill) correctAnswer = raFill.innerText.replace(/\s+/g, ' ').trim();
                            }
                          }
                        }
                      }
                      if (correctAnswer) stats.answersFound++;
                    }
                  } else {
                    stats.previewErrors++;
                  }
                } catch {
                  stats.previewErrors++;
                }
              } else {
                stats.missingId++;
              }

              if (!name || name.toLowerCase() === 'editar pregunta') name = `Pregunta ${i + 1}`;
              if (!qHtml) {
                const qTextEl = tr.querySelector('.questiontext');
                qHtml = qTextEl ? qTextEl.innerHTML : '<em>(No se pudo extraer el enunciado)</em>';
              }

              questions.push({ name, qId, qHtml, correctAnswer });
            }

            sections.push({ category: cat.name, id: cat.id, questions });
          }

          return { ok: true, sections, stats };
        },
        args: [selectedCats, activeMoodleTabInfo.courseId, includeAnswers]
      }).then((results) => {
        const res = results[0]?.result;
        if (!res || !res.sections) {
          log('ERROR: No se pudieron leer las preguntas de Moodle.', 'err');
          return;
        }

        const totalQ = res.sections.reduce((acc, s) => acc + s.questions.length, 0);
        log(`OK | preguntas=${totalQ} | previews=${res.stats.fetchedPreviews} | respuestas=${res.stats.answersFound} | errPreview=${res.stats.previewErrors}`, 'ok');

        const htmlSections = res.sections.map((sec, sIdx) => `
          <section style="${sIdx > 0 ? 'break-before:page;page-break-before:always;' : ''}">
            <h1 style="color:#1e40af;border-bottom:2px solid #cbd5e1;padding-bottom:6px;">${escapeHtml(sec.category)} (${sec.questions.length})</h1>
            ${sec.questions.length === 0
              ? '<p style="color:#64748b;">No se encontraron preguntas en esta categoría.</p>'
              : sec.questions.map((q, qIdx) => `
                <div style="border:1px solid #cbd5e1;border-radius:6px;padding:12px;margin-bottom:12px;break-inside:avoid;">
                  <div style="font-size:12px;color:#1e40af;font-weight:bold;margin-bottom:6px;">${qIdx + 1}. ${escapeHtml(q.name)}</div>
                  <div style="font-size:13px;line-height:1.5;">${q.qHtml}</div>
                  ${includeAnswers && q.correctAnswer
                    ? `<div style="margin-top:8px;padding:6px 8px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:4px;font-size:12px;color:#065f46;"><strong>Respuesta correcta:</strong> ${escapeHtml(q.correctAnswer)}</div>`
                    : ''}
                </div>
              `).join('')}
          </section>
        `).join('');

        const fullHtml = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Preguntas Moodle por Categorías</title>
          <style>
            body{font-family:system-ui,sans-serif;max-width:860px;margin:20px auto;padding:0 16px;color:#0f172a;}
            pre, code{background:#f1f5f9;padding:4px 6px;border-radius:4px;overflow-x:auto;}
            fieldset{border:none;padding:0;margin:8px 0 0 0;}
            .answer > div{display:flex;align-items:flex-start;gap:6px;margin:4px 0;}
            .answer > div p{margin:0;}
            .answernumber{font-weight:600;margin-right:4px;}
          </style></head>
          <body>${htmlSections}<script>window.onload=()=>setTimeout(()=>window.print(),300);</script></body></html>`;

        chrome.tabs.create({ url: URL.createObjectURL(new Blob([fullHtml], { type: 'text/html;charset=utf-8' })) });
      }).catch((err) => log(`ERROR generando PDF de categorías: ${err.message}`, 'err'));
    });
  });

  // =========================================================================
  // 3. LECTURA DE PDFs / TXT Y DETECCIÓN DE CÓDIGO (PHP, JS, SQL)
  // =========================================================================
  function detectLanguages(text) {
    const langs = [];
    if (/<\?php|\$[a-zA-Z_]\w*\s*=|\becho\s+/i.test(text)) langs.push('PHP');
    if (/\b(const|let|var|function|console\.log|document\.querySelector|=>)\b/.test(text)) langs.push('JS');
    if (/\b(SELECT\s+.+\s+FROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|CREATE\s+TABLE|WHERE\s+)/i.test(text)) langs.push('SQL');
    return langs;
  }

  document.getElementById('pdfInput')?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    for (const file of files) {
      let text = '';
      if (file.name.toLowerCase().endsWith('.pdf')) {
        const buf = await file.arrayBuffer();
        text = window.LocalPdfExtractor ? await window.LocalPdfExtractor.extractText(buf) : '';
      } else {
        text = await file.text();
      }
      const langs = detectLanguages(text);
      loadedDocs.push({ name: file.name, text: text.slice(0, 18000), langs });
      log(`Archivo cargado: ${file.name} (${text.length} chars${langs.length ? ' · ' + langs.join(', ') : ''})`, 'ok');
    }
    renderFileList();
  });

  function renderFileList() {
    const box = document.getElementById('fileList');
    if (!box) return;
    if (!loadedDocs.length) {
      box.innerHTML = '<span style="color:#94a3b8;">No hay archivos cargados todavía.</span>';
      return;
    }
    box.innerHTML = loadedDocs.map((d) => `
      <div class="file-item" style="justify-content:space-between;">
        <span>${escapeHtml(d.name)}</span>
        <span>${d.langs.map((l) => `<span class="badge-code">${l}</span>`).join('')}</span>
      </div>
    `).join('');
  }

  document.getElementById('btnClearFiles')?.addEventListener('click', () => {
    loadedDocs = [];
    const input = document.getElementById('pdfInput');
    if (input) input.value = '';
    renderFileList();
    log('Lista de PDFs vaciada.');
  });

  // =========================================================================
  // 4. GENERACIÓN LOCAL DE PREGUNTAS Y EXPORTACIÓN XML / PDF
  // =========================================================================
  function getSelectedTypes() {
    return Array.from(document.querySelectorAll('.qtype:checked')).map((c) => c.value);
  }

  function shuffle(arr) {
    return [...arr].sort(() => Math.random() - 0.5);
  }

  function generateLocalQuestions(combinedText, langs, types, count, randomOrder) {
    const sentences = combinedText
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 35 && s.length < 180);

    const results = [];
    const pool = [...types];
    const codeTemplates = {
      PHP: [{
        type: 'multichoice',
        name: 'Salida PHP - Variable',
        question: '¿Qué salida producirá el siguiente fragmento de PHP?',
        code: '<?php\n$x = 10;\n$y = "5";\necho $x + $y;\n?>',
        options: [
          { text: '15', fraction: 100 },
          { text: '105', fraction: 0 },
          { text: 'Error fatal', fraction: 0 },
          { text: '$x + $y', fraction: 0 }
        ],
        feedback: 'En PHP el operador + realiza suma numérica.'
      }],
      JS: [{
        type: 'multichoice',
        name: 'Salida JS - Array length',
        question: '¿Qué mostrará la consola al ejecutar este código JavaScript?',
        code: 'const nums = [1, 2, 3];\nconsole.log(nums.length);',
        options: [
          { text: '3', fraction: 100 },
          { text: '2', fraction: 0 },
          { text: 'undefined', fraction: 0 },
          { text: '4', fraction: 0 }
        ],
        feedback: 'length devuelve el número de elementos del array.'
      }],
      SQL: [{
        type: 'cloze',
        name: 'Rellenar hueco SQL - WHERE',
        question: 'Completa la cláusula SQL que falta para filtrar las filas:',
        code: 'SELECT nombre FROM alumnos\n{1:SHORTANSWER:=WHERE} nota >= 5;',
        answer: 'WHERE',
        feedback: 'WHERE se utiliza para filtrar registros según una condición.'
      }]
    };

    for (let i = 0; i < count; i++) {
      const qType = randomOrder ? pool[Math.floor(Math.random() * pool.length)] : pool[i % pool.length];
      const lang = langs.length ? langs[i % langs.length] : null;
      if (lang && codeTemplates[lang] && i < langs.length * 2) {
        const tpl = codeTemplates[lang][i % codeTemplates[lang].length];
        results.push({ ...tpl, id: `Q_${Date.now()}_${i}`, name: `${tpl.name} (${i + 1})`, lang });
        continue;
      }

      const base = sentences[i % (sentences.length || 1)] || 'Contenido técnico de la unidad.';
      const words = base.split(/\s+/).filter((w) => w.length > 4);
      const keyword = (words[Math.floor(words.length / 2)] || 'concepto').replace(/[.,;:()]/g, '');

      if (qType === 'truefalse') {
        results.push({ id: `Q_${Date.now()}_${i}`, type: 'truefalse', name: `VF - P${i + 1}`, question: `Según los apuntes: "${base}"`, answer: true, feedback: 'Afirmación extraída del temario.' });
      } else if (qType === 'shortanswer') {
        results.push({ id: `Q_${Date.now()}_${i}`, type: 'shortanswer', name: `Corta - P${i + 1}`, question: `Escribe el término que falta: "${base.replace(keyword, '______')}"`, answer: keyword, feedback: `Término correcto: ${keyword}` });
      } else if (qType === 'cloze') {
        results.push({ id: `Q_${Date.now()}_${i}`, type: 'cloze', name: `Cloze - P${i + 1}`, question: `Rellena el hueco:\n"${base.replace(keyword, `{1:SHORTANSWER:=${keyword}}`)}"`, answer: keyword, feedback: `Palabra correcta: ${keyword}` });
      } else if (qType === 'matching') {
        results.push({ id: `Q_${Date.now()}_${i}`, type: 'matching', name: `Emparejar - P${i + 1}`, question: 'Relaciona cada lenguaje con su función principal:', pairs: [{ sub: 'PHP', ans: 'Ejecución en el servidor' }, { sub: 'JavaScript', ans: 'Interactividad en el cliente' }, { sub: 'SQL', ans: 'Consulta de bases de datos' }], feedback: 'Emparejamiento básico de desarrollo web.' });
      } else {
        results.push({ id: `Q_${Date.now()}_${i}`, type: 'multichoice', name: `Opción múltiple - P${i + 1}`, question: `Completa correctamente:\n"${base.replace(keyword, '______')}"`, options: shuffle([{ text: keyword, fraction: 100 }, { text: 'Ninguna de las anteriores', fraction: 0 }, { text: 'Solo en ejecución síncrona', fraction: 0 }, { text: 'Requiere compilación previa', fraction: 0 }]), feedback: `La respuesta correcta es "${keyword}".` });
      }
    }
    return results;
  }

  document.getElementById('btnGenerate')?.addEventListener('click', () => {
    const types = getSelectedTypes();
    if (!types.length) {
      log('Selecciona al menos un tipo de pregunta.', 'err');
      return;
    }
    const num = parseInt(document.getElementById('numQuestions')?.value, 10) || 5;
    const randomOrder = Boolean(document.getElementById('chkRandomOrder')?.checked);
    const combinedText = loadedDocs.map((d) => d.text).join('\n\n');
    const allLangs = [...new Set(loadedDocs.flatMap((d) => d.langs))];

    if (!combinedText.trim()) {
      log('Carga al menos un PDF o TXT antes de generar.', 'err');
      return;
    }

    const newQuestions = generateLocalQuestions(combinedText, allLangs, types, num, randomOrder);
    storedQuestions = [...storedQuestions, ...newQuestions];
    chrome.storage.local.set({ storedQuestions });
    renderBank();
    log(`Generadas ${newQuestions.length} preguntas locales. Total: ${storedQuestions.length}.`, 'ok');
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

  document.getElementById('btnPrintPdf')?.addEventListener('click', () => {
    if (!storedQuestions.length) {
      log('No hay preguntas generadas localmente para el PDF.', 'err');
      return;
    }
    const cat = document.getElementById('quizCategory')?.value.trim() || 'Test';
    const itemsHtml = storedQuestions.map((q, idx) => `
      <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px;margin-bottom:10px;break-inside:avoid;">
        <div style="font-size:11px;color:#2563eb;font-weight:bold;">Pregunta ${idx + 1} · ${escapeHtml(q.name)} (${escapeHtml(q.type)})</div>
        <div style="margin-top:4px;">${escapeHtml(q.question)}</div>
        ${q.code ? `<pre style="background:#f1f5f9;padding:8px;border-radius:5px;overflow-x:auto;"><code>${escapeHtml(q.code)}</code></pre>` : ''}
      </div>
    `).join('');
    const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Revisión ${escapeHtml(cat)}</title></head>
      <body style="font-family:system-ui,sans-serif;max-width:850px;margin:20px auto;"><h1>${escapeHtml(cat)}</h1>${itemsHtml}
      <script>window.onload=()=>setTimeout(()=>window.print(),250);</script></body></html>`;
    chrome.tabs.create({ url: URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })) });
    log('PDF de preguntas locales abierto para impresión.', 'ok');
  });

  function exportMoodleXml() {
    if (!storedQuestions.length) {
      log('No hay preguntas locales para exportar a Moodle XML.', 'err');
      return;
    }
    const category = document.getElementById('quizCategory')?.value.trim() || 'UT-General';
    const cdata = (s = '') => `<![CDATA[${String(s)}]]>`;
    const xmlItems = storedQuestions.map((q) => {
      const qHtml = `<p>${escapeHtml(q.question)}</p>${q.code && q.type !== 'cloze' ? `<pre><code>${escapeHtml(q.code)}</code></pre>` : ''}`;
      return `
  <question type="${q.type === 'cloze' ? 'cloze' : q.type}">
    <name><text>${cdata(q.name)}</text></name>
    <questiontext format="html"><text>${cdata(qHtml)}</text></questiontext>
  </question>`;
    }).join('\n');
    const fullXml = `<?xml version="1.0" encoding="UTF-8"?>\n<quiz>\n  <question type="category"><category><text>$course$/${category}</text></category></question>${xmlItems}\n</quiz>`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([fullXml], { type: 'application/xml;charset=utf-8' }));
    a.download = `moodle-${category.replace(/\s+/g, '_')}.xml`;
    a.click();
    log(`Exportado ${a.download} (${storedQuestions.length} preguntas).`, 'ok');
  }

  document.getElementById('btnExportXml')?.addEventListener('click', exportMoodleXml);
  document.getElementById('btnExportXmlFromBank')?.addEventListener('click', exportMoodleXml);

  // Descarga de logs técnicos detallados
  document.getElementById('btnDownloadLogs')?.addEventListener('click', () => {
    const report = [
      `=== LOGS TÉCNICOS - Constructor Moodle Cuestionarios v${APP_VERSION} ===`,
      `Fecha: ${new Date().toLocaleString()}`,
      `URL Moodle activa: ${activeMoodleTabInfo.url || 'N/A'}`,
      `Curso ID: ${activeMoodleTabInfo.courseId || 'N/A'}`,
      `Categoría activa ID: ${activeMoodleTabInfo.activeCatId || 'N/A'}`,
      `Categorías detectadas: ${moodleCategories.length}`,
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