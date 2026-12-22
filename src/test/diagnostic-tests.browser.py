# يتطلب بيانات تجريبية مؤقتة: مادة معتمدة «علوم تجريبي للفحص» بنواتج ودروس للصفين الرابع والخامس (المعرفات aaaaaaaa-0000-4000-8000-…)، تُحذف بعد التجربة.
import asyncio, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

HERE = Path(__file__).parent
SHOTS = HERE / "screenshots"; SHOTS.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=15_000)
PAPER = """<html dir=rtl><body style="font-size:22px;font-family:sans-serif;padding:40px"><h2>اختبار العلوم - الصف الخامس</h2>
<p>السؤال الأول: صنّف المواد التالية إلى مخاليط ومحاليل: ماء وملح، رمل وحصى. (درجتان)</p>
<p>السؤال الثاني: اشرح كيف تتحول الطاقة الكهربائية إلى طاقة ضوئية في المصباح. (3 درجات)</p>
<p>السؤال الثالث: رتّب مراحل دورة الماء في الطبيعة: التكاثف، التبخر، الهطول. (درجتان)</p>
<p>السؤال الرابع: اذكر خاصيتين فيزيائيتين نصنف بهما المواد. (درجة واحدة)</p></body></html>"""
OK_IDS = {"aaaaaaaa-0000-4000-8000-0000000000a1", "aaaaaaaa-0000-4000-8000-0000000000a2", "aaaaaaaa-0000-4000-8000-0000000000a3"}

