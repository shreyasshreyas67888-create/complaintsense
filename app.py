from flask import Flask, render_template, request, jsonify, session, redirect, url_for
import sqlite3, os, re, uuid, datetime
from functools import wraps

app = Flask(__name__)
app.secret_key = 'complaintsense_gat_secret_2024'
DB_PATH = os.path.join(os.path.dirname(__file__), 'complaintsense.db')

# ═══════════════════════════════════════════════════════
#  DATABASE
# ═══════════════════════════════════════════════════════
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    cur  = conn.cursor()
    cur.executescript('''
        CREATE TABLE IF NOT EXISTS students (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            usn        TEXT UNIQUE NOT NULL,
            name       TEXT NOT NULL,
            dob        TEXT NOT NULL,
            department TEXT NOT NULL,
            email      TEXT,
            phone      TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS complaints (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            complaint_id     TEXT UNIQUE NOT NULL,
            student_id       INTEGER NOT NULL,
            usn              TEXT NOT NULL,
            title            TEXT NOT NULL,
            description      TEXT NOT NULL,
            category         TEXT NOT NULL,
            sub_category     TEXT,
            priority         TEXT NOT NULL,
            priority_score   INTEGER DEFAULT 0,
            crowd_score      INTEGER DEFAULT 0,
            crowd_count      INTEGER DEFAULT 1,
            similar_group_id TEXT,
            department       TEXT NOT NULL,
            assigned_to      TEXT NOT NULL,
            status           TEXT DEFAULT 'Open',
            confidence       REAL DEFAULT 0.0,
            keywords         TEXT,
            admin_remarks    TEXT,
            created_at       TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at       TEXT DEFAULT CURRENT_TIMESTAMP,
            resolved_at      TEXT,
            FOREIGN KEY(student_id) REFERENCES students(id)
        );

        CREATE TABLE IF NOT EXISTS similar_complaint_groups (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            group_id     TEXT UNIQUE NOT NULL,
            category     TEXT NOT NULL,
            keywords     TEXT NOT NULL,
            count        INTEGER DEFAULT 1,
            created_at   TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at   TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS chat_history (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            role       TEXT NOT NULL,
            message    TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
    ''')

    # Safe-add columns that may be missing on existing DBs
    for col, defn in [
        ('crowd_score',      'INTEGER DEFAULT 0'),
        ('crowd_count',      'INTEGER DEFAULT 1'),
        ('similar_group_id', 'TEXT'),
        ('admin_remarks',    'TEXT'),
    ]:
        try:
            cur.execute(f'ALTER TABLE complaints ADD COLUMN {col} {defn}')
        except Exception:
            pass

    # Seed students
    students = [
        ('1GA24CS250', 'Shreyas S',    '2004-05-15', 'CSE', 'shreyas@gat.edu',  '9876543210'),
        ('1GA24CS267', 'Syed',         '2004-08-22', 'CSE', 'syed@gat.edu',     '9876543211'),
        ('1GA24CS101', 'Aisha Patel',  '2003-11-30', 'CSE', 'aisha@gat.edu',    '9876543212'),
        ('1GA23EC045', 'Ravi Kumar',   '2003-06-10', 'ECE', 'ravi@gat.edu',     '9876543213'),
        ('1GA23ME012', 'Priya Sharma', '2003-03-25', 'ME',  'priya@gat.edu',    '9876543214'),
        ('1GA24IS088', 'Anjali Nair',  '2004-01-08', 'ISE', 'anjali@gat.edu',   '9876543215'),
        ('1GA23CV030', 'Rahul Singh',  '2003-07-19', 'CVE', 'rahul@gat.edu',    '9876543216'),
        ('1GA24CS200', 'Demo Student', '2004-01-01', 'CSE', 'demo@gat.edu',     '9000000000'),
    ]
    for s in students:
        try:
            cur.execute(
                'INSERT OR IGNORE INTO students (usn,name,dob,department,email,phone) VALUES (?,?,?,?,?,?)', s)
        except Exception:
            pass

    conn.commit()
    conn.close()

