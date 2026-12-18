import { ToolId, ToolSpec } from './tools';

export type CatalogGroup = 'all' | 'pdf' | 'image' | 'ai' | 'data' | 'utils';

export interface CatalogFilterTab {
  id: CatalogGroup;
  label: string;
}

export const CATALOG_FILTER_TABS: CatalogFilterTab[] = [
  { id: 'all', label: 'All Tools' },
  { id: 'pdf', label: 'PDF' },
  { id: 'image', label: 'Image' },
  { id: 'ai', label: 'AI & Writing' },
  { id: 'data', label: 'Data & Dev' },
  { id: 'utils', label: 'Security & Utils' },
];

export function getToolCatalogGroup(tool: ToolSpec): Exclude<CatalogGroup, 'all'> {
  switch (tool.id) {
    case 'merge-pdf':
    case 'split-pdf':
    case 'image-to-pdf':
    case 'pdf-watermark':
    case 'markdown-pdf':
    case 'pdf-page-numbers':
    case 'pdf-metadata':
    case 'text-to-pdf':
    case 'pdf-to-image':
      return 'pdf';
    case 'image-compress':
    case 'remove-bg':
    case 'image-editor':
    case 'image-convert':
    case 'image-crop':
    case 'color-palette':
    case 'image-resize':
    case 'image-grayscale':
    case 'image-blur':
    case 'image-pixelate':
    case 'image-sharpen':
    case 'image-invert':
    case 'image-round':
    case 'meme-maker':
    case 'image-watermark':
    case 'image-metadata':
    case 'png-to-jpg':
    case 'jpg-to-png':
    case 'jpeg-to-png':
    case 'png-to-jpeg':
    case 'image-to-webp':
    case 'webp-converter':
    case 'svg-to-image':
    case 'image-to-ico':
    case 'gif-converter':
    case 'image-rotate':
      return 'image';
    case 'ai-writer':
    case 'ai-summarizer':
    case 'ai-ocr':
    case 'ai-translator':
    case 'ai-rewriter':
    case 'word-counter':
    case 'case-converter':
      return 'ai';
    case 'data-converter':
    case 'json-formatter':
    case 'base64-studio':
    case 'regex-tester':
    case 'diff-checker':
      return 'data';
    case 'qr-generator':
    case 'zip-studio':
    case 'hash-generator':
    case 'password-generator':
      return 'utils';
  }
}

