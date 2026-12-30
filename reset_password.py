"""For the project owner: set a new password for a user. Run: python reset_password.py"""
from werkzeug.security import generate_password_hash
import extras

name = input("Username: ").strip().lower()
if not extras.DB.exists() or not extras.sql("SELECT 1 FROM users WHERE name=?", (name,)):
    print("No such user. Run this inside your project folder.")
else:
    pw = input("New password (8+ characters): ")
    if len(pw) < 8:
        print("Too short. Nothing changed.")
    else:
        extras.sql("UPDATE users SET pw=? WHERE name=?", (generate_password_hash(pw), name))
        print("Password changed. You can log in now.")
