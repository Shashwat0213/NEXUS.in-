/* ============================================================
   UNIVERSAL AI BRAIN
============================================================ */

let keys = {
    gemini: localStorage.getItem('key_gemini') || '',
    groq: localStorage.getItem('key_groq') || '',
    openrouter: localStorage.getItem('key_openrouter') || ''
};

let selectedModel = localStorage.getItem('selected_model') || 'gemini-1.5-flash';

const SYSTEM_PROMPT = 'You are a helpful AI assistant. Answer in clean markdown format.';

let chats = JSON.parse(localStorage.getItem('nexus_chats')) || [];
let currentChatId = localStorage.getItem('nexus_current_id') || null;
let isGenerating = false;
let abortController = null;

const $ = (id) => document.getElementById(id);
const messagesEl = $('messages');
const welcomeScreen = $('welcomeScreen');
const chatContainer = $('chatContainer');
const userInput = $('userInput');
const sendBtn = $('sendBtn');
const settingsModal = $('settingsModal');

/* ============================================================
   SETTINGS & MODAL
============================================================ */
function openSettings() {
    $('geminiKeyInput').value = keys.gemini;
    $('groqKeyInput').value = keys.groq;
    $('openrouterKeyInput').value = keys.openrouter;
    settingsModal.classList.add('open');
}

function closeSettings() { settingsModal.classList.remove('open'); }

function saveSettings() {
    keys.gemini = $('geminiKeyInput').value.trim();
    keys.groq = $('groqKeyInput').value.trim();
    keys.openrouter = $('openrouterKeyInput').value.trim();
    
    localStorage.setItem('key_gemini', keys.gemini);
    localStorage.setItem('key_groq', keys.groq);
    localStorage.setItem('key_openrouter', keys.openrouter);
    
    closeSettings();
}

function changeModel() {
    selectedModel = $('modelSelector').value;
    localStorage.setItem('selected_model', selectedModel);
}

/* ============================================================
   UI FUNCTIONS
============================================================ */
function autoResize(el) {
    el.style.height = 'auto';
    el.style.height = (el.scrollHeight) + 'px';
    sendBtn.disabled = el.value.trim().length === 0;
}

function handleEnter(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
}

function scrollToBottom() { chatContainer.scrollTop = chatContainer.scrollHeight; }
function toggleSidebar() { $('sidebar').classList.toggle('open'); }

function toggleTheme() {
    const html = document.documentElement;
    const isDark = html.getAttribute('data-theme') === 'dark';
    html.setAttribute('data-theme', isDark ? 'light' : 'dark');
    $('themeBtn').innerText = isDark ? '🌙' : '☀️';
    localStorage.setItem('nexus_theme', isDark ? 'light' : 'dark');
}

function useSuggestion(el) {
    userInput.value = el.querySelector('span').innerText;
    autoResize(userInput);
    sendMessage();
}

/* ============================================================
   CHAT HISTORY
============================================================ */
function saveChats() {
    localStorage.setItem('nexus_chats', JSON.stringify(chats));
    localStorage.setItem('nexus_current_id', currentChatId);
}

function startNewChat() {
    if (isGenerating && abortController) abortController.abort();
    const newChat = { id: Date.now().toString(), title: 'New Chat', messages: [] };
    chats.unshift(newChat);
    currentChatId = newChat.id;
    saveChats(); renderChatList(); renderMessages();
    $('sidebar').classList.remove('open');
    userInput.focus();
}

function loadChat(id) {
    if (isGenerating && abortController) abortController.abort();
    currentChatId = id;
    saveChats(); renderChatList(); renderMessages();
    $('sidebar').classList.remove('open');
}

function deleteChat(id, event) {
    event.stopPropagation();
    if(!confirm('Delete this chat?')) return;
    chats = chats.filter(c => c.id !== id);
    if (currentChatId === id) currentChatId = chats.length > 0 ? chats[0].id : null;
    saveChats(); renderChatList(); renderMessages();
}

function renderChatList() {
    const chatListEl = $('chatList');
    chatListEl.innerHTML = '';
    chats.forEach(chat => {
        const el = document.createElement('div');
        el.className = `chat-item ${chat.id === currentChatId ? 'active' : ''}`;
        el.innerHTML = `
            <div style="display:flex; align-items:center; gap:8px; overflow:hidden;">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${chat.title}</span>
            </div>
            <span onclick="deleteChat('${chat.id}', event)" style="color:var(--text-muted); font-size:16px; padding:0 5px;">×</span>
        `;
        el.onclick = () => loadChat(chat.id);
        chatListEl.appendChild(el);
    });
}

function renderMessages() {
    messagesEl.innerHTML = '';
    const chat = chats.find(c => c.id === currentChatId);
    if (!chat || chat.messages.length === 0) {
        welcomeScreen.style.display = 'block';
        return;
    }
    welcomeScreen.style.display = 'none';
    chat.messages.forEach((msg, index) => messagesEl.appendChild(createMessageElement(msg, index)));
    scrollToBottom();
}

function createMessageElement(msg, index) {
    const isUser = msg.role === 'user';
    const wrapper = document.createElement('div');
    wrapper.className = 'message-wrapper';
    wrapper.innerHTML = `
        <div class="avatar ${isUser ? 'user' : 'ai'}">${isUser ? 'U' : '✦'}</div>
        <div class="message-content">${isUser ? escapeHtml(msg.content) : marked.parse(msg.content)}</div>
    `;
    if(!isUser) {
        wrapper.querySelectorAll('pre code').forEach(block => hljs.highlightElement(block));
    }
    return wrapper;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.innerText = text;
    return div.innerHTML;
}