export function filterTools(
  tools: ToolSpec[],
  group: CatalogGroup,
  query: string,
  favoriteIds?: string[]
): ToolSpec[] {
  const q = query.trim().toLowerCase();
  return tools.filter((tool) => {
    if (favoriteIds && !favoriteIds.includes(tool.id)) {
      return false;
    }
    if (group !== 'all' && getToolCatalogGroup(tool) !== group) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      tool.brand,
      tool.title,
      tool.category,
      tool.channels,
      tool.description,
      tool.badge,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export interface WorkflowPipeline {
  stepNumber: string;
  title: string;
  outcome: string;
  steps: Array<{ toolId: ToolId; label: string; action: string }>;
}

export const WORKFLOW_PIPELINES: WorkflowPipeline[] = [
  {
    stepNumber: '01',
    title: 'Contract & Brief Assembly',
    outcome:
      'Extract exact pages, apply translucent security stamps, scrub embedded tracking metadata, and number the final archive cleanly.',
    steps: [
      { toolId: 'split-pdf', label: 'Split PDF', action: 'Isolate clauses & pages' },
      { toolId: 'pdf-watermark', label: 'PDF Watermark', action: 'Stamp confidential mark' },
      { toolId: 'pdf-metadata', label: 'PDF Metadata', action: 'Scrub author & tags' },
      { toolId: 'pdf-page-numbers', label: 'PDF Numberer', action: 'Add 1..N pagination' },
    ],
  },
  {
    stepNumber: '02',
    title: 'Visual Asset Optimization & Print Pack',
    outcome:
      'Strip solid studio backgrounds, crop to 1:1 or 16:9 ratios, extract brand HEX palettes, shrink payloads, or bind into print PDFs.',
    steps: [
      { toolId: 'remove-bg', label: 'Remove BG', action: 'Feather transparent alpha' },
      { toolId: 'image-crop', label: 'Aspect Crop', action: 'Frame 1:1 or 16:9 ratio' },
      { toolId: 'color-palette', label: 'Palette Studio', action: 'Sample brand HEX swatches' },
      { toolId: 'image-compress', label: 'Compress Image', action: 'Optimize web weight' },
    ],
  },
  {
    stepNumber: '03',
    title: 'Document Intelligence & Developer Prep',
    outcome:
      'Capture text via Vision OCR, translate across languages with Gemini, clean JSON payloads, and verify file integrity with SHA-256.',
    steps: [
      { toolId: 'ai-ocr', label: 'Image OCR', action: 'Extract text & tables' },
      { toolId: 'ai-translator', label: 'AI Translator', action: 'Translate preserving tone' },
      { toolId: 'json-formatter', label: 'JSON Studio', action: 'Validate & sort keys' },
      { toolId: 'hash-generator', label: 'SHA Hasher', action: 'Compute SHA-256 digest' },
    ],
  },
];

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const WEBSITE_FAQS: FaqItem[] = [
  {
    id: 'retention',
    question: 'Are uploaded files saved or stored on any server?',
    answer:
      'No. Every upload is processed inside ephemeral memory buffers during your active request and discarded immediately after the response is returned. Client-side developer and security utilities never even leave your browser.',
  },
  {
    id: 'limits',
    question: 'What are the file count and size limits per tool?',
    answer:
      'Single server requests accept up to 25 MB per file. Merge PDF and Image to PDF support up to 20 files per batch, while ZIP Studio packs up to 30 assets in one archive.',
  },
  {
    id: 'ai-tools',
    question: 'How do AI Writer, Summarizer, Translator, Rewriter, and OCR work?',
    answer:
      'All five AI utilities route prompts, uploaded PDFs, or images strictly through our server-side Gemini endpoint using server credentials—your browser never exposes model keys.',
  },
  {
    id: 'account',
    question: 'Why sign in with Google or an account?',
    answer:
      'All 51 utilities work anonymously without an account or daily task cap. Signing in via Google Authenticator or email lets you sync saved favorite tools and recent runs across sessions with encrypted server credentials.',
  },
  {
    id: 'shortcuts',
    question: 'Can I browse and launch tools using the keyboard?',
    answer:
      'Yes. While in the 3D Vortex hero, press Up/Down or Left/Right arrow keys to travel through the featured cards, Enter to open the active tool workspace, and Escape to return.',
  },
];

export interface ContactValidationResult {
  valid: boolean;
  error?: string;
}

export function validateContactInput(input: {
  name: string;
  email: string;
  message: string;
}): ContactValidationResult {
  const name = input.name.trim();
  const email = input.email.trim();
  const message = input.message.trim();

  if (name.length < 2) {
    return { valid: false, error: 'Please enter your name (at least 2 characters).' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  if (message.length < 10) {
    return { valid: false, error: 'Please enter a message of at least 10 characters.' };
  }
  return { valid: true };
}

export const DEFAULT_DOCUMENT_TITLE = 'Pico Tools — Free PDF, Image, AI & File Tools';
export const DEFAULT_META_DESCRIPTION =
  '51 free online PDF, image, AI writing, developer, and security tools with zero daily limits, zero watermarks, and ephemeral privacy by Pico Tools.';

export function findToolBySlug(tools: ToolSpec[], slug?: string | null): ToolSpec | undefined {
  if (!slug) return undefined;
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return undefined;
  return tools.find((tool) => tool.id.toLowerCase() === normalized);
}

export function getDocumentTitleForTool(tool?: ToolSpec | null): string {
  if (!tool) return DEFAULT_DOCUMENT_TITLE;
  return `${tool.brand} — ${tool.title} | Pico Tools`;
}

export function getMetaDescriptionForTool(tool?: ToolSpec | null): string {
  if (!tool) return DEFAULT_META_DESCRIPTION;
  return `${tool.brand}: ${tool.description} Free, zero daily limits, zero watermarks on Pico Tools.`.slice(
    0,
    160
  );
}

