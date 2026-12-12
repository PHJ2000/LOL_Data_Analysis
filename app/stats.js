"use strict";
function pickStats() {
  const roles = ["top", "jng", "mid", "bot", "sup"];
  const names = ["탑", "정글", "미드", "바텀", "서포터"];
  const title = (role) =>
    role === "all" ? "전체 포지션" : names[roles.indexOf(role)];
  const ratio = (n, d) => (d ? n / d : null);
  const diff = (a, b) => (a === null || b === null ? null : b - a);
  const distinct = (rows, key) =>
    Array.from(new Set(rows.map((g) => g[key]).filter(Boolean)));
  const leagues = (db) =>
    distinct(db.games, "league").sort((a, b) => a.localeCompare(b));
  const byLeague = (db, key) => db.games.filter((g) => g.league === key);
  function wilson(w, n) {
    if (!n) return null;
    const z = 1.95996398454,
      ratio = w / n,
      shift = (z * z) / n;
    const gap = z * Math.sqrt((ratio * (1 - ratio) + shift / 4) / n);
    return [
      Math.max(0, (ratio + shift / 2 - gap) / (1 + shift)),
      Math.min(1, (ratio + shift / 2 + gap) / (1 + shift)),
    ];
  }
  function defaults(db, league) {
    const keys = leagues(db);
    league =
      league || ["LCK", "PICK A"].find((k) => keys.includes(k)) || keys[0];
    const games = byLeague(db, league);
    const splits = distinct(games, "split"),
      patches = distinct(games, "patch");
    const type =
      splits.length >= 2 ? "split" : patches.length >= 2 ? "patch" : "date";
    return {
      league,
      type,
      role: "all",
      stage: "",
      complete: false,
      min: 11,
      search: "",
      both: false,
      ...pair(games, type),
    };
  }
  function pair(games, type) {
    if (!games.length) throw Error("리그를 선택하세요.");
    if (type === "date") {
      const days = distinct(games, "day");
      const n = Math.max(1, Math.floor(days.length / 2));
      return {
        a: [days[0], days[n - 1]],
        b: [days[n] || days[0], days.at(-1)],
      };
    }
    const terms = distinct(games, type);
    const last = terms.at(-1) || "";
    const second = terms.at(-2) || last;
    return { a: second, b: last };
  }
  function label(f, key) {
    return f.type === "date" ? f[key].join(" – ") : f[key];
  }
  function candidates(games, f) {
    if (
      !["date", "patch", "split"].includes(f.type) ||
      !["all", ...roles].includes(f.role) ||
      !["", "1", "0"].includes(f.stage)
    )
      throw Error("비교 조건을 확인하세요.");
    if (!Number.isInteger(f.min) || f.min < 1 || f.min > 10000)
      throw Error("최소 선택 수는 1~10,000 사이입니다.");
    if (f.type === "date") {
      for (const span of [f.a, f.b]) {
        if (
          !Array.isArray(span) ||
          span.length !== 2 ||
          span.some(
            (day) =>
              !/^\d{4}-\d\d-\d\d$/.test(day) ||
              !Number.isFinite(Date.parse(day)) ||
              new Date(day).toISOString().slice(0, 10) !== day,
          ) ||
          span[0] > span[1]
        )
          throw Error("두 구간의 시작일과 종료일을 확인하세요.");
      }
      if (f.a[1] >= f.b[0] && f.b[1] >= f.a[0])
        throw Error("기간이 겹칩니다. 각 구간의 날짜를 다르게 정해 주세요.");
    } else if (!f.a || !f.b || f.a === f.b)
      throw Error("비교할 구간을 두 가지로 선택하세요.");
    const filtered = games.filter(
      (g) =>
        g.league === f.league &&
        (!f.stage || g.stage === f.stage) &&
        (!f.complete || !g.partial),
    );
    return [f.a, f.b].map((key) =>
      filtered.filter((g) =>
        f.type === "date"
          ? g.day >= key[0] && g.day <= key[1]
          : g[f.type] === key,
      ),
    );
  }
  const empty = () => ({ n: 0, w: 0, gd: 0, gold: 0, roles: [0, 0, 0, 0, 0] });
  function plus(item, game, side, idx) {
    item.n++;
    item.w += game.wins[side];
    if (game.gold[idx] !== null) {
      item.gd++;
      item.gold += game.gold[idx] * (side === 0 ? 1 : -1);
    }
    item.roles[idx]++;
  }
  function period(games, role) {
    const picks = new Map(),
      bans = new Map();
    let drafts = 0,
      partial = 0;
    for (const g of games) {
      if (g.bans) {
        drafts++;
        for (const name of g.bans) bans.set(name, (bans.get(name) || 0) + 1);
      }
      if (g.partial) partial++;
      for (let idx = 0; idx < 5; idx++) {
        if (role !== "all" && roles[idx] !== role) continue;
        for (let side = 0; side < 2; side++) {
          const name = g.picks[side][idx];
          if (!picks.has(name)) picks.set(name, empty());
          plus(picks.get(name), g, side, idx);
        }
      }
    }
    return { games, picks, bans, n: games.length, drafts, partial };
  }
  function player(block, name) {
    const rec = block.picks.get(name) || empty();
    const banned = block.bans.get(name) || 0;
    return {
      ...rec,
      banned,
      banrate: ratio(banned, block.drafts),
      wr: ratio(rec.w, rec.n),
      pr: ratio(rec.n, block.n),
      mean: ratio(rec.gold, rec.gd),
      ci: wilson(rec.w, rec.n),
    };
  }
  function analysis(db, f) {
    const groups = candidates(db.games, f);
    const [a, b] = groups.map((records) => period(records, f.role));
    const rows = [];
    for (const name of new Set([...a.picks.keys(), ...b.picks.keys()])) {
      const x = player(a, name),
        y = player(b, name);
      const main = y.n ? y : x;
      const role = roles[main.roles.indexOf(Math.max(...main.roles))];
      rows.push({
        name,
        role,
        a: x,
        b: y,
        delta: diff(x.pr, y.pr),
        change: diff(x.wr, y.wr),
        banChange: diff(x.banrate, y.banrate),
      });
    }
    return { a, b, rows, f };
  }
  function filtered(result, sort = "magnitude", descending = true) {
    const f = result.f;
    const q = f.search?.toLowerCase().trim() || "";
    const list = result.rows.filter(
      (r) =>
        (f.both ? Math.min : Math.max)(r.a.n, r.b.n) >= f.min &&
        r.name.toLowerCase().includes(q),
    );
    const metric = (r) => {
      if (sort === "magnitude")
        return r.delta === null ? null : Math.abs(r.delta);
      if (["a", "b"].includes(sort)) return r[sort].pr;
      if (sort === "winB") return r.b.wr;
      if (sort === "winA") return r.a.wr;
      if (sort === "ban") return r.b.banrate;
      return r[sort];
    };
    return list.sort((a, b) => {
      const x = metric(a),
        y = metric(b);
      if (x == null && y != null) return 1;
      if (y == null && x != null) return -1;
      let v = 0;
      if (x != null && y != null)
        v = typeof x === "string" ? x.localeCompare(y) : x - y;
      return (
        v * (descending ? -1 : 1) ||
        b.b.n - a.b.n ||
        a.name.localeCompare(b.name)
      );
    });
  }
  function matchups(result, champion) {
    const opponents = new Map();
    for (const side of ["a", "b"]) {
      for (const g of result[side].games) {
        for (let n = 0; n < 2; n++) {
          const idx = g.picks[n].indexOf(champion);
          if (
            idx < 0 ||
            (result.f.role !== "all" && result.f.role !== roles[idx])
          )
            continue;
          const name = g.picks[1 - n][idx],
            k = JSON.stringify([idx, name]);
          if (!opponents.has(k))
            opponents.set(k, {
              name,
              role: roles[idx],
              a: empty(),
              b: empty(),
            });
          plus(opponents.get(k)[side], g, n, idx);
        }
      }
    }
    return [...opponents.values()].sort(
      (x, y) => y.b.n + y.a.n - (x.b.n + x.a.n) || x.name.localeCompare(y.name),
    );
  }
  function leads(block, omit = "") {
    const stats = roles.map((role) => ({
      role,
      n: 0,
      w: 0,
      ties: 0,
      missing: 0,
      excluded: 0,
    }));
    for (const g of block.games) {
      if (omit && g.picks.some((p) => p.includes(omit))) {
        for (const item of stats) item.excluded++;
        continue;
      }
      for (const [i, stat] of stats.entries()) {
        const delta = g.gold[i];
        if (delta === null) stat.missing++;
        else if (delta === 0) stat.ties++;
        else {
          stat.n++;
          stat.w += g.wins[delta > 0 ? 0 : 1];
        }
      }
    }
    return stats.map((s) => ({
      ...s,
      wr: ratio(s.w, s.n),
      ci: wilson(s.w, s.n),
    }));
  }
  function neutral(value) {
    if (value == null) return "";
    if (typeof value === "number") return String(Number(value.toFixed(6)));
    const s = String(value);
    return (
      '"' +
      ((/^\s*[=+@\-＝＋＠－]/u.test(s) ? "'" : "") + s).replaceAll('"', '""') +
      '"'
    );
  }
  function csv(result, rows, focus, type = "summary", synthetic = false) {
    const f = result.f;
    const headers = [
      "자료",
      "리그",
      "단계",
      "완전기록만",
      "비교기준",
      "구간",
      "조건",
      "경기수",
      "부분기록",
    ];
    const data = [];
    for (const key of ["a", "b"]) {
      const block = result[key];
      const prefix = [
        synthetic ? "가상 예시" : "사용자 CSV",
        f.league,
        { "": "전체", 0: "일반 경기", 1: "플레이오프" }[f.stage],
        Number(f.complete),
        f.type,
        key.toUpperCase(),
        label(f, key),
        block.n,
        block.partial,
      ];
      const pct = (n) => (n === null ? null : n * 100);
      if (type === "summary") {
        if (key === "a")
          headers.push(
            "선택 포지션",
            "챔피언",
            "선택수",
            "선택률(%)",
            "승리",
            "승률(%)",
            "윌슨 하한(%)",
            "윌슨 상한(%)",
            "15분 골드 차이 평균",
            "골드 표본",
            "금지",
            "금지 표본",
            "금지율(%)",
          );
        for (const r of rows) {
          const p = r[key];
          data.push([
            ...prefix,
            title(f.role),
            r.name,
            p.n,
            pct(p.pr),
            p.w,
            pct(p.wr),
            pct(p.ci?.[0] ?? null),
            pct(p.ci?.[1] ?? null),
            p.mean,
            p.gd,
            block.drafts ? p.banned : null,
            block.drafts,
            pct(p.banrate),
          ]);
        }
      } else if (type === "matchups") {
        if (key === "a")
          headers.push(
            "선택",
            "포지션",
            "상대",
            "대결",
            "승리",
            "승률(%)",
            "15분 골드 차이 평균",
            "골드 표본",
          );
        for (const r of matchups(result, focus)) {
          const p = r[key];
          data.push([
            ...prefix,
            focus,
            title(r.role),
            r.name,
            p.n,
            p.w,
            pct(ratio(p.w, p.n)),
            ratio(p.gold, p.gd),
            p.gd,
          ]);
        }
      } else if (type === "leads") {
        if (key === "a")
          headers.push(
            "제외한 선택",
            "포지션",
            "우위 경기 수",
            "우위 팀 승리",
            "우위 승률(%)",
            "동률",
            "기록 없음",
            "제외 경기",
          );
        for (const excluded of focus ? ["", focus] : [""]) {
          for (const row of leads(block, excluded))
            data.push([
              ...prefix,
              excluded,
              title(row.role),
              row.n,
              row.w,
              pct(row.wr),
              row.ties,
              row.missing,
              row.excluded,
            ]);
        }
      } else throw Error("저장할 표를 확인하세요.");
    }
    return (
      "\ufeff" +
      [headers, ...data].map((row) => row.map(neutral).join(",")).join("\r\n") +
      "\r\n"
    );
  }
  return {
    roles,
    names,
    title,
    ratio,
    diff,
    distinct,
    leagues,
    byLeague,
    wilson,
    defaults,
    pair,
    label,
    analysis,
    filtered,
    matchups,
    leads,
    csv,
  };
}
if (typeof module !== "undefined") module.exports = pickStats;
