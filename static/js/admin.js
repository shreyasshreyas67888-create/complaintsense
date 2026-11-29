// ═══════════════════════════════════════════════
//  ADMIN PORTAL JS — ComplaintSense AI
// ═══════════════════════════════════════════════
let allComplaints = [], allStudents = [];
let currentView  = 'dashboard';

const P_ORDER  = { Critical:0, High:1, Medium:2, Low:3 };
const P_COLOR  = { Critical:'#dc2626', High:'#f59e0b', Medium:'#06b6d4', Low:'#10b981' };
const P_EMOJI  = { Critical:'🔴', High:'🟠', Medium:'🟡', Low:'🟢' };
const CAT_COLORS = ['#6366f1','#f59e0b','#10b981','#ef4444','#06b6d4','#8b5cf6','#f97316'];

document.addEventListener('DOMContentLoaded', loadDashboard);

// ─── NAV ──────────────────────────────────────
function toggleSidebar() {
  const sb = document.getElementById('adminSidebar');
  const ov = document.getElementById('sidebarOverlay');
  const open = sb.classList.toggle('open');
  ov.classList.toggle('show', open);
  document.body.style.overflow = open ? 'hidden' : '';
}

const VIEW_META = {
  dashboard:  { icon:'📊', label:'Admin Dashboard' },
  complaints: { icon:'📋', label:'All Complaints' },
  crowd:      { icon:'🔥', label:'Crowd Reports' },
  students:   { icon:'🎓', label:'Student Registry' },
};

function showView(v) {
  currentView = v;
  ['dashboard','complaints','crowd','students'].forEach(k => {
    const el = document.getElementById('view' + cap(k));
    if (el) el.style.display = k === v ? 'flex' : 'none';
    const nav = document.getElementById('nav' + cap(k));
    if (nav) nav.classList.toggle('active', k === v);
  });
  const { icon, label } = VIEW_META[v] || {};
  document.getElementById('topbarTitle').innerHTML =
    `<span class="title-icon">${icon}</span><span>${label}</span>`;

  if (v === 'complaints') loadComplaints();
  else if (v === 'crowd')  loadCrowdView();
  else if (v === 'students') loadStudents();

  if (window.innerWidth <= 768) toggleSidebar();
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function refreshView() {
  if (currentView === 'dashboard') loadDashboard();
  else if (currentView === 'complaints') loadComplaints();
  else if (currentView === 'crowd') loadCrowdView();
  else if (currentView === 'students') loadStudents();
}

// ─── DASHBOARD ───────────────────────────────
async function loadDashboard() {
  const [statsRes, compRes] = await Promise.all([
    fetch('/api/admin/stats'), fetch('/api/admin/complaints')
  ]);
  const stats = await statsRes.json();
  allComplaints = await compRes.json();

  // KPIs
  const kpis = {
    kpiTotal: stats.total, kpiCritical: stats.critical, kpiOpen: stats.open,
    kpiInProgress: stats.in_progress, kpiResolved: stats.resolved,
    kpiCrowd: stats.crowd_total,
  };
  Object.entries(kpis).forEach(([id, v]) => animNum(id, v||0));

  // Sidebar stats
  animNum('aStatTotal', stats.total||0);
  animNum('aStatOpen',  stats.open||0);
  animNum('aStatCritical', stats.critical||0);
  animNum('aStatResolved', stats.resolved||0);
  document.getElementById('openBadge').textContent  = stats.open||0;
  document.getElementById('crowdBadge').textContent = stats.crowd_total||0;

  renderBarChart('categoryChart', stats.by_category||{}, CAT_COLORS);
  renderDonut(stats.by_priority||{});
  renderDeptChart(stats.by_dept||{});
  renderCrowdHotspots(stats.crowd_groups||[]);
  renderUrgentList(allComplaints);
}

// ── Bar chart ──
function renderBarChart(containerId, data, colors) {
  const el = document.getElementById(containerId);
  const entries = Object.entries(data).sort((a,b) => b[1]-a[1]);
  const max = entries[0]?.[1] || 1;
  el.innerHTML = entries.length ? entries.map(([label, val], i) => `
    <div class="bar-row">
      <div class="bar-label" title="${label}">${label}</div>
      <div class="bar-track">
        <div class="bar-fill" style="width:${(val/max)*100}%;background:${colors[i%colors.length]}"></div>
      </div>
      <div class="bar-count">${val}</div>
    </div>`).join('') : '<p class="no-data">No data yet</p>';
}

// ── Donut ──
function renderDonut(byPriority) {
  const svg    = document.getElementById('donutSvg');
  const legend = document.getElementById('donutLegend');
  const entries = Object.entries(byPriority).sort((a,b) => P_ORDER[a[0]]-P_ORDER[b[0]]);
  const total  = entries.reduce((s,[,v]) => s+v, 0);
  if (!total) {
    svg.innerHTML = `<circle cx="100" cy="100" r="70" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="28"/>
      <text x="100" y="108" text-anchor="middle" font-size="13" fill="#6b7280">No data</text>`;
    legend.innerHTML = ''; return;
  }
  const r = 70, cx = 100, cy = 100, sw = 28, circ = 2*Math.PI*r;
  let offset = 0, paths = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="${sw}"/>`;
  entries.forEach(([p, count]) => {
    const dash = (count/total)*circ;
    const color = P_COLOR[p]||'#6b7280';
    paths += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${sw}"
      stroke-dasharray="${dash} ${circ-dash}" stroke-dashoffset="${circ-offset}"
      stroke-linecap="butt" transform="rotate(-90 ${cx} ${cy})"/>`;
    offset += dash;
  });
  paths += `<text x="${cx}" y="${cy-6}" text-anchor="middle" font-size="22" font-weight="800" fill="#f1f1f8">${total}</text>
    <text x="${cx}" y="${cy+14}" text-anchor="middle" font-size="10" fill="#6b7280">Total</text>`;
  svg.innerHTML = paths;
  legend.innerHTML = entries.map(([p, count]) => `
    <div class="legend-item">
      <div class="legend-dot" style="background:${P_COLOR[p]}"></div>
      <span>${p_emoji(p)} ${p}</span>
      <span class="legend-pct">${count} &nbsp;(${Math.round(count/total*100)}%)</span>
    </div>`).join('');
}

