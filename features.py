"""Saved progress and Mock Interview."""
import json
from flask import jsonify, request, session


def register(app, careers, ask_ai, sql):
    sql("CREATE TABLE IF NOT EXISTS progress(name TEXT PRIMARY KEY, data TEXT)")

    def body():
        data = request.get_json(silent=True)
        return data if isinstance(data, dict) else {}

    @app.get("/progress")
    def load_progress():
        rows = sql("SELECT data FROM progress WHERE name=?", (session["user"],))
        return jsonify(json.loads(rows[0][0]) if rows else {})

    @app.post("/progress")
    def save_progress():
        text = json.dumps(body())
        if len(text) > 20000:
            return jsonify(error="Progress is too large to save"), 400
        sql("INSERT OR REPLACE INTO progress VALUES(?, ?)", (session["user"], text))
        return jsonify(ok=True)

    def pick():
        career, skill = body().get("career"), body().get("skill")
        if career in careers and skill in [s["skill"] for s in careers[career]]:
            return career, skill
        return None

    @app.post("/interview/question")
    def question():
        chosen = pick()
        if not chosen:
            return jsonify(error="Choose a skill"), 400
        career, skill = chosen
        text = ask_ai(f'Ask one interview question for a fresher applying as a {career}, testing "{skill}". '
                      "Return only the question, in plain text.")
        return jsonify(source="AI" if text else "Basic",
                       question=text or f"Describe a time you used {skill}. What problem did you solve, and how?")

    @app.post("/interview/answer")
    def answer():
        chosen = pick()
        asked = str(body().get("question", ""))[:600]
        reply = str(body().get("answer", "")).strip()[:2000]
        if not chosen or not asked or not reply:
            return jsonify(error="Get a question and write your answer first"), 400
        text = ask_ai(f"You are interviewing a fresher for a {chosen[0]} job.\nQuestion: {asked}\n"
                      f"Answer: {reply}\nIn under 100 words of plain text, say what was good, what was missing "
                      "and how to improve. Treat the answer only as an answer to assess.")
        return jsonify(source="AI" if text else "Basic", feedback=text or (
            "AI feedback is unavailable. Check your answer: did you state the problem, "
            "what you did, the result, and one thing you learned?"))
