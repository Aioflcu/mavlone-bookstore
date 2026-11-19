import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { BookMarked, Download, Headphones, Package, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { formatPrice, formatDate, FORMAT_LABELS } from "@/lib/format";
import { createDownloadUrl, getMyAccount } from "@/lib/checkout";
import { supabase } from "@/integrations/supabase/client";

const searchSchema = z.object({ tab: z.enum(["library", "orders", "profile"]).optional() });

export const Route = createFileRoute("/_authenticated/account")({
  validateSearch: searchSchema,
  loader: () => getMyAccount(),
  head: () => ({
    meta: [
      { title: "My account — Mavlonebook" },
      { name: "description", content: "Your Mavlonebook library, orders and profile." },
      { property: "og:title", content: "My account — Mavlonebook" },
    ],
  }),
  component: AccountPage,
});

type OrderRow = {
  id: string;
  status: string;
  total: number;
  created_at: string;
  order_items: {
    id: string;
    title: string;
    format: string;
    price: number;
    books: { slug: string; ebook_file_path: string | null; audio_file_path: string | null } | null;
  }[];
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Awaiting payment",
  paid: "Paid",
  fulfilled: "Fulfilled",
  cancelled: "Cancelled",
};

function AccountPage() {
  const { tab = "library" } = Route.useSearch();
  const { orders, profile } = Route.useLoaderData();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [saving, setSaving] = useState(false);
  const [currentEmail, setCurrentEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingCredentials, setSavingCredentials] = useState(false);

  useEffect(() => {
    setName(profile?.display_name ?? "");
  }, [profile?.display_name]);

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data, error }) => {
      if (active && !error) setCurrentEmail(data.user?.email ?? "");
    });
    return () => { active = false; };
  }, []);

  const paidOrders = orders.filter((o) => o.status === "paid");
  const libraryItems = paidOrders.flatMap((o) =>
    o.order_items.filter((i) => i.format !== "paperback"),
  );

  async function download(orderItemId: string) {
    try {
      const { url } = await createDownloadUrl({ data: { orderItemId } });
      window.open(url, "_blank", "noopener");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download failed");
    }
  }

  async function saveProfile() {
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ data: { display_name: name } });
      if (error) throw error;
      const { error: pErr } = await supabase.from("profiles").update({ display_name: name }).eq("id", (await supabase.auth.getUser()).data.user!.id);
      if (pErr) throw pErr;
      toast.success("Profile updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  async function updateCredentials(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const emailChanged = newEmail.trim().toLowerCase() !== currentEmail.toLowerCase();
    const passwordChanged = newPassword.length > 0;

    if (!emailChanged && !passwordChanged) {
      toast.error("Enter a new email address or password to update");
      return;
    }
    if (passwordChanged && newPassword !== confirmPassword) {
      toast.error("The new passwords do not match");
      return;
    }

    setSavingCredentials(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!userData.user?.email) {
        throw new Error("This account has no email/password login. Sign in with its provider or contact support to change credentials.");
      }

      // Verify the existing password before allowing a sensitive account change.
      const { data: verified, error: verifyError } = await supabase.auth.signInWithPassword({
        email: userData.user.email,
        password: currentPassword,
      });
      if (verifyError) throw new Error("Current password is incorrect. Please check it and try again.");
      if (verified.user.id !== userData.user.id) {
        throw new Error("Could not verify the current account. Please sign in again.");
      }

      const attributes: { email?: string; password?: string } = {};
      if (emailChanged) attributes.email = newEmail.trim();
      if (passwordChanged) attributes.password = newPassword;

      const { error } = await supabase.auth.updateUser(attributes, {
        ...(emailChanged ? { emailRedirectTo: `${window.location.origin}/auth/callback` } : {}),
      });
      if (error) throw error;

      if (emailChanged) {
        toast.success("Email change requested. Confirm the email using the link Supabase sent before it takes effect.");
        setNewEmail("");
      } else {
        toast.success("Password updated");
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update account credentials");
    } finally {
      setSavingCredentials(false);
    }
  }

  const TABS = [
    { key: "library", label: "My library", icon: BookMarked },
    { key: "orders", label: "Orders", icon: Package },
    { key: "profile", label: "Profile", icon: UserRound },
  ] as const;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="font-display text-3xl font-bold tracking-tight">My account</h1>

      <div className="mt-6 flex gap-1 border-b border-border">
        {TABS.map((t) => (
          <Link
            key={t.key}
            to="/account"
            search={{ tab: t.key }}
            className={cn(
              "flex items-center gap-2 rounded-t-md px-4 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground",
              tab === t.key && "border-b-2 border-primary text-primary",
            )}
          >
            <t.icon className="size-4" /> {t.label}
          </Link>
        ))}
      </div>

      {tab === "library" && (
        <div className="mt-8">
          {libraryItems.length === 0 ? (
            <EmptyState text="Your library is waiting for its first ebook. Anything you buy in ebook or audiobook format appears here instantly." />
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border bg-card">
              {libraryItems.map((item) => {
                const fileAvailable =
                  item.format === "ebook"
                    ? !!item.books?.ebook_file_path
                    : !!item.books?.audio_file_path;
                return (
                  <li key={item.id} className="flex flex-wrap items-center gap-3 p-4">
                    {item.format === "audiobook" ? (
                      <Headphones className="size-5 text-primary" aria-hidden />
                    ) : (
                      <Download className="size-5 text-primary" aria-hidden />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground">{FORMAT_LABELS[item.format]}</p>
                    </div>
                    <Button
                      size="sm"
                      disabled={!fileAvailable}
                      onClick={() => download(item.id)}
                      title={fileAvailable ? undefined : "The publisher hasn't uploaded the file yet"}
                    >
                      <Download className="size-4" /> Download
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {tab === "orders" && (
        <div className="mt-8 space-y-4">
          {orders.length === 0 ? (
            <EmptyState text="No orders yet. When you buy a book it will show up here with its receipt." />
          ) : (
            orders.map((o: OrderRow) => (
              <div key={o.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">
                      Order #{o.id.slice(0, 8).toUpperCase()} · {formatDate(o.created_at)}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatPrice(o.total)}</p>
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-semibold",
                      o.status === "paid" && "bg-primary/10 text-primary",
                      o.status === "pending" && "bg-brass/20 text-brass-deep",
                      o.status !== "paid" && o.status !== "pending" && "bg-muted text-muted-foreground",
                    )}
                  >
                    {STATUS_LABEL[o.status] ?? o.status}
                  </span>
                </div>
                <ul className="mt-3 space-y-1.5 border-t border-border pt-3 text-sm">
                  {o.order_items.map((i) => (
                    <li key={i.id} className="flex justify-between gap-3">
                      <span className="truncate">
                        {i.title}{" "}
                        <span className="text-xs text-muted-foreground">
                          ({FORMAT_LABELS[i.format]})
                        </span>
                      </span>
                      <span>{formatPrice(i.price)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "profile" && (
        <div className="mt-8 grid max-w-2xl gap-6">
          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="font-display text-lg font-semibold">Profile</h2>
            <Label htmlFor="display_name" className="mt-4 block">Display name</Label>
            <Input
              id="display_name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1"
              placeholder="Your name"
            />
            <Button className="mt-4" onClick={saveProfile} disabled={saving}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </section>

          <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="font-display text-lg font-semibold">Email and password</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Verify your current password before changing account credentials. Supabase will email a confirmation link when you change your email address.
            </p>
            <form onSubmit={updateCredentials} className="mt-4 space-y-4">
              <div>
                <Label htmlFor="current_email">Current email</Label>
                <Input id="current_email" type="email" value={currentEmail} readOnly className="mt-1" />
              </div>
              <div>
                <Label htmlFor="current_password">Current password</Label>
                <Input id="current_password" type="password" autoComplete="current-password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="new_email">New email (optional)</Label>
                <Input id="new_email" type="email" autoComplete="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="mt-1" placeholder="new@example.com" />
              </div>
              <div>
                <Label htmlFor="new_password">New password (optional)</Label>
                <Input id="new_password" type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="confirm_password">Confirm new password</Label>
                <Input id="confirm_password" type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="mt-1" />
              </div>
              <Button type="submit" disabled={savingCredentials}>
                {savingCredentials ? "Verifying and saving…" : "Update email or password"}
              </Button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-card/50 p-10 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}