// ── Dept chart ──
function renderDeptChart(byDept) {
  const el = document.getElementById('deptChart');
  const entries = Object.entries(byDept).sort((a,b)=>b[1]-a[1]);
  const max = entries[0]?.[1]||1;
  el.innerHTML = entries.length ? entries.map(([dept, count]) => `
    <div class="dept-row">
      <div class="dept-name">${dept}</div>
      <div class="dept-bar-track"><div class="dept-bar-fill" style="width:${(count/max)*100}%"></div></div>
      <div class="dept-count">${count}</div>
    </div>`).join('') : '<p class="no-data">No open complaints 🎉</p>';
}

// ── Crowd Hotspots (dashboard widget) ──
function renderCrowdHotspots(groups) {
  const el = document.getElementById('crowdHotspots');
  if (!groups.length) {
    el.innerHTML = `<div class="urgent-empty">No crowd-boosted issues yet. When multiple students report the same problem, they will appear here.</div>`;
    return;
  }
  el.innerHTML = groups.map(g => `
    <div class="crowd-hotspot-item" onclick="showView('crowd')">
      <div class="crowd-flame">🔥</div>
      <div class="crowd-hs-info">
        <div class="crowd-hs-cat">${g.category}</div>
        <div class="crowd-hs-meta">Group <code>${g.similar_group_id}</code> · ${g.cnt} students reported</div>
      </div>
      <div class="crowd-hs-right">
        <div class="crowd-count-badge">${g.cnt} students</div>
        <div class="crowd-score-badge">Score: ${g.max_score}/100</div>
      </div>
    </div>`).join('');
}

