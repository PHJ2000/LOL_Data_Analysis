"use strict";
function pickSample() {
  // 고유한 이름과 일정으로 자동 생성한다. 실제 대회 자료가 아니다.
  const roles = ["top", "jng", "mid", "bot", "sup"];
  const pool = [
    ["Rill", "Grove", "North", "Vest", "Cloud", "Dune", "Crag", "Flint"],
    ["Timber", "Frost", "Lynx", "Mist", "Bark", "Mica", "Ash", "Root"],
    ["Orbit", "Blaze", "Lumen", "Echo", "Soula", "Air", "Kite", "Prism"],
    ["Ray", "Pearl", "Iris", "Pixel", "Ochre", "Wing", "Rusk", "Drift"],
    ["River", "Fern", "Bloom", "Aqua", "Bell", "Ridge", "Opal", "Gale"],
  ];
  let seed = 1183;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function remove(list, index = Math.floor(random() * list.length)) {
    return list.splice(index, 1)[0];
  }
  const header = [
    "source_kind",
    "gameid",
    "league",
    "date",
    "split",
    "patch",
    "playoffs",
    "datacompleteness",
    "side",
    "result",
    "position",
    "champion",
    "golddiffat15",
    "ban1",
    "ban2",
    "ban3",
    "ban4",
    "ban5",
  ];
  const lines = [header.join(",")];
  for (const league of ["PICK A", "PICK B"]) {
    for (let i = 0; i < 240; i++) {
      const later = i >= 120,
        partial = i % 17 === 14;
      const w = random() < 0.52 ? 0 : 1;
      const day = new Date(Date.UTC(2026, later ? 6 : 2, (i % 120) + 1))
        .toISOString()
        .slice(0, 10);
      const shared = [
        "picknote-demo",
        league + "-" + i,
        league,
        day,
        later ? "Summer" : "Spring",
        "1." + String(1 + Math.floor(i / 40)).padStart(2, "0"),
        +(i % 120 >= 100),
        partial ? "partial" : "complete",
      ];
      const picks = [[], []],
        remaining = [],
        gd = [];
      for (let j = 0; j < roles.length; j++) {
        const bag = [...pool[j]];
        const leader = j === 2 ? 2 : j === 3 ? 4 : (j + 1) % 5;
        const first =
          random() < (later ? 0.38 : 0.09)
            ? leader
            : Math.floor(random() * bag.length);
        picks[0].push(remove(bag, first));
        picks[1].push(remove(bag));
        remaining.push(...bag);
        const size = Math.floor(random() * 1820);
        gd.push((random() < 0.55 + 0.035 * j ? 1 : -1) * (w ? -1 : 1) * size);
      }
      for (let side = 0; side < 2; side++) {
        const base = [...shared, side ? "Red" : "Blue", +(side === w)];
        for (const [idx, role] of roles.entries()) {
          lines.push(
            [
              ...base,
              role,
              picks[side][idx],
              partial ? "" : gd[idx] * (side ? -1 : 1),
              "",
              "",
              "",
              "",
              "",
            ].join(","),
          );
        }
        lines.push(
          [
            ...base,
            "team",
            "",
            "",
            ...Array.from({ length: 5 }, () => remove(remaining)),
          ].join(","),
        );
      }
    }
  }
  return "\ufeff" + lines.join("\r\n") + "\r\n";
}
if (typeof module !== "undefined") module.exports = pickSample;
