'use client';

import CharacterCount from '@tiptap/extension-character-count';
import { DragHandle } from '@tiptap/extension-drag-handle-react';
import Highlight from '@tiptap/extension-highlight';
import Image, { type ImageOptions } from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import NodeRange from '@tiptap/extension-node-range';
import Placeholder from '@tiptap/extension-placeholder';
import { TableKit } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyleKit } from '@tiptap/extension-text-style';
import Underline from '@tiptap/extension-underline';
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type Editor,
  type NodeViewProps,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Eraser,
  ExternalLink,
  GripVertical,
  Highlighter,
  ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  Minus,
  MoreHorizontal,
  Pencil,
  Quote,
  Redo2,
  Strikethrough,
  Table2,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CmsMediaPicker } from '@/components/cms-media-library';
import { uploadCmsMedia } from '@/lib/admin-cms';
import { ApiError } from '@/lib/api';

type Props = {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  /** Editor gọn hơn (mô tả danh mục…) */
  compact?: boolean;
};

const TEXT_COLORS = [
  { label: 'Mặc định', value: '' },
  { label: 'Đen', value: '#0f172a' },
  { label: 'Xám', value: '#64748b' },
  { label: 'Đỏ', value: '#dc2626' },
  { label: 'Cam', value: '#ea580c' },
  { label: 'Xanh lá', value: '#16a34a' },
  { label: 'Xanh dương', value: '#2563eb' },
  { label: 'Tím', value: '#7c3aed' },
];

const HIGHLIGHTS = [
  { label: 'Không', value: '' },
  { label: 'Vàng', value: '#fef08a' },
  { label: 'Xanh mint', value: '#bbf7d0' },
  { label: 'Hồng', value: '#fecdd3' },
  { label: 'Xanh sky', value: '#bae6fd' },
];

