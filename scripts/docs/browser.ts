import { join } from "node:path";

const root = ".vercel/output/static";

export async function openBrowser() {
  const server = Bun.serve({
    port: 0,
    async fetch({ url }) {
      const path = join(root, decodeURIComponent(new URL(url).pathname));
      for (const file of [Bun.file(path), Bun.file(join(path, "index.html"))])
        if (await file.exists()) return new Response(file);
      return new Response(null, { status: 404 });
    },
  });
  const view = new Bun.WebView({
    backend: { type: "chrome", argv: ["--no-sandbox"] },
  });

  const run = <R, A = undefined>(fn: (arg: A) => R, arg?: A) =>
    view.evaluate(`(${fn})(${JSON.stringify(arg)})`) as Promise<Awaited<R>>;

  return {
    view,
    run,
    async open(path: string, width = 1280) {
      // Otherwise a new hash on the same page wouldn't load it again.
      await view.navigate("about:blank");
      await view.resize(width, 900);
      await view.navigate(new URL(`/docs/${path}`, server.url).href);
    },
    count: (selector: string, count: number) =>
      run(
        async ({ selector, count }) => {
          while (document.querySelectorAll(selector).length !== count)
            await new Promise(requestAnimationFrame);
        },
        { selector, count },
      ),
    async [Symbol.asyncDispose]() {
      view.close();
      await server.stop(true);
    },
  };
}
