"""Whisper on this computer, as a speech-to-text model.

    pip install faster-whisper
    python3 whisper.py large-v3-turbo
"""

import io
import sys

from faster_whisper import WhisperModel

from server import BadRequest, serve

size = sys.argv[1] if len(sys.argv) > 1 else "small"
model = WhisperModel(size)


def transcribe(request, progress):
    words = "word" in request.get("timestamp_granularities", [])
    try:
        pieces, about = model.transcribe(
            io.BytesIO(request["file"]["data"]),
            language=request.get("language") or None,
            initial_prompt=request.get("prompt") or None,
            word_timestamps=words,
        )
        pieces = list(pieces)  # the work is done here
    except ValueError as e:  # a language it does not know
        raise BadRequest(str(e))
    answer = {
        "text": "".join(p.text for p in pieces).strip(),
        "language": about.language,
        "duration": about.duration,
        "segments": [{"id": i, "start": p.start, "end": p.end, "text": p.text.strip()} for i, p in enumerate(pieces)],
    }
    if words:
        answer["words"] = [{"word": w.word.strip(), "start": w.start, "end": w.end} for p in pieces for w in p.words]
    return answer


serve(
    name="Whisper",
    port=8311,
    models=[
        {
            "id": f"whisper-{size}",
            "capability": "speech_to_text",
            "description": "Writes down speech in about 100 languages, with the time of each sentence and word.",
            "input_schema": {
                "$schema": "https://json-schema.org/draft/2020-12/schema",
                "type": "object",
                "required": ["file"],
                "properties": {
                    "file": {"type": "string", "format": "binary", "title": "Recording", "x-media": "audio", "x-role": "source"},
                    "language": {"type": "string", "title": "Language", "description": "Such as en or zh. Found out when left empty."},
                    "prompt": {"type": "string", "title": "Names and words to expect"},
                    "timestamp_granularities": {
                        "type": "array",
                        "items": {"type": "string", "enum": ["segment", "word"]},
                        "default": ["segment"],
                        "title": "Times of",
                    },
                },
            },
            "run": transcribe,
        }
    ],
)
