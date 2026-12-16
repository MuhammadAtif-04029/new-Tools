import { Suspense, lazy, useEffect, useState } from 'react';
import { ToolSpec } from '../data/tools';
import { ApiHtmlFallbackError, safeFetchJson } from '../lib/safeFetch';
import {
  normalizeRasterImageFileForServer,
  runFastBrowserImageTool,
} from '../lib/clientImageTools';
import { generateClientSample, runClientFallbackTool } from '../lib/clientFallbackTools';
import {
  base64ToBlob,
  base64ToFile,
  downloadBlob,
  fetchSampleCached,
  formatBytes,
} from '../lib/browserUtils';

const ExtraToolWorkspace = lazy(() =>
  import('./ExtraToolWorkspace').then((m) => ({ default: m.ExtraToolWorkspace }))
);

interface ToolResult {
  filename?: string;
  mimeType?: string;
  base64?: string;
  text?: string;
  pngBase64?: string;
  svgText?: string;
  htmlPreview?: string;
  entries?: Array<{ name: string; dir: boolean }>;
  meta?: Record<string, string | number | boolean>;
}

export function ToolWorkspace({
  tool,
  onRunRecorded,
}: {
  tool: ToolSpec;
  onRunRecorded?: (tool: ToolSpec) => void;
}) {
  if (tool.index >= 14) {
    return (
      <Suspense fallback={<div className="vx-tool-box text-[13px] text-[var(--mute)]">Loading workspace…</div>}>
        <ExtraToolWorkspace key={tool.id} tool={tool} onRunRecorded={onRunRecorded} />
      </Suspense>
    );
  }
  return <PrimaryToolWorkspace key={tool.id} tool={tool} onRunRecorded={onRunRecorded} />;
}

