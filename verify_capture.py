#!/usr/bin/env python3
"""Self-contained live verification for Packet Transformer Plan 1."""

import json
import os
import subprocess
import sys
import time
import urllib.request

DIR = os.path.dirname(os.path.abspath(__file__))
PROXY_PORT = 18080
API_PORT = 18765


def get_json(url: str) -> object:
    with urllib.request.urlopen(url, timeout=10) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> int:
    env = os.environ.copy()
    env["PACKET_API_PORT"] = str(API_PORT)
    proc = subprocess.Popen(
        [
            "mitmdump",
            "--mode",
            f"regular@{PROXY_PORT}",
            "--set",
            "http3=true",
            "-s",
            os.path.join(DIR, "capture_addon.py"),
            "-q",
        ],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        # Wait for health endpoint
        ready = False
        for _ in range(40):
            try:
                health = get_json(f"http://127.0.0.1:{API_PORT}/health")
                if isinstance(health, dict) and health.get("ok"):
                    ready = True
                    break
            except Exception:
                time.sleep(0.25)
        if not ready:
            err = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
            print(f"FAIL: capture engine did not start. stderr:\n{err}")
            return 1

        # Fetch a real HTML page and a real image over HTTPS via our proxy
        targets = [
            "https://example.com/",
            "https://httpbin.org/image/jpeg",
            "https://httpbin.org/json",
        ]
        for target in targets:
            res = subprocess.run(
                [
                    "curl",
                    "-sSk",
                    "-x",
                    f"http://127.0.0.1:{PROXY_PORT}",
                    "-o",
                    "/dev/null",
                    "-w",
                    "%{http_code}",
                    target,
                ],
                capture_output=True,
                text=True,
                timeout=20,
            )
            print(f"Fetched {target} -> HTTP {res.stdout.strip()}")

        time.sleep(0.5)
        stats = get_json(f"http://127.0.0.1:{API_PORT}/api/stats")
        recent = get_json(f"http://127.0.0.1:{API_PORT}/api/recent?limit=10")

        print("\n--- STATS ---")
        print(json.dumps(stats, indent=2))
        print("\n--- CAPTURED PACKET EVENTS ---")
        image_event = None
        for ev in recent:  # type: ignore[union-attr]
            print(
                f"#{ev['id']} [{ev['transport']}/{ev['protocol']}] "
                f"{ev['category']} {ev['host']}{ev['path']} "
                f"src={ev['src']} size={ev['size']}B chunks={ev['chunkCount']} "
                f"hex={ev['hexPreview'][:23]}"
            )
            if ev.get("imageUrl"):
                image_event = ev

        if image_event:
            img_url = f"http://127.0.0.1:{API_PORT}{image_event['imageUrl']}"
            with urllib.request.urlopen(img_url, timeout=10) as resp:
                img_data = resp.read()
                img_ct = resp.headers.get("Content-Type")
            chunks_data = get_json(f"http://127.0.0.1:{API_PORT}{image_event['chunksUrl']}")
            print(
                f"\nIMAGE VERIFIED: {img_url} -> {len(img_data)} bytes ({img_ct}), "
                f"{len(chunks_data['chunks'])} MTU chunks"  # type: ignore[index]
            )
            print("Sample chunk #0:", json.dumps(chunks_data["chunks"][0]))  # type: ignore[index]
            return 0

        print("WARN: no image event captured")
        return 1
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == "__main__":
    sys.exit(main())
