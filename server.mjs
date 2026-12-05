import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const types = { html: "text/html", css: "text/css", js: "text/javascript" };

export async function serve(port = 4173, host = "127.0.0.1") {
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    const route = pathname === "/" ? "/index.html" : pathname;
    if (!/^(\/index\.html|\/style\.css|\/src\/[a-z]+\/[a-z]+\.js)$/.test(route)
      || !["GET", "HEAD"].includes(request.method)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const page = await readFile(new URL("." + route, import.meta.url));
      response.writeHead(200, {
        "Content-Type": types[route.split(".").at(-1)] + "; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.end(request.method === "HEAD" ? undefined : page);
    } catch (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await serve(Number(process.env.PORT ?? 4173), process.env.HOST ?? "127.0.0.1");
  console.log("ExhibitBeam at http://127.0.0.1:" + server.address().port);
}
