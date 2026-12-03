import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  // Recusa do gancho que libera só e-mails da lista (supabase/migrations/*_restrict_signup.sql).
  if (params.get("error_description")?.includes("não tem acesso")) {
    return NextResponse.redirect(new URL("/login?erro=acesso", request.url));
  }
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/", request.url));
    console.error("Falha no login", error);
  }
  return NextResponse.redirect(new URL("/login?erro=1", request.url));
}