async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        tmp = await browser.new_page(); await tmp.set_content(PAPER); await tmp.pdf(path=str(HERE / "paper.pdf"), format="A4"); await tmp.close()
        context = await signed_in_context(browser, viewport={"width": 1280, "height": 1800})
        page = await context.new_page()
        page.on("pageerror", lambda e: print("PAGEERROR:", e))
        page.on("console", lambda m: m.type == "error" and print("CONSOLE ERROR:", m.text))
        page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        try:
            await page.goto("http://localhost:8080/teacher-work/diagnostics", wait_until="domcontentloaded")
            await page.get_by_role("button", name="إنشاء اختبار", exact=True).click()
            await page.get_by_role("button", name="اختبار جديد").click()
            await page.get_by_label("عنوان الاختبار").fill("اختبار فحص تجريبي")
            await page.get_by_label("مادة الاختبار").select_option(label="علوم تجريبي للفحص")
            await page.get_by_label("صف الاختبار").select_option(label="الصف الخامس")
            await page.get_by_label("الفصل 1", exact=True).check(force=True)
            await page.get_by_label("المخاليط والمحاليل").check()
            own = page.get_by_test_id("visible-own"); prior = page.get_by_test_id("visible-prior")
            await expect(own).to_have_count(1); await expect(own).to_contain_text("الصف الخامس: توسّع")
            print("check 1 ok: درس واحد يظهر ناتجه بعمق الصف الخامس")
            await page.get_by_role("button", name="إضافة سؤال").click()
            await expect(page.get_by_label("ناتج السؤال 1 رقم 1")).to_have_value("aaaaaaaa-0000-4000-8000-0000000000a1:c")
            print("check 2 ok: ناتج واحد فرُبط السؤال به مباشرة")
            await page.get_by_text("إضافة نواتج الصف الرابع المرتبطة").click()
            await expect(prior).to_have_count(1); await expect(prior).to_contain_text("الصف الرابع (السابق): تمهيدي")
            await page.get_by_label("تحولات الطاقة").check(); await page.get_by_label("دورة الماء").check()
            await expect(own).to_have_count(3)
            await expect(page.get_by_role("table", name="النواتج الظاهرة للاختبار")).not_to_contain_text("يقيس الكتلة")
            print("check 3 ok: نواتج دروس الخامس الثلاثة وناتج الصف السابق، دون ناتج الرابع وحده")
            await page.get_by_label("نص السؤال 1").fill("ما الفرق بين المخلوط والمحلول وما علاقته بالطاقة؟")
            await page.get_by_label("درجة السؤال 1").fill("5")
            await page.get_by_label("ربط السؤال 1 بناتج").select_option("aaaaaaaa-0000-4000-8000-0000000000a2:c")
            await page.get_by_label("ربط السؤال 1 بناتج").select_option("aaaaaaaa-0000-4000-8000-0000000000a3:c")
            await expect(own.nth(0)).to_contain_text("١.٦٧"); await expect(own.nth(1)).to_contain_text("١.٦٧"); await expect(own.nth(2)).to_contain_text("١.٦٦")
            await expect(page.get_by_test_id("test-total")).to_have_text("٥")
            print("check 4 ok: ٥ درجات على ثلاثة نواتج = ١.٦٧ + ١.٦٧ + ١.٦٦ دون تكرار")
            await page.get_by_label("إزالة ربط السؤال 1 رقم 3").click(); await page.get_by_label("إزالة ربط السؤال 1 رقم 2").click()

            await page.locator('input[type=file]').set_input_files(str(HERE / "paper.pdf"))
            questions = page.get_by_test_id("question")
            await expect(questions).to_have_count(5, timeout=120_000)
            sug = page.get_by_test_id("suggestion")
            await expect(sug.first).to_be_visible(timeout=120_000)
            n = await sug.count()
            for i in range(n):
                value = await sug.nth(i).locator("select").input_value()
                conf = await sug.nth(i).get_attribute("data-confidence")
                assert value[:-2] in OK_IDS, value
                opts = await sug.nth(i).locator("option").evaluate_all("els => els.map(e => e.value)")
                assert all(o[:-2] in OK_IDS for o in opts), opts
                print("  suggestion", i + 1, value[-4:], conf)
            for i in range(2, 6):
                print("  q", i, repr((await page.get_by_label(f"نص السؤال {i}").input_value())[:60]), await page.get_by_label(f"درجة السؤال {i}").input_value())
            await sug.first.screenshot(path=str(SHOTS / "suggestion.png"))
            print(f"check 5 ok: استُخرجت ٤ أسئلة واقتُرح {n} ناتج كلها من دروس الاختبار")
            approve = page.get_by_role("button", name="اعتماد الاختبار")
            await expect(approve).to_be_disabled()
            await expect(page.get_by_label("ما يمنع اعتماد الاختبار")).to_contain_text("غير مربوط بناتج")
            print("check 6 ok: لا يُعتمد وفيه سؤال غير مربوط")
            high = await page.locator('[data-testid=suggestion][data-confidence=high]').count()
            if high:
                await page.get_by_role("button", name=re.compile("اعتماد الكل")).click()
                await expect(page.locator('[data-testid=suggestion][data-confidence=high]')).to_have_count(0)
            low = page.locator('[data-testid=suggestion][data-confidence=low]')
            print("  high accepted:", high, "low left:", await low.count())
            while await low.count():
                await low.first.get_by_role("button", name=re.compile("^اعتماد اقتراح")).click()
            for i in range(2, 6):
                if await page.get_by_label(f"ناتج السؤال {i} رقم 1").count() == 0:
                    await page.get_by_label(f"ربط السؤال {i} بناتج").select_option(index=1)
                    print("  linked manually q", i)
                if not (await page.get_by_label(f"درجة السؤال {i}").input_value()).strip():
                    await page.get_by_label(f"درجة السؤال {i}").fill("1")
            await expect(approve).to_be_enabled()
            await page.get_by_role("button", name="حفظ كمسودة").click()
            card = page.get_by_test_id("test-card").filter(has_text="اختبار فحص تجريبي")
            await expect(card).to_contain_text("مسودة"); await expect(card).to_contain_text("٥ أسئلة")
            await card.get_by_role("button", name="تعديل").click()
            await expect(page.get_by_test_id("question")).to_have_count(5)
            await expect(page.get_by_test_id("visible-own")).to_have_count(3)
            await page.get_by_role("button", name="اعتماد الاختبار").click()
            await expect(card).to_contain_text("معتمد")
            await expect(card.get_by_role("button", name="تعديل")).to_have_count(0)
            print("check 7 ok: حُفظ مسودة ثم أعيد فتحه واعتُمد")
            await page.set_viewport_size({"width": 393, "height": 852})
            await card.get_by_role("button", name="فتح").click()
            view = page.get_by_role("dialog", name="عرض الاختبار")
            await expect(view).to_contain_text("معتمد وجاهز للتطبيق"); await expect(view.get_by_text("دورة الماء — الأرض")).to_be_visible()
            wide = await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            assert wide <= 1, wide
            await page.screenshot(path=str(SHOTS / "view-mobile.png"))
            await view.get_by_label("إغلاق عرض الاختبار").click()
            await card.get_by_role("button", name="إعادة إلى المسودة").click()
            await expect(card).to_contain_text("مسودة")
            await card.get_by_role("button", name="تعديل").click()
            await expect(page.get_by_test_id("question")).to_have_count(5)
            wide = await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            assert wide <= 1, wide
            await page.screenshot(path=str(SHOTS / "editor-mobile.png"))
            print("check 8 ok: العرض والمحرر على الجوال دون تجاوز أفقي")
            print("BROWSER_CHECK_OK")
        except Exception:
            print("URL:", page.url); print(await page.locator("body").aria_snapshot()); await page.screenshot(path=str(SHOTS / "failure.png")); raise
        finally:
            await browser.close()
asyncio.run(main())
