const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs/promises");
const { pathToFileURL } = require("node:url");
const { chromium, firefox, webkit } = require("playwright");
const engineName = process.env.ENGINE || "chromium";
const browserType = [chromium, firefox, webkit].find(
  (b) => b.name() === engineName,
);
if (!browserType) throw Error("ENGINE must be chromium, firefox or webkit");
const R = require("../app/records.js")(),
  sample = require("../app/demo.js"),
  S = require("../app/stats.js")();
let browser;
const url = pathToFileURL(
  path.resolve(
    __dirname,
    "..",
    process.env.PICKNOTE_SOURCE ? "index.html" : "dist/PickNote.html",
  ),
).href;
before(async () => {
  browser = await browserType.launch({
    channel:
      engineName === "chromium" ? process.env.PLAYWRIGHT_CHANNEL : undefined,
  });
});
after(async () => {
  await browser?.close();
});
const scenario = (name, run, width = 1376) =>
  test(name, async () => {
    const p = await browser.newPage({ viewport: { width, height: 910 } });
    p.setDefaultTimeout(9000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (req) => {
      if (/^https?:/.test(req.url())) errors.push("외부 연결");
    });
    try {
      await p.goto(url);
      await p.waitForSelector(".entry");
      await run(p);
      assert.deepEqual(errors, []);
      assert.equal(
        await p.evaluate(
          () => innerWidth >= document.documentElement.scrollWidth,
        ),
        true,
      );
    } finally {
      await p.close();
    }
  });
