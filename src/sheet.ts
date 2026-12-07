/** A sheet of notes laid over the picture: a title, a way across to the other sheet, and a body that scrolls. */
export interface Sheet {
  readonly dialog: HTMLDialogElement;
  open(): void;
}

export function createSheet(opts: {
  title: string;
  sub: string;
  body: string;
  /** The other sheet of notes, reached from this one's head. */
  other: { label: string; open: () => void };
  /** Called each time the sheet is opened, before it shows. */
  onOpen?: () => void;
}): Sheet {
  const dialog = document.createElement('dialog');
  dialog.className = 'sheet';
  dialog.innerHTML =
    `<header><div><h2>${opts.title}</h2><p class="label">${opts.sub}</p></div>` +
    `<button type="button" class="other label">${opts.other.label}</button>` +
    '<button type="button" class="close label" aria-label="Close">Close</button></header>' +
    `<div class="body">${opts.body}</div>`;
  document.body.append(dialog);

  dialog.querySelector('.close')!.addEventListener('click', () => dialog.close());
  dialog.querySelector('.other')!.addEventListener('click', () => {
    dialog.close();
    opts.other.open();
  });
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
