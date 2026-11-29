"""Seed rich sample complaints — includes crowd-similar groups."""
import sys
sys.path.insert(0, '.')
from app import get_db, init_db, classify_complaint, run_crowd_priority, generate_complaint_id
import datetime, random

init_db()
conn = get_db()

# Clear existing complaints for a fresh demo
conn.execute('DELETE FROM complaints')
conn.execute('DELETE FROM similar_complaint_groups')
conn.commit()

students = conn.execute('SELECT id, usn FROM students').fetchall()
stu = {s['usn']: s['id'] for s in students}

now = datetime.datetime.now()

def ts(days_ago=0, hrs=0):
    return (now - datetime.timedelta(days=days_ago, hours=hrs)).isoformat()

complaints_data = [
    # ── CROWD GROUP 1: WiFi issue reported by 3 students ──
    ('1GA24CS250', 'WiFi not working in CS block',
     'The wifi connection in the entire CSE block has been down since morning. '
     'I cannot access the internet or the student portal to submit my assignments.',
     ts(0, 2), 'Open'),
    ('1GA24CS267', 'No internet connectivity in lab',
     'The wifi network and internet connection in lab 302 is completely down. '
     'Students cannot access the portal, server, or online resources for the project.',
     ts(0, 3), 'Open'),
    ('1GA24CS101', 'WiFi down in CSE department',
     'Internet and wifi has been down across the CSE department since yesterday. '
     'The network server seems to be offline and we cannot connect to the student portal.',
     ts(1, 0), 'In Progress'),

    # ── CROWD GROUP 2: Projector issue ──
    ('1GA24CS200', 'Projector not working in seminar hall',
     'The projector in CSE seminar hall 302 is broken and not displaying. '
     'The classroom equipment has been damaged and needs urgent repair.',
     ts(1, 5), 'Open'),
    ('1GA23EC045', 'Projector broken in classroom',
     'The projector in room 204 is not working. The classroom equipment is damaged. '
     'Lectures cannot be conducted properly without the projector being fixed.',
     ts(2, 0), 'Open'),

    # ── Ragging (Critical solo) ──
    ('1GA24CS101', 'Seniors misbehaving with juniors',
     'A group of seniors have been ragging and threatening first-year students in the hostel corridor. '
     'They force juniors to do tasks and have been verbally abusing and intimidating us.',
     ts(0, 1), 'In Progress'),

    # ── Academic ──
    ('1GA24CS267', 'Wrong marks in internal exam',
     'My marks for the Data Structures internal exam are incorrectly entered. '
     'I scored 18/20 but the result shows 8/20. Need urgent revaluation and correction.',
     ts(3, 0), 'Open'),
    ('1GA24IS088', 'Attendance mismatch',
     'My attendance record is showing 60% but I have attended all classes. '
     'The faculty attendance sheet and the portal are showing different values.',
     ts(4, 0), 'Open'),
    ('1GA23ME012', 'Lab exam date clash',
     'The timetable shows two lab exams scheduled on the same date and time for my semester. '
     'The schedule is conflicting and I cannot attend both labs simultaneously.',
     ts(2, 2), 'Resolved'),

    # ── Infrastructure ──
    ('1GA23CV030', 'Washroom not clean on 3rd floor',
     'The washrooms on the third floor of the main building are extremely dirty and unhygienic. '
     'The water supply is also not working properly. This needs urgent maintenance.',
     ts(5, 0), 'Open'),
    ('1GA24CS200', 'Broken bench in classroom 101',
     'Several benches in classroom 101 are broken and damaged. '
     'Students are struggling to sit properly during long lectures.',
     ts(6, 0), 'Resolved'),

    # ── Administration ──
    ('1GA23EC045', 'Fee receipt not generated',
     'I paid my semester fee online 5 days ago but the receipt has not been generated. '
     'The payment was deducted from my account but the portal still shows fee pending.',
     ts(7, 0), 'In Progress'),
    ('1GA24IS088', 'Bus route 4 cancelled without notice',
     'The bus on route 4 from Rajajinagar did not arrive today. '
     'There was no prior notification about cancellation of the transport service.',
     ts(1, 6), 'Open'),

    # ── Health & Safety ──
    ('1GA23ME012', 'No first aid kit in mechanical lab',
     'There is no first aid kit available in the mechanical engineering lab. '
     'The dispensary is also often unattended during afternoon hours.',
     ts(8, 0), 'Open'),

    # ── IT ──
    ('1GA24CS250', 'Cannot login to exam portal',
     'The student exam portal is showing login failed for my credentials. '
     'My password was reset but I still cannot access the exam registration page.',
     ts(0, 4), 'Open'),
]

for usn, title, desc, created, status in complaints_data:
    sid = stu.get(usn)
    if not sid:
        continue
    result = classify_complaint(title, desc)
    cid    = generate_complaint_id()
    resolved_at = now.isoformat() if status == 'Resolved' else None
    conn.execute('''
        INSERT INTO complaints
          (complaint_id, student_id, usn, title, description, category, sub_category,
           priority, priority_score, crowd_score, crowd_count,
           department, assigned_to, status, confidence, keywords,
           created_at, updated_at, resolved_at)
        VALUES (?,?,?,?,?,?,?,?,?,0,1,?,?,?,?,?,?,?,?)
    ''', (cid, sid, usn, title, desc,
          result['category'], result.get('sub_category'),
          result['priority'], result['priority_score'],
          result['department'], result['assigned_to'],
          status, result['confidence'], result.get('keywords',''),
          created, created, resolved_at))
    conn.commit()
    print(f'  ✓ [{result["priority"]:8}] [{result["category"]:20}] {title[:50]}')

# Run crowd detection on all open complaints
print('\n🔥 Running crowd-priority engine...')
all_cids = [r[0] for r in conn.execute("SELECT complaint_id FROM complaints ORDER BY created_at").fetchall()]
for cid in all_cids:
    run_crowd_priority(conn, cid)

# Report
total  = conn.execute('SELECT COUNT(*) FROM complaints').fetchone()[0]
crowd  = conn.execute('SELECT COUNT(*) FROM complaints WHERE crowd_count > 1').fetchone()[0]
groups = conn.execute('SELECT COUNT(DISTINCT similar_group_id) FROM complaints WHERE similar_group_id IS NOT NULL').fetchone()[0]
print(f'\n✅ Seeded {total} complaints · {crowd} crowd-boosted · {groups} crowd groups')

# Show crowd groups
for row in conn.execute('''
    SELECT similar_group_id, category, COUNT(*) as cnt, MAX(priority_score) as max_score, MAX(crowd_score) as boost
    FROM complaints WHERE similar_group_id IS NOT NULL
    GROUP BY similar_group_id ORDER BY cnt DESC
''').fetchall():
    print(f'   Group {row["similar_group_id"]}: {row["category"]} | {row["cnt"]} students | score→{row["max_score"]} (+{row["boost"]} crowd boost)')

conn.close()
print('\nDone! Start the server: python app.py')