# ═══════════════════════════════════════════════════════
#  AI CLASSIFICATION ENGINE
# ═══════════════════════════════════════════════════════
COMPLAINT_CATEGORIES = {
    'Academic': {
        'keywords': ['exam','marks','grade','result','attendance','syllabus','course','subject',
                     'assignment','project','faculty','teacher','professor','lecture','class',
                     'timetable','schedule','lab','practical','internship','placement',
                     'study material','notes','revaluation','supplementary','backlog',
                     'pass','fail','cgpa','sgpa','transcript','certificate','degree','scholarship'],
        'sub_categories': {
            'Examination':    ['exam','marks','grade','result','revaluation','supplementary','backlog'],
            'Faculty':        ['faculty','teacher','professor','lecture','class'],
            'Attendance':     ['attendance','absent','leave','medical'],
            'Syllabus/Course':['syllabus','course','subject','assignment','project','notes'],
        },
        'department':  'Academic Affairs',
        'assigned_to': 'Dean of Academics',
        'base_priority': 50,
        'high_priority_words': ['fail','backlog','urgent','supplementary','wrong marks','error'],
    },
    'Infrastructure': {
        'keywords': ['classroom','bench','chair','desk','projector','ac','fan','light','electricity',
                     'power','water','toilet','washroom','restroom','building','roof','floor','lift',
                     'elevator','parking','road','gate','campus','construction','repair','maintenance',
                     'broken','damaged','leaking','dirty','clean','lab equipment','computer','system',
                     'wifi','internet','network','server','printer','scanner','library','book'],
        'sub_categories': {
            'Classroom':    ['classroom','bench','chair','desk','projector','fan','light','ac'],
            'IT/Network':   ['wifi','internet','network','server','computer','system','printer'],
            'Sanitation':   ['toilet','washroom','restroom','dirty','clean','water'],
            'Building/Civil':['building','roof','floor','lift','repair','broken','leaking'],
            'Library':      ['library','book'],
        },
        'department':  'Facilities Management',
        'assigned_to': 'Chief Facilities Officer',
        'base_priority': 40,
        'high_priority_words': ['no power','flood','fire','dangerous','unsafe','broken','emergency'],
    },
    'Administration': {
        'keywords': ['fee','fees','payment','receipt','scholarship','financial','admission','transfer',
                     'tc','bonafide','id card','identity','document','certificate','migration','noc',
                     'letter','hostel','accommodation','mess','canteen','food','bus','transport',
                     'vehicle','conveyance','rules','regulation','policy','discipline','conduct',
                     'staff','office','administration','principal','hod','head'],
        'sub_categories': {
            'Finance/Fees':  ['fee','fees','payment','receipt','scholarship','financial'],
            'Hostel/Mess':   ['hostel','accommodation','mess','food','canteen'],
            'Transport':     ['bus','transport','vehicle','conveyance'],
            'Documentation': ['document','certificate','bonafide','tc','id card','noc','letter'],
        },
        'department':  'Student Administration',
        'assigned_to': 'Registrar',
        'base_priority': 45,
        'high_priority_words': ['emergency','urgent','fraud','missing document','deadline'],
    },
    'Ragging/Harassment': {
        'keywords': ['ragging','bully','bullying','harass','harassment','abuse','threat','threaten',
                     'violence','fight','assault','eve teasing','misbehave','misbehaviour',
                     'inappropriate','uncomfortable','mental','stress','anxiety','depression',
                     'unsafe','fear','senior','junior','intimidate','force','pressure','discriminate'],
        'sub_categories': {
            'Physical':           ['assault','fight','violence','physical'],
            'Verbal/Mental':      ['mental','verbal','stress','anxiety','threat'],
            'Sexual Harassment':  ['eve teasing','inappropriate','uncomfortable'],
        },
        'department':  'Anti-Ragging Cell',
        'assigned_to': 'Anti-Ragging Committee',
        'base_priority': 95,
        'high_priority_words': ['ragging','assault','violence','danger','threat','unsafe','emergency'],
    },
    'Health & Safety': {
        'keywords': ['sick','ill','health','medical','doctor','nurse','hospital','injury','accident',
                     'emergency','ambulance','medicine','first aid','dispensary','covid','fever','pain',
                     'mental health','counselling','psychologist','fire','safety','hazard','gas',
                     'chemical','leak'],
        'sub_categories': {
            'Medical':      ['sick','ill','health','medical','doctor','fever','injury'],
            'Emergency':    ['emergency','ambulance','accident','fire'],
            'Mental Health':['mental health','counselling','psychologist','stress','anxiety'],
        },
        'department':  'Health & Safety Office',
        'assigned_to': 'Medical Officer',
        'base_priority': 80,
        'high_priority_words': ['emergency','accident','fire','ambulance','unconscious','bleeding'],
    },
    'IT & Technical': {
        'keywords': ['wifi','internet','network','connection','slow','server','down','website','portal',
                     'login','password','account','email','software','application','app','computer',
                     'laptop','system','printer','scanner','projector','hardware','erp',
                     'student portal','online','digital','tech'],
        'sub_categories': {
            'Network':       ['wifi','internet','network','connection','slow','server','down'],
            'Portal/Account':['portal','login','password','account','email','erp'],
            'Hardware':      ['computer','laptop','printer','scanner','projector'],
        },
        'department':  'IT Department',
        'assigned_to': 'IT Support Team',
        'base_priority': 55,
        'high_priority_words': ['server down','exam portal','cannot login','exam','urgent','all'],
    },
    'General': {
        'keywords': [],
        'sub_categories': {},
        'department':  'Student Affairs',
        'assigned_to': 'Student Welfare Officer',
        'base_priority': 30,
        'high_priority_words': ['urgent','emergency','immediately','asap'],
    },
}

