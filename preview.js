document.addEventListener('DOMContentLoaded', () => {
  const DEFAULT_GROQ_KEY = '';
  let questions = [];
  let savedCart = [];
  let loadedDocs = [];
  let defaultGrade = 1;
  let defaultEnablePenalty = false;
  let defaultPenaltyPct = 25;
  let aiConfig = { provider: 'groq', apiKey: DEFAULT_GROQ_KEY, model: 'openai/gpt-oss-120b' };
  let category = 'Examen Moodle';
  let editMode = false;
  let draggedIndex = null;

  // Estado persistente del panel "Añadir al final" para mantener archivo, enfoque y tipo
  let lastAddDoc = null;
  let lastAddFocus = null;
  let lastAddType = 'multichoice';

  const esc = (s) => String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const isCodeDoc = (doc) => {
    if (!doc) return false;
    return doc.focus === 'code' || /\.(php|js|sql|html|css)$/i.test(doc.name || '');
  };

  function getFocusBadge(q) {
    const raw = q.focus || (q.code ? 'code' : 'theory');
    if (raw === 'code') return '<span class="focus-badge focus-code">💻 Código</span>';
    if (raw === 'practice') return '<span class="focus-badge focus-practice">🧪 Práctica</span>';
    if (raw === 'imported') return '<span class="focus-badge focus-imported">📥 Importada</span>';
    return '<span class="focus-badge focus-theory">📖 Teoría</span>';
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

  function showStatus(text) {
    const msg = document.getElementById('statusMsg');
    if (!msg) return;
    msg.innerText = text;
    setTimeout(() => { msg.innerText = ''; }, 3500);
  }

  // =========================================================================
  // PARSER PARA IMPORTAR MOODLE XML (.xml) Y FORMATO GIFT (.gift / .txt)
  // =========================================================================
  function stripHtmlAndExtractCode(htmlStr = '') {
    const temp = document.createElement('div');
    temp.innerHTML = htmlStr || '';

    let code = null;
    const preEl = temp.querySelector('pre');
    if (preEl) {
      code = (preEl.textContent || '').trim();
      preEl.remove();
    } else {
      const codeEl = temp.querySelector('code');
      if (codeEl && (codeEl.textContent || '').includes('\n')) {
        code = (codeEl.textContent || '').trim();
        codeEl.remove();
      }
    }

    const questionText = (temp.textContent || '').replace(/\s+/g, ' ').trim();
    return { questionText, code };
  }

  function parseMoodleXmlFile(xmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('El archivo XML no es válido.');
    }

    const imported = [];
    doc.querySelectorAll('quiz > question').forEach((qNode) => {
      const type = qNode.getAttribute('type') || '';
      if (!type || type === 'category') return;

      const name = (qNode.querySelector('name > text')?.textContent || 'Pregunta importada').trim();
      const rawQHtml = qNode.querySelector('questiontext > text')?.textContent || '';
      const { questionText, code } = stripHtmlAndExtractCode(rawQHtml);

      const rawFbHtml = qNode.querySelector('generalfeedback > text')?.textContent || '';
      const { questionText: feedback } = stripHtmlAndExtractCode(rawFbHtml);

      const gradeVal = parseFloat(qNode.querySelector('defaultgrade')?.textContent);
      const penaltyVal = parseFloat(qNode.querySelector('penalty')?.textContent);
      const grade = !Number.isNaN(gradeVal) && gradeVal > 0 ? gradeVal : defaultGrade;
      const hasPenalty = !Number.isNaN(penaltyVal) && penaltyVal > 0;
      const penaltyPct = hasPenalty ? Math.round(penaltyVal * 100) : defaultPenaltyPct;

      const base = {
        type,
        name,
        question: questionText,
        code,
        feedback,
        grade,
        penalize: hasPenalty,
        penalty: penaltyPct,
        focus: code ? 'code' : 'imported'
      };

      if (type === 'multichoice') {
        base.options = Array.from(qNode.querySelectorAll('answer')).map((ansNode) => {
          const frac = parseFloat(ansNode.getAttribute('fraction') || '0');
          const rawOpt = ansNode.querySelector('text')?.textContent || '';
          const { questionText: optText } = stripHtmlAndExtractCode(rawOpt);
          return { text: optText, fraction: frac > 0 ? 100 : 0 };
        });
      } else if (type === 'truefalse') {
        const trueAns = Array.from(qNode.querySelectorAll('answer')).find(
          (a) => (a.querySelector('text')?.textContent || '').trim().toLowerCase() === 'true'
        );
        const trueFrac = parseFloat(trueAns?.getAttribute('fraction') || '0');
        base.answer = trueFrac > 0;
      } else if (type === 'matching') {
        base.pairs = Array.from(qNode.querySelectorAll('subquestion')).map((subNode) => {
          const rawSub = subNode.querySelector('text')?.textContent || '';
          const { questionText: sub } = stripHtmlAndExtractCode(rawSub);
          const ans = (subNode.querySelector('answer > text')?.textContent || '').trim();
          return { sub, ans };
        });
      } else if (type === 'shortanswer') {
        const firstAns = qNode.querySelector('answer > text')?.textContent || '';
        base.answer = firstAns.trim();
      } else {
        base.answer = '';
      }

      imported.push(base);
    });

    return imported;
  }

  function unescapeGift(str = '') {
    return String(str)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/\\([~=#{}:\\])/g, '$1')
      .trim();
  }

  function parseMoodleGiftFile(giftText) {
    const imported = [];
    const lines = String(giftText).replace(/\r\n/g, '\n');

    // Dividir en bloques separados por líneas en blanco
    const rawBlocks = lines.split(/\n{2,}/);

    rawBlocks.forEach((block) => {
      const trimmed = block.trim();
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('$CATEGORY:')) return;

      // Buscar ::Título::
      let name = 'Pregunta GIFT';
      let rest = trimmed;
      const titleMatch = rest.match(/^::([\s\S]*?)::\s*([\s\S]*)$/);
      if (titleMatch) {
        name = unescapeGift(titleMatch[1]);
        rest = titleMatch[2].trim();
      }

      // Buscar bloque de respuestas { ... }
      const braceStart = rest.indexOf('{');
      const braceEnd = rest.lastIndexOf('}');
      if (braceStart === -1 || braceEnd <= braceStart) return;

      let promptPart = rest.slice(0, braceStart).trim();
      const answerPart = rest.slice(braceStart + 1, braceEnd).trim();

      // Quitar prefijo [html] / [markdown] / [plain]
      promptPart = promptPart.replace(/^\[(html|markdown|plain|moodle)\]/i, '');
      const unescPrompt = unescapeGift(promptPart);
      const { questionText, code } = stripHtmlAndExtractCode(unescPrompt);

      // Extraer retroalimentación ####...
      let ansContent = answerPart;
      let feedback = '';
      const fbIdx = ansContent.indexOf('####');
      if (fbIdx !== -1) {
        let rawFb = ansContent.slice(fbIdx + 4).trim();
        rawFb = rawFb.replace(/^\[(html|markdown|plain|moodle)\]/i, '');
        feedback = stripHtmlAndExtractCode(unescapeGift(rawFb)).questionText;
        ansContent = ansContent.slice(0, fbIdx).trim();
      }

      const base = {
        name,
        question: questionText,
        code,
        feedback,
        grade: defaultGrade,
        penalize: defaultEnablePenalty,
        penalty: defaultPenaltyPct,
        focus: code ? 'code' : 'imported'
      };

      const upperAns = ansContent.toUpperCase();
      if (upperAns === 'T' || upperAns === 'TRUE') {
        base.type = 'truefalse';
        base.answer = true;
      } else if (upperAns === 'F' || upperAns === 'FALSE') {
        base.type = 'truefalse';
        base.answer = false;
      } else if (ansContent.includes('->')) {
        base.type = 'matching';
        base.pairs = ansContent
          .split('\n')
          .map((l) => l.trim().replace(/^=\s*/, ''))
          .filter((l) => l.includes('->'))
          .map((l) => {
            const [sub, ...ansRest] = l.split('->');
            return { sub: unescapeGift(sub), ans: unescapeGift(ansRest.join('->')) };
          });
      } else if (/(^|\n)\s*~/.test(ansContent)) {
        base.type = 'multichoice';
        const linesOpt = ansContent.split('\n').map((l) => l.trim()).filter(Boolean);
        let detectedPenPct = 0;
        base.options = linesOpt.map((l) => {
          const isCorrect = l.startsWith('=');
          let text = l.replace(/^[=~]/, '').trim();
          const penMatch = text.match(/^%-(\d+(?:\.\d+)?)%/);
          if (penMatch) {
            detectedPenPct = parseFloat(penMatch[1]) || 0;
            text = text.slice(penMatch[0].length).trim();
          } else {
            text = text.replace(/^%\d+(?:\.\d+)?%/, '').trim();
          }
          text = text.replace(/^\[(html|markdown|plain|moodle)\]/i, '');
          return {
            text: stripHtmlAndExtractCode(unescapeGift(text)).questionText,
            fraction: isCorrect ? 100 : 0
          };
        });
        if (detectedPenPct > 0) {
          base.penalize = true;
          base.penalty = detectedPenPct;
        }
      } else {
        base.type = 'shortanswer';
        let shortAns = ansContent.replace(/^=\s*/, '').replace(/^\[(html|markdown|plain|moodle)\]/i, '');
        base.answer = unescapeGift(shortAns);
      }

      imported.push(base);
    });

    return imported;
  }

  chrome.storage.local.get(
    ['storedQuestions', 'savedCart', 'loadedDocs', 'previewCategory', 'aiProvider', 'aiKey', 'aiModel', 'defaultGrade', 'enablePenalty', 'penaltyPercent'],
    (res) => {
      questions = Array.isArray(res.storedQuestions) ? res.storedQuestions : [];
      savedCart = Array.isArray(res.savedCart) ? res.savedCart : [];
      loadedDocs = Array.isArray(res.loadedDocs) ? res.loadedDocs : [];
      category = res.previewCategory || 'Examen Moodle';
      defaultGrade = typeof res.defaultGrade === 'number' ? res.defaultGrade : 1;
      defaultEnablePenalty = Boolean(res.enablePenalty);
      defaultPenaltyPct = typeof res.penaltyPercent === 'number' ? res.penaltyPercent : 25;
      aiConfig = {
        provider: res.aiProvider || 'groq',
        apiKey: res.aiKey || DEFAULT_GROQ_KEY,
        model: res.aiModel || 'openai/gpt-oss-120b'
      };
      if (loadedDocs.length > 0) {
        lastAddDoc = 0;
        lastAddFocus = loadedDocs[0].focus || (isCodeDoc(loadedDocs[0]) ? 'code' : 'theory');
      } else {
        lastAddDoc = -1;
        lastAddFocus = 'theory';
      }
      render();
    }
  );

  function renderAddPanel() {
    const selectedDocIdx = lastAddDoc !== null && (lastAddDoc === -1 || loadedDocs[lastAddDoc])
      ? lastAddDoc
      : (loadedDocs.length > 0 ? 0 : -1);

    const docOptions = loadedDocs.length
      ? loadedDocs.map((d, idx) => `<option value="${idx}" ${idx === selectedDocIdx ? 'selected' : ''}>${esc(d.name)}</option>`).join('')
      : '<option value="-1" selected>Tema general</option>';

    const selectedFocus = lastAddFocus || (loadedDocs[selectedDocIdx]
      ? (loadedDocs[selectedDocIdx].focus || (isCodeDoc(loadedDocs[selectedDocIdx]) ? 'code' : 'theory'))
      : 'theory');

    return `
      <div class="que add-panel" style="margin-top:24px;">
        <div class="info">
          <h3>Nueva</h3>
          <div style="color:#059669;font-weight:700;">Añadir al final</div>
        </div>
        <div class="content" style="background:#f0fdf4; border-color:#86efac;">
          <div style="font-size:13px;font-weight:700;color:#166534;margin-bottom:8px;">
            ➕ Generar y añadir una pregunta nueva sin borrar ninguna
          </div>
          <div class="replace-group">
            <select class="mini-sel" id="addDoc">${docOptions}</select>
            <select class="mini-sel" id="addFocus">
              <option value="theory" ${selectedFocus === 'theory' ? 'selected' : ''}>Teoría</option>
              <option value="code" ${selectedFocus === 'code' ? 'selected' : ''}>Código</option>
              <option value="practice" ${selectedFocus === 'practice' ? 'selected' : ''}>Práctica (anon.)</option>
            </select>
            <select class="mini-sel" id="addType">
              <option value="multichoice" ${lastAddType === 'multichoice' ? 'selected' : ''}>Opción múltiple</option>
              <option value="truefalse" ${lastAddType === 'truefalse' ? 'selected' : ''}>Verdadero / Falso</option>
              <option value="shortanswer" ${lastAddType === 'shortanswer' ? 'selected' : ''}>Respuesta corta</option>
              <option value="matching" ${lastAddType === 'matching' ? 'selected' : ''}>Emparejamiento</option>
              <option value="cloze" ${lastAddType === 'cloze' ? 'selected' : ''}>Rellenar hueco (Cloze)</option>
            </select>
            <button type="button" class="btn-rep" id="btnAddNew" style="background:#059669;">➕ Generar pregunta</button>
          </div>
        </div>
      </div>`;
  }

  function renderCartPanel() {
    const itemsHtml = savedCart.length
      ? savedCart.map((q, ci) => `
          <div class="cart-item">
            <div class="cart-item-info">
              <div style="font-weight:700;color:#581c87;margin-bottom:3px;">${esc(q.name)} <span style="font-weight:400;color:#64748b;">(${esc(q.type)})</span> ${getFocusBadge(q)}</div>
              <div style="color:#334155;">${esc(q.question)}</div>
            </div>
            <div class="cart-item-actions">
              <button type="button" class="btn-rep btn-cart-add" data-ci="${ci}" style="background:#059669;">➕ Añadir al final</button>
              <button type="button" class="btn-del btn-cart-del" data-ci="${ci}">🗑️ Quitar</button>
            </div>
          </div>`).join('')
      : '<div style="font-size:12px;color:#6b21a8;">El carro está vacío. Pulsa <b>🛒 Guardar en carro</b> en cualquier pregunta antes de sustituirla o borrarla para conservarla aquí.</div>';

    return `
      <div class="cart-panel">
        <h2>
          <span>🛒 Carro de Preguntas Guardadas (${savedCart.length})</span>
          ${savedCart.length ? `<button type="button" class="btn-del" id="btnClearCart" style="background:#6b21a8;">Vaciar carro</button>` : ''}
        </h2>
        ${itemsHtml}
      </div>`;
  }

  function render() {
    document.getElementById('pageTitle').innerText = `📝 ${category} — Vista Examen Moodle (${questions.length})`;
    const root = document.getElementById('examContainer');

    const docOptions = loadedDocs.length
      ? loadedDocs.map((d, idx) => `<option value="${idx}">${esc(d.name)}</option>`).join('')
      : '<option value="-1">Tema general</option>';
    const firstFocus = loadedDocs.length > 0 ? (loadedDocs[0].focus || (isCodeDoc(loadedDocs[0]) ? 'code' : 'theory')) : 'theory';

    const questionsHtml = questions.length
      ? questions.map((q, i) => {
          const actionsBar = `
            <div class="q-actions">
              <div class="replace-group">
                <select class="mini-sel rep-doc" data-qi="${i}">${docOptions}</select>
                <select class="mini-sel rep-focus" data-qi="${i}">
                  <option value="theory" ${firstFocus === 'theory' ? 'selected' : ''}>Teoría</option>
                  <option value="code" ${firstFocus === 'code' ? 'selected' : ''}>Código</option>
                  <option value="practice" ${firstFocus === 'practice' ? 'selected' : ''}>Práctica (anon.)</option>
                </select>
                <select class="mini-sel rep-type" data-qi="${i}">
                  <option value="multichoice" ${q.type === 'multichoice' ? 'selected' : ''}>Opción múltiple</option>
                  <option value="truefalse" ${q.type === 'truefalse' ? 'selected' : ''}>Verdadero / Falso</option>
                  <option value="shortanswer" ${q.type === 'shortanswer' ? 'selected' : ''}>Respuesta corta</option>
                  <option value="matching" ${q.type === 'matching' ? 'selected' : ''}>Emparejamiento</option>
                  <option value="cloze" ${q.type === 'cloze' ? 'selected' : ''}>Rellenar hueco (Cloze)</option>
                </select>
                <button type="button" class="btn-rep" data-qi="${i}">🔄 Sustituir por nueva</button>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn-cart" data-qi="${i}">🛒 Guardar en carro</button>
                <button type="button" class="btn-del" data-qi="${i}">🗑️ Borrar</button>
              </div>
            </div>`;

          if (!editMode) {
            let ansHtml = '';
            if (q.type === 'multichoice' && Array.isArray(q.options)) {
              ansHtml = q.options.map((opt, oi) => `
                <label class="ans-row ${opt.fraction > 0 ? 'is-correct' : ''}">
                  <input type="radio" name="q_${i}">
                  <span><b>${String.fromCharCode(97 + oi)}.</b> ${esc(opt.text)} ${opt.fraction > 0 ? '✅' : ''}</span>
                </label>`).join('');
            } else if (q.type === 'truefalse') {
              ansHtml = `
                <label class="ans-row ${q.answer === true ? 'is-correct' : ''}"><input type="radio" name="q_${i}"> Verdadero ${q.answer === true ? '✅' : ''}</label>
                <label class="ans-row ${q.answer === false ? 'is-correct' : ''}"><input type="radio" name="q_${i}"> Falso ${q.answer === false ? '✅' : ''}</label>`;
            } else if (q.type === 'matching' && Array.isArray(q.pairs)) {
              ansHtml = q.pairs.map((p) => `<div class="ans-row"><b>${esc(p.sub)}</b> &rarr; ${esc(p.ans)}</div>`).join('');
            } else {
              ansHtml = `<div class="ans-row">Respuesta: <input type="text" value="${esc(q.answer || '')}" style="flex:1;padding:4px 6px;border:1px solid #cbd5e1;border-radius:4px;"></div>`;
            }

            const qGrade = (typeof q.grade === 'number' ? q.grade : defaultGrade).toFixed(2).replace('.', ',');
            const qPen = q.penalize
              ? `<div style="margin-top:2px;font-size:10px;color:#b91c1c;">Penaliza fallo: <b>-${q.penalty ?? defaultPenaltyPct}%</b></div>`
              : `<div style="margin-top:2px;font-size:10px;color:#64748b;">Sin penalización</div>`;

            return `
              <div class="que q-draggable" draggable="true" data-qi="${i}">
                <div class="info">
                  <h3>Pregunta ${i + 1}</h3>
                  <div>${esc(q.type)}</div>
                  <div>${getFocusBadge(q)}</div>
                  <div style="margin-top:2px;font-size:11px;">Puntúa como <b>${qGrade}</b></div>
                  ${qPen}
                  <div class="drag-handle" title="Arrastra para mover de posición">⠿ Arrastrar</div>
                </div>
                <div class="content">
                  <div style="font-size:11px;color:#475569;margin-bottom:4px;"><b>${esc(q.name)}</b></div>
                  <div class="qtext">${esc(q.question)}</div>
                  ${q.code ? `<pre class="qcode">${esc(q.code)}</pre>` : ''}
                  <div class="answer">${ansHtml}</div>
                  ${q.feedback ? `<div class="feedback"><b>Retroalimentación:</b> ${esc(q.feedback)}</div>` : ''}
                  ${actionsBar}
                </div>
              </div>`;
          }

          // MODO EDICIÓN
          let editAnsHtml = '';
          if (q.type === 'multichoice' && Array.isArray(q.options)) {
            editAnsHtml = q.options.map((opt, oi) => `
              <div class="ans-row">
                <input type="radio" class="corr-radio" data-qi="${i}" data-oi="${oi}" name="corr_${i}" ${opt.fraction > 0 ? 'checked' : ''}>
                <input type="text" class="edit-field opt-text" data-qi="${i}" data-oi="${oi}" style="margin:0;flex:1;" value="${esc(opt.text)}">
              </div>`).join('');
          } else if (q.type === 'truefalse') {
            editAnsHtml = `
              <select class="edit-field tf-select" data-qi="${i}">
                <option value="true" ${q.answer === true ? 'selected' : ''}>Verdadero</option>
                <option value="false" ${q.answer === false ? 'selected' : ''}>Falso</option>
              </select>`;
          } else {
            editAnsHtml = `<input type="text" class="edit-field ans-text" data-qi="${i}" value="${esc(q.answer || '')}" placeholder="Respuesta correcta">`;
          }

          const currentFocus = q.focus || (q.code ? 'code' : 'theory');

          return `
            <div class="que q-draggable" draggable="true" data-qi="${i}">
              <div class="info">
                <h3>Pregunta ${i + 1}</h3>
                <div>Editando</div>
                <label style="display:block;margin-top:6px;font-size:10px;font-weight:bold;">Enfoque:</label>
                <select class="edit-field q-focus" data-qi="${i}" style="padding:3px;font-size:11px;">
                  <option value="theory" ${currentFocus === 'theory' ? 'selected' : ''}>📖 Teoría</option>
                  <option value="code" ${currentFocus === 'code' ? 'selected' : ''}>💻 Código</option>
                  <option value="practice" ${currentFocus === 'practice' ? 'selected' : ''}>🧪 Práctica</option>
                  <option value="imported" ${currentFocus === 'imported' ? 'selected' : ''}>📥 Importada</option>
                </select>
                <label style="display:block;margin-top:4px;font-size:10px;font-weight:bold;">Nota:</label>
                <input type="number" class="edit-field q-grade" data-qi="${i}" step="0.25" min="0.25" max="10" value="${q.grade ?? defaultGrade}" style="padding:3px;">
                <label style="display:flex;align-items:center;gap:4px;margin-top:4px;font-size:10px;cursor:pointer;">
                  <input type="checkbox" class="q-penalize" data-qi="${i}" ${q.penalize ? 'checked' : ''}> Penaliza
                </label>
                <div style="display:flex;align-items:center;gap:3px;margin-top:4px;">
                  <input type="number" class="edit-field q-penalty" data-qi="${i}" min="0" max="100" step="1" value="${q.penalty ?? defaultPenaltyPct}" style="margin:0;padding:3px;width:50px;">
                  <span style="font-size:10px;">%</span>
                </div>
                <div class="drag-handle" title="Arrastra para mover de posición">⠿ Arrastrar</div>
              </div>
              <div class="content">
                <label style="font-size:11px;font-weight:bold;">Título:</label>
                <input type="text" class="edit-field q-name" data-qi="${i}" value="${esc(q.name)}">
                <label style="font-size:11px;font-weight:bold;">Enunciado:</label>
                <textarea class="edit-field q-question" data-qi="${i}">${esc(q.question)}</textarea>
                <label style="font-size:11px;font-weight:bold;">Código (opcional):</label>
                <textarea class="edit-field edit-code q-code" data-qi="${i}">${esc(q.code || '')}</textarea>
                <label style="font-size:11px;font-weight:bold;">Opciones / Respuesta correcta:</label>
                ${editAnsHtml}
                <label style="font-size:11px;font-weight:bold;">Retroalimentación:</label>
                <input type="text" class="edit-field q-feedback" data-qi="${i}" value="${esc(q.feedback || '')}">
                ${actionsBar}
              </div>
            </div>`;
        }).join('')
      : '<div class="content" style="margin-bottom:12px;">No hay preguntas todavía. Usa el panel de abajo para generar tu primera pregunta, añade una desde el carro o importa un archivo <b>.xml / .gift</b> desde el botón superior.</div>';

    root.innerHTML = questionsHtml + renderAddPanel() + renderCartPanel();
    bindCommonEvents();
    bindDragAndDrop();
    if (editMode) bindEditEvents();
  }

  function generateSingleQuestion({ docIdx, focus, qType, onSuccess, onError }) {
    const doc = docIdx >= 0 ? loadedDocs[docIdx] : null;
    const isPractice = focus === 'practice';
    const focusRule = focus === 'code'
      ? 'SOLO PROGRAMACIÓN / CÓDIGO real (incluye fragmento en "code").'
      : isPractice
        ? 'PRÁCTICA DE ALUMNO ANONIMIZADA: ignora y omite por completo nombres, apellidos, emails, DNI, teléfonos o datos personales; evalúa solo los conceptos técnicos o de código.'
        : 'SOLO TEORÍA conceptual (sin bloques de código, "code": null).';

    const docContent = doc ? (isPractice ? anonymizePersonalData(doc.text) : doc.text).slice(0, 10000) : '';

    const prompt = `Genera EXACTAMENTE 1 pregunta nueva de examen en español para Moodle de tipo "${qType}".
ENFOQUE: ${focusRule}
PROHIBIDO: no preguntes por valores arbitrarios de negocio (como el valor de IVA, precios o nombres de ejemplo) ni incluyas ningún dato personal del alumnado.
${doc ? `ARCHIVO "${doc.name}":\n${docContent}` : `Tema: ${category}`}
Devuelve ÚNICAMENTE un array JSON válido de 1 elemento con: "type": "${qType}", "name", "question", "code" (string o null), "options" (4 objetos {"text":"...","fraction":100 o 0} si es multichoice), "answer" (boolean si es truefalse, string si es shortanswer o cloze), "pairs" (array de {"sub":"...","ans":"..."} si es matching), "feedback".`;

    chrome.runtime.sendMessage(
      { type: 'AI_GENERATE_QUESTIONS', provider: aiConfig.provider, apiKey: aiConfig.apiKey, model: aiConfig.model, prompt },
      (response) => {
        if (!response || !response.ok) return onError('Error generando pregunta');
        try {
          const parsed = parseAiJson(response.content);
          const newQ = Array.isArray(parsed) ? parsed[0] : parsed;
          if (!newQ || !newQ.question) throw new Error('Formato inválido');
          newQ.focus = focus;
          newQ.grade = defaultGrade;
          newQ.penalize = defaultEnablePenalty;
          newQ.penalty = defaultPenaltyPct;
          onSuccess(newQ);
        } catch {
          onError('Error leyendo respuesta IA');
        }
      }
    );
  }

  function bindDragAndDrop() {
    const cards = document.querySelectorAll('.q-draggable');
    cards.forEach((card) => {
      card.addEventListener('dragstart', (e) => {
        if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(e.target.tagName)) {
          e.preventDefault();
          return;
        }
        draggedIndex = Number(card.dataset.qi);
        card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(draggedIndex));
      });

      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        document.querySelectorAll('.q-draggable').forEach((c) => c.classList.remove('drag-over'));
        draggedIndex = null;
      });

      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        card.classList.add('drag-over');
      });

      card.addEventListener('dragleave', () => {
        card.classList.remove('drag-over');
      });

      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drag-over');
        const targetIndex = Number(card.dataset.qi);
        if (draggedIndex === null || draggedIndex === targetIndex) return;

        const [moved] = questions.splice(draggedIndex, 1);
        questions.splice(targetIndex, 0, moved);
        chrome.storage.local.set({ storedQuestions: questions }, () => {
          showStatus(`↕️ Pregunta movida a la posición ${targetIndex + 1}`);
          render();
        });
      });
    });
  }

  function bindCommonEvents() {
    document.querySelectorAll('.rep-doc').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const qi = e.target.dataset.qi;
        const doc = loadedDocs[Number(e.target.value)];
        const focusSel = document.querySelector(`.rep-focus[data-qi="${qi}"]`);
        if (focusSel && doc) focusSel.value = doc.focus || (isCodeDoc(doc) ? 'code' : 'theory');
      });
    });

    // Mantener estado del panel "Añadir al final" al cambiar archivo, enfoque o tipo
    document.getElementById('addDoc')?.addEventListener('change', (e) => {
      const idx = Number(e.target.value);
      lastAddDoc = idx;
      const doc = loadedDocs[idx];
      const focusSel = document.getElementById('addFocus');
      if (focusSel && doc) {
        const newFocus = doc.focus || (isCodeDoc(doc) ? 'code' : 'theory');
        focusSel.value = newFocus;
        lastAddFocus = newFocus;
      }
    });

    document.getElementById('addFocus')?.addEventListener('change', (e) => {
      lastAddFocus = e.target.value;
    });

    document.getElementById('addType')?.addEventListener('change', (e) => {
      lastAddType = e.target.value;
    });

    document.querySelectorAll('.btn-cart').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const qi = Number(e.target.dataset.qi);
        const copy = JSON.parse(JSON.stringify(questions[qi]));
        savedCart.push(copy);
        chrome.storage.local.set({ savedCart }, () => {
          showStatus('🛒 Pregunta guardada en el carro');
          render();
        });
      });
    });

    document.querySelectorAll('.btn-cart-add').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const ci = Number(e.target.dataset.ci);
        const copy = JSON.parse(JSON.stringify(savedCart[ci]));
        questions.push(copy);
        chrome.storage.local.set({ storedQuestions: questions }, () => {
          showStatus('➕ Pregunta añadida desde el carro al final');
          render();
        });
      });
    });

    document.querySelectorAll('.btn-cart-del').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const ci = Number(e.target.dataset.ci);
        savedCart.splice(ci, 1);
        chrome.storage.local.set({ savedCart }, () => {
          showStatus('🗑️ Pregunta quitada del carro');
          render();
        });
      });
    });

    document.getElementById('btnClearCart')?.addEventListener('click', () => {
      savedCart = [];
      chrome.storage.local.set({ savedCart }, () => {
        showStatus('🛒 Carro vaciado');
        render();
      });
    });

    document.querySelectorAll('.btn-del:not(.btn-cart-del):not(#btnClearCart)').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const qi = Number(e.target.dataset.qi);
        questions.splice(qi, 1);
        chrome.storage.local.set({ storedQuestions: questions }, () => {
          showStatus('🗑️ Pregunta eliminada');
          render();
        });
      });
    });

    document.querySelectorAll('.btn-rep:not(.btn-cart-add):not(#btnAddNew)').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const qi = Number(e.target.dataset.qi);
        const docIdx = Number(document.querySelector(`.rep-doc[data-qi="${qi}"]`)?.value ?? -1);
        const focus = document.querySelector(`.rep-focus[data-qi="${qi}"]`)?.value || 'theory';
        const qType = document.querySelector(`.rep-type[data-qi="${qi}"]`)?.value || 'multichoice';

        e.target.disabled = true;
        e.target.innerText = '⏳ Generando...';

        generateSingleQuestion({
          docIdx,
          focus,
          qType,
          onSuccess: (newQ) => {
            questions[qi] = newQ;
            chrome.storage.local.set({ storedQuestions: questions }, () => {
              showStatus('✅ Pregunta sustituida');
              render();
            });
          },
          onError: (msg) => {
            e.target.disabled = false;
            e.target.innerText = '🔄 Sustituir por nueva';
            showStatus(`❌ ${msg}`);
          }
        });
      });
    });

    document.getElementById('btnAddNew')?.addEventListener('click', (e) => {
      const docIdx = Number(document.getElementById('addDoc')?.value ?? -1);
      const focus = document.getElementById('addFocus')?.value || 'theory';
      const qType = document.getElementById('addType')?.value || 'multichoice';

      // Guardar la última selección para que se mantenga tras renderizar
      lastAddDoc = docIdx;
      lastAddFocus = focus;
      lastAddType = qType;

      e.target.disabled = true;
      e.target.innerText = '⏳ Generando...';

      generateSingleQuestion({
        docIdx,
        focus,
        qType,
        onSuccess: (newQ) => {
          questions.push(newQ);
          chrome.storage.local.set({ storedQuestions: questions }, () => {
            showStatus('✅ Pregunta añadida al final');
            render();
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
          });
        },
        onError: (msg) => {
          e.target.disabled = false;
          e.target.innerText = '➕ Generar pregunta';
          showStatus(`❌ ${msg}`);
        }
      });
    });
  }

  function bindEditEvents() {
    document.querySelectorAll('.q-focus').forEach((el) => el.addEventListener('change', (e) => { questions[e.target.dataset.qi].focus = e.target.value; }));
    document.querySelectorAll('.q-name').forEach((el) => el.addEventListener('input', (e) => { questions[e.target.dataset.qi].name = e.target.value; }));
    document.querySelectorAll('.q-question').forEach((el) => el.addEventListener('input', (e) => { questions[e.target.dataset.qi].question = e.target.value; }));
    document.querySelectorAll('.q-code').forEach((el) => el.addEventListener('input', (e) => { questions[e.target.dataset.qi].code = e.target.value; }));
    document.querySelectorAll('.q-feedback').forEach((el) => el.addEventListener('input', (e) => { questions[e.target.dataset.qi].feedback = e.target.value; }));
    document.querySelectorAll('.opt-text').forEach((el) => el.addEventListener('input', (e) => { questions[e.target.dataset.qi].options[e.target.dataset.oi].text = e.target.value; }));
    document.querySelectorAll('.corr-radio').forEach((el) => el.addEventListener('change', (e) => {
      const qi = e.target.dataset.qi;
      const oi = Number(e.target.dataset.oi);
      questions[qi].options.forEach((o, idx) => { o.fraction = idx === oi ? 100 : 0; });
    }));
    document.querySelectorAll('.tf-select').forEach((el) => el.addEventListener('change', (e) => { questions[e.target.dataset.qi].answer = (e.target.value === 'true'); }));
    document.querySelectorAll('.ans-text').forEach((el) => el.addEventListener('input', (e) => { questions[e.target.dataset.qi].answer = e.target.value; }));
    document.querySelectorAll('.q-grade').forEach((el) => el.addEventListener('input', (e) => {
      questions[e.target.dataset.qi].grade = Math.max(0.25, parseFloat(e.target.value) || 1);
    }));
    document.querySelectorAll('.q-penalize').forEach((el) => el.addEventListener('change', (e) => {
      questions[e.target.dataset.qi].penalize = Boolean(e.target.checked);
    }));
    document.querySelectorAll('.q-penalty').forEach((el) => el.addEventListener('input', (e) => {
      questions[e.target.dataset.qi].penalty = Math.min(100, Math.max(0, parseFloat(e.target.value) || 0));
    }));
  }

  // Botón Importar XML / GIFT al editor
  document.getElementById('btnImportFile').addEventListener('click', () => {
    document.getElementById('importFileInput').click();
  });

  document.getElementById('importFileInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const lowerName = file.name.toLowerCase();
      let imported = [];

      if (lowerName.endsWith('.xml') || content.trim().startsWith('<?xml') || content.includes('<quiz>')) {
        imported = parseMoodleXmlFile(content);
      } else {
        imported = parseMoodleGiftFile(content);
      }

      if (!imported.length) {
        showStatus('⚠️ No se encontraron preguntas válidas en el archivo');
      } else {
        questions = [...questions, ...imported];
        chrome.storage.local.set({ storedQuestions: questions }, () => {
          showStatus(`📥 Importadas ${imported.length} preguntas de ${file.name}`);
          render();
        });
      }
    } catch (err) {
      showStatus(`❌ Error importando: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('btnToggleEdit').addEventListener('click', () => {
    editMode = !editMode;
    document.getElementById('btnToggleEdit').innerText = editMode ? '👁️ Ver como Examen' : '✏️ Modo Edición';
    document.getElementById('btnSaveChanges').style.display = editMode ? 'inline-block' : 'none';
    render();
  });

  document.getElementById('btnSaveChanges').addEventListener('click', () => {
    chrome.storage.local.set({ storedQuestions: questions }, () => {
      showStatus('✅ Cambios guardados en la extensión');
    });
  });

  document.getElementById('btnClearAllQuestions').addEventListener('click', () => {
    if (!questions.length) {
      showStatus('No hay preguntas para borrar');
      return;
    }
    if (!confirm(`¿Borrar las ${questions.length} preguntas del editor para empezar de 0?`)) return;
    questions = [];
    chrome.storage.local.set({ storedQuestions: [] }, () => {
      showStatus('🗑️ Todas las preguntas eliminadas');
      render();
    });
  });

  document.getElementById('btnPrint').addEventListener('click', () => window.print());
});