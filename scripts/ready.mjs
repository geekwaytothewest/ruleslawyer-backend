// Waits until every URL responds, then prints the link. Run by the ready
// services in docker-compose.yml: node ready.mjs <link> <url to wait for>...
import { setTimeout as sleep } from 'node:timers/promises';

const [link, ...urls] = process.argv.slice(2);

// Any response short of a server error means it's up.
async function isUp(url) {
  try {
    const res = await fetch(url, {
      redirect: 'manual',
      // The dev server compiles the page on the first request.
      signal: AbortSignal.timeout(60_000),
    });
    await res.body?.cancel();
    return res.status < 500;
  } catch {
    return false;
  }
}

await Promise.all(
  urls.map(async (url) => {
    while (!(await isUp(url))) await sleep(1000);
  }),
);

console.log(`\n✅ Ruleslawyer is ready: ${link}\n`);