// ── Urgent list ──
function renderUrgentList(complaints) {
  const el = document.getElementById('urgentList');
  const urgent = complaints
    .filter(c => (c.priority==='Critical'||c.priority==='High') && c.status!=='Resolved')
    .sort((a,b) => P_ORDER[a.priority]-P_ORDER[b.priority]).slice(0,10);
  if (!urgent.length) {
    el.innerHTML = '<p class="urgent-empty">✅ No urgent open complaints. Great job!</p>'; return;
  }
  el.innerHTML = urgent.map(c => {
    const date = fmtDate(c.created_at);
    const crowdTag = (c.crowd_count>1)
      ? `<span class="crowd-inline-tag">🔥 ${c.crowd_count} students</span>` : '';
    return `<div class="urgent-item ${c.priority.toLowerCase()}-item" onclick="openDetail('${c.complaint_id}')">
      <div class="urgent-id">${c.complaint_id}</div>
      <div style="flex:1;min-width:0">
        <div class="urgent-title">${esc(c.title)} ${crowdTag}</div>
        <div style="font-size:.68rem;color:var(--text-muted);margin-top:2px">${c.usn} · ${c.category}</div>
      </div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex-shrink:0">
        <span class="priority-badge ${c.priority}" style="font-size:.6rem">${p_emoji(c.priority)} ${c.priority}</span>
        <span style="font-size:.65rem;color:var(--text-muted)">${date}</span>
      </div>
    </div>`;
  }).join('');
}

// ─── ALL COMPLAINTS ───────────────────────────
async function loadComplaints() {
  document.getElementById('tableBody').innerHTML =
    '<tr><td colspan="10" class="table-loading"><div class="spinner-large"></div></td></tr>';
  document.getElementById('resultsInfo').textContent = 'Loading…';
  const res = await fetch('/api/admin/complaints');
  allComplaints = await res.json();
  filterTable();
}

function filterTable() {
  const q       = (document.getElementById('searchInput')?.value||'').toLowerCase();
  const fStatus = document.getElementById('fStatus')?.value||'';
  const fPri    = document.getElementById('fPriority')?.value||'';
  const fCat    = document.getElementById('fCategory')?.value||'';
  const fCrowd  = document.getElementById('fCrowd')?.value||'';
  const fSort   = document.getElementById('fSort')?.value||'priority';

  let list = allComplaints.filter(c =>
    (!q || [c.complaint_id,c.usn,c.title,c.description,c.keywords].some(f=>f&&f.toLowerCase().includes(q))) &&
    (!fStatus || c.status===fStatus) && (!fPri || c.priority===fPri) &&
    (!fCat || c.category===fCat) && (!fCrowd || (c.crowd_count&&c.crowd_count>1))
  );

  if (fSort==='date_desc') list.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
  else if (fSort==='date_asc') list.sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  else if (fSort==='score') list.sort((a,b)=>b.priority_score-a.priority_score);
  else list.sort((a,b)=>P_ORDER[a.priority]-P_ORDER[b.priority] || b.priority_score-a.priority_score);

  document.getElementById('resultsInfo').textContent =
    `Showing ${list.length} of ${allComplaints.length} complaints`;
  renderTable(list);
}