const FONT_FAMILIES = [
  { label: 'Font mặc định', value: '' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Times New Roman', value: 'Times New Roman, Times, serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Tahoma', value: 'Tahoma, Geneva, sans-serif' },
  { label: 'Trebuchet MS', value: 'Trebuchet MS, sans-serif' },
  { label: 'Courier New', value: 'Courier New, Courier, monospace' },
];

const FONT_SIZES = [
  { label: 'Cỡ chữ', value: '' },
  { label: '12', value: '12px' },
  { label: '14', value: '14px' },
  { label: '16', value: '16px' },
  { label: '18', value: '18px' },
  { label: '20', value: '20px' },
  { label: '24', value: '24px' },
  { label: '28', value: '28px' },
  { label: '32', value: '32px' },
];

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatInlineMd(raw: string): string {
  let out = escHtml(raw.trim());
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

/**
 * Chuyển đổi khối văn bản có chứa bảng Markdown (copy từ Gemini / ChatGPT / Notion)
 * sang HTML semantic chuẩn SEO/GEO (`<table><thead>...</thead><tbody>...</tbody></table>`).
 * Trả về `null` nếu văn bản không chứa bảng Markdown.
 */
function convertMarkdownTablesToHtml(plain: string): string | null {
  const lines = plain.replace(/\r\n/g, '\n').split('\n');
  const isSep = (line: string) =>
    /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
  const splitRow = (line: string) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());

  let hasTable = false;
  const blocks: string[] = [];
  let i = 0;
  while (i < lines.length) {
    if (
      i + 1 < lines.length &&
      lines[i]!.includes('|') &&
      isSep(lines[i + 1]!)
    ) {
      hasTable = true;
      const headers = splitRow(lines[i]!);
      const bodyRows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i]!.trim() !== '' && lines[i]!.includes('|')) {
        bodyRows.push(splitRow(lines[i]!));
        i += 1;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th><p>${formatInlineMd(h)}</p></th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map(
          (row) =>
            `<tr>${headers
              .map((_, colIdx) => `<td><p>${formatInlineMd(row[colIdx] ?? '')}</p></td>`)
              .join('')}</tr>`,
        )
        .join('')}</tbody>`;
      blocks.push(`<table>${thead}${tbody}</table>`);
      continue;
    }
    const text = lines[i]!.trim();
    if (text) {
      blocks.push(`<p>${formatInlineMd(text)}</p>`);
    }
    i += 1;
  }

  return hasTable ? blocks.join('') : null;
}

function ToolbarBtn({
  onClick,
  active,
  disabled,
  title,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      data-active={active ? 'true' : 'false'}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="cms-toolbar-btn"
    >
      {children}
    </button>
  );
}

function ToolbarSep() {
  return <span className="mx-0.5 hidden h-5 w-px bg-slate-300 sm:inline-block" aria-hidden />;
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

function FormatSelect({ editor }: { editor: Editor }) {
  const value = editor.isActive('heading', { level: 2 })
    ? 'h2'
    : editor.isActive('heading', { level: 3 })
      ? 'h3'
      : editor.isActive('heading', { level: 4 })
        ? 'h4'
        : 'p';
  return (
    <select
      className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
      value={value}
      onChange={(e) => {
        const v = e.target.value;
        const chain = editor.chain().focus();
        if (v === 'p') chain.setParagraph().run();
        else if (v === 'h2') chain.setHeading({ level: 2 }).run();
        else if (v === 'h3') chain.setHeading({ level: 3 }).run();
        else if (v === 'h4') chain.setHeading({ level: 4 }).run();
      }}
      title="Định dạng đoạn"
    >
      <option value="p">Đoạn văn</option>
      <option value="h2">Tiêu đề 2</option>
      <option value="h3">Tiêu đề 3</option>
      <option value="h4">Tiêu đề 4</option>
    </select>
  );
}

type CmsImageAlign = 'left' | 'center' | 'right' | 'full';

type CmsImageAttrs = {
  src: string;
  alt: string;
  title: string;
  caption: string;
  align: CmsImageAlign;
  width: string;
};

const IMAGE_WIDTH_PRESETS = [
  { label: 'Mặc định (Gốc)', value: '' },
  { label: 'Toàn khung (100%)', value: '100%' },
  { label: 'Lớn (75%)', value: '75%' },
  { label: 'Trung bình (50%)', value: '50%' },
  { label: 'Nhỏ (33%)', value: '33%' },
];

function CmsImageNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
  getPos,
  extension,
}: NodeViewProps) {
  const src = String(node.attrs.src || '');
  const alt = String(node.attrs.alt || '');
  const title = String(node.attrs.title || '');
  const caption = String(node.attrs.caption || '');
  const align = (node.attrs.align as CmsImageAlign) || 'center';
  const width = String(node.attrs.width || '');

  const onEditImage = extension.options?.onEditImage as
    | ((attrs: CmsImageAttrs, pos: number) => void)
    | undefined;

  const openEdit = () => {
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos === 'number') {
      onEditImage?.({ src, alt, title, caption, align, width }, pos);
    }
  };

  const figureStyle: React.CSSProperties =
    align === 'full'
      ? { width: '100%' }
      : width
        ? { width }
        : {};

  return (
    <NodeViewWrapper
      className={`cms-image-node relative my-3 ${
        align === 'left'
          ? 'mr-5 mb-3 sm:float-left sm:max-w-[55%]'
          : align === 'right'
            ? 'ml-5 mb-3 sm:float-right sm:max-w-[55%]'
            : align === 'full'
              ? 'w-full'
              : 'mx-auto text-center'
      }`}
      data-align={align}
    >
      {selected && (
        <div
          contentEditable={false}
          onMouseDown={(e) => e.preventDefault()}
          className="absolute -top-11 left-1/2 z-30 flex -translate-x-1/2 items-center gap-0.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-1.5 py-1 shadow-lg"
        >
          <button
            type="button"
            title="Căn trái"
            onClick={() => updateAttributes({ align: 'left' })}
            className={`rounded p-1.5 transition ${
              align === 'left'
                ? 'bg-[#072348] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <AlignLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Căn giữa"
            onClick={() => updateAttributes({ align: 'center' })}
            className={`rounded p-1.5 transition ${
              align === 'center'
                ? 'bg-[#072348] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <AlignCenter className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Căn phải"
            onClick={() => updateAttributes({ align: 'right' })}
            className={`rounded p-1.5 transition ${
              align === 'right'
                ? 'bg-[#072348] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <AlignRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Toàn chiều rộng"
            onClick={() => updateAttributes({ align: 'full', width: '100%' })}
            className={`rounded p-1.5 transition ${
              align === 'full'
                ? 'bg-[#072348] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <span className="mx-1 h-4 w-px bg-slate-200" aria-hidden />
          <button
            type="button"
            title="Chỉnh sửa ảnh (Alt, tiêu đề, chú thích, kích thước)"
            onClick={openEdit}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-[#072348] hover:bg-slate-100"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Chỉnh sửa</span>
          </button>
          {!alt.trim() && (
            <button
              type="button"
              onClick={openEdit}
              title="Ảnh chưa có thẻ Alt — bấm để thêm chuẩn SEO"
              className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 hover:bg-amber-100"
            >
              Thiếu Alt
            </button>
          )}
          <span className="mx-0.5 h-4 w-px bg-slate-200" aria-hidden />
          <button
            type="button"
            title="Xoá ảnh"
            onClick={() => deleteNode()}
            className="rounded p-1.5 text-rose-600 hover:bg-rose-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <figure
        style={figureStyle}
        onDoubleClick={openEdit}
        className={`inline-block max-w-full cursor-pointer rounded-lg transition ${
          selected ? 'ring-2 ring-[#e8872a] ring-offset-2' : 'hover:ring-1 hover:ring-slate-300'
        } ${align === 'full' ? 'block w-full' : ''}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          title={title || undefined}
          draggable={false}
          className={`h-auto max-w-full rounded-md ${align === 'full' || width ? 'w-full' : 'mx-auto'}`}
        />
        {caption && (
          <figcaption className="mt-1.5 px-2 text-center text-xs italic text-slate-500">
            {caption}
          </figcaption>
        )}
      </figure>
    </NodeViewWrapper>
  );
}

const CmsSeoImage = Image.extend<
  ImageOptions & {
    onEditImage?: (attrs: CmsImageAttrs, pos: number) => void;
  }
>({
  addOptions() {
    return {
      ...this.parent?.(),
      inline: false,
      allowBase64: false,
      HTMLAttributes: {},
      resize: false,
      onEditImage: undefined,
    };
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      caption: { default: '' },
      align: { default: 'center' },
      width: { default: '' },
    };
  },
  parseHTML() {
    return [
      {
        tag: 'figure',
        getAttrs: (el) => {
          const dom = el as HTMLElement;
          const img = dom.querySelector('img');
          if (!img) return false;
          const src = img.getAttribute('src');
          if (!src) return false;
          const figcaption = dom.querySelector('figcaption');
          const align =
            dom.getAttribute('data-align') ||
            img.getAttribute('data-align') ||
            'center';
          const width = dom.style?.width || img.style?.width || '';
          return {
            src,
            alt: img.getAttribute('alt') || '',
            title: img.getAttribute('title') || '',
            caption: figcaption?.textContent?.trim() || '',
            align,
            width,
          };
        },
      },
      {
        tag: 'img[src]',
        getAttrs: (el) => {
          const img = el as HTMLElement;
          if (img.closest('figure')) return false;
          return {
            src: img.getAttribute('src'),
            alt: img.getAttribute('alt') || '',
            title: img.getAttribute('title') || '',
            caption: '',
            align: img.getAttribute('data-align') || 'center',
            width: img.style?.width || '',
          };
        },
      },
    ];
  },
  renderHTML({ node }) {
    const src = String(node.attrs.src || '');
    const alt = String(node.attrs.alt || '');
    const title = String(node.attrs.title || '').trim();
    const caption = String(node.attrs.caption || '').trim();
    const align = String(node.attrs.align || 'center');
    const width = String(node.attrs.width || '').trim();

    if (caption) {
      const figAttrs: Record<string, string> = {
        'data-cms-image': 'true',
        'data-align': align,
      };
      if (width) figAttrs.style = `width: ${width}`;
      const imgAttrs: Record<string, string> = { src, alt };
      if (title) imgAttrs.title = title;
      return ['figure', figAttrs, ['img', imgAttrs], ['figcaption', {}, caption]];
    }

    const imgAttrs: Record<string, string> = {
      src,
      alt,
      'data-align': align,
    };
    if (title) imgAttrs.title = title;
    if (width) imgAttrs.style = `width: ${width}`;
    return ['img', imgAttrs];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CmsImageNodeView);
  },
});

export function CmsRichEditor({ value, onChange, placeholder, compact = false }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const openEditImageRef = useRef<((attrs: CmsImageAttrs, pos: number) => void) | null>(null);
  const [mode, setMode] = useState<'visual' | 'text'>('visual');
  const [kitchenSink, setKitchenSink] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [linkText, setLinkText] = useState('');
  const [linkOriginalText, setLinkOriginalText] = useState('');
  const [linkEditingExisting, setLinkEditingExisting] = useState(false);
  const [linkTargetBlank, setLinkTargetBlank] = useState(false);
  const [linkNofollow, setLinkNofollow] = useState(false);
  const [linkBubble, setLinkBubble] = useState<{
    top: number;
    left: number;
    href: string;
    target: string;
    rel: string;
  } | null>(null);
  const [imageOpen, setImageOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryMode, setLibraryMode] = useState<'insert' | 'replace'>('insert');
  const [imageAlt, setImageAlt] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [editImageOpen, setEditImageOpen] = useState(false);
  const [editImagePos, setEditImagePos] = useState<number | null>(null);
  const [editImageForm, setEditImageForm] = useState<CmsImageAttrs>({
    src: '',
    alt: '',
    title: '',
    caption: '',
    align: 'center',
    width: '',
  });
  const [htmlDraft, setHtmlDraft] = useState(value || '');
  const skipNextSync = useRef(false);
  const [, setToolbarTick] = useState(0);

  openEditImageRef.current = (attrs, pos) => {
    setEditImagePos(pos);
    setEditImageForm({
      src: attrs.src || '',
      alt: attrs.alt || '',
      title: attrs.title || '',
      caption: attrs.caption || '',
      align: attrs.align || 'center',
      width: attrs.width || '',
    });
    setEditImageOpen(true);
  };

  const editorMinClass = compact
    ? 'cms-tiptap-editor prose prose-slate max-w-none min-h-[160px] px-4 py-3 pl-9 outline-none text-[15px]'
    : 'cms-tiptap-editor prose prose-slate max-w-none min-h-[420px] px-5 py-4 pl-10 outline-none';

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        codeBlock: false,
      }),
      Underline,
      // TipTap 3: gộp font/size/color vào một TextStyle (tránh ghi đè style)
      TextStyleKit.configure({
        backgroundColor: false,
        lineHeight: false,
      }),
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { rel: null, target: null },
      }),
      CmsSeoImage.configure({
        allowBase64: false,
        onEditImage: (attrs, pos) => openEditImageRef.current?.(attrs, pos),
      }),
      TableKit.configure({
        table: { resizable: true },
      }),
      NodeRange,
      Placeholder.configure({
        placeholder:
          placeholder ||
          'Bắt đầu viết… Bôi đen chữ rồi chọn font / cỡ / đoạn văn trên thanh công cụ.',
      }),
      CharacterCount,
    ],
    content: value || '',
    editorProps: {
      attributes: {
        class: editorMinClass,
      },
      handlePaste: (_view, event) => {
        const items = event.clipboardData?.items;
        if (items) {
          for (const item of Array.from(items)) {
            if (item.type.startsWith('image/')) {
              event.preventDefault();
              const file = item.getAsFile();
              if (file) void uploadImageFile(file);
              return true;
            }
          }
        }
        // Nếu dán bảng dạng Markdown (copy plain text từ Gemini / ChatGPT / Notion) mà clipboard không có HTML <table>
        const htmlData = event.clipboardData?.getData('text/html') ?? '';
        const textData = event.clipboardData?.getData('text/plain') ?? '';
        if (textData && !/<table\b/i.test(htmlData)) {
          const converted = convertMarkdownTablesToHtml(textData);
          if (converted && editorRef.current) {
            event.preventDefault();
            editorRef.current.chain().focus().insertContent(converted).run();
            return true;
          }
        }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (!files?.length) return false;
        const file = files[0];
        if (!file?.type.startsWith('image/')) return false;
        event.preventDefault();
        void uploadImageFile(file);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      skipNextSync.current = true;
      const html = ed.getHTML();
      onChange(html);
      setHtmlDraft(html);
    },
  });

  useEffect(() => {
    editorRef.current = editor;
    if (!editor) return;
    const syncLinkBubble = () => {
      if (!editor.isActive('link')) {
        setLinkBubble(null);
        return;
      }
      const attrs = editor.getAttributes('link');
      const href = String(attrs.href || '');
      if (!href || !shellRef.current) {
        setLinkBubble(null);
        return;
      }
      try {
        const coords = editor.view.coordsAtPos(editor.state.selection.from);
        const shellRect = shellRef.current.getBoundingClientRect();
        const rawLeft = coords.left - shellRect.left;
        const maxLeft = Math.max(8, shellRect.width - 330);
        setLinkBubble({
          top: Math.max(8, coords.bottom - shellRect.top + 8),
          left: Math.min(Math.max(8, rawLeft), maxLeft),
          href,
          target: String(attrs.target || ''),
          rel: String(attrs.rel || ''),
        });
      } catch {
        setLinkBubble(null);
      }
    };
    const refresh = () => {
      setToolbarTick((n) => n + 1);
      syncLinkBubble();
    };
    editor.on('selectionUpdate', refresh);
    editor.on('transaction', refresh);
    return () => {
      editor.off('selectionUpdate', refresh);
      editor.off('transaction', refresh);
    };
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    if (skipNextSync.current) {
      skipNextSync.current = false;
      return;
    }
    const current = editor.getHTML();
    const next = value || '';
    if (next !== current) {
      editor.commands.setContent(next || '', { emitUpdate: false });
      setHtmlDraft(next);
    }
  }, [value, editor]);

  useEffect(() => {
    if (!editor) return;
    editor.setOptions({
      editorProps: {
        ...editor.options.editorProps,
        attributes: {
          ...(editor.options.editorProps?.attributes as Record<string, string>),
          class: editorMinClass,
        },
      },
    });
  }, [editor, editorMinClass]);

  async function uploadImageFile(file: File, alt?: string) {
    if (!editor) return;
    setError(null);
    setUploading(true);
    try {
      const res = await uploadCmsMedia(file);
      editor
        .chain()
        .focus()
        .setImage({ src: res.url, alt: alt || file.name.replace(/\.[^.]+$/, '') })
        .run();
      setImageOpen(false);
      setImageAlt('');
      setImageUrl('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Upload ảnh thất bại');
    } finally {
      setUploading(false);
    }
  }

  function openLinkDialog() {
    if (!editor) return;
    const isExisting = editor.isActive('link');
    const attrs = editor.getAttributes('link');
    const prev = (attrs.href as string | undefined) || 'https://';
    const prevTarget = String(attrs.target || '');
    const prevRel = String(attrs.rel || '');
    let selected = '';
    if (isExisting && editor.state.selection.empty) {
      editor.chain().focus().extendMarkRange('link').run();
    }
    const { from, to, empty } = editor.state.selection;
    selected = empty ? '' : editor.state.doc.textBetween(from, to, ' ');
    setLinkEditingExisting(isExisting);
    setLinkUrl(prev);
    setLinkText(selected);
    setLinkOriginalText(selected);
    setLinkTargetBlank(prevTarget === '_blank');
    setLinkNofollow(prevRel.toLowerCase().includes('nofollow'));
    setLinkOpen(true);
  }

  function applyLink() {
    if (!editor) return;
    const url = linkUrl.trim();
    if (!url) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setLinkOpen(false);
      return;
    }
    const relTokens: string[] = [];
    if (linkNofollow) relTokens.push('nofollow');
    if (linkTargetBlank) {
      relTokens.push('noopener', 'noreferrer');
    }
    const linkAttrs = {
      href: url,
      target: linkTargetBlank ? '_blank' : null,
      rel: relTokens.length ? relTokens.join(' ') : null,
    };

    const trimmedText = linkText.trim();
    if (trimmedText && (editor.state.selection.empty || (linkEditingExisting && trimmedText !== linkOriginalText))) {
      const targetAttr = linkAttrs.target ? ` target="${linkAttrs.target}"` : '';
      const relAttr = linkAttrs.rel ? ` rel="${linkAttrs.rel}"` : '';
      const chain = editor.chain().focus();
      if (linkEditingExisting) chain.extendMarkRange('link');
      chain
        .insertContent(`<a href="${escHtml(url)}"${targetAttr}${relAttr}>${escHtml(trimmedText)}</a>`)
        .run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink(linkAttrs).run();
    }
    setLinkOpen(false);
  }

  function applyEditImage() {
    if (!editor) return;
    const nextAttrs = {
      src: editImageForm.src.trim(),
      alt: editImageForm.alt.trim(),
      title: editImageForm.title.trim(),
      caption: editImageForm.caption.trim(),
      align: editImageForm.align,
      width: editImageForm.align === 'full' ? '100%' : editImageForm.width.trim(),
    };
    if (!nextAttrs.src) {
      setEditImageOpen(false);
      return;
    }
    if (editImagePos !== null && editImagePos >= 0) {
      const node = editor.state.doc.nodeAt(editImagePos);
      if (node && node.type.name === 'image') {
        const tr = editor.state.tr.setNodeMarkup(editImagePos, undefined, {
          ...node.attrs,
          ...nextAttrs,
        });
        editor.view.dispatch(tr);
        setEditImageOpen(false);
        return;
      }
    }
    editor.chain().focus().updateAttributes('image', nextAttrs).run();
    setEditImageOpen(false);
  }

  function switchToText() {
    if (editor) setHtmlDraft(editor.getHTML());
    setMode('text');
  }

  function switchToVisual() {
    if (editor) {
      editor.commands.setContent(htmlDraft || '', { emitUpdate: false });
      onChange(htmlDraft);
    }
    setMode('visual');
  }

  function applyHtmlDraft() {
    onChange(htmlDraft);
    if (editor) editor.commands.setContent(htmlDraft || '', { emitUpdate: false });
  }

  const words = editor?.storage.characterCount?.words?.() ?? 0;
  const chars = editor?.storage.characterCount?.characters?.() ?? 0;
  const textStyle = editor?.getAttributes('textStyle') ?? {};

  if (!editor) {
    return (
      <div
        className={`cms-panel flex items-center justify-center px-4 py-3 text-sm text-slate-400 ${
          compact ? 'min-h-[220px]' : 'min-h-[480px]'
        }`}
      >
        Đang tải trình soạn thảo…
      </div>
    );
  }

  return (
    <div className="cms-editor-shell">
      <div className="cms-editor-tabs">
        <div className="flex gap-0.5">
          <button
            type="button"
            onClick={switchToVisual}
            data-active={mode === 'visual' ? 'true' : 'false'}
            className="cms-editor-tab"
          >
            Visual
          </button>
          <button
            type="button"
            onClick={switchToText}
            data-active={mode === 'text' ? 'true' : 'false'}
            className="cms-editor-tab"
          >
            Text
          </button>
        </div>
        <p className="hidden pb-1.5 pr-1 text-[10px] text-slate-400 sm:block">
          Bôi đen chữ → chọn font / cỡ / đoạn · kéo ⋮⋮ sắp khối
        </p>
      </div>

      {mode === 'visual' && (
        <>
          <div className="cms-editor-toolbar space-y-1">
            <div className="flex flex-wrap items-center gap-0.5">
              <FormatSelect editor={editor} />
              <select
                className="h-8 max-w-[150px] rounded-md border border-slate-300 bg-white px-1.5 text-xs text-slate-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                title="Font chữ — bôi đen trước khi chọn"
                value={textStyle.fontFamily || ''}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) editor.chain().focus().unsetFontFamily().run();
                  else editor.chain().focus().setFontFamily(v).run();
                }}
              >
                {FONT_FAMILIES.map((f) => (
                  <option key={f.label} value={f.value} style={f.value ? { fontFamily: f.value } : undefined}>
                    {f.label}
                  </option>
                ))}
              </select>
              <select
                className="h-8 w-[78px] rounded-md border border-slate-300 bg-white px-1.5 text-xs text-slate-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                title="Cỡ chữ — bôi đen trước khi chọn"
                value={textStyle.fontSize || ''}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) editor.chain().focus().unsetFontSize().run();
                  else editor.chain().focus().setFontSize(v).run();
                }}
              >
                {FONT_SIZES.map((f) => (
                  <option key={f.label} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
              <ToolbarSep />
              <ToolbarBtn title="Hoàn tác (Ctrl+Z)" onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()}>
                <Undo2 className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn title="Làm lại (Ctrl+Y)" onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()}>
                <Redo2 className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarSep />
              <ToolbarBtn title="In đậm (Ctrl+B)" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}>
                <Bold className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn title="In nghiêng (Ctrl+I)" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}>
                <Italic className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn title="Gạch dưới (Ctrl+U)" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}>
                <UnderlineIcon className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn title="Gạch ngang" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}>
                <Strikethrough className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarSep />
              <ToolbarBtn title="Danh sách" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>
                <List className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn title="Danh sách số" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
                <ListOrdered className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn title="Trích dẫn" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
                <Quote className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarSep />
              <ToolbarBtn title="Căn trái" active={editor.isActive({ textAlign: 'left' })} onClick={() => editor.chain().focus().setTextAlign('left').run()}>
                <AlignLeft className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn title="Căn giữa" active={editor.isActive({ textAlign: 'center' })} onClick={() => editor.chain().focus().setTextAlign('center').run()}>
                <AlignCenter className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn title="Căn phải" active={editor.isActive({ textAlign: 'right' })} onClick={() => editor.chain().focus().setTextAlign('right').run()}>
                <AlignRight className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn title="Căn đều" active={editor.isActive({ textAlign: 'justify' })} onClick={() => editor.chain().focus().setTextAlign('justify').run()}>
                <AlignJustify className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarSep />
              <ToolbarBtn title="Chèn / sửa liên kết" active={editor.isActive('link')} onClick={openLinkDialog}>
                <Link2 className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn title="Gỡ liên kết" disabled={!editor.isActive('link')} onClick={() => editor.chain().focus().unsetLink().run()}>
                <Unlink className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn title="Thêm Media" disabled={uploading} onClick={() => setImageOpen(true)}>
                <ImageIcon className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn
                title="Chèn bảng (3×3)"
                active={editor.isActive('table')}
                onClick={() =>
                  editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
                }
              >
                <Table2 className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn
                title="Thanh công cụ mở rộng"
                active={kitchenSink}
                onClick={() => setKitchenSink((v) => !v)}
              >
                <MoreHorizontal className="h-4 w-4" />
              </ToolbarBtn>
            </div>

            {editor.isActive('table') && (
              <div className="flex flex-wrap items-center gap-1 border-t border-slate-200/80 pt-1 text-[11px]">
                <span className="px-1.5 font-semibold text-[#072348]">Bảng:</span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => editor.chain().focus().addRowAfter().run()}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  + Hàng dưới
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => editor.chain().focus().addColumnAfter().run()}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  + Cột phải
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => editor.chain().focus().deleteRow().run()}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Xoá hàng
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => editor.chain().focus().deleteColumn().run()}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Xoá cột
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => editor.chain().focus().toggleHeaderRow().run()}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hàng tiêu đề
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => editor.chain().focus().deleteTable().run()}
                  className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-0.5 font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3 w-3" /> Xoá bảng
                </button>
              </div>
            )}

            {kitchenSink && (
              <div className="flex flex-wrap items-center gap-0.5 border-t border-slate-200/80 pt-1">
                <ToolbarBtn title="Mã nội tuyến" active={editor.isActive('code')} onClick={() => editor.chain().focus().toggleCode().run()}>
                  <Code className="h-4 w-4" />
                </ToolbarBtn>
                <ToolbarBtn title="Đường kẻ ngang" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
                  <Minus className="h-4 w-4" />
                </ToolbarBtn>
                <ToolbarBtn
                  title="Xoá định dạng"
                  onClick={() =>
                    editor.chain().focus().unsetAllMarks().clearNodes().unsetFontFamily().unsetFontSize().unsetColor().run()
                  }
                >
                  <Eraser className="h-4 w-4" />
                </ToolbarBtn>
                <ToolbarSep />
                <label className="inline-flex items-center gap-1 text-xs text-slate-600" title="Màu chữ">
                  <span className="px-1 font-bold">A</span>
                  <select
                    className="h-7 rounded border border-slate-300 bg-white text-xs"
                    value={textStyle.color || ''}
                    onChange={(e) => {
                      const c = e.target.value;
                      if (!c) editor.chain().focus().unsetColor().run();
                      else editor.chain().focus().setColor(c).run();
                    }}
                  >
                    {TEXT_COLORS.map((c) => (
                      <option key={c.label} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="inline-flex items-center gap-1 text-xs text-slate-600" title="Highlight">
                  <Highlighter className="h-3.5 w-3.5" />
                  <select
                    className="h-7 rounded border border-slate-300 bg-white text-xs"
                    value={(editor.getAttributes('highlight').color as string) || ''}
                    onChange={(e) => {
                      const c = e.target.value;
                      if (!c) editor.chain().focus().unsetHighlight().run();
                      else editor.chain().focus().toggleHighlight({ color: c }).run();
                    }}
                  >
                    {HIGHLIGHTS.map((c) => (
                      <option key={c.label} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>

          <div ref={shellRef} className="cms-tiptap-shell relative">
            <DragHandle editor={editor} className="cms-drag-handle">
              <GripVertical className="h-4 w-4" />
            </DragHandle>
            {linkBubble && !linkOpen && !editImageOpen && (
              <div
                onMouseDown={(e) => e.preventDefault()}
                style={{ top: linkBubble.top, left: linkBubble.left }}
                className="absolute z-30 flex max-w-[340px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-lg"
              >
                <a
                  href={linkBubble.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={linkBubble.href}
                  className="inline-flex min-w-0 max-w-[190px] items-center gap-1 truncate text-xs font-medium text-[#0f3d6e] hover:underline"
                >
                  <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                  <span className="truncate">{linkBubble.href}</span>
                </a>
                {linkBubble.rel.toLowerCase().includes('nofollow') && (
                  <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 text-[10px] font-medium text-slate-500">
                    nofollow
                  </span>
                )}
                <span className="mx-0.5 h-4 w-px shrink-0 bg-slate-200" aria-hidden />
                <button
                  type="button"
                  title="Sửa liên kết"
                  onClick={openLinkDialog}
                  className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 text-xs font-semibold text-[#072348] hover:bg-slate-100"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Sửa</span>
                </button>
                <button
                  type="button"
                  title="Xoá liên kết"
                  onClick={() => {
                    editor.chain().focus().extendMarkRange('link').unsetLink().run();
                    setLinkBubble(null);
                  }}
                  className="inline-flex shrink-0 items-center rounded p-1 text-rose-600 hover:bg-rose-50"
                >
                  <Unlink className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <EditorContent editor={editor} />
          </div>
        </>
      )}

      {mode === 'text' && (
        <textarea
          className={`w-full resize-y border-0 bg-slate-50/60 px-4 py-3 font-mono text-sm leading-relaxed text-slate-800 outline-none ${
            compact ? 'min-h-[160px]' : 'min-h-[420px]'
          }`}
          value={htmlDraft}
          onChange={(e) => setHtmlDraft(e.target.value)}
          onBlur={applyHtmlDraft}
          spellCheck={false}
        />
      )}

      <div className="cms-editor-footer">
        <span>
          {uploading ? (
            <span className="font-semibold text-brand-600">Đang tải media…</span>
          ) : (
            <>
              {words} từ · {chars} ký tự
            </>
          )}
        </span>
        <span className="hidden sm:inline">Bôi đen văn bản rồi chọn font / cỡ chữ / đoạn văn</span>
      </div>

      {error && (
        <p className="border-t border-rose-100 bg-rose-50 px-3 py-1.5 text-xs text-rose-600">{error}</p>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void uploadImageFile(file, imageAlt);
        }}
      />

      {linkOpen && (
        <Modal title={linkEditingExisting ? 'Sửa liên kết' : 'Chèn liên kết'} onClose={() => setLinkOpen(false)}>
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-600">
              URL liên kết
              <input
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    applyLink();
                  }
                }}
                placeholder="https://… hoặc /viec-lam/…"
                autoFocus
              />
            </label>
            <label className="block text-xs font-semibold text-slate-600">
              Văn bản hiển thị (Anchor text)
              <input
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500"
                value={linkText}
                onChange={(e) => setLinkText(e.target.value)}
                placeholder="Nhập chữ hiển thị của liên kết"
              />
            </label>
            <div className="space-y-1.5 rounded-md border border-slate-100 bg-slate-50/70 px-3 py-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={linkTargetBlank}
                  onChange={(e) => setLinkTargetBlank(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 accent-[#072348]"
                />
                Mở liên kết trong tab mới (<code className="text-[11px]">target=&quot;_blank&quot;</code>)
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={linkNofollow}
                  onChange={(e) => setLinkNofollow(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 accent-[#072348]"
                />
                Thêm <code className="text-[11px]">rel=&quot;nofollow&quot;</code> (SEO cho link ngoài / tài trợ)
              </label>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              {linkEditingExisting ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                  onClick={() => {
                    editor.chain().focus().extendMarkRange('link').unsetLink().run();
                    setLinkOpen(false);
                    setLinkBubble(null);
                  }}
                >
                  <Unlink className="h-3.5 w-3.5" /> Xoá liên kết
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="rounded px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-100"
                  onClick={() => setLinkOpen(false)}
                >
                  Huỷ
                </button>
                <button
                  type="button"
                  className="rounded bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700"
                  onClick={applyLink}
                >
                  Áp dụng
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {editImageOpen && (
        <Modal title="Chỉnh sửa chi tiết ảnh (SEO)" onClose={() => setEditImageOpen(false)}>
          <div className="space-y-3">
            {editImageForm.src && (
              <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={editImageForm.src}
                  alt={editImageForm.alt || 'Preview'}
                  className="h-16 w-24 shrink-0 rounded border border-slate-200 bg-white object-cover"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-xs font-medium text-slate-600" title={editImageForm.src}>
                    {editImageForm.src}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setLibraryMode('replace');
                      setLibraryOpen(true);
                    }}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Thay ảnh từ Thư viện
                  </button>
                </div>
              </div>
            )}

            <label className="block text-xs font-semibold text-slate-600">
              Văn bản thay thế — Alt text <span className="font-normal text-emerald-700">(Quan trọng cho SEO)</span>
              <input
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500"
                value={editImageForm.alt}
                onChange={(e) => setEditImageForm((f) => ({ ...f, alt: e.target.value }))}
                placeholder="Mô tả nội dung ảnh chứa từ khoá tự nhiên…"
                autoFocus
              />
            </label>

            <label className="block text-xs font-semibold text-slate-600">
              Tiêu đề ảnh (Title attribute)
              <input
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500"
                value={editImageForm.title}
                onChange={(e) => setEditImageForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Hiển thị khi di chuột lên ảnh"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-600">
              Chú thích ảnh (Caption / &lt;figcaption&gt;)
              <textarea
                rows={2}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-brand-500"
                value={editImageForm.caption}
                onChange={(e) => setEditImageForm((f) => ({ ...f, caption: e.target.value }))}
                placeholder="Dòng chú thích hiển thị bên dưới ảnh (để trống nếu không cần)"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="block text-xs font-semibold text-slate-600">Căn chỉnh lề</span>
                <div className="mt-1 grid grid-cols-4 gap-1">
                  {(
                    [
                      { v: 'left', label: 'Trái', icon: AlignLeft },
                      { v: 'center', label: 'Giữa', icon: AlignCenter },
                      { v: 'right', label: 'Phải', icon: AlignRight },
                      { v: 'full', label: 'Đầy', icon: Maximize2 },
                    ] as const
                  ).map(({ v, label, icon: Icon }) => (
                    <button
                      key={v}
                      type="button"
                      title={label}
                      onClick={() =>
                        setEditImageForm((f) => ({
                          ...f,
                          align: v,
                          width: v === 'full' ? '100%' : f.width === '100%' ? '' : f.width,
                        }))
                      }
                      className={`flex flex-col items-center justify-center rounded border py-1.5 text-[10px] font-semibold transition ${
                        editImageForm.align === v
                          ? 'border-[#072348] bg-[#072348] text-white'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span className="mt-0.5">{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <label className="block text-xs font-semibold text-slate-600">
                Kích thước hiển thị
                <select
                  className="mt-1 h-[46px] w-full rounded border border-slate-300 bg-white px-2.5 text-sm font-normal text-slate-700 outline-none focus:border-brand-500"
                  value={editImageForm.width}
                  onChange={(e) => setEditImageForm((f) => ({ ...f, width: e.target.value }))}
                >
                  {IMAGE_WIDTH_PRESETS.map((p) => (
                    <option key={p.label} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                className="rounded px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-100"
                onClick={() => setEditImageOpen(false)}
              >
                Huỷ
              </button>
              <button
                type="button"
                className="rounded bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700"
                onClick={applyEditImage}
              >
                Cập nhật ảnh
              </button>
            </div>
          </div>
        </Modal>
      )}

      {imageOpen && (
        <Modal title="Thêm Media" onClose={() => setImageOpen(false)}>
          <div className="space-y-3">
            <p className="text-xs text-slate-500">
              Tải ảnh lên máy chủ hoặc dán URL ảnh có sẵn. JPEG / PNG / WebP / GIF · tối đa 5MB · hệ thống nén và lưu WebP.
            </p>
            <label className="block text-xs font-semibold text-slate-600">
              Alt text (SEO / accessibility)
              <input
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500"
                value={imageAlt}
                onChange={(e) => setImageAlt(e.target.value)}
                placeholder="Mô tả ngắn về ảnh"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-600">
              URL ảnh (tuỳ chọn)
              <input
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="/api/v1/cms/media/… hoặc https://…"
              />
            </label>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => {
                  setLibraryMode('insert');
                  setLibraryOpen(true);
                }}
              >
                Thư viện
              </button>
              <button
                type="button"
                className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
              >
                {uploading ? 'Đang tải…' : 'Tải từ máy tính'}
              </button>
              <button
                type="button"
                className="rounded bg-brand-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                disabled={!imageUrl.trim()}
                onClick={() => {
                  if (!editor || !imageUrl.trim()) return;
                  editor
                    .chain()
                    .focus()
                    .setImage({ src: imageUrl.trim(), alt: imageAlt || '' })
                    .run();
                  setImageOpen(false);
                  setImageAlt('');
                  setImageUrl('');
                }}
              >
                Chèn URL
              </button>
            </div>
          </div>
        </Modal>
      )}
      <CmsMediaPicker
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        onSelect={(url) => {
          if (libraryMode === 'replace') {
            setEditImageForm((f) => ({ ...f, src: url }));
            setLibraryOpen(false);
            return;
          }
          if (!editor) return;
          editor.chain().focus().setImage({ src: url, alt: imageAlt || '' }).run();
          setImageOpen(false);
          setImageAlt('');
          setImageUrl('');
        }}
      />
    </div>
  );
}
