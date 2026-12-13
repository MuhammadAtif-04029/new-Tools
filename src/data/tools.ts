export type CardLayout = 'band' | 'side' | 'full';

export type ToolId =
  | 'merge-pdf'
  | 'split-pdf'
  | 'ai-writer'
  | 'image-compress'
  | 'image-to-pdf'
  | 'remove-bg'
  | 'ai-summarizer'
  | 'pdf-watermark'
  | 'qr-generator'
  | 'data-converter'
  | 'ai-ocr'
  | 'image-editor'
  | 'zip-studio'
  | 'markdown-pdf'
  // 16 additional live tools (30 tools total)
  | 'pdf-page-numbers'
  | 'pdf-metadata'
  | 'text-to-pdf'
  | 'image-convert'
  | 'image-crop'
  | 'color-palette'
  | 'ai-translator'
  | 'ai-rewriter'
  | 'word-counter'
  | 'case-converter'
  | 'json-formatter'
  | 'base64-studio'
  | 'regex-tester'
  | 'diff-checker'
  | 'hash-generator'
  | 'password-generator'
  // 10 additional Pico Tools Image utilities (40 tools total)
  | 'image-resize'
  | 'image-grayscale'
  | 'image-blur'
  | 'image-pixelate'
  | 'image-sharpen'
  | 'image-invert'
  | 'image-round'
  | 'meme-maker'
  | 'image-watermark'
  | 'image-metadata'
  // 10 dedicated Image Format Converters & Orientation utilities (50 tools total)
  | 'png-to-jpg'
  | 'jpg-to-png'
  | 'jpeg-to-png'
  | 'png-to-jpeg'
  | 'image-to-webp'
  | 'webp-converter'
  | 'svg-to-image'
  | 'image-to-ico'
  | 'gif-converter'
  | 'image-rotate';

export interface ToolSpec {
  index: number;
  id: ToolId;
  route: string;
  brand: string;
  title: string;
  headline: [string, string];
  layout: CardLayout;
  color: string;
  ink: string;
  fy: number;
  category: string;
  channels: string;
  badge: string;
  stats: Array<{ value: string; label: string }>;
  description: string;
  imageUrl?: string;
  proceduralTheme?: string;
}

