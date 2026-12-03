import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list, headers) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const path = request.nextUrl.pathname;
  const isPublic = path === "/login" || path === "/inicio" || path.startsWith("/auth/");

  if (!data?.claims && !isPublic) {
    // Sem login, o endereço principal mostra a apresentação; as outras páginas voltam para ele.
    const next =
      path === "/"
        ? NextResponse.rewrite(new URL("/inicio", request.url))
        : NextResponse.redirect(new URL("/", request.url));
    // A apresentação não vai para o cache offline (senão poderia aparecer no lugar da lista).
    next.headers.set("x-sem-offline", "1");
    // Preserva a limpeza de cookies feita acima.
    response.cookies.getAll().forEach((c) => next.cookies.set(c));
    return next;
  }
  return response;
}

export const config = {
  // Ícones e manifest ficam públicos para o celular conseguir instalar o app.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon|app-icon/|manifest.webmanifest|sw.js).*)"],
};
