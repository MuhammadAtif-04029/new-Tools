import { useEffect, useState } from 'react';
import { ToolSpec } from '../data/tools';
import {
  analyzeTextReadability,
  computeDigestHex,
  computeLineDiff,
  convertTextCase,
  decodeUtf8Base64,
  encodeUtf8Base64,
  formatJsonPayload,
  generateSecureSecret,
  runRegexTest,
  TextCaseMode,
} from '../lib/clientToolEngines';
import {
  applyMemeTextCanvas,
  applyRoundedCornersCanvas,
  applyWatermarkCanvas,
  convertCanvasImageFormat,
  convertImageToIcoCanvas,
  normalizeRasterImageFileForServer,
  rasterizeSvgToImage,
  runFastBrowserImageTool,
} from '../lib/clientImageTools';
import { ApiHtmlFallbackError, safeFetchJson } from '../lib/safeFetch';
import { generateClientSample, runClientFallbackTool } from '../lib/clientFallbackTools';
import {
  base64ToBlob,
  base64ToFile,
  downloadBlob,
  fetchSampleCached,
  formatBytes,
  uint8ToBase64,
} from '../lib/browserUtils';
import type { RenderedPdfPage } from '../lib/pdfToPicture';

export interface ExtraToolResult {
  filename?: string;
  mimeType?: string;
  base64?: string;
  previewPngBase64?: string;
  text?: string;
  meta?: Record<string, string | number | boolean>;
  swatches?: string[];
  diffLines?: ReturnType<typeof computeLineDiff>['lines'];
  pages?: RenderedPdfPage[];
}

