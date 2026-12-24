const C = "shell-d08f6e222f35", ASSETS = ["assets/BatchTool-ClsvY0QL.js","assets/BrowserSkeleton-CyHrVquJ.css","assets/BrowserSkeleton-qOAZVYuH.js","assets/ComfyTool-8N6-o2cY.js","assets/ComfyTool-Cwp38lfH.css","assets/Grid-DfBeZTQO.js","assets/GridTool-CSIOOiC0.css","assets/GridTool-DTj9kHJ2.js","assets/HistoryPage-2i0F0cS_.js","assets/HistoryPage-BBOWp2YU.css","assets/ImageCompare-B8j-v0As.css","assets/ImageCompare-Dq6nh-Tc.js","assets/ImageEditor-BybTYUEU.css","assets/ImageEditor-DYwVyLOU.js","assets/ModelInfoDialog-qk6N5ToB.js","assets/ModelInfoModal-B-jyyfrH.css","assets/ModelInfoModal-BIS7n-sN.js","assets/ModelsPage-CjRvfGi7.js","assets/ModelsPage-CnSZNJss.css","assets/PresetsPage-Ce8yODrE.css","assets/PresetsPage-_wbfhfKP.js","assets/ProgressPair-CzkzDUYf.js","assets/RegionModal-27blJunx.css","assets/RegionModal-BK83ba7K.js","assets/Section-Ct9xKGJf.js","assets/SegmentModal-CI5DTor9.js","assets/SegmentModal-tsdFEX1n.css","assets/SegmentedControl-DSykHyIe.js","assets/ServerPage-7nhqmNDt.css","assets/ServerPage-B5IY5zDj.js","assets/SettingsPage-C9k4DGC0.css","assets/SettingsPage-CWKM43Vl.js","assets/SettingsTree-2iUkDWLX.js","assets/SettingsTree-J74Dnxhm.css","assets/SimplePage-DhIiYDGk.js","assets/SimplePage-lsBAvlst.css","assets/Stats-By-s0YbY.js","assets/UtilitiesPage-Pgjyd8kK.js","assets/UtilitiesPage-ctRRiOhb.css","assets/VirtualGrid-jrVFbUql.js","assets/adwaita-Btw1E1Fm.css","assets/adwaita-light-DHZNUrns.css","assets/autumn-CxwCrfcU.css","assets/browserFormat-WPGaA2Uu.js","assets/catppuccin-frappe-LaPd0kQJ.css","assets/catppuccin-latte-Cli-azXZ.css","assets/catppuccin-macchiato-CcywAXA5.css","assets/catppuccin-mocha-HkpUYVz-.css","assets/civitai-CzwaOAiH.js","assets/editor.svelte-CIHA4d-j.js","assets/gruvbox-dark-B4JFPndM.css","assets/gruvbox-light-WGjO-lel.css","assets/high-contrast-DRr3OSLd.css","assets/index-CFGHDsA4.js","assets/index-DgwECR40.css","assets/light-Cyy_2RWy.css","assets/list-checks-C7MpHBDa.js","assets/one-dark-DUjndS7S.css","assets/one-light-DFZzIkEC.css","assets/oreui-xMVRvBXL.css","assets/pencil-ByLNuWlq.js","assets/refresh-cw-DcBqPXbi.js","assets/rose-pine-CgK_txwe.css","assets/rose-pine-dawn-C7iR_R1x.css","assets/rose-pine-moon-B7rgaEQ4.css","assets/rotate-ccw-clock-2QEP7Lze.js","assets/sliders-horizontal-C2xTPoEr.js","assets/square-dashed-vb9LCXj8.js","assets/square-nGWIpLiB.js","assets/text-BAVDWPQE.js","assets/vapor-CLyhF96a.css","assets/vgui2-DzP2kp8p.css","assets/zoom-out-CzsmrjD7.js","icon.svg","manifest.webmanifest","pwa-192.png"], BASE = new URL("./", self.location);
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
