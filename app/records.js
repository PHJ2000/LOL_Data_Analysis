"use strict";
// 웹 워커와 Node.js에서 동일한 검증을 사용한다. 입력 코드는 실행하지 않는다.
function pickReader() {
  const roles = ["top", "jng", "mid", "bot", "sup"];
  const needed = [
    "gameid",
    "league",
    "date",
    "position",
    "side",
    "result",
    "champion",
  ];
  const bytes = 128 * 1024 * 1024;
  function check(value, reason) {
    if (!value) throw Error(reason);
  }
  function field(value, required = false) {
    const s = value.trim().normalize("NFC");
    check(
      (!required || s.length) &&
        s.length <= 100 &&
        !/[\u0000-\u001f\u007f-\u009f\ud800-\udfff\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(
          s,
        ),
      "문자열 형식",
    );
    return s;
  }
  function date(value) {
    const day = value.trim().split(/[T ]/)[0].replaceAll("/", "-");
    check(
      /^\d{4}-\d{2}-\d{2}$/.test(day) &&
        Number.isFinite(Date.parse(day)) &&
        new Date(day).toISOString().slice(0, 10) === day,
      "경기 날짜",
    );
    return day;
  }
  function makeTable() {
    const groups = new Map(),
      invalid = new Map(),
      reasons = new Map();
    let index,
      rows = 0,
      omitted = 0,
      synthetic = false,
      hasBans = false;
    function consume(fields) {
      if (!index) {
        index = fields.map((v) =>
          v
            .trim()
            .toLowerCase()
            .replace(/^\ufeff/, ""),
        );
        check(
          index.length <= 300 && index.length === new Set(index).size,
          "중복 열이나 300개를 넘는 열이 있습니다.",
        );
        const missing = needed.filter((name) => !index.includes(name));
        check(!missing.length, "필수 열을 확인하세요 · " + missing.join(", "));
        hasBans = [1, 2, 3, 4, 5].every((n) => index.includes("ban" + n));
        const columns = new Map(index.map((name, i) => [name, i]));
        index = { length: index.length, columns };
        return;
      }
      rows++;
      check(rows <= 260000, "26만 행 이내로 파일을 나눠 주세요.");
      const get = (k) => fields[index.columns.get(k)]?.trim() || "";
      const id = get("gameid");
      if (!id || id.length > 120) {
        omitted++;
        return;
      }
      if (invalid.has(id)) return;
      try {
        check(fields.length === index.length, "열 개수");
        const side = get("side").toLowerCase();
        const role = get("position").toLowerCase();
        const group = side === "blue" ? 0 : side === "red" ? 1 : -1;
        const slot = role === "team" ? 5 : roles.indexOf(role);
        check(group >= 0 && slot >= 0, "진영 또는 포지션");
        check(["0", "1", "0.0", "1.0"].includes(get("result")), "승패 형식");
        const win = Number(get("result"));
        const league = field(get("league"), true),
          day = date(get("date")),
          patch = field(get("patch")),
          split = field(get("split"));
        const phase = get("playoffs");
        check(["", "0", "1", "0.0", "1.0"].includes(phase), "단계 형식");
        const stage = phase === "" ? "" : String(Number(phase));
        if (get("source_kind") === "picknote-demo") synthetic = true;
        let game = groups.get(id);
        if (!game) {
          check(groups.size < 35000, "경기 수 상한");
          game = {
            day,
            league,
            patch,
            split,
            stage,
            partial: false,
            rows: [0, 0],
            wins: [null, null],
            picks: [[], []],
            gold: [[], []],
            bans: [[], []],
          };
          groups.set(id, game);
        }
        check(
          day === game.day &&
            league === game.league &&
            patch === game.patch &&
            split === game.split &&
            stage === game.stage,
          "같은 경기의 분류 불일치",
        );
        if (get("datacompleteness").toLowerCase() !== "complete")
          game.partial = true;
        check(!(game.rows[group] & (1 << slot)), "중복 경기 행");
        game.rows[group] |= 1 << slot;
        check(
          game.wins[group] === null || game.wins[group] === win,
          "같은 진영의 승패 불일치",
        );
        game.wins[group] = win;
        if (slot === 5) {
          if (hasBans)
            game.bans[group] = [1, 2, 3, 4, 5]
              .map((n) => field(get("ban" + n)))
              .filter(
                (v) => v && !/^(?:null|none|nan|-|no ?ban|n\/a)$/i.test(v),
              );
        } else {
          game.picks[group][slot] = field(get("champion"), true);
          const value = get("golddiffat15");
          const length = get("gamelength");
          const validLength = !length || Number(length) >= 900;
          game.gold[group][slot] =
            validLength && /^-?\d{1,6}(?:\.\d{1,6})?$/.test(value)
              ? Number(value)
              : null;
        }
      } catch (error) {
        if (error.message === "경기 수 상한")
          throw Error("한 번에 최대 35,000경기를 읽습니다. 파일을 나누세요.");
        invalid.set(id, error.message);
        groups.delete(id);
      }
    }
    function finish() {
      check(index, "열 이름이 있는 CSV를 선택하세요.");
      const games = [];
      let badGold = 0;
      for (const [id, g] of groups) {
        const p = g.picks.flat();
        if (
          !g.rows.every((n) => (n & 31) === 31) ||
          g.wins[0] + g.wins[1] !== 1
        ) {
          invalid.set(id, "선수 10명 또는 승패 불일치");
          continue;
        }
        if (new Set(p.map((name) => name.toLowerCase())).size !== 10) {
          invalid.set(id, "중복 선택");
          continue;
        }
        const picks = new Set(p),
          bans = g.bans.flat();
        g.bans =
          bans.length === 10 &&
          new Set(bans).size === 10 &&
          !bans.some((ch) => picks.has(ch))
            ? bans
            : null;
        for (let i = 0; i < 5; i++) {
          const a = g.gold[0][i],
            b = g.gold[1][i];
          if (a === null || b === null || Math.abs(a + b) > 1e-6) {
            if (a !== null || b !== null) badGold++;
            g.gold[0][i] = null;
          }
        }
        games.push({
          day: g.day,
          league: g.league,
          patch: g.patch,
          split: g.split,
          stage: g.stage,
          partial: g.partial,
          wins: g.wins,
          picks: g.picks,
          gold: g.gold[0],
          bans: g.bans,
        });
      }
      for (const reason of invalid.values())
        reasons.set(reason, (reasons.get(reason) || 0) + 1);
      check(
        games.length,
        "분석할 수 있는 완성 경기가 없습니다. 진영별 다섯 포지션과 승패를 확인하세요.",
      );
      games.sort((a, b) => a.day.localeCompare(b.day));
      return {
        games,
        quality: {
          rows,
          omitted,
          invalid: invalid.size,
          reasons: [...reasons],
          badGold,
          synthetic,
        },
      };
    }
    return { consume, finish };
  }
  function parser() {
    // 따옴표, CRLF, 여러 줄과 블록 경계를 처리한다. 인용 부호가 깨진 파일은 거부한다.
    const table = makeTable();
    let values = [],
      value = "",
      quoted = false,
      endQuote = false,
      cr = false,
      length = 0;
    function column() {
      check(values.length < 300, "한 행의 열 수가 한도를 초과합니다.");
      values.push(value);
      value = "";
      endQuote = false;
    }
    function row() {
      if (values.length || value.trim()) {
        column();
        table.consume(values);
      }
      values = [];
      value = "";
      length = 0;
      endQuote = false;
    }
    function push(data) {
      for (let i = 0; i < data.length; i++) {
        const c = data[i];
        if (cr) {
          cr = false;
          if (c === "\n") continue;
        }
        check(
          c !== "\0" && ++length < 65536,
          "CSV 형식이나 한 줄의 길이를 확인하세요.",
        );
        if (quoted) {
          if (c === '"') {
            quoted = false;
            endQuote = true;
          } else value += c;
        } else if (c === ",") column();
        else if (c === "\r" || c === "\n") {
          row();
          cr = c === "\r";
        } else if (c === '"') {
          if (endQuote) {
            value += '"';
            endQuote = false;
            quoted = true;
          } else {
            check(!value, "CSV의 인용 부호를 확인하세요.");
            quoted = true;
          }
        } else {
          check(!endQuote, "CSV의 인용 부호 다음에 구분자가 없습니다.");
          value += c;
        }
      }
    }
    function done() {
      check(!quoted, "닫히지 않은 따옴표가 있습니다.");
      row();
      return table.finish();
    }
    return { push, done };
  }
  async function readChunks(size, getChunk, onProgress = () => {}) {
    check(
      Number.isSafeInteger(size) && size >= 0 && size <= bytes,
      "128 MiB 이내의 UTF-8 CSV를 선택하세요.",
    );
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const csv = parser(),
      chunk = 1024 * 1024;
    let pos = 0;
    try {
      while (pos < size) {
        const end = Math.min(pos + chunk, size);
        const data = await getChunk(pos, end);
        check(
          data instanceof ArrayBuffer && data.byteLength === end - pos,
          "원본 파일을 읽을 수 없습니다.",
        );
        csv.push(decoder.decode(data, { stream: true }));
        pos += data.byteLength;
        onProgress(Math.floor((pos / size) * 95));
      }
      csv.push(decoder.decode());
    } catch (e) {
      if (e instanceof TypeError)
        throw Error("UTF-8로 저장된 CSV를 선택하세요.");
      throw e;
    }
    return csv.done();
  }
  function read(file, onProgress) {
    return readChunks(
      file?.size,
      (start, end) => file.slice(start, end).arrayBuffer(),
      onProgress,
    );
  }
  return { read, readChunks, parser, roles, bytes };
}
if (typeof module !== "undefined") module.exports = pickReader;
