/** Interpolations are text unless they came from another template. */
export class Fragment {
  readonly value: string;
  constructor(value: string) {
    this.value = value;
  }
}
type Slot = string | number | boolean | undefined | null | Fragment | Slot[];

function text(slot: Slot): string {
  if (slot instanceof Fragment) return slot.value;
  if (Array.isArray(slot)) return slot.map(text).join('');
  if (slot === false || slot === undefined || slot === null) return '';
  return String(slot)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function html(parts: TemplateStringsArray, ...values: Slot[]): Fragment {
  let content = parts[0];
  for (let i = 0; i < values.length; i++) content += text(values[i]) + parts[i + 1];
  return new Fragment(content);
}

export function render(target: Element, content: Fragment) {
  target.innerHTML = content.value;
}

export function get<T extends HTMLElement = HTMLElement>(
  selector: string,
  parent: ParentNode = document,
): T {
  const element = parent.querySelector<T>(selector);
  if (!element) throw new Error(`Missing UI element ${selector}`);
  return element;
}
