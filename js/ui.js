// Studio layout: top bar, gift-box rail, floating panel, pill sliders. Moves existing elements, so main.js is untouched.
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html = '') => Object.assign(document.createElement(tag), { className: cls, innerHTML: html });
document.body.classList.add('studio');

const top = el('div', 'topbar', '<strong>🎁 Gift Box Studio</strong><i></i>');
const exp = el('button', 'primary', 'Export 3MF');
const both = $('#dl-both-bambu');
exp.onclick = () => both.click();
const syncExp = () => { exp.disabled = both.disabled; };
new MutationObserver(syncExp).observe(both, { attributes: true }); syncExp();
top.append(exp);

const rail = $('.steps'), side = $('#side');
const close = el('button', 'close', '×');
close.setAttribute('aria-label', 'Close panel');
side.prepend(close);
const links = [...rail.querySelectorAll('a')];
const sections = links.map((a) => $(a.getAttribute('href')).closest('section'));
function open(i) {
  sections.forEach((s, j) => s.classList.toggle('shown', i === j));
  links.forEach((a, j) => a.classList.toggle('on', i === j));
  side.classList.toggle('closed', i < 0);
  side.scrollTop = 0;
}
links.forEach((a, i) => { a.onclick = (e) => { e.preventDefault(); open(a.classList.contains('on') ? -1 : i); }; });
close.onclick = () => open(-1);
document.body.append(top, rail);
open(0);

const card = el('div', 'filaments');
$('main').append(card);
const colours = $('#colours');
const paintCard = () => {
  card.innerHTML = '<b>Load these filaments</b><div>' + [...colours.querySelectorAll('input[type=color]')]
    .map((c, i) => `<span><i style="--c:${c.value}"></i>${i + 1}</span>`).join('') + '</div>';
};
new MutationObserver(paintCard).observe(colours, { childList: true, subtree: true });
colours.addEventListener('input', paintCard); paintCard();

// Pill sliders
const names = { scale: 'Size', fold: 'Fold', lift: 'Lid' };
const format = { scale: (v) => Math.round(v * 100) + '<small>%</small>', fold: (v) => Math.round(v * 100) + '<small>%</small>', lift: (v) => Math.round(v) + '<small>mm</small>' };
const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
function pill(input) {
  if (input.dataset.pill) return;
  input.dataset.pill = 1;
  const label = input.closest('label');
  const name = names[input.id] || label.textContent.trim().split(/\s{2,}|\n/)[0];
  const start = input.value;
  const box = el('div', 'pill'), out = el('output', ''), reset = el('button', 'reset', '↺');
  reset.type = 'button'; reset.title = `Reset ${name}`;
  input.setAttribute('aria-label', name);
  const wrap = el('div', 'pill-row');
  box.append(el('span', '', name), input, out);
  wrap.append(box, reset);
  label.replaceWith(wrap);
  const paint = () => {
    const min = +input.min || 0, max = input.max === '' ? 100 : +input.max;
    box.style.setProperty('--p', (input.value - min) / (max - min));
    out.innerHTML = format[input.id] ? format[input.id](+input.value) : (+input.value).toFixed(input.step < 1 ? 2 : 0);
  };
  // main.js also sets values from code (fold animation), so repaint then too
  Object.defineProperty(input, 'value', { get: () => native.get.call(input), set: (v) => { native.set.call(input, v); paint(); } });
  input.addEventListener('input', paint);
  reset.onclick = () => { input.value = start; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); };
  paint();
}
['scale', 'fold', 'lift'].forEach((id) => pill(document.getElementById(id)));