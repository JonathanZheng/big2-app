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
  for (const [width, height] of [[320, 640], [390, 844], [844, 390], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    for (const control of [page.locator("select"), button(/^SOUND /), button("RESTART"), button("EXIT"), button("PLAY"), button("PASS")]) {
      const rect = await control.boundingBox();
      assert(rect && rect.height >= 44 && rect.x >= 0 && rect.x + rect.width <= width,
        width + " " + await control.innerText() + " " + JSON.stringify(rect));
    }
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
} finally {
  await browser.close();
}
