import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { Category, FieldDefinition, FieldType } from '../types';
import { TuiPanel } from './TuiPanel';

interface CategoriesViewProps {
  categories: Category[];
  initialSelectedId?: number | null;
  onRefresh: () => Promise<void>;
}

const ACCENT_PRESETS = ['#7dcfff', '#bb9af7', '#73daca', '#e0af68', '#ff9e64', '#9ece6a', '#f7768e'];
const ICON_PRESETS = ['#', '▶', '◈', '¤', '♨', '§', '★', '♪', '⚙', '⌘', '✦', '⚡'];

export function CategoriesView({ categories, initialSelectedId, onRefresh }: CategoriesViewProps) {
  const [selectedId, setSelectedId] = useState<number | 'new'>(
    initialSelectedId ?? categories[0]?.id ?? 'new'
  );
  const existing = selectedId === 'new' ? null : categories.find((c) => c.id === selectedId) || null;

  const [slug, setSlug] = useState(existing?.slug || '');
  const [name, setName] = useState(existing?.name || '');
  const [icon, setIcon] = useState(existing?.icon || '#');
  const [accentColor, setAccentColor] = useState(existing?.accentColor || '#7dcfff');
  const [description, setDescription] = useState(existing?.description || '');
  const [fields, setFields] = useState<FieldDefinition[]>(existing?.fieldSchema || []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dragHandleIdx, setDragHandleIdx] = useState<number | null>(null);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  // Sync editor when navigated here with a specific category (e.g. just cloned from a friend)
  useEffect(() => {
    if (!initialSelectedId) return;
    const target = categories.find((c) => c.id === initialSelectedId);
    if (target) {
      selectCategory(target);
    }
  }, [initialSelectedId, categories.length]);

  // Arrow-key navigation between categories
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping || e.ctrlKey || e.metaKey || e.altKey || categories.length === 0) return;

      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        const idx = categories.findIndex((c) => c.id === selectedId);
        const next = categories[Math.min(categories.length - 1, idx + 1)] || categories[0];
        selectCategory(next);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        const idx = categories.findIndex((c) => c.id === selectedId);
        const prev = categories[Math.max(0, idx <= 0 ? 0 : idx - 1)] || categories[0];
        selectCategory(prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [categories, selectedId]);

  function selectCategory(cat: Category | 'new') {
    setError('');
    setNotice('');
    if (cat === 'new') {
      setSelectedId('new');
      setSlug('');
      setName('');
      setIcon('★');
      setAccentColor('#7dcfff');
      setDescription('');
      setFields([{ key: 'note', label: 'Заметка', type: 'string', required: false, placeholder: '' }]);
    } else {
      setSelectedId(cat.id);
      setSlug(cat.slug);
      setName(cat.name);
      setIcon(cat.icon);
      setAccentColor(cat.accentColor);
      setDescription(cat.description || '');
      setFields(cat.fieldSchema.map((f) => ({ ...f })));
    }
  }

  function addField() {
    setFields((prev) => [
      ...prev,
      { key: `field_${prev.length + 1}`, label: 'Новое поле', type: 'string', required: false, placeholder: '' },
    ]);
  }

  function updateField(idx: number, patch: Partial<FieldDefinition>) {
    setFields((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  }

  function removeField(idx: number) {
    setFields((prev) => prev.filter((_, i) => i !== idx));
  }

  function moveField(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= fields.length) return;
    setFields((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }

  async function handleSave() {
    setError('');
    setNotice('');
    if (!slug.trim() || !name.trim()) {
      setError('Укажите slug и название категории');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        slug: slug.trim().toLowerCase(),
        name: name.trim(),
        icon: icon.trim() || '#',
        accentColor,
        description: description.trim(),
        fieldSchema: fields.filter((f) => f.key.trim()),
      };
      let saved: Category;
      if (existing) {
        saved = await api.updateCategory(existing.id, payload);
        setNotice(`Категория «${saved.name}» обновлена`);
      } else {
        saved = await api.createCategory(payload);
        setNotice(`Категория «${saved.name}» создана — теперь доступна в формах и AI!`);
      }
      await onRefresh();
      setSelectedId(saved.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сохранения категории');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!existing) return;
    if (!confirm(`Удалить категорию «${existing.name}»?`)) return;
    setError('');
    try {
      const deletedId = existing.id;
      await api.deleteCategory(deletedId);
      const remaining = categories.filter((c) => c.id !== deletedId);
      await onRefresh();
      selectCategory(remaining[0] || 'new');
      setNotice('Категория удалена');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить');
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left: List */}
      <div className="lg:col-span-4 space-y-3">
        <TuiPanel
          title="categories :: shelves (↑↓)"
          rightLabel={`[${categories.length}]`}
        >
          <button
            type="button"
            onClick={() => selectCategory('new')}
            className="tui-btn tui-btn-primary w-full mb-3"
          >
            [+ новая категория]
          </button>

          <div className="space-y-1.5">
            {categories.map((cat) => {
              const active = selectedId === cat.id;
              return (
                <div
                  key={cat.id}
                  onClick={() => selectCategory(cat)}
                  className={`border p-2.5 cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                    active
                      ? 'border-[#7dcfff] bg-[#161925]'
                      : 'border-[#262b3d] bg-[#0c0e14] hover:border-[#565f89]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold flex items-center gap-2">
                      <span style={{ color: cat.accentColor }}>{cat.icon}</span>
                      <span className="truncate">{cat.name}</span>
                    </div>
                    <div className="text-[0.72rem] text-[#565f89]">
                      slug: {cat.slug} · {cat.fieldSchema.length} полей
                    </div>
                  </div>
                  <span className="text-[0.72rem] text-[#7982a9]">({cat.itemCount})</span>
                </div>
              );
            })}
          </div>
        </TuiPanel>
      </div>

      {/* Right: Schema Editor */}
      <div className="lg:col-span-8">
        <TuiPanel
          title={existing ? `schema :: ${existing.slug}` : 'schema :: new category'}
          rightLabel={existing ? `[${fields.length} полей]` : '[new]'}
          active
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[0.72rem] uppercase text-[#7982a9] mb-1">
                  название *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Настольные игры / Подкасты / Игры"
                  className="tui-input"
                />
              </div>
              <div>
                <label className="block text-[0.72rem] uppercase text-[#7982a9] mb-1">
                  slug (латиница) *
                </label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                  placeholder="boardgames"
                  className="tui-input"
                />
              </div>
            </div>

            <div>
              <label className="block text-[0.72rem] uppercase text-[#7982a9] mb-1">
                описание <span className="text-[#565f89]">(помогает AI точнее классифицировать)</span>
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Что хранится на этой полке..."
                className="tui-input text-xs"
              />
            </div>

            {/* Icon & Accent Color */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[0.72rem] uppercase text-[#7982a9] mb-1">
                  символ (icon)
                </label>
                <div className="flex flex-wrap gap-1">
                  {ICON_PRESETS.map((ic) => (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setIcon(ic)}
                      className={`w-7 h-7 border text-xs cursor-pointer ${
                        icon === ic
                          ? 'border-[#7dcfff] bg-[#7dcfff]/15 text-[#7dcfff]'
                          : 'border-[#262b3d] bg-[#0c0e14] text-[#7982a9]'
                      }`}
                    >
                      {ic}
                    </button>
                  ))}
                  <input
                    type="text"
                    maxLength={4}
                    value={icon}
                    onChange={(e) => setIcon(e.target.value)}
                    className="tui-input w-12 text-center py-0.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[0.72rem] uppercase text-[#7982a9] mb-1">
                  акцентный цвет
                </label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {ACCENT_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAccentColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 cursor-pointer border-2 ${
                        accentColor === c ? 'border-white' : 'border-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Field Schema Builder */}
            <div className="border border-[#262b3d] bg-[#0c0e14] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[0.72rem] uppercase text-[#7dcfff]">
                  field_schema (динамические поля)
                </span>
                <button type="button" onClick={addField} className="tui-btn py-1 text-[0.72rem]">
                  [+ поле]
                </button>
              </div>

              {fields.length === 0 ? (
                <div className="text-xs text-[#565f89] py-3 text-center">
                  Полей пока нет — нажмите [+ поле], чтобы добавить.
                </div>
              ) : (
                <div className="space-y-2">
                  {fields.map((f, idx) => {
                    const isDragged = draggedIdx === idx;
                    const isDropTarget = dragOverIdx === idx && draggedIdx !== null && draggedIdx !== idx;
                    return (
                      <div
                        key={idx}
                        draggable={dragHandleIdx === idx}
                        onDragStart={(e) => {
                          setDraggedIdx(idx);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', String(idx));
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverIdx !== idx) setDragOverIdx(idx);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (draggedIdx !== null && draggedIdx !== idx) {
                            moveField(draggedIdx, idx);
                          }
                          setDraggedIdx(null);
                          setDragOverIdx(null);
                          setDragHandleIdx(null);
                        }}
                        onDragEnd={() => {
                          setDraggedIdx(null);
                          setDragOverIdx(null);
                          setDragHandleIdx(null);
                        }}
                        className={`flex flex-wrap sm:flex-nowrap gap-1.5 items-center border bg-[#11131b] p-2 transition-colors ${
                          isDropTarget
                            ? 'border-[#7dcfff] bg-[#7dcfff]/10'
                            : isDragged
                            ? 'border-[#7dcfff]/50 opacity-50'
                            : 'border-[#262b3d]/80'
                        }`}
                      >
                        {/* Drag handle + quick up/down buttons */}
                        <div className="flex items-center gap-0.5 shrink-0">
                          <span
                            onMouseDown={() => setDragHandleIdx(idx)}
                            onMouseUp={() => setDragHandleIdx(null)}
                            title="Перетащите вверх/вниз для изменения порядка"
                            className="cursor-grab active:cursor-grabbing text-[#565f89] hover:text-[#7dcfff] p-1 select-none"
                          >
                            <GripVertical className="w-4 h-4" />
                          </span>
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveField(idx, idx - 1)}
                              title="Поднять выше"
                              className="text-[#565f89] hover:text-[#7dcfff] disabled:opacity-25 cursor-pointer p-0.5 leading-none"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === fields.length - 1}
                              onClick={() => moveField(idx, idx + 1)}
                              title="Опустить ниже"
                              className="text-[#565f89] hover:text-[#7dcfff] disabled:opacity-25 cursor-pointer p-0.5 leading-none"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-12 gap-1.5 items-center flex-1 min-w-0">
                          <input
                            type="text"
                            value={f.key}
                            onChange={(e) =>
                              updateField(idx, {
                                key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
                              })
                            }
                            placeholder="key"
                            className="tui-input col-span-3 text-xs py-1"
                          />
                          <input
                            type="text"
                            value={f.label}
                            onChange={(e) => updateField(idx, { label: e.target.value })}
                            placeholder="Название поля"
                            className="tui-input col-span-3 text-xs py-1"
                          />
                          <select
                            value={f.type}
                            onChange={(e) => updateField(idx, { type: e.target.value as FieldType })}
                            className="tui-input col-span-2 text-xs py-1"
                          >
                            <option value="string">string</option>
                            <option value="number">number</option>
                            <option value="url">url</option>
                            <option value="list">list</option>
                            <option value="boolean">boolean</option>
                          </select>
                          <input
                            type="text"
                            value={f.placeholder || ''}
                            onChange={(e) => updateField(idx, { placeholder: e.target.value })}
                            placeholder="placeholder"
                            className="tui-input col-span-3 text-xs py-1"
                          />
                          <button
                            type="button"
                            onClick={() => removeField(idx)}
                            className="tui-btn tui-btn-danger col-span-1 py-1 px-0 h-8"
                            title="Удалить поле"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {notice && (
              <div className="border border-[#9ece6a]/50 bg-[#9ece6a]/10 text-[#9ece6a] px-2.5 py-2 text-xs">
                ✓ {notice}
              </div>
            )}
            {error && (
              <div className="border border-[#f7768e]/50 bg-[#f7768e]/10 text-[#f7768e] px-2.5 py-2 text-xs">
                ! {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[#262b3d]">
              {existing ? (
                <button type="button" onClick={handleDelete} className="tui-btn tui-btn-danger">
                  [удалить категорию]
                </button>
              ) : (
                <span className="text-[0.72rem] text-[#565f89]">
                  личная категория (доступна только вам и видна друзьям)
                </span>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="tui-btn tui-btn-primary font-semibold"
              >
                {saving ? '>> сохранение...' : '>> сохранить схему'}
              </button>
            </div>
          </div>
        </TuiPanel>
      </div>
    </div>
  );
}