function renderTable(list) {
  if (!list.length) {
    document.getElementById('tableBody').innerHTML =
      `<tr><td colspan="10" style="text-align:center;padding:3rem;color:var(--text-muted)">📭 No complaints match the current filters.</td></tr>`;
    return;
  }
  document.getElementById('tableBody').innerHTML = list.map(c => {
    const crowdCell = (c.crowd_count>1)
      ? `<span class="crowd-score-cell">🔥 ${c.crowd_count} (+${c.crowd_score||0})</span>`
      : `<span style="color:var(--text-muted);font-size:.7rem">—</span>`;

    const scoreBar = `
      <div style="display:flex;align-items:center;gap:.4rem">
        <div style="flex:1;height:5px;background:var(--bg-elevated);border-radius:3px;overflow:hidden;min-width:50px">
          <div style="width:${c.priority_score}%;height:100%;background:${P_COLOR[c.priority]};border-radius:3px"></div>
        </div>
        <span style="font-size:.7rem;font-weight:700;color:${P_COLOR[c.priority]}">${c.priority_score}</span>
      </div>
      <div style="font-size:.6rem;margin-top:2px"><span class="priority-badge ${c.priority}" style="font-size:.6rem;padding:1px 6px">${p_emoji(c.priority)} ${c.priority}</span></div>`;

    const statusClass = c.status.replace(' ','-');
    let actions = `<button class="btn-view" onclick="openDetail('${c.complaint_id}')">View</button>`;
    if (c.status==='Open') {
      actions += `<button class="btn-progress" onclick="quickStatus('${c.complaint_id}','In Progress')">Progress</button>
                  <button class="btn-resolve"  onclick="quickStatus('${c.complaint_id}','Resolved')">Resolve</button>`;
    } else if (c.status==='In Progress') {
      actions += `<button class="btn-resolve" onclick="quickStatus('${c.complaint_id}','Resolved')">Resolve</button>`;
    } else {
      actions += `<span class="btn-resolved-tag">✓ Done</span>`;
    }
    return `<tr>
      <td class="td-id">${c.complaint_id}</td>
      <td class="td-student"><div style="font-size:.82rem;font-weight:600">${esc(c.student_name||c.usn)}</div><div class="s-usn">${c.usn}</div></td>
      <td class="td-title"><span class="td-title-text" title="${esc(c.title)}">${esc(c.title)}</span></td>
      <td><span class="tag category" style="font-size:.62rem">${c.category}</span></td>
      <td style="min-width:110px">${scoreBar}</td>
      <td>${crowdCell}</td>
      <td style="font-size:.72rem;color:var(--text-secondary)">${c.department}</td>
      <td><span class="status-badge ${statusClass}" style="font-size:.62rem">${c.status}</span></td>
      <td class="td-date">${fmtDate(c.created_at)}</td>
      <td><div class="action-btns">${actions}</div></td>
    </tr>`;
  }).join('');
}

async function quickStatus(cid, status) {
  const res  = await fetch(`/api/admin/complaints/${cid}/status`, {
    method:'PATCH', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({status, remarks:''})
  });
  const data = await res.json();
  if (data.success) { toast(`✅ Marked as ${status}`, 'success'); loadComplaints(); }
  else toast(data.message, 'error');
}

// ─── CROWD VIEW ───────────────────────────────
async function loadCrowdView() {
  document.getElementById('crowdGroups').innerHTML =
    '<div class="loading-state"><div class="spinner-large"></div><p>Loading crowd data…</p></div>';
  const res  = await fetch('/api/admin/crowd');
  const data = await res.json();
  renderCrowdGroups(data);
}

