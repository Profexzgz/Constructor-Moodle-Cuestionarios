// Abrir el panel lateral al hacer clic en el icono de la extensión
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId });
});

// Proxy para llamadas a APIs gratuitas (Google Gemini o Groq)
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'AI_GENERATE_QUESTIONS') {
    const { provider, apiKey, model, prompt } = request;
    const cleanKey = (apiKey || '').trim();
    const systemPrompt = 'Eres un profesor experto de FP (DAW/DAM/ASIR). Devuelve ÚNICAMENTE un array JSON válido de preguntas para Moodle, sin texto adicional ni backticks de markdown. Dentro de los strings JSON (especialmente en el campo "code"), usa comillas simples (\') o escapa correctamente todas las comillas dobles (\\") para no romper JSON.parse.';

    if (provider === 'groq') {
      const groqModel = (model || 'openai/gpt-oss-120b').trim();
      const bodyPayload = {
        model: groqModel,
        temperature: 0.2,
        max_tokens: 8192,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: prompt }
        ]
      };

      // Reducir tokens internos de razonamiento en modelos gpt-oss para que no corten el JSON
      if (/gpt-oss/i.test(groqModel)) {
        bodyPayload.reasoning_effort = 'low';
      }

      fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${cleanKey}`
        },
        body: JSON.stringify(bodyPayload)
      })
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok) throw new Error(data.error?.message || `Error HTTP ${res.status} en Groq API`);
          const choice = data.choices?.[0];
          const text = choice?.message?.content || '[]';
          if (choice?.finish_reason === 'length') {
            throw new Error('La respuesta de Groq se cortó por límite de longitud. Prueba con menos preguntas o con Gemini.');
          }
          sendResponse({ ok: true, content: text });
        })
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }

    // Por defecto: Google Gemini API con modelos actuales
    const geminiModel = (model || 'gemini-3.5-flash-lite').trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(cleanKey)}`;

    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: `${systemPrompt}\n\n${prompt}` }]
          }
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
          maxOutputTokens: 8192
        }
      })
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || `Error HTTP ${res.status} en Gemini API`);
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
        sendResponse({ ok: true, content: text });
      })
      .catch((err) => sendResponse({ ok: false, error: err.message }));

    return true;
  }
});