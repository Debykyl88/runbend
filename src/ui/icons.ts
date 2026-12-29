import { html } from './html.ts';

const symbols = {
  pin: 'm14 3 7 7-2 2-2-1-5 5v4l-8-8h4l5-5-1-2 2-2ZM8 16l-5 5',
  add: 'M12 5v14M5 12h14',
  copy: 'M9 9h11v12H9zM15 5V3H4v12h1',
  close: 'm6 6 12 12M6 18 18 6',
  external: 'M8 16 19 5M8 5h11v11',
  arrow: 'M3 12h18m-7-7 7 7-7 7',
  left: 'M20 12H4m7-7-7 7 7 7',
  down: 'M6 9l6 6 6-6',
  download: 'M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5',
  reset: 'M4 4v6h6M4 10A8.3 8.3 0 1 1 5 17',
  checked: 'm4 12 5 5L20 6',
  star: 'm12 2.8 2.85 5.84 6.46.94-4.67 4.55 1.1 6.43L12 17.53l-5.74 3.03 1.1-6.43-4.67-4.55 6.46-.94Z',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5m0-9v.4',
  branch: 'M6 3a2 2 0 1 0 .01 0M18 3a2 2 0 1 0 .01 0M6 17a2 2 0 1 0 .01 0M6 7v10M18 7c0 8-12 3-12 10',
  book: 'M4 5a2 2 0 0 1 2-2h13v17H6a2 2 0 0 1-2-2V5Zm0 13a2 2 0 0 1 2-2h13M9 3v7l2-1.6 2 1.6V3',
  pulse: 'M2 12h5l3-8 4 16 3-8h5',
  link: 'm9 15 6-6M7 10l-2 2a5 5 0 0 0 7 7l2-2M10 7l2-2a5 5 0 1 1 7 7l-2 2',
  steps: 'M3 18h6v-6h6V6h6',
  time: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 6v6l4 2',
  focus: 'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  upload: 'M4 16v4h16v-4M12 15V3m-5 5 5-5 5 5',
  file: 'M6 2h8l5 5v15H5V2ZM14 2v6h5M9 12h6m-6 4h6',
  search: 'M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 1 1 15 0Zm-2 5.5 5 5',
  filter: 'M3 6h18M6 12h12m-9 6h6',
  minus: 'M5 12h14',
  fast: 'M3 5l7 7-7 7m10-14 7 7-7 7',
  chart: 'M4 20V4m0 16h16M8 7h6m-3 5h9m-12 4h7',
  target: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7Z',
};

export function icon(name: keyof typeof symbols, size = 16) {
  return html`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${symbols[name]}"/></svg>`;
}

export function mark() {
  return html`<svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <g stroke="currentColor" stroke-width="4" stroke-linecap="square" stroke-linejoin="round">
      <path d="M3 7h15l4 4-4 4H9"/><path d="M4 15h.1M3 23h10l4-4M23 18l5 5"/>
    </g></svg>`;
}
