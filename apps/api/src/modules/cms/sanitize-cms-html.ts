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
      'figure',
      'figcaption',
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
    const escAttr = (val: string) =>
      val.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const parseSafeWidth = (rawStyle: string): string | null => {
      const m = /(?:^|;)\s*width\s*:\s*(\d{1,4}(?:\.\d+)?)(%|px)\s*(?:;|$)/i.exec(rawStyle);
      if (!m) return null;
      const num = Number(m[1]);
      const unit = m[2]!.toLowerCase();
      if (unit === '%' && num >= 10 && num <= 100) return `${num}%`;
      if (unit === 'px' && num >= 40 && num <= 1600) return `${num}px`;
      return null;
    };
    if (t === 'img') {
      const src = /\bsrc\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
      const url = (src?.[2] || src?.[3] || src?.[4] || '').trim();
      if (!isSafeUrl(url)) return '';
      const altMatch = /\balt\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
      const alt = altMatch?.[2] ?? altMatch?.[3] ?? '';
      const titleMatch = /\btitle\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
      const title = titleMatch?.[2] ?? titleMatch?.[3] ?? '';
      const alignMatch = /\bdata-align\s*=\s*["']?(left|center|right|full|none)["']?/i.exec(attrs);
      const styleRawImg = (/\bstyle\s*=\s*("[^"]*"|'[^']*')/i.exec(attrs)?.[1] ?? '').slice(1, -1);
      const safeWidth = parseSafeWidth(styleRawImg);
      const imgParts = [`src="${escAttr(url)}"`, `alt="${escAttr(alt)}"`];
      if (title.trim()) imgParts.push(`title="${escAttr(title.trim())}"`);
      if (alignMatch) imgParts.push(`data-align="${alignMatch[1]!.toLowerCase()}"`);
      if (safeWidth) imgParts.push(`style="width: ${safeWidth}"`);
      return `<img ${imgParts.join(' ')}>`;
    }
    if (t === 'figure') {
      const figParts: string[] = [];
      if (/\bdata-cms-image\s*=\s*["']?true["']?/i.test(attrs)) {
        figParts.push('data-cms-image="true"');
      }
      const alignMatch = /\bdata-align\s*=\s*["']?(left|center|right|full|none)["']?/i.exec(attrs);
      if (alignMatch) figParts.push(`data-align="${alignMatch[1]!.toLowerCase()}"`);
      const styleRawFig = (/\bstyle\s*=\s*("[^"]*"|'[^']*')/i.exec(attrs)?.[1] ?? '').slice(1, -1);
      const safeWidth = parseSafeWidth(styleRawFig);
      if (safeWidth) figParts.push(`style="width: ${safeWidth}"`);
      return figParts.length ? `<figure ${figParts.join(' ')}>` : '<figure>';
    }
    if (t === 'a') {
      const href = /\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
      const url = (href?.[2] || href?.[3] || href?.[4] || '').trim();
      if (!isSafeUrl(url)) return '<a>';
      const isExternal =
        /^https?:\/\//i.test(url) && !/^https?:\/\/([a-z0-9-]+\.)?inlink\.vn(\/|$)/i.test(url);
      const targetBlank = /\btarget\s*=\s*["']?_blank["']?/i.test(attrs);
      const relMatch = /\brel\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
      const relRaw = relMatch ? (relMatch[2] ?? relMatch[3] ?? '') : null;
      const safeRelSet = new Set<string>();
      const allowedRels = new Set(['nofollow', 'sponsored', 'ugc', 'noopener', 'noreferrer']);
      if (relRaw !== null) {
        for (const tok of relRaw.toLowerCase().split(/\s+/)) {
          if (allowedRels.has(tok)) safeRelSet.add(tok);
        }
      } else if (isExternal) {
        safeRelSet.add('nofollow');
      }
      if (isExternal || targetBlank) {
        safeRelSet.add('noopener');
        safeRelSet.add('noreferrer');
      }
      const aParts = [`href="${escAttr(url)}"`];
      if (targetBlank) aParts.push('target="_blank"');
      if (safeRelSet.size) aParts.push(`rel="${Array.from(safeRelSet).join(' ')}"`);
      return `<a ${aParts.join(' ')}>`;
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
