import Image from "next/image";
import type { StaticImageData } from "next/image";
import Link from "next/link";
import emblemDark from "../../../public/brand/emblem-dark.webp";
import emblemLight from "../../../public/brand/emblem-light.webp";
import logoDark from "../../../public/brand/logo-dark.webp";
import logoLight from "../../../public/brand/logo-light.webp";
import wordmarkDark from "../../../public/brand/wordmark-dark.webp";
import wordmarkLight from "../../../public/brand/wordmark-light.webp";

/* Both versions are always present and CSS shows one. Eager pairs switch theme without waiting for a download. */
function Themed({
  light,
  dark,
  className = "",
  loading = "eager",
}: {
  light: StaticImageData;
  dark: StaticImageData;
  className?: string;
  loading?: "eager" | "lazy";
}) {
  return (
    <>
      <Image src={light} alt="" unoptimized loading={loading} className={className + " vision-on-light"} />
      <Image src={dark} alt="" unoptimized loading={loading} className={className + " vision-on-dark"} />
    </>
  );
}

/** Compact logo for navigation: emblem beside the lettering. */
export default function Brand() {
  return (
    <Link href="/" className="vision-brand" aria-label="AgriVision">
      <Themed light={emblemLight} dark={emblemDark} className="vision-brand-emblem" />
      <Themed light={wordmarkLight} dark={wordmarkDark} className="vision-brand-word" />
    </Link>
  );
}

/** Complete logo with its tagline, for spacious areas. `onDark` is for panels that stay dark in both themes. */
export function BrandLogo({ onDark = false }: { onDark?: boolean }) {
  return (
    <span
      className="vision-brand-full"
      role="img"
      aria-label="AgriVision. Beyond the field. Ahead of the future."
    >
      {onDark ? (
        <Image src={logoDark} alt="" unoptimized />
      ) : (
        <Themed light={logoLight} dark={logoDark} loading="lazy" />
      )}
    </span>
  );
}