function renderCrowdGroups(complaints) {
  const el = document.getElementById('crowdGroups');
  if (!complaints.length) {
    el.innerHTML = `<div class="empty-state"><div class="empty-icon">📭</div>
      <h3>No crowd-boosted complaints yet</h3>
      <p>When multiple students report the same issue, they will appear here grouped together.</p></div>`;
    return;
  }

  // Group by similar_group_id
  const groups = {};
  complaints.forEach(c => {
    const gid = c.similar_group_id || c.complaint_id;
    if (!groups[gid]) groups[gid] = [];
    groups[gid].push(c);
  });

  el.innerHTML = Object.entries(groups).map(([gid, items]) => {
    const maxScore = Math.max(...items.map(i => i.priority_score));
    const maxPri   = items.sort((a,b)=>P_ORDER[a.priority]-P_ORDER[b.priority])[0].priority;
    const crowdBoost = items[0].crowd_score || 0;
    const cat  = items[0].category;
    const dept = items[0].department;
    const anyOpen = items.some(i => i.status!=='Resolved');

    return `
    <div class="crowd-group-card">
      <div class="crowd-group-header">
        <div class="crowd-group-title">
          <span class="crowd-group-flame">🔥</span>
          <div>
            <div style="font-weight:700;font-size:.95rem">${cat} — ${items.length} Students Reporting</div>
            <div style="font-size:.7rem;color:var(--text-muted);margin-top:2px">Group ID: <code>${gid}</code> · ${dept}</div>
          </div>
        </div>
        <div class="crowd-group-badges">
          <span class="priority-badge ${maxPri}" style="font-size:.65rem">${p_emoji(maxPri)} ${maxPri}</span>
          <span class="crowd-boost-badge">+${crowdBoost} pts crowd boost</span>
          <span class="score-max-badge">Max: ${maxScore}/100</span>
          ${anyOpen ? `<button class="btn-resolve-group" onclick="resolveGroup('${gid}', this)">✅ Resolve All</button>` : '<span class="btn-resolved-tag">✓ All Resolved</span>'}
        </div>
      </div>

      <div class="crowd-boost-visual">
        <div class="cbv-label">Crowd Priority Boost</div>
        <div class="cbv-track">
          <div class="cbv-fill" style="width:${maxScore}%">
            <span class="cbv-score">${maxScore}/100</span>
          </div>
        </div>
        <div class="cbv-info">
          ${items.length} students × +5 = <strong>+${crowdBoost} pts</strong> added to base AI score
        </div>
      </div>

      <div class="crowd-items">
        ${items.map(c => {
          const sc = c.status.replace(' ','-');
          return `
          <div class="crowd-complaint-row" onclick="openDetail('${c.complaint_id}')">
            <div class="cpr-left">
              <div class="td-id" style="font-size:.65rem">${c.complaint_id}</div>
              <div style="font-size:.8rem;font-weight:600;margin-top:2px">${esc(c.title)}</div>
              <div style="font-size:.68rem;color:var(--text-muted)">${c.usn} · ${fmtDate(c.created_at)}</div>
            </div>
            <div class="cpr-right">
              <span class="status-badge ${sc}" style="font-size:.6rem">${c.status}</span>
              <span style="font-size:.68rem;color:${P_COLOR[c.priority]};font-weight:700">${c.priority_score}/100</span>
            </div>
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }).join('');
}

async function resolveGroup(groupId, btn) {
  btn.disabled = true; btn.textContent = 'Resolving…';
  const remarks = prompt('Resolution remarks for all complaints in this group (optional):') || 'Resolved as group action by admin.';
  const res = await fetch(`/api/admin/groups/${groupId}/resolve`, {
    method:'PATCH', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({remarks})
  });
  const data = await res.json();
  if (data.success) { toast(`✅ Resolved ${data.resolved} complaints in this group.`, 'success'); loadCrowdView(); }
  else { toast(data.message||'Failed', 'error'); btn.disabled=false; btn.textContent='✅ Resolve All'; }
}

