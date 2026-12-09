/**
 * Làm sạch HTML mô tả CMS: bỏ div/style rác (copy từ Word).
 * Giữ định dạng Classic Editor: p, heading, list, link, img, hr, code, màu, font, size.
 */
export function sanitizeCmsHtml(input: string): string {
  let html = input ?? '';
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(/<\/?(script|style|iframe|object|embed|form|input|button)[^>]*>/gi, '');
  html = html.replace(/<\/?div\b[^>]*>/gi, '');
  html = html.replace(/<([a-z0-9]+)\b([^>]*)>/gi, (_m, tag: string, attrs: string) => {
    const t = tag.toLowerCase();
    const allowed = new Set([
      'p',
      'br',
      'ul',
      'ol',
      'li',
      'strong',
      'b',
      'em',
      'i',
      'u',
      's',
      'del',
      'strike',
      'a',
      'img',
      'h2',
      'h3',
      'h4',
      'blockquote',
      'hr',
      'code',
      'mark',
      'span',
      'table',
      'thead',
      'tbody',
      'tfoot',
      'tr',
      'th',
      'td',
      'caption',
      'colgroup',
      'col',
    ]);
    if (!allowed.has(t)) return '';
    if (t === 'br') return '<br>';
    if (t === 'hr') return '<hr>';
    const isSafeUrl = (rawUrl: string): boolean => {
      const normalized = rawUrl
        .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
        .replace(/&#(\d+);?/g, (_, dec: string) => String.fromCharCode(Number(dec)))
        .replace(/[\u0000-\u001f\u007f\s]+/g, '')
        .toLowerCase();
      if (!normalized) return false;
      if (normalized.startsWith('/') || normalized.startsWith('#')) return !normalized.startsWith('//');
      return (
        normalized.startsWith('https://') ||
        normalized.startsWith('http://') ||
        normalized.startsWith('mailto:') ||
        normalized.startsWith('tel:')
      );
    };
    if (t === 'img') {
      const src = /\bsrc\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
      const url = (src?.[2] || src?.[3] || src?.[4] || '').trim();
      if (!isSafeUrl(url)) return '';
      const altMatch = /\balt\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
      const alt = altMatch?.[2] || altMatch?.[3] || '';
      return `<img src="${url.replace(/"/g, '')}" alt="${alt.replace(/"/g, '')}">`;
    }
    if (t === 'a') {
      const href = /\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
      const url = (href?.[2] || href?.[3] || href?.[4] || '').trim();
      if (!isSafeUrl(url)) return '<a>';
      const isExternal =
        /^https?:\/\//i.test(url) && !/^https?:\/\/([a-z0-9-]+\.)?inlink\.vn(\/|$)/i.test(url);
      return isExternal
        ? `<a href="${url.replace(/"/g, '')}" rel="nofollow noopener noreferrer">`
        : `<a href="${url.replace(/"/g, '')}">`;
    }

    const styleMatch = /\bstyle\s*=\s*("[^"]*"|'[^']*')/i.exec(attrs);
    const styleRaw = styleMatch?.[1]?.slice(1, -1) ?? '';
    const parts: string[] = [];
    const textAlign = /text-align\s*:\s*(left|center|right|justify)/i.exec(styleRaw);
    if (textAlign && ['p', 'h2', 'h3', 'h4', 'blockquote', 'th', 'td'].includes(t)) {
      parts.push(`text-align: ${textAlign[1]!.toLowerCase()}`);
    }
    const color = /(?:^|;)\s*color\s*:\s*(#[0-9a-fA-F]{3,8}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)|[a-zA-Z]+)\s*(?:;|$)/i.exec(
      styleRaw,
    );
    if (color && (t === 'span' || t === 'mark')) {
      parts.push(`color: ${color[1]}`);
    }
    const bg = /(?:^|;)\s*background-color\s*:\s*(#[0-9a-fA-F]{3,8}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)|[a-zA-Z]+)\s*(?:;|$)/i.exec(
      styleRaw,
    );
    if (bg && t === 'mark') {
      parts.push(`background-color: ${bg[1]}`);
    }
    const fontSize = /(?:^|;)\s*font-size\s*:\s*(\d+(?:\.\d+)?(?:px|pt|em|rem))\s*(?:;|$)/i.exec(
      styleRaw,
    );
    if (fontSize && t === 'span') {
      parts.push(`font-size: ${fontSize[1]}`);
    }
    const fontFamily =
      /(?:^|;)\s*font-family\s*:\s*([^;]+)\s*(?:;|$)/i.exec(styleRaw);
    if (fontFamily && t === 'span') {
      const fam = fontFamily[1]!
        .replace(/["']/g, '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 3)
        .join(', ');
      if (fam && !/[<>{}]/.test(fam)) {
        parts.push(`font-family: ${fam}`);
      }
    }

    if (t === 'span') {
      const keep = parts.filter(
        (p) =>
          p.startsWith('color:') ||
          p.startsWith('font-size:') ||
          p.startsWith('font-family:'),
      );
      if (!keep.length) return '';
      return `<span style="${keep.join('; ')}">`;
    }
    if (t === 'th' || t === 'td') {
      const cellAttrs: string[] = [];
      const colspan = /\bcolspan\s*=\s*["']?(\d{1,2})["']?/i.exec(attrs);
      if (colspan && Number(colspan[1]) > 1 && Number(colspan[1]) <= 20) {
        cellAttrs.push(`colspan="${Number(colspan[1])}"`);
      }
      const rowspan = /\browspan\s*=\s*["']?(\d{1,2})["']?/i.exec(attrs);
      if (rowspan && Number(rowspan[1]) > 1 && Number(rowspan[1]) <= 50) {
        cellAttrs.push(`rowspan="${Number(rowspan[1])}"`);
      }
      if (t === 'th') {
        const scope = /\bscope\s*=\s*["']?(col|row|colgroup|rowgroup)["']?/i.exec(attrs);
        if (scope) cellAttrs.push(`scope="${scope[1]!.toLowerCase()}"`);
      }
      if (parts.length) cellAttrs.push(`style="${parts.join('; ')}"`);
      return cellAttrs.length ? `<${t} ${cellAttrs.join(' ')}>` : `<${t}>`;
    }

    if (parts.length) return `<${t} style="${parts.join('; ')}">`;
    return `<${t}>`;
  });
  html = html.replace(/\s{2,}/g, ' ').replace(/>\s+</g, '><').trim();
  return html;
}
