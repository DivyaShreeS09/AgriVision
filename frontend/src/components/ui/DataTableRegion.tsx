import type { ReactNode } from "react";

export default function DataTableRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="vision-data-table" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}
