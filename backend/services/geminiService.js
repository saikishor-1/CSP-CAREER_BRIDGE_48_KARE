const CANDIDATE_MODELS = [
  'gemini-3.6-flash',
  'gemini-3.8-flash',
  'gemini-3.5-flash',
  'gemini-flash-latest'
];

/**
 * Executes a resilient generation request against Google Gemini API with automatic fallback.
 * Keeps GEMINI_API_KEY confidential and server-side.
 * 
 * @param {string} prompt 
 * @param {string|null} systemInstruction 
 * @returns {Promise<{ text: string, modelUsed: string }>}
 */
async function generateGeminiReply(prompt, systemInstruction = null, options = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in backend environment');
  }

  const {
    jsonMode = false,
    disableThinking = false,
    maxOutputTokens = jsonMode ? 4096 : 1024,
    timeoutMs = 15000,
    maxModels = CANDIDATE_MODELS.length
  } = options;

  let lastError = null;
  const modelsToTry = CANDIDATE_MODELS.slice(0, maxModels);

  for (const model of modelsToTry) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const generationConfig = {
        temperature: 0.2,
        maxOutputTokens
      };
      if (jsonMode) {
        generationConfig.responseMimeType = 'application/json';
      }
      if (disableThinking) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const payload = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig
      };

      if (systemInstruction) {
        payload.systemInstruction = {
          parts: [{ text: systemInstruction }]
        };
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (res.ok) {
        const data = await res.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          return { text, modelUsed: model };
        }
      } else {
        const errBody = await res.text();
        lastError = new Error(`Gemini model ${model} returned ${res.status}: ${errBody.slice(0, 150)}`);
      }
    } catch (err) {
      clearTimeout(timeout);
      lastError = err;
    }
  }

  throw lastError || new Error('All Gemini candidate models failed to generate response');
}

module.exports = {
  generateGeminiReply,
  CANDIDATE_MODELS
};
