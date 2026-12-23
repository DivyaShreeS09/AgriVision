import type { ReactNode } from "react";
import { ArrowDownRight } from "lucide-react";

export default function WorkspaceLinks({
  label,
  links,
}: {
  label: string;
  links: readonly [string, ReactNode][];
}) {
  return (
    <nav aria-label={label} className="vision-rail">
      {links.map(([id, name]) => (
        <a key={id} href={`#${id}`}>
          <ArrowDownRight size={15} aria-hidden="true" />
          {name}
        </a>
      ))}
    </nav>
  );
}
