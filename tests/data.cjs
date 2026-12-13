const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const R = require("../app/records.js")();
const S = require("../app/stats.js")();
const sample = require("../app/demo.js");
const raw = sample();
const all = raw.trim().split(/\r?\n/);
function parse(lines = all) {
  const p = R.parser();
  p.push(lines.join("\r\n"));
  return p.done();
}
const db = parse();
const f = S.defaults(db),
  result = S.analysis(db, f);
const small = () => all.slice(0, 25);
function set(rows, i, key, value) {
  const entry = rows[i].split(",");
  entry[rows[0].split(",").indexOf(key)] = value;
  rows[i] = entry.join(",");
}
test("가상 예시의 구조와 빠진 경기 없음", () => {
  assert.equal(db.games.length, 480);
  assert.equal(db.quality.invalid, 0);
  assert.equal(db.quality.synthetic, true);
  assert.equal(result.a.n, 120);
  assert.equal(result.b.n, 120);
  assert.equal(result.a.drafts, 120);
  assert.equal(S.leagues(db).length, 2);
});
test("따옴표와 CRLF 경계에서 한 글자씩 공급", () => {
  const rows = small();
  set(rows, 1, "champion", '"Alpha, ""한글"""');
  const p = R.parser();
  for (const ch of rows.join("\r\n")) p.push(ch);
  const data = p.done();
  assert.equal(data.games[0].picks[0][0], 'Alpha, "한글"');
});
test("필수 열, 인코딩, 큰 입력과 인용 부호 검사", async () => {
  assert.throws(() => parse(["a,b", "1,2"]), /필수/);
  assert.throws(() => parse(["league,league"]), /중복/);
  assert.throws(() => parse([all[0], '"aaa']), /따옴표/);
  await assert.rejects(R.read({ size: R.bytes + 1 }), /128/);
  await assert.rejects(R.read(new Blob([new Uint8Array([255, 222])])), /UTF-8/);
});
test("행 순서와 부분 기록 플래그 처리", () => {
  const shuffled = [all[0], ...small().slice(1).reverse()];
  assert.deepEqual(parse(shuffled).games, parse(small()).games);
  const complete = S.analysis(db, { ...f, complete: true });
  assert.ok(complete.a.n < result.a.n);
  assert.equal(complete.a.partial, 0);
});
test("불일치가 있는 경기는 전체 제외", () => {
  for (const [key, value] of [
    ["result", "x"],
    ["position", "sup"],
    ["champion", ""],
    ["date", "2026-02-31"],
    ["patch", "different"],
    ["league", "domain"],
  ]) {
    const rows = small();
    set(rows, 1, key, value);
    const data = parse(rows);
    assert.equal(data.quality.invalid, 1, key);
    assert.equal(data.games.length, 1);
  }
  const rows = small();
  rows.push(rows[1]);
  rows.push(",,,,,,,,");
  const data = parse(rows);
  assert.equal(data.quality.invalid, 1);
  assert.equal(data.quality.omitted, 1);
});
test("팀 행이 없어도 선택은 포함하고 금지 기록은 미상 처리", () => {
  const data = parse(small().filter((v) => !v.includes(",team,")));
  assert.equal(data.games.length, 2);
  assert.equal(data.games[0].bans, null);
  const r = S.analysis(data, S.defaults(data));
  assert.equal(r.rows[0].b.banrate, null);
});
test("경기별 10선택·5승리, 각 역할 2선택·1승리", () => {
  for (const role of ["all", ...S.roles]) {
    const analysis = S.analysis(db, { ...f, role });
    for (const block of [analysis.a, analysis.b]) {
      assert.equal(
        [...block.picks.values()].reduce((a, r) => a + r.n, 0),
        block.n * (role === "all" ? 10 : 2),
      );
      assert.equal(
        [...block.picks.values()].reduce((a, r) => a + r.w, 0),
        block.n * (role === "all" ? 5 : 1),
      );
    }
  }
});
test("스플릿·패치·날짜 구간 및 역전", () => {
  const reverse = S.analysis(db, { ...f, a: f.b, b: f.a });
  for (const row of result.rows) {
    const other = reverse.rows.find((v) => v.name === row.name);
    assert.ok(Math.abs(other.delta + row.delta) < 1e-8);
  }
  const byPatch = S.analysis(db, { ...f, type: "patch", a: "1.01", b: "1.02" });
  assert.equal(byPatch.a.n, 40);
  const byDay = S.analysis(db, {
    ...f,
    type: "date",
    a: ["2026-03-01", "2026-03-03"],
    b: ["2026-07-01", "2026-07-04"],
  });
  assert.equal(byDay.a.n, 3);
  assert.equal(byDay.b.n, 4);
  for (const v of [
    {
      type: "date",
      a: ["2026-03-01", "2026-03-03"],
      b: ["2026-03-03", "2026-04-01"],
    },
    { a: f.b },
    { role: "other" },
    { min: 0 },
    { min: 10001 },
  ]) {
    assert.throws(() => S.analysis(db, { ...f, ...v }));
  }
});
test("등장하지 않은 챔피언의 승률과 선택률 구분", () => {
  const rows = small();
  set(rows, 1, "champion", "New Name");
  const data = parse(rows);
  const a = S.analysis(data, S.defaults(data));
  const name = a.rows.find((r) => r.name === "New Name");
  assert.equal(name.b.wr, null);
  assert.equal(name.b.pr, 0);
  assert.equal(name.change, null);
});
test("같은 포지션 상대 수의 합과 선택 횟수 대조", () => {
  for (const row of result.rows) {
    const rivals = S.matchups(result, row.name);
    for (const key of ["a", "b"]) {
      assert.equal(
        rivals.reduce((a, r) => a + r[key].n, 0),
        row[key].n,
      );
      assert.equal(
        rivals.reduce((a, r) => a + r[key].w, 0),
        row[key].w,
      );
    }
  }
});
test("15분 골드가 반대 부호가 아닐 때는 표본에서 제외, 동률 구분", () => {
  const rows = small();
  set(rows, 1, "golddiffat15", "1");
  set(rows, 7, "golddiffat15", "9");
  set(rows, 2, "golddiffat15", "0");
  set(rows, 8, "golddiffat15", "0");
  const data = parse(rows);
  assert.equal(data.quality.badGold, 1);
  const a = S.leads({ games: data.games });
  assert.equal(a[0].missing, 1);
  assert.equal(a[1].ties, 1);
  for (const row of a) assert.equal(row.n + row.ties + row.missing, 2);
});
test("선택 제거 후 같은 경기의 나머지 역할도 빠짐", () => {
  const item = result.rows[0];
  const after = S.leads(result.a, item.name);
  for (const s of after)
    assert.equal(s.n + s.missing + s.ties + item.a.n, result.a.n);
});
test("비율 구간과 표본 필터", () => {
  assert.equal(S.wilson(0, 0), null);
  assert.ok(Math.abs(S.wilson(5, 10)[0] - 0.236593) < 1e-5);
  const output = S.filtered(
    { ...result, f: { ...f, both: true, min: 30 } },
    "delta",
  );
  assert.ok(output.every((v) => v.a.n >= 30 && v.b.n >= 30));
  assert.ok(output.slice(1).every((r, i) => r.delta <= output[i].delta));
});
test("CSV 데이터 셀의 수식 기호와 따옴표", () => {
  const row = { ...result.rows[0], name: '=이름"' };
  assert.ok(S.csv(result, [row]).includes('"\u0027=이름"""'));
  assert.equal(S.csv(result, [row]).trim().split("\r\n").length, 3);
  assert.equal(
    S.csv(result, [], row.name, "leads").trim().split("\r\n").length,
    21,
  );
});
test("CLI는 기존 파일을 보존", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "picknote-"));
  try {
    const file = path.join(folder, "test.csv");
    const run = () =>
      spawnSync(process.execPath, [
        path.resolve(__dirname, "../compare.cjs"),
        "--out",
        file,
      ]);
    assert.equal(run().status, 0);
    const saved = fs.readFileSync(file);
    assert.notEqual(run().status, 0);
    assert.deepEqual(fs.readFileSync(file), saved);
  } finally {
    fs.unlinkSync(path.join(folder, "test.csv"));
    fs.rmdirSync(folder);
  }
});
test("두 블록에 걸친 한글 UTF-8, 순차 전송과 진행률", async () => {
  const rows = small();
  set(rows, 1, "champion", "한글");
  const csv = rows.join("\r\n");
  const boundary = 1024 * 1024;
  const offset =
    boundary - Buffer.byteLength(csv.slice(0, csv.indexOf("한글"))) - 1;
  const file = new Blob(["\n".repeat(offset), csv]);
  const reads = [],
    progress = [];
  const data = await R.readChunks(
    file.size,
    (a, b) => {
      reads.push([a, b]);
      return file.slice(a, b).arrayBuffer();
    },
    (n) => progress.push(n),
  );
  assert.deepEqual(reads, [
    [0, boundary],
    [boundary, file.size],
  ]);
  assert.deepEqual(progress, [94, 95]);
  assert.deepEqual(data, parse(rows));
  assert.equal(data.games[0].picks[0][0], "한글");
});
test("크기 오류나 전송 중 잘린 파일은 재시도 없이 거부", async () => {
  for (const size of [1.25, -1, R.bytes + 1, NaN]) {
    await assert.rejects(
      R.readChunks(size, () => assert.fail("읽기 금지")),
      /128/,
    );
  }
  for (const length of [0, 3, 5]) {
    await assert.rejects(
      R.readChunks(4, () => new ArrayBuffer(length)),
      /원본 파일/,
    );
  }
});
