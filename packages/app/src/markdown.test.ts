import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Markdown } from './Markdown';

const html = (text: string) => renderToStaticMarkup(createElement(Markdown, { text }));

describe('Claude\'s replies', () => {
  it('draws headings, lists, bold, italic and code', () => {
    expect(html('## Why\n\nStays on *one note*.\n\n- **Move**\n- use `C`\n\n1. Listen\n2. Change')).toBe('<p><b>Why</b></p><p>Stays on <i>one note</i>.</p><ul><li><b>Move</b></li><li>use <code>C</code></li></ul><ol><li>Listen</li><li>Change</li></ol>');
  });

  it('leaves a lone star and markup as text, and copes with a reply still arriving', () => {
    expect(html('2 * 3 * 4')).toBe('<p>2 * 3 * 4</p>');
    expect(html('<img src=x>')).toBe('<p>&lt;img src=x&gt;</p>');
    expect(html('some **half')).toBe('<p>some **half</p>');
  });
});