function PrimaryToolWorkspace({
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
  const [result, setResult] = useState<ToolResult | null>(null);
  const [copied, setCopied] = useState(false);

  // Tool-specific controls
  const [splitMode, setSplitMode] = useState<'range' | 'burst'>('range');
  const [splitRanges, setSplitRanges] = useState('all');

  const [writerTopic, setWriterTopic] = useState('');
  const [writerFormat, setWriterFormat] = useState('Article');
  const [writerTone, setWriterTone] = useState('Editorial');
  const [writerLength, setWriterLength] = useState('Medium (~300 words)');

  const [compressQuality, setCompressQuality] = useState(72);
  const [compressWidth, setCompressWidth] = useState(1200);
  const [compressFormat, setCompressFormat] = useState<'jpeg' | 'png'>('jpeg');

  const [pdfPageSize, setPdfPageSize] = useState<'A4' | 'Letter' | 'Fit'>('A4');
  const [pdfMargin, setPdfMargin] = useState(24);

  const [bgTargetHex, setBgTargetHex] = useState('auto');
  const [bgTolerance, setBgTolerance] = useState(42);
  const [bgFeather, setBgFeather] = useState(16);

  const [summaryStyle, setSummaryStyle] = useState<'executive' | 'bullets' | 'action-items'>('executive');
  const [summaryText, setSummaryText] = useState('');

  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL');
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.28);
  const [watermarkSize, setWatermarkSize] = useState(48);
  const [watermarkRotate, setWatermarkRotate] = useState(0);
  const [watermarkColor, setWatermarkColor] = useState('#D01C35');

  const [qrPayload, setQrPayload] = useState('https://picotools.io');
  const [qrFg, setQrFg] = useState('#151112');
  const [qrBg, setQrBg] = useState('#FFFFFF');
  const [qrEcc, setQrEcc] = useState<'L' | 'M' | 'Q' | 'H'>('M');
  const [qrFormat, setQrFormat] = useState<'png' | 'svg'>('png');

  const [dataMode, setDataMode] = useState<'csv-to-json' | 'json-to-csv' | 'json-to-md'>('csv-to-json');
  const [dataDelimiter, setDataDelimiter] = useState(',');
  const [dataInput, setDataInput] = useState(
    'tool,category,speed\nMerge PDF,PDF Tools,18ms\nQR Studio,Utilities,12ms'
  );

  const [ocrTask, setOcrTask] = useState<'ocr' | 'table' | 'alt-text'>('ocr');

  const [imgFilter, setImgFilter] = useState<'none' | 'greyscale' | 'sepia' | 'invert'>('none');
  const [imgBrightness, setImgBrightness] = useState(0);
  const [imgContrast, setImgContrast] = useState(0);
  const [imgRotate, setImgRotate] = useState(0);
  const [imgFlipH, setImgFlipH] = useState(false);

  const [zipMode, setZipMode] = useState<'pack' | 'inspect'>('pack');

  const [mdTitle, setMdTitle] = useState('Trackside Engineering Brief');
  const [mdText, setMdText] = useState(
    '# Trackside Brief\n\nAll files compiled cleanly with zero watermarks.\n\n## Key Parameters\n\n- Lossless page assembly\n- Deterministic export pipeline'
  );
  const [mdFormat, setMdFormat] = useState<'pdf' | 'html'>('pdf');

  // Reset tool workspace state whenever tool changes
  useEffect(() => {
    setFiles([]);
    setError(null);
    setResult(null);
    setCopied(false);
    setLoading(false);
  }, [tool.id]);

  const isMultiFile =
    tool.id === 'merge-pdf' ||
    tool.id === 'image-to-pdf' ||
    (tool.id === 'zip-studio' && zipMode === 'pack');

  const needsFileUpload = [
    'merge-pdf',
    'split-pdf',
    'image-compress',
    'image-to-pdf',
    'remove-bg',
    'pdf-watermark',
    'ai-ocr',
    'image-editor',
    'zip-studio',
  ].includes(tool.id);

  const acceptsFile =
    tool.id === 'merge-pdf' || tool.id === 'split-pdf' || tool.id === 'pdf-watermark'
      ? '.pdf,application/pdf'
      : tool.id === 'image-compress' ||
          tool.id === 'image-to-pdf' ||
          tool.id === 'remove-bg' ||
          tool.id === 'ai-ocr' ||
          tool.id === 'image-editor'
        ? 'image/png,image/jpeg,image/webp,image/bmp,image/gif,image/tiff,image/svg+xml,image/avif'
        : tool.id === 'ai-summarizer'
          ? '.pdf,.txt,.md,application/pdf,text/plain,text/markdown'
          : tool.id === 'data-converter'
            ? '.csv,.json,.txt,text/csv,application/json'
            : tool.id === 'zip-studio' && zipMode === 'inspect'
              ? '.zip,application/zip'
              : '*/*';

  function fetchSamplePayload(
    kind: 'pdf' | 'pdf-b' | 'image' | 'jpg' | 'svg' | 'csv' | 'txt'
  ): Promise<ToolResult> {
    return fetchSampleCached(kind, generateClientSample);
  }

  async function handleLoadSample() {
    setError(null);
    setSampleLoading(true);
    try {
      if (tool.id === 'merge-pdf') {
        const [r1, r2] = await Promise.all([
          fetchSamplePayload('pdf'),
          fetchSamplePayload('pdf-b'),
        ]);
        if (r1.base64 && r1.filename && r1.mimeType && r2.base64 && r2.filename && r2.mimeType) {
          setFiles([
            base64ToFile(r1.base64, r1.filename, r1.mimeType),
            base64ToFile(r2.base64, r2.filename, r2.mimeType),
          ]);
        }
      } else if (
        tool.id === 'split-pdf' ||
        tool.id === 'pdf-watermark' ||
        tool.id === 'ai-summarizer'
      ) {
        const res = await fetchSamplePayload('pdf');
        if (res.base64 && res.filename && res.mimeType) {
          setFiles([base64ToFile(res.base64, res.filename, res.mimeType)]);
        }
      } else if (tool.id === 'data-converter') {
        const res = await fetchSamplePayload('csv');
        setFiles([]);
        setDataMode('csv-to-json');
        setDataInput(res.text || '');
      } else if (tool.id === 'zip-studio') {
        const [r1, r2] = await Promise.all([
          fetchSamplePayload('pdf'),
          fetchSamplePayload('image'),
        ]);
        setZipMode('pack');
        if (r1.base64 && r1.filename && r1.mimeType && r2.base64 && r2.filename && r2.mimeType) {
          setFiles([
            base64ToFile(r1.base64, r1.filename, r1.mimeType),
            base64ToFile(r2.base64, r2.filename, r2.mimeType),
          ]);
        }
      } else {
        const res = await fetchSamplePayload('image');
        if (res.base64 && res.filename && res.mimeType) {
          setFiles([base64ToFile(res.base64, res.filename, res.mimeType)]);
        }
      }
    } catch {
      setError('Could not load sample file.');
    } finally {
      setSampleLoading(false);
    }
  }

  function moveFile(idx: number, dir: -1 | 1) {
    const next = [...files];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setFiles(next);
  }

  function removeFile(idx: number) {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  }

  async function runTool(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);

    let normalizedFiles = files;
    let fallbackBody: Record<string, unknown> = {};

    try {
      if (tool.id === 'ai-writer' && !writerTopic.trim()) {
        throw new Error('Please enter a topic or brief before running AI Writer.');
      }
      if (tool.id === 'qr-generator' && !qrPayload.trim()) {
        throw new Error('Please enter a URL or text payload for the QR code.');
      }
      if (tool.id === 'markdown-pdf' && !mdText.trim()) {
        throw new Error('Please enter Markdown content before exporting.');
      }
      if (tool.id === 'ai-summarizer' && files.length === 0 && !summaryText.trim()) {
        throw new Error('Paste text to summarize or upload a PDF/TXT file (or click "Load sample").');
      }
      if (tool.id === 'merge-pdf' && files.length < 2) {
        throw new Error('Please add at least 2 PDF files to merge (or click "Load sample").');
      }
      if (needsFileUpload && tool.id !== 'merge-pdf' && files.length === 0) {
        throw new Error('Please upload a file or click "Load sample".');
      }

      const safeCompressWidth =
        Number.isFinite(compressWidth) && compressWidth >= 100 ? Math.round(compressWidth) : 1200;
      const safeWatermarkSize =
        Number.isFinite(watermarkSize) && watermarkSize >= 18 ? Math.round(watermarkSize) : 48;

      if (
        ['image-compress', 'remove-bg', 'image-editor'].includes(tool.id) &&
        files[0]
      ) {
        const fastOpts =
          tool.id === 'image-compress'
            ? { quality: compressQuality, maxWidth: safeCompressWidth, format: compressFormat }
            : tool.id === 'remove-bg'
              ? { targetHex: bgTargetHex, tolerance: bgTolerance, feather: bgFeather }
              : {
                  filter: imgFilter,
                  brightness: imgBrightness,
                  contrast: imgContrast,
                  rotate: imgRotate,
                  flipH: imgFlipH,
                };
        const fastRes = await runFastBrowserImageTool(tool.id, files[0], fastOpts);
        if (fastRes) {
          setResult(fastRes);
          onRunRecorded?.(tool);
          return;
        }
      }

      if (tool.id === 'ai-ocr' && files.length > 0) {
        normalizedFiles = await Promise.all(
          files.map((f) => normalizeRasterImageFileForServer(f, { forAiVision: true }))
        );
      } else if (
        ['image-compress', 'image-to-pdf', 'remove-bg', 'image-editor'].includes(tool.id) &&
        files.length > 0
      ) {
        normalizedFiles = await Promise.all(files.map((f) => normalizeRasterImageFileForServer(f)));
      }

      let data: ToolResult;

      if (tool.id === 'ai-writer') {
        fallbackBody = {
          topic: writerTopic,
          format: writerFormat,
          tone: writerTone,
          length: writerLength,
        };
        data = await safeFetchJson<ToolResult>('/api/tools/ai-writer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fallbackBody),
        });
      } else if (tool.id === 'qr-generator') {
        fallbackBody = {
          payload: qrPayload,
          fgColor: qrFg,
          bgColor: qrBg,
          errorCorrection: qrEcc,
          format: qrFormat,
          size: 512,
        };
        data = await safeFetchJson<ToolResult>('/api/tools/qr-generator', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fallbackBody),
        });
      } else if (tool.id === 'markdown-pdf') {
        fallbackBody = {
          title: mdTitle,
          markdown: mdText,
          exportFormat: mdFormat,
        };
        data = await safeFetchJson<ToolResult>('/api/tools/markdown-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fallbackBody),
        });
      } else if (tool.id === 'data-converter' && normalizedFiles.length === 0) {
        fallbackBody = {
          input: dataInput,
          mode: dataMode,
          delimiter: dataDelimiter,
        };
        data = await safeFetchJson<ToolResult>('/api/tools/data-converter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fallbackBody),
        });
      } else {
        const fd = new FormData();
        if (isMultiFile) {
          normalizedFiles.forEach((f) => fd.append('files', f));
        } else if (normalizedFiles[0]) {
          fd.append(tool.id === 'zip-studio' ? 'files' : 'file', normalizedFiles[0]);
        }

        if (tool.id === 'split-pdf') {
          fallbackBody = { mode: splitMode, ranges: splitRanges };
          fd.append('mode', splitMode);
          fd.append('ranges', splitRanges);
        } else if (tool.id === 'image-compress') {
          fallbackBody = {
            quality: compressQuality,
            maxWidth: safeCompressWidth,
            format: compressFormat,
          };
          fd.append('quality', String(compressQuality));
          fd.append('maxWidth', String(safeCompressWidth));
          fd.append('format', compressFormat);
        } else if (tool.id === 'image-to-pdf') {
          fallbackBody = { pageSize: pdfPageSize, margin: pdfMargin };
          fd.append('pageSize', pdfPageSize);
          fd.append('margin', String(pdfMargin));
        } else if (tool.id === 'remove-bg') {
          fallbackBody = { targetHex: bgTargetHex, tolerance: bgTolerance, feather: bgFeather };
          fd.append('targetHex', bgTargetHex);
          fd.append('tolerance', String(bgTolerance));
          fd.append('feather', String(bgFeather));
        } else if (tool.id === 'ai-summarizer') {
          fallbackBody = { style: summaryStyle, text: summaryText };
          fd.append('style', summaryStyle);
          fd.append('text', summaryText);
        } else if (tool.id === 'pdf-watermark') {
          fallbackBody = {
            text: watermarkText,
            opacity: watermarkOpacity,
            fontSize: safeWatermarkSize,
            rotateDeg: watermarkRotate,
            colorHex: watermarkColor,
          };
          fd.append('text', watermarkText);
          fd.append('opacity', String(watermarkOpacity));
          fd.append('fontSize', String(safeWatermarkSize));
          fd.append('rotateDeg', String(watermarkRotate));
          fd.append('colorHex', watermarkColor);
        } else if (tool.id === 'data-converter') {
          fallbackBody = { mode: dataMode, delimiter: dataDelimiter };
          fd.append('mode', dataMode);
          fd.append('delimiter', dataDelimiter);
        } else if (tool.id === 'ai-ocr') {
          fallbackBody = { task: ocrTask };
          fd.append('task', ocrTask);
        } else if (tool.id === 'image-editor') {
          fallbackBody = {
            filter: imgFilter,
            brightness: imgBrightness,
            contrast: imgContrast,
            rotate: imgRotate,
            flipH: imgFlipH,
          };
          fd.append('filter', imgFilter);
          fd.append('brightness', String(imgBrightness));
          fd.append('contrast', String(imgContrast));
          fd.append('rotate', String(imgRotate));
          fd.append('flipH', String(imgFlipH));
        } else if (tool.id === 'zip-studio') {
          fallbackBody = { mode: zipMode };
          fd.append('mode', zipMode);
        }

        data = await safeFetchJson<ToolResult>(`/api/tools/${tool.id}`, {
          method: 'POST',
          body: fd,
        });
      }

      setResult(data);
      onRunRecorded?.(tool);
    } catch (err) {
      if (err instanceof ApiHtmlFallbackError) {
        try {
          const fallbackRes = await runClientFallbackTool(tool.id, {
            files: normalizedFiles,
            body: fallbackBody,
          });
          if (fallbackRes) {
            setResult(fallbackRes);
            onRunRecorded?.(tool);
            return;
          }
          setError(
            'This AI tool requires the backend server API, which is temporarily unavailable on this host.'
          );
          return;
        } catch (fallbackErr) {
          setError(fallbackErr instanceof Error ? fallbackErr.message : 'Something went wrong.');
          return;
        }
      }
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }

  async function extractZipEntry(entryName: string) {
    if (!files[0]) return;
    setLoading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('files', files[0]);
      fd.append('mode', 'inspect');
      fd.append('extractName', entryName);
      let data: ToolResult;
      try {
        data = await safeFetchJson<ToolResult>('/api/tools/zip-studio', {
          method: 'POST',
          body: fd,
        });
      } catch (err) {
        if (err instanceof ApiHtmlFallbackError) {
          const fallback = await runClientFallbackTool('zip-studio', {
            files: [files[0]],
            body: { mode: 'inspect', extractName: entryName },
          });
          if (!fallback) throw new Error('Extract failed.');
          data = fallback;
        } else {
          throw err;
        }
      }
      if (data.base64 && data.filename) {
        downloadBlob(base64ToBlob(data.base64, data.mimeType || 'application/octet-stream'), data.filename);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract entry.');
    } finally {
      setLoading(false);
    }
  }

  function handleDownloadResult() {
    if (!result) return;
    if (result.base64 && result.filename && result.mimeType) {
      downloadBlob(base64ToBlob(result.base64, result.mimeType), result.filename);
    } else if (result.text && result.filename) {
      downloadBlob(
        new Blob([result.text], { type: result.mimeType || 'text/plain' }),
        result.filename
      );
    }
  }

  async function handleCopyText() {
    if (!result) return;
    const textToCopy = result.text || result.svgText || '';
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard write failed.');
    }
  }

  return (
    <form className="vx-tool-box" onSubmit={runTool}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold tracking-tight text-[var(--mute)]">
          Live Tool Workspace
        </span>
        {(needsFileUpload || tool.id === 'ai-summarizer' || tool.id === 'data-converter') && (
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

      {/* File uploader for file-based tools */}
      {(needsFileUpload || tool.id === 'ai-summarizer' || tool.id === 'data-converter') && (
        <div className="vx-dropzone">
          <label className="block cursor-pointer text-[13px] font-medium">
            <span>
              {files.length > 0
                ? `${files.length} file${files.length > 1 ? 's' : ''} ready`
                : isMultiFile
                  ? 'Drop or select multiple files'
                  : 'Drop or select a file'}
            </span>
            <input
              type="file"
              accept={acceptsFile}
              multiple={isMultiFile}
              className="sr-only"
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (picked.length > 0) {
                  setFiles((prev) => (isMultiFile ? [...prev, ...picked] : picked));
                  setResult(null);
                  setError(null);
                }
              }}
            />
          </label>
          {files.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1 text-left text-[12px] text-[var(--soft)]">
              {files.map((f, idx) => (
                <li
                  key={`${f.name}-${idx}`}
                  className="flex items-center justify-between gap-2 border-t border-[var(--line)] pt-1"
                >
                  <span className="truncate">
                    {f.name} ({formatBytes(f.size)})
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {isMultiFile && files.length > 1 && (
                      <>
                        <button
                          type="button"
                          aria-label={`Move ${f.name} up`}
                          className="px-1.5 py-0.5 text-[11px] opacity-75 hover:opacity-100"
                          onClick={() => moveFile(idx, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${f.name} down`}
                          className="px-1.5 py-0.5 text-[11px] opacity-75 hover:opacity-100"
                          onClick={() => moveFile(idx, 1)}
                        >
                          ↓
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${f.name}`}
                      className="px-1.5 py-0.5 text-[11px] opacity-75 hover:opacity-100"
                      onClick={() => removeFile(idx)}
                    >
                      ×
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Per-tool parameters */}
      {tool.id === 'split-pdf' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Mode
            <select
              className="vx-tool-select"
              value={splitMode}
              onChange={(e) => setSplitMode(e.target.value as 'range' | 'burst')}
            >
              <option value="range">Single PDF (Range)</option>
              <option value="burst">Burst Pages (ZIP)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Pages (or &quot;all&quot;)
            <input
              type="text"
              className="vx-tool-input"
              value={splitRanges}
              onChange={(e) => setSplitRanges(e.target.value)}
              placeholder="1-2, 4"
            />
          </label>
        </div>
      )}

      {tool.id === 'ai-writer' && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Topic or Brief
            <textarea
              className="vx-tool-textarea"
              value={writerTopic}
              onChange={(e) => setWriterTopic(e.target.value)}
              placeholder="e.g. Why lightweight carbon brakes transformed endurance racing"
            />
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              aria-label="Format"
              className="vx-tool-select"
              value={writerFormat}
              onChange={(e) => setWriterFormat(e.target.value)}
            >
              <option>Article</option>
              <option>Essay</option>
              <option>Email</option>
              <option>Ad Copy</option>
            </select>
            <select
              aria-label="Tone"
              className="vx-tool-select"
              value={writerTone}
              onChange={(e) => setWriterTone(e.target.value)}
            >
              <option>Editorial</option>
              <option>Concise</option>
              <option>Technical</option>
              <option>Persuasive</option>
            </select>
            <select
              aria-label="Length"
              className="vx-tool-select"
              value={writerLength}
              onChange={(e) => setWriterLength(e.target.value)}
            >
              <option>Short (~120 words)</option>
              <option>Medium (~300 words)</option>
              <option>Long (~600 words)</option>
            </select>
          </div>
        </div>
      )}

      {tool.id === 'image-compress' && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Quality ({compressQuality}%)
            <input
              type="range"
              min={10}
              max={100}
              value={compressQuality}
              onChange={(e) => setCompressQuality(Number(e.target.value))}
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Max Width (px)
            <input
              type="number"
              className="vx-tool-input"
              min={100}
              max={4000}
              value={compressWidth}
              onChange={(e) => setCompressWidth(Number(e.target.value))}
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Format
            <select
              className="vx-tool-select"
              value={compressFormat}
              onChange={(e) => setCompressFormat(e.target.value as 'jpeg' | 'png')}
            >
              <option value="jpeg">JPEG</option>
              <option value="png">PNG</option>
            </select>
          </label>
        </div>
      )}

      {tool.id === 'image-to-pdf' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Page Size
            <select
              className="vx-tool-select"
              value={pdfPageSize}
              onChange={(e) => setPdfPageSize(e.target.value as 'A4' | 'Letter' | 'Fit')}
            >
              <option value="A4">A4</option>
              <option value="Letter">US Letter</option>
              <option value="Fit">Fit to Image</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Margin ({pdfMargin} pt)
            <input
              type="range"
              min={0}
              max={72}
              value={pdfMargin}
              onChange={(e) => setPdfMargin(Number(e.target.value))}
            />
          </label>
        </div>
      )}

      {tool.id === 'remove-bg' && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Target Hex
            <input
              type="text"
              className="vx-tool-input"
              value={bgTargetHex}
              onChange={(e) => setBgTargetHex(e.target.value)}
              placeholder="auto"
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Tolerance ({bgTolerance})
            <input
              type="range"
              min={5}
              max={150}
              value={bgTolerance}
              onChange={(e) => setBgTolerance(Number(e.target.value))}
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Feather ({bgFeather})
            <input
              type="range"
              min={0}
              max={50}
              value={bgFeather}
              onChange={(e) => setBgFeather(Number(e.target.value))}
            />
          </label>
        </div>
      )}

      {tool.id === 'ai-summarizer' && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Output Style
            <select
              className="vx-tool-select"
              value={summaryStyle}
              onChange={(e) =>
                setSummaryStyle(e.target.value as 'executive' | 'bullets' | 'action-items')
              }
            >
              <option value="executive">Executive Summary</option>
              <option value="bullets">Key Bullet Points</option>
              <option value="action-items">Action Checklist</option>
            </select>
          </label>
          {files.length === 0 && (
            <textarea
              aria-label="Source text to summarize"
              className="vx-tool-textarea"
              value={summaryText}
              onChange={(e) => setSummaryText(e.target.value)}
              placeholder="Paste text here, or upload a PDF above…"
            />
          )}
        </div>
      )}

      {tool.id === 'pdf-watermark' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Watermark Text
            <input
              type="text"
              className="vx-tool-input"
              value={watermarkText}
              onChange={(e) => setWatermarkText(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Page Rotation
            <select
              className="vx-tool-select"
              value={watermarkRotate}
              onChange={(e) => setWatermarkRotate(Number(e.target.value))}
            >
              <option value={0}>Keep 0°</option>
              <option value={90}>Rotate 90°</option>
              <option value={180}>Rotate 180°</option>
              <option value={270}>Rotate 270°</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Opacity ({Math.round(watermarkOpacity * 100)}%)
            <input
              type="range"
              min={0.1}
              max={0.8}
              step={0.05}
              value={watermarkOpacity}
              onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Size & Color
            <div className="flex gap-1.5">
              <input
                type="number"
                className="vx-tool-input"
                min={18}
                max={90}
                value={watermarkSize}
                onChange={(e) => setWatermarkSize(Number(e.target.value))}
              />
              <input
                type="color"
                aria-label="Watermark color"
                className="h-[37px] w-11 cursor-pointer rounded-lg border border-[var(--line)] bg-transparent p-0.5"
                value={watermarkColor}
                onChange={(e) => setWatermarkColor(e.target.value)}
              />
            </div>
          </label>
        </div>
      )}

      {tool.id === 'qr-generator' && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            URL or Text Payload
            <input
              type="text"
              className="vx-tool-input"
              value={qrPayload}
              onChange={(e) => setQrPayload(e.target.value)}
              placeholder="https://picotools.io"
            />
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-[11px] text-[var(--mute)]">
              Ink
              <input
                type="color"
                className="h-9 w-full cursor-pointer rounded-lg border border-[var(--line)] bg-transparent p-0.5"
                value={qrFg}
                onChange={(e) => setQrFg(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[var(--mute)]">
              Paper
              <input
                type="color"
                className="h-9 w-full cursor-pointer rounded-lg border border-[var(--line)] bg-transparent p-0.5"
                value={qrBg}
                onChange={(e) => setQrBg(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[var(--mute)]">
              ECC
              <select
                className="vx-tool-select"
                value={qrEcc}
                onChange={(e) => setQrEcc(e.target.value as 'L' | 'M' | 'Q' | 'H')}
              >
                <option value="L">L</option>
                <option value="M">M</option>
                <option value="Q">Q</option>
                <option value="H">H</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[var(--mute)]">
              Format
              <select
                className="vx-tool-select"
                value={qrFormat}
                onChange={(e) => setQrFormat(e.target.value as 'png' | 'svg')}
              >
                <option value="png">PNG</option>
                <option value="svg">SVG</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {tool.id === 'data-converter' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Conversion mode"
              className="vx-tool-select"
              value={dataMode}
              onChange={(e) => {
                const next = e.target.value as 'csv-to-json' | 'json-to-csv' | 'json-to-md';
                setDataMode(next);
                setError(null);
                const starterCsv =
                  'tool,category,speed\nMerge PDF,PDF Tools,18ms\nQR Studio,Utilities,12ms';
                const starterJson =
                  '[\n  { "tool": "Merge PDF", "category": "PDF Tools", "speed": "18ms" },\n  { "tool": "QR Studio", "category": "Utilities", "speed": "12ms" }\n]';
                const trimmed = dataInput.trim();
                const isSampleCsv =
                  trimmed === starterCsv || trimmed.startsWith('tool,category,format,latency_ms');
                if (next !== 'csv-to-json') {
                  if (result?.text && (result.text.trim().startsWith('[') || result.text.trim().startsWith('{'))) {
                    setDataInput(result.text);
                  } else if (isSampleCsv) {
                    setDataInput(starterJson);
                  }
                } else if (trimmed === starterJson) {
                  setDataInput(starterCsv);
                }
              }}
            >
              <option value="csv-to-json">CSV → JSON</option>
              <option value="json-to-csv">JSON → CSV</option>
              <option value="json-to-md">JSON → Markdown</option>
            </select>
            <select
              aria-label="Delimiter"
              className="vx-tool-select"
              value={dataDelimiter}
              onChange={(e) => setDataDelimiter(e.target.value)}
            >
              <option value=",">Comma (,)</option>
              <option value=";">Semicolon (;)</option>
              <option value={'\t'}>Tab</option>
            </select>
          </div>
          {files.length === 0 && (
            <textarea
              aria-label="Input data"
              className="vx-tool-textarea font-mono text-[12px]"
              value={dataInput}
              onChange={(e) => setDataInput(e.target.value)}
            />
          )}
        </div>
      )}

      {tool.id === 'ai-ocr' && (
        <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
          Extraction Mode
          <select
            className="vx-tool-select"
            value={ocrTask}
            onChange={(e) => setOcrTask(e.target.value as 'ocr' | 'table' | 'alt-text')}
          >
            <option value="ocr">Verbatim Text (OCR)</option>
            <option value="table">Extract Markdown Table</option>
            <option value="alt-text">Alt-Text & Caption</option>
          </select>
        </label>
      )}

      {tool.id === 'image-editor' && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Filter Look
            <select
              className="vx-tool-select"
              value={imgFilter}
              onChange={(e) =>
                setImgFilter(e.target.value as 'none' | 'greyscale' | 'sepia' | 'invert')
              }
            >
              <option value="none">Original</option>
              <option value="greyscale">Monochrome</option>
              <option value="sepia">Warm Film</option>
              <option value="invert">Negative</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Rotate & Flip
            <div className="flex gap-1.5">
              <select
                className="vx-tool-select"
                value={imgRotate}
                onChange={(e) => setImgRotate(Number(e.target.value))}
              >
                <option value={0}>0°</option>
                <option value={90}>90°</option>
                <option value={180}>180°</option>
                <option value={270}>270°</option>
              </select>
              <button
                type="button"
                className={`vx-btn-soft shrink-0 ${imgFlipH ? 'bg-[var(--fg)] text-[var(--bg)]' : ''}`}
                onClick={() => setImgFlipH((v) => !v)}
              >
                Flip H
              </button>
            </div>
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Brightness ({imgBrightness.toFixed(1)})
            <input
              type="range"
              min={-0.5}
              max={0.5}
              step={0.1}
              value={imgBrightness}
              onChange={(e) => setImgBrightness(Number(e.target.value))}
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--mute)]">
            Contrast ({imgContrast.toFixed(1)})
            <input
              type="range"
              min={-0.5}
              max={0.5}
              step={0.1}
              value={imgContrast}
              onChange={(e) => setImgContrast(Number(e.target.value))}
            />
          </label>
        </div>
      )}

      {tool.id === 'zip-studio' && (
        <div className="flex gap-2">
          <button
            type="button"
            className={`vx-btn-soft flex-1 justify-center ${
              zipMode === 'pack' ? 'bg-[var(--fg)] text-[var(--bg)]' : ''
            }`}
            onClick={() => {
              setZipMode('pack');
              setFiles([]);
              setResult(null);
            }}
          >
            Create ZIP
          </button>
          <button
            type="button"
            className={`vx-btn-soft flex-1 justify-center ${
              zipMode === 'inspect' ? 'bg-[var(--fg)] text-[var(--bg)]' : ''
            }`}
            onClick={() => {
              setZipMode('inspect');
              setFiles([]);
              setResult(null);
            }}
          >
            Inspect & Extract
          </button>
        </div>
      )}

      {tool.id === 'markdown-pdf' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-3 gap-2">
            <input
              aria-label="Document title"
              type="text"
              className="vx-tool-input col-span-2"
              value={mdTitle}
              onChange={(e) => setMdTitle(e.target.value)}
              placeholder="Document Title"
            />
            <select
              aria-label="Export format"
              className="vx-tool-select"
              value={mdFormat}
              onChange={(e) => setMdFormat(e.target.value as 'pdf' | 'html')}
            >
              <option value="pdf">PDF</option>
              <option value="html">HTML</option>
            </select>
          </div>
          <textarea
            aria-label="Markdown source"
            className="vx-tool-textarea font-mono text-[12px]"
            value={mdText}
            onChange={(e) => setMdText(e.target.value)}
          />
        </div>
      )}

      {/* Submit Action */}
      <div className="flex items-center gap-2 pt-1">
        <button
          type="submit"
          className="vx-primary-cta flex-1 justify-center"
          disabled={loading}
        >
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

      {/* Output Result */}
      {result && (
        <div
          data-testid="tool-result"
          className="flex flex-col gap-2.5 rounded-xl border border-[var(--line)] bg-[rgba(var(--bg-rgb),0.6)] p-3"
        >
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="font-semibold">
              {result.filename || 'Result Ready'}
            </span>
            {result.meta && (
              <span className="text-[var(--mute)] tabular-nums">
                {result.meta.sizeBytes || result.meta.outputBytes
                  ? formatBytes(Number(result.meta.sizeBytes || result.meta.outputBytes))
                  : result.meta.wordCount
                    ? `${result.meta.wordCount} words`
                    : result.meta.rowCount
                      ? `${result.meta.rowCount} rows`
                      : ''}
                {result.meta.savingsPercent !== undefined
                  ? ` · ${result.meta.savingsPercent}% saved`
                  : ''}
                {result.meta.pageCount ? ` · ${result.meta.pageCount} pages` : ''}
              </span>
            )}
          </div>

          {/* Image / QR preview */}
          {(result.pngBase64 ||
            (result.base64 &&
              result.mimeType?.startsWith('image/') &&
              !result.mimeType.includes('tiff'))) && (
            <div className="flex justify-center rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2">
              <img
                src={`data:${result.mimeType === 'image/svg+xml' ? 'image/png' : result.mimeType};base64,${result.pngBase64 || result.base64}`}
                alt={`${tool.brand} output preview`}
                className="max-h-40 rounded object-contain"
              />
            </div>
          )}

          {/* Text output preview */}
          {result.text && (
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5 font-mono text-[12px] leading-relaxed">
              {result.text}
            </pre>
          )}

          {/* ZIP entry inspector */}
          {result.entries && result.entries.length > 0 && zipMode === 'inspect' && (
            <ul className="flex max-h-36 flex-col gap-1 overflow-auto text-[12px]">
              {result.entries.map((entry) => (
                <li
                  key={entry.name}
                  className="flex items-center justify-between gap-2 border-b border-[var(--line)] py-1 last:border-0"
                >
                  <span className="truncate">{entry.name}</span>
                  {!entry.dir && (
                    <button
                      type="button"
                      className="vx-btn-soft h-7 px-2.5 text-[11px]"
                      onClick={() => extractZipEntry(entry.name)}
                    >
                      Extract
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap gap-2">
            {(result.base64 || result.text) && (
              <button
                type="button"
                className="vx-primary-cta h-9 px-4 text-[13px]"
                onClick={handleDownloadResult}
              >
                Download {result.filename || 'File'}
              </button>
            )}
            {(result.text || result.svgText) && (
              <button
                type="button"
                className="vx-btn-soft h-9 px-3.5"
                onClick={handleCopyText}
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
