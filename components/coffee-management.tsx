"use client";

import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAppConfig } from "@/hooks/use-app-config";
import { CoffeeImageField } from "./coffee-image-field";
import { CoffeeMenuEditor, coffeeMenuProblem } from "./coffee-menu-editor";

/** Everything about coffee in the app: what can be ordered, the menu, the prices and the pictures. */
export function CoffeeManagement() {
  const { config, setConfig, loading, saving, saveConfig } = useAppConfig("coffee");

  if (loading) return <Loader2 className="mx-auto h-6 w-6 animate-spin" aria-label="Loading" />;
  if (!config) return <p role="alert">The coffee menu could not be loaded. Open this page again to retry.</p>;

  const saveButton = (
    <Button className="min-h-[44px] bg-brand hover:bg-brand-dark" onClick={() => void saveConfig(coffeeMenuProblem(config.coffee_menu))} disabled={saving}>
      {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
      {saving ? "Saving..." : "Save coffee"}
    </Button>
  );

  return (
    <div className="mb-28 max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold">Coffee</h1>
        {saveButton}
      </div>
      <section className="space-y-4 rounded-[14px] border border-[#DDE4DE] bg-white p-4">
        <h2 className="text-lg font-extrabold">What customers can order</h2>
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label htmlFor="coffee-orders">Coffee drinks enabled</Label>
            <p className="text-sm text-muted-foreground">
              {config.coffee_orders_enabled === undefined
                ? "Not available yet: the server needs an update first."
                : "Allow orders of coffee and tea from the mobile app. When off, customers still see the drinks with the message below, but cannot order them."}
            </p>
          </div>
          <Switch
            id="coffee-orders"
            checked={config.coffee_orders_enabled ?? false}
            disabled={config.coffee_orders_enabled === undefined}
            onCheckedChange={(checked) =>
              setConfig({ ...config, coffee_orders_enabled: checked })
            }
          />
        </div>
        {config.coffee_orders_enabled === false && (
          <div className="space-y-2">
            <Label htmlFor="coffee-message">Message while drinks are off</Label>
            <Textarea
              id="coffee-message"
              value={config.coffee_closed_message ?? ""}
              onChange={(e) =>
                setConfig({ ...config, coffee_closed_message: e.target.value })
              }
              placeholder="Our baristas are getting ready. Coffee orders open soon!"
              rows={2}
            />
          </div>
        )}
        {config.coffee_bags_enabled !== undefined && (
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="coffee-bags">Bags of coffee enabled</Label>
              <p className="text-sm text-muted-foreground">
                Let customers order a bag in the app and pass by to collect it, also while drinks are off.
              </p>
            </div>
            <Switch
              id="coffee-bags"
              checked={config.coffee_bags_enabled}
              onCheckedChange={(checked) =>
                setConfig({ ...config, coffee_bags_enabled: checked })
              }
            />
          </div>
        )}
        {config.coffee_show_first && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <Label id="coffee-first-label">Show first on the coffee page</Label>
              <p className="text-sm text-muted-foreground">What customers see at the top in the app.</p>
            </div>
            <div role="group" aria-labelledby="coffee-first-label" className="flex gap-2">
              {(["bags", "drinks"] as const).map((choice) => (
                <Button
                  key={choice}
                  type="button"
                  variant={config.coffee_show_first === choice ? "default" : "outline"}
                  aria-pressed={config.coffee_show_first === choice}
                  onClick={() => setConfig({ ...config, coffee_show_first: choice })}
                >
                  {choice === "bags" ? "Bags" : "Drinks"}
                </Button>
              ))}
            </div>
          </div>
        )}
        {config.coffee_cup_image !== undefined && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="font-semibold">Cup photo</h3>
              <p className="text-sm text-muted-foreground">
                Shown on the coffee card while drinks are on. Without a photo, the card shows a bag.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <CoffeeImageField
                itemName="the coffee cup"
                imageUrl={config.coffee_cup_image}
                onChange={(coffee_cup_image) => setConfig((current) => current && { ...current, coffee_cup_image })}
              />
              {config.coffee_cup_image && (
                <Button type="button" variant="outline" onClick={() => setConfig({ ...config, coffee_cup_image: "" })}>
                  Remove
                </Button>
              )}
            </div>
          </div>
        )}
      </section>
      {config.coffee_menu && (
        <section className="space-y-4 rounded-[14px] border border-[#DDE4DE] bg-white p-4">
          <div>
            <h2 className="text-lg font-extrabold">Coffee menu and prices</h2>
            <p className="text-sm text-muted-foreground">
              Drinks and bags, as customers see them in the app. Press Save coffee after a change.
            </p>
          </div>
          <CoffeeMenuEditor
            menu={config.coffee_menu}
            onChange={(change) =>
              setConfig((current) => current && { ...current, coffee_menu: change(current.coffee_menu ?? []) })
            }
          />
        </section>
      )}
      <div className="flex justify-end">{saveButton}</div>
    </div>
  );
}
