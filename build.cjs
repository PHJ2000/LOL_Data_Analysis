const fs = require("node:fs");
const read = (path) => fs.readFileSync(path, "utf8");
const icon = fs.readFileSync("app/mark.svg").toString("base64");
const html = read("index.html")
  .replaceAll("app/mark.svg", "data:image/svg+xml;base64," + icon)
  .replace(
    /<link rel="stylesheet" href="app\/style.css"\s*\/?>/,
    () => "<style>\n" + read("app/style.css") + "\n</style>",
  )
  .replace(
    /<script src="(app\/[a-z]+\.js)"><\/script>/g,
    (_, src) => "<script>\n" + read(src) + "\n</script>",
  );
if (
  html.includes('src="app/') ||
  html.includes('href="app/') ||
  html.match(/<script>/g)?.length !== 4
)
  throw Error("독립 파일을 만들 수 없습니다.");
fs.mkdirSync("dist", { recursive: true });
fs.writeFileSync("dist/PickNote.html", html);
console.log("dist/PickNote.html", Buffer.byteLength(html), "bytes");
