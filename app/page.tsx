"use client";

import { recordKitchenSent } from "@/lib/sent-messages";
import { isPhoneNumber, NO_PHONE_FOR_RIDER, phoneOf, SHOP_LOCATION } from "@/lib/contact";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger
} from "@/components/ui/tabs";
import {
  CalendarDays,
  PlusCircle,
  CupSoda,
  LayoutGrid,
  Menu,
  MapPin,
  Bell,
  UserCircle2,
  Clock,
  Phone,
  RefreshCw,
  Utensils,
  Flame,
  Droplets,
  X,
  BarChart3,
  ShoppingBag,
  Users,
  MessageSquare,
  Package,
  ChevronDown,
  Copy,
  Settings,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Lock,
  Megaphone,
  Coffee,
  PartyPopper,
  UserCog,
  Star,
} from "lucide-react";
import { MessagesView } from "../components/messages-view";
import { OrderStatusDialog } from "../components/order-status-dialog";
import { CustomersTableView } from "../components/customers-table-view";
import { CustomersForStaff } from "../components/customers-for-staff";
import { DeliveredOrdersCalendarView as CompletedOrdersCalendarView } from "../components/delivered-orders-calendar-view";
import { DeliveredOrdersView } from "../components/delivered-orders-view";
import { OrdersChart } from "../components/orders-chart";
import { ProductsManagement } from "../components/products-management";
import { AppConfigManagement } from "../components/app-config-management";
import { AddonsManagement } from "../components/addons-management";
import { DrinksManagement } from "../components/drinks-management";
import { CombosManagement } from "../components/combos-management";
import { useNotifications } from "../hooks/use-notifications";
import { useFcm } from "../hooks/use-fcm";
import { useRealTimeOrders, type Order } from "../hooks/use-real-time-orders";
import { ArrivalAlert } from "../components/arrival-alert";
import { SendNotification } from "../components/send-notification";
import { CoffeeManagement } from "../components/coffee-management";
import { StaffAccounts } from "../components/staff-accounts";
import { AppSignups } from "../components/app-signups";
import { SignupCelebration } from "../components/signup-celebration";
import { kitchenFetch, saveKitchenToken, type KitchenUser } from "@/lib/kitchen-session";
import { CustomerFeedback } from "../components/customer-feedback";
import { useMessageWatcher, type IncomingMessage } from "../hooks/use-message-watcher";
import { AlertsPanel, AlertControls, type KitchenAlert } from "../components/alerts-panel";
import { LiveStatus } from "../components/live-status";
import { OrderCard, isPickupOrder, sharedChoices, withoutRepeat, type CardItem } from "../components/order-card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { parseCoordinates } from "../components/delivery-map";
import { OrderDetailModal } from "../components/order-detail-modal";
import { ChatWidget } from "../components/chat-widget";
import { LoadMoreButton } from "../components/pagination/load-more";
import { reverseGeocode } from "@/lib/reverse-geocode";
import { useLiveEvents, MESSAGE_CHANGED_EVENT } from "../hooks/use-live-events";

