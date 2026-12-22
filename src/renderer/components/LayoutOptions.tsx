import { GRID_COLUMNS, MODULE_DENSITIES, MODULE_LAYOUTS, type DashboardSettings } from '../../shared/modules.js';
import { useLocale } from '../i18n.js';

export function LayoutOptions({ dashboard, disabled, saving, onChange, showLabels }: {
  dashboard: DashboardSettings;
  disabled: boolean;
  saving: boolean;
  showLabels?: boolean;
  onChange: (patch: Partial<DashboardSettings>) => void;
}) {
  const { t } = useLocale();

  function option<T extends string | number>(value: T, active: T, label: string, select: (value: T) => void) {
    return (
      <button key={value} type="button" className="layout-option" aria-pressed={value === active}
        disabled={disabled} aria-disabled={saving || disabled}
        onClick={() => { if (!saving && value !== active) select(value); }}>
        {label}
      </button>
    );
  }

  return (
    <div className="layout-options" aria-busy={saving}>
      {showLabels && <span>{t('layout.title')}</span>}
      <div className="layout-group" role="group" aria-label={t('layout.title')}>
        {MODULE_LAYOUTS.map((layout) => option(layout, dashboard.layout, t(`layout.${layout}`), (value) => onChange({ layout: value })))}
      </div>
      {dashboard.layout === 'grid' && <>
        {showLabels && <span>{t('layout.columns')}</span>}
        <div className="layout-group" role="group" aria-label={t('layout.columns')}>
          {GRID_COLUMNS.map((count) => option(count, dashboard.grid_columns, String(count), (value) => onChange({ grid_columns: value })))}
        </div>
      </>}
      {showLabels && <span>{t('layout.density')}</span>}
      <div className="layout-group" role="group" aria-label={t('layout.density')}>
        {MODULE_DENSITIES.map((density) => option(density, dashboard.density, t(`layout.${density}`), (value) => onChange({ density: value })))}
      </div>
    </div>
  );
}
