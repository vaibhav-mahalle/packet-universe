#!/usr/bin/env python3
"""Live terminal inspector for the Packet Transformer SSE stream."""

import json
import sys
import urllib.request

URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765/events"


def main() -> None:
    print(f"Connecting to {URL} ...", flush=True)
    req = urllib.request.Request(URL, headers={"Accept": "text/event-stream"})
    with urllib.request.urlopen(req) as resp:
        print(f"{'ID':>4}  {'TR':<3} {'PROTO':<8} {'CAT':<7} {'SIZE':>8} {'CHKS':>4}  HOST / PATH", flush=True)
        print("-" * 92, flush=True)
        for raw_line in resp:
            line = raw_line.decode("utf-8", errors="replace").strip()
            if not line.startswith("data: "):
                continue
            ev = json.loads(line[6:])
            target = f"{ev.get('host', '')}{ev.get('path', '')}"[:48]
            img_mark = " [IMG]" if ev.get("imageUrl") else ""
            print(
                f"{ev.get('id', 0):>4}  {ev.get('transport', ''):<3} "
                f"{ev.get('protocol', ''):<8} {ev.get('category', ''):<7} "
                f"{ev.get('size', 0):>7}B {ev.get('chunkCount', 1):>4}  {target}{img_mark}",
                flush=True,
            )


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
