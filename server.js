/*
 * Servidor do Chat de Relatórios.
 * - Serve a interface (pasta public/).
 * - Repassa as mensagens para a API do Gemini, mantendo a chave apenas no servidor.
 * As planilhas não passam por aqui: o navegador executa as consultas e envia só os resultados.
 */
import express from 'express';
import { fileURLToPath } from 'node:url';

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.7-flash';
const BASE_URL = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
const API_URL = `${BASE_URL}/v1beta/models/${MODEL}:generateContent`;

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));

app.get('/api/status', (req, res) => {
  res.json({ ready: Boolean(API_KEY), model: MODEL });
});

app.post('/api/chat', async (req, res) => {
  if (!API_KEY) {
    return res.status(503).json({ error: { code: 'no_key', message: 'Chave GEMINI_API_KEY não configurada no servidor.' } });
  }
  const { system, contents, tools } = req.body || {};
  if (!Array.isArray(contents) || !contents.length) {
    return res.status(400).json({ error: { code: 'invalid_request', message: 'Envie "contents" com ao menos uma mensagem.' } });
  }

  try {
    const r = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': API_KEY },
      body: JSON.stringify({
        systemInstruction: system ? { parts: [{ text: String(system) }] } : undefined,
        contents,
        tools: Array.isArray(tools) && tools.length ? [{ functionDeclarations: tools }] : undefined,
        generationConfig: { maxOutputTokens: 8192 }
      })
    });
    const data = await r.json().catch(() => ({}));

    if (!r.ok) {
      const status = r.status === 429 ? 429 : r.status === 400 ? 400 : 502;
      const message = r.status === 429
        ? 'Limite de uso da API atingido. Tente de novo em alguns minutos.'
        : (data.error && data.error.message) || 'A API do Gemini respondeu com erro.';
      return res.status(status).json({ error: { code: 'upstream_' + r.status, message } });
    }

    const cand = (data.candidates || [])[0];
    if (!cand || !cand.content) {
      const reason = (data.promptFeedback && data.promptFeedback.blockReason) || (cand && cand.finishReason) || 'sem resposta';
      return res.status(502).json({ error: { code: 'empty', message: 'A IA não respondeu (' + reason + '). Reformule a pergunta.' } });
    }
    res.json({ parts: cand.content.parts || [], finishReason: cand.finishReason });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: { code: 'network', message: 'Não foi possível conectar à API do Gemini.' } });
  }
});

app.listen(PORT, () => {
  console.log(`Chat de Relatórios em http://localhost:${PORT}`);
  if (!API_KEY) console.warn('Aviso: defina GEMINI_API_KEY no arquivo .env para ativar a IA.');
});