PRIORITY_BOOSTERS = {
    'urgent':15, 'emergency':25, 'immediately':15, 'asap':12,
    'critical':20, 'serious':12, 'dangerous':20, 'unsafe':18, 'help':4,
}

# Crowd-sourcing constants
CROWD_BOOST_PER_STUDENT = 5   # +5 per additional similar report (capped)
CROWD_SIMILARITY_WINDOW_DAYS = 30
SIMILARITY_THRESHOLD = 2       # min shared keywords to count as "similar"

def preprocess_text(text):
    text = text.lower()
    text = re.sub(r'[^\w\s]', ' ', text)
    return re.sub(r'\s+', ' ', text).strip()

def classify_complaint(title, description):
    combined = preprocess_text(f"{title} {description}")
    scores, matched = {}, {}

    for cat, data in COMPLAINT_CATEGORIES.items():
        if cat == 'General': continue
        found = [kw for kw in data['keywords'] if kw in combined]
        scores[cat] = sum(len(kw.split()) * 2 for kw in found)
        matched[cat] = found

    if not scores or max(scores.values()) == 0:
        best_cat, confidence = 'General', 0.3
    else:
        best_cat = max(scores, key=lambda k: scores[k])
        total = sum(scores.values()) or 1
        confidence = round(min(scores[best_cat] / total, 0.99), 2)

    cat_data = COMPLAINT_CATEGORIES[best_cat]

    sub_cat = None
    for sub, sub_kws in cat_data.get('sub_categories', {}).items():
        if any(kw in combined for kw in sub_kws):
            sub_cat = sub; break

    priority_score = cat_data['base_priority']
    if any(hw in combined for hw in cat_data.get('high_priority_words', [])):
        priority_score += 15
    for booster, val in PRIORITY_BOOSTERS.items():
        if booster in combined:
            priority_score += val
    priority_score = min(priority_score, 100)

    if best_cat == 'Ragging/Harassment':
        priority = 'Critical'; priority_score = max(priority_score, 95)
    elif priority_score >= 80: priority = 'Critical'
    elif priority_score >= 60: priority = 'High'
    elif priority_score >= 40: priority = 'Medium'
    else:                      priority = 'Low'

    return {
        'category':       best_cat,
        'sub_category':   sub_cat,
        'priority':       priority,
        'priority_score': priority_score,
        'department':     cat_data['department'],
        'assigned_to':    cat_data['assigned_to'],
        'confidence':     confidence,
        'keywords':       ', '.join(matched.get(best_cat, [])[:8]),
    }

