"use client";

import { useState, useEffect } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Settings, Save, Loader2 } from "lucide-react";
import { CoffeeImageField } from "./coffee-image-field";
import { AppSlidesEditor, appSlidesProblem, type AppSlide } from "./app-slides-editor";
import { CoffeeMenuEditor, coffeeMenuProblem, type CoffeeMenuItem } from "./coffee-menu-editor";

interface AppConfig {
  orders_enabled: boolean;
  website_orders_enabled?: boolean;
  mobile_orders_enabled?: boolean;
  coffee_orders_enabled?: boolean;
  coffee_closed_message?: string;
  coffee_bags_enabled?: boolean;
  coffee_show_first?: "bags" | "drinks";
  coffee_menu?: CoffeeMenuItem[];
  app_slides?: AppSlide[];
  coffee_cup_image?: string;
  maintenance_message: string;
  special_announcement_enabled: boolean;
  special_announcement: string;
  promo: {
    enabled: boolean;
    discount: number;
    excluded_products: string;
    start_hour: number;
    end_hour: number;
    day: number;
  };
}

export function AppConfigManagement() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    loadConfig();
  }, []);

  const loadConfig = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("kitchen_token");
      const response = await fetch("/api/config/app", {
        headers: token ? {
          Authorization: `Bearer ${token}`,
        } : {},
      });
      if (response.ok) {
        const data = await response.json();
        setConfig({
          ...data,
          website_orders_enabled: data.website_orders_enabled ?? data.orders_enabled ?? true,
          mobile_orders_enabled: data.mobile_orders_enabled ?? data.orders_enabled ?? true,
        });
      } else {
        throw new Error("Failed to load config");
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to load app configuration",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const saveConfig = async () => {
    if (!config) return;

    const problem = coffeeMenuProblem(config.coffee_menu) ?? appSlidesProblem(config.app_slides);
    if (problem) {
      toast({ title: "Not saved", description: problem, variant: "destructive" });
      return;
    }

    try {
      setSaving(true);
      const token = localStorage.getItem("kitchen_token");
      if (!token) {
        toast({
          title: "Error",
          description: "Authentication required",
          variant: "destructive",
        });
        return;
      }
      const response = await fetch("/api/config/app", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(config),
      });

      if (response.ok) {
        toast({
          title: "Success",
          description: "App configuration updated successfully",
        });
      } else {
        const error = await response.json();
        throw new Error(error.detail || "Failed to update config");
      }
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to update app configuration",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center p-8">
          <Loader2 className="h-6 w-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  if (!config) {
    return (
      <Card>
        <CardContent className="p-8">
          <p className="text-center text-muted-foreground">
            Failed to load configuration
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            App Configuration
          </CardTitle>
          <CardDescription>
            Disable website or mobile ordering and set the message users see. Use to avoid orders that would be refunded or cause frustration.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Order source availability */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold border-b pb-2">Order source availability</h3>
            <p className="text-sm text-muted-foreground">
              Control which channels can accept orders (website, mobile). When a source is off, users see the maintenance message.
            </p>
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="website-orders">Website orders enabled</Label>
              <p className="text-sm text-muted-foreground">
                Allow orders from the website (kblbites.com). When off, users see the maintenance message and cannot order.
              </p>
            </div>
            <Switch
              id="website-orders"
              checked={config.website_orders_enabled ?? config.orders_enabled ?? true}
              onCheckedChange={(checked) =>
                setConfig({ ...config, website_orders_enabled: checked })
              }
            />
          </div>

          {/* Mobile orders */}
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="mobile-orders">Mobile app orders enabled</Label>
              <p className="text-sm text-muted-foreground">
                Allow orders from the mobile app. When off, users see the maintenance message and cannot place orders.
              </p>
            </div>
            <Switch
              id="mobile-orders"
              checked={config.mobile_orders_enabled ?? config.orders_enabled ?? true}
              onCheckedChange={(checked) =>
                setConfig({ ...config, mobile_orders_enabled: checked })
              }
            />
          </div>

          <div className="flex items-center justify-between border-t pt-4">
            <div className="space-y-0.5">
              <Label htmlFor="orders-enabled">Master: all orders enabled</Label>
              <p className="text-sm text-muted-foreground">
                When off, both website and mobile are disabled (overrides the two toggles above).
              </p>
            </div>
            <Switch
              id="orders-enabled"
              checked={config.orders_enabled}
              onCheckedChange={(checked) =>
                setConfig({ ...config, orders_enabled: checked })
              }
            />
          </div>

          {/* Coffee in the app: always visible, orders only when on */}
          <div className="space-y-4 border-t pt-4">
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
            {config.coffee_menu && (
              <div className="space-y-4">
                <div className="space-y-0.5">
                  <h3 className="font-semibold">Coffee menu and prices</h3>
                  <p className="text-sm text-muted-foreground">
                    The app shows these when a customer opens the coffee screen. Press Save Configuration after a change.
                  </p>
                </div>
                <CoffeeMenuEditor
                  menu={config.coffee_menu}
                  onChange={(change) =>
                    setConfig((current) => current && { ...current, coffee_menu: change(current.coffee_menu ?? []) })
                  }
                />
              </div>
            )}
          </div>

          {config.app_slides && (
            <div className="space-y-4 border-t pt-4">
              <div className="space-y-0.5">
                <h3 className="font-semibold">Slider at the top of the app</h3>
                <p className="text-sm text-muted-foreground">
                  Wide pictures look best. Customers see a change the next time they start the app. Press Save Configuration after a change.
                </p>
              </div>
              <AppSlidesEditor
                slides={config.app_slides}
                onChange={(change) =>
                  setConfig((current) => current && { ...current, app_slides: change(current.app_slides ?? []) })
                }
              />
            </div>
          )}

          {/* Site config */}
          <div className="space-y-4 border-t pt-6 mt-4">
            <h3 className="text-lg font-semibold border-b pb-2">Site config</h3>
            <p className="text-sm text-muted-foreground">
              Maintenance message, announcements, and promo settings shown to customers.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="maintenance-message">Maintenance Message</Label>
            <Textarea
              id="maintenance-message"
              value={config.maintenance_message}
              onChange={(e) =>
                setConfig({ ...config, maintenance_message: e.target.value })
              }
              placeholder="Message to show when orders are disabled"
              rows={3}
            />
          </div>

          {/* Special Announcement */}
          <div className="space-y-4 border-t pt-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="announcement-enabled">Special Announcement</Label>
                <p className="text-sm text-muted-foreground">
                  Show a special announcement banner
                </p>
              </div>
              <Switch
                id="announcement-enabled"
                checked={config.special_announcement_enabled}
                onCheckedChange={(checked) =>
                  setConfig({
                    ...config,
                    special_announcement_enabled: checked,
                  })
                }
              />
            </div>
            {config.special_announcement_enabled && (
              <div className="space-y-2">
                <Label htmlFor="announcement-text">Announcement Text</Label>
                <Textarea
                  id="announcement-text"
                  value={config.special_announcement}
                  onChange={(e) =>
                    setConfig({ ...config, special_announcement: e.target.value })
                  }
                  placeholder="Announcement message"
                  rows={3}
                />
              </div>
            )}
          </div>

          {/* Promo Settings */}
          <div className="space-y-4 border-t pt-4">
            <h3 className="text-lg font-semibold">Promo Settings</h3>
            
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="promo-enabled">Promo Enabled</Label>
                <p className="text-sm text-muted-foreground">
                  Enable Friday special promo
                </p>
              </div>
              <Switch
                id="promo-enabled"
                checked={config.promo.enabled}
                onCheckedChange={(checked) =>
                  setConfig({
                    ...config,
                    promo: { ...config.promo, enabled: checked },
                  })
                }
              />
            </div>

            {config.promo.enabled && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="promo-discount">Discount (RWF)</Label>
                  <Input
                    id="promo-discount"
                    type="number"
                    value={config.promo.discount}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        promo: {
                          ...config.promo,
                          discount: parseInt(e.target.value) || 0,
                        },
                      })
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="promo-day">Day of Week</Label>
                  <Input
                    id="promo-day"
                    type="number"
                    min="0"
                    max="6"
                    value={config.promo.day}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        promo: {
                          ...config.promo,
                          day: parseInt(e.target.value) || 5,
                        },
                      })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    0=Sunday, 5=Friday
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="promo-start-hour">Start Hour</Label>
                  <Input
                    id="promo-start-hour"
                    type="number"
                    min="0"
                    max="23"
                    value={config.promo.start_hour}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        promo: {
                          ...config.promo,
                          start_hour: parseInt(e.target.value) || 10,
                        },
                      })
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="promo-end-hour">End Hour</Label>
                  <Input
                    id="promo-end-hour"
                    type="number"
                    min="0"
                    max="23"
                    value={config.promo.end_hour}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        promo: {
                          ...config.promo,
                          end_hour: parseInt(e.target.value) || 14,
                        },
                      })
                    }
                  />
                </div>

                <div className="space-y-2 col-span-2">
                  <Label htmlFor="promo-excluded">Excluded Products</Label>
                  <Input
                    id="promo-excluded"
                    value={config.promo.excluded_products}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        promo: {
                          ...config.promo,
                          excluded_products: e.target.value,
                        },
                      })
                    }
                    placeholder="Comma-separated: Wrap,Large"
                  />
                  <p className="text-xs text-muted-foreground">
                    Products excluded from promo (comma-separated)
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end pt-4 border-t">
            <Button onClick={saveConfig} disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" />
                  Save Configuration
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
