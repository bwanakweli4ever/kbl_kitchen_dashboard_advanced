"use client";

import { useEffect } from "react";
import { getFcmTokenAndRegister } from "@/lib/firebase";

/**
 * Register this browser for kitchen web push (new order alerts).
 * Those alerts carry customer names, so the backend only accepts signed-in staff: nothing happens
 * until there is a staff token, and every new sign-in registers again.
 */
export function useFcm(staffToken: string | null) {
  useEffect(() => {
    if (!staffToken) return;
    if (!("Notification" in window) || Notification.permission === "denied") return;

    let cancelled = false;
    const register = async () => {
      try {
        const fcmToken = await getFcmTokenAndRegister();
        // Signed out while the permission prompt was open: don't register.
        if (!fcmToken || cancelled) return;
        const response = await fetch("/api/device-tokens", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${staffToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ fcm_token: fcmToken, device_type: "web" }),
        });
        if (!response.ok) console.warn("Kitchen push registration refused:", response.status);
      } catch (e) {
        console.warn("Kitchen push registration failed:", e);
      }
    };
    register();
    return () => {
      cancelled = true;
    };
  }, [staffToken]);
}
