const C = "shell-adcbd722b727", ASSETS = ["assets/BatchTool-DDI6ZMqE.js","assets/BrowserFolders-Bw_P3GYB.js","assets/BrowserFolders-DMQ7iryD.css","assets/BrowserSkeleton-CyHrVquJ.css","assets/BrowserSkeleton-sAf1RBuF.js","assets/ComfyTool-BDv0FU-O.js","assets/ComfyTool-DI-8vb4j.css","assets/Grid-D8eEmz3l.js","assets/GridTool-BW_VDT1j.js","assets/GridTool-CSIOOiC0.css","assets/HistoryPage-C1lYU9XK.css","assets/HistoryPage-D0WG18Br.js","assets/ImageCompare-B8j-v0As.css","assets/ImageCompare-BuM14hZx.js","assets/ImageEditor-BybTYUEU.css","assets/ImageEditor-DIy69qBK.js","assets/ModelInfoDialog-CnNMZsgs.js","assets/ModelInfoModal-D8R6sc74.css","assets/ModelInfoModal-DEgaD47K.js","assets/ModelsPage-CkDsHkGs.css","assets/ModelsPage-DbnZTqmc.js","assets/PresetsPage-B8gbnaEl.js","assets/PresetsPage-Ce8yODrE.css","assets/ProgressPair-BqHgTfxw.js","assets/RegionModal-27blJunx.css","assets/RegionModal-Dz6aCqNA.js","assets/Section-CDjkdR4L.js","assets/SegmentModal-BX3ySaPB.js","assets/SegmentModal-tsdFEX1n.css","assets/SegmentedControl-BXRgrZGv.js","assets/ServerPage-CKA4pHpo.js","assets/ServerPage-CtXPet1l.css","assets/SettingsPage-C9k4DGC0.css","assets/SettingsPage-WTTZHXss.js","assets/SettingsTree-CVcU0oIt.js","assets/SettingsTree-J74Dnxhm.css","assets/SimplePage-B7MU-UyY.js","assets/SimplePage-BdwJb9HW.css","assets/Stats-B1VNn2U-.js","assets/UtilitiesPage-ctRRiOhb.css","assets/UtilitiesPage-eGB_UX-R.js","assets/VirtualGrid-BvGii1yO.js","assets/adwaita-Btw1E1Fm.css","assets/adwaita-light-DHZNUrns.css","assets/autumn-CxwCrfcU.css","assets/browserFormat-DeidWh7g.js","assets/catppuccin-frappe-LaPd0kQJ.css","assets/catppuccin-latte-Cli-azXZ.css","assets/catppuccin-macchiato-CcywAXA5.css","assets/catppuccin-mocha-HkpUYVz-.css","assets/civitai-DeFDj5qo.js","assets/editor.svelte-8z1uzeFF.js","assets/gruvbox-dark-B4JFPndM.css","assets/gruvbox-light-WGjO-lel.css","assets/high-contrast-DRr3OSLd.css","assets/index-BvY4tX9M.js","assets/index-Cm2zFLOp.css","assets/light-Cyy_2RWy.css","assets/list-checks-v4bgb9Ys.js","assets/one-dark-DUjndS7S.css","assets/one-light-DFZzIkEC.css","assets/oreui-xMVRvBXL.css","assets/pencil-DfqepfpE.js","assets/refresh-cw-D5lEVauS.js","assets/rose-pine-CgK_txwe.css","assets/rose-pine-dawn-C7iR_R1x.css","assets/rose-pine-moon-B7rgaEQ4.css","assets/rotate-ccw-clock-DuuDKOUh.js","assets/sliders-horizontal-BfLIBTf5.js","assets/square-dashed-x_QhUe5-.js","assets/square-rMZfyYd_.js","assets/text-BAVDWPQE.js","assets/vapor-CLyhF96a.css","assets/vgui2-DzP2kp8p.css","assets/zoom-out-JPDtkuOg.js","icon.svg","manifest.webmanifest","pwa-192.png"], BASE = new URL("./", self.location);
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
