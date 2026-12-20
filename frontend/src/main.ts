import '$ahakit';
import './lib/customThemes';
import './styles/app.css';
import './styles/browser.css';
import './lib/pwa.svelte';
import { mount } from 'svelte';
import App from './App.svelte';

// ios sometimes leaves the page scrolled after the on-screen keyboard closes
function resetRootScroll() {
    if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
}
document.addEventListener('focusout', () => setTimeout(resetRootScroll, 50));
window.visualViewport?.addEventListener('resize', resetRootScroll);

// ios zooms into focused text fields under 16px, but safari still allows pinch zoom with maximum-scale=1
const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
if (ios && viewport) viewport.content += ', maximum-scale=1';

const app = mount(App, { target: document.getElementById('app')! });
export default app;
