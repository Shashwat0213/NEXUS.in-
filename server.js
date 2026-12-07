// NEXUS AI — Backend Proxy
// API key sirf yahan server-side rehti hai, browser ko kabhi nahi dikhti.

import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import 'dotenv/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.OPENROUTER_API_KEY;
const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';
const APP_TITLE = process.env.APP_TITLE || 'NEXUS AI';
const APP_URL = process.env.APP_URL || `http://localhost:${PORT}`;

if (!API_KEY) {
  console.error('❌ OPENROUTER_API_KEY missing. .env file check karein.');
  process.exit(1);
}

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- Health check ----------
app.get('/api/health', (req, res) => {
  res.json({ ok: true, app: APP_TITLE, time: new Date().toISOString() });
});

// ---------- Models list (proxy) ----------
app.get('/api/models', async (req, res) => {
  try {
    const upstream = await fetch(`${OPENROUTER_BASE}/models`, {
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'HTTP-Referer': APP_URL,
        'X-Title': APP_TITLE
      }
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err) {
    console.error('Models error:', err);
    res.status(502).json({ error: 'Upstream error', detail: err.message });
  }
});

// ---------- Chat completion (streaming proxy) ----------
app.post('/api/chat', async (req, res) => {
  try {
    const upstream = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`,
        'HTTP-Referer': APP_URL,
        'X-Title': APP_TITLE
      },
      body: JSON.stringify(req.body)
    });

    if (!upstream.ok) {
      let detail = '';
      try { detail = await upstream.text(); } catch (e) {}
      return res.status(upstream.status).send(detail || upstream.statusText);
    }

    // SSE streaming ko pipe karo
    res.status(200);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const reader = upstream.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
    res.end();
  } catch (err) {
    console.error('Chat error:', err);
    if (!res.headersSent) {
      res.status(502).json({ error: 'Upstream error', detail: err.message });
    } else {
      res.end();
    }
  }
});

app.listen(PORT, () => {
  console.log(`✅ ${APP_TITLE} backend running: http://localhost:${PORT}`);
  console.log(`   API key loaded: ${API_KEY.slice(0, 12)}…${API_KEY.slice(-4)}`);
}); 
