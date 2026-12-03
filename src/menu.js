// A menu page supplies the options shown to the player and the action for each one.
export function createMenu({ root, name, under = '', pages, act, hear = () => {} }) {
  let page = null;
  let lines = [];
  let hiding = 0;
  root.innerHTML = `<div class="col"><h1>${name}</h1><div class="under">${under}</div><div class="page"></div><div class="body"></div></div>`;
  const heading = root.querySelector('.page');
  const body = root.querySelector('.body');
  function draw() {
    if (!page || !pages[page]) return;
    const data = pages[page]();
    lines = (data.lines ?? []).filter(Boolean);
    heading.textContent = data.title ?? '';
    body.innerHTML = `${data.text ?? ''}<div class="list">${lines.map((line, index) => `<button type="button" data-i="${index}" data-do="${line.do}"${line.rules ? ` data-rules="${line.rules}"` : ''}${line.off ? ' disabled' : ''}${line.on ? ' class="on" aria-current="true"' : ''}>${line.image ? `<img src="${line.image}" alt="">` : ''}${line.text}${line.value ? `<small>${line.value}</small>` : ''}</button>`).join('')}</div>${data.after ?? ''}`;
  }
  root.addEventListener('click', e => {
    const button = e.target.closest('button[data-i]');
    const line = lines[Number(button?.dataset.i)];
    if (!line || line.off) return;
    hear(line.do === 'back' ? 'back' : 'choose', line);
    act(line, page);
  });
  return {
    get page() { return page; },
    get shown() { return page !== null; },
    show(to) {
      clearTimeout(hiding);
      const changed = page !== to;
      page = to;
      root.dataset.page = to;
      root.inert = false;
      root.hidden = false;
      root.classList.remove('gone');
      draw();
      if (changed) root.scrollTop = 0;
    },
    draw,
    hide() {
      if (page === null) return;
      page = null;
      root.inert = true;
      root.classList.add('gone');
      hiding = setTimeout(() => { root.hidden = true; }, 700);
    },
  };
}