export const TOOLS: ToolSpec[] = [
  {
    index: 0,
    id: 'merge-pdf',
    route: '/tools/merge-pdf',
    brand: 'Merge PDF',
    title: 'Combine Files, Zero Limits',
    headline: ['Combine,', 'without limits.'],
    layout: 'band',
    color: '#D01C35',
    ink: '#FFF3F1',
    fy: 0.55,
    category: 'PDF Tools',
    channels: 'Multi-file · Lossless',
    badge: 'PDF',
    stats: [
      { value: '20', label: 'Files per merge' },
      { value: '100%', label: 'Vector fidelity' },
    ],
    description:
      'Combine two or more PDF documents into a single clean archive in seconds. Reorder files before merging with zero watermarks or page caps.',
    proceduralTheme: 'merge-pdf',
  },
  {
    index: 1,
    id: 'split-pdf',
    route: '/tools/split-pdf',
    brand: 'Split PDF',
    title: 'Extract Every Page Cleanly',
    headline: ['Extract', 'every page.'],
    layout: 'full',
    color: '#FF5A3C',
    ink: '#FFF6F0',
    fy: 0.6,
    category: 'PDF Tools',
    channels: 'Ranges · ZIP burst',
    badge: 'PDF',
    stats: [
      { value: '1-N', label: 'Custom page ranges' },
      { value: '0', label: 'Quality loss' },
    ],
    description:
      'Pull exact page ranges into a focused PDF or burst every selected page into an individual document bundled inside one ZIP download.',
    proceduralTheme: 'split-pdf',
  },
  {
    index: 2,
    id: 'ai-writer',
    route: '/tools/ai-writer',
    brand: 'AI Writer',
    title: 'Draft Articles & Copy Fast',
    headline: ['Draft', 'in seconds'],
    layout: 'side',
    color: '#E5E5E0',
    ink: '#141414',
    fy: 0.4,
    category: 'AI Writing',
    channels: 'Gemini · Markdown',
    badge: 'AI',
    stats: [
      { value: '4', label: 'Editorial formats' },
      { value: '1.2s', label: 'First draft speed' },
    ],
    description:
      'Turn a short brief into polished articles, essays, launch emails, or ad copy powered by server-side Gemini generation and instant Markdown export.',
    proceduralTheme: 'ai-writer',
  },
  {
    index: 3,
    id: 'image-compress',
    route: '/tools/image-compress',
    brand: 'Compress Image',
    title: 'Lighter Files, Sharp Pixels',
    headline: ['Lighter files,', 'sharp pixels.'],
    layout: 'band',
    color: '#A3967F',
    ink: '#141414',
    fy: 0.45,
    category: 'Image Tools',
    channels: 'JPG · PNG · Resize',
    badge: 'IMG',
    stats: [
      { value: '75%', label: 'Avg size reduction' },
      { value: '4K', label: 'Max width resize' },
    ],
    description:
      'Shrink heavy PNG and JPEG assets for fast web delivery with precise quality sliders and proportional width clamping.',
    proceduralTheme: 'img-compress',
  },
  {
    index: 4,
    id: 'image-to-pdf',
    route: '/tools/image-to-pdf',
    brand: 'Image to PDF',
    title: 'Turn Frames Into Print Pages',
    headline: ['Frames', 'into pages.'],
    layout: 'full',
    color: '#B3122B',
    ink: '#FFF1F1',
    fy: 0.45,
    category: 'PDF Converter',
    channels: 'A4 · Letter · Fit',
    badge: 'PDF',
    stats: [
      { value: '20', label: 'Images per PDF' },
      { value: '3', label: 'Print page presets' },
    ],
    description:
      'Compile JPG, PNG, BMP, or GIF photos into a calibrated multi-page PDF with balanced margins and crisp centered placement.',
    proceduralTheme: 'img-pdf',
  },
  {
    index: 5,
    id: 'remove-bg',
    route: '/tools/remove-bg',
    brand: 'Remove BG',
    title: 'Clean Transparent Cutouts',
    headline: ['Clean', 'cutouts.'],
    layout: 'side',
    color: '#7A1020',
    ink: '#FFEDEF',
    fy: 0.5,
    category: 'Image Tools',
    channels: 'Alpha PNG · Feather',
    badge: 'IMG',
    stats: [
      { value: '32-bit', label: 'Alpha channel PNG' },
      { value: '180', label: 'Tolerance steps' },
    ],
    description:
      'Key out solid studio or backdrop colors automatically from image corners or by hex target, with smooth alpha feathering along edges.',
    proceduralTheme: 'remove-bg',
  },
  {
    index: 6,
    id: 'ai-summarizer',
    route: '/tools/ai-summarizer',
    brand: 'AI Summarizer',
    title: 'Long Reads, Distilled Fast',
    headline: ['Long reads,', 'distilled.'],
    layout: 'band',
    color: '#E5E5E0',
    ink: '#141414',
    fy: 0.4,
    category: 'AI Tools',
    channels: 'PDF · TXT · Briefs',
    badge: 'AI',
    stats: [
      { value: '3', label: 'Summary modes' },
      { value: '25MB', label: 'Max PDF upload' },
    ],
    description:
      'Upload a full PDF report or paste long-form notes to extract executive summaries, bullet takeaways, and concrete action checklists.',
    proceduralTheme: 'summarizer',
  },
  {
    index: 7,
    id: 'pdf-watermark',
    route: '/tools/pdf-watermark',
    brand: 'PDF Watermark',
    title: 'Stamp & Rotate Every Page',
    headline: ['Stamp', 'and secure.'],
    layout: 'full',
    color: '#A3967F',
    ink: '#141414',
    fy: 0.5,
    category: 'PDF Security',
    channels: 'Stamp · Rotate',
    badge: 'PDF',
    stats: [
      { value: '35°', label: 'Diagonal stamp angle' },
      { value: '360°', label: 'Page rotation control' },
    ],
    description:
      'Apply custom diagonal text stamps with calibrated opacity and color across every page of a PDF, and fix page orientation in one pass.',
    proceduralTheme: 'watermark',
  },
  {
    index: 8,
    id: 'qr-generator',
    route: '/tools/qr-generator',
    brand: 'QR Studio',
    title: 'Vector SVG & High-Res PNG',
    headline: ['Scan fast,', 'link anywhere'],
    layout: 'side',
    color: '#FF5A3C',
    ink: '#FFF6F0',
    fy: 0.55,
    category: 'Utilities',
    channels: 'SVG · PNG · Custom',
    badge: 'QR',
    stats: [
      { value: '1024px', label: 'Max PNG resolution' },
      { value: '4', label: 'ECC error levels' },
    ],
    description:
      'Generate crisp, scannable QR codes with custom foreground/background colors and error correction, downloadable as vector SVG or PNG.',
    proceduralTheme: 'qr',
  },
  {
    index: 9,
    id: 'data-converter',
    route: '/tools/data-converter',
    brand: 'CSV / JSON',
    title: 'Transform Structured Data',
    headline: ['Clean data,', 'any format.'],
    layout: 'band',
    color: '#949291',
    ink: '#111111',
    fy: 0.55,
    category: 'Data Tools',
    channels: 'CSV · JSON · MD',
    badge: 'DATA',
    stats: [
      { value: '3', label: 'Bidirectional schemas' },
      { value: '100%', label: 'RFC-4180 quoting' },
    ],
    description:
      'Convert between CSV spreadsheets, formatted JSON arrays, and Markdown tables with strict quote handling and instant file export.',
    proceduralTheme: 'data',
  },
  {
    index: 10,
    id: 'ai-ocr',
    route: '/tools/ai-ocr',
    brand: 'Image OCR',
    title: 'Extract Text From Any Frame',
    headline: ['Read every', 'pixel.'],
    layout: 'full',
    color: '#D01C35',
    ink: '#FFF3F1',
    fy: 0.35,
    category: 'AI Vision',
    channels: 'OCR · Tables · Alt',
    badge: 'AI',
    stats: [
      { value: '3', label: 'Vision extraction modes' },
      { value: '99%', label: 'Print text clarity' },
    ],
    description:
      'Read receipts, slides, screenshots, and scanned documents with Gemini Vision OCR, or convert visual tables directly into Markdown.',
    proceduralTheme: 'ocr',
  },
  {
    index: 11,
    id: 'image-editor',
    route: '/tools/image-editor',
    brand: 'Image Grade',
    title: 'Tone, Filter & Orientation',
    headline: ['Grade', 'and frame'],
    layout: 'side',
    color: '#F2F0EA',
    ink: '#B3122B',
    fy: 0.5,
    category: 'Image Tools',
    channels: 'Tone · Rotate · Flip',
    badge: 'IMG',
    stats: [
      { value: '4', label: 'Film & tone looks' },
      { value: '90°', label: 'Precision step rotate' },
    ],
    description:
      'Adjust brightness, contrast, monochrome or sepia grading, and mirror/rotate images into crisp lossless PNG exports.',
    proceduralTheme: 'grade',
  },
  {
    index: 12,
    id: 'zip-studio',
    route: '/tools/zip-studio',
    brand: 'ZIP Studio',
    title: 'Bundle & Inspect Archives',
    headline: ['Pack files,', 'ship clean.'],
    layout: 'band',
    color: '#C9A27A',
    ink: '#141414',
    fy: 0.5,
    category: 'File Tools',
    channels: 'Compress · Extract',
    badge: 'ZIP',
    stats: [
      { value: '30', label: 'Files per archive' },
      { value: 'DEFLATE', label: 'Standard compression' },
    ],
    description:
      'Bundle up to 30 assets into a compact ZIP package or inspect an existing archive to extract individual files without downloading everything.',
    proceduralTheme: 'zip',
  },
  {
    index: 13,
    id: 'markdown-pdf',
    route: '/tools/markdown-pdf',
    brand: 'Markdown PDF',
    title: 'Write Once, Export Clean',
    headline: ['Write once,', 'publish all.'],
    layout: 'full',
    color: '#7A1020',
    ink: '#FFEDEF',
    fy: 0.5,
    category: 'Writing Tools',
    channels: 'PDF · Styled HTML',
    badge: 'DOC',
    stats: [
      { value: '2', label: 'Export formats' },
      { value: 'A4', label: 'Typeset PDF grid' },
    ],
    description:
      'Author structured Markdown notes with live preview and compile them straight into typeset A4 PDF documents or standalone HTML pages.',
    proceduralTheme: 'markdown',
  },

  // --- 16 New Live Tools (15..30) ---
  {
    index: 14,
    id: 'pdf-page-numbers',
    route: '/tools/pdf-page-numbers',
    brand: 'PDF Numberer',
    title: 'Stamp Page Numbers Cleanly',
    headline: ['Paginate', 'with precision.'],
    layout: 'band',
    color: '#D01C35',
    ink: '#FFF3F1',
    fy: 0.5,
    category: 'PDF Tools',
    channels: 'Footer · Offset · 1/N',
    badge: 'PDF',
    stats: [
      { value: '3', label: 'Corner presets' },
      { value: '1-N', label: 'Custom start offset' },
    ],
    description:
      'Add crisp page numbering across every sheet of a PDF document with footer position, label style, and starting number controls.',
    proceduralTheme: 'pdf-numbers',
  },
  {
    index: 15,
    id: 'pdf-metadata',
    route: '/tools/pdf-metadata',
    brand: 'PDF Metadata',
    title: 'Edit or Scrub Document Tags',
    headline: ['Clean tags,', 'control info.'],
    layout: 'side',
    color: '#B3122B',
    ink: '#FFF1F1',
    fy: 0.5,
    category: 'PDF Security',
    channels: 'Scrub · Author · Title',
    badge: 'PDF',
    stats: [
      { value: '5', label: 'Metadata fields' },
      { value: '1-Click', label: 'Privacy scrub' },
    ],
    description:
      'Inspect, update, or strip embedded Title, Author, Subject, Creator, and Keywords metadata from any uploaded PDF.',
    proceduralTheme: 'pdf-meta',
  },
  {
    index: 16,
    id: 'text-to-pdf',
    route: '/tools/text-to-pdf',
    brand: 'Text to PDF',
    title: 'Plain Text Into Print PDF',
    headline: ['Raw notes,', 'typeset print.'],
    layout: 'full',
    color: '#FF5A3C',
    ink: '#FFF6F0',
    fy: 0.5,
    category: 'PDF Converter',
    channels: 'TXT · A4 · Letter',
    badge: 'PDF',
    stats: [
      { value: 'A4', label: 'Calibrated layout' },
      { value: '<30ms', label: 'Instant typeset' },
    ],
    description:
      'Turn plain text notes or uploaded .txt transcripts into clean, auto-paginated PDF documents with header titles and calibrated margins.',
    proceduralTheme: 'text-pdf',
  },
  {
    index: 17,
    id: 'image-convert',
    route: '/tools/image-convert',
    brand: 'Format Convert',
    title: 'PNG, JPG, BMP & TIFF Switch',
    headline: ['Any format,', 'zero friction.'],
    layout: 'band',
    color: '#A3967F',
    ink: '#141414',
    fy: 0.5,
    category: 'Image Tools',
    channels: 'PNG · JPG · BMP · TIFF',
    badge: 'IMG',
    stats: [
      { value: '4', label: 'Raster codecs' },
      { value: '100%', label: 'Alpha flatten option' },
    ],
    description:
      'Transcode images between PNG, JPEG, BMP, and TIFF cleanly with transparent-to-white backdrop flattening when converting to JPEG.',
    proceduralTheme: 'img-convert',
  },
  {
    index: 18,
    id: 'image-crop',
    route: '/tools/image-crop',
    brand: 'Aspect Crop',
    title: 'Precision Ratio Center Crop',
    headline: ['Frame right,', 'every aspect.'],
    layout: 'side',
    color: '#C9A27A',
    ink: '#141414',
    fy: 0.5,
    category: 'Image Tools',
    channels: '1:1 · 16:9 · 4:3 · 4:5',
    badge: 'IMG',
    stats: [
      { value: '4', label: 'Studio aspect presets' },
      { value: 'PNG', label: 'Lossless crop output' },
    ],
    description:
      'Center-crop photos and avatars to exact 1:1 square, 16:9 widescreen, 4:3 editorial, or 4:5 social portrait aspect ratios.',
    proceduralTheme: 'img-crop',
  },
  {
    index: 19,
    id: 'color-palette',
    route: '/tools/color-palette',
    brand: 'Palette Studio',
    title: 'Extract Dominant HEX Swatches',
    headline: ['Sample ink,', 'build tokens.'],
    layout: 'full',
    color: '#7A1020',
    ink: '#FFEDEF',
    fy: 0.5,
    category: 'Image Tools',
    channels: 'HEX · RGB · CSS Vars',
    badge: 'COLOR',
    stats: [
      { value: '6', label: 'Dominant swatches' },
      { value: 'CSS', label: 'Token ready export' },
    ],
    description:
      'Quantize uploaded artwork or brand photos into their top 6 dominant HEX and RGB color swatches ready to copy as CSS variables.',
    proceduralTheme: 'palette',
  },
  {
    index: 20,
    id: 'ai-translator',
    route: '/tools/ai-translator',
    brand: 'AI Translator',
    title: 'Context-Aware Translation',
    headline: ['Speak globally,', 'keep tone.'],
    layout: 'band',
    color: '#D01C35',
    ink: '#FFF3F1',
    fy: 0.5,
    category: 'AI Writing',
    channels: '14+ Languages · Gemini',
    badge: 'AI',
    stats: [
      { value: '14+', label: 'Global languages' },
      { value: 'Gemini', label: 'Nuance preserved' },
    ],
    description:
      'Translate product briefs, UI strings, emails, and articles across 14+ languages while keeping formatting and natural cadence intact.',
    proceduralTheme: 'translator',
  },
  {
    index: 21,
    id: 'ai-rewriter',
    route: '/tools/ai-rewriter',
    brand: 'AI Rewriter',
    title: 'Tone Polish & Grammar Fix',
    headline: ['Sharper copy,', 'zero fluff.'],
    layout: 'side',
    color: '#E5E5E0',
    ink: '#141414',
    fy: 0.5,
    category: 'AI Writing',
    channels: 'Executive · Concise · Fix',
    badge: 'AI',
    stats: [
      { value: '5', label: 'Editorial tones' },
      { value: '1-Pass', label: 'Grammar & clarity' },
    ],
    description:
      'Refine rough paragraphs into crisp executive, friendly, concise, academic, or persuasive prose using server-side Gemini rewriting.',
    proceduralTheme: 'rewriter',
  },
  {
    index: 22,
    id: 'word-counter',
    route: '/tools/word-counter',
    brand: 'Word Counter',
    title: 'Readability & Keyword Density',
    headline: ['Measure prose,', 'hit cadence.'],
    layout: 'full',
    color: '#949291',
    ink: '#111111',
    fy: 0.5,
    category: 'Writing Tools',
    channels: 'Words · Reading Time',
    badge: 'TEXT',
    stats: [
      { value: '0ms', label: 'Live instant metrics' },
      { value: 'Top 6', label: 'Keyword density' },
    ],
    description:
      'Track exact word, character, sentence, and paragraph counts alongside reading time, speaking time, and top keyword frequency.',
    proceduralTheme: 'word-count',
  },
  {
    index: 23,
    id: 'case-converter',
    route: '/tools/case-converter',
    brand: 'Text Case',
    title: 'camelCase, snake_case & Title',
    headline: ['Transform', 'every string.'],
    layout: 'band',
    color: '#FF5A3C',
    ink: '#FFF6F0',
    fy: 0.5,
    category: 'Writing Tools',
    channels: '8 Case Transforms',
    badge: 'TEXT',
    stats: [
      { value: '8', label: 'Naming conventions' },
      { value: 'Multi', label: 'Batch line support' },
    ],
    description:
      'Convert multi-line copy and code identifiers between Title Case, Sentence case, camelCase, snake_case, kebab-case, and CONSTANT_CASE.',
    proceduralTheme: 'case-studio',
  },
  {
    index: 24,
    id: 'json-formatter',
    route: '/tools/json-formatter',
    brand: 'JSON Studio',
    title: 'Format, Minify & Sort Keys',
    headline: ['Clean payloads,', 'valid syntax.'],
    layout: 'side',
    color: '#A3967F',
    ink: '#141414',
    fy: 0.5,
    category: 'Data Tools',
    channels: 'Pretty · Minify · Lint',
    badge: 'DEV',
    stats: [
      { value: '2/4', label: 'Indent & minify' },
      { value: 'A-Z', label: 'Deep key sort' },
    ],
    description:
      'Validate JSON payloads with exact syntax diagnostics, pretty-print or minify whitespace, and recursively sort object keys.',
    proceduralTheme: 'json-dev',
  },
  {
    index: 25,
    id: 'base64-studio',
    route: '/tools/base64-studio',
    brand: 'Base64 Studio',
    title: 'UTF-8 Text & Data URI Encode',
    headline: ['Encode strings,', 'ship data URIs.'],
    layout: 'full',
    color: '#B3122B',
    ink: '#FFF1F1',
    fy: 0.5,
    category: 'Developer Tools',
    channels: 'Encode · Decode · URI',
    badge: 'DEV',
    stats: [
      { value: 'UTF-8', label: 'Unicode safe' },
      { value: 'URI', label: 'Inline asset strings' },
    ],
    description:
      'Encode and decode UTF-8 text safely in Base64, or convert small files and images into copy-ready Data URI strings.',
    proceduralTheme: 'base64',
  },
  {
    index: 26,
    id: 'regex-tester',
    route: '/tools/regex-tester',
    brand: 'Regex Tester',
    title: 'Live Pattern & Capture Match',
    headline: ['Test patterns,', 'verify groups.'],
    layout: 'band',
    color: '#D01C35',
    ink: '#FFF3F1',
    fy: 0.5,
    category: 'Developer Tools',
    channels: 'Flags · Groups · Presets',
    badge: 'DEV',
    stats: [
      { value: 'g/i/m', label: 'Live regex flags' },
      { value: '4', label: 'Verified presets' },
    ],
    description:
      'Test regular expressions in real time with flag toggles, offset indices, capture group readouts, and verified starter patterns.',
    proceduralTheme: 'regex',
  },
  {
    index: 27,
    id: 'diff-checker',
    route: '/tools/diff-checker',
    brand: 'Diff Checker',
    title: 'Side-by-Side Line Comparison',
    headline: ['Spot edits,', 'line by line.'],
    layout: 'side',
    color: '#C9A27A',
    ink: '#141414',
    fy: 0.5,
    category: 'Developer Tools',
    channels: 'LCS Diff · +Add / -Del',
    badge: 'DEV',
    stats: [
      { value: 'LCS', label: 'Exact line diff' },
      { value: '0ms', label: 'Instant comparison' },
    ],
    description:
      'Compare two versions of copy, JSON configs, or code side by side with exact line numbers and highlighted additions and removals.',
    proceduralTheme: 'diff',
  },
  {
    index: 28,
    id: 'hash-generator',
    route: '/tools/hash-generator',
    brand: 'SHA Hasher',
    title: 'Cryptographic File & Text Hash',
    headline: ['Verify bytes,', 'zero trust.'],
    layout: 'full',
    color: '#7A1020',
    ink: '#FFEDEF',
    fy: 0.5,
    category: 'Security Tools',
    channels: 'SHA-256 · SHA-512 · File',
    badge: 'SEC',
    stats: [
      { value: '512b', label: 'Max digest strength' },
      { value: 'WebCrypto', label: 'Native hardware speed' },
    ],
    description:
      'Compute SHA-256, SHA-384, SHA-512, and SHA-1 digests for raw text or uploaded files locally via browser Web Crypto APIs.',
    proceduralTheme: 'hash',
  },
  {
    index: 29,
    id: 'password-generator',
    route: '/tools/password-generator',
    brand: 'Key & Pass Gen',
    title: 'CSPRNG Passwords & API Keys',
    headline: ['High entropy,', 'instant keys.'],
    layout: 'band',
    color: '#E5E5E0',
    ink: '#141414',
    fy: 0.5,
    category: 'Security Tools',
    channels: 'Passphrase · UUID · Token',
    badge: 'SEC',
    stats: [
      { value: '256b', label: 'Token entropy' },
      { value: 'CSPRNG', label: 'Web Crypto source' },
    ],
    description:
      'Generate cryptographically random passwords, diceware passphrases, UUIDv4 IDs, and API secret keys with live entropy calculation.',
    proceduralTheme: 'keygen',
  },

  // --- 10 Authentic Pico Tools Image Tools (31..40) ---
  {
    index: 30,
    id: 'image-resize',
    route: '/tools/image-resize',
    brand: 'Resize Image',
    title: 'Exact Pixel Width & % Scale',
    headline: ['Scale clean,', 'lock ratio.'],
    layout: 'band',
    color: '#D01C35',
    ink: '#FFF3F1',
    fy: 0.5,
    category: 'Image Tools',
    channels: 'W × H · Scale % · Lock',
    badge: 'IMG',
    stats: [
      { value: '4096px', label: 'Max output bound' },
      { value: '1:1', label: 'Aspect ratio lock' },
    ],
    description:
      'Resize images to exact pixel dimensions or percentage presets with optional proportional locking and crisp PNG export.',
    proceduralTheme: 'img-resize',
  },
  {
    index: 31,
    id: 'image-grayscale',
    route: '/tools/image-grayscale',
    brand: 'Black & White',
    title: 'Monochrome Luminance Grade',
    headline: ['Pure mono,', 'deep contrast.'],
    layout: 'side',
    color: '#949291',
    ink: '#111111',
    fy: 0.5,
    category: 'Image Tools',
    channels: 'Mono · Contrast Boost',
    badge: 'IMG',
    stats: [
      { value: '256', label: 'Luminance steps' },
      { value: 'PNG', label: 'Lossless mono export' },
    ],
    description:
      'Strip color channels into calibrated silver-gelatin monochrome with fine contrast punch for editorial and portrait photography.',
    proceduralTheme: 'img-mono',
  },
  {
    index: 32,
    id: 'image-blur',
    route: '/tools/image-blur',
    brand: 'Blur Image',
    title: 'Calibrated Gaussian Privacy Blur',
    headline: ['Soften fields,', 'hide details.'],
    layout: 'full',
    color: '#B3122B',
    ink: '#FFF1F1',
    fy: 0.5,
    category: 'Image Tools',
    channels: 'Gaussian · 1–20 px',
    badge: 'IMG',
    stats: [
      { value: '20px', label: 'Max blur radius' },
      { value: '32-bit', label: 'Alpha preserved' },
    ],
    description:
      'Apply smooth Gaussian blur across photos, UI screenshots, and sensitive plates with adjustable radius strength.',
    proceduralTheme: 'img-blur',
  },
  {
    index: 33,
    id: 'image-pixelate',
    route: '/tools/image-pixelate',
    brand: 'Pixelate Image',
    title: 'Mosaic Block Redaction Grid',
    headline: ['Block noise,', 'mosaic clean.'],
    layout: 'band',
    color: '#D01C35',
    ink: '#FFF3F1',
    fy: 0.5,
    category: 'Image Tools',
    channels: '4–40px Grid · Redact',
    badge: 'IMG',
    stats: [
      { value: '40px', label: 'Max mosaic block' },
      { value: '100%', label: 'Crisp grid edges' },
    ],
    description:
      'Transform full images or screenshots into sharp mosaic pixel blocks to anonymize identifiers or stylize retro sprites.',
    proceduralTheme: 'img-pixelate',
  },
  {
    index: 34,
    id: 'image-sharpen',
    route: '/tools/image-sharpen',
    brand: 'Upscale & Sharpen',
    title: '1.5× / 2× Detail Convolution',
    headline: ['Crisp edges,', 'clean scale.'],
    layout: 'side',
    color: '#FF5A3C',
    ink: '#FFF6F0',
    fy: 0.5,
    category: 'Image Tools',
    channels: '1x · 1.5x · 2x · Kernel',
    badge: 'IMG',
    stats: [
      { value: '2x', label: 'Upscale multiplier' },
      { value: '3×3', label: 'Edge sharpen matrix' },
    ],
    description:
      'Upsample soft web images up to 2× resolution paired with a calibrated 3×3 convolution sharpen filter for crisp edge definition.',
    proceduralTheme: 'img-sharpen',
  },
  {
    index: 35,
    id: 'image-invert',
    route: '/tools/image-invert',
    brand: 'Invert Colors',
    title: 'Instant Photographic Negative',
    headline: ['Flip RGB,', 'negative film.'],
    layout: 'full',
    color: '#7A1020',
    ink: '#FFEDEF',
    fy: 0.5,
    category: 'Image Tools',
    channels: 'RGB Negative · Alpha',
    badge: 'IMG',
    stats: [
      { value: '1-Click', label: 'Channel inversion' },
      { value: 'PNG', label: 'Alpha preserved' },
    ],
    description:
      'Invert red, green, and blue color channels into true dark-mode film negatives while preserving transparent alpha channels.',
    proceduralTheme: 'img-invert',
  },
  {
    index: 36,
    id: 'image-round',
    route: '/tools/image-round',
    brand: 'Round Corners',
    title: 'Transparent Radius & Circle Cut',
    headline: ['Smooth radii,', 'clean alpha.'],
    layout: 'band',
    color: '#D01C35',
    ink: '#FFF3F1',
    fy: 0.5,
    category: 'Image Tools',
    channels: 'Alpha PNG · Avatar Circle',
    badge: 'IMG',
    stats: [
      { value: '50%', label: 'Full circle avatar' },
      { value: '0ms', label: 'Local Canvas clip' },
    ],
    description:
      'Clip any rectangular screenshot or portrait into smooth transparent rounded corners or a clean circular avatar PNG inside your browser.',
    proceduralTheme: 'img-round',
  },
  {
    index: 37,
    id: 'meme-maker',
    route: '/tools/meme-maker',
    brand: 'Meme & Caption',
    title: 'Top & Bottom Bold Impact Type',
    headline: ['Bold type,', 'clean stroke.'],
    layout: 'side',
    color: '#FF5A3C',
    ink: '#FFF6F0',
    fy: 0.5,
    category: 'Image Tools',
    channels: 'Top · Bottom · Outline',
    badge: 'IMG',
    stats: [
      { value: '0ms', label: 'Browser Canvas type' },
      { value: 'PNG', label: 'High-contrast caption' },
    ],
    description:
      'Overlay classic top and bottom display captions with thick obsidian outlines straight onto any uploaded graphic or reaction frame.',
    proceduralTheme: 'img-meme',
  },
  {
    index: 38,
    id: 'image-watermark',
    route: '/tools/image-watermark',
    brand: 'Image Watermark',
    title: 'Angled Center or Tiled Stamp',
    headline: ['Protect frames,', 'stamp opacity.'],
    layout: 'full',
    color: '#B3122B',
    ink: '#FFF1F1',
    fy: 0.5,
    category: 'Image Tools',
    channels: 'Center · Tiled Grid · Alpha',
    badge: 'IMG',
    stats: [
      { value: 'Tiled', label: 'Diagonal grid mode' },
      { value: '100%', label: 'Client privacy' },
    ],
    description:
      'Protect photography proofs and mockups with calibrated translucent diagonal or tiled text stamps rendered locally at full resolution.',
    proceduralTheme: 'img-watermark',
  },
  {
    index: 39,
    id: 'image-metadata',
    route: '/tools/image-metadata',
    brand: 'EXIF & Info Strip',
    title: 'Inspect Dimensions & Clean Re-Encode',
    headline: ['Inspect frame,', 'strip EXIF.'],
    layout: 'band',
    color: '#7A1020',
    ink: '#FFEDEF',
    fy: 0.5,
    category: 'Image Tools',
    channels: 'EXIF Scrub · Pixel Audit',
    badge: 'IMG',
    stats: [
      { value: '0', label: 'Retained camera tags' },
      { value: 'MP', label: 'Exact pixel audit' },
    ],
    description:
      'Audit exact image resolution, aspect ratio, megapixels, and byte footprint—or re-encode into a stripped clean PNG free of camera EXIF tags.',
    proceduralTheme: 'img-meta',
  },

  // --- 10 Dedicated Image Format Converters & Orientation Utilities (41..50) ---
  {
    index: 40,
    id: 'png-to-jpg',
    route: '/tools/png-to-jpg',
    brand: 'PNG to JPG',
    title: 'Fast Lossless-to-JPG Flatten',
    headline: ['PNG frames,', 'clean JPG.'],
    layout: 'band',
    color: '#D01C35',
    ink: '#FFF3F1',
    fy: 0.5,
    category: 'Image Converter',
    channels: 'PNG → JPG · Backdrop',
    badge: 'IMG',
    stats: [
      { value: '100%', label: 'Alpha color flatten' },
      { value: '10–100', label: 'JPEG quality control' },
    ],
    description:
      'Convert transparent or opaque PNG graphics into crisp, web-ready .jpg files with adjustable JPEG quality and custom backdrop fill.',
    proceduralTheme: 'img-convert',
  },
  {
    index: 41,
    id: 'jpg-to-png',
    route: '/tools/jpg-to-png',
    brand: 'JPG to PNG',
    title: 'Zero-Artifact Lossless PNG',
    headline: ['Crisp JPG,', 'true PNG.'],
    layout: 'side',
    color: '#FF5A3C',
    ink: '#FFF6F0',
    fy: 0.5,
    category: 'Image Converter',
    channels: 'JPG → 32-bit PNG',
    badge: 'IMG',
    stats: [
      { value: '32-bit', label: 'Lossless RGBA output' },
      { value: '<35ms', label: 'Direct transcode' },
    ],
    description:
      'Convert .jpg photos into uncompressed, lossless 32-bit PNG files ready for transparent overlays, UI mockups, and clean archival storage.',
    proceduralTheme: 'img-convert',
  },
  {
    index: 42,
    id: 'jpeg-to-png',
    route: '/tools/jpeg-to-png',
    brand: 'JPEG to PNG',
    title: 'Instant JPEG to Lossless PNG',
    headline: ['JPEG in,', 'lossless PNG.'],
    layout: 'full',
    color: '#B3122B',
    ink: '#FFF1F1',
    fy: 0.5,
    category: 'Image Converter',
    channels: 'JPEG → PNG · Lossless',
    badge: 'IMG',
    stats: [
      { value: '0', label: 'Re-compression loss' },
      { value: 'RGBA', label: 'Alpha channel ready' },
    ],
    description:
      'Turn .jpeg camera shots and web graphics into crisp, lossless PNG exports with zero added JPEG compression artifacts.',
    proceduralTheme: 'img-convert',
  },
  {
    index: 43,
    id: 'png-to-jpeg',
    route: '/tools/png-to-jpeg',
    brand: 'PNG to JPEG',
    title: 'Compact .jpeg Photo Export',
    headline: ['Lighter weight,', 'exact .jpeg.'],
    layout: 'band',
    color: '#A3967F',
    ink: '#141414',
    fy: 0.5,
    category: 'Image Converter',
    channels: 'PNG → .jpeg · Quality',
    badge: 'IMG',
    stats: [
      { value: '80%', label: 'Typical size drop' },
      { value: '.jpeg', label: 'Standard photo ext' },
    ],
    description:
      'Convert heavy PNG screenshots and illustrations into compact .jpeg files with custom matte background flattening and quality control.',
    proceduralTheme: 'img-convert',
  },
  {
    index: 44,
    id: 'image-to-webp',
    route: '/tools/image-to-webp',
    brand: 'Image to WebP',
    title: 'Next-Gen Lightweight WebP',
    headline: ['Modern WebP,', 'tiny payloads.'],
    layout: 'side',
    color: '#7A1020',
    ink: '#FFEDEF',
    fy: 0.5,
    category: 'Image Converter',
    channels: 'PNG · JPG → WebP',
    badge: 'IMG',
    stats: [
      { value: '30%+', label: 'Smaller than JPG' },
      { value: '0ms', label: 'Browser Canvas encode' },
    ],
    description:
      'Encode PNG, JPG, JPEG, GIF, or BMP assets directly into lightweight WebP images inside your browser with transparency support.',
    proceduralTheme: 'img-compress',
  },
  {
    index: 45,
    id: 'webp-converter',
    route: '/tools/webp-converter',
    brand: 'WebP to PNG/JPG',
    title: 'Decode WebP Anywhere',
    headline: ['WebP decoded,', 'universal export.'],
    layout: 'full',
    color: '#D01C35',
    ink: '#FFF3F1',
    fy: 0.5,
    category: 'Image Converter',
    channels: 'WebP → PNG · JPG · JPEG',
    badge: 'IMG',
    stats: [
      { value: '3', label: 'Compatible outputs' },
      { value: '100%', label: 'Client-side privacy' },
    ],
    description:
      'Convert modern .webp images back into universally supported PNG, JPG, or JPEG files ready for legacy editors and slides.',
    proceduralTheme: 'img-convert',
  },
  {
    index: 46,
    id: 'svg-to-image',
    route: '/tools/svg-to-image',
    brand: 'SVG to PNG/JPG',
    title: 'Crisp Retina Vector Rasterizer',
    headline: ['Scalable SVG,', 'retina PNG.'],
    layout: 'band',
    color: '#E5E5E0',
    ink: '#141414',
    fy: 0.5,
    category: 'Image Converter',
    channels: 'SVG → 1× / 2× / 3× PNG',
    badge: 'IMG',
    stats: [
      { value: '3×', label: 'Retina scale factor' },
      { value: 'Safe', label: 'Sanitized SVG parser' },
    ],
    description:
      'Rasterize uploaded or pasted SVG logos and icons into sharp 1×, 2×, or 3× high-DPI PNG or JPG images with sanitized vector parsing.',
    proceduralTheme: 'img-crop',
  },
  {
    index: 47,
    id: 'image-to-ico',
    route: '/tools/image-to-ico',
    brand: 'Image to ICO',
    title: 'Favicon & App Icon Builder',
    headline: ['Square frame,', 'crisp .ico.'],
    layout: 'side',
    color: '#C9A27A',
    ink: '#141414',
    fy: 0.5,
    category: 'Image Converter',
    channels: 'PNG · JPG → .ico',
    badge: 'IMG',
    stats: [
      { value: '128px', label: 'Up to 128×128 icon' },
      { value: 'ICO', label: 'Binary favicon header' },
    ],
    description:
      'Generate crisp website favicons and desktop .ico icon files (16×16, 32×32, 48×48, 64×64, or 128×128) directly from any PNG or JPG.',
    proceduralTheme: 'img-round',
  },
  {
    index: 48,
    id: 'gif-converter',
    route: '/tools/gif-converter',
    brand: 'GIF / BMP / TIFF',
    title: 'Legacy & Archival Image Switch',
    headline: ['GIF, BMP, TIFF', 'to any raster.'],
    layout: 'full',
    color: '#949291',
    ink: '#111111',
    fy: 0.5,
    category: 'Image Converter',
    channels: 'GIF · BMP · TIFF ↔ PNG/JPG',
    badge: 'IMG',
    stats: [
      { value: '5', label: 'Raster codecs' },
      { value: 'TIFF', label: 'Print archival support' },
    ],
    description:
      'Convert GIF, BMP, and TIFF graphics into modern PNG or JPG formats—or turn web images back into uncompressed BMP or archival TIFF.',
    proceduralTheme: 'img-convert',
  },
  {
    index: 49,
    id: 'image-rotate',
    route: '/tools/image-rotate',
    brand: 'Rotate & Flip',
    title: '90° Step Turn & Mirror Axis',
    headline: ['Turn 90° clean,', 'mirror axis.'],
    layout: 'band',
    color: '#FF5A3C',
    ink: '#FFF6F0',
    fy: 0.5,
    category: 'Image Tools',
    channels: '90° · 180° · 270° · Flip',
    badge: 'IMG',
    stats: [
      { value: '90°', label: 'Exact step rotation' },
      { value: 'H / V', label: 'Lossless mirror flip' },
    ],
    description:
      'Fix sideways phone photos or mirror product shots cleanly with exact 90°/180°/270° rotation and horizontal or vertical axis flips.',
    proceduralTheme: 'img-resize',
  },
];

export const HERO_TOOLS: ToolSpec[] = TOOLS.slice(0, 14);
