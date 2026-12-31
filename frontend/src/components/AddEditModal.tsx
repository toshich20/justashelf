import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { Category, FieldDefinition, Item, ItemPayload, ItemStatus } from '../types';
import { TuiPanel } from './TuiPanel';

interface AddEditModalProps {
  categories: Category[];
  editItem?: Item | null;
  defaultCategoryId?: number | null;
  autoReanalyze?: boolean;
  onSaved: (item: Item) => void;
  onClose: () => void;
}

const STATUSES: { value: ItemStatus; label: string; color: string }[] = [
  { value: 'SAVED', label: '[saved]', color: 'var(--accent-primary)' },
  { value: 'ARCHIVED', label: '[archived]', color: 'var(--text-muted)' },
];

export function AddEditModal({
  categories,
  editItem,
  defaultCategoryId,
  autoReanalyze = false,
  onSaved,
  onClose,
}: AddEditModalProps) {
  const isEditing = Boolean(editItem);
  const [step, setStep] = useState<'input' | 'edit'>(isEditing ? 'edit' : 'input');

  // Step 1 input state
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [hintCategoryId, setHintCategoryId] = useState<number | ''>(defaultCategoryId || '');
  const [analyzing, setAnalyzing] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Step 2 form state
  const [categoryId, setCategoryId] = useState<number>(
    editItem?.categoryId || defaultCategoryId || categories[0]?.id || 1
  );
  const [title, setTitle] = useState(editItem?.title || '');
  const [status, setStatus] = useState<ItemStatus>(editItem?.status || 'SAVED');
  const [isPrivate, setIsPrivate] = useState<boolean>(editItem?.isPrivate ?? false);
  const [summary, setSummary] = useState(editItem?.summary || '');
  const [sourceUrl, setSourceUrl] = useState(editItem?.sourceUrl || '');
  const [imageUrl, setImageUrl] = useState(editItem?.imageUrl || '');
  const [metadata, setMetadata] = useState<Record<string, unknown>>(editItem?.metadata || {});
  const [tagsText, setTagsText] = useState((editItem?.tags || []).join(', '));
  const [storedRawInput, setStoredRawInput] = useState(editItem?.rawInput || '');
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [pipelineSteps, setPipelineSteps] = useState<string[]>([]);

  const [uploadingCover, setUploadingCover] = useState(false);
  const [refreshingImage, setRefreshingImage] = useState(false);
  const [imageOffset, setImageOffset] = useState(1);
  const [imageSourceHint, setImageSourceHint] = useState<string | null>(null);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const didAutoReanalyzeRef = useRef(false);

  const activeCategory = categories.find((c) => c.id === categoryId) || categories[0];

  // Trigger automatic full re-analyze when opened via the card's refresh button
  useEffect(() => {
    if (autoReanalyze && editItem && !didAutoReanalyzeRef.current) {
      didAutoReanalyzeRef.current = true;
      void handleReanalyzeCard();
    }
  }, [autoReanalyze, editItem]);

  // Clean up object URL
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Clipboard image paste support on BOTH Step 1 (AI Vision input) and Step 2 (cover upload)
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      let imageFile: File | null = null;
      const items = e.clipboardData?.items;
      if (items) {
        for (const item of items) {
          if (item.type.startsWith('image/')) {
            imageFile = item.getAsFile();
            if (imageFile) break;
          }
        }
      }
      if (!imageFile && e.clipboardData?.files?.length) {
        const firstImg = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
        if (firstImg) imageFile = firstImg;
      }
      if (!imageFile) return;

      e.preventDefault();
      if (step === 'input') {
        attachFile(imageFile);
      } else {
        void handleCoverUpload(imageFile, 'вставлено из буфера (Ctrl+V)');
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [step, previewUrl]);

  // Ctrl+Enter save on Step 2
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      } else if (step === 'edit' && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        void handleSave();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function attachFile(file: File) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setError('');
  }

  async function handleAnalyze() {
    if (!rawText.trim() && !selectedFile) {
      setError('Вставьте ссылку, текст или прикрепите скриншот');
      return;
    }
    setError('');
    setAnalyzing(true);
    try {
      const draft = await api.analyze({
        text: rawText.trim() || undefined,
        image: selectedFile,
        categoryId: hintCategoryId ? Number(hintCategoryId) : null,
      });
      setCategoryId(draft.categoryId);
      setTitle(draft.title || '');
      setSummary(draft.summary || '');
      setSourceUrl(draft.sourceUrl || '');
      setImageUrl(draft.imageUrl || '');
      setMetadata(draft.metadata || {});
      setTagsText((draft.tags || []).join(', '));
      setStoredRawInput(draft.rawInput || rawText);
      setAiNote(draft.aiNote);
      setPipelineSteps(draft.pipelineSteps || []);
      setImageOffset(1);
      setImageSourceHint(null);
      setStep('edit');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка AI-анализа');
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleReanalyzeCard(overrideCategoryId?: number) {
    const targetCategoryId = overrideCategoryId ?? categoryId;
    const inputText = (storedRawInput || [title, summary].filter(Boolean).join('\n') || sourceUrl).trim();
    if (!inputText && !sourceUrl.trim()) {
      if (overrideCategoryId === undefined) {
        setError('Нет исходного текста или ссылки для повторного анализа');
      }
      return;
    }
    setError('');
    setReanalyzing(true);
    try {
      const draft = await api.analyze({
        text: inputText || undefined,
        url: sourceUrl.trim() || undefined,
        categoryId: targetCategoryId || null,
      });
      setCategoryId(draft.categoryId);
      setTitle(draft.title || title);
      setSummary(draft.summary || '');
      if (draft.sourceUrl) setSourceUrl(draft.sourceUrl);
      if (draft.imageUrl && (!imageUrl || !imageUrl.toLowerCase().endsWith('.gif'))) {
        setImageUrl(draft.imageUrl);
      }
      setMetadata(draft.metadata || {});
      setTagsText((draft.tags || []).join(', '));
      if (draft.rawInput) setStoredRawInput(draft.rawInput);
      setAiNote(draft.aiNote);
      setPipelineSteps(draft.pipelineSteps || []);
      setImageOffset(1);
      setImageSourceHint(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка повторного AI-анализа');
    } finally {
      setReanalyzing(false);
    }
  }

  function handleCategoryChange(newCategoryId: number) {
    if (newCategoryId === categoryId) return;
    setCategoryId(newCategoryId);
    const hasContent = Boolean((storedRawInput || title || summary || sourceUrl).trim());
    if (hasContent) {
      void handleReanalyzeCard(newCategoryId);
    }
  }

  async function handleRefreshImage() {
    const query = (title || storedRawInput).trim();
    if (!query && !sourceUrl.trim()) {
      setError('Укажите название или ссылку, чтобы подобрать другую картинку');
      return;
    }
    setError('');
    setRefreshingImage(true);
    try {
      const res = await api.refreshImage({
        query,
        categorySlug: activeCategory?.slug,
        sourceUrl: sourceUrl.trim() || undefined,
        offset: imageOffset,
      });
      setImageUrl(res.imageUrl);
      setImageOffset(res.nextOffset);
      setImageSourceHint(`${res.source} (${res.nextOffset === 0 ? res.totalCandidates : res.nextOffset}/${res.totalCandidates})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось найти другое фото');
    } finally {
      setRefreshingImage(false);
    }
  }

  async function handleSkipToManual() {
    setError('');
    if (selectedFile) {
      try {
        setUploadingCover(true);
        const up = await api.uploadImage(selectedFile);
        setImageUrl(up.url);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Не удалось загрузить картинку');
        return;
      } finally {
        setUploadingCover(false);
      }
    }
    if (rawText.trim()) {
      const urlMatch = rawText.match(/https?:\/\/\S+/i);
      if (urlMatch) setSourceUrl(urlMatch[0]);
      else setTitle(rawText.trim().split('\n')[0].slice(0, 120));
      setStoredRawInput(rawText.trim());
    }
    if (hintCategoryId) setCategoryId(Number(hintCategoryId));
    setStep('edit');
  }

  async function handleCoverUpload(file: File, sourceLabel?: string) {
    setUploadingCover(true);
    setError('');
    try {
      const up = await api.uploadImage(file);
      setImageUrl(up.url);
      setImageSourceHint(sourceLabel || 'загружено вручную');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить обложку');
    } finally {
      setUploadingCover(false);
    }
  }

  function updateMetaField(field: FieldDefinition, rawVal: unknown) {
    setMetadata((prev) => {
      const next = { ...prev };
      if (rawVal === '' || rawVal === null || rawVal === undefined) {
        delete next[field.key];
      } else {
        next[field.key] = rawVal;
      }
      return next;
    });
  }

  async function handleSave() {
    if (!title.trim()) {
      setError('Укажите название объекта');
      return;
    }
    setSaving(true);
    setError('');
    try {
      // Clean metadata according to active schema
      const cleanedMeta: Record<string, unknown> = {};
      for (const field of activeCategory?.fieldSchema || []) {
        const val = metadata[field.key];
        if (val === undefined || val === null || val === '') continue;
        if (field.type === 'list') {
          if (Array.isArray(val)) {
            const arr = val.map((v) => String(v).trim()).filter(Boolean);
            if (arr.length) cleanedMeta[field.key] = arr;
          } else {
            const raw = String(val);
            const arr = (raw.includes('\n') || field.key === 'steps' || field.key === 'ingredients'
              ? raw.split(/\r?\n+/)
              : raw.split(/[,]+/))
              .map((s) => s.trim())
              .filter(Boolean);
            if (arr.length) cleanedMeta[field.key] = arr;
          }
        } else if (field.type === 'number') {
          const num = Number(val);
          cleanedMeta[field.key] = Number.isNaN(num) ? val : num;
        } else if (field.type === 'boolean') {
          cleanedMeta[field.key] = Boolean(val);
        } else {
          cleanedMeta[field.key] = String(val).trim();
        }
      }

      const tags = tagsText
        .split(/[,#\s]+/)
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      const payload: ItemPayload = {
        categoryId,
        title: title.trim(),
        status,
        isPrivate,
        summary: summary.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
        sourceUrl: sourceUrl.trim() || undefined,
        metadata: cleanedMeta,
        tags,
        rawInput: storedRawInput || undefined,
      };

      const saved = editItem
        ? await api.updateItem(editItem.id, payload)
        : await api.createItem(payload);
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <TuiPanel
          title={
            isEditing
              ? `edit :: #${editItem?.id}`
              : step === 'input'
              ? 'add :: step 1/2 — input (url / text / screenshot)'
              : 'add :: step 2/2 — preview & edit'
          }
          rightLabel={
            <button
              type="button"
              onClick={onClose}
              className="text-ink-muted hover:text-danger cursor-pointer"
            >
              [Esc ×]
            </button>
          }
          active
          bodyClassName="max-h-[85vh] overflow-y-auto"
        >
          {step === 'input' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-[0.72rem] uppercase text-ink-dim mb-1.5">
                  ссылка, заметка или описание
                </label>
                <textarea
                  rows={4}
                  autoFocus
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Вставьте URL (Кинопоиск, Ozon, Яндекс Карты, GitHub, рецепт...) или напишите название фильма, места, книги..."
                  className="tui-input resize-y"
                />
              </div>

              {/* Image Dropzone + Clipboard Paste */}
              <div>
                <label className="block text-[0.72rem] uppercase text-ink-dim mb-1.5">
                  скриншот / фото <span className="text-ink-muted">(drag-and-drop или Ctrl+V)</span>
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file && file.type.startsWith('image/')) attachFile(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border border-dashed rounded-card p-4 text-center cursor-pointer transition-colors ${
                    dragOver
                      ? 'border-accent bg-accent/10'
                      : 'border-line bg-canvas hover:border-line-strong'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) attachFile(f);
                    }}
                  />
                  {previewUrl ? (
                    <div className="flex items-center gap-3 text-left">
                      <img
                        src={previewUrl}
                        alt="preview"
                        className="w-20 h-20 object-cover border border-line rounded-chip shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs text-teal truncate">{selectedFile?.name}</div>
                        <div className="text-[0.72rem] text-ink-muted">
                          {selectedFile ? `${Math.round(selectedFile.size / 1024)} KB` : ''} · готов к Vision-анализу
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedFile(null);
                            setPreviewUrl(null);
                          }}
                          className="text-[0.72rem] text-danger hover:underline mt-1 cursor-pointer"
                        >
                          [убрать изображение]
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-ink-muted py-2">
                      ┌─ перетащите скриншот сюда, нажмите для выбора или вставьте <span className="text-accent">Ctrl+V</span> ─┐
                    </div>
                  )}
                </div>
              </div>

              {/* Optional Category Hint */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[0.72rem] uppercase text-ink-dim">полка:</span>
                <select
                  value={hintCategoryId}
                  onChange={(e) => setHintCategoryId(e.target.value ? Number(e.target.value) : '')}
                  className="tui-input w-auto min-w-[220px] py-1 text-xs"
                >
                  <option value="">auto (определит AI)</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.icon} {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              {analyzing && (
                <div className="border border-accent/50 rounded-card bg-accent/5 p-3 text-xs space-y-1">
                  <div className="text-accent animate-pulse">
                    &gt; AI-пайплайн анализирует входные данные...
                  </div>
                  <div className="text-ink-muted text-[0.72rem]">
                    {selectedFile
                      ? '  ├─ Vision-распознавание скриншота...'
                      : '  ├─ OpenGraph / YouTube / веб-обогащение + классификация...'}
                  </div>
                </div>
              )}

              {error && (
                <div className="border border-danger/60 rounded-ctrl bg-danger/10 text-danger px-2.5 py-2 text-xs">
                  ! {error}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  disabled={analyzing || uploadingCover}
                  onClick={handleSkipToManual}
                  className="tui-btn text-ink-dim"
                >
                  [заполнить вручную →]
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={onClose} className="tui-btn">
                    [отмена]
                  </button>
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={handleAnalyze}
                    className="tui-btn tui-btn-primary font-semibold"
                  >
                    {analyzing ? '>> анализ...' : '>> распознать через AI →'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* AI pipeline note + full card re-analyze action */}
              <div className="border border-line rounded-card bg-canvas px-2.5 py-2 text-[0.72rem] flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1 flex-1 min-w-[200px]">
                  {reanalyzing ? (
                    <div className="text-accent animate-pulse flex items-center gap-1.5">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>
                        Перезапуск AI-пайплайна для полки «{activeCategory?.name || '...'}»...
                      </span>
                    </div>
                  ) : aiNote ? (
                    <>
                      <div className="text-teal">✓ {aiNote}</div>
                      {pipelineSteps.length > 0 && (
                        <div className="text-ink-muted space-y-0.5">
                          {pipelineSteps.map((s, idx) => (
                            <div key={idx}>  · {s}</div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-ink-muted">
                      Заметили неточность или галлюцинацию? Прогоните карточку через AI повторно.
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={reanalyzing || saving}
                  onClick={() => void handleReanalyzeCard()}
                  title="Прогнать всю карточку через AI-пайплайн заново"
                  className="tui-btn py-1 px-2 text-[0.72rem] text-accent border-accent/40 shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${reanalyzing ? 'animate-spin' : ''}`} />
                  <span>{reanalyzing ? 'анализ...' : 'прогнать AI'}</span>
                </button>
              </div>

              {/* Category & Status Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[0.72rem] uppercase text-ink-dim mb-1">
                    категория (полка)
                  </label>
                  <select
                    value={categoryId}
                    disabled={reanalyzing || saving}
                    onChange={(e) => handleCategoryChange(Number(e.target.value))}
                    className="tui-input"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon} {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[0.72rem] uppercase text-ink-dim mb-1">
                    статус
                  </label>
                  <div className="grid grid-cols-2 gap-1">
                    {STATUSES.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        onClick={() => setStatus(s.value)}
                        style={{
                          borderColor: status === s.value ? s.color : 'var(--border-dim)',
                          color: status === s.value ? s.color : 'var(--text-muted)',
                          backgroundColor:
                            status === s.value
                              ? `color-mix(in srgb, ${s.color} 14%, transparent)`
                              : 'var(--bg-canvas)',
                        }}
                        className="border rounded-ctrl py-1.5 text-[0.72rem] cursor-pointer transition-colors"
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Title + Cover preview */}
              <div className="flex gap-3 items-start">
                <div className="flex-1 space-y-3">
                  <div>
                    <label className="block text-[0.72rem] uppercase text-ink-dim mb-1">
                      название *
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Название объекта"
                      className="tui-input font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[0.72rem] uppercase text-ink-dim mb-1">
                      исходная ссылка (source_url)
                    </label>
                    <input
                      type="url"
                      value={sourceUrl}
                      onChange={(e) => setSourceUrl(e.target.value)}
                      placeholder="https://..."
                      className="tui-input text-xs"
                    />
                  </div>
                </div>

                {/* Cover thumbnail box + Refresh photo button */}
                <div className="w-24 shrink-0">
                  <label className="block text-[0.72rem] uppercase text-ink-dim mb-1">
                    обложка
                  </label>
                  <div
                    onClick={() => coverInputRef.current?.click()}
                    title="Кликните для выбора файла или нажмите Ctrl+V, чтобы вставить фото из буфера"
                    className="w-24 h-24 border border-line rounded-card bg-canvas flex items-center justify-center cursor-pointer hover:border-accent overflow-hidden relative group"
                  >
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleCoverUpload(f);
                      }}
                    />
                    {imageUrl ? (
                      <img src={imageUrl} alt="cover" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-[0.68rem] text-ink-muted text-center px-1 leading-tight">
                        {uploadingCover ? '...' : '[+ фото / Ctrl+V]'}
                      </span>
                    )}
                    {(refreshingImage || uploadingCover) && (
                      <div className="absolute inset-0 bg-black/70 flex items-center justify-center">
                        <RefreshCw className="w-5 h-5 text-accent animate-spin" />
                      </div>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center justify-center gap-1.5">
                    <button
                      type="button"
                      disabled={refreshingImage || uploadingCover || reanalyzing}
                      onClick={handleRefreshImage}
                      title="Найти другую фотографию"
                      aria-label="Найти другую фотографию"
                      className="tui-btn w-9 h-9 p-0 text-accent"
                    >
                      <RefreshCw strokeWidth={2.2} className={`w-5 h-5 shrink-0 ${refreshingImage ? 'animate-spin' : ''}`} />
                    </button>
                    {imageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setImageUrl('');
                          setImageSourceHint(null);
                        }}
                        title="Убрать обложку"
                        aria-label="Убрать обложку"
                        className="tui-btn tui-btn-danger w-9 h-9 p-0"
                      >
                        <Trash2 strokeWidth={2.2} className="w-5 h-5 shrink-0" />
                      </button>
                    )}
                  </div>
                  {imageSourceHint && (
                    <div className="text-[0.62rem] text-ink-muted truncate mt-0.5" title={imageSourceHint}>
                      {imageSourceHint}
                    </div>
                  )}
                </div>
              </div>

              {/* Summary */}
              <div>
                <label className="block text-[0.72rem] uppercase text-ink-dim mb-1">
                  описание (summary)
                </label>
                <textarea
                  rows={2}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Краткое описание (2-3 предложения)"
                  className="tui-input resize-y"
                />
              </div>

              {/* Dynamic Field Schema Panel */}
              {activeCategory && activeCategory.fieldSchema.length > 0 && (
                <div className="border border-line rounded-card bg-canvas/70 p-3 space-y-2.5">
                  <div className="text-[0.72rem] uppercase tracking-wider flex items-center justify-between">
                    <span style={{ color: activeCategory.accentColor }}>
                      {activeCategory.icon} поля категории «{activeCategory.name}»
                    </span>
                    <span className="text-ink-muted">field_schema</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeCategory.fieldSchema.map((field) => {
                      const val = metadata[field.key];
                      const isWide = field.type === 'list' || field.type === 'url';
                      return (
                        <div key={field.key} className={isWide ? 'sm:col-span-2' : ''}>
                          <label className="block text-[0.72rem] text-ink-dim mb-1">
                            {field.label}{' '}
                            <span className="text-ink-muted">
                              [{field.type}]
                              {field.required ? ' *' : ''}
                            </span>
                          </label>
                          {field.type === 'list' ? (
                            <textarea
                              rows={field.key === 'steps' ? 6 : field.key === 'ingredients' ? 4 : 2}
                              value={
                                Array.isArray(val)
                                  ? val.join('\n')
                                  : typeof val === 'string'
                                  ? val
                                  : ''
                              }
                              onChange={(e) => updateMetaField(field, e.target.value)}
                              placeholder={field.placeholder || 'Каждый пункт с новой строки'}
                              className="tui-input text-xs resize-y leading-relaxed"
                            />
                          ) : field.type === 'boolean' ? (
                            <button
                              type="button"
                              onClick={() => updateMetaField(field, !Boolean(val))}
                              className={`tui-btn text-xs ${
                                val ? 'tui-btn-success' : 'text-ink-muted'
                              }`}
                            >
                              {val ? '[● ДА]' : '[○ НЕТ]'}
                            </button>
                          ) : (
                            <input
                              type={field.type === 'number' ? 'text' : field.type === 'url' ? 'url' : 'text'}
                              value={val !== undefined && val !== null ? String(val) : ''}
                              onChange={(e) => updateMetaField(field, e.target.value)}
                              placeholder={field.placeholder || ''}
                              className="tui-input text-xs"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tags */}
              <div>
                <label className="block text-[0.72rem] uppercase text-ink-dim mb-1">
                  теги <span className="text-ink-muted">(через запятую)</span>
                </label>
                <input
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="sci-fi, weekend, must-see"
                  className="tui-input text-xs"
                />
              </div>

              {error && (
                <div className="border border-danger/60 rounded-ctrl bg-danger/10 text-danger px-2.5 py-2 text-xs">
                  ! {error}
                </div>
              )}

              {/* Explicit Privacy Toggle at Bottom + Save Actions */}
              <div className="pt-3 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setIsPrivate((v) => !v)}
                  className={`flex items-center gap-2.5 px-3 py-2 border rounded-ctrl text-xs cursor-pointer transition-colors ${
                    isPrivate
                      ? 'border-danger bg-danger/12 text-danger'
                      : 'border-teal/60 bg-teal/10 text-teal'
                  }`}
                >
                  <span className="font-bold">
                    {isPrivate ? '[● PRIVATE]' : '[○ PUBLIC]'}
                  </span>
                  <span className="text-[0.72rem] opacity-90">
                    {isPrivate ? 'видно только вам' : 'видно друзьям'}
                  </span>
                </button>

                <div className="flex items-center gap-2 justify-end">
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => setStep('input')}
                      className="tui-btn text-ink-dim"
                    >
                      [← назад]
                    </button>
                  )}
                  <button type="button" onClick={onClose} className="tui-btn">
                    [отмена]
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSave}
                    className="tui-btn tui-btn-primary font-semibold"
                  >
                    {saving ? '>> сохранение...' : '>> сохранить (Ctrl+↵)'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </TuiPanel>
      </div>
    </div>
  );
}
