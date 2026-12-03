import { appIcon } from "@/lib/appIcon";

const SIZES = new Set([192, 512]);

export async function GET(_: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = Number((await params).size);
  if (!SIZES.has(size)) return new Response("Not found", { status: 404 });
  const response = appIcon(size);
  response.headers.set("Cache-Control", "public, max-age=604800, immutable");
  return response;
}
