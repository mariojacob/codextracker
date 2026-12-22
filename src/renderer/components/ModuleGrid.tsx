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
  const last = visibleSlots.reduce((previous, id, index) => id === null ? previous : index, -1);
  // Saved slot numbers run left to right. Each column lays out its own stack by content height.
  const stacks = Array.from({ length: columns }, (_, column) => {
    const indices: number[] = [];
    for (let index = column; index <= last; index += columns) indices.push(index);
    while (indices.length && visibleSlots[indices[indices.length - 1]] === null) indices.pop();
    const next = column + indices.length * columns;
    if ((active || !indices.length) && next < MAX_GRID_SLOTS) indices.push(next);
    return indices;
  });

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
    if (target < 0) return;
    // A neighbouring stack may be shorter. Its last drop target is always reachable.
    target = Math.min(target, stacks[target % columns].at(-1)!);
    if (target === current) return;
    setMove({ ...active, target });
    grid.current?.querySelector(`[data-grid-slot="${target}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function renderSlot(index: number) {
    const id = visibleSlots[index] ?? null;
    const targeted = active?.target === index;
    const canPlace = active && active.source !== id;
    const action = id === null ? t('layout.place') : t('layout.swap');
    const className = [
      'module-slot',
      id === null && 'module-grid-empty',
      id === null && index < last && 'module-grid-gap',
      active && 'module-grid-moving',
      targeted && 'module-grid-target',
      active && !active.keyboard && id === active.source && 'module-dragging',
    ].filter(Boolean).join(' ');
    return (
      <div key={id ?? `empty-${index}`} className={className} data-grid-slot={index}
        aria-hidden={id === null && !active ? true : undefined}
        onDragStart={(event) => {
          if (!id || saving || !(event.target instanceof HTMLElement) || !event.target.matches('h3, [data-grid-grip]')) {
            event.preventDefault();
            return;
          }
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', id);
          setMove({ source: id, target: null, keyboard: false });
        }}
        onDragEnd={() => setMove(null)}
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
            onClick={() => toggleMove(id, index)}
            onKeyDown={(event) => moveWithKeys(event, id, index)}
            onBlur={() => { if (active?.keyboard && active.source === id) setMove(null); }}>
            ⠿
          </button>)}
        {canPlace && (active.keyboard
          ? <button type="button" className="module-grid-destination" tabIndex={-1}
              aria-label={`${action} · ${id ? getName(id) : index + 1}`}
              onMouseDown={event => event.preventDefault()}
              onClick={() => commit(active.source, index, true)}>
              <span>{action}</span>
            </button>
          : <div className="module-grid-destination" aria-hidden="true"><span>{action}</span></div>)}
      </div>
    );
  }

  if (last < 0) return null;

  return (
    <>
      <div className="module-list module-list-grid" data-columns={columns} ref={grid}
        style={{ '--columns': columns } as CSSProperties}>
        {stacks.map((indices, column) => <div key={column} className="module-grid-column">
          {indices.map(renderSlot)}
        </div>)}
      </div>
      <div className="visually-hidden" role="status">
        {active?.keyboard && active.target !== null && t('layout.movePosition', {
          row: Math.floor(active.target / columns) + 1, column: active.target % columns + 1,
        })}
      </div>
    </>
  );
}