// ─── DETAIL MODAL ─────────────────────────────
async function openDetail(cid) {
  const res = await fetch(`/api/admin/complaints/${cid}`);
  const c   = await res.json();
  if (c.error) return;

  document.getElementById('modalTitle').textContent = c.complaint_id;
  const confPct = Math.round((c.confidence||0)*100);
  const sc  = c.status.replace(' ','-');

  // Similar complaints section
  let similarHtml = '';
  if (c.similar_complaints && c.similar_complaints.length) {
    similarHtml = `
      <div style="margin-bottom:1rem">
        <div class="detail-label-sm">🔥 Similar Complaints in Crowd Group</div>
        <div style="display:flex;flex-direction:column;gap:.4rem;margin-top:.5rem">
          ${c.similar_complaints.map(s => `
            <div class="similar-row" onclick="openDetail('${s.complaint_id}')">
              <span class="td-id" style="font-size:.62rem">${s.complaint_id}</span>
              <span style="font-size:.75rem;flex:1">${esc(s.title)}</span>
              <span style="font-size:.65rem;color:${P_COLOR[priorityFromScore(s.priority_score)]};font-weight:700">${s.priority_score}/100</span>
            </div>`).join('')}
        </div>
      </div>`;
  }

  document.getElementById('modalBody').innerHTML = `
    <div class="detail-grid">
      <div><div class="detail-label-sm">Status</div><span class="status-badge ${sc}">${c.status}</span></div>
      <div><div class="detail-label-sm">Priority</div><span class="priority-badge ${c.priority}">${p_emoji(c.priority)} ${c.priority} (${c.priority_score}/100)</span></div>
      <div><div class="detail-label-sm">Student</div>
        <div style="font-size:.82rem;font-weight:600">${esc(c.student_name||c.usn)}</div>
        <div style="font-size:.68rem;color:var(--primary-light);font-family:'JetBrains Mono',monospace">${c.usn}</div>
        ${c.student_email?`<div style="font-size:.68rem;color:var(--text-muted)">${c.student_email}</div>`:''}
      </div>
      <div><div class="detail-label-sm">Category</div><div style="font-size:.82rem">${c.category}${c.sub_category?' › '+c.sub_category:''}</div></div>
      <div><div class="detail-label-sm">Department</div><div style="font-size:.82rem">${c.department}</div></div>
      <div><div class="detail-label-sm">Assigned To</div><div style="font-size:.82rem">${c.assigned_to}</div></div>
    </div>

    ${(c.crowd_count>1) ? `
    <div class="crowd-modal-banner">
      <span>🔥</span>
      <div><strong>${c.crowd_count} students</strong> reported a similar issue — priority boosted by <strong>+${c.crowd_score||0} pts</strong>. Group: <code>${c.similar_group_id}</code></div>
    </div>` : ''}

    <div style="margin-bottom:.8rem">
      <div class="detail-label-sm">AI Confidence</div>
      <div style="display:flex;align-items:center;gap:.5rem;margin-top:.3rem">
        <div style="flex:1;height:6px;background:var(--bg-elevated);border-radius:3px;overflow:hidden">
          <div style="width:${confPct}%;height:100%;background:linear-gradient(90deg,var(--primary),var(--secondary));border-radius:3px"></div>
        </div>
        <span style="font-size:.75rem;color:var(--primary-light);min-width:36px;text-align:right">${confPct}%</span>
      </div>
    </div>

    ${c.keywords?`<div style="margin-bottom:.8rem"><div class="detail-label-sm">Keywords Detected</div><div style="font-size:.72rem;color:var(--text-muted);margin-top:.2rem">${esc(c.keywords)}</div></div>`:''}

    <div style="margin-bottom:.8rem"><div class="detail-label-sm">Title</div><div style="font-size:.92rem;font-weight:700;margin-top:.2rem">${esc(c.title)}</div></div>
    <div style="margin-bottom:.8rem">
      <div class="detail-label-sm">Description</div>
      <div class="detail-desc-box">${esc(c.description)}</div>
    </div>

    ${similarHtml}

    ${c.admin_remarks?`<div style="margin-bottom:.8rem"><div class="detail-label-sm">Admin Remarks</div>
      <div class="detail-desc-box" style="border-color:rgba(16,185,129,.3);color:#6ee7b7">${esc(c.admin_remarks)}</div></div>`:''}

    <div style="font-size:.65rem;color:var(--text-muted)">Submitted: ${fmtDateLong(c.created_at)}${c.resolved_at?' · Resolved: '+fmtDateLong(c.resolved_at):''}</div>
  `;

  document.getElementById('modalActions').innerHTML = c.status==='Resolved'
    ? `<div class="already-resolved-msg">✅ This complaint has been resolved.</div>`
    : `<span class="resolution-label">Admin Remarks (optional)</span>
       <textarea class="resolve-textarea" id="remarksTa" placeholder="Action taken, follow-up required…"></textarea>
       <div class="resolve-actions-row">
         ${c.status==='Open'?`<button class="btn-mark-progress" onclick="updateStatus('${c.complaint_id}','In Progress')">🟡 Mark In Progress</button>`:''}
         <button class="btn-mark-resolved" id="resolveBtn" onclick="updateStatus('${c.complaint_id}','Resolved')">✅ Mark as Resolved</button>
       </div>`;

  document.getElementById('detailModal').classList.add('show');
  document.body.style.overflow = 'hidden';
}

