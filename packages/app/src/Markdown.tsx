// Claude answers in Markdown. Only what turns up in a chat reply is drawn (headings, lists, bold, italic, code), and as React elements,
// so nothing in a reply can add markup of its own.
import { Fragment } from 'react';

const inline = (text: string) =>
  text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\s](?:[^*\n]*[^*\s])?\*)/g).map((piece, i) => {
    if (i % 2 === 0) return <Fragment key={i}>{piece}</Fragment>;
    if (piece.startsWith('**')) return <b key={i}>{piece.slice(2, -2)}</b>;
    if (piece.startsWith('`')) return <code key={i}>{piece.slice(1, -1)}</code>;
    return <i key={i}>{piece.slice(1, -1)}</i>;
  });

type Block = { kind: 'p' | 'h' | 'ul' | 'ol'; lines: string[] };

function blocks(text: string): Block[] {
  const out: Block[] = [];
  let open: Block | undefined;
  const start = (kind: Block['kind']) => {
    if (open?.kind !== kind) out.push((open = { kind, lines: [] }));
    return open;
  };
  for (const line of text.split('\n')) {
    let m: RegExpExecArray | null;
    if (!line.trim()) open = undefined;
    else if ((m = /^#{1,6}\s+(.*)$/.exec(line))) { out.push({ kind: 'h', lines: [m[1]!] }); open = undefined; }
    else if ((m = /^\s*[-*•]\s+(.*)$/.exec(line))) start('ul').lines.push(m[1]!);
    else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) start('ol').lines.push(m[1]!);
    else if (open && (open.kind === 'ul' || open.kind === 'ol') && /^\s+/.test(line)) open.lines[open.lines.length - 1] += ` ${line.trim()}`;
    else start('p').lines.push(line);
  }
  return out;
}

export function Markdown({ text }: { text: string }) {
  return (
    <>
      {blocks(text).map((b, i) => {
        if (b.kind === 'h') return <p key={i}><b>{inline(b.lines[0]!)}</b></p>;
        if (b.kind === 'p') return <p key={i}>{inline(b.lines.join('\n'))}</p>;
        const List = b.kind;
        return <List key={i}>{b.lines.map((l, j) => <li key={j}>{inline(l)}</li>)}</List>;
      })}
    </>
  );
}
