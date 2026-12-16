import asyncio
import re
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

OUT = Path("/tmp/browser/direction-challenge/screenshots")
OUT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=15_000)

def arabic(value):
    return str(value).translate(str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩"))

async def public_game(browser, size, tag):
    context = await browser.new_context(viewport=size)
    page = await context.new_page()
    errors = []
    database_requests = []
    page.on("pageerror", lambda error: (errors.append(str(error)), print("PAGEERROR", error)))
    page.on("console", lambda message: message.type == "error" and errors.append(message.text))
    page.on("request", lambda request: "/rest/v1/" in request.url and database_requests.append(request.url))
    try:
        await page.goto("http://localhost:8080/play/directions", wait_until="domcontentloaded")
        await expect(page.get_by_role("heading", name="تحدي الاتجاهات", exact=True)).to_be_visible()
        await expect(page.locator("main")).to_have_attribute("dir", "rtl")
        await expect(page.get_by_role("button", name=re.compile("^تحدي الأسئلة"))).to_be_visible()
        await expect(page.get_by_role("button", name=re.compile("^تحدي الشفرات"))).to_be_visible()
        assert await page.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1
        await page.screenshot(path=str(OUT / f"{tag}-home.png"))
        print(tag, "check 1: public RTL home opens without sign-in and fits the screen")

        await page.get_by_role("button", name=re.compile("^تحدي الأسئلة")).click()
        expected = ["compass", "compass", "compass", "sun", "sun", "sun", "path", "path", "rotate", "rotate"]
        for index, kind in enumerate(expected):
            question = page.get_by_test_id(f"question-{kind}")
            await expect(question).to_be_visible()
            if kind in ("compass", "sun"):
                await question.get_by_role("button").first.click()
            elif kind == "path":
                await page.get_by_test_id("grid-cell-0-0").click()
            else:
                await page.get_by_role("button", name="تأكيد", exact=True).click()
            next_name = "اعرض النتيجة" if index == 9 else "السؤال التالي"
            await expect(page.get_by_role("button", name=next_name, exact=True)).to_be_visible()
            if index == 0 and tag == "desktop":
                await page.locator("main section").last.screenshot(path=str(OUT / "desktop-compass-feedback.png"))
            await page.get_by_role("button", name=next_name, exact=True).click()
        await expect(page.get_by_text("انتهى التحدي", exact=True)).to_be_visible()
        await expect(page.get_by_text("إجابات صحيحة", exact=True)).to_be_visible()
        await expect(page.get_by_text("أفضل نتيجة", exact=True)).to_be_visible()
        await page.get_by_role("button", name="العب مرة أخرى", exact=True).click()
        print(tag, "check 2: all ten direction questions reach feedback and the result")

        await page.get_by_role("button", name=re.compile("^تحدي الشفرات")).click()
        for index, kind in enumerate(["numberCipher", "caesar", "coordinate", "arrows"]):
            await expect(page.get_by_test_id(f"question-{kind}")).to_be_visible()
            if kind == "arrows":
                await page.get_by_test_id("grid-cell-0-0").click()
            else:
                answer = page.get_by_label("إجابة الشفرة", exact=True)
                await answer.fill("إجابة تجريبية")
                await page.get_by_role("button", name="تحقق", exact=True).click()
                await expect(page.get_by_text(re.compile("حاول مرة أخيرة"))).to_be_visible()
                await answer.fill("إجابة أخرى")
                await page.get_by_role("button", name="تحقق", exact=True).click()
                await expect(page.get_by_text(re.compile("^الحل:"))).to_be_visible()
            next_name = "اعرض النتيجة" if index == 3 else "السؤال التالي"
            await expect(page.get_by_role("button", name=next_name, exact=True)).to_be_visible()
            await page.get_by_role("button", name=next_name, exact=True).click()
        await expect(page.get_by_text("انتهى التحدي", exact=True)).to_be_visible()
        assert not database_requests, database_requests
        assert not errors, errors
        assert await page.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") <= 1
        await page.screenshot(path=str(OUT / f"{tag}-cipher-result.png"))
        print(tag, "check 3: four cipher challenges, two attempts, solutions and result; no database calls")
    except Exception:
        print("FAILED", tag, page.url)
        print((await page.locator("body").aria_snapshot())[-5000:])
        await page.screenshot(path=str(OUT / f"{tag}-failure.png"))
        raise
    finally:
        await context.close()

async def perfect_scores(browser):
    context = await browser.new_context(viewport={"width": 1280, "height": 1800})
    page = await context.new_page()
    try:
        await page.goto("http://localhost:8080/play/directions", wait_until="domcontentloaded")
        await expect(page.get_by_role("heading", name="تحدي الاتجاهات", exact=True)).to_be_visible()
        await page.evaluate("Math.random = () => 0")
        await page.get_by_role("button", name=re.compile("^تحدي الأسئلة")).click()
        for index, kind in enumerate(["compass", "compass", "compass", "sun", "sun", "sun", "path", "path", "rotate", "rotate"]):
            question = page.get_by_test_id(f"question-{kind}")
            await expect(question).to_be_visible()
            if kind == "compass":
                await question.get_by_role("button", name="الشمال ٠°", exact=True).click()
            elif kind == "sun":
                await question.get_by_role("button", name="الشرق ٩٠°", exact=True).click()
            elif kind == "path":
                await page.get_by_test_id("grid-cell-1-2").click()
            else:
                await page.get_by_role("button", name="تأكيد", exact=True).click()
            await expect(page.get_by_text(re.compile("إجابة صحيحة"))).to_be_visible()
            next_name = "اعرض النتيجة" if index == 9 else "السؤال التالي"
            await page.get_by_role("button", name=next_name, exact=True).click()
        await expect(page.get_by_role("heading", name="بوصلة اليوم", exact=True)).to_be_visible()
        saved = await page.evaluate("JSON.parse(localStorage.getItem('direction-challenge-best-v1'))")
        assert saved["questions"] >= 1450, saved
        await page.get_by_role("button", name="العب مرة أخرى", exact=True).click()
        await page.evaluate("Math.random = () => 0")
        await page.get_by_role("button", name=re.compile("^تحدي الشفرات")).click()
        answers = ["كن مستعدا", "سر شرقا 40 مترا", "ابحث خلف التل"]
        for index, answer_text in enumerate(answers):
            await page.get_by_label("إجابة الشفرة", exact=True).fill(answer_text)
            await page.get_by_role("button", name="تحقق", exact=True).click()
            await expect(page.get_by_text(re.compile("إجابة صحيحة"))).to_be_visible()
            await page.get_by_role("button", name="السؤال التالي", exact=True).click()
        await page.get_by_test_id("grid-cell-2-2").click()
        await expect(page.get_by_text(re.compile("إجابة صحيحة"))).to_be_visible()
        await page.get_by_role("button", name="اعرض النتيجة", exact=True).click()
        await expect(page.get_by_role("heading", name="كاسر الشفرات", exact=True)).to_be_visible()
        await page.reload(wait_until="domcontentloaded")
        await expect(page.get_by_role("heading", name="تحدي الاتجاهات", exact=True)).to_be_visible()
        saved = await page.evaluate("JSON.parse(localStorage.getItem('direction-challenge-best-v1'))")
        assert saved["questions"] >= 1450 and saved["ciphers"] >= 550, saved
        await expect(page.get_by_text(f"أفضل نتيجة: {arabic(saved['questions'])}", exact=True)).to_be_visible()
        print("score check: perfect answers earn top ranks and both best scores survive reload")
    except Exception:
        print("FAILED scores", page.url)
        print((await page.locator("body").aria_snapshot())[-5000:])
        await page.screenshot(path=str(OUT / "scores-failure.png"))
        raise
    finally:
        await context.close()

async def owner_share(browser):
    context = await signed_in_context(browser, viewport={"width": 1280, "height": 1800})
    page = await context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        await page.goto("http://localhost:8080/dashboard", wait_until="domcontentloaded")
        games = page.get_by_role("link", name=re.compile("الألعاب"))
        await expect(games).to_be_visible()
        await games.click()
        await expect(page.get_by_role("heading", name="الألعاب", exact=True)).to_be_visible()
        await expect(page.get_by_label("رابط تحدي الاتجاهات", exact=True)).to_have_value("https://sultan-vision-platform.lovable.app/play/directions")
        await page.get_by_role("button", name="إنشاء الباركود", exact=True).click()
        qr = page.get_by_role("img", name="باركود تحدي الاتجاهات", exact=True)
        await expect(qr).to_be_visible()
        assert (await qr.get_attribute("src")).startswith("data:image/png;base64,")
        async with page.expect_download() as download_info:
            await page.get_by_role("link", name="تنزيل الباركود", exact=True).click()
        download = await download_info.value
        assert download.suggested_filename == "تحدي-الاتجاهات.png"
        await page.locator("main section").screenshot(path=str(OUT / "owner-share.png"))
        assert not errors, errors
        print("owner check: bottom games entry opens owner sharing and downloads a real QR image")
    except Exception:
        print("FAILED owner", page.url)
        print((await page.locator("body").aria_snapshot())[-5000:])
        await page.screenshot(path=str(OUT / "owner-failure.png"))
        raise
    finally:
        await context.close()

async def main():
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        await public_game(browser, {"width": 1280, "height": 1800}, "desktop")
        await public_game(browser, {"width": 390, "height": 844}, "mobile")
        await perfect_scores(browser)
        await owner_share(browser)
        await browser.close()

asyncio.run(main())
