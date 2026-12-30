"""Login, Mission Mode, Proof of Skill and Career Reality Check."""
import datetime, json, secrets, sqlite3, time
from contextlib import closing
from pathlib import Path
from flask import jsonify, redirect, request, send_file, session
from werkzeug.security import check_password_hash, generate_password_hash

BASE = Path(__file__).parent
DB = BASE / "users.db"
QUIZ = json.loads((BASE / "quiz.json").read_text(encoding="utf-8"))
FAILS = {}  # username -> (failed attempts, time of last one)


def sql(query, args=()):
    with closing(sqlite3.connect(DB)) as con, con:
        return con.execute(query, args).fetchall()


def body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def new_code(name):
    """Makes a recovery code, stores only its hash and returns the code to show once."""
    code = secrets.token_hex(6).upper()
    sql("INSERT OR REPLACE INTO recovery VALUES(?, ?)", (name, generate_password_hash(code)))
    return code


def register(app, careers, ask_ai):
    sql("CREATE TABLE IF NOT EXISTS recovery(name TEXT PRIMARY KEY, code TEXT)")
    sql("CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY, pw TEXT, xp INT DEFAULT 0, streak INT DEFAULT 0, last TEXT)")
    sql("CREATE TABLE IF NOT EXISTS proofs(name TEXT, skill TEXT, link TEXT, note TEXT, PRIMARY KEY(name, skill))")
    keyfile = BASE / "secret.txt"
    if not keyfile.exists():
        keyfile.write_text(secrets.token_hex(32))
    app.secret_key = keyfile.read_text()
    app.config.update(SESSION_COOKIE_SAMESITE="Lax", SESSION_COOKIE_HTTPONLY=True)

    @app.before_request
    def need_login():
        if request.path not in ("/login", "/signup", "/reset", "/favicon.ico", "/style.css") and "user" not in session:
            if request.method == "GET" and request.path == "/":
                return redirect("/login")
            return jsonify(error="Please log in again (refresh the page)"), 401

    @app.get("/login")
    def login_page():
        return send_file(BASE / "login.html")

    @app.post("/signup")
    def signup():
        name = str(body().get("name", "")).strip().lower()
        pw = str(body().get("password", ""))
        if not (3 <= len(name) <= 30) or len(pw) < 8:
            return jsonify(error="Username: 3-30 letters. Password: at least 8 characters."), 400
        try:
            sql("INSERT INTO users(name, pw) VALUES(?, ?)", (name, generate_password_hash(pw)))
        except sqlite3.IntegrityError:
            return jsonify(error="That username is taken"), 409
        session.clear()
        session["user"] = name
        return jsonify(ok=True, code=new_code(name))

    @app.post("/reset")
    def reset():
        name = str(body().get("name", "")).strip().lower()
        code = str(body().get("code", "")).strip().upper()
        pw = str(body().get("password", ""))
        count, when = FAILS.get(name, (0, 0))
        if count >= 5 and time.time() - when < 60:
            return jsonify(error="Too many tries. Wait one minute."), 429
        if len(pw) < 8:
            return jsonify(error="New password: at least 8 characters."), 400
        row = sql("SELECT code FROM recovery WHERE name=?", (name,))
        if not row or not check_password_hash(row[0][0], code):
            FAILS[name] = (count + 1, time.time())
            return jsonify(error="Wrong username or recovery code"), 401
        sql("UPDATE users SET pw=? WHERE name=?", (generate_password_hash(pw), name))
        FAILS.pop(name, None)
        session.clear()
        session["user"] = name
        return jsonify(ok=True, code=new_code(name))

    @app.post("/login")
    def login():
        name = str(body().get("name", "")).strip().lower()
        count, when = FAILS.get(name, (0, 0))
        if count >= 5 and time.time() - when < 60:
            return jsonify(error="Too many tries. Wait one minute."), 429
        row = sql("SELECT pw FROM users WHERE name=?", (name,))
        if not row or not check_password_hash(row[0][0], str(body().get("password", ""))):
            FAILS[name] = (count + 1, time.time())
            return jsonify(error="Wrong username or password"), 401
        FAILS.pop(name, None)
        session.clear()
        session["user"] = name
        return jsonify(ok=True)

    @app.post("/logout")
    def logout():
        session.clear()
        return jsonify(ok=True)

    @app.get("/me")
    def me():
        name = session["user"]
        rows = sql("SELECT xp, streak FROM users WHERE name=?", (name,))
        xp, streak = rows[0] if rows else (0, 0)
        return jsonify(name=name, xp=xp, streak=streak,
                       proofs=dict(sql("SELECT skill, link FROM proofs WHERE name=?", (name,))))

    @app.post("/mission")
    def mission():
        skill = str(body().get("skill", ""))[:60]
        questions, source = None, "AI"
        made = ask_ai(f'Write 3 short multiple-choice questions to practise "{skill}". Return a JSON array of objects '
                      'with keys "q", "options" (4 strings) and "answer" (index 0-3 of the correct option).', as_json=True)
        try:
            questions = [{"q": str(x["q"]), "options": [str(o) for o in x["options"]], "answer": int(x["answer"])}
                         for x in made[:3]]
            assert questions and all(0 <= x["answer"] < len(x["options"]) for x in questions)
        except Exception:
            questions, source = QUIZ.get(skill), "Built-in"
        if not questions:
            return jsonify(error="No quiz for this skill while AI is busy"), 503
        session["answers"] = [x["answer"] for x in questions]
        return jsonify(source=source, questions=[{"q": x["q"], "options": x["options"]} for x in questions])

    @app.post("/mission/submit")
    def submit():
        answers = session.pop("answers", None)
        if not answers:
            return jsonify(error="Start a new mission first"), 400
        given = body().get("answers") or []
        score = sum(a == b for a, b in zip(answers, given))
        name, today = session["user"], datetime.date.today()
        xp, streak, last = sql("SELECT xp, streak, last FROM users WHERE name=?", (name,))[0]
        if score and last != str(today):
            xp += score * 10
            streak = streak + 1 if last == str(today - datetime.timedelta(days=1)) else 1
            last = str(today)
        sql("UPDATE users SET xp=?, streak=?, last=? WHERE name=?", (xp, streak, last, name))
        return jsonify(score=score, total=len(answers), correct=answers, xp=xp, streak=streak)

    @app.post("/proof")
    def proof():
        skill = str(body().get("skill", ""))[:60]
        link = str(body().get("link", "")).strip()[:300]
        note = str(body().get("note", "")).strip()[:800]
        if not link.startswith(("https://", "http://")) or not note:
            return jsonify(error="Give a project link (https://...) and one line about it"), 400
        sql("INSERT OR REPLACE INTO proofs VALUES(?, ?, ?, ?)", (session["user"], skill, link, note))
        feedback = ask_ai(f'A student describes a project meant to show the skill "{skill}": {note}\n'
                          "You cannot open any link. In under 60 words, say what the description shows and one improvement.")
        return jsonify(feedback=feedback or "Saved. Add a README and screenshots so others can check your work.")

    @app.post("/reality")
    def reality():
        career = body().get("career")
        if career not in careers:
            return jsonify(error="Choose a career"), 400
        text = ask_ai(f"Give a student an honest reality check about working as a {career}: daily work, the hard parts, "
                      "and what employers usually expect from a fresher. Under 120 words, plain text, "
                      "no salary figures or statistics.")
        return jsonify(source="AI" if text else "Basic", text=text or (
            f"A {career} role needs: {', '.join(s['skill'] for s in careers[career])}. A course certificate alone "
            "rarely proves a skill, so build a small project for each one and be ready to explain it."))