export default function KitchenDashboard() {
  type CouponVerifyState = {
    status: "idle" | "loading" | "valid" | "invalid";
    verifiedDiscount?: number;
    discount_percentage?: number;
    template_name?: string;
    remaining_uses?: number;
    error?: string;
    checkedAt?: number;
    cooldownUntil?: number;
  };

  const COUPON_VERIFY_CACHE_MS = 5 * 60 * 1000;
  const COUPON_VERIFY_COOLDOWN_MS = 60 * 1000;
  // High enough that no active order is hidden on a normal day.
  const ORDERS_VISIBLE_PAGE_SIZE = 60;
  const NEW_ORDER_RING_REPEAT_MS = 4000;

  const [apiKey, setApiKey] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [useApiKey, setUseApiKey] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  // Who is signed in. Until the backend has said so, only the pages for everyone are shown.
  const [user, setUser] = useState<KitchenUser | null>(null);
  const isOwner = user?.role === "owner";
  const [token, setToken] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [activeTab, setActiveTab] = useState("orders");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [refreshSuccess, setRefreshSuccess] = useState(false);
  const [expandedOrders, setExpandedOrders] = useState<Set<number>>(new Set());
  const [showMultipleItems, setShowMultipleItems] = useState<Set<number>>(new Set());
  const [updatingOrders, setUpdatingOrders] = useState<Set<number>>(new Set());
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [selectedOrderForModal, setSelectedOrderForModal] = useState<Order | null>(null);
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [phoneRequests, setPhoneRequests] = useState<Record<number, "sending" | "sent" | "not_notified">>({});
  const [chatWidgetState, setChatWidgetState] = useState<{ open: boolean; waId: string; customerName: string; orderId?: number } | null>(null);
  const [visibleOrderCount, setVisibleOrderCount] = useState(ORDERS_VISIBLE_PAGE_SIZE);
  const [couponVerifyByOrder, setCouponVerifyByOrder] = useState<Record<number, CouponVerifyState>>({});
  // New orders that keep ringing until a staff member taps "Got it" or the order is started.
  const [ringingOrderIds, setRingingOrderIds] = useState<number[]>([]);
  // Orders board filter and the phone-size side menu.
  const [orderFilter, setOrderFilter] = useState<"all" | "new" | "preparing" | "ready">("all");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [alerts, setAlerts] = useState<KitchenAlert[]>([]);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [undoStep, setUndoStep] = useState<{ orderId: number; from: string; label: string } | null>(null);
  const lastOrderEventRefreshRef = useRef(0);
  const lastMessageEventRefreshRef = useRef(0);
  const ORDER_EVENT_REFRESH_MIN_MS = 2000;
  const MESSAGE_EVENT_REFRESH_MIN_MS = 2000;

  // Undo is offered for a short while only.
  useEffect(() => {
    if (!undoStep) return;
    const timer = setTimeout(() => setUndoStep(null), 8000);
    return () => clearTimeout(timer);
  }, [undoStep]);
  useEffect(() => {
    if (!error || !isAuthenticated) return;
    const timer = setTimeout(() => setError(null), 8000);
    return () => clearTimeout(timer);
  }, [error, isAuthenticated]);
  useEffect(() => {
    if (!successMessage) return;
    const timer = setTimeout(() => setSuccessMessage(null), 5000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  // Suppress Fast Refresh console messages in development
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      const originalConsoleLog = console.log;
      console.log = (...args) => {
        const message = args.join(' ');
        if (!message.includes('[Fast Refresh]') && !message.includes('hot-reloader-client.js')) {
          originalConsoleLog.apply(console, args);
        }
      };
    }
  }, []);

  // Register service worker for PWA functionality
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      let hasReloadedForNewWorker = false;

      navigator.serviceWorker.register('/sw.js')
        .then((registration) => {
          registration.update().catch(() => undefined);

          registration.addEventListener('updatefound', () => {
            const newWorker = registration.installing;
            if (!newWorker) return;

            newWorker.addEventListener('statechange', () => {
              if (
                newWorker.state === 'activated' &&
                navigator.serviceWorker.controller &&
                !hasReloadedForNewWorker
              ) {
                hasReloadedForNewWorker = true;
                window.location.reload();
              }
            });
          });

          console.log('SW registered: ', registration);
        })
        .catch((registrationError) => {
          console.log('SW registration failed: ', registrationError);
        });
    }
  }, []);

  // Notification system
  const notificationSystem = useNotifications({
    token,
    // Active on every tab, so alerts still ring while staff are on Messages, Products, etc.
    isActive: isAuthenticated
  });
  const { announce, playNotificationSound, soundEnabled, soundReady } = notificationSystem;

  // Real-time orders hook
  const { orders, loading: ordersLoading, lastFetch, isPolling, problem: ordersProblem, refreshOrders } = useRealTimeOrders({
    token,
    // Watch for new orders on every tab, not only while the Orders tab is open.
    isActive: isAuthenticated,
    onNewOrder: useCallback((order: Order) => {
      const name = order.profile_name || "a customer";
      announce("New order!", `Order #${order.id} from ${name}`, `order-${order.id}`);
      setRingingOrderIds((prev) => (prev.includes(order.id) ? prev : [...prev, order.id]));
      setAlerts((prev) => [
        { id: `order-${order.id}`, kind: "order", title: `New order #${order.id} from ${name}`, at: Date.now(), orderId: order.id },
        ...prev.filter((alert) => alert.id !== `order-${order.id}`),
      ]);
    }, [announce]),
    onOrderUpdate: useCallback(() => {}, [])
  });

  // Stop ringing for orders someone has already started (or that left the board).
  useEffect(() => {
    setRingingOrderIds((prev) => {
      const next = prev.filter((id) => {
        const order = orders.find((o) => o.id === id);
        const status = (order?.status || "").toLowerCase();
        return !!order && ["pending", "pending_location", "received"].includes(status);
      });
      return next.length === prev.length ? prev : next;
    });
    // Someone (maybe on another device) already started the order: its alert is done too.
    setAlerts((prev) => {
      const next = prev.filter((alert) => {
        if (alert.kind !== "order") return true;
        const status = (orders.find((o) => o.id === alert.orderId)?.status || "").toLowerCase();
        return ["pending", "pending_location", "received", "acknowledged"].includes(status);
      });
      return next.length === prev.length ? prev : next;
    });
  }, [orders]);

  // Repeat the new-order sound every few seconds until it is acknowledged,
  // so a busy kitchen can't miss a single short beep.
  useEffect(() => {
    if (ringingOrderIds.length === 0) return;
    const interval = setInterval(() => playNotificationSound(), NEW_ORDER_RING_REPEAT_MS);
    return () => clearInterval(interval);
  }, [ringingOrderIds.length, playNotificationSound]);

  const acknowledgeNewOrders = useCallback(() => {
    const newest = ringingOrderIds[ringingOrderIds.length - 1];
    setRingingOrderIds([]);
    setAlerts((prev) => prev.filter((alert) => alert.kind !== "order"));
    setActiveTab("orders");
    setOrderFilter("all");
    // After the board has been drawn, bring the order into view.
    setTimeout(() => document.getElementById(`order-${newest}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
  }, [ringingOrderIds]);

  const visibleOrders = useMemo(() => {
    return orders.slice(0, visibleOrderCount);
  }, [orders, visibleOrderCount]);

  useEffect(() => {
    setVisibleOrderCount((prev) => {
      if (orders.length === 0) return ORDERS_VISIBLE_PAGE_SIZE;
      if (prev < ORDERS_VISIBLE_PAGE_SIZE) return ORDERS_VISIBLE_PAGE_SIZE;
      return Math.min(prev, orders.length);
    });
  }, [orders.length]);

  // Refresh orders after status update
  const handleOrderStatusUpdated = useCallback(async (_forceRefresh = false) => {
    // Always reload, in place: a card must move as soon as its status has changed.
    await refreshOrders(true, true);
  }, [refreshOrders]);

  // Sync selectedOrderForModal with orders array when orders update (to preserve rider info)
  useEffect(() => {
    if (selectedOrderForModal && orders.length > 0) {
      const updatedOrder = orders.find(o => o.id === selectedOrderForModal.id)
      if (updatedOrder && (
        updatedOrder.rider_name !== selectedOrderForModal.rider_name ||
        updatedOrder.rider_phone !== selectedOrderForModal.rider_phone ||
        updatedOrder.rider_assigned_at !== selectedOrderForModal.rider_assigned_at
      )) {
        setSelectedOrderForModal(updatedOrder)
      }
    }
  }, [orders, selectedOrderForModal])

  // Background push for new orders, only while staff are signed in
  useFcm(isAuthenticated ? token : null);

  // Check for saved token on mount - extended session
  useEffect(() => {
    const savedToken = localStorage.getItem("kitchen_token");
    const tokenTimestamp = localStorage.getItem("kitchen_token_timestamp");
    
    if (savedToken) {
      // Check if token is less than 24 hours old
      const now = Date.now();
      const tokenAge = tokenTimestamp ? now - parseInt(tokenTimestamp) : 0;
      const maxAge = 24 * 60 * 60 * 1000; // 24 hours
      
      if (tokenAge < maxAge) {
        setToken(savedToken);
        setIsAuthenticated(true);
      } else {
        // Token expired, remove it
        localStorage.removeItem("kitchen_token");
        localStorage.removeItem("kitchen_token_timestamp");
      }
    }
    setLoading(false);
  }, []);

  // Define handleLogout early so it can be used in useEffect
  const handleLogout = useCallback(() => {
    localStorage.removeItem("kitchen_token");
    localStorage.removeItem("kitchen_token_timestamp");
    setToken(null);
    setIsAuthenticated(false);
    setUser(null);
    setActiveTab("orders");
    setApiKey("");
    setPassword("");
    setUpdatingOrders(new Set());
    setExpandedOrders(new Set());
    setShowMultipleItems(new Set());
    setAlerts([]);
    setAlertsOpen(false);
    setRingingOrderIds([]);
    setChatWidgetState(null);
  }, []);

  // Ask who is signed in, again every few minutes in case an owner changed the account.
  useEffect(() => {
    if (!token || !isAuthenticated) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      let again = 5 * 60 * 1000;
      try {
        const me = await kitchenFetch<KitchenUser>("/api/auth/staff/me");
        if (!stopped) setUser(me);
      } catch (e) {
        if (stopped) return;
        if ((e as { status?: number }).status === 401) return handleLogout();
        again = 10 * 1000;
      }
      if (!stopped) timer = setTimeout(ask, again);
    };
    void ask();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [token, isAuthenticated, handleLogout]);

  const handleManualRefresh = async () => {
    setRefreshSuccess(false);
    await refreshOrders(true, true);
    setRefreshSuccess(true);
    setTimeout(() => setRefreshSuccess(false), 2000);
  };

  const handleVerifyCouponLive = async (order: Order) => {
    if (!token || !order.coupon_code) return;

    const now = Date.now();
    const currentState = couponVerifyByOrder[order.id];

    if (currentState?.status === "loading") return;

    if (currentState?.cooldownUntil && now < currentState.cooldownUntil) {
      const secondsLeft = Math.max(1, Math.ceil((currentState.cooldownUntil - now) / 1000));
      setCouponVerifyByOrder((prev) => ({
        ...prev,
        [order.id]: {
          ...currentState,
          status: "invalid",
          error: `Rate limited. Try again in ${secondsLeft}s.`,
        },
      }));
      return;
    }

    if (currentState?.status === "valid" && currentState.checkedAt && now - currentState.checkedAt < COUPON_VERIFY_CACHE_MS) {
      return;
    }

    const amount = Number(order.food_total || 0);
    if (!(amount > 0)) {
      setCouponVerifyByOrder((prev) => ({
        ...prev,
        [order.id]: { status: "invalid", error: "Invalid order amount", checkedAt: now },
      }));
      return;
    }

    setCouponVerifyByOrder((prev) => ({
      ...prev,
      [order.id]: { status: "loading" },
    }));

    try {
      const response = await fetch("/api/coupons/verify", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          code: order.coupon_code,
          amount,
          transaction_id: order.id,
          phone: order.customer_phone_number || order.wa_id || undefined,
          email: order.customer_email || undefined,
        }),
      });

      const data = await response.json().catch(() => ({}));
      const isValid = response.ok && (data?.verified === true || data?.valid === true);
      const isRedeemed = data?.redeemed === true;
      const verifiedDiscount = Number(data?.discount_amount || 0);
      const discountPercentage = Number(data?.discount_percentage || 0);
      const templateName = typeof data?.template_name === "string" ? data.template_name : undefined;
      const remainingUses = data?.remaining_uses != null ? Number(data.remaining_uses) : undefined;

      if (response.status === 429) {
        setCouponVerifyByOrder((prev) => ({
          ...prev,
          [order.id]: {
            status: "invalid",
            error: typeof data?.error === "string" ? data.error : "Too many verification requests. Please wait and retry.",
            checkedAt: now,
            cooldownUntil: now + COUPON_VERIFY_COOLDOWN_MS,
          },
        }));
        return;
      }

      if (isValid && verifiedDiscount > 0 && isRedeemed) {
        setCouponVerifyByOrder((prev) => ({
          ...prev,
          [order.id]: { status: "valid", verifiedDiscount, discount_percentage: discountPercentage, template_name: templateName, remaining_uses: remainingUses, checkedAt: now },
        }));
      } else {
        const redeemError = typeof data?.redeem_error === "string" ? data.redeem_error : undefined;
        setCouponVerifyByOrder((prev) => ({
          ...prev,
          [order.id]: {
            status: "invalid",
            error: redeemError || (typeof data?.error === "string" ? data.error : "Coupon verification/redeem failed"),
            checkedAt: now,
          },
        }));
      }
    } catch {
      setCouponVerifyByOrder((prev) => ({
        ...prev,
        [order.id]: { status: "invalid", error: "Live verification error", checkedAt: now },
      }));
    }
  };

  // Extended token validation - only validate every 5 minutes and don't logout on errors
  useEffect(() => {
    if (token && isAuthenticated) {
      const validateToken = async () => {
        try {
          const response = await fetch("/api/test-connection", {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          });
          
          // Only logout on 401 (unauthorized) - ignore all other errors
          if (response.status === 401) {
            handleLogout();
          }
          // All other errors are silently ignored in production
        } catch (error) {
          // Ignore all network errors in production - keep user logged in
          console.log("Token validation skipped due to network error");
        }
      };
      
      // Validate immediately, then every 5 minutes
      validateToken();
      const interval = setInterval(validateToken, 5 * 60 * 1000); // 5 minutes
      
      return () => clearInterval(interval);
    }
  }, [token, isAuthenticated, handleLogout]);

  const handleLogin = async () => {
    try {
      setLoading(true);
      setError(null);

      if (!useApiKey) {
        const session = await kitchenFetch<{ access_token: string }>("/api/auth/staff/login", {
          method: "POST",
          body: { username, password },
        });
        saveKitchenToken(session.access_token);
        setToken(session.access_token);
        setIsAuthenticated(true);
        setPassword("");
        return;
      }

      if (!apiKey.trim()) {
        setError("Please enter an API key");
        setLoading(false);
        return;
      }

      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ apiKey: apiKey.trim() }),
      });

      const data = await response.json();

      if (response.ok) {
        if (!data.token) {
          setError("No token received from server");
          return;
        }

        setToken(data.token);
        setIsAuthenticated(true);
        localStorage.setItem("kitchen_token", data.token);
        localStorage.setItem("kitchen_token_timestamp", Date.now().toString());
        
        // Success animation
        setSuccessMessage("🎉 Welcome to KBL Bites Kitchen!");
        setTimeout(() => setSuccessMessage(""), 3000);
      } else {
        let errorMessage = data.error || "Invalid API key";
        
        if (data.details) {
          errorMessage += ` - ${data.details}`;
        }
        
        if (data.connectionError) {
          errorMessage = `Cannot connect to backend server (${data.backendUrl}). Please check if the server is running.`;
        }
        
        setError(errorMessage);
      }
    } catch (err) {
      const answered = (err as { status?: number }).status;
      setError(answered ? (err as Error).message : "Network error. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const markPaymentReceived = async (orderId: number) => {
    if (!token) return;
    
    // Prevent multiple clicks
    if (updatingOrders.has(orderId)) return;
    
    try {
      setUpdatingOrders(prev => new Set(prev).add(orderId));
      setError(null);
      setSuccessMessage(null);
      
      console.log(`Marking payment as received for order ${orderId}`);
      const response = await fetch(`/api/orders/${orderId}/payment-received`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });
      
      console.log(`Payment API response status: ${response.status}`);
      const responseText = await response.text();
      let data: any = {};
      try {
        data = responseText ? JSON.parse(responseText) : {};
      } catch {
        data = {
          error: "Invalid server response",
          details: responseText?.slice(0, 500) || "Empty response",
        };
      }
      console.log(`Payment API response data:`, data);
      
      if (response.ok) {
        setSuccessMessage(`✅ Payment marked as received for Order #${orderId}`);
        setTimeout(() => setSuccessMessage(null), 3000);
        
        // Wait a moment for DB transaction to complete, then force refresh
        setTimeout(async () => {
          // Force refresh bypassing debounce to get immediate update
          console.log(`Forcing refresh after payment update`);
          await refreshOrders(true);
        }, 800);
      } else {
        const errorMsg = data.detail || data.error || data.details || "Failed to mark payment as received";
        console.error(`Payment update failed:`, errorMsg, data);
        setError(errorMsg);
        setTimeout(() => setError(null), 5000);
      }
    } catch (err) {
      console.error("Error marking payment:", err);
      setError("Network error - check your connection");
      setTimeout(() => setError(null), 5000);
    } finally {
      setUpdatingOrders(prev => {
        const newSet = new Set(prev);
        newSet.delete(orderId);
        return newSet;
      });
    }
  };

  const updateOrderStatus = async (orderId: number, status: string, riderName?: string, riderPhone?: string, deliveryComment?: string) => {
    if (updatingOrders.has(orderId)) return;
    
    try {
      setUpdatingOrders(prev => new Set(prev).add(orderId));
      
      // If rider is being assigned, use the dedicated rider assignment endpoint
      if (riderName || riderPhone) {
        console.log(`🚴 Assigning rider via dedicated endpoint: ${riderName} (${riderPhone}) to order ${orderId}`);
        
        const riderRequestBody = {
          rider_name: riderName || "",
          rider_phone: riderPhone || "",
          notify_customer: false
        };
        
        const riderResponse = await fetch(`/api/orders/${orderId}/rider`, {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(riderRequestBody),
        });
        
        const riderResponseData = await riderResponse.json().catch(() => ({}));
        
        console.log(`📡 Rider assignment response:`, riderResponse.status, riderResponse.statusText, riderResponseData);
        
        if (!riderResponse.ok) {
          console.error(`❌ Failed to assign rider to order ${orderId}:`, riderResponse.status, riderResponseData);
          throw new Error(riderResponseData.detail || `Failed to assign rider: ${riderResponse.statusText}`);
        }
        
        console.log(`✅ Rider assigned successfully to order ${orderId}:`, riderResponseData);
        
        // Refresh orders immediately when rider is assigned (force refresh)
        console.log(`🚴 RIDER ASSIGNED - Force refreshing orders after assignment...`);
        console.log(`   - Rider Name: ${riderName}`);
        console.log(`   - Rider Phone: ${riderPhone}`);
        console.log(`   - Order ID: ${orderId}`);
        // Wait a bit for the database to be updated
        await new Promise(resolve => setTimeout(resolve, 500));
        await handleOrderStatusUpdated(true);
        
        // After refresh, verify the rider data is present
        setTimeout(() => {
          const updatedOrder = orders.find(o => o.id === orderId);
          if (updatedOrder) {
            console.log(`🔍 VERIFYING RIDER PERSISTENCE - Order ${orderId}:`);
            console.log(`   - rider_name: ${updatedOrder.rider_name || 'MISSING'}`);
            console.log(`   - rider_phone: ${updatedOrder.rider_phone || 'MISSING'}`);
            console.log(`   - rider_assigned_at: ${updatedOrder.rider_assigned_at || 'MISSING'}`);
            if (updatedOrder.rider_name && updatedOrder.rider_phone) {
              console.log(`✅ RIDER DATA PERSISTED SUCCESSFULLY`);
            } else {
              console.error(`❌ RIDER DATA NOT FOUND AFTER REFRESH!`);
            }
          } else {
            console.error(`❌ Order ${orderId} not found in orders array after refresh`);
          }
        }, 1000);
        
        return; // Exit early since rider assignment is complete
      }
      
      // Otherwise, update order status normally
      const requestBody: any = { status };
      if (deliveryComment) requestBody.delivery_comment = deliveryComment;
      
      const response = await fetch(`/api/orders/${orderId}/status`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      });
      
      // Parse response once
      const responseData = await response.json().catch(() => ({}));
      
      if (response.ok) {
        console.log(`✅ Order ${orderId} status updated successfully:`, responseData);
        const isDelivered = status?.toLowerCase() === "delivered";
        if (isDelivered) {
          removeOrderFromUI(orderId);
          await handleOrderStatusUpdated(true);
        } else {
          await handleOrderStatusUpdated(false);
        }
      } else {
        console.error(`❌ Failed to update order ${orderId}:`, response.status, responseData);
        if (response.status === 401) {
          // Only logout on authentication failure - no error message
          handleLogout();
        } else {
          throw new Error(responseData.detail || `Failed to update order: ${response.statusText}`);
        }
      }
    } catch (err) {
      console.error("❌ Error in updateOrderStatus:", err);
      throw err; // Re-throw to let the modal handle it
    } finally {
      setUpdatingOrders(prev => {
        const newSet = new Set(prev);
        newSet.delete(orderId);
        return newSet;
      });
    }
  };

  const closeOrder = async (orderId: number) => {
    if (updatingOrders.has(orderId)) return;
    
    try {
      setUpdatingOrders(prev => new Set(prev).add(orderId));
      
      const response = await fetch(`/api/orders/${orderId}/status`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ 
          status: "delivered",
          delivery_comment: undefined
        }),
      });
      
      if (response.ok) {
        // Silent success - no error messages in production
        removeOrderFromUI(orderId);
        // Refresh orders to immediately remove delivered order (force refresh)
        await handleOrderStatusUpdated(true);
      } else if (response.status === 401) {
        // Only logout on authentication failure - no error message
        handleLogout();
      }
    } catch (err) {
      // Silent error handling - no error messages in production
    } finally {
      setUpdatingOrders(prev => {
        const newSet = new Set(prev);
        newSet.delete(orderId);
        return newSet;
      });
    }
  };

  const removeOrderFromUI = (orderId: number) => {
    setExpandedOrders(prev => {
      const newSet = new Set(prev);
      newSet.delete(orderId);
      return newSet;
    });
    setShowMultipleItems(prev => {
      const newSet = new Set(prev);
      newSet.delete(orderId);
      return newSet;
    });
    if (selectedOrderForModal?.id === orderId) {
      setIsOrderModalOpen(false);
      setSelectedOrderForModal(null);
    }
  };

  const requestLocation = async (orderId: number, waId: string) => {
    try {
      const response = await fetch(`/api/orders/${orderId}/request-location`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });

      if (response.ok) {
        const data = await response.json();
        setSuccessMessage(`✅ Location request sent to customer ${waId}`);
        setTimeout(() => setSuccessMessage(null), 3000);
      } else {
        const errorData = await response.json();
        setError(errorData.error || "Failed to send location request");
        setTimeout(() => setError(null), 5000);
      }
    } catch (err) {
      setError("Network error - check your connection");
      setTimeout(() => setError(null), 5000);
    }
  };

  const askForPhone = async (order: Order) => {
    setPhoneRequests((prev) => ({ ...prev, [order.id]: "sending" }));
    const message = isPickupOrder(order)
      ? "Please share your phone number so we can call you about your order."
      : "Please share your phone number so our delivery person can call you.";
    let result: "sent" | "not_notified" | null = null;
    try {
      recordKitchenSent(order.wa_id, message);
      const response = await fetch("/api/messages", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ phone_number: order.wa_id, customer_name: order.profile_name, message, order_id: order.id }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        result = Number(data?.app_chat_message?.notified_devices) > 0 ? "sent" : "not_notified";
      } else {
        setError(data?.error || "Could not ask for the phone number");
        setTimeout(() => setError(null), 5000);
      }
    } catch {
      setError("Network error - check your connection");
      setTimeout(() => setError(null), 5000);
    }
    setPhoneRequests((prev) => {
      const next = { ...prev };
      if (result) next[order.id] = result;
      else delete next[order.id];
      return next;
    });
  };

  const copyDeliveryInfo = async (order: Order) => {
    try {
      // Get current date in DD/MM/YYYY format
      const now = new Date();
      const day = String(now.getDate()).padStart(2, '0');
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const year = now.getFullYear();
      const dateStr = `${day}/${month}/${year}`;

      // Format customer phone number
      const customerPhone = phoneOf(order) || NO_PHONE_FOR_RIDER;

      // Get coordinates - prefer order coordinates, fallback to parsing from delivery_info
      let latitude: number | null = order.delivery_latitude ?? null;
      let longitude: number | null = order.delivery_longitude ?? null;
      
      // If no coordinates, try to parse from delivery_info
      if ((latitude === null || longitude === null) && order.delivery_info) {
        // Clean the delivery_info string (remove trailing slashes, etc.)
        const cleanInfo = order.delivery_info.trim().replace(/\/+$/, '');
        const parsed = parseCoordinates(cleanInfo);
        latitude = parsed.latitude;
        longitude = parsed.longitude;
      }

      // Initialize address variables - will be set from reverse geocoding or delivery_info
      let streetAddress: string | null = null;
      let areaNeighborhood: string | null = null;
      let cityDistrict: string | null = null;
      
      // Try to get detailed address information using reverse geocoding
      if (latitude !== null && longitude !== null && 
          !isNaN(latitude) && !isNaN(longitude) &&
          latitude >= -90 && latitude <= 90 &&
          longitude >= -180 && longitude <= 180) {
        try {
          const addressDetails = await reverseGeocode(latitude, longitude);
          if (addressDetails) {
            // Format street address
            if (addressDetails.houseNumber && addressDetails.street) {
              streetAddress = `${addressDetails.houseNumber} ${addressDetails.street}`;
            } else if (addressDetails.street) {
              streetAddress = addressDetails.street;
            }
            
            // Get area/neighborhood
            if (addressDetails.neighborhood || addressDetails.suburb) {
              areaNeighborhood = addressDetails.neighborhood || addressDetails.suburb || '';
            }
            
            // Format city/district
            const cityParts: string[] = [];
            if (addressDetails.city) cityParts.push(addressDetails.city);
            if (addressDetails.district && addressDetails.district !== addressDetails.city) {
              cityParts.push(addressDetails.district);
            }
            if (cityParts.length > 0) {
              cityDistrict = cityParts.join(', ');
            }
          }
        } catch (geocodeError) {
          console.warn('Reverse geocoding failed:', geocodeError);
          // Don't set default values - let it remain null
        }
      }
      
      // If reverse geocoding didn't provide address, try to extract from delivery_info
      if (!streetAddress && order.delivery_info) {
        // Try to extract address from delivery_info text
        const deliveryInfo = order.delivery_info.trim();
        // If delivery_info contains readable text (not just coordinates), use it
        if (deliveryInfo && !deliveryInfo.match(/^-?\d+\.?\d*,\s*-?\d+\.?\d*$/)) {
          // It's not just coordinates, might contain address info
          const lines = deliveryInfo.split('\n').filter(line => line.trim());
          if (lines.length > 0) {
            streetAddress = lines[0].trim();
          }
        }
      }
      
      // Only use fallback if we have absolutely no address information
      if (!streetAddress && !areaNeighborhood && !cityDistrict) {
        // Check if we have coordinates - if yes, show coordinates instead of fake address
        if (latitude !== null && longitude !== null) {
          streetAddress = `Coordinates: ${latitude}, ${longitude}`;
          areaNeighborhood = 'Address details not available';
          cityDistrict = 'Please use coordinates for navigation';
        } else {
          // No coordinates and no address - show a message
          streetAddress = 'Address not provided';
          areaNeighborhood = 'Please contact customer for delivery address';
          cityDistrict = '';
        }
      } else {
        // We have some address info, but fill in missing parts
        if (!streetAddress) streetAddress = 'Address not specified';
        if (!areaNeighborhood) areaNeighborhood = 'Area not specified';
        if (!cityDistrict) cityDistrict = 'City not specified';
      }

      // Format delivery info text with detailed address - always show the format
      let receiverAddressSection = `Receiver Address:
Street Address
${streetAddress}
Area/Neighborhood
${areaNeighborhood}
City/District
${cityDistrict}`;
      
      if (latitude !== null && longitude !== null) {
        receiverAddressSection += `\nCoordinates
${latitude}, ${longitude}`;
      }

      const deliveryText = `Date: ${dateStr}
KBL Coffee 

First pick up
Sender: KBL Coffee
Phone : 0787255672/+250 795 019 523
Location: ${SHOP_LOCATION}

Receiver: ${order.profile_name || order.wa_id}
Phone: ${customerPhone}
${receiverAddressSection}`;

      // Copy to clipboard with improved fallback for mobile devices
      let copySuccess = false;
      
      // Method 1: Try modern Clipboard API (works on HTTPS and secure contexts)
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(deliveryText);
          copySuccess = true;
        } catch (clipboardError) {
          console.warn('Clipboard API failed, trying fallback:', clipboardError);
        }
      }
      
      // Method 2: Fallback using textarea and execCommand (works on HTTP and mobile)
      if (!copySuccess) {
        try {
          const textArea = document.createElement('textarea');
          textArea.value = deliveryText;
          // Make it visible but off-screen for better mobile compatibility
          textArea.style.position = 'fixed';
          textArea.style.top = '0';
          textArea.style.left = '0';
          textArea.style.width = '2em';
          textArea.style.height = '2em';
          textArea.style.padding = '0';
          textArea.style.border = 'none';
          textArea.style.outline = 'none';
          textArea.style.boxShadow = 'none';
          textArea.style.background = 'transparent';
          textArea.style.opacity = '0';
          textArea.style.zIndex = '-9999';
          textArea.setAttribute('readonly', '');
          textArea.setAttribute('aria-hidden', 'true');
          
          document.body.appendChild(textArea);
          
          // For iOS devices
          if (navigator.userAgent.match(/ipad|iphone/i)) {
            const range = document.createRange();
            range.selectNodeContents(textArea);
            const selection = window.getSelection();
            if (selection) {
              selection.removeAllRanges();
              selection.addRange(range);
            }
            textArea.setSelectionRange(0, 999999);
          } else {
            textArea.select();
            textArea.setSelectionRange(0, 999999); // For mobile devices
          }
          
          const successful = document.execCommand('copy');
          document.body.removeChild(textArea);
          
          if (successful) {
            copySuccess = true;
          } else {
            throw new Error('execCommand copy returned false');
          }
        } catch (execError) {
          console.warn('execCommand fallback failed:', execError);
        }
      }
      
      // Method 3: Show text in a modal/textarea for manual copy
      if (!copySuccess) {
        // Create a modal-like overlay with the text
        const overlay = document.createElement('div');
        overlay.style.position = 'fixed';
        overlay.style.top = '0';
        overlay.style.left = '0';
        overlay.style.right = '0';
        overlay.style.bottom = '0';
        overlay.style.backgroundColor = 'rgba(0, 0, 0, 0.8)';
        overlay.style.zIndex = '9999';
        overlay.style.display = 'flex';
        overlay.style.alignItems = 'center';
        overlay.style.justifyContent = 'center';
        overlay.style.padding = '20px';
        
        const modal = document.createElement('div');
        modal.style.backgroundColor = 'white';
        modal.style.borderRadius = '8px';
        modal.style.padding = '20px';
        modal.style.maxWidth = '90%';
        modal.style.maxHeight = '80%';
        modal.style.overflow = 'auto';
        
        const title = document.createElement('h3');
        title.textContent = 'Copy Delivery Address';
        title.style.marginBottom = '15px';
        title.style.fontSize = '18px';
        title.style.fontWeight = 'bold';
        
        const textArea = document.createElement('textarea');
        textArea.value = deliveryText;
        textArea.style.width = '100%';
        textArea.style.minHeight = '200px';
        textArea.style.padding = '10px';
        textArea.style.border = '1px solid #ccc';
        textArea.style.borderRadius = '4px';
        textArea.style.fontSize = '14px';
        textArea.style.fontFamily = 'monospace';
        textArea.readOnly = true;
        textArea.onclick = () => textArea.select();
        
        const buttonContainer = document.createElement('div');
        buttonContainer.style.marginTop = '15px';
        buttonContainer.style.display = 'flex';
        buttonContainer.style.gap = '10px';
        buttonContainer.style.justifyContent = 'flex-end';
        
        const copyButton = document.createElement('button');
        copyButton.textContent = 'Copy Text';
        copyButton.style.padding = '10px 20px';
        copyButton.style.backgroundColor = '#10b981';
        copyButton.style.color = 'white';
        copyButton.style.border = 'none';
        copyButton.style.borderRadius = '4px';
        copyButton.style.cursor = 'pointer';
        copyButton.onclick = () => {
          textArea.select();
          textArea.setSelectionRange(0, 999999);
          try {
            document.execCommand('copy');
            copyButton.textContent = 'Copied!';
            copyButton.style.backgroundColor = '#059669';
            setTimeout(() => {
              document.body.removeChild(overlay);
              setSuccessMessage(`✅ Delivery info copied to clipboard for Order #${order.id}`);
              setTimeout(() => setSuccessMessage(null), 3000);
            }, 1000);
          } catch (e) {
            alert('Please manually select and copy the text above.');
          }
        };
        
        const closeButton = document.createElement('button');
        closeButton.textContent = 'Close';
        closeButton.style.padding = '10px 20px';
        closeButton.style.backgroundColor = '#6b7280';
        closeButton.style.color = 'white';
        closeButton.style.border = 'none';
        closeButton.style.borderRadius = '4px';
        closeButton.style.cursor = 'pointer';
        closeButton.onclick = () => {
          document.body.removeChild(overlay);
        };
        
        buttonContainer.appendChild(copyButton);
        buttonContainer.appendChild(closeButton);
        
        modal.appendChild(title);
        modal.appendChild(textArea);
        modal.appendChild(buttonContainer);
        overlay.appendChild(modal);
        overlay.onclick = (e) => {
          if (e.target === overlay) {
            document.body.removeChild(overlay);
          }
        };
        
        document.body.appendChild(overlay);
        textArea.focus();
        textArea.select();
        
        setError("Please use the popup to copy the delivery address");
        setTimeout(() => setError(null), 3000);
        return; // Exit early since we're showing a modal
      }
      
      // Success!
      if (copySuccess) {
        setSuccessMessage(`✅ Delivery info copied to clipboard for Order #${order.id}`);
        setTimeout(() => setSuccessMessage(null), 3000);
      }
    } catch (err) {
      console.error('Error in copyDeliveryInfo:', err);
      setError(`Failed to copy delivery info: ${err instanceof Error ? err.message : 'Unknown error'}`);
      setTimeout(() => setError(null), 5000);
    }
  };

  const bulkUpdatePendingOrders = async () => {
    if (!token || bulkUpdating) return;
    
    const confirmUpdate = window.confirm(
      "Are you sure you want to update all 'pending' orders to 'received'? This action cannot be undone."
    );
    
    if (!confirmUpdate) return;
    
    try {
      setBulkUpdating(true);
      setError(null);
      setSuccessMessage(null);
      
      const response = await fetch("/api/orders/bulk-update-status", {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from_status: "pending",
          to_status: "received",
          notify_customers: false,
        }),
      });
      
      const data = await response.json();
      
      if (response.ok) {
        setSuccessMessage(
          `✅ Successfully updated ${data.updated_count || 0} orders from 'pending' to 'received'`
        );
        setTimeout(() => setSuccessMessage(null), 5000);
        // Refresh orders
        await handleOrderStatusUpdated();
      } else {
        setError(data.error || "Failed to bulk update orders");
      }
    } catch (err) {
      setError("Network error - check your connection");
    } finally {
      setBulkUpdating(false);
    }
  };

  const formatCurrency = (amount: number | null | undefined) => {
    if (amount === null || amount === undefined || isNaN(amount)) {
      return "0 RWF";
    }
    return `${amount.toLocaleString()} RWF`;
  };

  // Get price from size (fallback when price is missing)
  const getPriceFromSize = (size: string | null | undefined): number => {
    if (!size) return 0;
    const sizeLower = size.toLowerCase();
    if (sizeLower.includes('medium')) return 6500;
    if (sizeLower.includes('large')) return 7500;
    if (sizeLower.includes('wrap')) return 7500;
    if (sizeLower.includes('small')) return 6500;
    return 0;
  };

  const calculateOrderSubtotal = (order: Order): number => {
    try {
      const items = typeof order.items === 'string' ? JSON.parse(order.items) : order.items;
      let subtotal = 0;

      if (Array.isArray(items) && items.length > 0) {
        for (const item of items) {
          let price = item.price || 0;
          if (price === 0) {
            price = getPriceFromSize(item.size || order.size);
          }
          const quantity = item.quantity || order.quantity || 1;
          subtotal += price * quantity;
          if (Array.isArray(item.addons)) {
            for (const addon of item.addons) subtotal += Number(addon?.price) || 0;
          }
        }
      } else if (order.size) {
        const orderPrice = getPriceFromSize(order.size);
        const orderQuantity = order.quantity || 1;
        subtotal += orderPrice * orderQuantity;
      }

      if (order.drinks) {
        const drinks = typeof order.drinks === 'string' ? JSON.parse(order.drinks) : order.drinks;
        if (Array.isArray(drinks) && drinks.length > 0) {
          for (const drink of drinks) {
            const drinkPrice = drink.price || 1500;
            const drinkQuantity = drink.quantity || 1;
            subtotal += drinkPrice * drinkQuantity;
          }
        }
      }

      return subtotal > 0 ? subtotal : 0;
    } catch (error) {
      console.error('Error calculating order subtotal:', error);
      return 0;
    }
  };

  // Calculate total from items if food_total is missing
  const calculateOrderTotal = (order: Order): number => {
    // If food_total exists and is valid, use it
    if (order.food_total !== null && order.food_total !== undefined && !isNaN(order.food_total) && order.food_total > 0) {
      return order.food_total;
    }

    // Otherwise, calculate from items
    try {
      const items = typeof order.items === 'string' ? JSON.parse(order.items) : order.items;
      if (Array.isArray(items) && items.length > 0) {
        let total = 0;
        for (const item of items) {
          // Use item price, or calculate from size, or use order-level size
          let price = item.price || 0;
          if (price === 0) {
            price = getPriceFromSize(item.size || order.size);
          }
          const quantity = item.quantity || order.quantity || 1;
          total += price * quantity;
        }
        
        // If no items had prices, try using order-level size
        if (total === 0 && order.size) {
          const orderPrice = getPriceFromSize(order.size);
          const orderQuantity = order.quantity || 1;
          total = orderPrice * orderQuantity;
        }
        
        // Also add drinks if any
        if (order.drinks) {
          const drinks = typeof order.drinks === 'string' ? JSON.parse(order.drinks) : order.drinks;
          if (Array.isArray(drinks) && drinks.length > 0) {
            for (const drink of drinks) {
              const drinkPrice = drink.price || 1500;
              const drinkQuantity = drink.quantity || 1;
              total += drinkPrice * drinkQuantity;
            }
          }
        }
        return total > 0 ? total : 0;
      } else if (order.size) {
        // No items array, but we have order-level size
        const orderPrice = getPriceFromSize(order.size);
        const orderQuantity = order.quantity || 1;
        return orderPrice * orderQuantity;
      }
    } catch (error) {
      console.error('Error calculating order total:', error);
    }

    return 0;
  };

  const getOrderPricingBreakdown = (order: Order) => {
    const payableTotal = calculateOrderTotal(order);
    const inferredSubtotal = calculateOrderSubtotal(order);
    const subtotal = inferredSubtotal > 0 ? inferredSubtotal : payableTotal;
    // What the saved total is short of the items. It is only called a discount when there is a reason
    // for it: a coupon amount on the order, or points used in the mobile app (the backend checks both).
    // Anything else, such as a drink missing from the total, is reported to staff as a problem.
    const shortfall = Math.max(subtotal - payableTotal, 0);
    const couponDiscount = Math.min(Math.max(Number(order.coupon_discount_amount) || 0, 0), shortfall);
    const rest = shortfall - couponDiscount;
    const pointsDiscount = order.order_source === "mobile_app" ? rest : 0;

    return {
      subtotal,
      payableTotal,
      couponDiscount,
      pointsDiscount,
      unexplainedGap: rest - pointsDiscount >= 1 ? rest - pointsDiscount : 0,
    };
  };

  const getVerifiedPricingBreakdown = (order: Order) => {
    const base = getOrderPricingBreakdown(order);
    const verifyState = couponVerifyByOrder[order.id];
    const appliedDiscount =
      verifyState?.status === "valid"
        ? // Only the part that is not already in the saved total, so a coupon is never taken off twice.
          Math.max(0, Number(verifyState.verifiedDiscount || 0) - base.couponDiscount)
        : 0;

    return {
      ...base,
      appliedDiscount,
      verifiedPayableTotal: Math.max(base.payableTotal - appliedDiscount, 0),
      hasVerifiedDiscount: appliedDiscount > 0,
    };
  };

  const getSpiceLevel = (level: string | null) => {
    if (!level) {
      return { color: "bg-gray-100 text-gray-800", icon: <Droplets className="h-3 w-3" />, label: "Not specified" };
    }
    switch (level.toLowerCase()) {
      case "mild":
        return { color: "bg-green-100 text-green-800", icon: <Droplets className="h-3 w-3" />, label: "Mild" };
      case "medium":
        return { color: "bg-yellow-100 text-yellow-800", icon: <Flame className="h-3 w-3" />, label: "Medium" };
      case "hot":
        return { color: "bg-red-100 text-red-800", icon: <Flame className="h-3 w-3" />, label: "Hot" };
      default:
        return { color: "bg-gray-100 text-gray-800", icon: <Droplets className="h-3 w-3" />, label: level };
    }
  };

  // Helper function to categorize ingredients
  const categorizeIngredients = (ingredients: string[] | null | undefined) => {
    const categories = {
      proteins: [] as string[],
      vegetables: [] as string[],
      sauces: [] as string[],
      bread: [] as string[],
      other: [] as string[]
    };

    if (!ingredients || !Array.isArray(ingredients)) {
      return categories;
    }

    ingredients.forEach(ingredient => {
      if (!ingredient || typeof ingredient !== 'string') {
        return;
      }
      
      const lower = ingredient.toLowerCase();
      
      // Proteins
      if (lower.includes('beef') || lower.includes('chicken') || lower.includes('pork') || 
          lower.includes('fish') || lower.includes('meat') || lower.includes('protein') || 
          lower.includes('cheese') || lower.includes('ham')) {
        categories.proteins.push(ingredient);
      } 
      // Vegetables
      else if (lower.includes('lettuce') || lower.includes('tomato') || lower.includes('onion') || 
               lower.includes('avocado') || lower.includes('cucumber') || lower.includes('carrot') || 
               lower.includes('vegetable') || lower.includes('veggie') || lower.includes('pepper') || 
               lower.includes('olive') || lower.includes('cabbage') || lower.includes('pickle') ||
               lower.includes('red-pepper') || lower.includes('green-pepper') || lower.includes('yellow-pepper') ||
               lower.includes('black-olive') || lower.includes('red-onion') || lower.includes('white-onion') ||
               lower.includes('green-onion') || lower.includes('tomatoes') || lower.includes('lettuce')) {
        categories.vegetables.push(ingredient);
      } 
      // Sauces
      else if (lower.includes('sauce') || lower.includes('mayo') || lower.includes('ketchup') || 
               lower.includes('mustard') || lower.includes('dressing') || lower.includes('kbl-magic')) {
        categories.sauces.push(ingredient);
      } 
      // Bread/Wrap
      else if (lower.includes('bread') || lower.includes('wrap') || lower.includes('bun') || 
               lower.includes('sandwich') || lower.includes('fresh-wrap') || lower.includes('large-sandwich')) {
        categories.bread.push(ingredient);
      } 
      // Other
      else {
        categories.other.push(ingredient);
      }
    });

    return categories;
  };

  // Helper function to get bread/wrap choice - returns clean size names
  // Valid product names that should be displayed
  const VALID_PRODUCT_NAMES = [
    'Large Sandwich',
    'Medium Sandwich',
    'Small Sandwich',
    'Fresh Wrap',
    'Regular Wrap',
    'Signature Wrap',
    'Shawarma Pro Max',
    'Shawarma'
  ];
  
  const getBreadChoice = (size: string | null | undefined, item?: any) => {
    // CRITICAL: The size field now contains the product display name (e.g., "Fresh Wrap", "Regular Wrap", "Large Sandwich")
    // We should validate and return it as-is, or map legacy sizes to display names
    
    let actualSize = size;
    
    // If size is N/A/null/empty, try to extract from item data
    if (!actualSize || typeof actualSize !== 'string' || actualSize.trim() === '' || actualSize === 'N/A' || actualSize === 'N/a') {
      // Try to extract from item if available
      if (item) {
        // Check if item has a valid size
        if (item.size && item.size !== 'N/A' && item.size.trim() !== '') {
          actualSize = item.size;
        }
      }
      
      // If still no size, return error message
      if (!actualSize || actualSize === 'N/A' || actualSize.trim() === '') {
        return '⚠️ Product Name Missing';
      }
    }
    
    const trimmedSize = actualSize.trim();
    const lower = trimmedSize.toLowerCase();
    
    // Check if it's already a valid product name
    for (const productName of VALID_PRODUCT_NAMES) {
      if (lower === productName.toLowerCase()) {
        return productName; // Return the exact valid product name
      }
    }
    
    // Map legacy size codes to product names
    if (lower === 'wrap' || lower === 'small_wrap' || lower === 'sm_wrap') {
      return 'Fresh Wrap'; // Default wrap is Fresh Wrap
    }
    if (lower === 'medium' || lower === 'med') {
      return 'Medium Sandwich';
    }
    if (lower === 'large' || lower === 'lg') {
      return 'Large Sandwich';
    }
    if (lower === 'shawarma_promax' || lower === 'shawarma_pro_max') {
      return 'Shawarma Pro Max';
    }
    
    // Try partial matching for valid product names
    if (lower.includes('fresh') && lower.includes('wrap')) {
      return 'Fresh Wrap';
    }
    if (lower.includes('regular') && lower.includes('wrap')) {
      return 'Regular Wrap';
    }
    if (lower.includes('signature') && lower.includes('wrap')) {
      return 'Signature Wrap';
    }
    if (lower.includes('large') && lower.includes('sandwich')) {
      return 'Large Sandwich';
    }
    if (lower.includes('medium') && lower.includes('sandwich')) {
      return 'Medium Sandwich';
    }
    if (lower.includes('small') && lower.includes('sandwich')) {
      return 'Small Sandwich';
    }
    if (lower.includes('shawarma') && lower.includes('pro') && lower.includes('max')) {
      return 'Shawarma Pro Max';
    }
    if (lower.includes('shawarma')) {
      return 'Shawarma';
    }
    
    // If none match, return the original value capitalized (might be a valid product name we don't know about)
    return trimmedSize.charAt(0).toUpperCase() + trimmedSize.slice(1);
  };
  
  // Parse coffee/drink order item: "Black Coffee (With Sugar (2 tsp))" or "Milk Coffee (No Sugar)"
  const parseCoffeeItem = (item: any): { isCoffee: boolean; type: string; sugarDisplay: string } => {
    const name = (item?.name || '').trim()
    const size = (item?.size || '').trim()
    const match = name.match(/^(.+?)\s*\((?:With Sugar \((\d+)\s*tsp\)|No Sugar)\)$/)
    if (match) {
      const type = match[1].trim()
      const sugarDisplay = match[2] ? `Sugar: ${match[2]} tsp` : 'Sugar: No'
      return { isCoffee: true, type, sugarDisplay }
    }
    if (size) {
      const tspMatch = size.match(/With Sugar \((\d+)\s*tsp\)/)
      if (tspMatch) {
        const type = name ? name.replace(/\s*\(With Sugar.*$/, '').trim() || 'Coffee' : 'Coffee'
        return { isCoffee: true, type, sugarDisplay: `Sugar: ${tspMatch[1]} tsp` }
      }
      if (size === 'No Sugar') {
        const type = name ? name.replace(/\s*\(No Sugar\).*$/, '').trim() || 'Coffee' : 'Coffee'
        return { isCoffee: true, type, sugarDisplay: 'Sugar: No' }
      }
    }
    return { isCoffee: false, type: '', sugarDisplay: '' }
  }

  // Format the product name for display with emoji
  const getSizeDisplayName = (productName: string) => {
    const lower = productName.toLowerCase();
    if (lower.includes('large') && lower.includes('sandwich')) return 'Large Sandwich 🥪';
    if (lower.includes('medium') && lower.includes('sandwich')) return 'Medium Sandwich 🥪';
    if (lower.includes('small') && lower.includes('sandwich')) return 'Small Sandwich 🥪';
    if (lower.includes('fresh') && lower.includes('wrap')) return 'Fresh Wrap 🌯';
    if (lower.includes('regular') && lower.includes('wrap')) return 'Regular Wrap 🌯';
    if (lower.includes('signature') && lower.includes('wrap')) return 'Signature Wrap 🌯';
    if (lower.includes('shawarma') && lower.includes('pro') && lower.includes('max')) return 'Shawarma Pro Max 🥙';
    if (lower.includes('shawarma')) return 'Shawarma 🥙';
    // If it's already a valid product name, just add emoji
    return productName; // Return as-is (will be formatted by getBreadChoice)
  };

  const openOrderModal = (order: Order) => {
    setSelectedOrderForModal(order);
    setIsOrderModalOpen(true);
  };

  const handleIncomingMessage = useCallback((message: IncomingMessage) => {
    announce(`New message from ${message.customerName}`, message.body.slice(0, 120), `message-${message.waId}`);
    setAlerts((prev) => [
      {
        id: `message-${message.waId}`, // one line per customer, showing the latest message
        kind: "message",
        title: `New message from ${message.customerName}`,
        detail: message.body,
        at: Date.now(),
        waId: message.waId,
        customerName: message.customerName,
      },
      ...prev.filter((alert) => alert.id !== `message-${message.waId}`),
    ]);
    // Reload the open chat and the Messages screen.
    window.dispatchEvent(new Event(MESSAGE_CHANGED_EVENT));
    // The message may contain the phone number we asked for, so the order must show it at once.
    if (!isPhoneNumber(message.waId)) void refreshOrders(true, true);
    // Open the chat, but never replace one that staff are already typing in.
    if (activeTab !== "messages") {
      setChatWidgetState((prev) =>
        prev?.open ? prev : { open: true, waId: message.waId, customerName: message.customerName }
      );
    }
  }, [announce, activeTab, refreshOrders]);

  const checkForIncomingMessages = useMessageWatcher({
    token,
    isActive: isAuthenticated,
    onMessage: handleIncomingMessage,
  });

  // Live events are throttled, never dropped: an event that arrives too soon after the
  // previous refresh is postponed to the end of the window, so the latest change always lands.
  const orderEventTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageEventTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleOrderChangedEvent = useCallback(() => {
    if (orderEventTimerRef.current) return; // a refresh is already scheduled
    const wait = Math.max(0, ORDER_EVENT_REFRESH_MIN_MS - (Date.now() - lastOrderEventRefreshRef.current));
    orderEventTimerRef.current = setTimeout(() => {
      orderEventTimerRef.current = null;
      lastOrderEventRefreshRef.current = Date.now();
      void refreshOrders(true, true);
    }, wait);
  }, [refreshOrders, ORDER_EVENT_REFRESH_MIN_MS]);

  const handleMessageChangedEvent = useCallback(() => {
    // Tell any open chat window / Messages screen to reload straight away.
    window.dispatchEvent(new Event(MESSAGE_CHANGED_EVENT));
    if (messageEventTimerRef.current) return;
    const wait = Math.max(0, MESSAGE_EVENT_REFRESH_MIN_MS - (Date.now() - lastMessageEventRefreshRef.current));
    messageEventTimerRef.current = setTimeout(() => {
      messageEventTimerRef.current = null;
      lastMessageEventRefreshRef.current = Date.now();
      void checkForIncomingMessages(true);
    }, wait);
  }, [checkForIncomingMessages, MESSAGE_EVENT_REFRESH_MIN_MS]);

  useEffect(() => () => {
    if (orderEventTimerRef.current) clearTimeout(orderEventTimerRef.current);
    if (messageEventTimerRef.current) clearTimeout(messageEventTimerRef.current);
  }, []);

  const { isConnected: isLiveEventsConnected } = useLiveEvents({
    token,
    isActive: isAuthenticated,
    onOrderChanged: handleOrderChangedEvent,
    onMessageChanged: handleMessageChangedEvent,
  });

  if (!isAuthenticated) {
    return (
      <div className="relative min-h-screen overflow-hidden bg-gradient-to-br from-[#f4faf5] via-[#f8fbf8] to-[#fbf8ef] px-4 py-8 sm:px-6">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -left-28 -top-24 h-80 w-80 rounded-full bg-emerald-200/20 blur-3xl" />
          <div className="absolute -bottom-32 -right-24 h-96 w-96 rounded-full bg-yellow-100/30 blur-3xl" />

          <Utensils className="absolute left-[7%] top-[40%] h-20 w-20 -rotate-45 text-emerald-200/50" strokeWidth={1.5} />
          <ShoppingBag className="absolute left-[11%] top-[72%] h-16 w-16 text-emerald-200/45" strokeWidth={1.5} />
          <Package className="absolute right-[11%] top-[23%] h-16 w-16 text-emerald-200/45" strokeWidth={1.5} />
          <Flame className="absolute right-[16%] top-[53%] h-12 w-12 text-emerald-200/45" strokeWidth={1.5} />

          <div className="absolute left-[4%] top-[8%] grid grid-cols-4 gap-2 opacity-35">
            {Array.from({ length: 16 }).map((_, index) => (
              <span key={`lt-${index}`} className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
            ))}
          </div>
          <div className="absolute right-[4%] top-[8%] grid grid-cols-4 gap-2 opacity-35">
            {Array.from({ length: 16 }).map((_, index) => (
              <span key={`rt-${index}`} className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
            ))}
          </div>
          <div className="absolute left-[4%] bottom-[10%] grid grid-cols-4 gap-2 opacity-30">
            {Array.from({ length: 16 }).map((_, index) => (
              <span key={`lb-${index}`} className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
            ))}
          </div>
          <div className="absolute right-[4%] bottom-[10%] grid grid-cols-4 gap-2 opacity-30">
            {Array.from({ length: 16 }).map((_, index) => (
              <span key={`rb-${index}`} className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
            ))}
          </div>
        </div>

        <div className="relative z-10 mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-[520px] flex-col items-center justify-center">
          <Card className="w-full rounded-[28px] border border-emerald-100/70 bg-white/95 shadow-[0_24px_70px_-28px_rgba(21,128,61,0.35)] backdrop-blur-sm">
            <CardHeader className="pb-3 pt-10 text-center">
              <div className="flex flex-col items-center gap-5">
                <div className="flex items-center justify-center gap-3">
                  <img src="/logo.png" alt="KBL Bites" className="h-16 w-16 object-contain" />
                  <div className="flex flex-col items-start">
                    <CardTitle className="text-3xl font-extrabold tracking-tight text-emerald-700">
                      KBL Bites
                    </CardTitle>
                    <p className="text-lg font-bold uppercase tracking-[0.16em] text-amber-600">Kitchen</p>
                  </div>
                </div>

                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50 shadow-inner">
                  <KeyRound className="h-9 w-9 text-emerald-600" />
                </div>

                <div className="space-y-1.5">
                  <h2 className="text-5xl font-extrabold tracking-tight text-slate-800">Welcome Back!</h2>
                  <p className="text-base text-slate-500">Sign in to manage orders.</p>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-5 px-10 pb-9 pt-3">
              {useApiKey ? (
                <div className="space-y-2.5">
                  <label htmlFor="api-key" className="text-lg font-semibold text-slate-700">API Key</label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-emerald-600" />
                    <Input
                      id="api-key"
                      type={showApiKey ? "text" : "password"}
                      placeholder="........................"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleLogin()}
                      className="h-14 rounded-2xl border-2 border-emerald-100 bg-white pl-12 pr-14 text-[17px] tracking-wide text-slate-700 placeholder:text-slate-400 focus-visible:border-emerald-400 focus-visible:ring-emerald-300/35"
                      disabled={loading}
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
                      aria-label={showApiKey ? "Hide API key" : "Show API key"}
                      disabled={loading}
                    >
                      {showApiKey ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <label className="block space-y-2.5 text-lg font-semibold text-slate-700">
                    <span>Username</span>
                    <Input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleLogin()}
                      autoCapitalize="none"
                      autoComplete="username"
                      spellCheck={false}
                      disabled={loading}
                      className="h-14 rounded-2xl border-2 border-emerald-100 bg-white px-4 text-[17px] text-slate-700 focus-visible:border-emerald-400 focus-visible:ring-emerald-300/35"
                    />
                  </label>
                  <label className="block space-y-2.5 text-lg font-semibold text-slate-700">
                    <span>Password</span>
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleLogin()}
                      autoComplete="current-password"
                      disabled={loading}
                      className="h-14 rounded-2xl border-2 border-emerald-100 bg-white px-4 text-[17px] text-slate-700 focus-visible:border-emerald-400 focus-visible:ring-emerald-300/35"
                    />
                  </label>
                </>
              )}

              <Button
                onClick={handleLogin}
                disabled={loading || (useApiKey ? !apiKey.trim() : !username.trim() || !password)}
                className="h-14 w-full rounded-2xl bg-gradient-to-r from-emerald-500 via-emerald-600 to-emerald-700 text-xl font-bold text-white shadow-[0_14px_25px_-16px_rgba(22,163,74,0.85)] transition-all hover:brightness-105 disabled:pointer-events-none disabled:opacity-60"
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="h-5 w-5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    Signing in...
                  </span>
                ) : (
                  <span className="flex items-center justify-center gap-2">
                    <Lock className="h-5 w-5" />
                    Sign In
                  </span>
                )}
              </Button>

              {loading && <p className="text-center text-sm text-slate-500">Verifying with server...</p>}

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                  <p className="text-center text-sm text-red-700">{error}</p>
                </div>
              )}

              {successMessage && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                  <p className="text-center text-sm font-medium text-emerald-700">{successMessage}</p>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setUseApiKey((current) => !current);
                  setError(null);
                }}
                className="mx-auto block min-h-[44px] text-sm font-semibold text-emerald-700 underline"
              >
                {useApiKey ? "Sign in with a username" : "Use the kitchen API key instead"}
              </button>

              <div className="grid grid-cols-3 gap-2 text-center text-[13px] text-slate-500">
                <div className="flex items-center justify-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span>Secure connection</span>
                </div>
                <div className="flex items-center justify-center gap-1.5">
                  <Lock className="h-4 w-4 text-emerald-600" />
                  <span>Encrypted</span>
                </div>
                <div className="flex items-center justify-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span>Trusted</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <p className="mt-10 text-sm text-slate-400">© 2024 KBL Bites Kitchen. All rights reserved.</p>
        </div>
      </div>
    );
  }

  const handleTabChange = (newTab: string) => {
    setActiveTab(newTab);
    window.scrollTo({ top: 0 });
    // Opening the Messages screen means the message alerts have been seen.
    if (newTab === "messages") setAlerts((prev) => prev.filter((alert) => alert.kind !== "message"));
  };

  const dismissAlert = (id: string) => {
    setAlerts((prev) => prev.filter((alert) => alert.id !== id));
    setRingingOrderIds((prev) => prev.filter((orderId) => `order-${orderId}` !== id));
  };

  const openAlert = (alert: KitchenAlert) => {
    dismissAlert(alert.id);
    setAlertsOpen(false);
    if (alert.kind === "message" && alert.waId) {
      setChatWidgetState({ open: true, waId: alert.waId, customerName: alert.customerName || "Customer" });
      return;
    }
    setActiveTab("orders");
    setOrderFilter("all");
    setTimeout(() => document.getElementById(`order-${alert.orderId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
  };

  // ---- Orders board helpers ----
  const STATUS_LABEL: Record<string, string> = {
    pending: "Waiting to accept",
    pending_location: "Waiting to accept",
    received: "New",
    acknowledged: "Confirmed",
    preparing: "Preparing",
    ready: "Ready",
    out_for_delivery: "Out for delivery",
  };
  const statusGroupOf = (status?: string): "new" | "preparing" | "ready" | "other" => {
    const s = (status || "").toLowerCase();
    if (["pending", "pending_location", "received", "acknowledged"].includes(s)) return "new";
    if (s === "preparing") return "preparing";
    if (s === "ready" || s === "out_for_delivery") return "ready";
    return "other";
  };
  // The single most likely next step for an order, shown as the big button on its card.
  const nextStepFor = (order: Order): { label: string; status: string; className: string } | null => {
    const s = (order.status || "").toLowerCase();
    if (s === "pending") return { label: "Accept order", status: "received", className: "bg-brand hover:bg-brand-dark" };
    // Orders from the website arrive without a location. "acknowledged" (not "received") keeps the server
    // listening for the address the customer sends next on WhatsApp.
    if (s === "pending_location") return { label: "Accept order", status: "acknowledged", className: "bg-brand hover:bg-brand-dark" };
    if (s === "received" || s === "acknowledged") return { label: "Start preparing", status: "preparing", className: "bg-brand hover:bg-brand-dark" };
    if (s === "preparing") return { label: "Mark ready", status: "ready", className: "bg-brand hover:bg-brand-dark" };
    if (s === "ready" || s === "out_for_delivery") return { label: isPickupOrder(order) ? "Mark picked up" : "Mark delivered", status: "delivered", className: "bg-brand hover:bg-brand-dark" };
    return null;
  };
  const minutesAgoLabel = (createdAt?: string) => {
    if (!createdAt) return "";
    const minutes = Math.max(0, Math.round((Date.now() - new Date(createdAt).getTime()) / 60000));
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    return `${hours} h ${minutes % 60} min ago`;
  };
  const BOARD_SECTIONS = [
    { key: "new" as const, title: "New", hint: "Accept and start", dot: "bg-orange-700" },
    { key: "preparing" as const, title: "Preparing", hint: "In the kitchen", dot: "bg-blue-700" },
    { key: "ready" as const, title: "Ready", hint: "Hand over or send with a rider", dot: "bg-green-700" },
    { key: "other" as const, title: "Other", hint: "Any other status", dot: "bg-gray-400" },
  ];
  const boardCounts = {
    all: orders.length,
    new: orders.filter((o) => statusGroupOf(o.status) === "new").length,
    preparing: orders.filter((o) => statusGroupOf(o.status) === "preparing").length,
    ready: orders.filter((o) => statusGroupOf(o.status) === "ready").length,
  };
  const waitingCount = orders.filter((o) => (o.status || "").toLowerCase() === "pending").length;
  const topButton =
    "inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[10px] border border-[#C9D3CB] bg-white px-4 text-[15px] font-semibold text-[#13201A] hover:bg-[#F0F5F0] disabled:opacity-60";
  const BOARD_FILTERS = [
    { key: "all" as const, label: "All" },
    { key: "new" as const, label: "New" },
    { key: "preparing" as const, label: "Preparing" },
    { key: "ready" as const, label: "Ready" },
  ];

  // ---- Side menu: every screen, grouped and labelled ----
  const OWNER_ONLY_PAGES = new Set([
    "announce", "feedback", "signups", "analytics", "products", "addons", "drinks", "coffee", "combos", "config", "accounts",
  ]);
  const NAV_GROUPS = [
    {
      title: "Kitchen — now",
      items: [
        { value: "orders", label: "Orders board", icon: LayoutGrid, badge: orders.length },
        { value: "messages", label: "Messages", icon: MessageSquare, badge: alerts.filter((alert) => alert.kind === "message").length },
      ],
    },
    {
      title: "Past orders & people",
      items: [
        { value: "completed", label: "Completed (calendar)", icon: CalendarDays, badge: 0 },
        { value: "history", label: "Delivery history", icon: Clock, badge: 0 },
        { value: "customers", label: "Customers", icon: Users, badge: 0 },
        { value: "signups", label: "New app users", icon: PartyPopper, badge: 0 },
        { value: "announce", label: "Send notification", icon: Megaphone, badge: 0 },
        { value: "feedback", label: "Customer feedback", icon: Star, badge: 0 },
        { value: "analytics", label: "Sales reports", icon: BarChart3, badge: 0 },
      ],
    },
    {
      title: "Menu",
      items: [
        { value: "products", label: "Menu items", icon: Utensils, badge: 0 },
        { value: "addons", label: "Add-ons & extras", icon: PlusCircle, badge: 0 },
        { value: "drinks", label: "Drinks", icon: CupSoda, badge: 0 },
        { value: "coffee", label: "Coffee", icon: Coffee, badge: 0 },
        { value: "combos", label: "Combo deals", icon: Package, badge: 0 },
      ],
    },
    {
      title: "Settings",
      items: [
        { value: "config", label: "Shop settings", icon: Settings, badge: 0 },
        { value: "accounts", label: "Staff accounts", icon: UserCog, badge: 0 },
      ],
    },
  ]
    .map((group) => ({ ...group, items: group.items.filter((item) => isOwner || !OWNER_ONLY_PAGES.has(item.value)) }))
    .filter((group) => group.items.length > 0);
  // Also covers an owner who becomes staff while such a page is open.
  const shownTab = !isOwner && OWNER_ONLY_PAGES.has(activeTab) ? "orders" : activeTab;

  // The dishes, add-ons and drinks of an order as short lines for its card.
  const cardItemsOf = (order: Order): CardItem[] => {
    const lines: CardItem[] = [];
    try {
      let rawItems: any[] = [];
      if (order.items) {
        const parsed = typeof order.items === 'string' ? JSON.parse(order.items) : order.items;
        rawItems = Array.isArray(parsed) ? parsed : [];
      }
      if (rawItems.length === 0) {
        const orderIngredients = Array.isArray(order.ingredients) ? order.ingredients : (order.ingredients ? [order.ingredients] : []);
        rawItems = [{
          size: order.size || '',
          quantity: order.quantity || 1,
          ingredients: orderIngredients,
          spice_level: order.spice_level || 'None',
          sauce: order.sauce || 'None',
          price: 0,
          product_id: null,
          preset_id: null
        }];
      }
      const isAddonItem = (it: any) => {
        if (it.type === 'addon') return true;
        const noMainShape = !(it.size && String(it.size).trim()) && (!it.ingredients || !Array.isArray(it.ingredients) || it.ingredients.length === 0);
        const hasName = it.name != null && String(it.name).trim() !== '';
        const noIds = it.product_id == null && it.preset_id == null;
        return hasName && noIds && noMainShape;
      };
      const rawMain = rawItems.filter((it: any) => !isAddonItem(it));
      const rawAddons = rawItems.filter((it: any) => isAddonItem(it));
      const shared = sharedChoices(order, rawMain);
      const mainItems = rawMain.map((item: any) => ({
        name: item.name || '',
        size: item.size || order.size || '',
        quantity: item.quantity || order.quantity || 1,
        ingredients: (item.ingredients && Array.isArray(item.ingredients) && item.ingredients.length > 0) ? item.ingredients : (Array.isArray(shared.ingredients) && shared.ingredients.length > 0 ? shared.ingredients : []),
        spice_level: (item.spice_level && item.spice_level !== 'None' && item.spice_level !== 'none' && item.spice_level !== '') ? item.spice_level : (shared.spice_level && shared.spice_level !== 'None' && shared.spice_level !== 'none' && shared.spice_level !== '' ? shared.spice_level : 'None'),
        sauce: (item.sauce && item.sauce !== 'None' && item.sauce !== 'none' && item.sauce !== '') ? item.sauce : (shared.sauce && shared.sauce !== 'None' && shared.sauce !== 'none' && shared.sauce !== '' ? shared.sauce : 'None'),
        price: item.price || 0,
        product_display_name: item.product_display_name ?? null,
        product_label: item.product_label ?? null,
      }));
      const addonByName = new Map<string, { name: string; quantity: number; price: number }>();
      for (const it of rawAddons) {
        const name = (it.name || 'Add-on').trim() || 'Add-on';
        const qty = typeof it.quantity === 'number' ? it.quantity : parseInt(String(it.quantity), 10) || 1;
        const price = typeof it.price === 'number' ? it.price : parseFloat(String(it.price)) || 0;
        const existing = addonByName.get(name);
        if (existing) {
          existing.quantity += qty;
          existing.price += price * qty;
        } else {
          addonByName.set(name, { name, quantity: qty, price: price * qty });
        }
      }
      for (const it of rawMain) {
        const addons = it.addons && Array.isArray(it.addons) ? it.addons : [];
        for (const a of addons) {
          const name = (a.name || 'Add-on').trim() || 'Add-on';
          const price = typeof a.price === 'number' ? a.price : parseFloat(String(a.price)) || 0;
          const existing = addonByName.get(name);
          if (existing) {
            existing.quantity += 1;
            existing.price += price;
          } else {
            addonByName.set(name, { name, quantity: 1, price });
          }
        }
      }
      const addonOnlyItems = Array.from(addonByName.values());
      mainItems.forEach((item: any) => {
        // Get ingredients - ensure it's always an array
        const itemIngredients: string[] = Array.isArray(item.ingredients) && item.ingredients.length > 0
          ? item.ingredients
          : (Array.isArray(shared.ingredients) && shared.ingredients.length > 0
              ? shared.ingredients
              : []);
        
        // Get product name - prefer item size, fallback to order size
        // CRITICAL: The size field now contains the product display name
        let rawSize = item.size || order.size;
        // If size is N/A, try multiple fallbacks
        if (!rawSize || rawSize === 'N/A' || rawSize.trim() === '') {
          // Try to get from item directly
          rawSize = item.size;
          // If still N/A, try order size
          if (!rawSize || rawSize === 'N/A') {
            rawSize = order.size;
          }
        }
        // Get the validated product name
        let productName = getBreadChoice(rawSize, item);
        
        // CRITICAL: Never show "Custom Item" - validate against known product names
        if (productName === '⚠️ Product Name Missing' || productName === 'Size Missing') {
          // Try to infer from other data, but use a valid product name
          // Check if we can infer from size patterns
          const sizeLower = (rawSize || '').toLowerCase();
          if (sizeLower.includes('wrap')) {
            productName = 'Fresh Wrap'; // Default wrap
          } else if (sizeLower.includes('large')) {
            productName = 'Large Sandwich';
          } else if (sizeLower.includes('medium')) {
            productName = 'Medium Sandwich';
          } else if (sizeLower.includes('small')) {
            productName = 'Small Sandwich';
          } else if (sizeLower.includes('shawarma')) {
            productName = 'Shawarma Pro Max';
          } else {
            // Last resort: show error but don't use "Custom Item"
            productName = '⚠️ Product Name Missing';
          }
        }
        
        // Format the product name for display with emoji
        const displaySize = getSizeDisplayName(productName);
        const coffeeParsed = parseCoffeeItem(item);
        // Prefer saved product_label (e.g. "Medium Sandwich", "Light Twister (Wrap)", "Ultimate Combo (Large Sandwich)")
        const sizeColumnLabel = item.product_label
          || (item.product_display_name ? `${item.name || displaySize} (${item.product_display_name})` : null);
        
        // Clean spice - remove any "Drinks:" contamination
        let itemSpice = (item.spice_level && item.spice_level !== 'None' && item.spice_level !== 'none' && item.spice_level !== '')
          ? item.spice_level
          : (shared.spice_level && shared.spice_level !== 'None' && shared.spice_level !== 'none' && shared.spice_level !== ''
              ? shared.spice_level
              : 'None');
        // Remove "Drinks:" text from spice
        itemSpice = itemSpice.split('Drinks:')[0].split('🥤')[0].trim();
        
        // Clean sauce - remove "Drinks:" and corrupted characters
        let itemSauce = (item.sauce && item.sauce !== 'None' && item.sauce !== 'none' && item.sauce !== '')
          ? item.sauce
          : (shared.sauce && shared.sauce !== 'None' && shared.sauce !== 'none' && shared.sauce !== ''
              ? shared.sauce
              : 'None');
        // CRITICAL: Remove price information contamination
        // Remove patterns like "Regular Wrap x1 - Price 6500 RWF each - Total 6500 RWF"
        itemSauce = itemSauce
          .replace(/\s*[A-Za-z\s]+Wrap\s*x\d+.*?Price.*?RWF.*?/gi, '')  // Remove wrap price info
          .replace(/\s*[A-Za-z\s]+Sandwich\s*x\d+.*?Price.*?RWF.*?/gi, '')  // Remove sandwich price info
          .replace(/\s*Price\s*[\d,]+\s*RWF.*?/gi, '')  // Remove "Price X RWF"
          .replace(/\s*Total\s*[\d,]+\s*RWF.*?/gi, '')  // Remove "Total X RWF"
          .replace(/\s*x\d+.*?/gi, '')  // Remove "x1", "x2", etc.
          .replace(/\s*Ingredients.*?$/gi, '')  // Remove "Ingredients" text
          .split('Drinks:')[0]  // Remove everything after "Drinks:"
          .split('🥤')[0]       // Remove everything after drinks emoji
          .split('Food Total:')[0]  // Remove "Food Total:"
          .split('Delivery:')[0]    // Remove "Delivery:"
          .replace(/\s*(Regular|Fresh|Signature)\s+Wrap\s*/gi, '')  // Remove product names
          .replace(/\s*(Large|Medium|Small)\s+Sandwich\s*/gi, '')  // Remove product names
          .replace(/\s*Shawarma\s*(Pro\s+Max)?\s*/gi, '')  // Remove product names
          .replace(/[^\w\s-]/g, '')  // Remove corrupted emoji characters but keep word chars, spaces, hyphens
          .replace(/\s+/g, ' ')      // Normalize whitespace
          .trim();
        // If sauce is empty after cleaning, set to 'None'
        if (!itemSauce || itemSauce === '') {
          itemSauce = 'None';
        }
        
        const quantity = item.quantity || order.quantity || 1;
        const coffee = parseCoffeeItem(item);
        if (coffee.isCoffee) {
          const cupSize = (item.size || order.size || '').trim();
          lines.push({ quantity, name: `${coffee.type || item.name || 'Coffee'}${cupSize ? ` (${cupSize})` : ''}`, details: coffee.sugarDisplay || '' });
          return;
        }
        lines.push({
          quantity,
          name: withoutRepeat(sizeColumnLabel || displaySize),
          parts: itemIngredients.map((ingredient) => ingredient.replace(/-/g, ' ').trim()).filter(Boolean),
          spice: itemSpice && itemSpice !== 'None' ? itemSpice : undefined,
          sauce: itemSauce !== 'None' ? itemSauce.replace(/-/g, ' ') : undefined,
        });
      });
      addonOnlyItems.forEach((addon) => lines.push({ quantity: addon.quantity, name: addon.name, details: 'Add-on' }));
    } catch (parseError) {
      // Older orders keep the dishes as plain text instead of a list.
      console.warn(`Order ${order.id}: items are not a list`, parseError);
      lines.push({ quantity: order.quantity || 1, name: String(order.items || order.size || 'See details'), details: (order.ingredients || []).join(', ') });
    }
    try {
      const drinks = typeof order.drinks === 'string' ? JSON.parse(order.drinks || '[]') : order.drinks;
      if (Array.isArray(drinks)) {
        (drinks as any[]).forEach((drink) =>
          lines.push({ quantity: drink.quantity || 1, name: (drink.name || 'Drink').replace(/^,\s*/, '').trim(), details: 'Drink' })
        );
      }
    } catch {
      lines.push({ quantity: 1, name: String(order.drinks), details: 'Drink' });
    }
    return lines;
  };

  const advanceOrder = async (order: Order, step: { status: string }) => {
    try {
      await updateOrderStatus(order.id, step.status);
      setSuccessMessage(null);
      // Delivered orders are closed for good on the server, so only earlier steps can be undone.
      setUndoStep(
        step.status === "delivered"
          ? null
          : { orderId: order.id, from: order.status, label: STATUS_LABEL[step.status] || step.status }
      );
      if (step.status === "delivered") setSuccessMessage(`Order #${order.id} is done`);
    } catch (stepError) {
      setError(`Order #${order.id} was not updated. ${stepError instanceof Error ? stepError.message : "Please try again."}`);
    }
  };

  const undoLastStep = async () => {
    if (!undoStep) return;
    const { orderId, from } = undoStep;
    setUndoStep(null);
    try {
      const response = await fetch(`/api/orders/${orderId}/status`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        // Correcting a slip must not send the customer another message.
        body: JSON.stringify({ status: from, notify_customer: false }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setSuccessMessage(`Order #${orderId} moved back to ${STATUS_LABEL[from.toLowerCase()] || from}`);
      await refreshOrders(true, true);
    } catch {
      setError(`Order #${orderId} could not be moved back. Use Change status on its card.`);
    }
  };

  const renderOrderCard = (order: Order) => {
    const pricing = getVerifiedPricingBreakdown(order);
    const verify = couponVerifyByOrder[order.id];
    const waitSeconds = Math.ceil(((verify?.cooldownUntil || 0) - Date.now()) / 1000);
    const step = nextStepFor(order);
    const status = (order.status || "").toLowerCase();
    const couponState: { state: string; tone: "neutral" | "good" | "bad" } =
      verify?.status === "loading"
        ? { state: "Checking…", tone: "neutral" }
        : verify?.status === "valid"
          ? { state: `✓ Valid${pricing.hasVerifiedDiscount ? `, −${formatCurrency(Math.round(pricing.appliedDiscount))}` : ""}`, tone: "good" }
          : verify?.status === "invalid"
            ? { state: `✗ ${verify.error || "Not valid"}`, tone: "bad" }
            : order.coupon_redeem_status === "success"
              ? { state: "✓ Used on this order", tone: "good" }
              : { state: "Not checked yet", tone: "neutral" };
    const discountNote = [
      pricing.couponDiscount > 0 || pricing.pointsDiscount > 0 ? formatCurrency(pricing.subtotal) : "",
      pricing.couponDiscount > 0 ? `− ${formatCurrency(pricing.couponDiscount)} coupon` : "",
      pricing.pointsDiscount > 0 ? `− ${formatCurrency(pricing.pointsDiscount)} app points` : "",
      pricing.hasVerifiedDiscount ? `− ${formatCurrency(Math.round(pricing.appliedDiscount))} coupon` : "",
    ].filter(Boolean).join(" ");

    return (
      <OrderCard
        key={order.id}
        order={order}
        items={cardItemsOf(order)}
        ago={minutesAgoLabel(order.created_at)}
        total={formatCurrency(pricing.hasVerifiedDiscount ? pricing.verifiedPayableTotal : pricing.payableTotal)}
        discountNote={discountNote}
        priceWarning={
          pricing.unexplainedGap > 0
            ? `Check the price: the items add up to ${formatCurrency(pricing.subtotal)}, ${formatCurrency(pricing.unexplainedGap)} more than the saved total. No discount is recorded.`
            : undefined
        }
        statusNote={["pending", "pending_location", "acknowledged", "out_for_delivery"].includes(status) ? STATUS_LABEL[status] : undefined}
        isNew={statusGroupOf(order.status) === "new"}
        step={step}
        busy={updatingOrders.has(order.id)}
        coupon={{
          ...couponState,
          buttonLabel: waitSeconds > 0 ? "Checked just now" : "Check coupon",
          disabled: verify?.status === "loading" || waitSeconds > 0,
          onCheck: () => void handleVerifyCouponLive(order),
        }}
        onStep={() => step && void advanceOrder(order, step)}
        onDetails={() => openOrderModal(order)}
        onChat={() => setChatWidgetState({ open: true, waId: order.wa_id, customerName: order.profile_name, orderId: order.id })}
        onMarkPaid={() => void markPaymentReceived(order.id)}
        onAskLocation={() => void requestLocation(order.id, order.wa_id)}
        onAskPhone={() => void askForPhone(order)}
        askedPhone={phoneRequests[order.id]}
        onCopyAddress={() => void copyDeliveryInfo(order)}
        changeStatus={
          <OrderStatusDialog
            orderId={order.id}
            currentStatus={order.status}
            customerName={order.profile_name}
            phoneNumber={order.wa_id}
            token={token}
            onStatusUpdated={handleOrderStatusUpdated}
          />
        }
      />
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F6F2] text-[#13201A]">
      <header className="z-40 flex flex-wrap items-center gap-3 border-b md:sticky md:top-0 border-[#DDE4DE] bg-white px-3 py-2.5 sm:px-5">
        <button
          type="button"
          onClick={() => setSidebarOpen((open) => !open)}
          aria-expanded={sidebarOpen}
          className={`${topButton} md:hidden`}
        >
          <Menu className="h-[18px] w-[18px]" aria-hidden="true" />
          Menu
        </button>
        <div className="mr-2 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-brand text-sm font-extrabold text-white" aria-hidden="true">KBL</div>
          <div>
            <div className="text-lg font-extrabold leading-tight text-brand">KBL Bites</div>
            <div className="text-xs font-semibold text-[#5B675F]">Kitchen dashboard</div>
          </div>
        </div>
        <span className="hidden items-center gap-2 whitespace-nowrap text-[15px] font-semibold lg:inline-flex">
          <MapPin className="h-[18px] w-[18px]" aria-hidden="true" />
          Branch: Main Branch
        </span>
        <LiveStatus isLive={isLiveEventsConnected && !ordersProblem} lastUpdate={lastFetch} />
        <button type="button" onClick={handleManualRefresh} disabled={isPolling} className={topButton} title="Load the latest orders now">
          <RefreshCw className={`h-[18px] w-[18px] ${isPolling ? "animate-spin" : ""}`} aria-hidden="true" />
          {refreshSuccess ? "Up to date" : "Refresh now"}
        </button>
        <div className="ml-auto flex items-center gap-3">
          <button
            type="button"
            onClick={() => setAlertsOpen((open) => !open)}
            aria-expanded={alertsOpen}
            className={topButton}
            title="New orders and messages"
          >
            <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
            Alerts
            <span className={`rounded-full px-2 py-0.5 text-[13px] font-semibold ${alerts.length > 0 ? "bg-orange-700 text-white" : "bg-gray-200 text-gray-700"}`}>
              {alerts.length}
            </span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger className={topButton} title="Account and sign out">
              <UserCircle2 className="h-[18px] w-[18px]" aria-hidden="true" />
              {user?.name || "Kitchen"}
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 rounded-xl p-2">
              {isOwner && (
                <DropdownMenuItem className="min-h-[48px] text-[15px] font-semibold" onSelect={() => handleTabChange("config")}>
                  Shop settings
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                className="min-h-[48px] text-[15px] font-semibold text-red-700 focus:text-red-700"
                onSelect={() => {
                  const ok = window.confirm(
                    "Sign out of the kitchen dashboard?\n\nNew orders won't ring on this device until someone signs in again."
                  );
                  if (ok) handleLogout();
                }}
              >
                Sign out…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Browsers keep a page silent until someone taps it; say so instead of failing quietly. */}
      {soundEnabled && !soundReady && (
        <button
          type="button"
          onClick={() => void notificationSystem.playTestSound()}
          className="flex min-h-[56px] w-full items-center justify-center gap-3 bg-orange-700 px-4 py-2 text-center text-base font-bold text-white hover:bg-orange-800"
        >
          <Bell className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
          This screen is silent until you tap it. Tap here so new orders ring.
        </button>
      )}
      {!soundEnabled && (
        <div className="flex flex-wrap items-center justify-center gap-3 bg-amber-100 px-4 py-2 text-sm font-semibold text-amber-900">
          Alert sound is switched off on this device.
          <button type="button" className={topButton} onClick={() => { notificationSystem.setSoundEnabled(true); void notificationSystem.playTestSound(); }}>
            Turn sound on
          </button>
        </div>
      )}
      {ordersProblem && (
        <div role="alert" className="bg-red-700 px-4 py-3 text-center text-sm font-bold text-white">
          {ordersProblem === "signin"
            ? "Your sign-in has expired, so new orders can't arrive. Sign out and sign in again."
            : "Can't reach the server. The board may be out of date. Trying again…"}
        </div>
      )}

      {/* Main area: labelled side menu + the selected screen */}
      <Tabs value={shownTab} onValueChange={handleTabChange} className="flex w-full flex-1 flex-col">
        <div className="flex flex-1 flex-col items-stretch md:flex-row">
          <nav
            aria-label="Main"
            className={`${sidebarOpen ? "flex" : "hidden"} w-full flex-shrink-0 flex-col gap-1 border-b border-[#DDE4DE] bg-white px-3 py-4 md:flex md:w-[230px] md:border-b-0 md:border-r lg:w-[260px]`}
          >
            {NAV_GROUPS.map((group) => (
              <div key={group.title} className="mb-2 flex flex-col gap-1 last:mb-0">
                <div className="px-3 pb-1 pt-2 text-xs font-bold uppercase tracking-wider text-[#5B675F]">{group.title}</div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = shownTab === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => {
                        handleTabChange(item.value);
                        setSidebarOpen(false);
                      }}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-[48px] w-full items-center gap-3 rounded-[10px] px-3 text-left text-[15px] font-semibold ${
                        active ? "bg-green-100 text-green-900 shadow-[inset_4px_0_0_#1B6545]" : "text-[#2B3A31] hover:bg-[#E6EFE7]"
                      }`}
                    >
                      <Icon className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                      <span className="flex-1">{item.label}</span>
                      {item.badge > 0 && (
                        <span className={`rounded-full px-2.5 py-1 text-[13px] font-semibold text-white ${item.value === "messages" ? "bg-blue-700" : "bg-orange-700"}`}>
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          <SignupCelebration />
          <ArrivalAlert
            orders={orders}
            soundEnabled={soundEnabled}
            volume={notificationSystem.volume}
            notify={notificationSystem.showBrowserNotification}
          />
          <main className="w-full min-w-0 flex-1 p-3 sm:p-5">
        {/* Orders Tab */}
        <TabsContent value="orders">
          {ordersLoading && orders.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-center">
              <div>
                <RefreshCw className="mx-auto mb-2 h-8 w-8 animate-spin text-green-700" />
                <p>Loading orders…</p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-[26px] font-extrabold leading-tight">Orders board</h1>
                <span className="text-[15px] text-[#5B675F]">
                  {orders.length} active · tap the big button to move an order to the next step
                </span>
                {waitingCount > 0 && (
                  <button type="button" onClick={bulkUpdatePendingOrders} disabled={bulkUpdating} className={`${topButton} ml-auto`}>
                    {bulkUpdating ? "Accepting…" : `Accept all new orders (${waitingCount})`}
                  </button>
                )}
              </div>

              {/* On a phone the columns are stacked, so let staff jump to one of them. */}
              <div className="flex flex-wrap gap-2 md:hidden">
                {BOARD_FILTERS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setOrderFilter(f.key)}
                    aria-pressed={orderFilter === f.key}
                    className={`${topButton} ${orderFilter === f.key ? "!border-brand !bg-brand !text-white" : ""}`}
                  >
                    {f.label} ({boardCounts[f.key]})
                  </button>
                ))}
              </div>

              <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr))]">
                {BOARD_SECTIONS.map((section) => {
                  const sectionOrders = visibleOrders.filter((o) => statusGroupOf(o.status) === section.key);
                  if (section.key === "other" && sectionOrders.length === 0) return null;
                  return (
                    <section
                      key={section.key}
                      aria-label={section.title}
                      className={`${orderFilter === "all" || orderFilter === section.key ? "flex" : "hidden md:flex"} min-w-0 flex-col gap-3 rounded-[14px] bg-[#EAEFE9] p-3`}
                    >
                      <div className="flex items-center gap-2.5 px-1 pt-1">
                        <span className={`h-3 w-3 flex-shrink-0 rounded-full ${section.dot}`} aria-hidden="true" />
                        <h2 className="text-lg font-extrabold">{section.title}</h2>
                        <span className="rounded-full bg-white px-2.5 py-1 text-[13px] font-semibold">{sectionOrders.length}</span>
                        <span className="ml-auto text-right text-[13px] text-[#4A5A50]">{section.hint}</span>
                      </div>
                      {sectionOrders.length === 0 && (
                        <div className="rounded-xl border-2 border-dashed border-[#C9D3CB] p-6 text-center text-sm text-[#5B675F]">No orders here</div>
                      )}
                      {sectionOrders.map((order) => renderOrderCard(order))}
                    </section>
                  );
                })}
              </div>

              <LoadMoreButton
                onClick={() => setVisibleOrderCount((current) => current + ORDERS_VISIBLE_PAGE_SIZE)}
                loading={false}
                hasMore={visibleOrderCount < orders.length}
                currentCount={visibleOrders.length}
                totalCount={orders.length}
              />
            </div>
          )}
        </TabsContent>

        {/* Customers Tab */}
        <TabsContent value="customers">
          {isOwner ? <CustomersTableView token={token} /> : <CustomersForStaff />}
        </TabsContent>

        {/* Messages Tab */}
        <TabsContent value="messages">
          <MessagesView token={token} canExport={isOwner} />
        </TabsContent>

        {/* Analytics Tab */}
        <TabsContent value="analytics">
          <OrdersChart token={token} />
        </TabsContent>

        {/* Products Management Tab */}
        <TabsContent value="products">
          <ProductsManagement token={token} />
        </TabsContent>

        {/* Addons Tab */}
        <TabsContent value="addons">
          <AddonsManagement token={token} />
        </TabsContent>

        {/* Drinks Tab */}
        <TabsContent value="drinks">
          <DrinksManagement token={token} />
        </TabsContent>

        <TabsContent value="coffee">
          <CoffeeManagement />
        </TabsContent>

        <TabsContent value="announce">
          <SendNotification />
        </TabsContent>

        <TabsContent value="feedback">
          <CustomerFeedback />
        </TabsContent>

        <TabsContent value="signups">
          <AppSignups />
        </TabsContent>

        <TabsContent value="accounts">
          <StaffAccounts myId={user?.id ?? null} onSignedOut={handleLogout} />
        </TabsContent>

        {/* Combos Tab */}
        <TabsContent value="combos">
          <CombosManagement token={token} />
        </TabsContent>

        {/* App Config Tab (source availability + site config) */}
        <TabsContent value="config">
          <section className="mb-5 max-w-xl rounded-[14px] border border-[#DDE4DE] bg-white p-4">
            <h2 className="mb-2 text-lg font-extrabold">Alerts &amp; sound on this device</h2>
            <AlertControls controls={notificationSystem} />
          </section>
          <AppConfigManagement />
        </TabsContent>

        {/* Completed Orders Tab */}
        <TabsContent value="completed">
          <CompletedOrdersCalendarView token={token} canExport={isOwner} />
        </TabsContent>

        {/* Order History Tab */}
        <TabsContent value="history">
          <DeliveredOrdersView token={token} />
        </TabsContent>
          </main>
        </div>
        </Tabs>

        {/* Order Detail Modal - Always use latest order data from orders array */}
        <OrderDetailModal
          order={selectedOrderForModal ? (orders.find(o => o.id === selectedOrderForModal.id) || selectedOrderForModal) : null}
          open={isOrderModalOpen}
          onOpenChange={(open) => {
            setIsOrderModalOpen(open)
            // When closing, update selectedOrder with latest data from orders array to preserve rider info
            if (!open && selectedOrderForModal) {
              const updatedOrder = orders.find(o => o.id === selectedOrderForModal.id)
              if (updatedOrder) {
                setSelectedOrderForModal(updatedOrder)
              }
            }
          }}
          formatCurrency={formatCurrency}
          calculateOrderTotal={calculateOrderTotal}
          getBreadChoice={getBreadChoice}
          getSizeDisplayName={getSizeDisplayName}
          getSpiceLevel={getSpiceLevel}
          parseCoffeeItem={parseCoffeeItem}
          onOpenChat={(waId, customerName, orderId) => {
            setChatWidgetState({ open: true, waId, customerName, orderId });
          }}
          onCopyAddress={copyDeliveryInfo}
          onUpdateOrder={updateOrderStatus}
          onOrderUpdated={handleOrderStatusUpdated}
          token={token}
        />
        
        {alertsOpen && (
          <AlertsPanel
            alerts={alerts}
            controls={notificationSystem}
            onClose={() => setAlertsOpen(false)}
            onOpen={openAlert}
            onDismiss={dismissAlert}
            onClearAll={() => {
              setAlerts([]);
              setRingingOrderIds([]);
            }}
          />
        )}

        {/* What just happened, with Undo after a status step */}
        {(error || successMessage || undoStep) && (
          <div role="status" className="fixed bottom-4 left-1/2 z-[55] flex w-[min(520px,calc(100%-24px))] -translate-x-1/2 items-center gap-3 rounded-xl bg-[#13201A] px-4 py-3 text-[15px] font-semibold text-white shadow-2xl">
            <span className="flex-1">
              {error || successMessage || `Order #${undoStep?.orderId} moved to ${undoStep?.label}`}
            </span>
            {!error && !successMessage && undoStep && (
              <button type="button" className={topButton} onClick={() => void undoLastStep()}>Undo</button>
            )}
            <button
              type="button"
              className="min-h-[44px] px-2 underline"
              onClick={() => { setError(null); setSuccessMessage(null); setUndoStep(null); }}
            >
              Close
            </button>
          </div>
        )}

        {/* New-order alarm: keeps ringing until someone acknowledges it */}
        {ringingOrderIds.length > 0 && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-orange-700/35 p-5">
            <div
              role="alertdialog"
              aria-modal="true"
              aria-label="New order"
              className="flex max-h-full w-full max-w-[400px] flex-col gap-2.5 overflow-y-auto rounded-[18px] border-4 border-orange-700 bg-white p-7 text-center"
            >
              <div className="text-3xl font-extrabold text-orange-700">
                {ringingOrderIds.length === 1 ? "New order!" : `${ringingOrderIds.length} new orders!`}
              </div>
              {ringingOrderIds.map((id) => {
                const order = orders.find((o) => o.id === id);
                return (
                  <div key={id}>
                    <div className="text-lg font-bold">#{id}{order ? ` · ${order.profile_name}` : ""}</div>
                    {order && (
                      <div className="text-[15px] text-[#4A5A50]">
                        {cardItemsOf(order).map((item) => `${item.quantity}× ${item.name}`).join(", ")} · {isPickupOrder(order) ? "Pickup" : "Delivery"}
                      </div>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                autoFocus
                onClick={acknowledgeNewOrders}
                className="mt-1 min-h-[60px] w-full rounded-xl bg-brand px-4 text-lg font-bold text-white hover:bg-brand-dark"
              >
                {ringingOrderIds.length === 1 ? "Got it — show the order" : "Got it — show the orders"}
              </button>
            </div>
          </div>
        )}

        {/* Floating Chat Widget - rendered at page level */}
        {(() => {
          if (chatWidgetState && token) {
            return (
              <ChatWidget
                customerName={chatWidgetState.customerName}
                phoneNumber={chatWidgetState.waId}
                orderId={chatWidgetState.orderId}
                token={token}
                trigger={(
                  <button
                    className="fixed bottom-4 right-4 z-50 inline-flex h-14 w-14 items-center justify-center rounded-full bg-brand text-white shadow-xl hover:bg-brand-dark transition-colors"
                    title={`Open chat with ${chatWidgetState.customerName}`}
                    aria-label={`Open chat with ${chatWidgetState.customerName}`}
                  >
                    <MessageSquare className="h-6 w-6" />
                  </button>
                )}
                open={chatWidgetState.open}
                onOpenChange={(open) => {
                  setChatWidgetState((prev) => {
                    if (!prev) return prev;
                    return { ...prev, open };
                  });
                }}
                onNewMessage={() => {
                  // The message watcher already rang and counted this message; only keep the chat open.
                  setChatWidgetState((prev) => {
                    if (!prev) return prev;
                    return { ...prev, open: true };
                  });
                }}
              />
            );
          }
          return null;
        })()}
      </div>
    );
  }
