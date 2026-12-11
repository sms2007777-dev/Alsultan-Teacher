"""Manual integration regression with explicitly supplied disposable fixture IDs.

Sign in using lovable auth-session first. REGISTRATION_READY_ID must name a
disposable, fully attached ready file; REGISTRATION_NOOR_ID an already confirmed
disposable file. Never use real students. This test creates no records.
"""
import asyncio
import json
import os
import urllib.error
import urllib.request
from pathlib import Path

from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

READY = os.environ["REGISTRATION_READY_ID"]
NOOR = os.environ["REGISTRATION_NOOR_ID"]
API = os.environ["REGISTRATION_API_URL"]
KEY = os.environ["REGISTRATION_PUBLISHABLE_KEY"]


def access_token(value):
    if isinstance(value, dict):
        if "access_token" in value:
            return value["access_token"]
        for child in value.values():
            found = access_token(child)
            if found:
                return found
    return None


TOKEN = access_token(json.loads(Path.home().joinpath(".cache/lovable-auth/session.json").read_text()))
assert TOKEN, "Sign in before running the integration check"


def request(path, data=None, method="GET", authenticated=True):
    headers = {"apikey": KEY, "Content-Type": "application/json", "Prefer": "return=representation"}
    if authenticated:
        headers["Authorization"] = "Bearer " + TOKEN
    body = None if data is None else json.dumps(data).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(API + path, data=body, headers=headers, method=method)) as response:
            raw = response.read()
            return response.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read())


_, rows = request("/rest/v1/student_registrations?id=eq." + READY)
ready = rows[0]
assert ready["status"] == "ready" and len(ready["attachments"]) >= 2
for attachments, expected in [([], "أكمل المرفقات"), ([ready["attachments"][0]] * 2, "دون تكرار")]:
    code, error = request("/rest/v1/student_registrations?id=eq." + READY, {"attachments": attachments}, "PATCH")
    assert code == 400 and expected in error["message"], error
print("Required independent attachments enforced without altering the ready file")

_, rows = request("/rest/v1/student_registrations?id=eq." + NOOR)
noor = rows[0]
for _ in range(2):
    code, contact = request("/rest/v1/rpc/registration_mark_noor", {
        "_id": NOOR, "_expected": noor["updated_at"], "_class": noor["grade"], "_reference": noor["noor_reference"],
    }, "POST")
    assert code == 200 and contact == noor["contact_id"]
code, rows = request("/rest/v1/communication_contacts?id=eq." + contact)
assert code == 200 and len(rows) == 1
print("Repeated Noor confirmation preserves exactly one linked contact")

code, result = request("/rest/v1/student_registrations?id=eq." + READY, authenticated=False)
assert code >= 400 or result == []
print("Anonymous caller cannot read private registration")


async def browser_check():
    expect.set_options(timeout=15000)
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        context = await signed_in_context(browser, viewport={"width": 1280, "height": 1800})
        page = await context.new_page()
        try:
            await page.goto("http://localhost:8080/users/registration?year=" + ready["academic_year"], wait_until="domcontentloaded")
            row = page.get_by_role("button").filter(has=page.get_by_role("heading", name=ready["student_name"], exact=True))
            await row.click()
            await expect(page.get_by_role("dialog").get_by_role("button", name="تأكيد سُجّل في نور", exact=True)).to_be_visible()
            print("Ready file survives reopening and allows Noor confirmation")
        except Exception:
            print(await page.locator("body").aria_snapshot())
            raise
        finally:
            await browser.close()


asyncio.run(browser_check())