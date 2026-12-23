/**
 * Pure, decoupled logic & XState v5 state machine for the performant
 * double-click File Preview Modal in GitHub UI Mods.
 *
 * Design goals:
 * - Zero implicit boolean state flags: every modal phase is an explicit state
 *   ('closed' | 'loading' | 'ready' | 'too_large' | 'binary' | 'error').
 * - Strict request-ID isolation so stale/aborted fetches never overwrite state.
 * - O(1) virtualized window math so 10,000-line files mount ~70-90 DOM rows.
 * - Lossless, XSS-safe GitHub PrettyLights (`pl-*`) directive tokenization with
 *   clean plaintext fallback when syntax directives are unavailable.
 * - Sensible, enforceable preview limits (512 KB / 10,000 lines) with direct
 *   fallback to GitHub's native blob view.
 */

import { assign, setup } from 'xstate';

export const MAX_PREVIEW_FILE_BYTES = 512 * 1024; // 512 KB
export const MAX_PREVIEW_LINES = 10_000;
export const MAX_NETWORK_ENVELOPE_BYTES = 6 * 1024 * 1024; // 6 MB hard stream cap for GitHub HTML+JSON envelope
export const DEFAULT_CODE_ROW_HEIGHT = 20;
export const DEFAULT_VIRTUAL_OVERSCAN = 24;
export const MAX_PREVIEW_CACHE_ENTRIES = 12;

export type FilePreviewRenderMode = 'highlighted' | 'plaintext';
export type FilePreviewViewMode = 'rendered' | 'raw';
export type RenderedMarkdownSource = 'page_dom' | 'github_richtext';
export type RawLoadState = 'idle' | 'loading' | 'ready' | 'error';
export type FilePreviewStateName =
  | 'closed'
  | 'loading'
  | 'ready'
  | 'too_large'
  | 'binary'
  | 'error';
export type CopyStatus = 'idle' | 'copied' | 'failed';

export interface FilePreviewTarget {
  name: string;
  path: string;
  url: string;
}

export type RawStylingDirective =
  | readonly [number, number, string]
  | {
      readonly start: number;
      readonly end: number;
      readonly cssClass?: string;
      readonly className?: string;
    };

export interface HighlightTokenSegment {
  text: string;
  cssClass: string | null;
}

export interface ParsedBlobPreview {
  filename: string;
  language: string | null;
  byteSize: number | null;
  formattedSize: string | null;
  lineCount: number;
  tabSize: number;
  rawBlobUrl: string | null;
  rawLines: string[];
  stylingDirectives: RawStylingDirective[][] | null;
  colorizedLines: string[] | null;
  mode: FilePreviewRenderMode;
  isMarkdown: boolean;
  renderedHtml: string | null;
  renderedSource: RenderedMarkdownSource | null;
  isLarge: boolean;
  isTruncated: boolean;
  isBinary: boolean;
  isImage: boolean;
}

export type FilePreviewEligibility =
  | { kind: 'allowed' }
  | {
      kind: 'too_large';
      reason: string;
      byteSize: number | null;
      lineCount: number;
      limitBytes: number;
      limitLines: number;
    }
  | {
      kind: 'binary';
      reason: string;
      byteSize: number | null;
      isImage: boolean;
    };

export interface VirtualWindowInput {
  scrollTop: number;
  viewportHeight: number;
  totalLines: number;
  rowHeight?: number;
  overscan?: number;
}

export interface VirtualWindowResult {
  startIndex: number;
  endIndex: number;
  offsetY: number;
  totalHeight: number;
  visibleCount: number;
}

const SAFE_PL_CLASS_RE = /^pl-[a-z0-9-]+(?:\s+pl-[a-z0-9-]+)*$/i;
const MARKDOWN_FILENAME_RE = /\.(?:md|markdown|mdown|mkd|mkdn|mkdown|mdx)$/i;
const ROOT_README_PATH_RE = /^readme(?:\.(?:md|markdown|mdown|mkd|mkdn|mkdown|mdx))?$/i;

/**
 * Determines whether a file is Markdown based on GitHub's reported language or file extension.
 */
export function isMarkdownFile(filename: string, language?: string | null): boolean {
  if (typeof language === 'string' && /^markdown$/i.test(language.trim())) {
    return true;
  }
  return typeof filename === 'string' && MARKDOWN_FILENAME_RE.test(filename.trim());
}

/**
 * Determines whether a repo path refers to a root-level README Markdown file
 * that may already be rendered on the current GitHub repository front page.
 */
export function isRootReadmePath(path: string): boolean {
  if (typeof path !== 'string') return false;
  const trimmed = path.trim().replace(/^\/+/, '');
  if (!trimmed || trimmed.includes('/')) return false;
  return ROOT_README_PATH_RE.test(trimmed);
}

const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\s]+$/i;
const URL_CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]+/g;

/**
 * Strictly validates URLs inside rendered Markdown HTML (`href` and `src`).
 * Rejects `javascript:`, `vbscript:`, `data:text/html`, `data:image/svg+xml`, and protocol-relative URLs.
 */
export function sanitizeMarkdownUrl(rawUrl: unknown, kind: 'href' | 'src'): string | null {
  if (typeof rawUrl !== 'string') return null;
  const cleaned = rawUrl.replace(URL_CONTROL_CHARS_RE, '').trim();
  if (!cleaned) return null;

  // Reject protocol-relative URLs (//evil.com)
  if (cleaned.startsWith('//')) return null;

  // Allow safe in-document anchors and relative paths
  if (
    cleaned.startsWith('#') ||
    cleaned.startsWith('/') ||
    cleaned.startsWith('./') ||
    cleaned.startsWith('../') ||
    cleaned.startsWith('?')
  ) {
    return cleaned;
  }

  // Allow safe raster data URIs for images only (never SVG or HTML)
  if (kind === 'src' && SAFE_DATA_IMAGE_RE.test(cleaned)) {
    return cleaned;
  }

  // Check explicit scheme; if no scheme is present (plain relative path like "docs/guide.md"), allow it
  const schemeMatch = cleaned.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (!schemeMatch) {
    return cleaned;
  }

  const scheme = schemeMatch[1].toLowerCase();
  if (scheme === 'https' || scheme === 'http') {
    return cleaned;
  }
  if (kind === 'href' && scheme === 'mailto') {
    return cleaned;
  }
  return null;
}

