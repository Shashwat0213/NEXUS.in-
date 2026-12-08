/* ============================================================
   NEXUS AI - GEMINI BRAIN (app.js)
============================================================ */

// API Key ab code me hardcoded nahi hai, user ise browser se daalega.
let GEMINI_API_KEY = localStorage.getItem('nexus_gemini_key') || '';

const API_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:streamGenerateContent?alt=sse';
const SYSTEM_PROMPT = 'You are NEXUS AI, an intelligent and helpful assistant. Always answer in clean markdown format.';

let chats = JSON.parse(localStorage.getItem('nexus_chats')) || [];
let currentChatId = localStorage.getItem('nexus_current_id') || null;
let isGenerating = false;
let abortController = null;

// DOM Elements
const $ = (id) => document.getElementById(id);
const messagesEl = $('messages');
const welcomeScreen = $('welcomeScreen');
const chatContainer = $('chatContainer');
const userInput = $('userInput');
const sendBtn = $('sendBtn');
const settingsModal = $('settingsModal');
const apiKeyInput = $('apiKeyInput');

/* ============================================================
   SETTINGS LOGIC
============================================================ */
function openSettings() {
    apiKeyInput.value = GEMINI_API_KEY;
    settingsModal.classList.add('open');
    apiKeyInput.focus();
}

function closeSettings() {
    settingsModal.classList.remove('open');
}

function saveSettings() {
    const key = apiKeyInput.value.trim();
    if (key && !key.startsWith('AIzaSy')) {
        alert('⚠️ Warning: A valid Google Gemini key usually starts with "AIzaSy". Please check your key.');
    }
    GEMINI_API_KEY = key;
    localStorage.setItem('nexus_gemini_key', key);
    closeSettings();
}

// Close modal if clicking outside
settingsModal.addEventListener('click', (e) => {
    if (e.target === settingsModal) closeSettings();
});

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

function scrollToBottom() {
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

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
   GEMINI API LOGIC
============================================================ */
async function sendMessage() {
    const text = userInput.value.trim();
    if (!text || isGenerating) return;
    
    if (!GEMINI_API_KEY) {
        alert('⚠️ API Key nahi mili! Pehle upar right corner me ⚙️ icon par click karke apni Google Gemini Key daalein.');
        openSettings();
        return;
    }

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

    try {
        const history = chat.messages.map(m => ({
            role: m.role === 'user' ? 'user' : 'model',
            parts: [{ text: m.content }]
        }));

        const requestBody = {
            contents: history,
            generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
        };

        if (SYSTEM_PROMPT) {
            requestBody.systemInstruction = { parts: [{ text: SYSTEM_PROMPT }] };
        }

        const res = await fetch(`${API_ENDPOINT}&key=${GEMINI_API_KEY}`, {
            method: 'POST',
            signal: abortController.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody)
        });

        if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.error?.message || `HTTP ${res.status}`);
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
                if (!data) continue;
                
                try {
                    const json = JSON.parse(data);
                    const delta = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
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

    if (chats.length === 0) { startNewChat(); } 
    else {
        if (!currentChatId || !chats.find(c => c.id === currentChatId)) {
            currentChatId = chats[0].id;
        }
        renderChatList(); renderMessages();
    }

    // Auto-prompt for key if not set
    if (!GEMINI_API_KEY) {
        setTimeout(() => {
            if(!localStorage.getItem('nexus_key_prompted')) {
                openSettings();
                localStorage.setItem('nexus_key_prompted', 'true');
            }
        }, 1000);
    }
}

document.addEventListener('DOMContentLoaded', init);
