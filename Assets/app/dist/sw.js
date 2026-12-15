const C = "shell-b8dd2b340b84", ASSETS = ["assets/BatchTool-BzKYnKVW.js","assets/BatchTool-legacy-BWHxOIlT.js","assets/BrowserSkeleton-CyHrVquJ.css","assets/BrowserSkeleton-Cz3w0z_A.js","assets/BrowserSkeleton-legacy-DhBoSQTb.js","assets/ComfyTool-Bmku3by6.css","assets/ComfyTool-fIgSf6zl.js","assets/ComfyTool-legacy-DoshRX5M.js","assets/Grid-OMsziKJh.js","assets/Grid-legacy-CSr9_8CZ.js","assets/GridTool-B3CGRPOx.js","assets/GridTool-C2t0AqaE.css","assets/GridTool-legacy-CuZFJK17.js","assets/HistoryPage-CIDCFaFj.js","assets/HistoryPage-JOCvCvOw.css","assets/HistoryPage-legacy-C2T1Tk2c.js","assets/ImageCompare-Dt_u_g0T.css","assets/ImageCompare-DyXysquy.js","assets/ImageCompare-legacy-DQnrvmwF.js","assets/ImageEditor-BRJZE1zS.css","assets/ImageEditor-legacy-Cx9mJ1f5.js","assets/ImageEditor-uqb5SFou.js","assets/ModelInfoDialog-CWSSsvF0.js","assets/ModelInfoDialog-legacy-CvhRiupJ.js","assets/ModelInfoModal-CduCzBYg.css","assets/ModelInfoModal-legacy-BRWzk3wO.js","assets/ModelInfoModal-p5LrWEDg.js","assets/ModelsPage-D2OvzAs9.js","assets/ModelsPage-RUhvkx5U.css","assets/ModelsPage-legacy-DjpYkPP3.js","assets/PresetsPage-BMtJjFHL.js","assets/PresetsPage-Ce8yODrE.css","assets/PresetsPage-legacy-CRW7ymoa.js","assets/ProgressPair-B3wOSX0I.js","assets/ProgressPair-legacy-B9f4UW2q.js","assets/RegionModal-CX1tvNFX.js","assets/RegionModal-LdlR1j-z.css","assets/RegionModal-legacy-uhMRZboS.js","assets/Section-C_MSKDkT.js","assets/Section-legacy-Be_QoKEG.js","assets/SegmentModal-Bz3DsHGm.js","assets/SegmentModal-legacy-Nn1-9dHI.js","assets/SegmentModal-tsdFEX1n.css","assets/SegmentedControl-C5gDAYnr.js","assets/SegmentedControl-legacy-BgMHEA3Z.js","assets/ServerPage-7nhqmNDt.css","assets/ServerPage-BZnfqIWL.js","assets/ServerPage-legacy-BPqEOCRx.js","assets/SettingsPage-C9k4DGC0.css","assets/SettingsPage-Cfr8sjVz.js","assets/SettingsPage-legacy-DWGxX9zF.js","assets/SettingsTree-B9vITWCD.js","assets/SettingsTree-J74Dnxhm.css","assets/SettingsTree-legacy-C_Thswvm.js","assets/SimplePage-CofYA41T.js","assets/SimplePage-legacy-hshBCoKq.js","assets/SimplePage-lsBAvlst.css","assets/Stats-legacy-CgSIxE57.js","assets/Stats-u7mTzxEQ.js","assets/UtilitiesPage-DdfRm4xZ.js","assets/UtilitiesPage-ctRRiOhb.css","assets/UtilitiesPage-legacy-Dd9phuAo.js","assets/VirtualGrid-BclU4Snv.js","assets/VirtualGrid-legacy-Cl6d0Vkz.js","assets/adwaita-Btw1E1Fm.css","assets/adwaita-legacy-BTBQMHWc.js","assets/adwaita-light-DHZNUrns.css","assets/adwaita-light-legacy-B2c7e7ko.js","assets/arrow-left-right-Dq7bBqC_.js","assets/arrow-left-right-legacy-WT1NwGt9.js","assets/autumn-CxwCrfcU.css","assets/autumn-legacy-B-v_ANQs.js","assets/browserFormat-C2QhdiSJ.js","assets/browserFormat-legacy-BDTkIRcH.js","assets/catppuccin-frappe-LaPd0kQJ.css","assets/catppuccin-frappe-legacy-CmBlo1sw.js","assets/catppuccin-latte-Cli-azXZ.css","assets/catppuccin-latte-legacy-PmjU5gFL.js","assets/catppuccin-macchiato-CcywAXA5.css","assets/catppuccin-macchiato-legacy-HOwcKsPW.js","assets/catppuccin-mocha-HkpUYVz-.css","assets/catppuccin-mocha-legacy-C4XrVgxq.js","assets/civitai-Cj-VG7Zt.js","assets/civitai-legacy-DFpEA_au.js","assets/editor.svelte--gledQzs.js","assets/editor.svelte-legacy-DxXnGfAP.js","assets/gruvbox-dark-B4JFPndM.css","assets/gruvbox-dark-legacy-yhT8FmHh.js","assets/gruvbox-light-WGjO-lel.css","assets/gruvbox-light-legacy-BdmQGDeZ.js","assets/high-contrast-DRr3OSLd.css","assets/high-contrast-legacy-E8XzU9Ns.js","assets/index-C23nVwHq.js","assets/index-DhfhIg4P.css","assets/index-legacy-kc0Cgthr.js","assets/light-Cyy_2RWy.css","assets/light-legacy-CQRR3kO_.js","assets/list-checks-CrPGGD-Y.js","assets/list-checks-legacy-CnBgCZfW.js","assets/one-dark-DUjndS7S.css","assets/one-dark-legacy-D37BLupw.js","assets/oreui-DZIlo-7o.css","assets/oreui-legacy-DOurr3RU.js","assets/pencil-CealGVEk.js","assets/pencil-legacy--rGkKEmB.js","assets/polyfills-legacy-wf_PYTNr.js","assets/refresh-cw-fKbcnuzk.js","assets/refresh-cw-legacy-CeQkPokm.js","assets/rose-pine-CgK_txwe.css","assets/rose-pine-dawn-C7iR_R1x.css","assets/rose-pine-dawn-legacy-CUQzOHzw.js","assets/rose-pine-legacy-D2rpCA-y.js","assets/rose-pine-moon-B7rgaEQ4.css","assets/rose-pine-moon-legacy-BaHCUz_K.js","assets/rotate-ccw-clock-legacy-CnPE8j5d.js","assets/rotate-ccw-clock-wkNCN5iA.js","assets/sliders-horizontal-legacy-BZCl2HVD.js","assets/sliders-horizontal-sycGqNyv.js","assets/square-Cwq9mit0.js","assets/square-dashed-NOr_bUTu.js","assets/square-dashed-legacy-BPmVbLtR.js","assets/square-legacy-DSCk-VES.js","assets/text-BibRY1hW.js","assets/text-legacy-Iph0-CzC.js","assets/vapor-CLyhF96a.css","assets/vapor-legacy-Dr4ENx3j.js","assets/vgui2-DzP2kp8p.css","assets/vgui2-legacy-BUZ-yDsQ.js","icon.svg","manifest.webmanifest","pwa-192.png"], BASE = new URL("./", self.location);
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
