import assert from "node:assert/strict";
import { chromium, firefox } from "playwright";

const [url] = process.argv.slice(2);
if (!url) throw new Error("Usage: node check-selection.mjs LECTURE_URL");
const origin = new URL(url).origin;
const vmBase = "https://fplaunchpad.org/ocaml-browser-vm/current/";
const prompt = () => {
    const buffer = document.querySelector(".vm-terminal").vmTerminal?.buffer.active;
    return /#\s*$/.test(buffer?.getLine(buffer.baseY + buffer.cursorY)?.translateToString(true) || "");
};
for (const browserType of [chromium, firefox]) {
    const browser = await browserType.launch();
    try {
        const page = await browser.newPage();
        const engine = page.locator(".vm-engine");
        const start = page.locator(".vm-start");
        const restart = page.locator(".vm-restart");
        await page.route(vmBase + "**", async route => {
            const asset = route.request().url().slice(vmBase.length);
            const local = asset.startsWith("unkernel/")
                ? "/candidate/" + asset.slice("unkernel/".length)
                : "/baseline/" + asset;
            const response = await page.request.get(origin + local);
            await route.fulfill({
                response,
                headers: { ...response.headers(), "access-control-allow-origin": "*" },
            });
        });
        await page.goto(url, { waitUntil: "domcontentloaded" });
        if (browserType === firefox) {
            assert.equal(await engine.inputValue(), "v86");
            console.log("Firefox defaults to v86");
            continue;
        }
        assert.equal(await engine.inputValue(), "unkernel");
        await start.click();
        await page.waitForFunction(prompt);
        assert(await page.locator(".vm-terminal").evaluate(root => !!root.vmKernel));

        await engine.selectOption("v86");
        page.once("dialog", dialog => dialog.dismiss());
        await restart.click();
        assert(await restart.isVisible());

        page.once("dialog", dialog => dialog.accept());
        await Promise.all([page.waitForURL("**?vmengine=v86"), restart.click()]);
        assert.equal(await engine.inputValue(), "v86");
        await start.click();
        await page.waitForFunction(prompt);
        assert(await page.locator(".vm-terminal").evaluate(root => !!root.vmEmulator));
        console.log("Chromium defaults to unkernel and can restart with v86");
    } finally {
        await browser.close();
    }
}
