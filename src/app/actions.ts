"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient, createUserClient } from "@/lib/supabase/server";
import { fetchXml, parseQr, parseXml, ReceiptError } from "@/lib/nfce";

async function requireUser() {
  return (await createUserClient()) ?? redirect("/login");
}

export async function signIn() {
  const supabase = await createClient();
  const origin = (await headers()).get("origin");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/callback` },
  });
  redirect(error ? "/login?erro=1" : data.url);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}

export async function importReceipt(
  qrText: string,
): Promise<{ id: string; duplicate: boolean } | { error: string }> {
  const supabase = await requireUser();
  try {
    const { p, accessKey } = parseQr(qrText);
    const xml = await fetchXml(p, accessKey);
    const { items, ...receipt } = parseXml(xml, accessKey);
    const { data, error } = await supabase.rpc("import_receipt", {
      receipt: { ...receipt, xml },
      items,
    });
    if (error) throw error;
    revalidatePath("/", "layout");
    return data;
  } catch (error) {
    if (error instanceof ReceiptError) return { error: error.message };
    console.error("Falha ao importar cupom", error);
    return { error: "Não consegui salvar o cupom. Tente de novo." };
  }
}

export type NewListItem = { product_key: string; name: string; quantity: number; unit: string };

export async function addProducts(items: NewListItem[]) {
  const supabase = await requireUser();
  const rows = items.map(({ product_key, name, quantity, unit }) => ({
    product_key,
    name,
    quantity,
    unit,
    checked: false,
  }));
  const { error } = await supabase
    .from("list_items")
    .upsert(rows, { onConflict: "user_id,product_key" });
  if (error) throw error;
  revalidatePath("/");
}

export async function addAndOpenList(items: NewListItem[]) {
  await addProducts(items);
  redirect("/");
}

export async function addManual(form: FormData) {
  const supabase = await requireUser();
  const name = String(form.get("name") ?? "").trim().slice(0, 200);
  if (!name) return;
  const { error } = await supabase.from("list_items").insert({ name });
  if (error) throw error;
  revalidatePath("/");
}

export async function setChecked(id: string, checked: boolean) {
  const supabase = await requireUser();
  const { error } = await supabase.from("list_items").update({ checked }).eq("id", id);
  if (error) throw error;
  revalidatePath("/");
}

export async function removeItem(id: string) {
  const supabase = await requireUser();
  const { error } = await supabase.from("list_items").delete().eq("id", id);
  if (error) throw error;
  revalidatePath("/");
}

export async function clearChecked() {
  const supabase = await requireUser();
  const { error } = await supabase.from("list_items").delete().eq("checked", true);
  if (error) throw error;
  revalidatePath("/");
}