/* ============================================================
   UNIVERSAL API LOGIC
============================================================ */
async function sendMessage() {
    const text = userInput.value.trim();
    if (!text || isGenerating) return;

    let chat = chats.find(c => c.id === currentChatId);
    if (!chat) { startNewChat(); chat = chats[0]; }

    if (chat.messages.length === 0) {
        chat.title = text.substring(0, 30) + (text.length > 30 ? '...' : '');
        renderChatList();
    }

    chat.messages.push({ role: 'user', content: text });
    userInput.value = ''; userInput.style.height = 'auto'; sendBtn.disabled = true;
    welcomeScreen.style.display = 'none';
    
    messagesEl.innerHTML = '';
    chat.messages.forEach((m, i) => messagesEl.appendChild(createMessageElement(m, i)));
    scrollToBottom(); saveChats();

    isGenerating = true;
    abortController = new AbortController();
    
    const aiWrapper = document.createElement('div');
    aiWrapper.className = 'message-wrapper';
    aiWrapper.innerHTML = `<div class="avatar ai">✦</div><div class="message-content"></div>`;
    messagesEl.appendChild(aiWrapper);
    scrollToBottom();
    
    const contentDiv = aiWrapper.querySelector('.message-content');
    contentDiv.innerHTML = '<span class="cursor"></span>';

    let fullResponse = '';
    
    // Determine Provider based on model
    let provider = 'gemini';
    let modelName = selectedModel;
    
    if (selectedModel.startsWith('openrouter/')) {
        provider = 'openrouter';
        modelName = selectedModel.replace('openrouter/', '');
    } else if (selectedModel.includes('llama')) {
        provider = 'groq';
    }

    const apiKey = keys[provider];

    if (!apiKey) {
        contentDiv.innerHTML = `<div style="color:#ff5555; padding:10px; background:rgba(255,0,0,0.1); border-radius:8px;">⚠️ <b>API Key Missing:</b> Please open Settings (⚙️) and enter your ${provider} API key.</div>`;
        isGenerating = false; abortController = null; scrollToBottom();
        return;
    }

    try {
        let res;
        
        if (provider === 'gemini') {
            const history = chat.messages.map(m => ({
                role: m.role === 'user' ? 'user' : 'model',
                parts: [{ text: m.content }]
            }));
            const requestBody = {
                contents: history,
                systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] }
            };
            res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:streamGenerateContent?alt=sse&key=${apiKey}`, {
                method: 'POST',
                signal: abortController.signal,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(requestBody)
            });
        } 
        else if (provider === 'groq') {
            const history = chat.messages.map(m => ({ role: m.role, content: m.content }));
            history.unshift({ role: 'system', content: SYSTEM_PROMPT });
            res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                signal: abortController.signal,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({ model: modelName, messages: history, stream: true })
            });
        } 
        else if (provider === 'openrouter') {
            const history = chat.messages.map(m => ({ role: m.role, content: m.content }));
            history.unshift({ role: 'system', content: SYSTEM_PROMPT });
            res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                method: 'POST',
                signal: abortController.signal,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`,
                    'HTTP-Referer': window.location.href,
                    'X-Title': 'Universal AI'
                },
                body: JSON.stringify({ model: modelName, messages: history, stream: true })
            });
        }

        if (!res.ok) {
            const err = await res.json().catch(()=>({}));
            throw new Error(err.error?.message || `HTTP ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            
            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || !trimmed.startsWith('data:')) continue;
                const data = trimmed.slice(5).trim();
                if (data === '[DONE]') continue;
                
                try {
                    const json = JSON.parse(data);
                    let delta = '';
                    if (provider === 'gemini') {
                        delta = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
                    } else {
                        delta = json.choices?.[0]?.delta?.content || '';
                    }
                    if (delta) {
                        fullResponse += delta;
                        contentDiv.innerHTML = marked.parse(fullResponse) + '<span class="cursor"></span>';
                        scrollToBottom();
                    }
                } catch (e) {}
            }
        }
        
        contentDiv.innerHTML = marked.parse(fullResponse);
        contentDiv.querySelectorAll('pre code').forEach(block => hljs.highlightElement(block));
        chat.messages.push({ role: 'assistant', content: fullResponse });
        saveChats();

    } catch (err) {
        if (err.name !== 'AbortError') {
            contentDiv.innerHTML = `<div style="color:#ff5555; padding:10px; background:rgba(255,0,0,0.1); border-radius:8px;">⚠️ <b>Error:</b> ${err.message}</div>`;
        }
    } finally {
        isGenerating = false; abortController = null; scrollToBottom();
    }
}

/* ============================================================
   INIT
============================================================ */
function init() {
    const savedTheme = localStorage.getItem('nexus_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    $('themeBtn').innerText = savedTheme === 'dark' ? '☀️' : '🌙';

    $('modelSelector').value = selectedModel;

    if (chats.length === 0) { startNewChat(); } 
    else {
        if (!currentChatId || !chats.find(c => c.id === currentChatId)) {
            currentChatId = chats[0].id;
        }
        renderChatList(); renderMessages();
    }
}

document.addEventListener('DOMContentLoaded', init);