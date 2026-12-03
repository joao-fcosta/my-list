import Link from "next/link";
import { ChartIcon, ListIcon, ScanIcon, TagIcon } from "./icons";

const LINKS = [
  { href: "/", label: "Lista", icon: <ListIcon /> },
  { href: "/produtos", label: "Produtos", icon: <TagIcon /> },
  { href: "/compras", label: "Gastos", icon: <ChartIcon /> },
  {
    href: "/escanear",
    label: "Escanear",
    icon: (
      <span className="scan-icon">
        <ScanIcon size={20} />
      </span>
    ),
  },
] as const;

export type Tab = (typeof LINKS)[number]["href"];

export function Nav({ current }: { current: Tab }) {
  return (
    <nav className="tabs" aria-label="Seções">
      <div className="inner">
        {LINKS.map(({ href, label, icon }) => (
          <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>
            {icon}
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
