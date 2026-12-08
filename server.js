import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import 'dotenv/config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.OPENROUTER_API_KEY;
const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

if (!API_KEY) {
  console.error('❌ OPENROUTER_API_KEY missing. Environment Variables check karein.');
}

app.use(express.json({ limit: '2mb' }));

// 'public' folder ko frontend ke roop me serve karein
app.use(express.static(path.join(__dirname, 'public')));

// Root route par index.html bhejein
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, app: process.env.APP_TITLE || 'NEXUS AI' });
});

// Models list fetch karein
app.get('/api/models', async (req, res) => {
  try {
    const upstream = await fetch(`${OPENROUTER_BASE}/models`, {
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'HTTP-Referer': process.env.APP_URL || `https://ai-5j0p.onrender.com`,
        'X-Title': process.env.APP_TITLE || 'NEXUS AI'
      }
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch (err) {
    res.status(502).json({ error: 'Upstream error', detail: err.message });
  }
});

// Chat streaming proxy
app.post('/api/chat', async (req, res) => {
  try {
    const upstream = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`,
        'HTTP-Referer': process.env.APP_URL || `https://ai-5j0p.onrender.com`,
        'X-Title': process.env.APP_TITLE || 'NEXUS AI'
      },
      body: JSON.stringify(req.body)
    });

    if (!upstream.ok) {
      let detail = '';
      try { detail = await upstream.text(); } catch (e) {}
      return res.status(upstream.status).send(detail || upstream.statusText);
    }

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
    if (!res.headersSent) res.status(502).json({ error: err.message });
    else res.end();
  }
});

app.listen(PORT, () => {
  console.log(`✅ NEXUS AI running on port ${PORT}`);
});