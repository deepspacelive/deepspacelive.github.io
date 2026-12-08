/** A sheet of notes laid over the picture: a title and a body that scrolls. */
export interface Sheet {
  readonly dialog: HTMLDialogElement;
  open(): void;
}

export function createSheet(opts: {
  title: string;
  sub: string;
  body: string;
  /** Called each time the sheet is opened, before it shows. */
  onOpen?: () => void;
}): Sheet {
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet';
  dialog.innerHTML =
    `<header><div><h2>${opts.title}</h2><p class="label">${opts.sub}</p></div>` +
    '<button type="button" class="close label" aria-label="Close">Close</button></header>' +
    `<div class="body">${opts.body}</div>`;
  document.body.append(dialog);

  dialog.querySelector('.close')!.addEventListener('click', () => dialog.close());
  // A click on the dimmed surround, outside the sheet itself, closes it.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  return {
    dialog,
    open: () => {
      if (dialog.open) return;
      opts.onOpen?.();
      dialog.showModal();
      dialog.querySelector('.body')!.scrollTop = 0;
    },
  };
}

/** A list of named paragraphs, as the sheets set them: two columns of term and text. */
export const entries = (rows: [string, string][]): string => rows.map(([name, text]) => `<div><dt>${name}</dt><dd>${text}</dd></div>`).join('');

/** A raised number in the text that leads to its entry in the sheet's references. */
export const cite = (...ns: number[]): string => `<sup class="cite">${ns.map((n) => `<button type="button" data-ref="${n}" aria-label="Reference ${n}">${n}</button>`).join(' ')}</sup>`;

/** The references, numbered as `cite` counts them: who and when, title, where, link. */
export const references = (refs: [string, string, string, string][]): string =>
  '<ol class="refs">' +
  refs.map(([who, title, where, url], i) => `<li id="ref-${i + 1}" data-ref="${i + 1}">${who}. <a href="${url}" target="_blank" rel="noopener">${title}</a>${title.endsWith('?') ? '' : '.'} <i>${where}</i>.</li>`).join('') +
  '</ol>';

/** Makes a sheet's raised numbers work: each brings its reference into view and marks it for a moment. */
export function watchCites(sheet: Sheet): void {
  sheet.dialog.addEventListener('click', (e) => {
    const n = (e.target as HTMLElement).closest<HTMLElement>('.cite button')?.dataset.ref;
    // Looked up inside this sheet: two sheets number their references alike.
    const entry = n ? sheet.dialog.querySelector<HTMLElement>(`.refs [data-ref="${n}"]`) : null;
    if (!entry) return;
    entry.scrollIntoView({ block: 'center', behavior: 'smooth' });
    entry.classList.remove('found');
    void entry.offsetWidth; // restart the mark's fade
    entry.classList.add('found');
  });
}