# ═══════════════════════════════════════════════════════
#  CROWD-PRIORITY ENGINE
#  Called after every new complaint submission.
#  Finds existing complaints with the same category AND
#  ≥ SIMILARITY_THRESHOLD shared keywords submitted by
#  *different* students in the last WINDOW days.
#  Every match triggers a +CROWD_BOOST_PER_STUDENT boost
#  to ALL complaints in the group.
# ═══════════════════════════════════════════════════════
def run_crowd_priority(conn, new_complaint_id: str):
    new = conn.execute(
        'SELECT * FROM complaints WHERE complaint_id=?', (new_complaint_id,)
    ).fetchone()
    if not new:
        return

    new_keywords = set(k.strip() for k in (new['keywords'] or '').split(',') if k.strip())
    if not new_keywords:
        return

    cutoff = (datetime.datetime.now() -
              datetime.timedelta(days=CROWD_SIMILARITY_WINDOW_DAYS)).isoformat()

    # Fetch open/in-progress complaints of same category by other students
    candidates = conn.execute('''
        SELECT complaint_id, student_id, keywords, priority_score, crowd_score, crowd_count
        FROM complaints
        WHERE category = ? AND complaint_id != ? AND student_id != ?
          AND status != 'Resolved' AND created_at >= ?
    ''', (new['category'], new_complaint_id, new['student_id'], cutoff)).fetchall()

    similar_ids = []
    for c in candidates:
        c_kws = set(k.strip() for k in (c['keywords'] or '').split(',') if k.strip())
        if len(new_keywords & c_kws) >= SIMILARITY_THRESHOLD:
            similar_ids.append(c['complaint_id'])

    if not similar_ids:
        return   # no similar complaints → no crowd boost

    # Determine or create a shared group_id
    group_row = conn.execute('''
        SELECT similar_group_id FROM complaints
        WHERE complaint_id IN ({})
          AND similar_group_id IS NOT NULL LIMIT 1
    '''.format(','.join('?' * len(similar_ids))), similar_ids).fetchone()

    group_id = group_row['similar_group_id'] if group_row else str(uuid.uuid4())[:8].upper()

    # All complaints in the group (including the new one)
    group_all = similar_ids + [new_complaint_id]
    crowd_count = len(group_all)

    now = datetime.datetime.now().isoformat()
    for cid in group_all:
        row = conn.execute(
            'SELECT priority_score, crowd_score FROM complaints WHERE complaint_id=?', (cid,)
        ).fetchone()
        if not row:
            continue

        # crowd_score = boost earned purely from crowd effect
        new_crowd = min(CROWD_BOOST_PER_STUDENT * (crowd_count - 1), 30)  # cap crowd boost at 30
        # total effective score = original AI score + crowd boost (never exceed 100)
        base = row['priority_score'] - (row['crowd_score'] or 0)   # strip old crowd boost
        effective = min(base + new_crowd, 100)

        # Recalculate priority label
        if effective >= 80: priority = 'Critical'
        elif effective >= 60: priority = 'High'
        elif effective >= 40: priority = 'Medium'
        else:                  priority = 'Low'

        conn.execute('''
            UPDATE complaints
            SET crowd_score=?, crowd_count=?, similar_group_id=?,
                priority_score=?, priority=?, updated_at=?
            WHERE complaint_id=?
        ''', (new_crowd, crowd_count, group_id, effective, priority, now, cid))

    conn.commit()


def priority_from_score(score):
    if score >= 80: return 'Critical'
    if score >= 60: return 'High'
    if score >= 40: return 'Medium'
    return 'Low'


def generate_complaint_id():
    return 'CS-{}-{}'.format(
        datetime.datetime.now().strftime('%Y%m%d'),
        str(uuid.uuid4())[:4].upper()
    )

# ═══════════════════════════════════════════════════════
#  AUTH DECORATORS
# ═══════════════════════════════════════════════════════
def login_required(f):
    @wraps(f)
    def d(*a, **kw):
        if 'student_id' not in session:
            return redirect(url_for('login'))
        return f(*a, **kw)
    return d

def admin_login_required(f):
    @wraps(f)
    def d(*a, **kw):
        if 'admin_username' not in session:
            return redirect(url_for('admin_login'))
        return f(*a, **kw)
    return d

ADMIN_ACCOUNTS = {
    'admin': {'password': 'admin123', 'name': 'Super Admin',      'role': 'Super Admin'},
    'hod':   {'password': 'hod123',   'name': 'Dr. Shwetha S N',  'role': 'HOD — CSE'},
    'dean':  {'password': 'dean123',  'name': 'Dean Academics',   'role': 'Dean of Academics'},
}

# ═══════════════════════════════════════════════════════
#  STUDENT ROUTES
# ═══════════════════════════════════════════════════════
@app.route('/')
def index():
    return redirect(url_for('chatbot') if 'student_id' in session else url_for('login'))

