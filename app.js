/* ============================================================
   NEXUS AI - MAIN BRAIN (app.js)
   Yahan API call, history, aur pura logic hai.
============================================================ */

// ⚠️ YAHAN APNI GROQ API KEY DAALEIN (gsk_...)
const GROQ_API_KEY = 'YOUR_GROQ_API_KEY_HERE'; 

const API_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL_NAME = 'llama-3.3-70b-versatile'; 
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

function toggleSidebar() { 
    $('sidebar').classList.toggle('open'); 
}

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
   CHAT HISTORY LOGIC
============================================================ */
function saveChats() {
    localStorage.setItem('nexus_chats', JSON.stringify(chats));
    localStorage.setItem('nexus_current_id', currentChatId);
}

function startNewChat() {
    if (isGenerating && abortController) abortController.abort();
    
    const newChat = {
        id: Date.now().toString(),
        title: 'New Chat',
        messages: []
    };
    chats.unshift(newChat);
    currentChatId = newChat.id;
    saveChats();
    renderChatList();
    renderMessages();
    $('sidebar').classList.remove('open');
    userInput.focus();
}

function loadChat(id) {
    if (isGenerating && abortController) abortController.abort();
    currentChatId = id;
    saveChats();
    renderChatList();
    renderMessages();
    $('sidebar').classList.remove('open');
}

function deleteChat(id, event) {
    event.stopPropagation();
    if(!confirm('Delete this chat?')) return;
    chats = chats.filter(c => c.id !== id);
    if (currentChatId === id) {
        currentChatId = chats.length > 0 ? chats[0].id : null;
    }
    saveChats();
    renderChatList();
    renderMessages();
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
    chat.messages.forEach((msg, index) => {
        messagesEl.appendChild(createMessageElement(msg, index));
    });
    scrollToBottom();
}

function createMessageElement(msg, index) {
    const isUser = msg.role === 'user';
    const wrapper = document.createElement('div');
    wrapper.className = 'message-wrapper';
    
    wrapper.innerHTML = `
        <div class="avatar ${isUser ? 'user' : 'ai'}">${isUser ? 'U' : '✦'}</div>
        <div class="message-content">
            ${isUser ? escapeHtml(msg.content) : marked.parse(msg.content)}
        </div>
    `;
    
    if(!isUser) {
        wrapper.querySelectorAll('pre code').forEach(block => {
            hljs.highlightElement(block);
        });
    }
    return wrapper;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.innerText = text;
    return div.innerHTML;
}

/* ============================================================
   AI RESPONSE LOGIC (STREAMING)
============================================================ */
async function sendMessage() {
    const text = userInput.value.trim();
    if (!text || isGenerating) return;
    
    if (GROQ_API_KEY === 'YOUR_GROQ_API_KEY_HERE') {
        alert('⚠️ Code me apni Groq API Key daalein!\n\nFree key yahan se lein: https://console.groq.com/keys');
        return;
    }

    let chat = chats.find(c => c.id === currentChatId);
    if (!chat) {
        startNewChat();
        chat = chats[0];
    }

    if (chat.messages.length === 0) {
        chat.title = text.substring(0, 30) + (text.length > 30 ? '...' : '');
        renderChatList();
    }

    // Add User Msg
    chat.messages.push({ role: 'user', content: text });
    userInput.value = '';
    userInput.style.height = 'auto';
    sendBtn.disabled = true;
    welcomeScreen.style.display = 'none';
    
    messagesEl.innerHTML = '';
    chat.messages.forEach((m, i) => messagesEl.appendChild(createMessageElement(m, i)));
    scrollToBottom();
    saveChats();

    // Start AI Msg
    isGenerating = true;
    abortController = new AbortController();
    
    const aiWrapper = document.createElement('div');
    aiWrapper.className = 'message-wrapper';
    aiWrapper.innerHTML = `
        <div class="avatar ai">✦</div>
        <div class="message-content"></div>
    `;
    messagesEl.appendChild(aiWrapper);
    scrollToBottom();
    
    const contentDiv = aiWrapper.querySelector('.message-content');
    contentDiv.innerHTML = '<span class="cursor"></span>';

    let fullResponse = '';

    try {
        const history = chat.messages.map(m => ({ role: m.role, content: m.content }));
        history.unshift({ role: 'system', content: SYSTEM_PROMPT });

        const res = await fetch(API_ENDPOINT, {
            method: 'POST',
            signal: abortController.signal,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${GROQ_API_KEY}`
            },
            body: JSON.stringify({
                model: MODEL_NAME,
                messages: history,
                stream: true,
                temperature: 0.7
            })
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
                if (data === '[DONE]') break;
                
                try {
                    const json = JSON.parse(data);
                    const delta = json.choices?.[0]?.delta?.content || '';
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
        isGenerating = false;
        abortController = null;
        scrollToBottom();
    }
}

/* ============================================================
   INIT
============================================================ */
function init() {
    const savedTheme = localStorage.getItem('nexus_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    $('themeBtn').innerText = savedTheme === 'dark' ? '☀️' : '🌙';

    if (chats.length === 0) {
        startNewChat();
    } else {
        if (!currentChatId || !chats.find(c => c.id === currentChatId)) {
            currentChatId = chats[0].id;
        }
        renderChatList();
        renderMessages();
    }
}

document.addEventListener('DOMContentLoaded', init);