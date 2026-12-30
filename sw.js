/**
 * Saves one version of the game, and serves it with or without a connection.
 * Made by stamp-game from web-game-kit. Change it there.
 */
const GAME = "same-gnome-web";
/** The hash of each file. */
const FILES = {"assets/icon-180.png":"jyJzVwYxTCZrFLBY/GqTuZwd122RDN6UqbdWVji1rNg=","assets/icon-512.png":"wTW6SvrUav4K2xZl1t7WL2e+dCt67DB4xiSx52lwQZQ=","assets/icon.svg":"Olm2hweZiC91koijsXJShSMnb2CUE1q7RoN/azo+BDo=","assets/planets-extra.webp":"8LKwlOYMqPy0k41zhHkDsdZA717N+pgqtGZ1lnOnu2c=","assets/planets.png":"pLouxyhpHspK2YuKSyNCug7vxiMaeQjJcI3R/cCjQ7o=","assets/shapes-extra.svg":"EZbx2QMepBovxbvS8DEjD9Coj3mslXvypgDR6RaC7/w=","assets/shapes.svg":"CyNvBElMBIotnGOfLJh4/xUuqR8ovls6BDB/LO9DD70=","assets/stones-extra.png":"uD/LeBmpdmaZxF/tWLCFGQCYVBwOI0LkBTq0vGQm3RI=","assets/stones.png":"Dh9SMITqQwl2SHZL6qnEVb0vbeEde+bRR0Cbm0lMGHY=","index.html":"IEj318IsJD4dslCACmXX+9E8YHA+WEpPRckEa7RZY4o=","js/controller.js":"JwE7fdfLtq+jC7zluBBnc9auHzwB52Nx54iUXBSVLqc=","js/game.js":"HIJor8W60I6rncSTLpuvyvGsuO4vAN6e8Lq42S4xnBw=","js/main.js":"7fOlD1jtq5UqTU1xbbN3lC3ynSOLnjHYCSW0r6k/tmY=","js/scores.js":"KYCHMMVI5e88UjqOYyH5auPH732loRf/KVIaq3vic6g=","js/spinner.js":"EGG/1zu2Qero8YjzkWRdkRjyoCuBdHNEw6xezPuyytE=","js/storage.js":"vDD8LyYkYZKndqu9MIr1Winc5oDgaSFQ9i48pbZ1FPM=","js/timeline.js":"xIBCTp0nOJR+Au2eGjMlXH2e4YvJmjhlq/z5FHj6ksI=","js/view.js":"Xtk6DsiuHGePxNh2/YVCkr6V+28mOUKTCXmbZ0FxOUs=","manifest.webmanifest":"SXGc8iw3Dw8BkT/ramcsNvy+eIPhSu7RnX7XBtCLTU0=","offline.js":"QuNBMdn4x9C+m5uP8Of43DFd0jXfCHc66hMKusi2Q/Q=","style.css":"XXxyuYR5NTcpCHSHrtHj9ysyrFTxqh6cIXNAMwFfjcs=","upstream/icons/hicolor_apps_16x16_gnome-samegnome.png":"fti8LNCz2z4nxPoVzuWKj4UfM96JRtCAkbNQM0l4ZeU=","upstream/icons/hicolor_apps_22x22_gnome-samegnome.png":"A/uR0L64yqMmu5LKBuzqIEFGvuaWdZ1u987P4jOYOAU=","upstream/icons/hicolor_apps_24x24_gnome-samegnome.png":"uEY0NU6igxmGRsP+LheXSiso0xECJfhd2Ck1TFfpbFA=","upstream/icons/hicolor_apps_32x32_gnome-samegnome.png":"z5s4OsJNlEbdxPFGR0q1z6hZ3CkgvfzwdxcbD6eUp/c=","upstream/icons/hicolor_apps_48x48_gnome-samegnome.png":"Nq28gDZtq4pL560E44PHzQpgmjw2RY+tejLrYfnX24g="};

const base = new URL('./', location.href);
const keyOf = (file) => `${new URL(file, base)}?hash=${encodeURIComponent(FILES[file])}`;

/** Downloads a file, unless an older version of the game has the same. The hash rejects files of another release. */
async function save(cache, file) {
  const key = keyOf(file);
  if (await cache.match(key)) return;
  const response = await fetch(new URL(file, base), { cache: 'no-cache', integrity: `sha256-${FILES[file]}` });
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  await cache.put(key, response);
}

async function saveAll() {
  const cache = await caches.open(GAME);
  const files = Object.keys(FILES);
  const work = async () => { while (files.length) await save(cache, files.pop()); };
  await Promise.all(Array.from({ length: 6 }, work));
}

async function removeOld() {
  const cache = await caches.open(GAME);
  const current = new Set(Object.keys(FILES).map(keyOf));
  await Promise.all((await cache.keys()).filter(({ url }) => !current.has(url)).map((request) => cache.delete(request)));
}

/** Returns the published file at an address, if the game has it. */
function fileAt(url) {
  if (!url.startsWith(base.href)) return undefined;
  const path = decodeURIComponent(new URL(url).pathname.slice(base.pathname.length));
  const file = path.replace(/(^|\/)$/, '$1index.html');
  return Object.hasOwn(FILES, file) ? file : undefined;
}

/** Cuts the requested part out of a file. Some browsers play music only from such parts. */
async function partOf(response, range) {
  const [, first, last] = range.match(/^bytes=(\d*)-(\d*)$/) ?? [];
  if (!first && !last) return response;
  const data = await response.blob();
  const start = first ? Number(first) : Math.max(0, data.size - Number(last));
  const end = first && last ? Math.min(Number(last), data.size - 1) : data.size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${data.size}` } });
  return new Response(data.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': response.headers.get('Content-Type') ?? '',
      'Content-Range': `bytes ${start}-${end}/${data.size}`,
      'Content-Length': end - start + 1,
    },
  });
}

async function respond(request, file) {
  const saved = await (await caches.open(GAME)).match(keyOf(file));
  if (!saved) return fetch(request);
  const range = request.headers.get('Range');
  return range ? partOf(saved, range) : saved;
}

addEventListener('install', (event) => event.waitUntil(saveAll()));
addEventListener('activate', (event) => event.waitUntil(removeOld().then(() => clients.claim())));
addEventListener('message', ({ data }) => { if (data === 'activate') skipWaiting(); });
addEventListener('fetch', (event) => {
  const file = event.request.method === 'GET' ? fileAt(event.request.url) : undefined;
  if (file) event.respondWith(respond(event.request, file));
});
