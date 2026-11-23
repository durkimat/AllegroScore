import { XMLParser } from 'fast-xml-parser';

/** Minimal ordered XML tree. Pure JS so it works in browsers, Workers, Node and the server (Workers have no DOMParser). */
export interface El {
  name: string;
  attrs: Record<string, string>;
  children: El[];
  /** Concatenated direct text content, trimmed. */
  text: string;
}

type RawNode = Record<string, unknown>;

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
});

function convert(nodes: unknown[]): El[] {
  const out: El[] = [];
  for (const raw of nodes) {
    const node = raw as RawNode;
    const name = Object.keys(node).find((k) => k !== ':@');
    if (name === undefined || name === '#text' || name.startsWith('?') || name.startsWith('!')) continue;
    const attrs: Record<string, string> = {};
    const rawAttrs = node[':@'] as Record<string, string> | undefined;
    if (rawAttrs) for (const [k, v] of Object.entries(rawAttrs)) attrs[k.replace(/^@_/, '')] = String(v);
    const kids = (node[name] as unknown[]) ?? [];
    const text = kids
      .filter((k) => Object.hasOwn(k as RawNode, '#text'))
      .map((k) => String((k as RawNode)['#text']))
      .join('')
      .trim();
    out.push({ name, attrs, children: convert(kids), text });
  }
  return out;
}

export function parseXml(xml: string): El {
  const roots = convert(parser.parse(xml) as unknown[]);
  const root = roots[0];
  if (!root) throw new Error('XML document has no root element');
  return root;
}

export const child = (el: El, name: string): El | undefined => el.children.find((c) => c.name === name);
export const childrenNamed = (el: El, name: string): El[] => el.children.filter((c) => c.name === name);
export const childText = (el: El, name: string): string | undefined => child(el, name)?.text;

export function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
