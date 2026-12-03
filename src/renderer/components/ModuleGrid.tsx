import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { MAX_GRID_SLOTS, type GridColumns, type GridSlot, type ModuleId } from '../../shared/modules.js';
import { useLocale } from '../i18n.js';

interface GridMove {
  source: ModuleId;
  target: number | null;
  keyboard: boolean;
}

export function ModuleGrid({ columns, slots, visible, saving, getName, renderCard, onMove }: {
  columns: GridColumns;
  slots: readonly GridSlot[];
  visible: readonly ModuleId[];
  saving: boolean;
  getName: (id: ModuleId) => string;
  renderCard: (id: ModuleId, controls: ReactNode) => ReactNode;
  onMove: (source: ModuleId, target: number) => void;
}) {
  const { t } = useLocale();
  const [move, setMove] = useState<GridMove | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef<ModuleId | null>(null);
  const active = move && !saving && visible.includes(move.source) ? move : null;
  const visibleSlots = slots.map((id) => id !== null && visible.includes(id) ? id : null);
  const occupiedSlots = visibleSlots.flatMap((id, index) => id === null ? [] : [index]);
  const last = occupiedSlots.at(-1) ?? -1;
  const end = Math.min(MAX_GRID_SLOTS, (Math.ceil((last + 1) / columns) + (active ? 1 : 0)) * columns);

  useLayoutEffect(() => {
    if (!saving && restoreFocus.current) {
      grid.current?.querySelector<HTMLButtonElement>(`[data-grid-grip="${restoreFocus.current}"]`)?.focus();
      restoreFocus.current = null;
    }
  }, [slots, move, saving]);

  function commit(source: ModuleId, target: number, keyboard = false) {
    setMove(null);
    if (slots[target] === source) return;
    if (keyboard) restoreFocus.current = source;
    onMove(source, target);
  }

  function toggleMove(id: ModuleId, index: number) {
    if (saving) return;
    if (active?.keyboard && active.source === id && active.target !== null) commit(id, active.target, true);
    else setMove({ source: id, target: index, keyboard: true });
  }

  function moveWithKeys(event: KeyboardEvent, id: ModuleId, index: number) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) toggleMove(id, index);
      return;
    }
    if (!active?.keyboard || active.source !== id || active.target === null) return;
    const current = active.target;
    let target: number;
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        setMove(null);
        grid.current?.querySelector(`[data-grid-grip="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return;
      case 'ArrowLeft': target = current % columns > 0 ? current - 1 : current; break;
      case 'ArrowRight': target = current % columns < columns - 1 ? current + 1 : current; break;
      case 'ArrowUp': target = current - columns; break;
      case 'ArrowDown': target = current + columns; break;
      default: return;
    }
    event.preventDefault();
    if (target < 0 || target >= end || target === current) return;
    setMove({ ...active, target });
    grid.current?.querySelector(`[data-grid-slot="${target}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  if (last < 0) return null;

  // Keep the saved slot indices and internal gaps while hiding unused outer tracks.
  const occupiedColumns = occupiedSlots.map((index) => index % columns);
  const firstColumn = active ? 0 : Math.min(...occupiedColumns);
  const lastColumn = active ? columns - 1 : Math.max(...occupiedColumns);
  const firstSlot = active ? 0 : Math.floor(occupiedSlots[0] / columns) * columns;

  return (
    <>
      <div className="module-list module-list-grid" data-columns={columns} ref={grid}
        style={{ '--columns': lastColumn - firstColumn + 1 } as CSSProperties}>
        {Array.from({ length: end - firstSlot }, (_, offset) => {
          const index = firstSlot + offset;
          const column = index % columns;
          if (column < firstColumn || column > lastColumn) return null;
          const id = visibleSlots[index] ?? null;
          const targeted = active?.target === index;
          const className = [
            'module-slot',
            id === null && 'module-grid-empty',
            active && 'module-grid-moving',
            targeted && 'module-grid-target',
            active && !active.keyboard && id === active.source && 'module-dragging',
          ].filter(Boolean).join(' ');
          return (
            <div key={id ?? `empty-${index}`} className={className} data-grid-slot={index}
              aria-hidden={id === null ? true : undefined}
              onDragOver={(event) => {
                if (!active || active.keyboard || active.source === id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (!targeted) setMove({ ...active, target: index });
              }}
              onDragLeave={(event) => {
                if (active && !active.keyboard && targeted && !event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setMove({ ...active, target: null });
                }
              }}
              onDrop={(event) => {
                if (!active || active.keyboard) return;
                event.preventDefault();
                commit(active.source, index);
              }}>
              {id !== null && renderCard(id,
                <button type="button" className="icon-btn module-grid-grip" data-grid-grip={id}
                  draggable={!saving} aria-disabled={saving}
                  aria-pressed={Boolean(active?.keyboard && active.source === id)}
                  title={t('layout.move', { name: getName(id) })} aria-label={t('layout.move', { name: getName(id) })}
                  onDragStart={(event) => {
                    if (saving) { event.preventDefault(); return; }
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', id);
                    setMove({ source: id, target: null, keyboard: false });
                  }}
                  onDragEnd={() => setMove(null)}
                  onClick={() => toggleMove(id, index)}
                  onKeyDown={(event) => moveWithKeys(event, id, index)}
                  onBlur={() => { if (active?.keyboard && active.source === id) setMove(null); }}>
                  ⠿
                </button>)}
            </div>
          );
        })}
      </div>
      <div className="visually-hidden" role="status">
        {active?.keyboard && active.target !== null && t('layout.movePosition', {
          row: Math.floor(active.target / columns) + 1, column: active.target % columns + 1,
        })}
      </div>
    </>
  );
}