@app.route('/login')
def login():
    return render_template('login.html')

@app.route('/api/login', methods=['POST'])
def api_login():
    data = request.get_json()
    usn = data.get('usn','').strip().upper()
    dob = data.get('dob','').strip()
    if not usn or not dob:
        return jsonify({'success': False, 'message': 'USN and Date of Birth are required.'})
    conn = get_db()
    student = conn.execute(
        'SELECT * FROM students WHERE UPPER(usn)=? AND dob=?', (usn, dob)).fetchone()
    conn.close()
    if not student:
        return jsonify({'success': False, 'message': 'Invalid USN or Date of Birth.'})
    session.update({'student_id': student['id'], 'student_usn': student['usn'],
                    'student_name': student['name'], 'student_dept': student['department'],
                    'chat_session_id': str(uuid.uuid4())})
    return jsonify({'success': True, 'message': f"Welcome, {student['name']}!",
                    'student': {'name': student['name'], 'usn': student['usn'],
                                'department': student['department']}})

@app.route('/logout')
def logout():
    session.clear(); return redirect(url_for('login'))

@app.route('/chatbot')
@login_required
def chatbot():
    return render_template('chatbot.html',
                           student_name=session['student_name'],
                           student_usn=session['student_usn'],
                           student_dept=session['student_dept'])

# ── Chat engine ──
@app.route('/api/chat', methods=['POST'])
@login_required
def api_chat():
    data = request.get_json()
    message = data.get('message','').strip()
    stage   = data.get('stage','greeting')
    context = data.get('context', {})
    if not message:
        return jsonify({'error': 'Empty message'})
    conn = get_db()
    conn.execute('INSERT INTO chat_history (session_id,role,message) VALUES (?,?,?)',
                 (session.get('chat_session_id'), 'user', message))
    conn.commit()
    response = process_chat(message, stage, context, session['student_name'])
    conn.execute('INSERT INTO chat_history (session_id,role,message) VALUES (?,?,?)',
                 (session.get('chat_session_id'), 'bot', response.get('message','')))
    conn.commit()
    conn.close()
    return jsonify(response)

