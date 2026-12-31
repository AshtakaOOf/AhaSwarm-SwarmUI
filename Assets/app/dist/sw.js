const C = "shell-6ababcabe121", ASSETS = ["assets/BatchTool-4ea4F5R_.js","assets/BrowserFolders-CSark3E-.js","assets/BrowserFolders-DMQ7iryD.css","assets/BrowserSkeleton-CyHrVquJ.css","assets/BrowserSkeleton-Dt-rss2w.js","assets/ComfyTool-DFuCm5ZV.js","assets/ComfyTool-DI-8vb4j.css","assets/Grid-DYtvNjDZ.js","assets/GridTool-CSIOOiC0.css","assets/GridTool-Dg1F1Txr.js","assets/HistoryPage-C1lYU9XK.css","assets/HistoryPage-Ddi48aRr.js","assets/ImageCompare-B8j-v0As.css","assets/ImageCompare-GULyYmt_.js","assets/ImageEditor-Bc35uHNS.js","assets/ImageEditor-BybTYUEU.css","assets/ModelInfoDialog-BZXd-8jQ.js","assets/ModelInfoModal-D8R6sc74.css","assets/ModelInfoModal-DKYH8XzW.js","assets/ModelsPage-CkDsHkGs.css","assets/ModelsPage-gggVIGGF.js","assets/PresetsPage-Ce8yODrE.css","assets/PresetsPage-DEDb-nxR.js","assets/ProgressPair-3k2BSP8Y.js","assets/RegionModal-27blJunx.css","assets/RegionModal-tgJo1gJr.js","assets/Section-CTENSJ-w.js","assets/SegmentModal-CjL88fp0.js","assets/SegmentModal-tsdFEX1n.css","assets/SegmentedControl-CYbA5RLG.js","assets/ServerPage-CtXPet1l.css","assets/ServerPage-vIuVH2l2.js","assets/SettingsPage-C9k4DGC0.css","assets/SettingsPage-D_Ex4vvb.js","assets/SettingsTree-CewXBM-l.js","assets/SettingsTree-J74Dnxhm.css","assets/SimplePage-BdwJb9HW.css","assets/SimplePage-GJCgQ9bJ.js","assets/Stats-D3a5H6QY.js","assets/UtilitiesPage-ctRRiOhb.css","assets/UtilitiesPage-gVH2fKGK.js","assets/VirtualGrid-BTFj0JSk.js","assets/adwaita-Btw1E1Fm.css","assets/adwaita-light-DHZNUrns.css","assets/autumn-CxwCrfcU.css","assets/browserFormat-5Y0O88wV.js","assets/catppuccin-frappe-LaPd0kQJ.css","assets/catppuccin-latte-Cli-azXZ.css","assets/catppuccin-macchiato-CcywAXA5.css","assets/catppuccin-mocha-HkpUYVz-.css","assets/civitai-Bn1PhdS6.js","assets/editor.svelte-BbtmFuoa.js","assets/gruvbox-dark-B4JFPndM.css","assets/gruvbox-light-WGjO-lel.css","assets/high-contrast-DRr3OSLd.css","assets/index-aNac4etr.js","assets/index-vLRE7lgg.css","assets/light-Cyy_2RWy.css","assets/list-checks-C6SuBzfg.js","assets/one-dark-DUjndS7S.css","assets/one-light-DFZzIkEC.css","assets/oreui-xMVRvBXL.css","assets/pencil-2Y1Bk8xt.js","assets/refresh-cw-B6BNYYDt.js","assets/rose-pine-CgK_txwe.css","assets/rose-pine-dawn-C7iR_R1x.css","assets/rose-pine-moon-B7rgaEQ4.css","assets/rotate-ccw-clock-rD6fG40M.js","assets/sliders-horizontal-ICIY3J32.js","assets/square-dashed-jq1lng_K.js","assets/square-nUKFMkgG.js","assets/text-BAVDWPQE.js","assets/vapor-CLyhF96a.css","assets/vgui2-DzP2kp8p.css","assets/zoom-out-DYFu90zC.js","icon.svg","manifest.webmanifest","pwa-192.png"], BASE = new URL("./", self.location);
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