export function ExtraToolWorkspace({
  tool,
  onRunRecorded,
}: {
  tool: ToolSpec;
  onRunRecorded?: (tool: ToolSpec) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExtraToolResult | null>(null);
  const [copied, setCopied] = useState(false);

  // Server tool params
  const [numPosition, setNumPosition] = useState<'bottom-center' | 'bottom-right' | 'top-right'>('bottom-center');
  const [numFormat, setNumFormat] = useState<'page-of-total' | 'numeric' | 'padded'>('page-of-total');
  const [numStart, setNumStart] = useState(1);

  const [metaMode, setMetaMode] = useState<'scrub' | 'update' | 'inspect'>('scrub');
  const [metaTitle, setMetaTitle] = useState('Pico Tools Export');
  const [metaAuthor, setMetaAuthor] = useState('');
  const [metaSubject, setMetaSubject] = useState('');

  const [txtTitle, setTxtTitle] = useState('Field Release Notes');
  const [txtBody, setTxtBody] = useState(
    'Quarterly telemetry digest.\n\n1. Zero persistence on server disk.\n2. Instant clean A4 pagination.'
  );
  const [txtPageSize, setTxtPageSize] = useState<'A4' | 'Letter'>('A4');

  const [imgTargetFmt, setImgTargetFmt] = useState<'png' | 'jpeg' | 'bmp' | 'tiff'>('jpeg');
  const [cropRatio, setCropRatio] = useState<'1:1' | '16:9' | '4:3' | '4:5'>('1:1');

  const [transText, setTransText] = useState('Zero watermarks, zero sign-ups: upload, process, and download cleanly.');
  const [transLang, setTransLang] = useState('Spanish');

  const [rewriteText, setRewriteText] = useState(
    'We want to make sure users can convert files fast and without any complicated steps or annoying ads getting in their way.'
  );
  const [rewriteTone, setRewriteTone] = useState('Executive & Crisp');

  // Client engine params
  const [wordInput, setWordInput] = useState(
    'Pico Tools ships forty focused file utilities engineered for speed and privacy. Every upload runs inside memory buffers with zero watermarks.'
  );
  const [caseInput, setCaseInput] = useState('pico tools file suite\nZero Watermarks Enabled');
  const [caseMode, setCaseMode] = useState<TextCaseMode>('camel');

  const [jsonInput, setJsonInput] = useState('{"service":"picotools","tools":40,"ephemeral":true,"codecs":["pdf-lib","jimp"]}');
  const [jsonIndent, setJsonIndent] = useState(2);
  const [jsonSort, setJsonSort] = useState(false);

  const [b64Mode, setB64Mode] = useState<'encode' | 'decode'>('encode');
  const [b64Input, setB64Input] = useState('Hello from Pico Tools Studio!');

  const [regexPattern, setRegexPattern] = useState('([A-Za-z]+)-(\\d+)');
  const [regexFlags, setRegexFlags] = useState('g');
  const [regexSample, setRegexSample] = useState('Ticket PDF-104 and IMG-209 verified cleanly.');

  const [diffLeft, setDiffLeft] = useState('port: 3000\ncodec: pdf-lib\nwatermark: enabled\ncache: false');
  const [diffRight, setDiffRight] = useState('port: 3000\ncodec: pdf-lib\nwatermark: disabled\nephemeral: true');

  const [hashAlgo, setHashAlgo] = useState<'SHA-256' | 'SHA-384' | 'SHA-512' | 'SHA-1'>('SHA-256');
  const [hashInput, setHashInput] = useState('picotools-ephemeral-payload');

  const [passMode, setPassMode] = useState<'password' | 'passphrase' | 'uuid' | 'token'>('password');
  const [passLength, setPassLength] = useState(20);
  const [passUpper, setPassUpper] = useState(true);
  const [passNums, setPassNums] = useState(true);
  const [passSymbols, setPassSymbols] = useState(true);

  // 10 New Image Tools state
  const [resizeMode, setResizeMode] = useState<'dimensions' | 'scale'>('dimensions');
  const [resizeWidth, setResizeWidth] = useState(640);
  const [resizeHeight, setResizeHeight] = useState(480);
  const [resizeLock, setResizeLock] = useState(true);
  const [resizeScale, setResizeScale] = useState(50);

  const [grayContrast, setGrayContrast] = useState(0.15);
  const [blurRadius, setBlurRadius] = useState(8);
  const [pixelSize, setPixelSize] = useState(14);
  const [sharpenScale, setSharpenScale] = useState(1.5);

  const [roundRadius, setRoundRadius] = useState(16);
  const [roundCircle, setRoundCircle] = useState(false);

  const [memeTop, setMemeTop] = useState('ZERO WATERMARKS');
  const [memeBottom, setMemeBottom] = useState('PICO TOOLS STUDIO');
  const [memeCaps, setMemeCaps] = useState(true);

  const [imgWmText, setImgWmText] = useState('PICO TOOLS PROOF');
  const [imgWmOpacity, setImgWmOpacity] = useState(0.35);
  const [imgWmColor, setImgWmColor] = useState('#FFFFFF');
  const [imgWmTiled, setImgWmTiled] = useState(true);

  const [exifStrip, setExifStrip] = useState(true);

  // 10 Dedicated Image Converter & Orientation Tools state
  const [jpegQuality, setJpegQuality] = useState(90);
  const [matteBgColor, setMatteBgColor] = useState('#FFFFFF');
  const [webpTargetFmt, setWebpTargetFmt] = useState<'png' | 'jpg' | 'jpeg'>('png');
  const [svgInput, setSvgInput] = useState(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240" viewBox="0 0 400 240"><rect width="400" height="240" rx="24" fill="#151112"/><circle cx="200" cy="120" r="76" fill="#D01C35"/><rect x="160" y="102" width="80" height="36" rx="8" fill="#F5F3F2"/></svg>'
  );
  const [svgTargetFmt, setSvgTargetFmt] = useState<'png' | 'jpg'>('png');
  const [svgScale, setSvgScale] = useState<1 | 2 | 3>(2);
  const [icoSize, setIcoSize] = useState<16 | 32 | 48 | 64 | 128>(64);
  const [gifTargetFmt, setGifTargetFmt] = useState<'png' | 'jpg' | 'gif' | 'bmp' | 'tiff'>('png');
  const [rotateAngle, setRotateAngle] = useState<'0' | '90' | '180' | '270'>('90');
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [rotateFormat, setRotateFormat] = useState<'png' | 'jpg'>('png');
  const [pdfPicFormat, setPdfPicFormat] = useState<'png' | 'jpg' | 'webp'>('png');
  const [pdfPicScale, setPdfPicScale] = useState<1 | 2 | 3>(2);
  const [pdfPicRanges, setPdfPicRanges] = useState('all');
  const [pdfPicQuality, setPdfPicQuality] = useState(92);

  useEffect(() => {
    setFiles([]);
    setError(null);
    setResult(null);
    setCopied(false);
    setLoading(false);
  }, [tool.id]);

  const isConverterTool = [
    'png-to-jpg',
    'jpg-to-png',
    'jpeg-to-png',
    'png-to-jpeg',
    'image-to-webp',
    'webp-converter',
    'svg-to-image',
    'image-to-ico',
    'gif-converter',
    'image-rotate',
  ].includes(tool.id);

  const isNewImageTool =
    [
      'image-resize',
      'image-grayscale',
      'image-blur',
      'image-pixelate',
      'image-sharpen',
      'image-invert',
      'image-round',
      'meme-maker',
      'image-watermark',
      'image-metadata',
    ].includes(tool.id) || isConverterTool;

  const needsFileUpload =
    [
      'pdf-page-numbers',
      'pdf-metadata',
      'pdf-to-image',
      'image-convert',
      'image-crop',
      'color-palette',
    ].includes(tool.id) ||
    (isNewImageTool && tool.id !== 'svg-to-image');

  const supportsOptionalFile = [
    'text-to-pdf',
    'base64-studio',
    'hash-generator',
    'svg-to-image',
  ].includes(tool.id);

  const acceptsFile =
    tool.id === 'pdf-page-numbers' || tool.id === 'pdf-metadata' || tool.id === 'pdf-to-image'
      ? '.pdf,application/pdf'
      : tool.id === 'svg-to-image'
        ? '.svg,image/svg+xml'
        : tool.id === 'image-to-webp' || tool.id === 'webp-converter' || tool.id === 'image-to-ico'
          ? 'image/png,image/jpeg,image/webp,image/gif,image/bmp,image/svg+xml'
          : tool.id === 'image-convert' ||
              tool.id === 'image-crop' ||
              tool.id === 'color-palette' ||
              isNewImageTool
            ? 'image/png,image/jpeg,image/webp,image/bmp,image/gif,image/tiff,image/svg+xml,image/avif'
            : tool.id === 'text-to-pdf'
              ? '.txt,.md,text/plain,text/markdown'
              : '*/*';

  async function handleLoadSample() {
    setError(null);
    setSampleLoading(true);
    try {
      const kind =
        tool.id === 'pdf-page-numbers' || tool.id === 'pdf-metadata' || tool.id === 'pdf-to-image'
          ? 'pdf'
          : tool.id === 'text-to-pdf'
            ? 'txt'
            : tool.id === 'jpg-to-png' || tool.id === 'jpeg-to-png'
              ? 'jpg'
              : tool.id === 'svg-to-image'
                ? 'svg'
                : 'image';
      const res = await fetchSampleCached(kind, generateClientSample);
      if (tool.id === 'text-to-pdf' && res.text) {
        setTxtBody(res.text);
      } else if (tool.id === 'svg-to-image' && res.text) {
        setSvgInput(res.text);
        if (res.base64 && res.filename && res.mimeType) {
          setFiles([base64ToFile(res.base64, res.filename, res.mimeType)]);
        }
      } else if (res.base64 && res.filename && res.mimeType) {
        setFiles([base64ToFile(res.base64, res.filename, res.mimeType)]);
      }
    } catch {
      setError('Could not load sample payload.');
    } finally {
      setSampleLoading(false);
    }
  }

  async function handleRun(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);

    try {
      // Client-side tools
      if (tool.id === 'word-counter') {
        const stats = analyzeTextReadability(wordInput);
        const summary = [
          `Words: ${stats.words}`,
          `Characters: ${stats.characters} (${stats.charactersNoSpaces} non-space)`,
          `Sentences: ${stats.sentences} · Paragraphs: ${stats.paragraphs}`,
          `Reading time: ~${stats.readingMinutes} min · Speaking time: ~${stats.speakingMinutes} min`,
          stats.topKeywords.length > 0
            ? `Top keywords: ${stats.topKeywords.map((k) => `${k.word} (${k.count})`).join(', ')}`
            : 'Top keywords: (none)',
        ].join('\n');
        setResult({
          filename: 'readability-report.txt',
          mimeType: 'text/plain',
          text: summary,
          meta: { wordCount: stats.words },
        });
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'case-converter') {
        const converted = convertTextCase(caseInput, caseMode);
        setResult({
          filename: `converted-${caseMode}.txt`,
          mimeType: 'text/plain',
          text: converted,
          meta: { mode: caseMode },
        });
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'json-formatter') {
        const out = formatJsonPayload(jsonInput, { indent: jsonIndent, sortKeys: jsonSort });
        if (!out.ok) throw new Error(out.error);
        setResult({
          filename: 'formatted.json',
          mimeType: 'application/json',
          text: out.output,
          meta: { keys: out.keys },
        });
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'base64-studio') {
        if (files[0] && b64Mode === 'encode') {
          const buf = new Uint8Array(await files[0].arrayBuffer());
          const b64 = uint8ToBase64(buf);
          const dataUri = `data:${files[0].type || 'application/octet-stream'};base64,${b64}`;
          setResult({
            filename: `${files[0].name}.base64.txt`,
            mimeType: 'text/plain',
            text: dataUri,
            meta: { sizeBytes: dataUri.length },
          });
        } else if (b64Mode === 'encode') {
          const textOut = encodeUtf8Base64(b64Input);
          setResult({
            filename: 'encoded-base64.txt',
            mimeType: 'text/plain',
            text: textOut,
            meta: { chars: textOut.length },
          });
        } else {
          let rawB64 = b64Input;
          if (!rawB64.trim() && files[0]) {
            rawB64 = await files[0].text();
          }
          if (!rawB64.trim()) throw new Error('Paste a Base64 string or upload a .txt file to decode.');
          let textOut: string;
          try {
            textOut = decodeUtf8Base64(rawB64);
          } catch {
            throw new Error('Input is not valid Base64 text.');
          }
          setResult({
            filename: 'decoded.txt',
            mimeType: 'text/plain',
            text: textOut,
            meta: { chars: textOut.length },
          });
        }
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'regex-tester') {
        if (!regexPattern) {
          throw new Error('Enter a regular expression pattern to test.');
        }
        const res = runRegexTest(regexPattern, regexFlags, regexSample);
        if (!res.ok) throw new Error(res.error);
        const textOut =
          res.matches.length === 0
            ? 'No matches found.'
            : res.matches
                .map(
                  (m, i) =>
                    `#${i + 1} @ index ${m.index}: "${m.match}"${
                      m.groups.length ? `  groups=[${m.groups.join(', ')}]` : ''
                    }`
                )
                .join('\n');
        setResult({
          filename: 'regex-matches.txt',
          mimeType: 'text/plain',
          text: textOut,
          meta: { matches: res.matches.length },
        });
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'diff-checker') {
        const diff = computeLineDiff(diffLeft, diffRight);
        const summary = `+${diff.added} added · -${diff.removed} removed · ${diff.unchanged} unchanged`;
        const plain = diff.lines
          .map((l) => `${l.type === 'add' ? '+ ' : l.type === 'remove' ? '- ' : '  '}${l.line}`)
          .join('\n');
        setResult({
          filename: 'diff-patch.txt',
          mimeType: 'text/plain',
          text: `${summary}\n\n${plain}`,
          diffLines: diff.lines,
          meta: { added: diff.added, removed: diff.removed },
        });
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'hash-generator') {
        const bytes = files[0]
          ? new Uint8Array(await files[0].arrayBuffer())
          : new TextEncoder().encode(hashInput);
        const hex = await computeDigestHex(hashAlgo, bytes);
        setResult({
          filename: `${hashAlgo.toLowerCase()}.txt`,
          mimeType: 'text/plain',
          text: `${hashAlgo}: ${hex}`,
          meta: { bytes: bytes.length, algorithm: hashAlgo },
        });
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'password-generator') {
        const gen = generateSecureSecret({
          mode: passMode,
          length: passLength,
          uppercase: passUpper,
          numbers: passNums,
          symbols: passSymbols,
        });
        setResult({
          filename: 'generated-secret.txt',
          mimeType: 'text/plain',
          text: `${gen.value}\n\nEntropy: ~${gen.entropyBits} bits (${passMode})`,
          meta: { entropyBits: gen.entropyBits },
        });
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'image-round') {
        if (!files[0]) throw new Error('Please upload an image or click "Load sample".');
        const out = await applyRoundedCornersCanvas(files[0], {
          radiusPercent: roundRadius,
          circleMask: roundCircle,
        });
        setResult(out);
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'meme-maker') {
        if (!files[0]) throw new Error('Please upload an image or click "Load sample".');
        const out = await applyMemeTextCanvas(files[0], {
          topText: memeTop,
          bottomText: memeBottom,
          uppercase: memeCaps,
        });
        setResult(out);
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'image-watermark') {
        if (!files[0]) throw new Error('Please upload an image or click "Load sample".');
        const out = await applyWatermarkCanvas(files[0], {
          text: imgWmText,
          opacity: imgWmOpacity,
          color: imgWmColor,
          tiled: imgWmTiled,
        });
        setResult(out);
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'image-to-webp') {
        if (!files[0]) throw new Error('Please upload an image or click "Load sample".');
        const out = await convertCanvasImageFormat(files[0], {
          target: 'webp',
          quality: jpegQuality,
        });
        setResult(out);
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'webp-converter') {
        if (!files[0]) throw new Error('Please upload a WebP or raster image or click "Load sample".');
        const out = await convertCanvasImageFormat(files[0], {
          target: webpTargetFmt,
          quality: jpegQuality,
          bgColor: matteBgColor,
        });
        setResult(out);
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'svg-to-image') {
        const markup = files[0] ? await files[0].text() : svgInput;
        const out = await rasterizeSvgToImage(markup, {
          target: svgTargetFmt,
          scale: svgScale,
          bgColor: matteBgColor,
          filename: files[0]?.name,
        });
        setResult(out);
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'image-to-ico') {
        if (!files[0]) throw new Error('Please upload an image or click "Load sample".');
        const out = await convertImageToIcoCanvas(files[0], icoSize);
        setResult(out);
        onRunRecorded?.(tool);
        return;
      }

      if (tool.id === 'pdf-to-image') {
        if (!files[0]) throw new Error('Please upload a PDF file or click "Load sample".');
        const { renderPdfToPictures } = await import('../lib/pdfToPicture');
        const out = await renderPdfToPictures(files[0], {
          format: pdfPicFormat,
          scale: pdfPicScale,
          ranges: pdfPicRanges,
          quality: pdfPicQuality,
        });
        setResult(out);
        onRunRecorded?.(tool);
        return;
      }

      // Server-side tools
      if (needsFileUpload && !files[0]) {
        throw new Error('Please upload a file or click "Load sample".');
      }
      if (tool.id === 'text-to-pdf' && !files[0] && !txtBody.trim()) {
        throw new Error('Enter plain text or upload a .txt file to convert.');
      }
      if (tool.id === 'ai-translator' && !transText.trim()) {
        throw new Error('Paste text to translate first.');
      }
      if (tool.id === 'ai-rewriter' && !rewriteText.trim()) {
        throw new Error('Paste draft text to rewrite first.');
      }

      const safeNumStart = Number.isFinite(numStart) && numStart >= 1 ? Math.round(numStart) : 1;
      const safeResizeW = Number.isFinite(resizeWidth) && resizeWidth >= 16 ? Math.round(resizeWidth) : 640;
      const safeResizeH = Number.isFinite(resizeHeight) && resizeHeight >= 16 ? Math.round(resizeHeight) : 480;

      const jimpTools = [
        'image-convert',
        'image-crop',
        'color-palette',
        'image-resize',
        'image-grayscale',
        'image-blur',
        'image-pixelate',
        'image-sharpen',
        'image-invert',
        'image-metadata',
        'png-to-jpg',
        'png-to-jpeg',
        'jpg-to-png',
        'jpeg-to-png',
        'gif-converter',
        'image-rotate',
      ];

      let fallbackBody: Record<string, unknown> = {};
      if (tool.id === 'pdf-page-numbers') {
        fallbackBody = { position: numPosition, format: numFormat, startAt: safeNumStart };
      } else if (tool.id === 'pdf-metadata') {
        fallbackBody = { mode: metaMode, title: metaTitle, author: metaAuthor, subject: metaSubject };
      } else if (tool.id === 'text-to-pdf') {
        fallbackBody = { title: txtTitle, text: txtBody, pageSize: txtPageSize };
      } else if (tool.id === 'image-convert') {
        fallbackBody = { target: imgTargetFmt };
      } else if (tool.id === 'png-to-jpg' || tool.id === 'png-to-jpeg') {
        fallbackBody = { quality: jpegQuality, bgHex: matteBgColor };
      } else if (tool.id === 'gif-converter') {
        fallbackBody = { target: gifTargetFmt };
      } else if (tool.id === 'image-rotate') {
        fallbackBody = { angle: rotateAngle, flipH, flipV, format: rotateFormat };
      } else if (tool.id === 'image-crop') {
        fallbackBody = { ratio: cropRatio };
      } else if (tool.id === 'image-resize') {
        fallbackBody =
          resizeMode === 'scale'
            ? { scalePercent: resizeScale }
            : { width: safeResizeW, height: safeResizeH, lockAspect: resizeLock };
      } else if (tool.id === 'image-grayscale') {
        fallbackBody = { contrast: grayContrast };
      } else if (tool.id === 'image-blur') {
        fallbackBody = { radius: blurRadius };
      } else if (tool.id === 'image-pixelate') {
        fallbackBody = { blockSize: pixelSize };
      } else if (tool.id === 'image-sharpen') {
        fallbackBody = { scale: sharpenScale };
      } else if (tool.id === 'image-metadata') {
        fallbackBody = { strip: exifStrip };
      }

      if (files[0] && jimpTools.includes(tool.id)) {
        const fastRes = await runFastBrowserImageTool(tool.id, files[0], fallbackBody);
        if (fastRes) {
          setResult(fastRes);
          onRunRecorded?.(tool);
          return;
        }
      }

      let uploadFile = files[0];
      if (uploadFile && jimpTools.includes(tool.id)) {
        uploadFile = await normalizeRasterImageFileForServer(uploadFile);
      }

      let data: ExtraToolResult;

      if (tool.id === 'ai-translator') {
        fallbackBody = { text: transText, targetLanguage: transLang };
        data = await safeFetchJson<ExtraToolResult>('/api/tools/ai-translator', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fallbackBody),
        });
      } else if (tool.id === 'ai-rewriter') {
        fallbackBody = { text: rewriteText, tone: rewriteTone };
        data = await safeFetchJson<ExtraToolResult>('/api/tools/ai-rewriter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fallbackBody),
        });
      } else {
        const fd = new FormData();
        if (uploadFile) fd.append('file', uploadFile);
        for (const [k, v] of Object.entries(fallbackBody)) {
          fd.append(k, String(v));
        }

        try {
          data = await safeFetchJson<ExtraToolResult>(`/api/tools/${tool.id}`, {
            method: 'POST',
            body: fd,
          });
        } catch (err) {
          if (err instanceof ApiHtmlFallbackError) {
            const fallbackRes = await runClientFallbackTool(tool.id, {
              files: uploadFile ? [uploadFile] : [],
              body: fallbackBody,
            });
            if (!fallbackRes) {
              throw new Error(
                'This AI tool requires the backend server API, which is temporarily unavailable on this host.'
              );
            }
            data = fallbackRes;
          } else {
            throw err;
          }
        }
      }

      if (tool.id === 'color-palette' && typeof data.text === 'string') {
        const hexMatches = data.text.match(/#[0-9A-F]{6}/gi) || [];
        data.swatches = Array.from(new Set(hexMatches));
      }
      if (tool.id === 'pdf-metadata' && metaMode === 'inspect' && data.meta && !data.text) {
        data.text = Object.entries(data.meta)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\n');
      }
      setResult(data);
      onRunRecorded?.(tool);
    } catch (err) {
      if (err instanceof ApiHtmlFallbackError) {
        setError(
          'This AI tool requires the backend server API, which is temporarily unavailable on this host.'
        );
      } else {
        setError(err instanceof Error ? err.message : 'Something went wrong.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="vx-tool-box" onSubmit={handleRun}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold tracking-tight text-[var(--mute)]">
          Live Tool Workspace
        </span>
        {(needsFileUpload || tool.id === 'text-to-pdf' || tool.id === 'svg-to-image') && (
          <button
            type="button"
            className="vx-btn-soft"
            onClick={handleLoadSample}
            disabled={sampleLoading}
          >
            {sampleLoading ? 'Loading…' : 'Load sample'}
          </button>
        )}
      </div>

      {(needsFileUpload || supportsOptionalFile) && (
        <div className="vx-dropzone">
          <label className="block cursor-pointer text-[13px] font-medium">
            <span>
              {files.length > 0
                ? `${files[0].name} (${formatBytes(files[0].size)})`
                : supportsOptionalFile
                  ? 'Optional: drop or choose a file (or use text below)'
                  : 'Drop or select a file'}
            </span>
            <input
              type="file"
              accept={acceptsFile}
              className="sr-only"
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (picked.length > 0) {
                  setFiles([picked[0]]);
                  setResult(null);
                  setError(null);
                }
              }}
            />
          </label>
        </div>
      )}

      {tool.id === 'pdf-page-numbers' && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            <span>Position</span>
            <select
              className="vx-input"
              value={numPosition}
              onChange={(e) => setNumPosition(e.target.value as typeof numPosition)}
            >
              <option value="bottom-center">Bottom Center</option>
              <option value="bottom-right">Bottom Right</option>
              <option value="top-right">Top Right</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            <span>Style</span>
            <select
              className="vx-input"
              value={numFormat}
              onChange={(e) => setNumFormat(e.target.value as typeof numFormat)}
            >
              <option value="page-of-total">Page 1 of N</option>
              <option value="numeric">1, 2, 3</option>
              <option value="padded">01, 02</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            <span>Start #</span>
            <input
              type="number"
              min={1}
              className="vx-input"
              value={numStart}
              onChange={(e) => setNumStart(Number(e.target.value || 1))}
            />
          </label>
        </div>
      )}

      {tool.id === 'pdf-metadata' && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            <span>Action</span>
            <select
              className="vx-input"
              value={metaMode}
              onChange={(e) => setMetaMode(e.target.value as typeof metaMode)}
            >
              <option value="scrub">Scrub All Tracking Metadata</option>
              <option value="inspect">Inspect Embedded Tags</option>
              <option value="update">Update Title / Author / Subject</option>
            </select>
          </label>
          {metaMode === 'update' && (
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                className="vx-input"
                placeholder="Document Title"
                value={metaTitle}
                onChange={(e) => setMetaTitle(e.target.value)}
              />
              <input
                type="text"
                className="vx-input"
                placeholder="Author"
                value={metaAuthor}
                onChange={(e) => setMetaAuthor(e.target.value)}
              />
              <input
                type="text"
                className="vx-input col-span-2"
                placeholder="Subject"
                value={metaSubject}
                onChange={(e) => setMetaSubject(e.target.value)}
              />
            </div>
          )}
        </div>
      )}

      {tool.id === 'text-to-pdf' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              className="vx-input"
              placeholder="Document heading"
              value={txtTitle}
              onChange={(e) => setTxtTitle(e.target.value)}
            />
            <select
              className="vx-input"
              value={txtPageSize}
              onChange={(e) => setTxtPageSize(e.target.value as typeof txtPageSize)}
            >
              <option value="A4">A4 Print Sheet</option>
              <option value="Letter">US Letter</option>
            </select>
          </div>
          <textarea
            className="vx-input min-h-[100px]"
            value={txtBody}
            onChange={(e) => setTxtBody(e.target.value)}
            placeholder="Paste plain text notes..."
          />
        </div>
      )}

      {tool.id === 'image-convert' && (
        <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
          <span>Target Output Format</span>
          <select
            className="vx-input"
            value={imgTargetFmt}
            onChange={(e) => setImgTargetFmt(e.target.value as typeof imgTargetFmt)}
          >
            <option value="jpeg">JPEG (.jpg — flattened white backdrop)</option>
            <option value="png">PNG (.png — lossless alpha)</option>
            <option value="bmp">BMP (.bmp — uncompressed)</option>
            <option value="tiff">TIFF (.tiff — archival raster)</option>
          </select>
        </label>
      )}

      {tool.id === 'image-crop' && (
        <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
          <span>Target Aspect Ratio</span>
          <select
            className="vx-input"
            value={cropRatio}
            onChange={(e) => setCropRatio(e.target.value as typeof cropRatio)}
          >
            <option value="1:1">1:1 Square Avatar</option>
            <option value="16:9">16:9 Widescreen Frame</option>
            <option value="4:3">4:3 Editorial Card</option>
            <option value="4:5">4:5 Portrait Post</option>
          </select>
        </label>
      )}

      {tool.id === 'ai-translator' && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            <span>Target Language</span>
            <select
              className="vx-input"
              value={transLang}
              onChange={(e) => setTransLang(e.target.value)}
            >
              {[
                'Spanish',
                'French',
                'German',
                'Italian',
                'Portuguese',
                'Arabic',
                'Urdu',
                'Hindi',
                'Japanese',
                'Korean',
                'Chinese (Simplified)',
                'Turkish',
                'Dutch',
                'Polish',
              ].map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </label>
          <textarea
            className="vx-input min-h-[96px]"
            value={transText}
            onChange={(e) => setTransText(e.target.value)}
            placeholder="Paste text to translate…"
          />
        </div>
      )}

      {tool.id === 'ai-rewriter' && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            <span>Target Tone</span>
            <select
              className="vx-input"
              value={rewriteTone}
              onChange={(e) => setRewriteTone(e.target.value)}
            >
              <option value="Executive & Crisp">Executive &amp; Crisp</option>
              <option value="Friendly & Warm">Friendly &amp; Warm</option>
              <option value="Ultra-Concise">Ultra-Concise</option>
              <option value="Academic & Formal">Academic &amp; Formal</option>
              <option value="Persuasive Marketing">Persuasive Marketing</option>
            </select>
          </label>
          <textarea
            className="vx-input min-h-[96px]"
            value={rewriteText}
            onChange={(e) => setRewriteText(e.target.value)}
            placeholder="Paste rough draft to rewrite…"
          />
        </div>
      )}

      {tool.id === 'word-counter' && (
        <textarea
          className="vx-input min-h-[112px]"
          value={wordInput}
          onChange={(e) => setWordInput(e.target.value)}
          placeholder="Paste article or notes to inspect readability…"
        />
      )}

      {tool.id === 'case-converter' && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            <span>Transform Case</span>
            <select
              className="vx-input"
              value={caseMode}
              onChange={(e) => setCaseMode(e.target.value as TextCaseMode)}
            >
              <option value="camel">camelCase</option>
              <option value="snake">snake_case</option>
              <option value="kebab">kebab-case</option>
              <option value="constant">CONSTANT_CASE</option>
              <option value="title">Title Case</option>
              <option value="sentence">Sentence case</option>
              <option value="upper">UPPERCASE</option>
              <option value="lower">lowercase</option>
            </select>
          </label>
          <textarea
            className="vx-input min-h-[92px]"
            value={caseInput}
            onChange={(e) => setCaseInput(e.target.value)}
          />
        </div>
      )}

      {tool.id === 'json-formatter' && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--mute)]">
            <select
              className="vx-input w-44"
              value={jsonIndent}
              onChange={(e) => setJsonIndent(Number(e.target.value))}
            >
              <option value={2}>Pretty (2 spaces)</option>
              <option value={4}>Pretty (4 spaces)</option>
              <option value={0}>Minified</option>
            </select>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={jsonSort}
                onChange={(e) => setJsonSort(e.target.checked)}
              />
              <span>Sort keys A–Z</span>
            </label>
          </div>
          <textarea
            className="vx-input min-h-[104px] font-mono text-[12px]"
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
          />
        </div>
      )}

      {tool.id === 'base64-studio' && (
        <div className="flex flex-col gap-2">
          <select
            className="vx-input"
            value={b64Mode}
            onChange={(e) => setB64Mode(e.target.value as 'encode' | 'decode')}
          >
            <option value="encode">Encode UTF-8 / File to Base64</option>
            <option value="decode">Decode Base64 String to UTF-8</option>
          </select>
          <textarea
            className="vx-input min-h-[90px] font-mono text-[12px]"
            value={b64Input}
            onChange={(e) => setB64Input(e.target.value)}
            placeholder={b64Mode === 'encode' ? 'Enter plain text…' : 'Paste Base64 string…'}
          />
        </div>
      )}

      {tool.id === 'regex-tester' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              className="vx-input col-span-2 font-mono text-[12px]"
              value={regexPattern}
              onChange={(e) => setRegexPattern(e.target.value)}
              placeholder="Regex pattern"
            />
            <input
              type="text"
              className="vx-input font-mono text-[12px]"
              value={regexFlags}
              onChange={(e) => setRegexFlags(e.target.value)}
              placeholder="Flags (gim)"
            />
          </div>
          <textarea
            className="vx-input min-h-[84px] font-mono text-[12px]"
            value={regexSample}
            onChange={(e) => setRegexSample(e.target.value)}
            placeholder="Test input string…"
          />
        </div>
      )}

      {tool.id === 'diff-checker' && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-[11px] text-[var(--mute)]">
            <span>Original</span>
            <textarea
              className="vx-input min-h-[92px] font-mono text-[12px]"
              value={diffLeft}
              onChange={(e) => setDiffLeft(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[var(--mute)]">
            <span>Modified</span>
            <textarea
              className="vx-input min-h-[92px] font-mono text-[12px]"
              value={diffRight}
              onChange={(e) => setDiffRight(e.target.value)}
            />
          </label>
        </div>
      )}

      {tool.id === 'hash-generator' && (
        <div className="flex flex-col gap-2">
          <select
            className="vx-input"
            value={hashAlgo}
            onChange={(e) => setHashAlgo(e.target.value as typeof hashAlgo)}
          >
            <option value="SHA-256">SHA-256 (Recommended)</option>
            <option value="SHA-512">SHA-512</option>
            <option value="SHA-384">SHA-384</option>
            <option value="SHA-1">SHA-1 (Legacy Checksum)</option>
          </select>
          <textarea
            className="vx-input min-h-[82px] font-mono text-[12px]"
            value={hashInput}
            onChange={(e) => setHashInput(e.target.value)}
            placeholder="Enter text to hash (or attach file above)…"
          />
        </div>
      )}

      {tool.id === 'password-generator' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Format</span>
              <select
                className="vx-input"
                value={passMode}
                onChange={(e) => setPassMode(e.target.value as typeof passMode)}
              >
                <option value="password">Random Password</option>
                <option value="passphrase">Word Passphrase</option>
                <option value="token">API Hex Token</option>
                <option value="uuid">UUID v4</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>{passMode === 'passphrase' ? 'Words' : 'Length / Bytes'}</span>
              <input
                type="number"
                min={passMode === 'passphrase' ? 3 : 8}
                max={64}
                className="vx-input"
                value={passLength}
                onChange={(e) => setPassLength(Number(e.target.value || 16))}
              />
            </label>
          </div>
          {passMode === 'password' && (
            <div className="flex flex-wrap gap-3 text-[12px] text-[var(--soft)]">
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={passUpper} onChange={(e) => setPassUpper(e.target.checked)} />
                <span>A–Z</span>
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={passNums} onChange={(e) => setPassNums(e.target.checked)} />
                <span>0–9</span>
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={passSymbols} onChange={(e) => setPassSymbols(e.target.checked)} />
                <span>Symbols</span>
              </label>
            </div>
          )}
        </div>
      )}

      {tool.id === 'image-resize' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Resize Mode</span>
              <select
                className="vx-input"
                value={resizeMode}
                onChange={(e) => setResizeMode(e.target.value as 'dimensions' | 'scale')}
              >
                <option value="dimensions">Exact Width × Height</option>
                <option value="scale">Percentage Scale</option>
              </select>
            </label>
            {resizeMode === 'scale' ? (
              <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
                <span>Scale ({resizeScale}%)</span>
                <select
                  className="vx-input"
                  value={resizeScale}
                  onChange={(e) => setResizeScale(Number(e.target.value))}
                >
                  <option value={25}>25% (Quarter)</option>
                  <option value={50}>50% (Half)</option>
                  <option value={75}>75%</option>
                  <option value={150}>150% (1.5×)</option>
                  <option value={200}>200% (2×)</option>
                </select>
              </label>
            ) : (
              <label className="flex items-end gap-2 pb-2 text-[12px] text-[var(--soft)]">
                <input
                  type="checkbox"
                  checked={resizeLock}
                  onChange={(e) => setResizeLock(e.target.checked)}
                />
                <span>Lock aspect ratio</span>
              </label>
            )}
          </div>
          {resizeMode === 'dimensions' && (
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
                <span>Width (px)</span>
                <input
                  type="number"
                  min={16}
                  max={4096}
                  className="vx-input"
                  value={resizeWidth}
                  onChange={(e) => setResizeWidth(Number(e.target.value || 16))}
                />
              </label>
              <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
                <span>{resizeLock ? 'Auto Height (px)' : 'Height (px)'}</span>
                <input
                  type="number"
                  min={16}
                  max={4096}
                  className="vx-input"
                  disabled={resizeLock}
                  value={resizeHeight}
                  onChange={(e) => setResizeHeight(Number(e.target.value || 16))}
                />
              </label>
            </div>
          )}
        </div>
      )}

      {tool.id === 'image-grayscale' && (
        <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
          <span>Monochrome Contrast Boost ({grayContrast >= 0 ? `+${grayContrast.toFixed(2)}` : grayContrast.toFixed(2)})</span>
          <input
            type="range"
            min={-0.3}
            max={0.5}
            step={0.05}
            value={grayContrast}
            onChange={(e) => setGrayContrast(Number(e.target.value))}
          />
        </label>
      )}

      {tool.id === 'image-blur' && (
        <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
          <span>Gaussian Blur Radius ({blurRadius}px)</span>
          <input
            type="range"
            min={1}
            max={20}
            step={1}
            value={blurRadius}
            onChange={(e) => setBlurRadius(Number(e.target.value))}
          />
        </label>
      )}

      {tool.id === 'image-pixelate' && (
        <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
          <span>Mosaic Block Size ({pixelSize}px)</span>
          <input
            type="range"
            min={4}
            max={40}
            step={2}
            value={pixelSize}
            onChange={(e) => setPixelSize(Number(e.target.value))}
          />
        </label>
      )}

      {tool.id === 'image-sharpen' && (
        <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
          <span>Upscale &amp; Sharpen Multiplier</span>
          <select
            className="vx-input"
            value={sharpenScale}
            onChange={(e) => setSharpenScale(Number(e.target.value))}
          >
            <option value={1}>1× (Original Size + 3×3 Edge Sharpen)</option>
            <option value={1.5}>1.5× Upscale + Crisp Convolution</option>
            <option value={2}>2× Upscale + Crisp Convolution</option>
          </select>
        </label>
      )}

      {tool.id === 'image-round' && (
        <div className="flex flex-col gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-[var(--soft)]">
            <input
              type="checkbox"
              checked={roundCircle}
              onChange={(e) => setRoundCircle(e.target.checked)}
            />
            <span>Full Circle Avatar Cut (transparent corners)</span>
          </label>
          {!roundCircle && (
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Corner Radius ({roundRadius}% of shorter side)</span>
              <input
                type="range"
                min={2}
                max={42}
                step={2}
                value={roundRadius}
                onChange={(e) => setRoundRadius(Number(e.target.value))}
              />
            </label>
          )}
        </div>
      )}

      {tool.id === 'meme-maker' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              className="vx-input"
              placeholder="Top caption text"
              value={memeTop}
              onChange={(e) => setMemeTop(e.target.value)}
            />
            <input
              type="text"
              className="vx-input"
              placeholder="Bottom caption text"
              value={memeBottom}
              onChange={(e) => setMemeBottom(e.target.value)}
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-[var(--soft)]">
            <input
              type="checkbox"
              checked={memeCaps}
              onChange={(e) => setMemeCaps(e.target.checked)}
            />
            <span>Classic ALL CAPS Impact style</span>
          </label>
        </div>
      )}

      {tool.id === 'image-watermark' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              className="vx-input col-span-2"
              placeholder="Watermark text"
              value={imgWmText}
              onChange={(e) => setImgWmText(e.target.value)}
            />
            <input
              type="color"
              aria-label="Watermark ink color"
              className="h-[38px] w-full cursor-pointer rounded-xl border border-[var(--line)] bg-transparent p-0.5"
              value={imgWmColor}
              onChange={(e) => setImgWmColor(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex flex-1 flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Opacity ({Math.round(imgWmOpacity * 100)}%)</span>
              <input
                type="range"
                min={0.1}
                max={0.85}
                step={0.05}
                value={imgWmOpacity}
                onChange={(e) => setImgWmOpacity(Number(e.target.value))}
              />
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 pt-3 text-[12px] text-[var(--soft)]">
              <input
                type="checkbox"
                checked={imgWmTiled}
                onChange={(e) => setImgWmTiled(e.target.checked)}
              />
              <span>Tiled Grid</span>
            </label>
          </div>
        </div>
      )}

      {tool.id === 'pdf-to-image' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Picture Format</span>
              <select
                className="vx-input"
                value={pdfPicFormat}
                onChange={(e) => setPdfPicFormat(e.target.value as 'png' | 'jpg' | 'webp')}
              >
                <option value="png">PNG (.png — lossless)</option>
                <option value="jpg">JPG (.jpg — compact)</option>
                <option value="webp">WebP (.webp — smallest)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Resolution Scale</span>
              <select
                className="vx-input"
                value={pdfPicScale}
                onChange={(e) => setPdfPicScale(Number(e.target.value) as 1 | 2 | 3)}
              >
                <option value={1}>1× Standard (Fast)</option>
                <option value={2}>2× Crisp Hi-DPI</option>
                <option value={3}>3× Print Sharp</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Pages (e.g. all, 1-3, 5)</span>
              <input
                type="text"
                className="vx-input"
                placeholder="all"
                value={pdfPicRanges}
                onChange={(e) => setPdfPicRanges(e.target.value)}
              />
            </label>
          </div>
          {pdfPicFormat !== 'png' && (
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Compression Quality ({pdfPicQuality}%)</span>
              <input
                type="range"
                min={50}
                max={100}
                step={5}
                value={pdfPicQuality}
                onChange={(e) => setPdfPicQuality(Number(e.target.value))}
              />
            </label>
          )}
        </div>
      )}

      {tool.id === 'image-metadata' && (
        <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
          <span>Output Mode</span>
          <select
            className="vx-input"
            value={exifStrip ? 'strip' : 'inspect'}
            onChange={(e) => setExifStrip(e.target.value === 'strip')}
          >
            <option value="strip">Inspect + Strip EXIF (Clean PNG Re-encode)</option>
            <option value="inspect">Inspect Dimensions &amp; Ratios Only</option>
          </select>
        </label>
      )}

      {(tool.id === 'png-to-jpg' || tool.id === 'png-to-jpeg') && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="col-span-2 flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            <span>JPEG Quality ({jpegQuality}%)</span>
            <input
              type="range"
              min={20}
              max={100}
              step={5}
              value={jpegQuality}
              onChange={(e) => setJpegQuality(Number(e.target.value))}
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            <span>Transparency Fill</span>
            <input
              type="color"
              aria-label="Transparency fill color"
              className="h-[38px] w-full cursor-pointer rounded-xl border border-[var(--line)] bg-transparent p-0.5"
              value={matteBgColor}
              onChange={(e) => setMatteBgColor(e.target.value)}
            />
          </label>
        </div>
      )}

      {tool.id === 'image-to-webp' && (
        <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
          <span>WebP Compression Quality ({jpegQuality}%)</span>
          <input
            type="range"
            min={20}
            max={100}
            step={5}
            value={jpegQuality}
            onChange={(e) => setJpegQuality(Number(e.target.value))}
          />
        </label>
      )}

      {tool.id === 'webp-converter' && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            <span>Target Format</span>
            <select
              className="vx-input"
              value={webpTargetFmt}
              onChange={(e) => setWebpTargetFmt(e.target.value as typeof webpTargetFmt)}
            >
              <option value="png">PNG (.png — lossless alpha)</option>
              <option value="jpg">JPG (.jpg — compact web photo)</option>
              <option value="jpeg">JPEG (.jpeg — standard photo)</option>
            </select>
          </label>
          {webpTargetFmt !== 'png' && (
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>JPEG Quality ({jpegQuality}%)</span>
              <input
                type="range"
                min={20}
                max={100}
                step={5}
                value={jpegQuality}
                onChange={(e) => setJpegQuality(Number(e.target.value))}
              />
            </label>
          )}
        </div>
      )}

      {tool.id === 'svg-to-image' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Output Format</span>
              <select
                className="vx-input"
                value={svgTargetFmt}
                onChange={(e) => setSvgTargetFmt(e.target.value as 'png' | 'jpg')}
              >
                <option value="png">PNG (.png — transparent)</option>
                <option value="jpg">JPG (.jpg — flattened)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Scale Factor</span>
              <select
                className="vx-input"
                value={svgScale}
                onChange={(e) => setSvgScale(Number(e.target.value) as 1 | 2 | 3)}
              >
                <option value={1}>1× Standard DPI</option>
                <option value={2}>2× Retina Sharp</option>
                <option value={3}>3× Ultra Hi-DPI</option>
              </select>
            </label>
          </div>
          {!files[0] && (
            <textarea
              className="vx-input min-h-[92px] font-mono text-[12px]"
              value={svgInput}
              onChange={(e) => setSvgInput(e.target.value)}
              placeholder="Paste raw <svg>…</svg> markup or upload an .svg file above…"
            />
          )}
        </div>
      )}

      {tool.id === 'image-to-ico' && (
        <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
          <span>Favicon / Desktop Icon Size</span>
          <select
            className="vx-input"
            value={icoSize}
            onChange={(e) => setIcoSize(Number(e.target.value) as 16 | 32 | 48 | 64 | 128)}
          >
            <option value={16}>16 × 16 px (Browser Tab Favicon)</option>
            <option value={32}>32 × 32 px (Hi-DPI Favicon)</option>
            <option value={48}>48 × 48 px (Taskbar Shortcut)</option>
            <option value={64}>64 × 64 px (Desktop Icon)</option>
            <option value={128}>128 × 128 px (App Launcher Icon)</option>
          </select>
        </label>
      )}

      {tool.id === 'gif-converter' && (
        <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
          <span>Target Raster Codec</span>
          <select
            className="vx-input"
            value={gifTargetFmt}
            onChange={(e) => setGifTargetFmt(e.target.value as typeof gifTargetFmt)}
          >
            <option value="png">PNG (.png — lossless web)</option>
            <option value="jpg">JPG (.jpg — compact photo)</option>
            <option value="gif">GIF (.gif — indexed frame)</option>
            <option value="bmp">BMP (.bmp — raw bitmap)</option>
            <option value="tiff">TIFF (.tiff — archival print)</option>
          </select>
        </label>
      )}

      {tool.id === 'image-rotate' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Rotation Angle</span>
              <select
                className="vx-input"
                value={rotateAngle}
                onChange={(e) => setRotateAngle(e.target.value as typeof rotateAngle)}
              >
                <option value="90">90° Clockwise</option>
                <option value="180">180° Half Turn</option>
                <option value="270">270° (90° Counter-CW)</option>
                <option value="0">0° (Flip Only)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Output Format</span>
              <select
                className="vx-input"
                value={rotateFormat}
                onChange={(e) => setRotateFormat(e.target.value as 'png' | 'jpg')}
              >
                <option value="png">PNG (.png)</option>
                <option value="jpg">JPG (.jpg)</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-4 text-[12px] text-[var(--soft)]">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={flipH} onChange={(e) => setFlipH(e.target.checked)} />
              <span>Flip Horizontal</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={flipV} onChange={(e) => setFlipV(e.target.checked)} />
              <span>Flip Vertical</span>
            </label>
          </div>
        </div>
      )}

      {tool.id === 'pdf-to-image' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Picture Format</span>
              <select
                className="vx-input"
                value={pdfPicFormat}
                onChange={(e) => setPdfPicFormat(e.target.value as 'png' | 'jpg' | 'webp')}
              >
                <option value="png">PNG (.png — lossless)</option>
                <option value="jpg">JPG (.jpg — compact)</option>
                <option value="webp">WebP (.webp — smallest)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Resolution Scale</span>
              <select
                className="vx-input"
                value={pdfPicScale}
                onChange={(e) => setPdfPicScale(Number(e.target.value) as 1 | 2 | 3)}
              >
                <option value={1}>1× Standard (Fast)</option>
                <option value={2}>2× Crisp Hi-DPI</option>
                <option value={3}>3× Print Sharp</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Pages (e.g. all, 1-3, 5)</span>
              <input
                type="text"
                className="vx-input"
                placeholder="all"
                value={pdfPicRanges}
                onChange={(e) => setPdfPicRanges(e.target.value)}
              />
            </label>
          </div>
          {pdfPicFormat !== 'png' && (
            <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
              <span>Compression Quality ({pdfPicQuality}%)</span>
              <input
                type="range"
                min={50}
                max={100}
                step={5}
                value={pdfPicQuality}
                onChange={(e) => setPdfPicQuality(Number(e.target.value))}
              />
            </label>
          )}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button type="submit" className="vx-run-btn flex-1" disabled={loading}>
          <span>{loading ? 'Processing…' : `Run ${tool.brand}`}</span>
          <span className="vx-cta-arrow" aria-hidden="true">
            ↗
          </span>
        </button>
        {(files.length > 0 || result) && (
          <button
            type="button"
            className="vx-btn-soft h-[44px] px-4"
            onClick={() => {
              setFiles([]);
              setResult(null);
              setError(null);
            }}
          >
            Reset
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#ff5a3c]/40 bg-[#ff5a3c]/15 px-3 py-2 text-[13px]"
        >
          {error}
        </div>
      )}

      {result && (
        <div
          data-testid="tool-result"
          className="flex flex-col gap-2.5 rounded-xl border border-[var(--line)] bg-[rgba(var(--bg-rgb),0.6)] p-3"
        >
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="font-semibold">{result.filename || 'Result Ready'}</span>
            {result.meta && (
              <span className="text-[var(--mute)] tabular-nums">
                {result.meta.sizeBytes
                  ? formatBytes(Number(result.meta.sizeBytes))
                  : result.meta.pageCount
                    ? `${result.meta.pageCount} pages`
                    : result.meta.matches !== undefined
                      ? `${result.meta.matches} matches`
                      : ''}
              </span>
            )}
          </div>

          {result.swatches && result.swatches.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {result.swatches.map((hex) => (
                <div
                  key={hex}
                  className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-1.5 text-[11px] font-mono"
                >
                  <span
                    className="h-4 w-4 shrink-0 rounded"
                    style={{ backgroundColor: hex }}
                    aria-hidden="true"
                  />
                  <span>{hex}</span>
                </div>
              ))}
            </div>
          )}

          {result.pages && result.pages.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {result.pages.map((p) => (
                <div
                  key={p.pageNumber}
                  className="flex flex-col gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2"
                >
                  <img
                    src={`data:${p.mimeType};base64,${p.base64}`}
                    alt={`Page ${p.pageNumber} picture`}
                    className="h-28 w-full rounded bg-white object-contain"
                  />
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <span className="truncate text-[var(--mute)]">Pg {p.pageNumber}</span>
                    <button
                      type="button"
                      className="font-semibold text-[var(--fg)] underline"
                      onClick={() => downloadBlob(base64ToBlob(p.base64, p.mimeType), p.filename)}
                    >
                      Save
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {(!result.pages || result.pages.length === 0) &&
            (result.previewPngBase64 ||
              (result.base64 &&
                result.mimeType?.startsWith('image/') &&
                !result.mimeType.includes('tiff'))) && (
              <div className="flex justify-center rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2">
                <img
                  src={
                    result.previewPngBase64
                      ? `data:image/png;base64,${result.previewPngBase64}`
                      : `data:${result.mimeType};base64,${result.base64}`
                  }
                  alt={`${tool.brand} output preview`}
                  className="max-h-40 rounded object-contain"
                />
              </div>
            )}

          {result.text && (
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5 font-mono text-[12px] leading-relaxed">
              {result.text}
            </pre>
          )}

          <div className="flex flex-wrap gap-2">
            {(result.base64 || result.text) && (
              <button
                type="button"
                className="vx-primary-cta h-9 px-4 text-[13px]"
                onClick={() => {
                  if (result.base64 && result.filename && result.mimeType) {
                    downloadBlob(base64ToBlob(result.base64, result.mimeType), result.filename);
                  } else if (result.text && result.filename) {
                    downloadBlob(
                      new Blob([result.text], { type: result.mimeType || 'text/plain' }),
                      result.filename
                    );
                  }
                }}
              >
                Download {result.filename || 'File'}
              </button>
            )}
            {result.text && (
              <button
                type="button"
                className="vx-btn-soft h-9 px-3.5"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(result.text || '');
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  } catch {
                    setError('Clipboard write failed.');
                  }
                }}
              >
                {copied ? 'Copied' : 'Copy Output'}
              </button>
            )}
          </div>
        </div>
      )}
    </form>
  );
}
