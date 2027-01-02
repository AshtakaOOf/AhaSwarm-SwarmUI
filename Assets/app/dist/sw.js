const C = "shell-af36e1895d1c", ASSETS = ["assets/BatchTool-66FgESm1.js","assets/BrowserFolders-Bj24ZAYp.js","assets/BrowserFolders-DMQ7iryD.css","assets/BrowserSkeleton-BTFfW89s.js","assets/BrowserSkeleton-CyHrVquJ.css","assets/ComfyTool-Bnrs9Wdp.js","assets/ComfyTool-DI-8vb4j.css","assets/Grid-CDiaWP-Y.js","assets/GridTool-BKaSwqiJ.js","assets/GridTool-CSIOOiC0.css","assets/HistoryPage-3ipaW4jK.js","assets/HistoryPage-C1lYU9XK.css","assets/ImageCompare-B8j-v0As.css","assets/ImageCompare-NPE57S5i.js","assets/ImageEditor-BEi5zOWB.js","assets/ImageEditor-BybTYUEU.css","assets/ModelInfoDialog-DW2ySvRB.js","assets/ModelInfoModal-21sK6LQl.css","assets/ModelInfoModal-HIGmHPMn.js","assets/ModelsPage-CvhIflK8.css","assets/ModelsPage-DzG2h-7k.js","assets/PresetsPage-Ce8yODrE.css","assets/PresetsPage-Y61XHzAy.js","assets/ProgressPair-DalA4oUp.js","assets/RegionModal-27blJunx.css","assets/RegionModal-Cd8o5nos.js","assets/Section-DwvUj6n_.js","assets/SegmentModal-DtcZyPDD.js","assets/SegmentModal-tsdFEX1n.css","assets/SegmentedControl-DvDPVLM0.js","assets/ServerPage-BgKPH-e7.js","assets/ServerPage-CtXPet1l.css","assets/SettingsPage-C9k4DGC0.css","assets/SettingsPage-CKeAzGee.js","assets/SettingsTree-DhiCqY3t.js","assets/SettingsTree-J74Dnxhm.css","assets/SimplePage-96VYJFvh.css","assets/SimplePage-BcZgv_y2.js","assets/Stats-BBz-kqNG.js","assets/UtilitiesPage-BkeYDdzg.js","assets/UtilitiesPage-ctRRiOhb.css","assets/VirtualGrid-u3aWa90N.js","assets/adwaita-Btw1E1Fm.css","assets/adwaita-light-DHZNUrns.css","assets/autumn-CxwCrfcU.css","assets/browserFormat-mxS0k9ey.js","assets/catppuccin-frappe-LaPd0kQJ.css","assets/catppuccin-latte-Cli-azXZ.css","assets/catppuccin-macchiato-CcywAXA5.css","assets/catppuccin-mocha-HkpUYVz-.css","assets/civitai-CA8TPP0y.js","assets/editor.svelte-CSmHs-VZ.js","assets/gruvbox-dark-B4JFPndM.css","assets/gruvbox-light-WGjO-lel.css","assets/high-contrast-DRr3OSLd.css","assets/index-B9iCnO_C.css","assets/index-Bf8RBdrN.js","assets/light-Cyy_2RWy.css","assets/list-checks-B8mIjvkW.js","assets/one-dark-DUjndS7S.css","assets/one-light-DFZzIkEC.css","assets/oreui-xMVRvBXL.css","assets/pencil-CsgVEorD.js","assets/refresh-cw-ClF8t1bq.js","assets/rose-pine-CgK_txwe.css","assets/rose-pine-dawn-C7iR_R1x.css","assets/rose-pine-moon-B7rgaEQ4.css","assets/rotate-ccw-clock-0GujqsrD.js","assets/sliders-horizontal-Bb1dhOM5.js","assets/square-HiWU1qNA.js","assets/square-dashed-DSDZaZBs.js","assets/text-BAVDWPQE.js","assets/vapor-CLyhF96a.css","assets/vgui2-DzP2kp8p.css","assets/zoom-out-DxUoHVpV.js","icon.svg","manifest.webmanifest","pwa-192.png"], BASE = new URL("./", self.location);
self.addEventListener("message", (e) => { if (e.data === "skipWaiting" || e.data?.type === "skipWaiting") self.skipWaiting(); });
self.addEventListener("install", (e) => {
    self.skipWaiting();
    e.waitUntil(caches.open(C).then((c) => c.addAll([BASE.href, ...ASSETS.map((a) => new URL(a, BASE).href)])));
});
self.addEventListener("activate", (e) => e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("shell-") && k !== C) await caches.delete(k);
    await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
    const r = e.request, u = new URL(r.url);
    if (r.method !== "GET" || u.origin !== location.origin) return;
    const path = u.pathname, base = BASE.pathname;
    if (!path.startsWith(base)) return;
    if (r.mode === "navigate") e.respondWith(nav(r));
    else if (path.startsWith(base + "assets/")) e.respondWith(caches.match(r).then((m) => m || fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(C).then((x) => x.put(r, c)); } return res; })));
    else if (ASSETS.includes(path.slice(base.length))) e.respondWith(swr(e, r));
});
async function nav(r) {
    const index = new URL("index.html", BASE).href;
    const net = fetch(r).then((res) => {
        if (res.ok && res.type === "basic") { const c = res.clone(); caches.open(C).then((x) => { x.put(BASE.href, c.clone()); x.put(index, c); }); }
        return res;
    });
    try { return await Promise.race([net, new Promise((_, no) => setTimeout(no, 4000))]); }
    catch { return (await caches.match(r)) || (await caches.match(BASE.href)) || (await caches.match(index)) || net; }
}
async function swr(e, r) {
    const c = await caches.open(C), m = await c.match(r);
    const net = fetch(r).then((res) => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => m || Response.error());
    if (m) { e.waitUntil(net); return m; }
    return net;
}
