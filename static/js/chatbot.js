// ═══════════════════════════════════════════════
//  CHATBOT PAGE JAVASCRIPT — ComplaintSense AI
// ═══════════════════════════════════════════════

// ── State ──
let chatStage = 'greeting';
let chatContext = {};
let allComplaints = [];
let isTyping = false;
let chatStarted = false;

// ── Init ──
document.addEventListener('DOMContentLoaded', () => {
  loadStats();
  // Start chatbot with greeting after short delay
  setTimeout(() => startChat(), 400);
});

async function startChat() {
  if (chatStarted) return;
  chatStarted = true;
  hideWelcome();
  await sendToBotStage('', 'greeting');
}

// ══════════════════════════════════════════
//  SIDEBAR / NAV
// ══════════════════════════════════════════
function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  const isOpen = sidebar.classList.contains('open');
  sidebar.classList.toggle('open', !isOpen);
  overlay.classList.toggle('show', !isOpen);
  document.body.style.overflow = isOpen ? '' : 'hidden';
}

function showView(view) {
  document.getElementById('viewChat').style.display = view === 'chat' ? 'flex' : 'none';
  document.getElementById('viewComplaints').style.display = view === 'complaints' ? 'flex' : 'none';

  document.getElementById('navChat').classList.toggle('active', view === 'chat');
  document.getElementById('navComplaints').classList.toggle('active', view === 'complaints');

  const titleIcon = document.getElementById('topbarTitle');
  if (view === 'chat') {
    titleIcon.innerHTML = '<span class="title-icon">💬</span><span>Complaint Assistant</span>';
  } else {
    titleIcon.innerHTML = '<span class="title-icon">📋</span><span>My Complaints</span>';
    loadComplaints();
  }

  // Close sidebar on mobile
  if (window.innerWidth <= 768) toggleSidebar();
}

// ══════════════════════════════════════════
//  CHAT ENGINE
// ══════════════════════════════════════════
function handleKeyDown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 150) + 'px';
}

function updateCharCount(el) {
  document.getElementById('charCount').textContent = `${el.value.length}/2000`;
}

async function sendMessage() {
  const input = document.getElementById('chatInput');
  const msg = input.value.trim();
  if (!msg || isTyping) return;

  if (!chatStarted) {
    chatStarted = true;
    hideWelcome();
  }

  // Add user message
  appendMessage('user', msg);

  input.value = '';
  input.style.height = 'auto';
  updateCharCount(input);
  document.getElementById('sendBtn').disabled = true;

  await sendToBotStage(msg, chatStage);
  document.getElementById('sendBtn').disabled = false;
}

function sendQuickMessage(text) {
  const input = document.getElementById('chatInput');
  input.value = text;
  autoResize(input);
  updateCharCount(input);
  sendMessage();
}

async function sendToBotStage(message, stage) {
  isTyping = true;
  showTypingIndicator();

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, stage, context: chatContext })
    });
    const data = await res.json();

    hideTypingIndicator();
    isTyping = false;

    if (data.error) {
      appendMessage('bot', '⚠️ Something went wrong. Please try again.');
      return;
    }

    // Update state
    chatStage = data.next_stage;
    chatContext = data.context || {};

    appendMessage('bot', data.message, data.classification);

    // Handle post-submit
    if (data.submitted && data.complaint_id) {
      showToast(`✅ Complaint ${data.complaint_id} submitted!`, 'success');
      loadStats();
      // Reset for next complaint
      setTimeout(() => {
        chatStage = 'done';
      }, 500);
    }

  } catch (err) {
    hideTypingIndicator();
    isTyping = false;
    appendMessage('bot', '⚠️ Connection error. Please check your network and try again.');
  }
}

function appendMessage(role, text, classification) {
  const area = document.getElementById('messagesArea');

  // Remove welcome widget if present
  const welcome = area.querySelector('.chat-welcome');
  if (welcome) welcome.remove();

  const msgEl = document.createElement('div');
  msgEl.className = `message ${role}`;

  const avatarEl = document.createElement('div');
  avatarEl.className = 'msg-avatar';
  avatarEl.textContent = role === 'bot' ? '🤖' : (STUDENT.name[0] || 'U');

  const contentEl = document.createElement('div');
  contentEl.className = 'msg-content';

  const bubbleEl = document.createElement('div');
  bubbleEl.className = 'msg-bubble';
  bubbleEl.innerHTML = formatMessage(text);

  const metaEl = document.createElement('div');
  metaEl.className = 'msg-meta';
  metaEl.textContent = formatTime(new Date());

  contentEl.appendChild(bubbleEl);
  contentEl.appendChild(metaEl);
  msgEl.appendChild(avatarEl);
  msgEl.appendChild(contentEl);

  area.appendChild(msgEl);
  scrollToBottom();
}