const SAFE_MD_TAGS = new Set([
  'article', 'section', 'div', 'span', 'p', 'br', 'hr',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'a', 'strong', 'b', 'em', 'i', 'del', 's', 'ins', 'mark', 'small', 'sub', 'sup', 'kbd', 'abbr', 'q', 'cite',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'blockquote', 'pre', 'code', 'var', 'samp',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
  'details', 'summary',
  'img', 'picture', 'source', 'figure', 'figcaption',
  'input',
  'svg', 'g', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'title',
]);

const DROP_SUBTREE_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'applet', 'form', 'textarea',
  'select', 'option', 'button', 'meta', 'link', 'base', 'template', 'noscript',
  'foreignobject', 'math',
]);

const VOID_MD_TAGS = new Set(['br', 'hr', 'img', 'source', 'col', 'input', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon']);

const SAFE_MD_ATTRS = new Set([
  'class', 'id', 'dir', 'lang', 'title', 'alt', 'align', 'valign',
  'width', 'height', 'colspan', 'rowspan', 'scope', 'start', 'reversed',
  'open', 'role', 'aria-label', 'aria-hidden', 'aria-labelledby', 'itemprop',
  'tabindex', 'href', 'src', 'srcset', 'media', 'type', 'checked', 'disabled',
  'viewbox', 'd', 'fill', 'fill-rule', 'clip-rule', 'stroke', 'stroke-width',
  'cx', 'cy', 'r', 'x', 'y', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'points',
  'rel', 'target', 'loading', 'decoding',
]);

function escapeHtmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Pure, runtime-agnostic strict allowlist sanitizer for GitHub's rendered Markdown HTML (`richText`).
 * Strips scripts, styles, iframes, forms, event handlers, `style` attributes, and dangerous URL schemes.
 * Works identically in Bun/Node tests and browsers without external dependencies.
 */
export function sanitizeRenderedMarkdownHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  const out: string[] = [];
  const len = rawHtml.length;
  let pos = 0;
  let dropDepth = 0;
  let dropTagName = '';

  const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

  while (pos < len) {
    const lt = rawHtml.indexOf('<', pos);
    if (lt === -1) {
      if (dropDepth === 0) out.push(rawHtml.slice(pos));
      break;
    }
    if (lt > pos && dropDepth === 0) {
      out.push(rawHtml.slice(pos, lt));
    }

    // HTML comments are stripped completely
    if (rawHtml.startsWith('<!--', lt)) {
      const commentEnd = rawHtml.indexOf('-->', lt + 4);
      pos = commentEnd === -1 ? len : commentEnd + 3;
      continue;
    }

    const gt = rawHtml.indexOf('>', lt + 1);
    if (gt === -1) {
      break;
    }

    const rawTag = rawHtml.slice(lt + 1, gt).trim();
    pos = gt + 1;
    if (!rawTag) continue;

    const isClosing = rawTag.startsWith('/');
    const isSelfClosing = !isClosing && rawTag.endsWith('/');
    const cleanBody = rawTag.replace(/^\/+/, '').replace(/\/+$/, '').trim();
    const spaceIdx = cleanBody.search(/[\s/]/);
    const tagName = (spaceIdx === -1 ? cleanBody : cleanBody.slice(0, spaceIdx)).toLowerCase();
    const attrSlice = spaceIdx === -1 ? '' : cleanBody.slice(spaceIdx + 1);

    if (!/^[a-z][a-z0-9-]*$/.test(tagName)) continue;

    if (dropDepth > 0) {
      if (tagName === dropTagName) {
        if (isClosing) {
          dropDepth--;
          if (dropDepth === 0) dropTagName = '';
        } else if (!isSelfClosing) {
          dropDepth++;
        }
      }
      continue;
    }

    if (DROP_SUBTREE_TAGS.has(tagName)) {
      if (!isClosing && !isSelfClosing) {
        dropDepth = 1;
        dropTagName = tagName;
      }
      continue;
    }

    if (!SAFE_MD_TAGS.has(tagName)) {
      // Unwrap unknown non-dangerous tags (keep inner text, drop tag wrapper)
      continue;
    }

    if (isClosing) {
      if (!VOID_MD_TAGS.has(tagName)) {
        out.push(`</${tagName}>`);
      }
      continue;
    }

    const sanitizedAttrs: string[] = [];
    let inputTypeIsCheckbox = false;
    let isExternalLink = false;
    let hasHref = false;

    attrRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = attrRe.exec(attrSlice)) !== null) {
      const attrNameRaw = m[1];
      const attrLower = attrNameRaw.toLowerCase();
      const rawVal = m[2] ?? m[3] ?? m[4] ?? '';

      if (attrLower.startsWith('on')) continue;
      if (!SAFE_MD_ATTRS.has(attrLower)) continue;

      if (tagName === 'input') {
        if (attrLower === 'type') {
          if (rawVal.trim().toLowerCase() === 'checkbox') {
            inputTypeIsCheckbox = true;
            sanitizedAttrs.push('type="checkbox"');
          }
        } else if (attrLower === 'checked') {
          sanitizedAttrs.push('checked=""');
        } else if (attrLower === 'class') {
          sanitizedAttrs.push(`class="${escapeHtmlAttr(rawVal)}"`);
        }
        continue;
      }

      if (attrLower === 'href') {
        const safeHref = sanitizeMarkdownUrl(rawVal, 'href');
        if (!safeHref) continue;
        hasHref = true;
        if (/^https?:\/\//i.test(safeHref)) isExternalLink = true;
        sanitizedAttrs.push(`href="${escapeHtmlAttr(safeHref)}"`);
        continue;
      }

      if (attrLower === 'src') {
        const safeSrc = sanitizeMarkdownUrl(rawVal, 'src');
        if (!safeSrc) continue;
        sanitizedAttrs.push(`src="${escapeHtmlAttr(safeSrc)}"`);
        continue;
      }

      if (attrLower === 'srcset') {
        const parts = rawVal
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean)
          .map((part) => {
            const [u, ...rest] = part.split(/\s+/);
            const safeU = sanitizeMarkdownUrl(u, 'src');
            return safeU ? [safeU, ...rest].join(' ') : null;
          })
          .filter((v): v is string => Boolean(v));
        if (parts.length > 0) {
          sanitizedAttrs.push(`srcset="${escapeHtmlAttr(parts.join(', '))}"`);
        }
        continue;
      }

      if (attrLower === 'target' || attrLower === 'rel') {
        // Controlled explicitly below for links
        continue;
      }

      const outName = attrLower === 'viewbox' ? 'viewBox' : attrLower;
      sanitizedAttrs.push(`${outName}="${escapeHtmlAttr(rawVal)}"`);
    }

    if (tagName === 'input') {
      if (!inputTypeIsCheckbox) continue;
      sanitizedAttrs.push('disabled=""');
    }

    if (tagName === 'a' && hasHref && isExternalLink) {
      sanitizedAttrs.push('target="_blank"');
      sanitizedAttrs.push('rel="noopener noreferrer"');
    }

    const attrStr = sanitizedAttrs.length > 0 ? ' ' + sanitizedAttrs.join(' ') : '';
    const closeSlash = isSelfClosing && !VOID_MD_TAGS.has(tagName) ? ' /' : '';
    out.push(`<${tagName}${attrStr}${closeSlash}>`);
  }

  return out.join('');
}

