import asyncio, json
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

OUT = Path(__file__).parent
GRADES = ["أول", "ثاني", "ثالث", "رابع", "خامس", "سادس"]

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await signed_in_context(browser, viewport={"width": 1280, "height": 1800})
        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: m.type == "error" and errors.append(m.text))
        shuffled = ["سادس", "ثاني", "أول", "خامس", "ثالث", "رابع"]
        records = [{
            "id": "grade-order-fixture", "kind": "questions", "created_at": "2026-12-14",
            "data": {
                "record_type": "question_decision", "teacher": "معلم تجريبي", "sem": "الأول", "yr": "١٤٤٨هـ",
                "items": json.dumps([{"subject": "مادة الترتيب", "grade": grade, "examTypes": ["نهاية فصل"]} for grade in shuffled], ensure_ascii=False),
            },
        }]

        async def exam_records(route):
            if route.request.method != "GET":
                raise AssertionError("This read-only check must not write exam records")
            await route.fulfill(json=records)

        await page.route("**/rest/v1/exam_records**", exam_records)
        try:
            await page.goto("http://localhost:8080/exams", wait_until="domcontentloaded")
            await expect(page.get_by_role("button", name="تكليف الأسئلة", exact=True)).to_be_visible()
            await page.get_by_role("button", name="تكليف الأسئلة", exact=True).click()
            mirror = page.get_by_role("region", name="مرآة تسليم الأسئلة", exact=True)
            rows = mirror.get_by_role("row").filter(has_text="مادة الترتيب")
            await expect(rows).to_have_count(6)
            screen_text = await rows.all_inner_texts()
            assert [next(grade for grade in GRADES if grade in text.split()) for text in screen_text] == GRADES, screen_text
            print("check 1 ok: mirror screen orders shuffled subjects from first to sixth")

            await mirror.get_by_role("button", name="طباعة المرآة", exact=True).click()
            preview = page.get_by_role("dialog", name="معاينة الطباعة", exact=True)
            await expect(preview).to_be_visible()
            await expect(preview.get_by_role("heading", name="الصفوف الأولية", exact=True)).to_be_visible()
            await expect(preview.get_by_role("heading", name="الصفوف العليا", exact=True)).to_be_visible()
            print_rows = preview.get_by_role("row").filter(has_text="مادة الترتيب")
            await expect(print_rows).to_have_count(6)
            print_text = await print_rows.all_inner_texts()
            assert [next(grade for grade in GRADES if grade in text.split()) for text in print_text] == GRADES, print_text
            await preview.screenshot(path=str(OUT / "mirror-print-order.png"))
            await preview.get_by_role("button", name="إغلاق المعاينة", exact=True).click()
            print("check 2 ok: print preview keeps first-to-sixth order in both grade groups")

            await page.unroute("**/rest/v1/exam_records**", exam_records)
            await page.goto("http://localhost:8080/users/students", wait_until="domcontentloaded")
            grade_section = page.get_by_role("region", name="الصفوف", exact=True)
            await expect(grade_section).to_be_visible()
            cards = grade_section.get_by_role("link")
            await expect(cards).to_have_count(6)
            card_titles = [text.splitlines()[0] for text in await cards.all_inner_texts()]
            assert card_titles == GRADES, card_titles
            assert not errors, errors
            print("check 3 ok: student directory shows all six grades in academic order; no runtime errors")
            print("all checks passed; mocked mirror reads only and no records changed")
        except Exception:
            print("FAILED at", page.url)
            print(await page.locator("body").aria_snapshot())
            await page.screenshot(path=str(OUT / "failure.png"))
            raise
        finally:
            await browser.close()

asyncio.run(main())
