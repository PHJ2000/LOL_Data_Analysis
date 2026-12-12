const { parseArgs } = require("node:util");
const { openAsBlob } = require("node:fs");
const { writeFile } = require("node:fs/promises");
const R = require("./app/records.js")();
const S = require("./app/stats.js")();
const sample = require("./app/demo.js");
const usage = [
  "node compare.cjs [--input 경기.csv] [--league LCK] [--list]",
  "  --type split|patch|date --a Spring --b Summer",
  "  --a 2023-01-01,2023-04-30 --b 2023-05-01,2023-09-30",
  "  --role top|jng|mid|bot|sup|all --stage 0|1 --min 11 --complete --both",
  "  --table summary|matchups|leads --champion 이름 --out 표.csv",
  "입력을 생략하면 가상 예시를 읽습니다. 출력 경로가 없으면 표준 출력에 씁니다.",
].join("\n");
async function main(args) {
  const { values: v } = parseArgs({
    args,
    strict: true,
    options: Object.fromEntries([
      ...[
        "input",
        "league",
        "type",
        "a",
        "b",
        "role",
        "stage",
        "min",
        "table",
        "champion",
        "out",
      ].map((k) => [k, { type: "string" }]),
      ...["list", "complete", "both", "help"].map((k) => [
        k,
        { type: "boolean" },
      ]),
    ]),
  });
  if (v.help) {
    console.log(usage);
    return;
  }
  const data = await R.read(
    v.input ? await openAsBlob(v.input) : new Blob([sample()]),
  );
  const leagues = S.leagues(data);
  if (v.league && !leagues.includes(v.league))
    throw Error("해당 리그가 없습니다. --list로 확인하세요.");
  if (v.list) {
    const games = v.league ? S.byLeague(data, v.league) : data.games;
    console.log(
      JSON.stringify(
        {
          quality: data.quality,
          leagues,
          games: games.length,
          splits: S.distinct(games, "split"),
          patches: S.distinct(games, "patch"),
          first: games[0].day,
          last: games.at(-1).day,
        },
        null,
        2,
      ),
    );
    return;
  }
  const f = S.defaults(data, v.league);
  if (v.type) {
    if (!["date", "split", "patch"].includes(v.type))
      throw Error("비교 기준을 확인하세요.");
    f.type = v.type;
    Object.assign(f, S.pair(S.byLeague(data, f.league), v.type));
  }
  for (const k of ["a", "b"])
    if (v[k] !== undefined) f[k] = f.type === "date" ? v[k].split(",") : v[k];
  for (const k of ["stage", "role", "complete", "both"])
    if (v[k] !== undefined) f[k] = v[k];
  if (v.min !== undefined) f.min = Number(v.min);
  const result = S.analysis(data, f);
  if (!result.a.n || !result.b.n)
    throw Error("한쪽에 경기가 없습니다. 구간 또는 필터를 확인하세요.");
  const table = v.table || "summary";
  const rows = S.filtered(result);
  if (table === "summary" && !rows.length)
    throw Error("최소 선택 수 또는 포지션을 확인하세요.");
  if (table === "matchups" && !v.champion)
    throw Error("--champion을 지정하세요.");
  if (v.champion && !result.rows.some((r) => r.name === v.champion))
    throw Error("선택한 포지션에서 해당 이름을 찾지 못했습니다.");
  const text = S.csv(result, rows, v.champion, table, data.quality.synthetic);
  if (v.out) await writeFile(v.out, text, { flag: "wx" });
  else process.stdout.write(text);
  const q = data.quality;
  process.stderr.write(
    [
      f.league,
      S.label(f, "a") + " " + result.a.n + "경기",
      S.label(f, "b") + " " + result.b.n + "경기",
      "제외 " + q.omitted + "행과 " + q.invalid + "경기",
    ].join(" · ") + "\n",
  );
}
if (require.main === module)
  main(process.argv.slice(2)).catch((error) => {
    console.error(
      error.code === "EEXIST"
        ? "출력 파일이 이미 있습니다. 새 경로를 지정하세요."
        : error.message,
    );
    process.exitCode = 1;
  });
module.exports = { main };