def process_chat(message, stage, context, student_name):
    msg_lower = message.lower()

    if stage == 'greeting':
        return {'message': (
            f"Hello **{student_name}**! 👋 I'm **ComplaintSense AI**, your intelligent complaint assistant "
            f"at Global Academy of Technology.\n\n"
            f"I handle complaints about:\n"
            f"• 📚 Academic issues\n• 🏛️ Infrastructure\n• 🏢 Administration\n"
            f"• 🛡️ Ragging/Harassment\n• 🏥 Health & Safety\n• 💻 IT & Technical\n\n"
            f"Please type a **brief title** for your complaint to get started."
        ), 'next_stage': 'get_title', 'context': {}}

    elif stage == 'get_title':
        if len(message) < 5:
            return {'message': "Please provide a more descriptive title (at least 5 characters).",
                    'next_stage': 'get_title', 'context': context}
        context['title'] = message
        return {'message': (
            f"Got it! 📝 Title: **\"{message}\"**\n\n"
            f"Now describe your complaint in detail — the more you share, the better I can route it."
        ), 'next_stage': 'get_description', 'context': context}

    elif stage == 'get_description':
        if len(message) < 20:
            return {'message': "Please provide more details (at least 20 characters).",
                    'next_stage': 'get_description', 'context': context}
        context['description'] = message
        result = classify_complaint(context['title'], context['description'])
        context['classification'] = result
        p_emoji = {'Critical':'🔴','High':'🟠','Medium':'🟡','Low':'🟢'}.get(result['priority'],'⚪')
        return {
            'message': (
                f"🤖 **AI Analysis Complete!**\n\n"
                f"**Category:** {result['category']}"
                + (f" › {result['sub_category']}" if result['sub_category'] else '') + "\n"
                f"**Priority:** {p_emoji} {result['priority']} (Score: {result['priority_score']}/100)\n"
                f"**Routed to:** {result['department']}\n"
                f"**Assigned to:** {result['assigned_to']}\n"
                f"**Confidence:** {int(result['confidence']*100)}%\n\n"
                f"Does this look correct? Type **yes** to submit or **no** to re-describe."
            ),
            'next_stage': 'confirm', 'context': context, 'classification': result,
        }

    elif stage == 'confirm':
        if any(w in msg_lower for w in ['yes','y','correct','ok','sure','submit','confirm','right']):
            conn = get_db()
            cls = context['classification']
            cid = generate_complaint_id()
            now = datetime.datetime.now().isoformat()
            conn.execute('''
                INSERT INTO complaints
                  (complaint_id,student_id,usn,title,description,category,sub_category,
                   priority,priority_score,crowd_score,crowd_count,
                   department,assigned_to,status,confidence,keywords,created_at,updated_at)
                VALUES (?,?,?,?,?,?,?,?,?,0,1,?,?,?,?,?,?,?)
            ''', (cid, session['student_id'], session['student_usn'],
                  context['title'], context['description'],
                  cls['category'], cls.get('sub_category'),
                  cls['priority'], cls['priority_score'],
                  cls['department'], cls['assigned_to'],
                  'Open', cls['confidence'], cls.get('keywords',''), now, now))
            conn.commit()

            # ── CROWD-PRIORITY CHECK ──
            run_crowd_priority(conn, cid)

            # Fetch final state (may have been boosted)
            final = conn.execute('SELECT priority,priority_score,crowd_score,crowd_count FROM complaints WHERE complaint_id=?', (cid,)).fetchone()
            conn.close()

            crowd_note = ''
            if final['crowd_count'] and int(final['crowd_count']) > 1:
                crowd_note = (f"\n\n🔥 **Crowd Alert:** {final['crowd_count']} students reported a similar issue — "
                              f"priority boosted by **+{final['crowd_score']}** points!")

            p_emoji = {'Critical':'🔴','High':'🟠','Medium':'🟡','Low':'🟢'}.get(final['priority'],'⚪')
            return {
                'message': (
                    f"✅ **Complaint Submitted Successfully!**\n\n"
                    f"**Complaint ID:** `{cid}`\n"
                    f"**Category:** {cls['category']}\n"
                    f"**Priority:** {p_emoji} {final['priority']} ({final['priority_score']}/100)\n"
                    f"**Department:** {cls['department']}\n"
                    f"**Assigned to:** {cls['assigned_to']}\n"
                    f"**Status:** 🔵 Open"
                    + crowd_note +
                    f"\n\nYour complaint is registered and routed. "
                    f"Track it in **My Complaints**.\n\nSubmit another? Type **new** or **yes**."
                ),
                'next_stage': 'done', 'context': {},
                'complaint_id': cid, 'submitted': True,
            }
        elif any(w in msg_lower for w in ['no','n','wrong','incorrect','retry','redo']):
            context.pop('description', None); context.pop('classification', None)
            return {'message': "No problem! Re-describe your complaint with more detail.",
                    'next_stage': 'get_description', 'context': context}
        return {'message': "Type **yes** to submit or **no** to re-describe.",
                'next_stage': 'confirm', 'context': context}

    elif stage == 'done':
        if any(w in msg_lower for w in ['yes','new','another','more','y']):
            return {'message': "Sure! Type a **brief title** for your new complaint.",
                    'next_stage': 'get_title', 'context': {}}
        return {'message': "Thank you! 🙏 Type **new** anytime to file another complaint.",
                'next_stage': 'done', 'context': {}}

    return {'message': "Let's start fresh — type a **brief title** for your complaint.",
            'next_stage': 'get_title', 'context': {}}

# ── Student complaint APIs ──
@app.route('/api/complaints')
@login_required
def api_get_complaints():
    conn = get_db()
    rows = conn.execute(
        'SELECT * FROM complaints WHERE student_id=? ORDER BY created_at DESC',
        (session['student_id'],)).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route('/api/complaints/<cid>')
@login_required
def api_get_complaint(cid):
    conn = get_db()
    row = conn.execute(
        'SELECT * FROM complaints WHERE complaint_id=? AND student_id=?',
        (cid, session['student_id'])).fetchone()
    conn.close()
    return (jsonify({'error':'Not found'}), 404) if not row else jsonify(dict(row))