/**
 * Formats byte counts into concise human-readable units.
 */
export function formatByteSize(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return 'Unknown size';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb >= 100 ? Math.round(kb) : Number(kb.toFixed(1))} KB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${Number(mb.toFixed(2))} MB`;
}

/**
 * Parses GitHub's human-formatted blobSize strings (e.g. "9.4 KB", "1.24 MB", "512 Bytes")
 * into approximate byte counts for size-limit enforcement.
 */
export function parseByteSizeLabel(label: string | null | undefined): number | null {
  if (!label || typeof label !== 'string') return null;
  const match = label
    .trim()
    .match(/^([\d,.]+)\s*(bytes?|b|kb|kib|mb|mib|gb|gib)$/i);
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(num) || num < 0) return null;
  const unit = match[2].toLowerCase();
  if (unit === 'b' || unit === 'byte' || unit === 'bytes') return Math.round(num);
  if (unit === 'kb' || unit === 'kib') return Math.round(num * 1024);
  if (unit === 'mb' || unit === 'mib') return Math.round(num * 1024 * 1024);
  if (unit === 'gb' || unit === 'gib') return Math.round(num * 1024 * 1024 * 1024);
  return null;
}

/**
 * Fast UTF-8 byte-length estimate for an array of source lines without allocating a joined string.
 */
export function estimateLinesByteSize(lines: readonly string[]): number {
  let total = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (let j = 0; j < line.length; j++) {
      const code = line.charCodeAt(j);
      if (code < 0x80) total += 1;
      else if (code < 0x800) total += 2;
      else if (code >= 0xd800 && code <= 0xdbff) {
        total += 4;
        j++;
      } else {
        total += 3;
      }
    }
    if (i < lines.length - 1) total += 1; // newline
  }
  return total;
}

/**
 * Detects whether content contains NUL bytes or excessive control characters indicative of binary data.
 */
export function containsBinaryContent(lines: readonly string[]): boolean {
  const sampleLimit = Math.min(lines.length, 40);
  let checkedChars = 0;
  let controlChars = 0;
  for (let i = 0; i < sampleLimit; i++) {
    const line = lines[i];
    const maxLen = Math.min(line.length, 256);
    for (let j = 0; j < maxLen; j++) {
      const code = line.charCodeAt(j);
      if (code === 0) return true;
      if (code < 32 && code !== 9 && code !== 10 && code !== 13) {
        controlChars++;
      }
      checkedChars++;
    }
  }
  return checkedChars > 24 && controlChars / checkedChars > 0.15;
}

/**
 * Evaluates whether a parsed blob can be rendered inside the quick-preview modal
 * or should direct the user to the original GitHub blob view.
 */
export function evaluateFilePreviewEligibility(
  preview: Pick<
    ParsedBlobPreview,
    'byteSize' | 'lineCount' | 'isLarge' | 'isTruncated' | 'isBinary' | 'isImage' | 'rawLines'
  >,
  limits: { maxBytes?: number; maxLines?: number } = {}
): FilePreviewEligibility {
  const limitBytes = limits.maxBytes ?? MAX_PREVIEW_FILE_BYTES;
  const limitLines = limits.maxLines ?? MAX_PREVIEW_LINES;

  if (preview.isImage || preview.isBinary || containsBinaryContent(preview.rawLines)) {
    return {
      kind: 'binary',
      reason: preview.isImage
        ? 'Image files are best viewed directly in GitHub’s media viewer.'
        : 'Binary or non-text files cannot be previewed as source text.',
      byteSize: preview.byteSize,
      isImage: preview.isImage,
    };
  }

  if (preview.isLarge || preview.isTruncated) {
    return {
      kind: 'too_large',
      reason: `This file exceeds GitHub’s inline preview threshold (${formatByteSize(limitBytes)} max in quick preview).`,
      byteSize: preview.byteSize,
      lineCount: preview.lineCount,
      limitBytes,
      limitLines,
    };
  }

  if (preview.byteSize !== null && preview.byteSize > limitBytes) {
    return {
      kind: 'too_large',
      reason: `File size (${formatByteSize(preview.byteSize)}) exceeds the ${formatByteSize(limitBytes)} quick-preview limit.`,
      byteSize: preview.byteSize,
      lineCount: preview.lineCount,
      limitBytes,
      limitLines,
    };
  }

  if (preview.lineCount > limitLines) {
    return {
      kind: 'too_large',
      reason: `Line count (${preview.lineCount.toLocaleString()} lines) exceeds the ${limitLines.toLocaleString()}-line quick-preview limit.`,
      byteSize: preview.byteSize,
      lineCount: preview.lineCount,
      limitBytes,
      limitLines,
    };
  }

  return { kind: 'allowed' };
}

/**
 * Extracts GitHub's `<script type="application/json" data-target="react-app.embeddedData">`
 * payload using a zero-DOMParser linear string scan so large HTML envelopes parse in ~1-3ms.
 */
export function extractEmbeddedJsonFromHtml(html: string): unknown | null {
  if (!html || typeof html !== 'string') return null;

  const markers = [
    'data-target="react-app.embeddedData"',
    "data-target='react-app.embeddedData'",
  ];

  let markerIdx = -1;
  for (const marker of markers) {
    markerIdx = html.indexOf(marker);
    if (markerIdx !== -1) break;
  }
  if (markerIdx === -1) return null;

  const openEnd = html.indexOf('>', markerIdx);
  if (openEnd === -1) return null;

  const closeIdx = html.indexOf('</script>', openEnd + 1);
  if (closeIdx === -1) return null;

  const jsonText = html.slice(openEnd + 1, closeIdx).trim();
  if (!jsonText) return null;

  try {
    return JSON.parse(jsonText);
  } catch {
    return null;
  }
}

/**
 * Determines whether a stylingDirectives table actually contains at least one usable GitHub `pl-*` token.
 */
export function hasEffectiveSyntaxHighlighting(
  directives: RawStylingDirective[][] | null | undefined
): boolean {
  if (!Array.isArray(directives) || directives.length === 0) return false;
  for (let i = 0; i < directives.length; i++) {
    const row = directives[i];
    if (!Array.isArray(row) || row.length === 0) continue;
    for (let j = 0; j < row.length; j++) {
      const token = row[j];
      const rawClass = Array.isArray(token)
        ? token[2]
        : token && typeof token === 'object'
          ? ('cssClass' in token ? token.cssClass : undefined) ||
            ('className' in token ? token.className : undefined)
          : undefined;
      if (typeof rawClass === 'string' && SAFE_PL_CLASS_RE.test(rawClass.trim())) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Sanitizes a GitHub PrettyLights token class string strictly to `pl-*` tokens.
 */
export function sanitizePrettyLightsClass(rawClass: unknown): string | null {
  if (typeof rawClass !== 'string') return null;
  const trimmed = rawClass.trim();
  if (!trimmed || !SAFE_PL_CLASS_RE.test(trimmed)) return null;
  return trimmed;
}

const COLORIZED_SPAN_PROBE_RE = /<span\b[^>]*\bclass\s*=\s*(?:"pl-[a-z0-9-\s]+"|'pl-[a-z0-9-\s]+'|pl-[a-z0-9-]+)/i;

/**
 * Determines whether GitHub's `colorizedLines` array actually contains PrettyLights `pl-*` spans
 * (plain text files like LICENSE include `colorizedLines` with raw unhighlighted text).
 */
export function hasEffectiveColorizedLines(
  colorizedLines: readonly string[] | null | undefined
): boolean {
  if (!Array.isArray(colorizedLines) || colorizedLines.length === 0) return false;
  for (let i = 0; i < colorizedLines.length; i++) {
    const line = colorizedLines[i];
    if (typeof line === 'string' && COLORIZED_SPAN_PROBE_RE.test(line)) {
      return true;
    }
  }
  return false;
}

/**
 * Decodes standard HTML entities produced by GitHub's server-side PrettyLights highlighter.
 */
export function decodeBasicHtmlEntities(text: string): string {
  if (!text || text.indexOf('&') === -1) return text;
  return text.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|(lt|gt|amp|quot|apos|nbsp));/g, (full, hex, dec, named) => {
    if (hex) {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    if (dec) {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    switch (named) {
      case 'lt': return '<';
      case 'gt': return '>';
      case 'amp': return '&';
      case 'quot': return '"';
      case 'apos': return "'";
      case 'nbsp': return '\u00a0';
      default: return full;
    }
  });
}

/**
 * Strictly XSS-safe linear parser for GitHub's 2026 `colorizedLines` HTML strings.
 * Only allows `<span class="pl-...">` (quoted or unquoted); drops all other tags and unsafe attributes.
 */
export function tokenizeColorizedLine(colorizedHtml: string): HighlightTokenSegment[] {
  if (!colorizedHtml) return [];
  const segments: HighlightTokenSegment[] = [];
  const classStack: Array<string | null> = [];
  const len = colorizedHtml.length;
  let pos = 0;

  const pushText = (rawChunk: string) => {
    if (!rawChunk) return;
    const decoded = decodeBasicHtmlEntities(rawChunk);
    if (!decoded) return;
    const activeClass = classStack.length > 0 ? classStack[classStack.length - 1] : null;
    const prev = segments[segments.length - 1];
    if (prev && prev.cssClass === activeClass) {
      prev.text += decoded;
    } else {
      segments.push({ text: decoded, cssClass: activeClass });
    }
  };

  while (pos < len) {
    const lt = colorizedHtml.indexOf('<', pos);
    if (lt === -1) {
      pushText(colorizedHtml.slice(pos));
      break;
    }
    if (lt > pos) {
      pushText(colorizedHtml.slice(pos, lt));
    }
    const gt = colorizedHtml.indexOf('>', lt + 1);
    if (gt === -1) {
      pushText(colorizedHtml.slice(lt));
      break;
    }
    const tagBody = colorizedHtml.slice(lt + 1, gt).trim();
    if (/^\/span\b/i.test(tagBody)) {
      if (classStack.length > 0) classStack.pop();
    } else if (/^span\b/i.test(tagBody)) {
      const classMatch = tagBody.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
      const rawClass = classMatch ? (classMatch[1] ?? classMatch[2] ?? classMatch[3] ?? '') : '';
      const validClass = sanitizePrettyLightsClass(rawClass);
      const inherited = classStack.length > 0 ? classStack[classStack.length - 1] : null;
      classStack.push(validClass ?? inherited);
    }
    // Non-span tags are ignored safely without emitting markup
    pos = gt + 1;
  }

  return segments;
}

/**
 * Slices a single line of text according to GitHub's `stylingDirectives` into
 * non-overlapping, XSS-safe, lossless segments whose concatenation always equals `lineText`.
 */
export function tokenizeHighlightedLine(
  lineText: string,
  directives: readonly RawStylingDirective[] | undefined
): HighlightTokenSegment[] {
  if (!lineText) return [];
  if (!Array.isArray(directives) || directives.length === 0) {
    return [{ text: lineText, cssClass: null }];
  }

  const len = lineText.length;
  const normalized: Array<{ start: number; end: number; cssClass: string }> = [];

  for (let i = 0; i < directives.length; i++) {
    const item = directives[i];
    let rawStart: number;
    let rawEnd: number;
    let rawClass: unknown;

    if (Array.isArray(item)) {
      rawStart = Number(item[0]);
      rawEnd = Number(item[1]);
      rawClass = item[2];
    } else if (item && typeof item === 'object') {
      rawStart = Number(item.start);
      rawEnd = Number(item.end);
      rawClass = item.cssClass ?? item.className;
    } else {
      continue;
    }

    if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) continue;
    const start = Math.max(0, Math.min(len, Math.floor(rawStart)));
    const end = Math.max(0, Math.min(len, Math.floor(rawEnd)));
    if (end <= start) continue;

    const cssClass = sanitizePrettyLightsClass(rawClass);
    if (!cssClass) continue;

    normalized.push({ start, end, cssClass });
  }

  if (normalized.length === 0) {
    return [{ text: lineText, cssClass: null }];
  }

  // Sort by start offset ascending; for ties, prefer longer spans first
  normalized.sort((a, b) => (a.start !== b.start ? a.start - b.start : b.end - a.end));

  const segments: HighlightTokenSegment[] = [];
  let cursor = 0;

  for (let i = 0; i < normalized.length; i++) {
    const span = normalized[i];
    const clampedStart = Math.max(cursor, span.start);
    if (clampedStart >= span.end) continue;

    if (clampedStart > cursor) {
      segments.push({
        text: lineText.slice(cursor, clampedStart),
        cssClass: null,
      });
    }

    segments.push({
      text: lineText.slice(clampedStart, span.end),
      cssClass: span.cssClass,
    });
    cursor = span.end;
  }

  if (cursor < len) {
    segments.push({
      text: lineText.slice(cursor),
      cssClass: null,
    });
  }

  return segments;
}

/**
 * Normalizes GitHub's 2025/2026 `react-app.embeddedData` payload (or legacy `payload.blob`)
 * into a structured `ParsedBlobPreview`.
 */
export function parseGitHubBlobPayload(
  rootJson: unknown,
  fallbackFilename: string
): ParsedBlobPreview | null {
  if (!rootJson || typeof rootJson !== 'object') return null;

  const root = rootJson as Record<string, unknown>;
  const payload =
    root.payload && typeof root.payload === 'object'
      ? (root.payload as Record<string, unknown>)
      : root;

  const layoutRoute =
    payload.codeViewBlobLayoutRoute && typeof payload.codeViewBlobLayoutRoute === 'object'
      ? (payload.codeViewBlobLayoutRoute as Record<string, unknown>)
      : null;

  const styledBlob =
    payload['codeViewBlobLayoutRoute.StyledBlob'] &&
    typeof payload['codeViewBlobLayoutRoute.StyledBlob'] === 'object'
      ? (payload['codeViewBlobLayoutRoute.StyledBlob'] as Record<string, unknown>)
      : null;

  const legacyBlob =
    payload.blob && typeof payload.blob === 'object'
      ? (payload.blob as Record<string, unknown>)
      : null;

  const blobMeta =
    (layoutRoute?.blob && typeof layoutRoute.blob === 'object'
      ? (layoutRoute.blob as Record<string, unknown>)
      : null) || legacyBlob;

  if (!blobMeta && !styledBlob) return null;

  const rawLinesSource = styledBlob?.rawLines ?? legacyBlob?.rawLines ?? blobMeta?.rawLines;
  const rawLines = Array.isArray(rawLinesSource)
    ? rawLinesSource.map((line) => (typeof line === 'string' ? line : String(line ?? '')))
    : [];

  const directivesSource =
    styledBlob?.stylingDirectives ??
    legacyBlob?.stylingDirectives ??
    blobMeta?.stylingDirectives;
  const stylingDirectives = Array.isArray(directivesSource)
    ? (directivesSource as RawStylingDirective[][])
    : null;

  const colorizedSource =
    styledBlob?.colorizedLines ??
    legacyBlob?.colorizedLines ??
    blobMeta?.colorizedLines;
  const colorizedLines = Array.isArray(colorizedSource)
    ? colorizedSource.map((line) => (typeof line === 'string' ? line : String(line ?? '')))
    : null;

  const headerInfo =
    blobMeta?.headerInfo && typeof blobMeta.headerInfo === 'object'
      ? (blobMeta.headerInfo as Record<string, unknown>)
      : null;

  const blobSizeLabel =
    typeof headerInfo?.blobSize === 'string' ? headerInfo.blobSize.trim() : null;
  const parsedLabelBytes = parseByteSizeLabel(blobSizeLabel);
  const estimatedBytes = rawLines.length > 0 ? estimateLinesByteSize(rawLines) : null;
  const byteSize =
    parsedLabelBytes !== null && estimatedBytes !== null
      ? Math.max(parsedLabelBytes, estimatedBytes)
      : parsedLabelBytes ?? estimatedBytes;

  const lineInfo =
    headerInfo?.lineInfo && typeof headerInfo.lineInfo === 'object'
      ? (headerInfo.lineInfo as Record<string, unknown>)
      : null;
  const reportedLoc =
    typeof lineInfo?.truncatedLoc === 'string' && /^\d+$/.test(lineInfo.truncatedLoc)
      ? Number(lineInfo.truncatedLoc)
      : null;
  const lineCount = rawLines.length > 0 ? rawLines.length : reportedLoc ?? 0;

  const isImage = Boolean(blobMeta?.image);
  const viewable = blobMeta?.viewable;
  const isLarge = Boolean(blobMeta?.large);
  const isTruncated = Boolean(blobMeta?.truncated);
  const isBinary =
    isImage ||
    Boolean(blobMeta?.isBinary) ||
    (viewable === false && !isLarge && !isTruncated && rawLines.length === 0);

  const language =
    typeof blobMeta?.language === 'string' && blobMeta.language.trim()
      ? blobMeta.language.trim()
      : null;

  const rawTabSize = Number(blobMeta?.tabSize);
  const tabSize =
    Number.isFinite(rawTabSize) && rawTabSize >= 1 && rawTabSize <= 16
      ? Math.round(rawTabSize)
      : 4;

  const rawBlobUrl =
    typeof blobMeta?.rawBlobUrl === 'string' && blobMeta.rawBlobUrl.trim()
      ? blobMeta.rawBlobUrl.trim()
      : null;

  const filename =
    typeof blobMeta?.displayName === 'string' && blobMeta.displayName.trim()
      ? blobMeta.displayName.trim()
      : fallbackFilename;

  const blobRoute =
    payload.codeViewBlobRoute && typeof payload.codeViewBlobRoute === 'object'
      ? (payload.codeViewBlobRoute as Record<string, unknown>)
      : null;

  const rawRichText =
    typeof blobRoute?.richText === 'string' && blobRoute.richText.trim()
      ? blobRoute.richText.trim()
      : typeof layoutRoute?.richText === 'string' && layoutRoute.richText.trim()
        ? layoutRoute.richText.trim()
        : typeof blobMeta?.richText === 'string' && blobMeta.richText.trim()
          ? blobMeta.richText.trim()
          : null;

  const isMarkdown = isMarkdownFile(filename, language);
  const sanitizedRichText =
    isMarkdown && rawRichText ? sanitizeRenderedMarkdownHtml(rawRichText) : null;
  const renderedHtml = sanitizedRichText && sanitizedRichText.trim() ? sanitizedRichText : null;

  const mode: FilePreviewRenderMode =
    hasEffectiveSyntaxHighlighting(stylingDirectives) || hasEffectiveColorizedLines(colorizedLines)
      ? 'highlighted'
      : 'plaintext';

  return {
    filename,
    language,
    byteSize,
    formattedSize: blobSizeLabel || (byteSize !== null ? formatByteSize(byteSize) : null),
    lineCount,
    tabSize,
    rawBlobUrl,
    rawLines,
    stylingDirectives,
    colorizedLines,
    mode,
    isMarkdown,
    renderedHtml,
    renderedSource: renderedHtml ? 'github_richtext' : null,
    isLarge,
    isTruncated,
    isBinary,
    isImage,
  };
}

/**
 * Creates a plaintext `ParsedBlobPreview` directly from raw source text (e.g. fallback path).
 */
export function buildPlaintextBlobPreview(
  rawText: string,
  filename: string
): ParsedBlobPreview {
  const normalized = (rawText || '').replace(/\r\n?/g, '\n');
  const rawLines = normalized.length === 0 ? [] : normalized.split('\n');
  const byteSize = estimateLinesByteSize(rawLines);
  const isBinary = containsBinaryContent(rawLines);

  return {
    filename,
    language: null,
    byteSize,
    formattedSize: formatByteSize(byteSize),
    lineCount: rawLines.length,
    tabSize: 4,
    rawBlobUrl: null,
    rawLines,
    stylingDirectives: null,
    colorizedLines: null,
    mode: 'plaintext',
    isMarkdown: isMarkdownFile(filename, null),
    renderedHtml: null,
    renderedSource: null,
    isLarge: false,
    isTruncated: false,
    isBinary,
    isImage: false,
  };
}

/**
 * Pure O(1) virtualized viewport window computation for fixed-height code rows.
 * Guarantees bounded DOM node counts regardless of total file line count.
 */
export function computeVirtualWindow(input: VirtualWindowInput): VirtualWindowResult {
  const totalLines = Math.max(0, Math.floor(Number.isFinite(input.totalLines) ? input.totalLines : 0));
  const rowHeight = Math.max(
    1,
    Math.floor(
      Number.isFinite(input.rowHeight ?? DEFAULT_CODE_ROW_HEIGHT)
        ? (input.rowHeight ?? DEFAULT_CODE_ROW_HEIGHT)
        : DEFAULT_CODE_ROW_HEIGHT
    )
  );
  const overscan = Math.max(
    0,
    Math.floor(
      Number.isFinite(input.overscan ?? DEFAULT_VIRTUAL_OVERSCAN)
        ? (input.overscan ?? DEFAULT_VIRTUAL_OVERSCAN)
        : DEFAULT_VIRTUAL_OVERSCAN
    )
  );
  const totalHeight = totalLines * rowHeight;

  if (totalLines === 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      offsetY: 0,
      totalHeight: 0,
      visibleCount: 0,
    };
  }

  const viewportHeight = Math.max(
    rowHeight,
    Number.isFinite(input.viewportHeight) ? input.viewportHeight : rowHeight
  );
  const maxScrollTop = Math.max(0, totalHeight - viewportHeight);
  const clampedScrollTop = Math.min(
    maxScrollTop,
    Math.max(0, Number.isFinite(input.scrollTop) ? input.scrollTop : 0)
  );

  const firstVisible = Math.floor(clampedScrollTop / rowHeight);
  const lastVisibleExclusive = Math.ceil((clampedScrollTop + viewportHeight) / rowHeight);

  const startIndex = Math.max(0, Math.min(totalLines, firstVisible - overscan));
  const endIndex = Math.max(startIndex, Math.min(totalLines, lastVisibleExclusive + overscan));

  return {
    startIndex,
    endIndex,
    offsetY: startIndex * rowHeight,
    totalHeight,
    visibleCount: endIndex - startIndex,
  };
}

/**
 * Explicit row parity derived from 1-based line index so virtualized table striping
 * never flickers when the virtual slice shifts by odd/even offsets.
 */
export function getLineRowParity(zeroBasedLineIndex: number): 'odd' | 'even' {
  return (zeroBasedLineIndex + 1) % 2 === 0 ? 'even' : 'odd';
}

/* ============================================================================
 * XState v5 State Machine: File Preview Modal Lifecycle
 * ============================================================================ */

export interface FilePreviewMachineContext {
  requestId: number;
  target: FilePreviewTarget | null;
  preview: ParsedBlobPreview | null;
  viewMode: FilePreviewViewMode;
  rawLoadState: RawLoadState;
  reason: string | null;
  byteSize: number | null;
  lineCount: number;
  isImage: boolean;
  copyStatus: CopyStatus;
}

export type FilePreviewMachineEvent =
  | { type: 'OPEN_FILE'; target: FilePreviewTarget }
  | { type: 'OPEN_FROM_PAGE_DOM'; target: FilePreviewTarget; preview: ParsedBlobPreview }
  | { type: 'LOAD_SUCCESS'; requestId: number; preview: ParsedBlobPreview }
  | { type: 'RAW_HYDRATED'; requestId: number; preview: ParsedBlobPreview }
  | { type: 'RAW_HYDRATE_FAILED'; requestId: number; message: string }
  | {
      type: 'LOAD_TOO_LARGE';
      requestId: number;
      reason: string;
      byteSize: number | null;
      lineCount: number;
    }
  | {
      type: 'LOAD_BINARY';
      requestId: number;
      reason: string;
      byteSize: number | null;
      isImage: boolean;
    }
  | { type: 'LOAD_ERROR'; requestId: number; message: string }
  | { type: 'SET_VIEW_MODE'; viewMode: FilePreviewViewMode }
  | { type: 'TOGGLE_VIEW_MODE' }
  | { type: 'SET_COPY_STATUS'; status: CopyStatus }
  | { type: 'RETRY' }
  | { type: 'CLOSE' };

export const filePreviewMachine = setup({
  types: {
    context: {} as FilePreviewMachineContext,
    events: {} as FilePreviewMachineEvent,
  },
  guards: {
    isCurrentRequest: ({ context, event }) =>
      'requestId' in event && event.requestId === context.requestId,
    hasTarget: ({ context }) => context.target !== null,
    canRenderMarkdown: ({ context }) => Boolean(context.preview?.renderedHtml),
    canApplyViewMode: ({ context, event }) => {
      if (event.type !== 'SET_VIEW_MODE') return false;
      if (event.viewMode === 'rendered') {
        return Boolean(context.preview?.renderedHtml);
      }
      return true;
    },
  },
  actions: {
    beginOpenFile: assign(({ context, event }) => {
      if (event.type !== 'OPEN_FILE') return {};
      return {
        requestId: context.requestId + 1,
        target: event.target,
        preview: null,
        viewMode: 'raw' as FilePreviewViewMode,
        rawLoadState: 'loading' as RawLoadState,
        reason: null,
        byteSize: null,
        lineCount: 0,
        isImage: false,
        copyStatus: 'idle' as CopyStatus,
      };
    }),
    openFromPageDom: assign(({ context, event }) => {
      if (event.type !== 'OPEN_FROM_PAGE_DOM') return {};
      const hasRendered = Boolean(event.preview.renderedHtml);
      return {
        requestId: context.requestId + 1,
        target: event.target,
        preview: event.preview,
        viewMode: (hasRendered ? 'rendered' : 'raw') as FilePreviewViewMode,
        rawLoadState: 'loading' as RawLoadState,
        reason: null,
        byteSize: event.preview.byteSize,
        lineCount: event.preview.lineCount,
        isImage: false,
        copyStatus: 'idle' as CopyStatus,
      };
    }),
    beginRetry: assign(({ context }) => ({
      requestId: context.requestId + 1,
      preview: null,
      viewMode: 'raw' as FilePreviewViewMode,
      rawLoadState: 'loading' as RawLoadState,
      reason: null,
      copyStatus: 'idle' as CopyStatus,
    })),
    storePreview: assign(({ event }) => {
      if (event.type !== 'LOAD_SUCCESS') return {};
      const defaultView: FilePreviewViewMode = event.preview.renderedHtml ? 'rendered' : 'raw';
      return {
        preview: event.preview,
        viewMode: defaultView,
        rawLoadState: 'ready' as RawLoadState,
        reason: null,
        byteSize: event.preview.byteSize,
        lineCount: event.preview.lineCount,
        isImage: false,
        copyStatus: 'idle' as CopyStatus,
      };
    }),
    mergeHydratedRaw: assign(({ context, event }) => {
      if (event.type !== 'RAW_HYDRATED') return {};
      const existingRenderedHtml = context.preview?.renderedHtml ?? event.preview.renderedHtml;
      const existingRenderedSource = context.preview?.renderedSource ?? event.preview.renderedSource;
      return {
        preview: {
          ...event.preview,
          renderedHtml: existingRenderedHtml,
          renderedSource: existingRenderedSource,
        },
        rawLoadState: 'ready' as RawLoadState,
        reason: null,
        byteSize: event.preview.byteSize,
        lineCount: event.preview.lineCount,
      };
    }),
    markRawHydrateFailed: assign(({ event }) => {
      if (event.type !== 'RAW_HYDRATE_FAILED') return {};
      return {
        rawLoadState: 'error' as RawLoadState,
        reason: event.message,
      };
    }),
    setViewMode: assign(({ event }) => {
      if (event.type !== 'SET_VIEW_MODE') return {};
      return { viewMode: event.viewMode };
    }),
    toggleViewMode: assign(({ context }) => ({
      viewMode: (context.viewMode === 'rendered' ? 'raw' : 'rendered') as FilePreviewViewMode,
    })),
    storeTooLarge: assign(({ event }) => {
      if (event.type !== 'LOAD_TOO_LARGE') return {};
      return {
        preview: null,
        viewMode: 'raw' as FilePreviewViewMode,
        rawLoadState: 'idle' as RawLoadState,
        reason: event.reason,
        byteSize: event.byteSize,
        lineCount: event.lineCount,
        isImage: false,
        copyStatus: 'idle' as CopyStatus,
      };
    }),
    storeBinary: assign(({ event }) => {
      if (event.type !== 'LOAD_BINARY') return {};
      return {
        preview: null,
        viewMode: 'raw' as FilePreviewViewMode,
        rawLoadState: 'idle' as RawLoadState,
        reason: event.reason,
        byteSize: event.byteSize,
        lineCount: 0,
        isImage: event.isImage,
        copyStatus: 'idle' as CopyStatus,
      };
    }),
    storeError: assign(({ event }) => {
      if (event.type !== 'LOAD_ERROR') return {};
      return {
        preview: null,
        viewMode: 'raw' as FilePreviewViewMode,
        rawLoadState: 'error' as RawLoadState,
        reason: event.message,
        copyStatus: 'idle' as CopyStatus,
      };
    }),
    setCopyStatus: assign(({ event }) => {
      if (event.type !== 'SET_COPY_STATUS') return {};
      return { copyStatus: event.status };
    }),
    clearModalState: assign(({ context }) => ({
      requestId: context.requestId + 1,
      target: null,
      preview: null,
      viewMode: 'raw' as FilePreviewViewMode,
      rawLoadState: 'idle' as RawLoadState,
      reason: null,
      byteSize: null,
      lineCount: 0,
      isImage: false,
      copyStatus: 'idle' as CopyStatus,
    })),
  },
}).createMachine({
  id: 'filePreviewModal',
  initial: 'closed',
  context: {
    requestId: 0,
    target: null,
    preview: null,
    viewMode: 'raw',
    rawLoadState: 'idle',
    reason: null,
    byteSize: null,
    lineCount: 0,
    isImage: false,
    copyStatus: 'idle',
  },
  on: {
    OPEN_FILE: {
      target: '.loading',
      actions: 'beginOpenFile',
    },
    OPEN_FROM_PAGE_DOM: {
      target: '.ready',
      actions: 'openFromPageDom',
    },
    CLOSE: {
      target: '.closed',
      actions: 'clearModalState',
    },
  },
  states: {
    closed: {},
    loading: {
      on: {
        LOAD_SUCCESS: {
          guard: 'isCurrentRequest',
          target: 'ready',
          actions: 'storePreview',
        },
        LOAD_TOO_LARGE: {
          guard: 'isCurrentRequest',
          target: 'too_large',
          actions: 'storeTooLarge',
        },
        LOAD_BINARY: {
          guard: 'isCurrentRequest',
          target: 'binary',
          actions: 'storeBinary',
        },
        LOAD_ERROR: {
          guard: 'isCurrentRequest',
          target: 'error',
          actions: 'storeError',
        },
      },
    },
    ready: {
      on: {
        SET_VIEW_MODE: {
          guard: 'canApplyViewMode',
          actions: 'setViewMode',
        },
        TOGGLE_VIEW_MODE: {
          guard: 'canRenderMarkdown',
          actions: 'toggleViewMode',
        },
        RAW_HYDRATED: {
          guard: 'isCurrentRequest',
          actions: 'mergeHydratedRaw',
        },
        RAW_HYDRATE_FAILED: {
          guard: 'isCurrentRequest',
          actions: 'markRawHydrateFailed',
        },
        SET_COPY_STATUS: {
          actions: 'setCopyStatus',
        },
      },
    },
    too_large: {},
    binary: {},
    error: {
      on: {
        RETRY: {
          guard: 'hasTarget',
          target: 'loading',
          actions: 'beginRetry',
        },
      },
    },
  },
});
