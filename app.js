(function(){
  'use strict';

  /* ============================================================
     SMART MULTI-PROVIDER SYSTEM
     1. Groq (Fastest)
     2. Google Gemini (Yeh aapki nayi key hai)
     3. OpenRouter (Backup)
  ============================================================ */
  const PROVIDERS = [
    {
      type: 'groq',
      name: 'Groq',
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: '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',
      model: 'llama-3.1-8b-instant'
    },
    {
      type: 'gemini',
      name: 'Google Gemini',
      // Gemini ka URL aur model ID format thoda alag hota hai
      endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:streamGenerateContent',
      apiKey: 'AQ.Ab8RN6IiM56v6rYaDx8iBl0vpC4WARo_Hg4p_z7i4NCVUDBEUw',
      model: 'gemini-1.5-flash'
    },
    {
      type: 'openrouter',
      name: 'OpenRouter',
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: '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',
      model: 'meta-llama/llama-3.3-70b-instruct:free'
    }
  ];

  const CFG = {
    TEMPERATURE: 0.7,
    MAX_TOKENS: 2048,
    SYSTEM_PROMPT: 'You are NEXUS, a brilliant, helpful AI assistant. Answer clearly and concisely. Use markdown when useful. Be warm and thoughtful.'
  };

  const STORAGE_CHATS = 'nexus.chats.v1';
  const STORAGE_THEME = 'nexus.theme.v1';

  const $ = (id) => document.getElementById(id);
  const messagesEl = $('messages');
  const welcomeEl = $('welcome');
  const chatArea = $('chatArea');
  const form = $('chatForm');
  const promptEl = $('prompt');
  const sendBtn = $('sendBtn');
  const modelSelect = $('modelSelect');
  const historyEl = $('history');
  const connText = $('connectionText');
  const themeBtn = $('themeBtn');
  const menuBtn = $('menuBtn');
  const newChatBtn = $('newChat');
  const voiceBtn = $('voiceBtn');

  let chats = [];
  let currentId = null;
  let isStreaming = false;
  let abortController = null;
  let recognition = null;
  let toastEl = null;
  let backdropEl = null;

  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function toast(msg, ms=3000){
    if(!toastEl){ toastEl = document.createElement('div'); toastEl.className = 'toast'; document.body.appendChild(toastEl); }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toastEl.classList.remove('show'), ms);
  }
  function scrollToBottom(force=false){
    const near = chatArea.scrollHeight - chatArea.scrollTop - chatArea.clientHeight < 150;
    if(force || near) chatArea.scrollTop = chatArea.scrollHeight;
  }
  function renderMarkdown(text){
    if(window.marked && window.DOMPurify){
      try{ return DOMPurify.sanitize(marked.parse(text || '', { breaks: true, gfm: true })); }catch(e){}
    }
    return escapeHtml(text || '').replace(/\n/g,'<br>');
  }
  function loadScript(src){
    return new Promise((res, rej) => {
      if(document.querySelector('script[src="'+src+'"]')) return res();
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('load fail'));
      document.head.appendChild(s);
    });
  }
  async function loadMarkdownLibs(){
    try{
      await loadScript('https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js');
      await loadScript('https://cdn.jsdelivr.net/npm/dompurify@3.1.6/dist/purify.min.js');
    }catch(e){ console.warn('Markdown libs failed', e); }
  }

  function applyTheme(theme){
    document.documentElement.dataset.theme = theme;
    themeBtn.textContent = theme === 'dark' ? '☼' : '☾';
    try { localStorage.setItem(STORAGE_THEME, theme); }catch(e){}
  }

  function openSidebar(){ $('sidebar').classList.add('open'); if(!backdropEl){ backdropEl = document.createElement('div'); backdropEl.className = 'backdrop'; backdropEl.onclick = closeSidebar; document.body.appendChild(backdropEl); } backdropEl.classList.add('show'); }
  function closeSidebar(){ $('sidebar').classList.remove('open'); if(backdropEl) backdropEl.classList.remove('show'); }

  function loadChats(){
    try{ const raw = localStorage.getItem(STORAGE_CHATS); if(!raw) return; const d = JSON.parse(raw); chats = Array.isArray(d.chats) ? d.chats : []; currentId = d.currentId || null; }catch(e){ chats = []; currentId = null; }
  }
  function saveChats(){ try{ localStorage.setItem(STORAGE_CHATS, JSON.stringify({ chats, currentId })); }catch(e){} }

  function currentChat(){ return chats.find(c => c.id === currentId) || null; }
  function createChat(){
    const id = 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2,6);
    const chat = { id, title: 'New Chat', messages: [], createdAt: Date.now() };
    chats.unshift(chat); currentId = id; saveChats(); renderHistory(); renderMessages();
    return chat;
  }
  function deleteChat(id){
    if(!confirm('Is chat ko delete karein?')) return;
    chats = chats.filter(c => c.id !== id); if(currentId === id) currentId = chats[0]?.id || null;
    saveChats(); renderHistory(); if(!currentId) createChat(); else renderMessages();
  }

  function renderHistory(){
    historyEl.innerHTML = '';
    if(!chats.length){ historyEl.innerHTML = '<div class="history-empty">No chats yet</div>'; return; }
    chats.forEach(chat => {
      const el = document.createElement('div');
      el.className = 'history-item' + (chat.id === currentId ? ' active' : '');
      el.innerHTML = '<span class="hist-title">'+escapeHtml(chat.title)+'</span><button class="hist-del" title="Delete">×</button>';
      el.onclick = (e) => {
        if(e.target.classList.contains('hist-del')) return;
        if(isStreaming) return toast('Pehle response rokho');
        currentId = chat.id; saveChats(); renderHistory(); renderMessages(); closeSidebar();
      };
      el.querySelector('.hist-del').onclick = (e) => { e.stopPropagation(); deleteChat(chat.id); };
      historyEl.appendChild(el);
    });
  }

  function renderMessages(){
    messagesEl.innerHTML = '';
    const chat = currentChat();
    if(!chat || chat.messages.length === 0){
      welcomeEl.style.display = ''; messagesEl.style.display = 'none'; bindSuggestions(); return;
    }
    welcomeEl.style.display = 'none'; messagesEl.style.display = '';
    chat.messages.forEach((m, i) => messagesEl.appendChild(buildMessageEl(m, i)));
    scrollToBottom(true);
  }

  function buildMessageEl(msg, index){
    const isUser = msg.role === 'user';
    const el = document.createElement('div');
    el.className = 'message ' + (isUser ? 'user' : 'ai'); el.dataset.index = index;

    const avatar = document.createElement('div'); avatar.className = 'msg-avatar'; avatar.textContent = isUser ? 'U' : 'N';
    const body = document.createElement('div'); body.className = 'msg-body';
    const bubble = document.createElement('div'); bubble.className = 'msg-bubble';

    if(isUser) bubble.textContent = msg.content;
    else bubble.innerHTML = renderMarkdown(msg.content);
    body.appendChild(bubble);

    if(!isUser && msg.content){
      const actions = document.createElement('div'); actions.className = 'msg-actions';
      actions.innerHTML = '<button class="msg-action" data-act="copy">Copy</button><button class="msg-action" data-act="regen">↻ Regenerate</button>';
      actions.querySelector('[data-act="copy"]').onclick = () => { navigator.clipboard.writeText(msg.content).then(()=>toast('Copied')).catch(()=>toast('Copy failed')); };
      actions.querySelector('[data-act="regen"]').onclick = () => regenerate(index);
      body.appendChild(actions);
    }
    el.appendChild(avatar); el.appendChild(body); return el;
  }

  async function sendMessage(){
    if(isStreaming) return;
    const text = promptEl.value.trim();
    if(!text) return;

    let chat = currentChat();
    if(!chat) chat = createChat();

    if(chat.messages.length === 0){
      chat.title = text.slice(0, 42) + (text.length > 42 ? '…' : ''); renderHistory();
    }

    chat.messages.push({ role: 'user', content: text });
    saveChats(); promptEl.value = ''; autoResize(); renderMessages();
    await streamResponse(chat);
  }

  async function streamResponse(chat){
    isStreaming = true;
    setSendState(true);
    abortController = new AbortController();

    const aiMsg = { role: 'assistant', content: '' };
    chat.messages.push(aiMsg);

    const msgEl = buildMessageEl(aiMsg, chat.messages.length - 1);
    messagesEl.appendChild(msgEl);
    scrollToBottom(true);

    const bubble = msgEl.querySelector('.msg-bubble');
    const actions = msgEl.querySelector('.msg-actions');
    if(actions) actions.style.display = 'none';

    let full = '';
    const paint = () => {
      bubble.innerHTML = renderMarkdown(full) + '<span class="cursor"></span>';
      scrollToBottom();
    };

    let success = false;
    let lastError = null;

    // History prepare karein
    const history = chat.messages.filter((m, i) => i < chat.messages.length - 1);
    const messagesPayload = [
      ...(CFG.SYSTEM_PROMPT ? [{ role:'system', content: CFG.SYSTEM_PROMPT }] : []),
      ...history
    ];

    // Loop through all Providers (Groq -> Gemini -> OpenRouter)
    for (let i = 0; i < PROVIDERS.length; i++) {
      const p = PROVIDERS[i];
      try {
        bubble.innerHTML = `<em>Connecting to ${p.name}...</em>`;
        
        let res;
        let geminiBuffer = '';

        // 🟢 SPECIAL HANDLING FOR GOOGLE GEMINI
        if (p.type === 'gemini') {
          // Gemini ko history thodi alag format mein chahiye hoti hai
          const geminiContents = history.map(m => ({
            role: m.role === 'user' ? 'user' : 'model',
            parts: [{ text: m.content }]
          }));

          const bodyData = {
            contents: geminiContents,
            generationConfig: {
              temperature: CFG.TEMPERATURE,
              maxOutputTokens: CFG.MAX_TOKENS
            }
          };
          
          if (CFG.SYSTEM_PROMPT) {
             bodyData.systemInstruction = { parts: [{ text: CFG.SYSTEM_PROMPT }] };
          }

          // Gemini streaming API call
          res = await fetch(`${p.endpoint}?alt=sse&key=${p.apiKey}`, {
            method: 'POST',
            signal: abortController.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyData)
          });

          if(!res.ok) throw new Error(`HTTP ${res.status}`);
          
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          full = ''; paint();

          while(true){
            const { done, value } = await reader.read();
            if(done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            for(const raw of lines){
              const line = raw.trim();
              if(!line || !line.startsWith('data:')) continue;
              const data = line.slice(5).trim();
              if(!data) continue;
              try{
                const json = JSON.parse(data);
                const delta = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
                if(delta){ full += delta; paint(); }
              }catch(e){}
            }
          }
        } 
        // 🔵 STANDARD OPENAI-COMPATIBLE HANDLING (Groq & OpenRouter)
        else {
          res = await fetch(p.endpoint, {
            method: 'POST',
            signal: abortController.signal,
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${p.apiKey}`,
              'HTTP-Referer': location.origin,
              'X-Title': 'NEXUS AI'
            },
            body: JSON.stringify({
              model: p.model,
              messages: messagesPayload,
              temperature: CFG.TEMPERATURE,
              max_tokens: CFG.MAX_TOKENS,
              stream: true
            })
          });

          if(!res.ok){
            let detail = '';
            try{ detail = await res.text(); }catch(e){}
            throw new Error(`HTTP ${res.status} — ${(detail || res.statusText).slice(0,100)}`);
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          full = ''; paint();

          while(true){
            const { done, value } = await reader.read();
            if(done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            for(const raw of lines){
              const line = raw.trim();
              if(!line || !line.startsWith('data:')) continue;
              const data = line.slice(5).trim();
              if(data === '[DONE]') break;
              try{
                const json = JSON.parse(data);
                const delta = json.choices?.[0]?.delta?.content ?? '';
                if(delta){ full += delta; paint(); }
              }catch(e){}
            }
          }
        }

        success = true;
        aiMsg.content = full;
        bubble.innerHTML = renderMarkdown(full);
        if(actions) actions.style.display = '';
        break; // Agar yahan tak pahunche, matlab kaam ho gaya! Loop break karein.

      } catch(err) {
        if(err.name === 'AbortError') {
          aiMsg.content = full + '\n\n_⏹ Stopped._';
          bubble.innerHTML = renderMarkdown(aiMsg.content);
          success = true; break;
        }
        lastError = err;
        console.warn(`Provider ${p.name} failed:`, err.message);
        // Error aaya -> Loop agle provider par jayega
      }
    }

    if(!success && lastError) {
      aiMsg.content = '⚠️ **All AI providers failed.**\n\nError: ' + lastError.message;
      bubble.innerHTML = renderMarkdown(aiMsg.content);
    }

    isStreaming = false;
    abortController = null;
    setSendState(false);
    saveChats();
    scrollToBottom();
    promptEl.focus();
  }

  async function regenerate(index){
    if(isStreaming) return;
    const chat = currentChat(); if(!chat) return;
    chat.messages = chat.messages.slice(0, index);
    saveChats(); renderMessages();
    await streamResponse(chat);
  }

  function setSendState(active){
    if(active){ sendBtn.classList.add('stop'); sendBtn.innerHTML = '■'; sendBtn.title = 'Stop'; }
    else { sendBtn.classList.remove('stop'); sendBtn.innerHTML = '↑'; sendBtn.title = 'Send'; }
  }
  function autoResize(){ promptEl.style.height = 'auto'; promptEl.style.height = Math.min(promptEl.scrollHeight, 200) + 'px'; }
  function bindSuggestions(){ document.querySelectorAll('.suggestion').forEach(btn => { btn.onclick = () => { promptEl.value = btn.dataset.prompt; autoResize(); sendMessage(); }; }); }

  async function loadModels(){
    const fallback = [
      { id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Auto-Switch (Recommended)' },
      { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 (Groq)' }
    ];
    modelSelect.innerHTML = '';
    fallback.forEach(m => {
      const opt = document.createElement('option'); opt.value = m.id; opt.textContent = m.name; modelSelect.appendChild(opt);
    });
  }

  async function checkConnection(){
    const dot = document.querySelector('.status-dot'); if(!dot) return;
    dot.className = 'status-dot online'; connText.textContent = '3 Providers Linked';
  }

  function setupVoice(){
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if(!SR){ voiceBtn.style.display = 'none'; return; }
    recognition = new SR(); recognition.lang = 'hi-IN'; recognition.interimResults = false;
    recognition.onresult = (e) => { const text = e.results[0][0].transcript; promptEl.value = (promptEl.value + ' ' + text).trim(); autoResize(); promptEl.focus(); };
    voiceBtn.onclick = () => { try{ recognition.start(); }catch(e){} };
  }

  function setupEvents(){
    form.addEventListener('submit', (e) => { e.preventDefault(); if(isStreaming){ if(abortController) abortController.abort(); return; } sendMessage(); });
    promptEl.addEventListener('input', autoResize);
    promptEl.addEventListener('keydown', (e) => { if(e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); if(!isStreaming) sendMessage(); } });
    themeBtn.onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    menuBtn.onclick = openSidebar;
    newChatBtn.onclick = () => { if(isStreaming) return toast('Pehle response rokho'); createChat(); closeSidebar(); promptEl.focus(); };
  }

  async function init(){
    loadChats(); applyTheme(localStorage.getItem(STORAGE_THEME) || 'dark');
    setupEvents(); setupVoice(); await loadMarkdownLibs();
    await Promise.all([loadModels(), checkConnection()]);
    if(!chats.length) createChat();
    else { if(!currentId || !chats.find(c => c.id === currentId)){ currentId = chats[0].id; } renderHistory(); renderMessages(); }
    autoResize(); promptEl.focus();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