async function updateStatus(cid, status) {
  const remarks = document.getElementById('remarksTa')?.value.trim()||'';
  const btn = document.getElementById('resolveBtn');
  if (btn) { btn.disabled=true; btn.textContent='Saving…'; }
  const res  = await fetch(`/api/admin/complaints/${cid}/status`, {
    method:'PATCH', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({status, remarks})
  });
  const data = await res.json();
  if (data.success) {
    closeModal(); toast(`✅ ${status==='Resolved'?'Complaint resolved!':'Moved to In Progress'}`, 'success');
    loadComplaints(); loadDashboard();
  } else {
    if (btn) { btn.disabled=false; btn.textContent='✅ Mark as Resolved'; }
    toast(data.message||'Failed', 'error');
  }
}

function closeModal() {
  document.getElementById('detailModal').classList.remove('show');
  document.body.style.overflow = '';
}

// ─── STUDENTS ────────────────────────────────
async function loadStudents() {
  document.getElementById('studentsBody').innerHTML =
    '<tr><td colspan="7" class="table-loading"><div class="spinner-large"></div></td></tr>';
  const res = await fetch('/api/admin/students');
  allStudents = await res.json();
  filterStudents();
}

function filterStudents() {
  const q    = (document.getElementById('studentSearch')?.value||'').toLowerCase();
  const dept = document.getElementById('fDept')?.value||'';
  const list = allStudents.filter(s =>
    (!q || s.usn.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)) &&
    (!dept || s.department===dept)
  );
  document.getElementById('studentsBody').innerHTML = list.length
    ? list.map(s => `<tr>
        <td style="font-family:'JetBrains Mono',monospace;font-size:.72rem;color:var(--primary-light)">${s.usn}</td>
        <td style="font-weight:600;font-size:.82rem">${esc(s.name)}</td>
        <td><span class="tag" style="font-size:.62rem">${s.department}</span></td>
        <td style="font-size:.72rem;color:var(--text-secondary)">${s.email||'—'}</td>
        <td style="font-size:.72rem;color:var(--text-secondary)">${s.phone||'—'}</td>
        <td><span class="student-complaint-count">${s.complaint_count||0}</span></td>
        <td class="td-date">${fmtDate(s.created_at)}</td>
      </tr>`).join('')
    : '<tr><td colspan="7" style="text-align:center;padding:3rem;color:var(--text-muted)">No students found.</td></tr>';
}

// ─── UTILS ───────────────────────────────────
function animNum(id, target) {
  const el = document.getElementById(id);
  if (!el) return;
  const start = parseInt(el.textContent)||0;
  if (start===target) { el.textContent=target; return; }
  let n=0; const steps=25, diff=(target-start)/steps;
  const t = setInterval(()=>{ n++; el.textContent=Math.round(start+diff*n); if(n>=steps){el.textContent=target;clearInterval(t);}},18);
}

function p_emoji(p) { return P_EMOJI[p]||'⚪'; }
function priorityFromScore(s) { return s>=80?'Critical':s>=60?'High':s>=40?'Medium':'Low'; }
function fmtDate(d) { return d?new Date(d).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'2-digit'}):'—'; }
function fmtDateLong(d) { return d?new Date(d).toLocaleString('en-IN',{dateStyle:'long',timeStyle:'short'}):'—'; }
function esc(s) { return s?(s+'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'):''; }

function toast(msg, type='info') {
  const c = document.getElementById('toastContainer');
  const t = document.createElement('div');
  t.className = `toast ${type}`; t.innerHTML = msg; c.appendChild(t);
  setTimeout(()=>{ t.style.opacity='0'; t.style.transform='translateX(20px)'; t.style.transition='all .3s ease'; setTimeout(()=>t.remove(),300); },4000);
}

document.addEventListener('keydown', e => { if(e.key==='Escape') closeModal(); });
