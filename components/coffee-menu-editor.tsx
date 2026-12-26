"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { CoffeeImageField } from "./coffee-image-field";

export interface CoffeeMenuItem {
  id: string;
  name: string;
  type: "drink" | "beans" | "ground";
  size: string;
  price: number;
  available: boolean;
  image_url: string;
}

const SECTIONS = [
  { type: "drink", title: "Drinks", add: "Add drink", example: "Americano" },
  { type: "beans", title: "Bags of whole beans", add: "Add beans", example: "Premium Rwandan Coffee" },
  { type: "ground", title: "Bags of ground coffee", add: "Add ground coffee", example: "Premium Rwandan Coffee" },
] as const;

/** What keeps the menu from being saved, or null. The app accepts prices from 100 to 100,000 RWF. */
export function coffeeMenuProblem(menu: CoffeeMenuItem[] = []): string | null {
  if (menu.some((item) => !item.name.trim())) return "Every coffee item needs a name.";
  const wrongPrice = menu.find(
    (item) => !Number.isInteger(item.price) || item.price < 100 || item.price > 100000
  );
  return wrongPrice ? `Enter a price from 100 to 100,000 RWF for ${wrongPrice.name}.` : null;
}

/** Names, prices and availability of everything on the app's coffee screen. Saved with the settings. */
export function CoffeeMenuEditor({
  menu,
  onChange,
}: {
  menu: CoffeeMenuItem[];
  /** Gets a function, because a picture can finish uploading after other edits. */
  onChange: (change: (menu: CoffeeMenuItem[]) => CoffeeMenuItem[]) => void;
}) {
  const update = (id: string, change: Partial<CoffeeMenuItem>) =>
    onChange((current) => current.map((item) => (item.id === id ? { ...item, ...change } : item)));

  return (
    <div className="space-y-6">
      {SECTIONS.map(({ type, title, add, example }) => (
        <div key={type} className="space-y-3">
          <h4 className="font-semibold">{title}</h4>
          {menu
            .filter((item) => item.type === type)
            .map((item) => (
              <div key={item.id} className="flex flex-wrap items-end gap-3 rounded-lg border p-3">
                {type !== "drink" && (
                  <CoffeeImageField
                    itemName={`${item.name} ${item.size}`.trim()}
                    imageUrl={item.image_url}
                    onChange={(image_url) => update(item.id, { image_url })}
                  />
                )}
                <div className="min-w-40 flex-1 space-y-1">
                  <Label htmlFor={`${item.id}-name`}>Name</Label>
                  <Input
                    id={`${item.id}-name`}
                    value={item.name}
                    maxLength={60}
                    placeholder={example}
                    onChange={(e) => update(item.id, { name: e.target.value })}
                  />
                </div>
                {type !== "drink" && (
                  <div className="w-24 space-y-1">
                    <Label htmlFor={`${item.id}-size`}>Bag size</Label>
                    <Input
                      id={`${item.id}-size`}
                      value={item.size}
                      maxLength={30}
                      placeholder="250 g"
                      onChange={(e) => update(item.id, { size: e.target.value })}
                    />
                  </div>
                )}
                <div className="w-32 space-y-1">
                  <Label htmlFor={`${item.id}-price`}>Price (RWF)</Label>
                  <Input
                    id={`${item.id}-price`}
                    type="number"
                    min={100}
                    max={100000}
                    value={item.price || ""}
                    onChange={(e) => update(item.id, { price: Number(e.target.value) })}
                  />
                </div>
                <div className="flex h-10 items-center gap-2">
                  <Switch
                    id={`${item.id}-available`}
                    checked={item.available}
                    onCheckedChange={(available) => update(item.id, { available })}
                  />
                  <Label htmlFor={`${item.id}-available`}>On the menu</Label>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${item.name || "item"}`}
                  onClick={() => onChange((current) => current.filter((other) => other.id !== item.id))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              onChange((current) => [
                ...current,
                { id: `${type}_${Date.now()}`, name: "", type, size: "", price: 0, available: true, image_url: "" },
              ])
            }
          >
            <Plus className="mr-2 h-4 w-4" />
            {add}
          </Button>
        </div>
      ))}
    </div>
  );
}