@app.route('/api/stats')
@login_required
def api_stats():
    conn = get_db()
    sid = session['student_id']
    t = conn.execute('SELECT COUNT(*) FROM complaints WHERE student_id=?', (sid,)).fetchone()[0]
    o = conn.execute("SELECT COUNT(*) FROM complaints WHERE student_id=? AND status='Open'", (sid,)).fetchone()[0]
    r = conn.execute("SELECT COUNT(*) FROM complaints WHERE student_id=? AND status='Resolved'", (sid,)).fetchone()[0]
    c = conn.execute("SELECT COUNT(*) FROM complaints WHERE student_id=? AND priority='Critical'", (sid,)).fetchone()[0]
    conn.close()
    return jsonify({'total':t,'open':o,'resolved':r,'critical':c})

# ═══════════════════════════════════════════════════════
#  ADMIN ROUTES
# ═══════════════════════════════════════════════════════
@app.route('/admin/login')
def admin_login():
    if 'admin_username' in session:
        return redirect(url_for('admin_dashboard'))
    return render_template('admin_login.html')

@app.route('/api/admin/login', methods=['POST'])
def api_admin_login():
    data = request.get_json()
    username = data.get('username','').strip().lower()
    password = data.get('password','').strip()
    account = ADMIN_ACCOUNTS.get(username)
    if not account or account['password'] != password:
        return jsonify({'success': False, 'message': 'Invalid username or password.'})
    session.update({'admin_username': username,
                    'admin_name': account['name'],
                    'admin_role': account['role']})
    return jsonify({'success': True, 'message': f"Welcome, {account['name']}!"})

@app.route('/admin/logout')
def admin_logout():
    for k in ('admin_username','admin_name','admin_role'):
        session.pop(k, None)
    return redirect(url_for('admin_login'))

@app.route('/admin')
@admin_login_required
def admin_dashboard():
    return render_template('admin.html',
                           admin_name=session['admin_name'],
                           admin_role=session['admin_role'])

# ── Admin stats ──
@app.route('/api/admin/stats')
@admin_login_required
def api_admin_stats():
    conn = get_db()
    total    = conn.execute('SELECT COUNT(*) FROM complaints').fetchone()[0]
    open_c   = conn.execute("SELECT COUNT(*) FROM complaints WHERE status='Open'").fetchone()[0]
    in_prog  = conn.execute("SELECT COUNT(*) FROM complaints WHERE status='In Progress'").fetchone()[0]
    resolved = conn.execute("SELECT COUNT(*) FROM complaints WHERE status='Resolved'").fetchone()[0]
    critical = conn.execute("SELECT COUNT(*) FROM complaints WHERE priority='Critical'").fetchone()[0]
    students = conn.execute('SELECT COUNT(*) FROM students').fetchone()[0]

    by_category = {r[0]: r[1] for r in conn.execute(
        "SELECT category, COUNT(*) FROM complaints GROUP BY category ORDER BY COUNT(*) DESC")}
    by_priority = {r[0]: r[1] for r in conn.execute(
        "SELECT priority, COUNT(*) FROM complaints GROUP BY priority")}
    by_dept     = {r[0]: r[1] for r in conn.execute(
        "SELECT department, COUNT(*) FROM complaints WHERE status!='Resolved' GROUP BY department ORDER BY COUNT(*) DESC")}
    by_status   = {r[0]: r[1] for r in conn.execute(
        "SELECT status, COUNT(*) FROM complaints GROUP BY status")}

    # crowd-boosted complaints (crowd_count > 1)
    crowd_total  = conn.execute("SELECT COUNT(*) FROM complaints WHERE crowd_count > 1").fetchone()[0]
    crowd_groups = conn.execute(
        "SELECT similar_group_id, COUNT(*) as cnt, category, MAX(priority_score) as max_score "
        "FROM complaints WHERE similar_group_id IS NOT NULL "
        "GROUP BY similar_group_id ORDER BY cnt DESC LIMIT 5").fetchall()

    conn.close()
    return jsonify({
        'total': total, 'open': open_c, 'in_progress': in_prog,
        'resolved': resolved, 'critical': critical, 'students': students,
        'by_category': by_category, 'by_priority': by_priority,
        'by_dept': by_dept, 'by_status': by_status,
        'crowd_total': crowd_total,
        'crowd_groups': [dict(r) for r in crowd_groups],
    })

