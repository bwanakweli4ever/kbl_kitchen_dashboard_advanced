"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { CupSoda, Loader2, Pencil, Plus, Trash2 } from "lucide-react";

interface Drink {
  id: number;
  name: string;
  display_name: string;
  description?: string | null;
  image_url?: string | null;
  price: number;
  available: boolean;
  sort_order: number;
}

interface DrinkForm {
  id: number | null;
  display_name: string;
  price: string;
  image_url: string;
  description: string;
  sort_order: string;
  available: boolean;
}

// Menu photos are stored on the website, so "/images/x.png" means kblbites.com/images/x.png.
const photoUrl = (url: string) => (url.startsWith("/") ? `https://kblbites.com${url}` : url);

const internalName = (displayName: string) =>
  displayName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

function DrinkPhoto({ url }: { url?: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!url || failedUrl === url) {
    return (
      <div className="flex h-14 w-14 flex-none items-center justify-center rounded-md bg-muted">
        <CupSoda className="h-6 w-6 text-muted-foreground" aria-hidden />
      </div>
    );
  }
  return (
    <img
      src={photoUrl(url)}
      alt=""
      className="h-14 w-14 flex-none rounded-md bg-white object-contain"
      onError={() => setFailedUrl(url)}
    />
  );
}

export function DrinksManagement({ token }: { token: string | null }) {
  const [drinks, setDrinks] = useState<Drink[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [form, setForm] = useState<DrinkForm | null>(null);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Drink | null>(null);
  const { toast } = useToast();

  const request = useCallback(
    async (path: string, method = "GET", body?: unknown) => {
      const res = await fetch(`/api/drinks${path}`, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const reason = data?.detail || data?.error;
        throw new Error(typeof reason === "string" ? reason : "Please try again.");
      }
      return data;
    },
    [token]
  );

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const data = await request("");
      setDrinks(Array.isArray(data) ? data : []);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [token, request]);

  useEffect(() => {
    load();
  }, [load]);

  const showError = (title: string, error: unknown) =>
    toast({ title, description: error instanceof Error ? error.message : "Please try again.", variant: "destructive" });

  const toggleAvailable = async (drink: Drink) => {
    setBusyId(drink.id);
    try {
      await request(`/${drink.id}`, "PUT", { available: !drink.available });
      setDrinks((prev) => prev.map((d) => (d.id === drink.id ? { ...d, available: !drink.available } : d)));
      toast({
        title: drink.available ? `${drink.display_name} is sold out` : `${drink.display_name} is on sale`,
        description: drink.available ? "Customers can no longer order it." : "Customers can order it now.",
      });
    } catch (error) {
      showError("Not saved", error);
    } finally {
      setBusyId(null);
    }
  };

  const openForm = (drink?: Drink) => {
    setFormError("");
    setForm({
      id: drink?.id ?? null,
      display_name: drink?.display_name ?? "",
      price: drink ? String(drink.price) : "",
      image_url: drink?.image_url ?? "",
      description: drink?.description ?? "",
      sort_order: String(drink?.sort_order ?? Math.max(0, ...drinks.map((d) => d.sort_order)) + 1),
      available: drink?.available ?? true,
    });
  };

  const save = async () => {
    if (!form) return;
    const display_name = form.display_name.trim();
    const price = Number(form.price);
    const same = (d: Drink) => internalName(d.display_name) === internalName(display_name) && d.id !== form.id;
    if (!internalName(display_name)) return setFormError("Enter the drink's name.");
    if (!form.price.trim() || !Number.isFinite(price) || price <= 0) return setFormError("Enter a price above 0 RWF.");
    if (drinks.some(same)) return setFormError("There is already a drink with this name.");

    const details = {
      display_name,
      price,
      image_url: form.image_url.trim(),
      description: form.description.trim(),
      sort_order: Math.trunc(Number(form.sort_order)) || 0,
      available: form.available,
    };
    setSaving(true);
    setFormError("");
    try {
      if (form.id === null) await request("", "POST", { name: internalName(display_name), ...details });
      else await request(`/${form.id}`, "PUT", details);
      toast({ title: form.id === null ? `${display_name} added` : `${display_name} saved` });
      setForm(null);
      await load();
    } catch (error) {
      setFormError(`Not saved. ${error instanceof Error ? error.message : "Please try again."}`);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await request(`/${deleting.id}`, "DELETE");
      setDrinks((prev) => prev.filter((d) => d.id !== deleting.id));
      toast({ title: `${deleting.display_name} deleted` });
      setDeleting(null);
    } catch (error) {
      showError("Not deleted", error);
    } finally {
      setSaving(false);
    }
  };

  const setField = <K extends keyof DrinkForm>(key: K, value: DrinkForm[K]) =>
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));

  if (!token) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-muted-foreground">Sign in to manage drinks.</CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2">
              <CupSoda className="h-5 w-5" />
              Drinks
            </CardTitle>
            <CardDescription>Changes show on the website and in the app the next time a customer opens the menu.</CardDescription>
          </div>
          <Button onClick={() => openForm()}>
            <Plus className="mr-2 h-4 w-4" />
            Add drink
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Loading drinks" />
          </div>
        ) : loadFailed ? (
          <div className="space-y-3 py-8 text-center">
            <p>The drinks could not be loaded.</p>
            <Button variant="outline" onClick={load}>
              Try again
            </Button>
          </div>
        ) : drinks.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">No drinks yet.</p>
        ) : (
          <ul className="divide-y">
            {drinks.map((drink) => (
              <li key={drink.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3">
                <DrinkPhoto url={drink.image_url} />
                <div className="min-w-[9rem] flex-1">
                  <p className="font-medium">{drink.display_name}</p>
                  <p className="text-sm text-muted-foreground">{Number(drink.price).toLocaleString("en-US")} RWF</p>
                </div>
                <div className="flex w-32 items-center gap-2">
                  <Switch
                    id={`drink-${drink.id}`}
                    checked={drink.available}
                    onCheckedChange={() => toggleAvailable(drink)}
                    disabled={busyId === drink.id}
                    aria-label={`${drink.display_name} on sale`}
                  />
                  <Label htmlFor={`drink-${drink.id}`}>{drink.available ? "On sale" : "Sold out"}</Label>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="icon" aria-label={`Edit ${drink.display_name}`} onClick={() => openForm(drink)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button variant="outline" size="icon" aria-label={`Delete ${drink.display_name}`} onClick={() => setDeleting(drink)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog open={form !== null} onOpenChange={(open) => !open && !saving && setForm(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{form?.id === null ? "Add drink" : "Edit drink"}</DialogTitle>
            <DialogDescription>Customers see this name, price and photo.</DialogDescription>
          </DialogHeader>
          {form && (
            <form
              id="drink-form"
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <div className="grid gap-2">
                <Label htmlFor="drink-name">Name</Label>
                <Input id="drink-name" value={form.display_name} placeholder="Inyange Mango 1L" onChange={(e) => setField("display_name", e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="drink-price">Price (RWF)</Label>
                  <Input id="drink-price" type="number" inputMode="numeric" min={0} step="any" value={form.price} onChange={(e) => setField("price", e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="drink-order">Position in list</Label>
                  <Input id="drink-order" type="number" inputMode="numeric" step={1} value={form.sort_order} onChange={(e) => setField("sort_order", e.target.value)} />
                </div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="drink-photo">Photo link</Label>
                <div className="flex items-center gap-3">
                  <DrinkPhoto url={form.image_url.trim()} />
                  <Input id="drink-photo" value={form.image_url} placeholder="/images/coca.png" onChange={(e) => setField("image_url", e.target.value)} />
                </div>
                <p className="text-sm text-muted-foreground">Use a photo stored on kblbites.com. The website replaces photos from other sites.</p>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="drink-description">Description (optional)</Label>
                <Input id="drink-description" value={form.description} onChange={(e) => setField("description", e.target.value)} />
              </div>
              <div className="flex items-center gap-2">
                <Switch id="drink-available" checked={form.available} onCheckedChange={(on) => setField("available", on)} />
                <Label htmlFor="drink-available">{form.available ? "On sale" : "Sold out"}</Label>
              </div>
              {formError && (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {formError}
                </p>
              )}
            </form>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setForm(null)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="drink-form" disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && !saving && setDeleting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {deleting?.display_name}?</DialogTitle>
            <DialogDescription>
              This removes it from the menu for good. If it is only out of stock, cancel and switch it to Sold out instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)} disabled={saving}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={remove} disabled={saving}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
