import Link from "next/link";

const LINKS = [
  ["/", "Lista"],
  ["/escanear", "Escanear"],
  ["/compras", "Compras"],
] as const;

export function Nav({ current }: { current: (typeof LINKS)[number][0] }) {
  return (
    <nav>
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
