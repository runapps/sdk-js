"""A chat model and a picture model, neither of them real. Replace what is
inside the two functions with your own program.

    python3 demo.py
"""

import struct
import time
import zlib

from server import serve


def chat(request, progress):
    said = request["messages"][-1]["content"]
    if not isinstance(said, str):
        said = " ".join(part.get("text", f"[{part['type']}]") for part in said)
    for word in f"You said: {said}".split(" "):
        time.sleep(0.05)
        yield word + " "


def draw(request, progress):
    width, height = {"1:1": (512, 512), "16:9": (768, 432)}[request.get("aspect_ratio", "1:1")]
    colour = zlib.crc32(request["prompt"].encode()).to_bytes(4, "big")[:3]
    return [{"data": png(width, height, colour), "type": "image/png"}]


def png(width, height, colour):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    pixels = zlib.compress((b"\0" + colour * width) * height)
    head = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", pixels) + chunk(b"IEND", b"")


if __name__ == "__main__":
    serve(
        name="Demo bridge in Python",
        port=8310,
        models=[
            {"id": "demo-chat-py", "capability": "text", "description": "Repeats what you say.", "run": chat},
            {
                "id": "demo-image-py",
                "capability": "image_generation",
                "description": "Draws one colour, chosen by the prompt.",
                "input_schema": {
                    "$schema": "https://json-schema.org/draft/2020-12/schema",
                    "type": "object",
                    "required": ["prompt"],
                    "properties": {
                        "prompt": {"type": "string", "maxLength": 1000, "title": "Prompt"},
                        "aspect_ratio": {"type": "string", "enum": ["1:1", "16:9"], "default": "1:1", "title": "Shape"},
                    },
                },
                "run": draw,
            },
        ],
    )
