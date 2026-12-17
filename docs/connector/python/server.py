"""What every bridge has in common: the declaration and the endpoints of
../declaration.md. Python 3.9 or later, standard library only. Write your models,
pass them to serve(), and change nothing here. demo.py shows how."""

import json
import os
import re
import secrets
import shutil
import sys
import threading
import time
import traceback
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ENDPOINTS = {
    "/v1/chat/completions": "text",
    "/v1/images/generations": "image_generation",
    "/v1/audio/speech": "text_to_speech",
    "/v1/audio/transcriptions": "speech_to_text",
    "/v1/videos/generations": "video_generation",
}
HOUR = 3600


class BadRequest(Exception):
    """Raise it for a request that cannot be done as asked. Its message is shown to who asked."""


def media(url):
    """Reads a picture, sound or video a request names: (bytes, type)."""
    if not url.startswith(("https:", "data:")):  # urlopen would also open file:
        raise BadRequest("A media link must start with https:// or data:")
    try:
        with urllib.request.urlopen(url, timeout=60) as answer:
            return answer.read(), answer.headers.get_content_type()
    except OSError:
        raise BadRequest("A media link of the request could not be read.") from None


def serve(name, port, models, key="", host="127.0.0.1", at_once=1):
    """Answers until the program is stopped.

    A model is a dict: what the declaration says about it, and "run", a
    function(request, progress):
      text              yields the reply's pieces
      image_generation  returns [{"data" or "path", "type"}]
      text_to_speech    returns {"data" or "path", "type"}
      speech_to_text    returns {"text", …}; request["file"] is {"data", "type", "name"}
      video_generation  returns {"data" or "path", "type", "duration"?}
    "data" is bytes, "path" a file. progress(0…1) says how far a video is.
    at_once is how many run at a time; the others wait.
    """
    declaration = {"version": 1, "name": name, "models": [{k: v for k, v in m.items() if k != "run"} for m in models]}
    turns = threading.BoundedSemaphore(at_once)
    files, jobs = {}, {}  # results and videos, for an hour

    def keep(file):
        now = time.time()
        for old in [i for i, (_, until) in list(files.items()) if until < now]:
            files.pop(old, None)
        name = secrets.token_urlsafe(16)
        files[name] = (file, now + HOUR)
        return "/files/" + name  # on this server: RunApps fetches it

    def start_video(model, request):
        now = time.time()
        for old in [i for i, j in list(jobs.items()) if j["until"] < now]:
            jobs.pop(old, None)
        job = {"id": secrets.token_urlsafe(16), "status": "queued", "progress": 0, "until": now + 24 * HOUR}
        jobs[job["id"]] = job

        def work():
            with turns:
                job["status"] = "running"
                try:
                    made = model["run"](request, lambda part: job.update(progress=min(99, int(part * 100))))
                    job.update(status="succeeded", progress=100, video_url=keep(made), duration=made.get("duration"))
                except Exception as e:
                    job.update(status="failed", error=say(e))

        threading.Thread(target=work, daemon=True).start()
        return job

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *_):
            pass

        def do_GET(self):
            self.answer(self.get)

        def do_POST(self):
            self.answer(self.post)

        def answer(self, how):
            self.begun = False
            # Pages open in this computer's browser could reach this server too.
            if self.headers.get("Origin"):
                return self.fail(403, "Not for web pages.")
            if key and self.headers.get("Authorization") != "Bearer " + key:
                return self.fail(401, "Wrong API key.")
            try:
                how()
            except (BrokenPipeError, ConnectionResetError):
                self.close_connection = True  # nobody waits any more
            except Exception as e:
                if self.begun:  # the stream's last event says what went wrong
                    self.event({"error": {"message": say(e)}})
                    self.wfile.write(b"data: [DONE]\n\n")
                else:
                    self.fail(400 if isinstance(e, BadRequest) else 500, say(e))

        def get(self):
            path = self.path.split("?")[0]
            if path == "/.well-known/runapps.json":
                return self.json(200, declaration)
            if path.startswith("/files/") and path[7:] in files:
                return self.file(files[path[7:]][0])
            if path.startswith("/v1/videos/generations/") and path[23:] in jobs:
                return self.json(200, {k: v for k, v in jobs[path[23:]].items() if k != "until" and v is not None})
            self.fail(404, "There is nothing here.")

        def post(self):
            body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
            capability = ENDPOINTS.get(self.path.split("?")[0])
            if not capability:
                return self.fail(404, "There is nothing here.")
            if capability == "speech_to_text":
                request = read_form(self.headers.get("Content-Type", ""), body)
            else:
                request = read_json(body)
            model = next((m for m in models if m["id"] == request.get("model") and m["capability"] == capability), None)
            if not model:
                return self.fail(404, f"There is no model {request.get('model')} here.")
            if capability == "video_generation":
                return self.json(200, start_video(model, request))
            with turns:
                made = model["run"](request, lambda part: None)
                if capability == "text":
                    return self.chat(model, request, made)
            if capability == "image_generation":
                self.json(200, {"created": int(time.time()), "data": [{"url": keep(picture)} for picture in made]})
            elif capability == "text_to_speech":
                self.file(made)
            else:
                self.json(200, made)

        def chat(self, model, request, pieces):
            about = {"id": "chatcmpl-" + secrets.token_urlsafe(16), "created": int(time.time()), "model": model["id"]}
            if not request.get("stream"):
                message = {"role": "assistant", "content": "".join(pieces)}
                choice = {"index": 0, "message": message, "finish_reason": "stop"}
                return self.json(200, {**about, "object": "chat.completion", "choices": [choice]})

            def send(delta, why=None):
                choice = {"index": 0, "delta": delta, "finish_reason": why}
                self.event({**about, "object": "chat.completion.chunk", "choices": [choice]})

            for piece in pieces:
                send({"content": piece})
            send({}, "stop")
            self.wfile.write(b"data: [DONE]\n\n")

        def event(self, what):
            if not self.begun:
                self.begun = self.close_connection = True  # the stream ends with the connection
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Connection", "close")
                self.end_headers()
            self.wfile.write(b"data: " + json.dumps(what).encode() + b"\n\n")
            self.wfile.flush()

        def file(self, file):
            size = os.path.getsize(file["path"]) if "path" in file else len(file["data"])
            self.send_response(200)
            self.send_header("Content-Type", file["type"])
            self.send_header("Content-Length", str(size))
            self.end_headers()
            if "path" in file:
                with open(file["path"], "rb") as source:
                    shutil.copyfileobj(source, self.wfile, 1 << 20)
            else:
                self.wfile.write(file["data"])

        def json(self, status, what):
            body = json.dumps(what).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def fail(self, status, message):
            self.close_connection = True
            self.json(status, {"error": {"message": message}})

    server = ThreadingHTTPServer((host, port), Handler)
    server.daemon_threads = True
    print(f"{name}: {len(models)} models at http://{host}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


def say(error):
    """What may be told of an error: the rest is for the owner's eyes."""
    if isinstance(error, BadRequest):
        return str(error)
    traceback.print_exception(type(error), error, error.__traceback__, file=sys.stderr)
    return "The model failed. Its program has written down why."


def read_json(body):
    try:
        request = json.loads(body)
    except ValueError:
        request = None
    if not isinstance(request, dict):
        raise BadRequest("The request is not a JSON object.")
    return request


def read_form(kind, body):
    """A form as a dict: "name[]" is a list, the recording is "file"."""
    boundary = re.search(r'boundary="?([^";]+)"?', kind)
    if not boundary:
        raise BadRequest("The request is not a form.")
    request = {}
    for part in (b"\r\n" + body).split(b"\r\n--" + boundary[1].encode())[1:-1]:
        head, _, value = part.partition(b"\r\n\r\n")
        head = head.decode("utf-8", "replace")
        field = re.search(r'\bname="([^"]*)"', head)
        name = re.search(r'\bfilename="([^"]*)"', head)
        type_ = re.search(r"(?im)^content-type:\s*(\S+)", head)
        if not field:
            continue
        if name:
            request[field[1]] = {"data": value, "type": type_[1] if type_ else "", "name": name[1]}
        elif field[1].endswith("[]"):
            request.setdefault(field[1][:-2], []).append(value.decode())
        else:
            request[field[1]] = value.decode()
    if not isinstance(request.get("file"), dict):
        raise BadRequest("The recording is missing.")
    return request