# ── Admin all complaints ──
@app.route('/api/admin/complaints')
@admin_login_required
def api_admin_all_complaints():
    conn = get_db()
    rows = conn.execute('''
        SELECT c.*, s.name AS student_name
        FROM complaints c
        LEFT JOIN students s ON c.student_id = s.id
        ORDER BY
          CASE c.priority WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END,
          c.created_at DESC
    ''').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route('/api/admin/complaints/<cid>')
@admin_login_required
def api_admin_get_complaint(cid):
    conn = get_db()
    row = conn.execute('''
        SELECT c.*, s.name AS student_name, s.email AS student_email, s.phone AS student_phone
        FROM complaints c
        LEFT JOIN students s ON c.student_id = s.id
        WHERE c.complaint_id = ?
    ''', (cid,)).fetchone()

    if not row:
        conn.close()
        return jsonify({'error': 'Not found'}), 404

    result = dict(row)

    # Fetch sibling complaints in the same crowd-group
    if result.get('similar_group_id'):
        siblings = conn.execute('''
            SELECT complaint_id, usn, title, priority_score, status, created_at
            FROM complaints
            WHERE similar_group_id = ? AND complaint_id != ?
            ORDER BY created_at
        ''', (result['similar_group_id'], cid)).fetchall()
        result['similar_complaints'] = [dict(s) for s in siblings]
    else:
        result['similar_complaints'] = []

    conn.close()
    return jsonify(result)

# ── Update status ──
@app.route('/api/admin/complaints/<cid>/status', methods=['PATCH'])
@admin_login_required
def api_admin_update_status(cid):
    data       = request.get_json()
    new_status = data.get('status','').strip()
    remarks    = data.get('remarks','').strip()

    if new_status not in ('Open','In Progress','Resolved'):
        return jsonify({'success': False, 'message': 'Invalid status.'})

    conn = get_db()
    if not conn.execute('SELECT 1 FROM complaints WHERE complaint_id=?', (cid,)).fetchone():
        conn.close()
        return jsonify({'success': False, 'message': 'Complaint not found.'})

    now         = datetime.datetime.now().isoformat()
    resolved_at = now if new_status == 'Resolved' else None
    conn.execute('''
        UPDATE complaints SET status=?, updated_at=?, resolved_at=?, admin_remarks=?
        WHERE complaint_id=?
    ''', (new_status, now, resolved_at, remarks or None, cid))
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'message': f'Status updated to {new_status}.'})

# ── Bulk resolve group ──
@app.route('/api/admin/groups/<group_id>/resolve', methods=['PATCH'])
@admin_login_required
def api_admin_resolve_group(group_id):
    data    = request.get_json()
    remarks = data.get('remarks','').strip()
    now     = datetime.datetime.now().isoformat()
    conn    = get_db()
    conn.execute('''
        UPDATE complaints SET status='Resolved', updated_at=?, resolved_at=?, admin_remarks=?
        WHERE similar_group_id=? AND status != 'Resolved'
    ''', (now, now, remarks or 'Resolved as group action.', group_id))
    count = conn.execute(
        'SELECT changes()').fetchone()[0]
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'resolved': count,
                    'message': f'Resolved {count} complaints in this group.'})

# ── Crowd-boosted complaints ──
@app.route('/api/admin/crowd')
@admin_login_required
def api_admin_crowd():
    conn = get_db()
    rows = conn.execute('''
        SELECT c.*, s.name AS student_name
        FROM complaints c
        LEFT JOIN students s ON c.student_id = s.id
        WHERE c.crowd_count > 1
        ORDER BY c.crowd_count DESC, c.priority_score DESC
    ''').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

# ── Students list ──
@app.route('/api/admin/students')
@admin_login_required
def api_admin_students():
    conn = get_db()
    rows = conn.execute('''
        SELECT s.*, COUNT(c.id) AS complaint_count
        FROM students s
        LEFT JOIN complaints c ON s.id = c.student_id
        GROUP BY s.id ORDER BY s.name
    ''').fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

# ═══════════════════════════════════════════════════════
if __name__ == '__main__':
    import os

    init_db()

    print('=' * 55)
    print('  ComplaintSense AI — Global Academy of Technology')
    print('=' * 55)
    print('  Student portal : http://0.0.0.0:5000')
    print('  Admin portal   : http://0.0.0.0:5000/admin/login')
    print('=' * 55)

    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port)
