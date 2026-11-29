# ComplaintSense AI — Startup Script
# Global Academy of Technology

import sys
import subprocess

def check_flask():
    try:
        import flask
        return True
    except ImportError:
        return False

if not check_flask():
    print("Installing Flask...")
    subprocess.check_call([sys.executable, "-m", "pip", "install", "flask"])

from app import app, init_db

if __name__ == '__main__':
    init_db()
    print("=" * 55)
    print("  ComplaintSense AI - Global Academy of Technology")
    print("=" * 55)
    print("  Server starting at: http://127.0.0.1:5000")
    print("  Press Ctrl+C to stop")
    print("=" * 55)
    app.run(debug=True, port=5000, host='0.0.0.0')
