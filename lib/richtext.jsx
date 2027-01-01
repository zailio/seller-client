// Tiny, safe rich text: React elements only (never innerHTML).
//   **bold**  *italic*  [label](link)  blank line = new paragraph  "- " = bullet list
import { Fragment } from 'react';
import { resolveLink } from './links';

const INLINE = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]{1,120}\]\([^)\s]{1,500}\))/g;

function inline(text, keyPrefix, home) {
  const out = [];
  let last = 0;
  let i = 0;
  String(text).replace(INLINE, (match, _g, offset) => {
    if (offset > last) out.push(text.slice(last, offset));
    const key = `${keyPrefix}-${i++}`;
    if (match.startsWith('**')) out.push(<strong key={key}>{match.slice(2, -2)}</strong>);
    else if (match.startsWith('[')) {
      const [, label, href] = match.match(/^\[([^\]]+)\]\(([^)]+)\)$/) || [];
      const link = resolveLink(href, { home });
      out.push(link
        ? <a key={key} href={link.href} {...(link.newTab ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}>{label}</a>
        : <Fragment key={key}>{label}</Fragment>);
    } else out.push(<em key={key}>{match.slice(1, -1)}</em>);
    last = offset + match.length;
    return match;
  });
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function RichText({ text, className, home = '/' }) {
  const blocks = String(text || '').slice(0, 6000).split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  if (!blocks.length) return null;
  return (
    <div className={className}>
      {blocks.map((b, bi) => {
        const lines = b.split('\n');
        if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
          return <ul key={bi}>{lines.map((l, li) => <li key={li}>{inline(l.replace(/^\s*[-•]\s+/, ''), `${bi}-${li}`, home)}</li>)}</ul>;
        }
        return <p key={bi}>{lines.map((l, li) => <Fragment key={li}>{li > 0 && <br />}{inline(l, `${bi}-${li}`, home)}</Fragment>)}</p>;
      })}
    </div>
  );
}


export { plainText } from './text';
