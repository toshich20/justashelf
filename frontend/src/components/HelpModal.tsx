import { TuiPanel } from './TuiPanel';

interface HelpModalProps {
  isAdmin?: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  ['↑ / ↓ (j / k)', 'Перемещение по списку объектов / категорий'],
  ['← / → (h / l)', 'Переключение полок (или друзей во вкладке «Друзья»)'],
  ['Space', 'Быстро переключить статус выбранного объекта'],
  ['Enter / e', 'Редактировать выбранный объект'],
  ['n', 'Открыть окно добавления (ссылка / текст / скриншот)'],
  ['/', 'Фокус на строку поиска'],
  ['1 / 2 / 3', 'Переключение разделов: Полка / Друзья / Категории'],
  ['Ctrl+V', 'Вставить изображение из буфера (добавление и редактирование)'],
  ['Ctrl+Enter', 'Сохранить объект в окне редактирования'],
  ['Esc', 'Закрыть модальное окно / снять фокус'],
  ['?', 'Показать / скрыть эту справку'],
];

export function HelpModal({ isAdmin = false, onClose }: HelpModalProps) {
  const shortcuts = isAdmin
    ? SHORTCUTS.map(([k, d]) =>
        k === '1 / 2 / 3'
          ? ['1 / 2 / 3 / 4', 'Переключение разделов: Полка / Друзья / Категории / Админ']
          : [k, d]
      )
    : SHORTCUTS;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
        <TuiPanel title="keybindings :: help" rightLabel="[Esc to close]" active>
          <div className="space-y-1.5">
            {shortcuts.map(([key, desc]) => (
              <div
                key={key}
                className="flex items-center justify-between gap-4 border-b border-[#262b3d]/60 py-1.5 text-xs"
              >
                <span className="px-1.5 py-0.5 border border-[#7dcfff]/50 bg-[#7dcfff]/10 text-[#7dcfff] font-semibold min-w-[90px] text-center">
                  {key}
                </span>
                <span className="text-[#c0caf5] flex-1">{desc}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-end">
            <button onClick={onClose} className="tui-btn tui-btn-primary">
              [close]
            </button>
          </div>
        </TuiPanel>
      </div>
    </div>
  );
}
