"use client";

import { useState, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import type { AppSlide } from "@/components/app-slides-editor";
import type { CoffeeMenuItem } from "@/components/coffee-menu-editor";

export interface AppConfig {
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

/** The app's settings. The Coffee page and the Shop settings page each save only their own part. */
export function useAppConfig(part: "coffee" | "shop") {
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

  /** `problem` is what keeps it from being saved, or null. */
  const saveConfig = async (problem: string | null) => {
    if (!config) return;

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
        // Only this page's own part, so an old copy here never overwrites the other page
        body: JSON.stringify(Object.fromEntries(Object.entries(config).filter(([key]) => key.startsWith("coffee_") === (part === "coffee")))),
      });

      if (response.ok) {
        toast({
          title: "Saved",
          description: part === "coffee" ? "The coffee page in the app is updated." : "Shop settings are updated.",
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

  return { config, setConfig, loading, saving, saveConfig };
}
