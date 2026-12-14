"""Browser check for the new look: serves the Pages folder, opens ../music-v2/, adds songs in this browser and checks the
layout (title, tabs, the ⋯ panel, the floating mini player with the queue button) on a phone and a computer.
Run: python3 music-v2/dev/check_page.py  (needs playwright with chromium)."""
import asyncio
import functools
import http.server
import math
import os
import socketserver
import struct
import sys
import tempfile
import threading
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RATE = 8000


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def tone(path, seconds, pitch):
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(2000 * math.sin(2 * math.pi * pitch * i / RATE))) for i in range(int(RATE * seconds))))


async def main():
    from playwright.async_api import async_playwright
    srv = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_address[1]}/music-v2/"
    tmp = tempfile.mkdtemp()
    files = []
    for i in range(30):
        p = os.path.join(tmp, f"Song {i:02d} - {chr(65 + i % 12)}artist.wav")
        tone(p, 2, 300 + 10 * i)
        files.append(p)
    pw = await async_playwright().start()
    browser = await pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
    errors, ok = [], []
    for name, size, touch in (("phone", {"width": 390, "height": 844}, True), ("computer", {"width": 1280, "height": 800}, False)):
        ctx = await browser.new_context(viewport=size, has_touch=touch, is_mobile=touch, color_scheme="dark")
        page = await ctx.new_page()
        page.on("pageerror", lambda e, n=name: errors.append(f"{n}: {e}"))
        await page.add_init_script("try { localStorage.setItem('profileAsked', '1') } catch (e) {}")
        await page.goto(url)
        await page.wait_for_timeout(1500)
        await page.set_input_files("#inFiles", files)
        await page.wait_for_function("document.getElementById('count').textContent.startsWith('30')", timeout=20000)
        assert await page.is_visible("#v2Title") and await page.is_visible("#favOnly") and await page.is_visible("#lists")
        await page.click(".v2More > summary")
        assert await page.is_visible("#selectBtn") and await page.is_visible("#lookBtn")
        await page.click(".v2More > summary")
        await page.click("#rows .row .text >> nth=1")
        await page.wait_for_timeout(800)
        if await page.evaluate("document.body.classList.contains('np')"):
            await page.click("#npClose")
            await page.wait_for_timeout(600)
        footer = await page.evaluate("(() => { const f = getComputedStyle(document.getElementById('player')); return [f.position, getComputedStyle(document.getElementById('queueBtn')).display]; })()")
        assert footer[0] == "fixed" and footer[1] != "none", footer
        assert await page.evaluate("!!navigator.serviceWorker.controller") or name == "phone"
        ok.append(f"{name}: title, tabs, ⋯ panel and the floating mini player with the queue button")
        await ctx.close()
    await browser.close()
    await pw.stop()
    srv.shutdown()
    for line in ok:
        print("OK", line)
    if errors:
        raise SystemExit("page errors: " + "; ".join(errors))


asyncio.run(main())
