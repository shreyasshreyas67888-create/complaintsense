import sqlite3
c = sqlite3.connect('complaintsense.db')
print('Tables:', [r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")])
print('Complaint cols:', [r[1] for r in c.execute('PRAGMA table_info(complaints)')])
print('Count:', c.execute('SELECT COUNT(*) FROM complaints').fetchone()[0])
c.close()
