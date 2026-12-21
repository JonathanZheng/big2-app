// Run with Playwright on NODE_PATH and npm run dev serving the app.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const button = name => page.getByRole("button", { name, exact: true });
  await page.goto((process.env.BASE_URL ?? "http://localhost:3000") + "/play");
  await button("START").click();
  await button("HISTORY").click();
  await page.keyboard.press("s");
  await page.keyboard.press("Escape");
  await button("CLOSE").waitFor({ state: "hidden", timeout: 1500 });
  assert(await button("HISTORY").evaluate(el => el === document.activeElement));
  assert(await button("UNDO").isDisabled());
  await button("RESTART").click();
  await page.keyboard.press("Shift+Tab");
  assert(await page.getByRole("alertdialog").evaluate(el => el.contains(document.activeElement)));
  await page.keyboard.press("Tab");
  assert(await button("KEEP PLAYING").evaluate(el => el === document.activeElement));
  await page.keyboard.press("Escape");
  assert(await button("RESTART").evaluate(el => el === document.activeElement));
  await page.keyboard.press("s");
  assert(await button("UNDO").isDisabled());
  await page.locator("select").focus();
  assert(await page.locator("select").evaluate(el =>
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))));
  await button("HISTORY").click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator("dialog[open]").waitFor({ state: "detached", timeout: 2000 });
  await page.locator("[data-card]").first().focus();
  await page.keyboard.press("s");
  assert(await button("UNDO").isEnabled());
} finally {
  await browser.close();
}
