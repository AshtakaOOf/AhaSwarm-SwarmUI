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

const app = mount(App, { target: document.getElementById('app')! });
export default app;
