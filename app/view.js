"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const S = pickStats();
  const make = (name, text, cls) => {
    const n = document.createElement(name);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const icons = {
    help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.5 2.6Q12 12 12 14m0 3h.01",
    reload:
      "M20 11A8 8 0 0 0 6 6L3.5 9m0-6v6h6m-5 4a8 8 0 0 0 14 5l2-3m0 6v-6h-6",
    file: "M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6",
    printer: "M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h1",
    save: "M12 3v12m-5-5 5 5-5-5M4 16v5h16v-5M7 10l5 5 5-5",
    swap: "M4 8h16l-4-4M20 16H4l4 4",
    left: "M15 5l-7 7 7 7",
    right: "M9 5l7 7-7 7",
    close: "M6 6l12 12M6 18 18 6",
    search: "M18 10A7.5 7.5 0 1 1 3 10a7.5 7.5 0 1 1 15 0m-2 6 5 5",
  };
  function icon(key) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", icons[key]);
    svg.append(path);
    return svg;
  }
  document
    .querySelectorAll("[data-icon]")
    .forEach((n) => n.prepend(icon(n.dataset.icon)));
  function button(label, onClick, cls) {
    const n = make("button", label, cls);
    n.onclick = onClick;
    return n;
  }
  function pressed(el, active) {
    el.setAttribute("aria-pressed", String(active));
  }
  const pct = (n) => (n == null ? "—" : (n * 100).toFixed(1) + "%");
  const fmt = (n) => n.toLocaleString("ko-KR");
  const delta = (n) =>
    n == null ? "—" : (n > 0 ? "+" : "") + (n * 100).toFixed(1) + "%p";
  const ink = (n) => (n == null || n === 0 ? "mute" : n > 0 ? "rise" : "fall");
  const signed = (n) =>
    n == null ? "—" : (n > 0 ? "+" : "") + fmt(Math.round(n));
  const ci = (n) => (n ? pct(n[0]) + " ~ " + pct(n[1]) : "표본 없음");
  const nGames = (n) => fmt(n) + "경기";
  const shortName = (name) => [...name].slice(0, 2).join("").toUpperCase();
  const fill = (select, options) =>
    select.replaceChildren(...options.map((k) => new Option(k, k)));
  let db,
    f,
    result,
    selected = null,
    rows = [],
    page = 0,
    view = "changes",
    active = null;
  const size = 10;
  function alert(text) {
    $("error").hidden = false;
    $("error").textContent = text;
    $("error").scrollIntoView({ block: "nearest" });
  }
  function modal(title) {
    $("heading").textContent = title;
    $("modalBody").replaceChildren();
    if (!$("modal").open) $("modal").showModal();
    $("modal").scrollTop = 0;
    return $("modalBody");
  }
  $("close").onclick = () => $("modal").close();
  $("modal").onclose = () => $("modalBody").replaceChildren();
  function save(value, name) {
    const a = make("a");
    a.href = URL.createObjectURL(
      new Blob([value], { type: "text/csv;charset=utf-8" }),
    );
    a.download = name + ".csv";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function download(type, focus = selected) {
    if (!result) return;
    save(
      S.csv(result, rows, focus, type, db.quality.synthetic),
      "picknote-" + type,
    );
  }
  $("summaryCsv").onclick = () => download("summary");
  $("leadCsv").onclick = () => download("leads", $("omit").value);
  $("print").onclick = () => window.print();
  $("help").onclick = () => {
    const b = modal("픽노트 사용 안내");
    const sections = [
      [
        "경기 파일 열기",
        "경기마다 블루와 레드의 다섯 포지션이 있는 UTF-8 CSV를 고르세요. 드래그해서 열 수도 있습니다. 한 번에 128 MiB, 26만 행까지 읽습니다. 파일은 외부로 전송되지 않습니다.",
      ],
      [
        "필수 열",
        "gameid, league, date, position, side, result, champion이 필요합니다. 포지션은 top, jng, mid, bot, sup이고 팀 합계 행은 team입니다. 구간 비교에는 split과 patch, 단계에는 playoffs를 사용합니다.",
      ],
      [
        "구간 선택",
        "날짜가 겹치지 않는 두 구간, 서로 다른 스플릿 또는 패치를 고르세요. 기록이 부족하면 최소 선택 수를 낮추거나 완전 기록만 옵션을 끄세요.",
      ],
      [
        "선택과 금지",
        "선택률은 해당 포지션에서 선택한 경기 수를 구간 경기 수로 나눕니다. 주 포지션은 B에서 가장 많이 등장한 위치입니다. B에 없으면 A를 사용합니다. 금지율은 양 팀의 유효 금지 10개가 확인되는 경기에서 계산하며 포지션 필터를 적용하지 않습니다.",
      ],
      [
        "결과 해석",
        "구간의 승률 범위는 윌슨 95% 구간입니다. 대진과 팀 전력을 따로 보정하지 않습니다. 인쇄에는 현재 페이지와 선택한 항목이, CSV에는 필터를 통과한 전체 기록이 들어갑니다.",
      ],
      [
        "자료 보관",
        "초기화하거나 탭을 닫으면 현재 분석 자료가 사라집니다. 받은 파일은 별도로 관리하세요. 실제 대회 데이터의 사용 조건은 자료 제공처에서 확인하세요.",
      ],
    ];
    for (const [title, desc] of sections)
      b.append(make("h3", title), make("p", desc));
    b.append(
      button(
        "가상 경기 CSV 받기",
        () => save(pickSample(), "picknote-demo"),
        "primary",
      ),
    );
  };
  $("inspect").onclick = () => {
    if (!db) return;
    const q = db.quality,
      b = modal("자료 검사 결과");
    for (const [label, value] of [
      ["읽은 행", fmt(q.rows)],
      ["식별할 수 없는 행", fmt(q.omitted)],
      ["제외한 경기", fmt(q.invalid)],
      ["분석 대상", nGames(db.games.length)],
      ["부분 기록", nGames(db.games.filter((g) => g.partial).length)],
      ["금지 10개 확인", nGames(db.games.filter((g) => g.bans).length)],
      ["양쪽 골드 차이 불일치", fmt(q.badGold) + "쌍"],
    ])
      b.append(pair(label, value));
    for (const [label, n] of q.reasons) b.append(pair(label, nGames(n)));
    b.append(
      make(
        "p",
        "선수 행이 완전하고 양쪽 승패가 서로 다른 경기를 사용합니다. 팀명은 읽지 않습니다. 골드 차이는 같은 포지션에서 양쪽 수치의 합이 0일 때만 인정합니다.",
      ),
    );
  };
  function stop() {
    if (active) {
      active.worker.terminate();
      URL.revokeObjectURL(active.url);
      active = null;
    }
    $("load").hidden = true;
    $("upload").disabled = false;
    $("data").inert = false;
  }
  // Keep the original File on the page. Some WebKit file origins cannot
  // dereference it in a blob worker. A single request is outstanding at a time.
  function runWorker(parse) {
    let waiting;
    const getChunk = (start, end) =>
      new Promise((deliver) => {
        waiting = deliver;
        postMessage({ start, end });
      });
    self.onmessage = async ({ data: part }) => {
      if (waiting) {
        const deliver = waiting;
        waiting = null;
        deliver(part);
        return;
      }
      try {
        const data = await parse.readChunks(part.size, getChunk, (n) =>
          postMessage({ n }),
        );
        postMessage({ data });
      } catch (err) {
        postMessage({ message: err.message });
      }
    };
  }
  function read(file) {
    stop();
    $("load").hidden = false;
    $("progress").value = 0;
    $("error").hidden = true;
    $("upload").disabled = true;
    $("data").inert = true;
    const source =
      "(" + runWorker.toString() + ")((" + pickReader.toString() + ")());\n";
    const url = URL.createObjectURL(
      new Blob([source], { type: "text/javascript" }),
    );
    let worker;
    try {
      worker = new Worker(url);
      active = { worker, url };
      worker.onmessage = async (e) => {
        if (active?.worker !== worker) return;
        if ("start" in e.data) {
          try {
            const buffer = await file
              .slice(e.data.start, e.data.end)
              .arrayBuffer();
            if (active?.worker === worker) worker.postMessage(buffer, [buffer]);
          } catch {
            if (active?.worker === worker) {
              stop();
              alert("파일을 읽지 못했습니다. 기존 분석은 유지했습니다.");
            }
          }
          return;
        }
        if ("n" in e.data) {
          $("progress").value = e.data.n;
          return;
        }
        stop();
        if (e.data.message) {
          alert(e.data.message + " 기존 분석은 유지했습니다.");
          return;
        }
        initialize(e.data.data);
      };
      worker.onerror = () => {
        if (active?.worker === worker) {
          stop();
          alert(
            "로컬 분석 작업을 실행할 수 없습니다. 브라우저 설정을 확인하세요.",
          );
        }
      };
      worker.postMessage({ size: file.size });
    } catch {
      URL.revokeObjectURL(url);
      stop();
      alert("현재 브라우저에서 로컬 분석을 실행할 수 없습니다.");
    }
  }
  const sample = () => read(new Blob([pickSample()]));
  $("cancel").onclick = stop;
  $("reset").onclick = sample;
  $("upload").onclick = () => $("file").click();
  $("file").onchange = () => {
    const file = $("file").files[0];
    $("file").value = "";
    if (file) read(file);
  };
  window.ondragover = (e) => e.preventDefault();
  window.ondrop = (e) => {
    e.preventDefault();
    if ($("modal").open) return;
    const files = e.dataTransfer.files;
    if (files.length !== 1) {
      alert("한 번에 한 파일을 선택하세요.");
      return;
    }
    read(files[0]);
  };
  function initialize(data) {
    db = data;
    f = S.defaults(db);
    selected = null;
    page = 0;
    result = null;
    rows = [];
    view = "changes";
    $("min").removeAttribute("aria-invalid");
    $("source").textContent = db.quality.synthetic ? "가상 예시" : "내 CSV";
    $("reset").hidden = db.quality.synthetic;
    const dates = db.games[0].day + " – " + db.games.at(-1).day;
    $("meta").textContent = [
      dates,
      nGames(db.games.length),
      S.leagues(db).length + "개 리그",
    ].join(" · ");
    $("inspect").textContent =
      db.quality.omitted || db.quality.invalid ? "제외 내역" : "자료 검사";
    $("inspect").classList.toggle(
      "warn",
      !!(db.quality.omitted || db.quality.invalid),
    );
    if (db.quality.omitted || db.quality.invalid)
      alert(
        fmt(db.quality.omitted) +
          "행과 " +
          fmt(db.quality.invalid) +
          "경기를 제외했습니다. 자료 검사에서 확인하세요.",
      );
    $("data").hidden = false;
    fill($("league"), S.leagues(db));
    $("league").value = f.league;
    $("complete").checked = false;
    $("stage").value = "";
    $("both").checked = false;
    $("min").value = f.min;
    $("search").value = "";
    $("sort").value = "magnitude";
    $("detail").replaceChildren();
    $("omit").replaceChildren();
    $("leadRows").replaceChildren();
    $("board").replaceChildren();
    $("overview").replaceChildren();
    setup();
    render();
  }
  function setup() {
    const games = S.byLeague(db, f.league);
    $("type").value = f.type;
    for (const option of $("type").options)
      option.disabled =
        option.value !== "date" && S.distinct(games, option.value).length < 2;
    const dates = f.type === "date";
    $("dates").hidden = !dates;
    for (const key of ["a", "b"]) {
      const select = $(key);
      select.disabled = dates;
      fill(select, dates ? ["아래 날짜"] : S.distinct(games, f.type));
      if (dates) {
        for (const [index, suffix] of ["From", "To"].entries()) {
          const field = $(key + suffix);
          field.min = games[0].day;
          field.max = games.at(-1).day;
          field.value = f[key][index];
        }
      } else select.value = f[key];
    }
  }
  $("league").onchange = () => {
    const before = f;
    f = S.defaults(db, $("league").value);
    Object.assign(f, {
      role: before.role,
      min: before.min,
      complete: before.complete,
      both: before.both,
      stage: before.stage,
      search: before.search,
    });
    setup();
    render();
  };
  $("type").onchange = () => {
    f.type = $("type").value;
    Object.assign(f, S.pair(S.byLeague(db, f.league), f.type));
    setup();
    render();
  };
  for (const k of ["a", "b"]) {
    $(k).onchange = () => {
      f[k] = $(k).value;
      render();
    };
    for (const [i, suffix] of ["From", "To"].entries())
      $(k + suffix).onchange = (e) => {
        f[k][i] = e.target.value;
        render();
      };
  }
  $("swap").onclick = () => {
    [f.a, f.b] = [f.b, f.a];
    setup();
    render();
  };
  $("stage").onchange = () => {
    f.stage = $("stage").value;
    render();
  };
  $("complete").onchange = () => {
    f.complete = $("complete").checked;
    render();
  };
  $("both").onchange = () => {
    f.both = $("both").checked;
    refresh();
  };
  $("min").oninput = () => {
    const field = $("min");
    if (!field.value || !field.validity.valid) {
      field.setAttribute("aria-invalid", "true");
      return;
    }
    field.removeAttribute("aria-invalid");
    f.min = Number(field.value);
    refresh();
  };
  $("min").onchange = () => {
    $("min").value = f.min;
    $("min").removeAttribute("aria-invalid");
  };
  $("search").oninput = () => {
    f.search = $("search").value;
    refresh();
  };
  $("sort").onchange = refresh;
  $("changes").onclick = () => {
    view = "changes";
    showView();
  };
  $("advantages").onclick = () => {
    view = "advantages";
    showView();
  };
  $("omit").onchange = drawLeads;
  $("prev").onclick = () => turn(-1);
  $("next").onclick = () => turn(1);
  const roles = ["all", ...S.roles].map((role) => {
    const b = button(role === "all" ? "전체" : S.title(role), () => {
      f.role = role;
      render();
    });
    $("roles").append(b);
    return [role, b];
  });
  function turn(step) {
    const next = page + step;
    if (next < 0 || next * size >= rows.length) return;
    page = next;
    selected = rows[page * size].name;
    drawPage();
    $("roles").scrollIntoView({ block: "nearest" });
  }
  function render() {
    page = 0;
    $("content").hidden = false;
    $("notice").hidden = true;
    $("print").disabled = false;
    roles.forEach(([role, b]) => pressed(b, f.role === role));
    try {
      result = S.analysis(db, f);
    } catch (e) {
      result = null;
      $("content").hidden = true;
      $("notice").hidden = false;
      $("notice").textContent = e.message;
      $("print").disabled = true;
      return;
    }
    const a = result.a,
      b = result.b;
    if (!a.n || !b.n) {
      $("notice").textContent =
        "선택 범위의 " +
        (!a.n && !b.n ? "두 구간에" : !a.n ? "A에" : "B에") +
        " 경기가 없습니다. 리그, 단계 또는 완전 기록 조건을 확인하세요.";
      $("notice").hidden = false;
    }
    $("overview").replaceChildren();
    for (const key of ["a", "b"]) {
      const block = result[key];
      const card = make("article", undefined, "period " + key);
      const top = make("div", undefined, "row periodTop");
      top.append(make("span", key.toUpperCase()), make("h2", S.label(f, key)));
      const figures = make("div", undefined, "row figures");
      figures.append(
        make("b", fmt(block.n)),
        make("span", "경기"),
        make("small", "부분 기록 " + fmt(block.partial)),
      );
      card.append(top, figures);
      $("overview").append(card);
    }
    const summary = make("article", undefined, "diffCard");
    const top = make("div", undefined, "row periodTop");
    top.append(icon("swap"), make("h2", "선택된 챔피언"));
    const counts = make("div", undefined, "row figures");
    counts.append(
      make("b", fmt(result.rows.length)),
      make("span", "종"),
      make(
        "small",
        "공통 " + result.rows.filter((r) => r.a.n && r.b.n).length + "종",
      ),
    );
    summary.append(top, counts);
    $("overview").append(summary);
    refresh();
    showView();
  }
  function refresh() {
    if (!result) return;
    const order = $("sort").value;
    rows = S.filtered(
      result,
      order === "fall" ? "delta" : order,
      !["name", "fall"].includes(order),
    );
    page = 0;
    if (!rows.slice(0, size).some((r) => r.name === selected))
      selected = rows[0]?.name ?? null;
    $("summaryCsv").disabled = !rows.length;
    $("count").textContent =
      fmt(rows.length) + "종 / " + fmt(result.rows.length) + "종";
    drawPage();
  }
  function meter(value, cls) {
    const bar = make("span", undefined, "meter " + cls);
    const body = make("span");
    body.style.width = (value || 0) * 100 + "%";
    bar.append(body);
    bar.setAttribute("aria-hidden", "true");
    return bar;
  }
  function drawPage() {
    const board = $("board");
    board.replaceChildren();
    const head = make("div", undefined, "thead dataRow");
    ["챔피언", "A 선택률", "B 선택률", "변화", "B 승률"].forEach((s) =>
      head.append(make("span", s)),
    );
    board.append(head);
    if (!rows.length) {
      const empty = make("div", undefined, "empty");
      empty.append(
        make("b", "조건에 맞는 선택이 없습니다."),
        button("필터 풀기", () => {
          f.role = "all";
          f.min = 1;
          f.search = "";
          f.both = false;
          $("search").value = "";
          $("min").value = "1";
          $("both").checked = false;
          render();
        }),
      );
      board.append(empty);
    }
    for (const r of rows.slice(page * size, (page + 1) * size)) {
      const item = button(
        "",
        () => {
          selected = r.name;
          drawPage();
          const selection = $("board").querySelector("[aria-pressed=true]");
          selection?.focus({ preventScroll: true });
          if (window.matchMedia("(max-width: 930px)").matches) {
            $("detail").scrollIntoView({ block: "start" });
            $("detail").focus({ preventScroll: true });
          }
        },
        "dataRow entry",
      );
      pressed(item, r.name === selected);
      const name = make("span", undefined, "name");
      name.append(make("strong", r.name), make("small", S.title(r.role)));
      item.append(name);
      for (const key of ["a", "b"]) {
        const node = make("span", undefined, "stack");
        node.append(make("b", pct(r[key].pr)), meter(r[key].pr, key));
        item.append(node);
      }
      item.append(
        make("span", delta(r.delta), ink(r.delta)),
        make("span", pct(r.b.wr)),
      );
      board.append(item);
    }
    $("prev").disabled = page === 0;
    $("next").disabled = (page + 1) * size >= rows.length;
    $("page").textContent = rows.length
      ? page + 1 + " / " + Math.ceil(rows.length)
      : "0 / 0";
    renderDetail();
  }
  function pair(name, value, extra = "") {
    const row = make("div", undefined, "row pair");
    row.append(make("span", name), make("b", value, extra));
    return row;
  }
  function renderDetail() {
    const node = $("detail");
    node.replaceChildren();
    node.tabIndex = -1;
    const current = rows.find((row) => row.name === selected);
    if (!current) {
      node.append(
        make(
          "p",
          "왼쪽 목록에서 챔피언을 고르면 세부 전적이 표시됩니다.",
          "muted",
        ),
      );
      return;
    }
    const title = make("div", undefined, "row chosen");
    const mark = make("span", shortName(selected), "avatar");
    mark.setAttribute("aria-hidden", "true");
    const sub = make("div");
    sub.append(
      make("small", "선택 기록 · " + S.title(f.role), "muted"),
      make("h2", selected),
    );
    title.append(mark, sub);
    node.append(title);
    const statistics = make("div", undefined, "detailTable");
    function items(key, left, right) {
      const row = make("div");
      row.append(
        make("span", key),
        make("strong", left, "a"),
        make("strong", right, "b"),
      );
      statistics.append(row);
    }
    const a = current.a,
      b = current.b;
    items("지표", "A", "B");
    items("선택", a.n + "회", b.n + "회");
    items(
      "승패",
      a.w + "승 " + (a.n - a.w) + "패",
      b.w + "승 " + (b.n - b.w) + "패",
    );
    items("승률", pct(a.wr), pct(b.wr));
    items("금지율", pct(a.banrate), pct(b.banrate));
    items("15분 골드 차이", signed(a.mean), signed(b.mean));
    items("골드 표본", nGames(a.gd), nGames(b.gd));
    node.append(statistics);
    const fold = make("details");
    fold.append(make("summary", "승률 구간과 금지 표본"));
    for (const key of ["a", "b"]) {
      const label = key.toUpperCase();
      fold.append(
        pair(label + " 승률 95%", ci(current[key].ci)),
        pair(
          label + " 금지",
          result[key].drafts
            ? current[key].banned + " / " + nGames(result[key].drafts)
            : "자료 없음",
        ),
      );
    }
    node.append(fold);
    const matchups = S.matchups(result, selected);
    const header = make("div", undefined, "row matchesTitle");
    header.append(
      make("h3", "같은 포지션 맞대결"),
      button("전부 보기", () => showMatchups(matchups)),
    );
    node.append(header);
    for (const m of matchups.slice(0, 4)) {
      const row = make("div", undefined, "row opponent");
      const first = make("span");
      first.append(make("small", S.title(m.role)), make("b", m.name));
      row.append(first);
      for (const key of ["a", "b"]) {
        const rec = m[key];
        row.append(
          make(
            "span",
            key.toUpperCase() +
              " " +
              (rec.n ? rec.w + "승 " + (rec.n - rec.w) + "패" : "—"),
            key,
          ),
        );
      }
      node.append(row);
    }
    node.append(
      button(
        "이 선택을 빼고 포지션 비교",
        () => {
          view = "advantages";
          showView();
          $("advantages").scrollIntoView({ block: "start" });
        },
        "primary omitAction",
      ),
      button(
        "목록으로 돌아가기",
        () => {
          $("roles").scrollIntoView({ block: "start" });
          $("board")
            .querySelector("[aria-pressed=true]")
            ?.focus({ preventScroll: true });
        },
        "back",
      ),
    );
  }
  function showMatchups(matches) {
    const b = modal(selected + " · 단일 포지션 맞대결");
    b.append(
      make(
        "p",
        "같은 경기에서 동일한 포지션을 맡은 상대와의 승패입니다. 15분 골드 차이는 기록된 경기만 반영합니다.",
        "muted",
      ),
    );
    b.append(button("맞대결 CSV", () => download("matchups"), "primary"));
    for (const m of matches) {
      const card = make("section", undefined, "opCard");
      card.append(make("h3", S.title(m.role) + " · " + m.name));
      for (const key of ["a", "b"]) {
        const row = m[key];
        card.append(
          pair(
            key.toUpperCase() + " 승패",
            row.n
              ? row.w +
                  "승 " +
                  (row.n - row.w) +
                  "패 · " +
                  pct(S.ratio(row.w, row.n))
              : "—",
            key,
          ),
          pair(
            "15분 골드 차이",
            signed(S.ratio(row.gold, row.gd)) + " · " + nGames(row.gd),
          ),
        );
      }
      b.append(card);
    }
  }
  function printScope() {
    if (!result) return;
    const scope = [
      f.league,
      { "": "전체 단계", 0: "일반 경기", 1: "플레이오프" }[f.stage],
      f.complete ? "완전 기록만" : "부분 기록 포함",
    ];
    if (view === "changes")
      scope.push(
        S.title(f.role),
        "최소 " + f.min + "회" + (f.both ? " 양쪽 충족" : " 한쪽 충족"),
        f.search ? "검색 " + f.search : "",
        $("sort").selectedOptions[0].textContent,
        "페이지 " + $("page").textContent,
      );
    else
      scope.push(
        "15분 골드 우위",
        $("omit").value ? "제외 " + $("omit").value : "제외 없음",
      );
    $("scope").textContent = scope.filter(Boolean).join(" · ");
  }
  window.addEventListener("beforeprint", printScope);
  function showView() {
    const main = view === "changes";
    pressed($("changes"), main);
    pressed($("advantages"), !main);
    $("picks").hidden = !main;
    $("leads").hidden = main;
    if (main) return;
    const values = new Set();
    for (const block of [result.a, result.b])
      for (const game of block.games)
        for (const side of game.picks)
          for (const name of side) values.add(name);
    $("omit").replaceChildren(
      new Option("제외 안 함", ""),
      ...[...values].sort().map((n) => new Option(n, n)),
    );
    $("omit").value = selected || "";
    drawLeads();
  }
  function drawLeads() {
    const focus = $("omit").value;
    const info = [result.a, result.b].map((block) => [
      S.leads(block),
      S.leads(block, focus),
    ]);
    $("omitted").textContent = focus
      ? "A " +
        nGames(info[0][1][0].excluded) +
        " · B " +
        nGames(info[1][1][0].excluded) +
        " 제외"
      : "전체 기준";
    const root = $("leadRows");
    root.replaceChildren();
    for (let i = 0; i < 5; i++) {
      const card = make("article", undefined, "leadCard");
      card.append(make("h3", S.names[i]));
      for (const [j, key] of ["a", "b"].entries()) {
        const stat = info[j][0][i],
          after = info[j][1][i];
        const box = make("div", undefined, "leadBox " + key);
        const head = make("div", undefined, "row");
        head.append(
          make("b", key.toUpperCase()),
          make("strong", pct(stat.wr)),
          make("span", stat.w + "승 / " + nGames(stat.n)),
        );
        box.append(
          head,
          meter(stat.wr, key),
          make(
            "p",
            "동률 " +
              stat.ties +
              " · 미기록 " +
              stat.missing +
              " · 95% 구간 " +
              ci(stat.ci),
            "muted",
          ),
        );
        if (focus) {
          const change = S.diff(stat.wr, after.wr);
          const line = make("p", undefined, "row after");
          line.append(
            make("span", "제외 후 " + pct(after.wr) + " · " + nGames(after.n)),
            make("strong", delta(change), ink(change)),
          );
          box.append(line);
        }
        card.append(box);
      }
      root.append(card);
    }
  }
  sample();
})();
