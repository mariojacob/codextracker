export function CompactMetric({ label, value }: { label: string; value?: string }) {
  return (
    <div className="compact-metric">
      <span>{label}</span>
      {value !== undefined && <strong>{value}</strong>}
    </div>
  );
}
