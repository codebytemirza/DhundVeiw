import { useEffect, useRef, useState } from 'react';
import { Download, FolderOpen, HardDriveDownload, Link2, Trash2 } from 'lucide-react';
import {
  formatBytesMB,
  MODEL_CATALOG,
  type CatalogModel,
  type DownloadProgress,
  type StoredModelMeta,
} from '../lib/ai/modelStore';
import { COCO_CLASSES, type AISettings, type YoloInputSize } from '../lib/settings';
import type { Translations } from '../lib/i18n';

interface Props {
  t: Translations;
  ai: AISettings;
  onUpdateAI: (patch: Partial<AISettings>) => void;
  modelMeta: StoredModelMeta | null;
  aiStatus: 'idle' | 'loading' | 'ready' | 'error';
  aiBackend: 'webgpu' | 'wasm' | 'none';
  aiError: string | null;
  downloadingId: string | null;
  downloadProgress: DownloadProgress | null;
  onPickFile: (file: File) => void;
  onDownloadModel: (url: string, name: string, id: string, source: 'bundled' | 'download') => Promise<boolean>;
  onSaveModelToDevice: () => void;
  onClearModel: () => void;
}

export function ModelManager({
  t,
  ai,
  onUpdateAI,
  modelMeta,
  aiStatus,
  aiBackend,
  aiError,
  downloadingId,
  downloadProgress,
  onPickFile,
  onDownloadModel,
  onSaveModelToDevice,
  onClearModel,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [classesText, setClassesText] = useState(ai.classNames.join(', '));
  const [customUrl, setCustomUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  useEffect(() => {
    setClassesText(ai.classNames.join(', '));
  }, [ai.classNames]);

  const applyClasses = () => {
    const list = classesText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.length > 0) {
      onUpdateAI({ classNames: list });
    }
  };

  const handleCatalogClick = async (item: CatalogModel) => {
    setUrlError(null);
    onUpdateAI({ inputSize: item.inputSize });
    await onDownloadModel(
      item.url,
      item.filename,
      item.id,
      item.bundled ? 'bundled' : 'download',
    );
  };

  const handleCustomUrlDownload = async () => {
    const trimmed = customUrl.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) {
      setUrlError('Enter a valid https:// or / relative URL.');
      return;
    }
    setUrlError(null);
    const tail = trimmed.split('/').pop()?.split('?')[0] || 'custom-model.onnx';
    const filename = tail.endsWith('.onnx') ? tail : `${tail}.onnx`;
    await onDownloadModel(trimmed, filename, 'custom', 'download');
  };

  const isDownloading = downloadingId !== null;

  return (
    <div className="space-y-5">
      {/* Enable toggle */}
      <label className="flex min-h-[48px] items-center justify-between gap-4 border-b border-white/10 pb-4 cursor-pointer">
        <span className="text-sm font-medium text-slate-100">{t.aiEnable}</span>
        <input
          type="checkbox"
          checked={ai.enabled}
          onChange={(e) => onUpdateAI({ enabled: e.target.checked })}
          className="h-5 w-5 accent-amber-500 cursor-pointer"
        />
      </label>

      {/* Active model card */}
      <div className="space-y-3 rounded-xl bg-[#0b0e13] border border-white/10 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            {t.aiBackend}:{' '}
            <strong className="text-slate-100">
              {aiBackend === 'webgpu' ? 'WebGPU' : aiBackend === 'wasm' ? 'WASM' : t.aiNone}
            </strong>
          </span>
          {aiStatus === 'loading' && <span className="text-amber-400">{t.aiLoading}</span>}
          {aiStatus === 'ready' && (
            <span className="text-emerald-400 font-medium">{t.aiActiveBadge}</span>
          )}
          {aiStatus === 'error' && <span className="text-red-400">{t.aiLoadError}</span>}
        </div>

        {modelMeta ? (
          <div className="text-sm text-slate-100">
            <div className="font-semibold truncate">{modelMeta.name}</div>
            <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
              {t.aiModelLoaded} · {formatBytesMB(modelMeta.sizeBytes)}
            </div>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-slate-400">{t.aiNoModel}</p>
        )}

        {/* Download progress bar */}
        {isDownloading && downloadProgress && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs text-amber-300 tabular-nums">
              <span>{t.aiDownloading}</span>
              <span>
                {formatBytesMB(downloadProgress.loadedBytes)}
                {downloadProgress.totalBytes > 0
                  ? ` / ${formatBytesMB(downloadProgress.totalBytes)}`
                  : ''}
                {downloadProgress.percent !== null ? ` (${downloadProgress.percent}%)` : ''}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-amber-500 transition-[width] duration-150"
                style={{ width: `${downloadProgress.percent ?? 35}%` }}
              />
            </div>
          </div>
        )}

        {(aiError || urlError) && (
          <p className="text-xs text-red-400">{aiError || urlError}</p>
        )}

        <input
          ref={fileRef}
          type="file"
          accept=".onnx,application/octet-stream"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onPickFile(file);
            e.target.value = '';
          }}
        />

        <div className="flex flex-col min-[420px]:flex-row min-[420px]:flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={isDownloading}
            onClick={() => fileRef.current?.click()}
            className="inline-flex w-full min-[420px]:w-auto min-[420px]:flex-1 min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-100 hover:bg-white/10 disabled:opacity-50 leading-tight text-center cursor-pointer"
          >
            <FolderOpen className="h-4 w-4 shrink-0" />
            <span>{t.aiPickFile}</span>
          </button>

          {modelMeta && (
            <div className="flex gap-2 min-[420px]:contents">
              <button
                type="button"
                onClick={onSaveModelToDevice}
                className="inline-flex flex-1 min-[420px]:flex-initial min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-slate-100 hover:bg-white/10 whitespace-nowrap cursor-pointer"
              >
                <HardDriveDownload className="h-4 w-4 shrink-0 text-amber-400" />
                <span>{t.aiSaveToDevice}</span>
              </button>
              <button
                type="button"
                onClick={onClearModel}
                aria-label={t.aiClearModel}
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Built-in & downloadable YOLO26n catalog */}
      <div className="space-y-2.5">
        <div className="text-xs font-medium text-slate-300">{t.aiDownloadSection}</div>
        <div className="space-y-2">
          {MODEL_CATALOG.map((item) => {
            const isActive = modelMeta?.name === item.filename && aiStatus === 'ready';
            const busy = downloadingId === item.id;
            return (
              <div
                key={item.id}
                className="flex flex-wrap min-[400px]:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 rounded-xl border border-white/10 bg-[#0b0e13] px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
                    {item.name}
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                    {item.precision} · {item.sizeLabel} · {item.inputSize}×{item.inputSize}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isDownloading}
                  onClick={() => void handleCatalogClick(item)}
                  className={`inline-flex min-h-[40px] w-full min-[400px]:w-auto shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold leading-tight text-center transition-colors cursor-pointer disabled:opacity-50 ${
                    isActive
                      ? 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                      : item.bundled
                        ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                        : 'bg-white/10 text-slate-100 hover:bg-white/15'
                  }`}
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {busy
                      ? t.aiDownloading
                      : isActive
                        ? t.aiActiveBadge
                        : item.bundled
                          ? t.aiLoadBuiltIn
                          : t.aiDownloadBtn}
                  </span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Custom direct .onnx URL downloader */}
        <div className="space-y-1.5 pt-2">
          <label htmlFor="ai-custom-url" className="text-xs text-slate-400">
            {t.aiCustomUrlLabel}
          </label>
          <div className="flex flex-col min-[420px]:flex-row gap-2">
            <input
              id="ai-custom-url"
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder={t.aiCustomUrlPlaceholder}
              className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-white/12 bg-[#0b0e13] px-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={isDownloading || !customUrl.trim()}
              onClick={() => void handleCustomUrlDownload()}
              className="inline-flex min-h-[44px] w-full min-[420px]:w-auto shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:bg-white/10 disabled:text-slate-500 whitespace-nowrap cursor-pointer"
            >
              <Link2 className="h-4 w-4 shrink-0" />
              <span>{t.aiDownloadBtn}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Input size selector */}
      <div className="space-y-2 border-t border-white/10 pt-4">
        <div className="flex items-center justify-between text-xs text-slate-300">
          <span>{t.aiInputSize}</span>
          <span className="tabular-nums text-amber-400 font-semibold">{ai.inputSize}px</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#0b0e13] p-1 border border-white/10">
          {([320, 416, 640] as YoloInputSize[]).map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => onUpdateAI({ inputSize: sz })}
              className={`min-h-[42px] rounded-lg text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
                ai.inputSize === sz
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {sz}
            </button>
          ))}
        </div>
      </div>

      {/* Confidence slider */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs text-slate-300">
          <label htmlFor="ai-conf-slider">{t.aiConfidence}</label>
          <span className="tabular-nums font-semibold text-white">
            {Math.round(ai.confidenceThreshold * 100)}%
          </span>
        </div>
        <input
          id="ai-conf-slider"
          type="range"
          min={0.15}
          max={0.85}
          step={0.01}
          value={ai.confidenceThreshold}
          onChange={(e) => onUpdateAI({ confidenceThreshold: parseFloat(e.target.value) })}
          className="dd-slider"
        />
      </div>

      {/* Forward-collision warning */}
      <label className="flex min-h-[48px] items-start justify-between gap-4 border-t border-white/10 pt-4 cursor-pointer">
        <div>
          <div className="text-sm font-medium text-slate-100">{t.aiCollisionWarning}</div>
          <div className="text-xs text-slate-400 mt-0.5">{t.aiCollisionAdvisory}</div>
        </div>
        <input
          type="checkbox"
          checked={ai.collisionWarning}
          onChange={(e) => onUpdateAI({ collisionWarning: e.target.checked })}
          className="mt-1 h-5 w-5 shrink-0 accent-amber-500 cursor-pointer"
        />
      </label>

      {/* Editable class names */}
      <div className="space-y-2 border-t border-white/10 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="ai-classes-box" className="text-xs font-medium text-slate-300">
            {t.aiClasses}
          </label>
          <button
            type="button"
            onClick={() => {
              setClassesText(COCO_CLASSES.join(', '));
              onUpdateAI({ classNames: [...COCO_CLASSES] });
            }}
            className="min-h-[36px] rounded-lg border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            {t.aiCocoPreset}
          </button>
        </div>
        <textarea
          id="ai-classes-box"
          rows={3}
          value={classesText}
          onChange={(e) => setClassesText(e.target.value)}
          className="w-full rounded-xl border border-white/12 bg-[#0b0e13] p-3 text-xs text-slate-200 focus:border-amber-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={applyClasses}
          className="min-h-[42px] rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
        >
          {t.aiSaveClasses}
        </button>
      </div>
    </div>
  );
}
