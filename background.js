// Abrir el panel lateral al hacer clic en el icono de la extensión
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId });
});

// Proxy para llamadas a API externa de IA (opcional: OpenAI / Gemini compatible)
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'AI_GENERATE_QUESTIONS') {
    const { apiUrl, apiKey, model, prompt } = request;

    fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: model || 'gpt-4o-mini',
        temperature: 0.4,
        messages: [
          {
            role: 'system',
            content: 'Eres un profesor experto de FP (DAW/DAM/ASIR). Devuelve ÚNICAMENTE un array JSON válido de preguntas para Moodle, sin texto adicional ni backticks de markdown.'
          },
          { role: 'user', content: prompt }
        ]
      })
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || 'Error en la API de IA');
        sendResponse({ ok: true, content: data.choices?.[0]?.message?.content || '[]' });
      })
      .catch((err) => sendResponse({ ok: false, error: err.message }));

    return true;
  }
});