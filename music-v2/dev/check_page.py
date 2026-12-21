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
        await page.wait_for_timeout(900)                     # a touch right after another one is not taken as "play this"
        await page.click("#rows .row .text >> nth=1")
        await page.wait_for_timeout(800)
        if await page.evaluate("document.body.classList.contains('np')"):
            await page.click("#npClose")
            await page.wait_for_timeout(600)
        footer = await page.evaluate("(() => { const f = getComputedStyle(document.getElementById('player')); return [f.position, getComputedStyle(document.getElementById('queueBtn')).display]; })()")
        assert footer[0] == "fixed" and footer[1] != "none", footer
        assert await page.evaluate("!!navigator.serviceWorker.controller") or name == "phone"
        ok.append(f"{name}: title, tabs, ⋯ panel and the floating mini player with the queue button")
        if name == "phone":                                  # the big player of the design: two times, three controls, the rest under ⋯
            await page.wait_for_function("document.getElementById('npTitle').textContent !== 'Nothing playing'", timeout=8000)   # a touch waits before it plays
            await page.evaluate("document.getElementById('npExpand').click()")
            await page.wait_for_timeout(900)
            assert await page.is_visible("#v2Times") and await page.is_visible("#v2NpMore") and await page.is_visible("#wave")
            await page.wait_for_function("document.getElementById('v2Left').textContent.startsWith('\u2212')", timeout=8000)
            assert not await page.is_visible("#shuffle") and not await page.is_visible("#volume") and not await page.is_visible("#back5")
            await page.click("#v2NpMore")
            assert await page.is_visible("#shuffle") and await page.is_visible("#volume") and await page.is_visible("#back5") and await page.is_visible("#npAdd")
            await page.click("#npClose")
            await page.wait_for_timeout(700)
            assert not await page.evaluate("document.getElementById('player').classList.contains('more')")
            ok.append("phone: big player with two times, three controls, and shuffle, steps, add and volume under ⋯")
        await ctx.close()
    # the car: covers on the left, the playing song in a narrow panel on the right, search behind a round button
    ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, has_touch=True, is_mobile=True, color_scheme="dark", service_workers="block")
    page = await ctx.new_page()
    page.on("pageerror", lambda e: errors.append(f"car: {e}"))
    await page.add_init_script("try { localStorage.setItem('profileAsked', '1') } catch (e) {}")
    await page.goto(url)
    await page.wait_for_timeout(1500)
    await page.set_input_files("#inFiles", files)
    await page.wait_for_function("document.getElementById('count').textContent.startsWith('30')", timeout=20000)
    await page.wait_for_selector("#rows .row.tile")
    assert await page.title() == "TAPE", await page.title()
    assert await page.is_visible("#v2SearchBtn") and not await page.is_visible("#search") and not await page.is_visible("#v2Title")
    await page.click("#v2SearchBtn")
    assert await page.is_visible("#search")
    await page.wait_for_timeout(900)
    await page.click("#rows .row.tile .text >> nth=1")
    await page.wait_for_function("document.body.classList.contains('np-right')", timeout=5000)
    await page.wait_for_timeout(700)
    wide = await page.evaluate("document.getElementById('player').getBoundingClientRect().width")
    assert 340 <= wide <= 1280 * 0.4, wide
    assert await page.is_visible("#seek") and not await page.is_visible("#wave") and await page.is_visible("#npFav") and await page.is_visible("#rows .row.tile")
    box = await page.evaluate("(() => { const c = document.getElementById('npCover').getBoundingClientRect(); return [c.width, c.height]; })()")
    assert abs(box[0] - box[1]) < 2 and box[0] > 250, box
    ok.append("car: tiles beside a narrow player panel on the right, a thin position line, search behind its button")
    await ctx.close()
    await browser.close()
    await pw.stop()
    srv.shutdown()
    for line in ok:
        print("OK", line)
    if errors:
        raise SystemExit("page errors: " + "; ".join(errors))


asyncio.run(main())
