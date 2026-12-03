"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient, createUserClient } from "@/lib/supabase/server";
import { fetchXml, parseQr, parseXml, ReceiptError } from "@/lib/nfce";
import { isCategory } from "@/lib/categories";
import { parseAmount } from "@/lib/budget";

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

export type NewListItem = {
  product_key: string;
  name: string;
  quantity: number;
  unit: string;
  /** Id gerado no aparelho (lista offline); sem ele, o banco gera. */
  id?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function addProducts(items: NewListItem[]) {
  const supabase = await requireUser();
  const row = ({ product_key, name, quantity, unit }: NewListItem) => ({
    product_key,
    name,
    quantity,
    unit,
    checked: false,
  });
  // Com id: o item do banco passa a usar o id do aparelho, para as próximas mudanças acharem ele.
  const withId = items.filter((i) => i.id && UUID.test(i.id)).map((i) => ({ ...row(i), id: i.id }));
  const withoutId = items.filter((i) => !i.id || !UUID.test(i.id)).map(row);
  for (const rows of [withId, withoutId]) {
    if (!rows.length) continue;
    const { error } = await supabase
      .from("list_items")
      .upsert(rows, { onConflict: "user_id,product_key" });
    if (error) throw error;
  }
  revalidatePath("/");
}

export async function addManual(rawName: string, id?: string) {
  const supabase = await requireUser();
  const name = rawName.trim().slice(0, 200);
  if (!name) return;
  // Reenvio da fila offline: se o item já foi gravado, não duplica.
  const { error } =
    id && UUID.test(id)
      ? await supabase.from("list_items").upsert({ id, name }, { ignoreDuplicates: true })
      : await supabase.from("list_items").insert({ name });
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

/** Remove os itens marcados que o aparelho estava vendo. */
export async function clearChecked(ids: string[]) {
  const supabase = await requireUser();
  const valid = ids.filter((id) => UUID.test(id));
  if (!valid.length) return;
  const { error } = await supabase.from("list_items").delete().in("id", valid);
  if (error) throw error;
  revalidatePath("/");
}

/** Campo vazio remove o orçamento. */
export async function setBudget(form: FormData) {
  const supabase = await requireUser();
  const value = parseAmount(String(form.get("budget") ?? ""));
  if (value === undefined) return;
  const { error } = await supabase
    .from("user_settings")
    .upsert({ monthly_budget: value }, { onConflict: "user_id" });
  if (error) throw error;
  revalidatePath("/", "layout");
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Convida alguém (pelo e-mail da conta Google) para ver e editar a lista. */
export async function shareList(rawEmail: string): Promise<{ error?: string }> {
  const supabase = await requireUser();
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 200) return { error: "Digite um e-mail válido." };
  const { data: auth } = await supabase.auth.getClaims();
  if (email === String(auth?.claims.email ?? "").toLowerCase()) {
    return { error: "Esse é o seu e-mail." };
  }
  const { error } = await supabase.from("list_shares").insert({ email });
  if (error?.code === "23505") return { error: "Esse e-mail já foi convidado." };
  if (error?.code === "42501") return { error: "Quem está usando a lista de outra pessoa não pode convidar." };
  if (error) throw error;
  revalidatePath("/");
  return {};
}

/** Dono tira alguém da lista. */
export async function unshareList(email: string) {
  const supabase = await requireUser();
  const { data: auth } = await supabase.auth.getClaims();
  const { error } = await supabase
    .from("list_shares")
    .delete()
    .eq("owner_id", String(auth?.claims.sub))
    .eq("email", email.toLowerCase());
  if (error) throw error;
  revalidatePath("/");
}

/** Convidado volta para a própria lista. */
export async function leaveList() {
  const supabase = await requireUser();
  const { data: auth } = await supabase.auth.getClaims();
  const { error } = await supabase
    .from("list_shares")
    .delete()
    .eq("email", String(auth?.claims.email ?? "").toLowerCase());
  if (error) throw error;
  revalidatePath("/");
}

/** "auto" volta a usar a categoria do código fiscal. */
export async function setCategory(productKey: string, category: string) {
  const supabase = await requireUser();
  const value = category === "auto" ? null : category;
  if (value !== null && !isCategory(value)) throw new Error("Categoria inválida");
  const { error } = await supabase
    .from("product_overrides")
    .upsert({ product_key: productKey, category: value }, { onConflict: "user_id,product_key" });
  if (error) throw error;
  revalidatePath("/", "layout");
}

/** Nome vazio volta a usar o nome do cupom. */
export async function renameProduct(productKey: string, form: FormData) {
  const supabase = await requireUser();
  const name = String(form.get("name") ?? "").trim().slice(0, 120) || null;
  const { error } = await supabase
    .from("product_overrides")
    .upsert({ product_key: productKey, name }, { onConflict: "user_id,product_key" });
  if (error) throw error;
  revalidatePath("/", "layout");
}

export async function mergeProducts(source: string, target: string) {
  const supabase = await requireUser();
  const { error } = await supabase.rpc("merge_products", { source, target });
  if (error) throw error;
  revalidatePath("/", "layout");
  redirect(`/produtos/${encodeURIComponent(target)}`);
}

export async function unmergeProduct(productKey: string) {
  const supabase = await requireUser();
  const { error } = await supabase
    .from("product_overrides")
    .update({ merged_into: null })
    .eq("product_key", productKey);
  if (error) throw error;
  revalidatePath("/", "layout");
}

export async function deleteReceipt(id: string) {
  const supabase = await requireUser();
  const { error } = await supabase.from("receipts").delete().eq("id", id);
  if (error) throw error;
  revalidatePath("/", "layout");
  redirect("/compras");
}