function formatMessage(text) {
  if (!text) return '';
  // Bold
  text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  // Code
  text = text.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bullet points
  text = text.replace(/^• (.+)/gm, '<li>$1</li>');
  text = text.replace(/(<li>.*<\/li>)/gs, '<ul>$1</ul>');
  // Line breaks
  text = text.replace(/\n/g, '<br/>');
  return text;
}

function formatTime(date) {
  return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function showTypingIndicator() {
  const area = document.getElementById('messagesArea');
  const el = document.createElement('div');
  el.className = 'message bot';
  el.id = 'typingMsg';

  const avatar = document.createElement('div');
  avatar.className = 'msg-avatar';
  avatar.textContent = '🤖';

  const content = document.createElement('div');
  content.className = 'msg-content';

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.innerHTML = `<div class="typing-indicator">
    <div class="typing-dot"></div>
    <div class="typing-dot"></div>
    <div class="typing-dot"></div>
  </div>`;

  content.appendChild(bubble);
  el.appendChild(avatar);
  el.appendChild(content);
  area.appendChild(el);
  scrollToBottom();
}

function hideTypingIndicator() {
  const el = document.getElementById('typingMsg');
  if (el) el.remove();
}

function hideWelcome() {
  const w = document.querySelector('.chat-welcome');
  if (w) {
    w.style.transition = 'opacity 0.3s ease';
    w.style.opacity = '0';
    setTimeout(() => w.remove(), 300);
  }
}

function scrollToBottom() {
  const area = document.getElementById('messagesArea');
  setTimeout(() => {
    area.scrollTo({ top: area.scrollHeight, behavior: 'smooth' });
  }, 50);
}

function resetChat() {
  chatStage = 'greeting';
  chatContext = {};
  chatStarted = false;
  isTyping = false;

  const area = document.getElementById('messagesArea');
  area.innerHTML = `
    <div class="chat-welcome">
      <div class="welcome-pulse">
        <div class="welcome-ring"></div>
        <div class="welcome-core">🤖</div>
      </div>
      <h3>ComplaintSense AI</h3>
      <p>Starting new conversation...</p>
    </div>`;

  setTimeout(() => startChat(), 300);
}

// ══════════════════════════════════════════
//  COMPLAINTS LIST
// ══════════════════════════════════════════
async function loadComplaints() {
  const grid = document.getElementById('complaintsGrid');
  grid.innerHTML = `<div class="loading-state"><div class="spinner-large"></div><p>Loading complaints...</p></div>`;

  try {
    const res = await fetch('/api/complaints');
    allComplaints = await res.json();
    renderComplaints(allComplaints);
  } catch (err) {
    grid.innerHTML = `<div class="empty-state"><div class="empty-icon">⚠️</div><h3>Error loading complaints</h3><p>Please refresh and try again.</p></div>`;
  }
}

function filterComplaints() {
  const status = document.getElementById('filterStatus').value;
  const priority = document.getElementById('filterPriority').value;

  let filtered = allComplaints.filter(c => {
    return (!status || c.status === status) && (!priority || c.priority === priority);
  });
  renderComplaints(filtered);
}

function renderComplaints(complaints) {
  const grid = document.getElementById('complaintsGrid');

  if (!complaints.length) {
    grid.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📭</div>
        <h3>No complaints found</h3>
        <p>You haven't submitted any complaints yet, or none match the current filter.</p>
      </div>`;
    return;
  }

  grid.innerHTML = complaints.map(c => {
    const statusClass = c.status.replace(' ', '-');
    const dateStr = new Date(c.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const descPreview = c.description.length > 100 ? c.description.substring(0, 100) + '...' : c.description;

    return `
      <div class="complaint-card" data-priority="${c.priority}" onclick="showComplaintDetail('${c.complaint_id}')">
        <div class="card-top">
          <div class="card-id">${c.complaint_id}</div>
          <div class="priority-badge ${c.priority}">${getPriorityEmoji(c.priority)} ${c.priority}</div>
        </div>
        <div class="card-title">${escapeHtml(c.title)}</div>
        <div class="card-desc">${escapeHtml(descPreview)}</div>
        <div class="card-tags">
          <span class="tag category">${c.category}</span>
          ${c.sub_category ? `<span class="tag">${c.sub_category}</span>` : ''}
          <span class="tag">${c.department}</span>
        </div>
        <div class="card-footer-row">
          <div class="status-badge ${statusClass}">
            <div class="status-dot-sm"></div>
            ${c.status}
          </div>
          <div class="card-date">${dateStr}</div>
        </div>
      </div>`;
  }).join('');
}

async function showComplaintDetail(complaintId) {
  try {
    const res = await fetch(`/api/complaints/${complaintId}`);
    const c = await res.json();
    if (c.error) return;

    const statusClass = c.status.replace(' ', '-');
    const createdAt = new Date(c.created_at).toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short' });
    const confidencePct = Math.round((c.confidence || 0) * 100);

    document.getElementById('modalTitle').textContent = c.complaint_id;
    document.getElementById('modalBody').innerHTML = `
      <div class="detail-row">
        <div class="detail-label">Status</div>
        <div class="detail-value"><span class="status-badge ${statusClass}"><div class="status-dot-sm"></div>${c.status}</span></div>
      </div>
      <div class="detail-row">
        <div class="detail-label">Priority</div>
        <div class="detail-value"><span class="priority-badge ${c.priority}">${getPriorityEmoji(c.priority)} ${c.priority} (${c.priority_score}/100)</span></div>
      </div>
      <div class="detail-row">
        <div class="detail-label">Category</div>
        <div class="detail-value">${c.category}${c.sub_category ? ' › ' + c.sub_category : ''}</div>
      </div>
      <div class="detail-row">
        <div class="detail-label">Department</div>
        <div class="detail-value">${c.department}</div>
      </div>
      <div class="detail-row">
        <div class="detail-label">Assigned To</div>
        <div class="detail-value">${c.assigned_to}</div>
      </div>
      <div class="detail-row">
        <div class="detail-label">AI Confidence</div>
        <div class="detail-value">
          <div style="display:flex;align-items:center;gap:0.5rem;">
            <div style="flex:1;height:6px;background:var(--bg-elevated);border-radius:3px;overflow:hidden;">
              <div style="width:${confidencePct}%;height:100%;background:linear-gradient(90deg,var(--primary),var(--secondary));border-radius:3px;"></div>
            </div>
            <span style="font-size:0.8rem;color:var(--primary-light);">${confidencePct}%</span>
          </div>
        </div>
      </div>
      ${c.keywords ? `<div class="detail-row"><div class="detail-label">Keywords</div><div class="detail-value" style="color:var(--text-muted);font-size:0.8rem;">${c.keywords}</div></div>` : ''}
      <div class="detail-row">
        <div class="detail-label">Submitted</div>
        <div class="detail-value" style="font-size:0.8rem;color:var(--text-muted);">${createdAt}</div>
      </div>
      <div class="detail-block" style="margin-top:1rem;">
        <div class="detail-label">Title</div>
        <div class="detail-value">${escapeHtml(c.title)}</div>
      </div>
      <div class="detail-block">
        <div class="detail-label">Description</div>
        <div class="detail-value">${escapeHtml(c.description)}</div>
      </div>
    `;

    openModal();
  } catch (err) {
    showToast('Failed to load complaint details.', 'error');
  }
}

function openModal() {
  document.getElementById('modalOverlay').classList.add('show');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  document.getElementById('modalOverlay').classList.remove('show');
  document.body.style.overflow = '';
}

// ══════════════════════════════════════════
//  STATS
// ══════════════════════════════════════════
async function loadStats() {
  try {
    const res = await fetch('/api/stats');
    const data = await res.json();
    animateNumber('statTotal', data.total || 0);
    animateNumber('statOpen', data.open || 0);
    animateNumber('statResolved', data.resolved || 0);
    animateNumber('statCritical', data.critical || 0);
  } catch (err) {}
}

function animateNumber(id, target) {
  const el = document.getElementById(id);
  if (!el) return;
  const start = parseInt(el.textContent) || 0;
  const steps = 20;
  const step = (target - start) / steps;
  let count = 0;
  const timer = setInterval(() => {
    count++;
    el.textContent = Math.round(start + step * count);
    if (count >= steps) { el.textContent = target; clearInterval(timer); }
  }, 20);
}

// ══════════════════════════════════════════
//  TOAST
// ══════════════════════════════════════════
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const icon = type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️';
  toast.innerHTML = `<span>${icon}</span><span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(20px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// ══════════════════════════════════════════
//  HELPERS
// ══════════════════════════════════════════
function getPriorityEmoji(p) {
  return { Critical: '🔴', High: '🟠', Medium: '🟡', Low: '🟢' }[p] || '⚪';
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Close modal on Escape key
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();
});
