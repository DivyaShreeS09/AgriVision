import Link from "next/link";
import { Aperture } from "lucide-react";

export default function Brand() {
  return <Link href="/" className="vision-brand" aria-label="AgriVision">
    <span className="vision-mark"><Aperture size={23} strokeWidth={1.5} aria-hidden="true"/></span>
    <span>Agri<span className="vision-word">Vision</span></span>
  </Link>;
}