const download = async (p, loc) => {
  const [file] = await Promise.all([p.waitForEvent("download"), loc.click()]);
  return fs.readFile(await file.path(), "utf8");
};
const data = (value) => ({
  name: "games.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(value),
});
scenario("일반 CSV와 화면 출력 전체 표 일치", async (p) => {
  const db = await R.read(new Blob([sample()]));
  const result = S.analysis(db, S.defaults(db));
  assert.equal(
    await download(p, p.locator("#summaryCsv")),
    S.csv(result, S.filtered(result), "", "summary", true),
  );
  await p.click("#next");
  assert.match(await p.innerText("#page"), /^2 /);
  await p.click("#prev");
  await p.selectOption("#sort", "name");
  assert.equal(
    await p.locator(".entry .name strong").first().innerText(),
    S.filtered(result, "name", false)[0].name,
  );
});
scenario("역할·최소 표본·빈 검색과 복구", async (p) => {
  await p.getByRole("button", { name: "미드", exact: true }).click();
  assert.equal(await p.locator(".entry").count(), 8);
  await p.fill("#min", "900");
  assert.equal(await p.locator(".entry").count(), 0);
  await p.getByText("필터 풀기").click();
  await p.fill("#search", "Rive");
  assert.equal(await p.locator(".entry").count(), 1);
  await p.click("#both");
  await p.click("#swap");
  assert.match(await p.innerText("#detail"), /River/);
  await p.click("#complete");
  assert.match(await p.innerText("#overview"), /113/);
});
scenario("옳지 않은 파일을 다시 열어도 이전 기록 유지", async (p) => {
  await p.setInputFiles("#file", data("junk,ignored\n1,2"));
  await p.waitForSelector("#error");
  assert.match(await p.innerText("#error"), /기존 분석/);
  assert.equal(await p.inputValue("#league"), "PICK A");
  await p.setInputFiles(
    "#file",
    data(
      sample()
        .replaceAll("picknote-demo", "test")
        .replaceAll("PICK A", "PLAYER"),
    ),
  );
  await p.waitForFunction(
    () => document.querySelector("#source").textContent === "내 CSV",
  );
  assert.equal(await p.locator("#league option").count(), 2);
  await p.click("#reset");
  await p.waitForFunction(
    () => document.querySelector("#source").textContent === "가상 예시",
  );
  assert.doesNotMatch(await p.textContent("body"), /PLAYER/);
});
scenario(
  "구간 겹침과 패치 변경",
  async (p) => {
    await p.selectOption("#a", "Summer");
    assert.match(await p.innerText("#notice"), /두 가지/);
    assert.ok(await p.locator("#content").isHidden());
    await p.selectOption("#type", "patch");
    assert.equal(await p.locator("#a option").count(), 6);
    await p.selectOption("#type", "date");
    await p.fill("#aTo", "2026-07-02");
    assert.match(await p.innerText("#notice"), /겹칩니다/);
    await p.fill("#aTo", "2026-03-31");
    assert.match(await p.innerText("#overview"), /31/);
  },
  390,
);
scenario(
  "작은 화면의 전적·상대별 CSV와 선택 제거 후 표본",
  async (p) => {
    await p.locator(".entry").first().click();
    await p.getByText("전부 보기", { exact: true }).click();
    const csv = await download(p, p.getByText("맞대결 CSV", { exact: true }));
    assert.match(csv, /상대/);
    await p.keyboard.press("Escape");
    await p.click(".omitAction");
    assert.equal(await p.locator(".leadCard").count(), 5);
    assert.match(await p.innerText("#omitted"), /제외/);
    const lead = await download(p, p.locator("#leadCsv"));
    assert.equal(lead.trim().split(/\r?\n/).length, 21);
    await p.selectOption("#omit", "");
    assert.equal(
      (await download(p, p.locator("#leadCsv"))).trim().split(/\r?\n/).length,
      11,
    );
  },
  320,
);
scenario("HTML처럼 보이는 이름을 텍스트로만 표시", async (p) => {
  const txt = sample()
    .replaceAll("Orbit", "<b>Orbit</b>")
    .replaceAll("picknote-demo", "test");
  await p.setInputFiles("#file", data(txt));
  await p.waitForFunction(
    () => document.querySelector("#source").textContent === "내 CSV",
  );
  await p.fill("#search", "Orbit");
  assert.equal(await p.locator(".name strong b").count(), 0);
  assert.match(await p.innerText("#detail"), /<b>Orbit/);
});
scenario("도움말, 자료 검사, 인쇄", async (p) => {
  await p.click("#inspect");
  assert.match(await p.innerText("#modalBody"), /480경기/);
  await p.click("#close");
  await p.click("#help");
  assert.match(
    await download(p, p.getByText("가상 경기 CSV 받기")),
    /source_kind/,
  );
  await p.keyboard.press("Escape");
  await p.emulateMedia({ media: "print" });
  await p.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  assert.match(await p.innerText("#scope"), /PICK A/);
  assert.equal(await p.locator("#upload").isVisible(), false);
  assert.equal(await p.locator("#overview").isVisible(), true);
});
scenario(
  "전송 도중 취소하고 새 파일 열기, 뒤늦게 온 데이터 무시",
  async (p) => {
    await p.evaluate(() => {
      const read = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = function () {
        const chunk = this;
        Blob.prototype.arrayBuffer = read;
        return new Promise((resolve) => {
          window.continueRead = () => resolve(read.call(chunk));
        });
      };
    });
    await p.setInputFiles("#file", data(sample().replaceAll("PICK A", "OLD")));
    await p.waitForFunction(() => !!window.continueRead);
    await p.click("#cancel");
    assert.equal(await p.inputValue("#league"), "PICK A");
    assert.equal(await p.isEnabled("#upload"), true);
    const text = sample()
      .replaceAll("PICK A", "NEW")
      .replaceAll("picknote-demo", "test");
    await p.setInputFiles("#file", data("\n".repeat(2 * 1024 * 1024) + text));
    await p.evaluate(() => window.continueRead());
    await p.waitForFunction(
      () => document.querySelector("#source").textContent === "내 CSV",
    );
    assert.equal(await p.inputValue("#league"), "NEW");
    assert.equal(await p.isVisible("#error"), false);
  },
);
scenario(
  "기기에서 원본 블록을 읽지 못해도 작업을 닫고 다시 선택 가능",
  async (p) => {
    await p.evaluate(() => {
      const read = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = () => {
        Blob.prototype.arrayBuffer = read;
        return Promise.reject(new Error("read"));
      };
    });
    await p.setInputFiles("#file", data(sample()));
    await p.waitForSelector("#error");
    assert.match(await p.innerText("#error"), /기존 분석/);
    assert.equal(await p.isVisible("#load"), false);
    assert.equal(await p.isEnabled("#upload"), true);
    assert.equal(await p.inputValue("#league"), "PICK A");
  },
);
