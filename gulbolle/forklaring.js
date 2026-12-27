// Forklaringsvideoen. Alt med data-forklaring åpner den, både på forsiden og i Gul bolle.
{
  const here = document.currentScript.src, file = f => new URL(f, here).href;
  let box;
  const build = () => {
    const css = document.createElement('style');
    css.textContent = `
.forklaring{border:0;margin:0;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom);width:100%;height:100dvh;max-width:none;max-height:none;background:#14091F;color:#fff}
.forklaring[open]{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px}
.forklaring video{display:block;width:min(calc(100vw - 24px),calc((100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 82px)*9/16));aspect-ratio:9/16;border-radius:18px;background:#000}
.forklaring button{min-height:48px;padding:0 28px;border:0;border-radius:24px;background:#fff;color:#14091F;font:inherit;font-size:17px;font-weight:800;cursor:pointer;touch-action:manipulation}
.forklaring :focus-visible{outline:3px solid #F7C548;outline-offset:3px}
html:has(.forklaring[open]){overflow:hidden}`;
    document.head.append(css);
    box = document.createElement('dialog');
    box.className = 'forklaring'; box.setAttribute('aria-label', 'Forklaring');
    box.innerHTML = `<video controls playsinline preload="none" poster="${file('forklaring.jpg')}" src="${file('forklaring.mp4')}"></video><button type="button">Lukk</button>`;
    box.querySelector('button').onclick = () => box.close();
    box.onclick = e => { if (e.target === box) box.close() };
    box.onclose = () => box.querySelector('video').pause();
    // Forsiden og spillet lytter på sveip og taster. De skal ikke reagere mens videoen er oppe.
    for (const t of ['touchstart', 'touchmove', 'wheel', 'keydown']) box.addEventListener(t, e => e.stopPropagation(), { passive: true });
    document.body.append(box);
  };
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-forklaring]')) return;
    e.preventDefault();
    if (!box) build();
    box.showModal();
    const v = box.querySelector('video');
    v.currentTime = 0; v.play().catch(() => {}); // stopper nettleseren avspillingen, står spilleknappen der
  });
}
