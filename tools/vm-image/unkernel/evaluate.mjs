import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";

const [url, browserName = "chromium"] = process.argv.slice(2);
if (!url) throw new Error("Usage: node evaluate.mjs LECTURE_URL");
const browserType = { chromium, firefox, webkit }[browserName];
if (!browserType) throw new Error("Unknown browser: " + browserName);
const browser = await browserType.launch();
console.log(JSON.stringify({ browser: browserName, version: browser.version() }));
try {
    const offline = url.startsWith("file:");
    const page = await browser.newPage({ offline: offline && browserName !== "webkit" });
    if (offline) await page.route(/^https?:\/\//, route => route.abort());
    const failure = [];
    page.on("pageerror", err => failure.push(err.message));
    const candidateBase = process.env.COURSE_UNKERNEL_BASE;
    let transferred = 0;
    if (candidateBase?.startsWith("https://")) {
        const requests = new Set();
        const session = await page.context().newCDPSession(page);
        session.on("Network.requestWillBeSent", ({ requestId, request }) => {
            if (request.url.startsWith(candidateBase + "/") || request.url.includes("/assets/vm/"))
                requests.add(requestId);
        });
        session.on("Network.loadingFinished", ({ requestId, encodedDataLength }) => {
            if (requests.delete(requestId)) transferred += encodedDataLength;
        });
        await session.send("Network.enable");
    }
    async function configureCandidate() {
        if (!candidateBase) return;
        const engine = page.locator(".vm-engine");
        assert.equal(await engine.inputValue(), "unkernel", "Chromium should select unkernel by default");
        await page.locator(".vm-terminal").evaluate((root, base) => {
            root.dataset.unkernelBase = base;
        }, candidateBase);
    }
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await configureCandidate();
    const started = performance.now();
    await page.click(".vm-start");
    const input = page.locator(".vm-term textarea");
    await page.waitForFunction(() => {
        const buffer = document.querySelector(".vm-terminal").vmTerminal?.buffer.active;
        const line = buffer?.getLine(buffer.baseY + buffer.cursorY)?.translateToString(true);
        const status = document.querySelector(".vm-status").textContent;
        if (status.startsWith("failed to start:")) throw new Error(status);
        return /#\s*$/.test(line || "");
    }, null, { timeout: 60_000 });
    const transcript = () => page.evaluate(() => {
        const buffer = document.querySelector(".vm-terminal").vmTerminal?.buffer.active;
        if (!buffer) return document.querySelector(".vm-status").textContent;
        return Array.from({ length: buffer.length }, (_, index) =>
            buffer.getLine(index).translateToString(true)).join("\n").slice(-2500);
    });
    const bytes = () => candidateBase?.startsWith("https://") ? transferred : page.evaluate(() => performance.getEntriesByType("resource")
        .filter(entry => entry.name.includes("/assets/vm/") || entry.name.includes("/candidate/") || entry.name.includes("/baseline/"))
        .reduce((total, entry) => total + entry.transferSize, 0));
    const log = (job, when, downloaded) => {
        console.log(JSON.stringify({ job, seconds: (performance.now() - when) / 1000, downloaded }));
    };
    let commandId = 0;
    async function run(job, command) {
        const marker = "COURSE_DONE_" + ++commandId;
        const when = performance.now();
        await input.focus();
        await page.keyboard.insertText(command + `; printf '\\nCOURSE_DONE_%s:%s\\n' ${commandId} "$?"`);
        await page.keyboard.press("Enter");
        const result = await page.waitForFunction(marker => {
            const buffer = document.querySelector(".vm-terminal").vmTerminal.buffer.active;
            const lines = Array.from({ length: buffer.length }, (_, index) =>
                buffer.getLine(index).translateToString(true)).join("\n");
            const end = lines.match(new RegExp(marker + ":(\\d+)"));
            if (end) return { status: Number(end[1]), lines };
        }, marker, { timeout: 180_000 }).catch(async error => {
            const output = await transcript().catch(() => "");
            throw new Error(job + " failed: " + error.message + "\n" + output, { cause: error });
        });
        const { status, lines } = await result.jsonValue();
        assert.equal(status, 0, lines.slice(-2500));
        log(job, when, await bytes());
        return lines;
    }

    log("shell", started, await bytes());
    await run("hello", "cd /root/hello && dune build --display quiet && dune exec ./hello.exe");
    log("first-build-from-click", started, await bytes());
    await run("morse", "cd /root/morse && dune build --display quiet && dune runtest --display quiet");
    await run("morse-edit", "sed -i 's/hello ocaml/hello again/' bin/main.ml && dune build --display quiet");
    await run("bowling-clean", "cd /root/bowling && dune clean");
    const report = await run("coverage-from-scratch",
        "dune runtest --display quiet --instrument-with bisect_ppx && bisect-ppx-report summary && bisect-ppx-report html && sync");
    assert.match(report, /Coverage: \d+\/\d+/);
    const popupPromise = page.waitForEvent("popup");
    await page.click(".vm-coverage");
    const popup = await popupPromise;
    await popup.waitForFunction(() => document.title.startsWith("coverage:"));
    await popup.close();
    await run("c-toolchain", "test -d /root/m10 && printf 'int main(void){return 0;}\\n' >/tmp/course.c && cc /tmp/course.c -o /tmp/course && /tmp/course");
    const mirageFailures = [];
    const checkMirage = async (job, command) => {
        try { return await run(job, command); }
        catch (err) { mirageFailures.push(err); return ""; }
    };
    await checkMirage("mirage-first-run", "cd /root/m12/hello && ./dist/hello");
    const mirage = await checkMirage("mirage-rebuild",
        `sed -i 's/"hello"/"bonjour"/' unikernel.ml && make build && ./dist/hello`);
    if (mirage) assert.match(mirage, /\[application\] bonjour/);
    await run("mirage-configure",
        "mirage configure -t hvt && grep -q Solo5_os.Main.run mirage/main.ml && mirage configure -t unix");
    await run("write-session-file", "touch /root/.course-vm-session-check");
    await page.reload({ waitUntil: "domcontentloaded" });
    await configureCandidate();
    await page.click(".vm-start");
    await page.waitForFunction(() => {
        const buffer = document.querySelector(".vm-terminal").vmTerminal?.buffer.active;
        return /#\s*$/.test(buffer?.getLine(buffer.baseY + buffer.cursorY)?.translateToString(true) || "");
    }, null, { timeout: 60_000 });
    await run("reset-on-reload", "test ! -e /root/.course-vm-session-check");
    assert.deepEqual(failure, []);
    if (mirageFailures.length) throw new AggregateError(mirageFailures, "Mirage runtime checks failed");
} finally {
    await browser.close();
}
