"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger
} from "@/components/ui/tabs";
import {
  Menu,
  MapPin,
  Bell,
  Plus,
  UserCircle2,
  ClipboardList,
  Archive,
  Clock,
  User,
  Phone,
  CheckCircle,
  AlertCircle,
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
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Copy,
  ZoomIn,
  Truck,
  Settings,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Lock
} from "lucide-react";
import { MessagesView } from "../components/messages-view";
import { OrderStatusDialog } from "../components/order-status-dialog";
import { CustomersTableView } from "../components/customers-table-view";
import { DeliveredOrdersCalendarView as CompletedOrdersCalendarView } from "../components/delivered-orders-calendar-view";
import { DeliveredOrdersView } from "../components/delivered-orders-view";
import { OrdersChart } from "../components/orders-chart";
import { ProductsManagement } from "../components/products-management";
import { AppConfigManagement } from "../components/app-config-management";
import { AddonsManagement } from "../components/addons-management";
import { CombosManagement } from "../components/combos-management";
import { useNotifications } from "../hooks/use-notifications";
import { useRealTimeOrders, type Order } from "../hooks/use-real-time-orders";
import { NotificationCenter } from "../components/notification-center";
import { NotificationBadge } from "../components/notification-badge";
import { RealTimeIndicator } from "../components/real-time-indicator";
import { DeliveryMap, parseCoordinates } from "../components/delivery-map";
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
  const ORDERS_VISIBLE_PAGE_SIZE = 10;
  const NEW_ORDER_RING_REPEAT_MS = 4000;

  const [apiKey, setApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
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
  const [chatWidgetState, setChatWidgetState] = useState<{ open: boolean; waId: string; customerName: string; orderId?: number } | null>(null);
  const [visibleOrderCount, setVisibleOrderCount] = useState(ORDERS_VISIBLE_PAGE_SIZE);
  const [couponVerifyByOrder, setCouponVerifyByOrder] = useState<Record<number, CouponVerifyState>>({});
  // New orders that keep ringing until a staff member taps "Got it" or the order is started.
  const [ringingOrderIds, setRingingOrderIds] = useState<number[]>([]);
  const lastSeenInboundByCustomerRef = useRef<Record<string, string>>({});
  const hasInitializedMessageWatcherRef = useRef(false);
  const lastOrderEventRefreshRef = useRef(0);
  const lastMessageEventRefreshRef = useRef(0);
  const ORDER_EVENT_REFRESH_MIN_MS = 2000;
  const MESSAGE_EVENT_REFRESH_MIN_MS = 2000;

  const [audio] = useState(() => {
    if (typeof window !== 'undefined' && typeof Audio !== 'undefined') {
      try {
        const audioElement = new Audio("/sounds/simple-notification.mp3");
        audioElement.preload = "auto";
        audioElement.addEventListener("error", (e) => {
          console.warn("Audio loading error:", e);
        });
        return audioElement;
      } catch (error) {
        console.warn("Failed to create audio element:", error);
      }
    }
    
    return {
      currentTime: 0,
      readyState: 0,
      play: () => Promise.resolve(),
      load: () => {},
      addEventListener: () => {},
      removeEventListener: () => {}
    } as any;
  });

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
  const { triggerNewOrderNotification, triggerNewMessageNotification, markAllAsRead } = notificationSystem;

  // Real-time orders hook
  const { orders, loading: ordersLoading, lastFetch, isPolling, refreshOrders } = useRealTimeOrders({
    token,
    // Watch for new orders on every tab, not only while the Orders tab is open.
    isActive: isAuthenticated,
    onNewOrder: useCallback((order: Order) => {
      triggerNewOrderNotification(1);
      setRingingOrderIds((prev) => (prev.includes(order.id) ? prev : [...prev, order.id]));
    }, [triggerNewOrderNotification]),
    onOrderUpdate: useCallback(() => {}, [])
  });

  // Stop ringing for orders someone has already started (or that left the board).
  useEffect(() => {
    setRingingOrderIds((prev) => {
      const next = prev.filter((id) => {
        const order = orders.find((o) => o.id === id);
        const status = (order?.status || "").toLowerCase();
        return !!order && (status === "pending" || status === "received");
      });
      return next.length === prev.length ? prev : next;
    });
  }, [orders]);

  // Repeat the new-order sound every few seconds until it is acknowledged,
  // so a busy kitchen can't miss a single short beep.
  const { playNotificationSound } = notificationSystem;
  useEffect(() => {
    if (ringingOrderIds.length === 0) return;
    const interval = setInterval(() => playNotificationSound(), NEW_ORDER_RING_REPEAT_MS);
    return () => clearInterval(interval);
  }, [ringingOrderIds.length, playNotificationSound]);

  const acknowledgeNewOrders = useCallback(() => {
    setRingingOrderIds([]);
    setActiveTab("orders");
    notificationSystem.markOrdersAsRead();
  }, [notificationSystem]);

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

  // Refresh orders after status update (with debouncing)
  const handleOrderStatusUpdated = useCallback(async (forceRefresh = false) => {
    // Force refresh if requested (e.g., when rider is assigned), otherwise use debouncing
    const now = Date.now()
    const lastFetchTime = lastFetch ? lastFetch.getTime() : 0
    if (forceRefresh || now - lastFetchTime > 5000) {
      await refreshOrders(forceRefresh)
    }
  }, [refreshOrders, lastFetch])
  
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
    setApiKey("");
    setUpdatingOrders(new Set());
    setExpandedOrders(new Set());
    setShowMultipleItems(new Set());
    markAllAsRead();
  }, [markAllAsRead]);

  const handleManualRefresh = async () => {
    setRefreshSuccess(false);
    await refreshOrders();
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
      setError("Network error - check your connection and API URL");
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

  const copyDeliveryInfo = async (order: Order) => {
    try {
      // Get current date in DD/MM/YYYY format
      const now = new Date();
      const day = String(now.getDate()).padStart(2, '0');
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const year = now.getFullYear();
      const dateStr = `${day}/${month}/${year}`;

      // Format customer phone number
      const customerPhone = order.wa_id.startsWith('+') 
        ? order.wa_id 
        : `+${order.wa_id}`;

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
Location: 2 KG 182 ST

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
    const loyaltyDiscount = Math.max(subtotal - payableTotal, 0);

    return {
      subtotal,
      loyaltyDiscount,
      payableTotal,
      hasLoyaltyDiscount: loyaltyDiscount > 0,
    };
  };

  const getVerifiedPricingBreakdown = (order: Order) => {
    const base = getOrderPricingBreakdown(order);
    const verifyState = couponVerifyByOrder[order.id];
    const appliedDiscount =
      verifyState?.status === "valid"
        ? Math.max(0, Number(verifyState.verifiedDiscount || 0))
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

  const toggleMultipleItems = (orderId: number, event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setShowMultipleItems(prev => {
      const newSet = new Set(prev);
      if (newSet.has(orderId)) {
        newSet.delete(orderId);
      } else {
        newSet.add(orderId);
      }
      return newSet;
    });
  };

  const openOrderModal = (order: Order) => {
    setSelectedOrderForModal(order);
    setIsOrderModalOpen(true);
  };

  const checkForIncomingMessages = useCallback(async () => {
    if (!token || !isAuthenticated) return;
    if (typeof document !== "undefined" && document.hidden) return;

    try {
      const response = await fetch("/api/messages?limit=10", {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });
      if (!response.ok) return;

      const data = await response.json();
      const messages = Array.isArray(data?.messages) ? data.messages : [];
      const inboundMessages = messages.filter((message: any) => {
        if (!message?.direction || message.direction !== "inbound") return false;
        if (!message?.wa_id) return false;
        if (message?.is_order) return false;
        if (typeof message.body === "string" && message.body.trim().startsWith("🥪 New order from KBL Bites")) return false;
        if (message.wa_id === "250792519179") {
          const lastSeen = lastSeenInboundByCustomerRef.current["250792519179"];
          const messageKey = `250792519179-${message.created_at}-${message.body}`;
          if (lastSeen === messageKey) return false;
          if (typeof message.body === "string" && (message.body.includes("order") || message.body.includes("add-ons"))) return false;
        }
        return true;
      });

      if (inboundMessages.length === 0) return;

      inboundMessages.sort((a: any, b: any) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime());

      // Prime the watcher on first run so old messages do not create popup noise.
      if (!hasInitializedMessageWatcherRef.current) {
        for (const inbound of inboundMessages) {
          const customerKey = inbound.wa_id;
          const messageKey = `${inbound.wa_id}-${inbound.created_at}-${inbound.body}`;
          lastSeenInboundByCustomerRef.current[customerKey] = messageKey;
        }
        hasInitializedMessageWatcherRef.current = true;
        return;
      }

      const customersToNotify: { wa_id: string; profile_name: string; messageKey: string }[] = [];
      for (const inbound of inboundMessages) {
        const customerKey = inbound.wa_id;
        const messageKey = `${inbound.wa_id}-${inbound.created_at}-${inbound.body}`;
        if (lastSeenInboundByCustomerRef.current[customerKey] === messageKey) continue;

        // Record the latest seen message immediately to prevent repeated popups.
        lastSeenInboundByCustomerRef.current[customerKey] = messageKey;
        customersToNotify.push({ wa_id: customerKey, profile_name: inbound.profile_name || "Customer", messageKey });
      }

      if (customersToNotify.length > 0 && activeTab !== "messages") {
        const notify = customersToNotify[customersToNotify.length - 1];
        triggerNewMessageNotification(1);
        setChatWidgetState((prev) => ({
          open: true,
          waId: notify.wa_id,
          customerName: notify.profile_name || prev?.customerName || "Customer",
          orderId: prev?.waId === notify.wa_id ? prev.orderId : undefined,
        }));
      }
    } catch {
      console.log("Incoming message watcher skipped due to network error");
    }
  }, [token, isAuthenticated, activeTab, triggerNewMessageNotification]);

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
      void checkForIncomingMessages();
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

  useEffect(() => {
    if (!token || !isAuthenticated) return;

    checkForIncomingMessages();

    // Keep fallback polling, but back off when SSE live-events is healthy.
    const intervalMs = isLiveEventsConnected ? 30000 : 10000;
    const interval = setInterval(checkForIncomingMessages, intervalMs);
    return () => {
      clearInterval(interval);
    };
  }, [token, isAuthenticated, isLiveEventsConnected, checkForIncomingMessages]);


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
                  <p className="text-base text-slate-500">Sign in with your API key to manage orders securely.</p>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-5 px-10 pb-9 pt-3">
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

              <Button
                onClick={handleLogin}
                disabled={loading || !apiKey.trim()}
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

              <div className="flex items-center gap-4 pt-1">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-sm text-slate-400">or</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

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
    
    if (newTab === "orders") {
      notificationSystem.markOrdersAsRead();
    } else if (newTab === "messages") {
      notificationSystem.markMessagesAsRead();
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f7fb] p-2 sm:p-3 md:p-4">
      {/* Header */}
      <div className="mb-3 sm:mb-4 md:mb-5">
        <div className="rounded-2xl border border-gray-200 bg-white px-3 sm:px-5 py-3 sm:py-4 shadow-sm">
          <div className="flex items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-3 sm:gap-5 min-w-0">
              <button className="h-9 w-9 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 inline-flex items-center justify-center">
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <img
                  src="/logo.png"
                  alt="KBL Bites Logo"
                  className="w-8 h-8 sm:w-10 sm:h-10 object-contain"
                />
                <div className="min-w-0">
                  <h1 className="text-xl sm:text-2xl font-extrabold text-green-600 leading-tight truncate">KBL Bites</h1>
                  <p className="text-[10px] sm:text-xs text-gray-500 font-semibold tracking-wide uppercase truncate">QUICK • FRESH • SATISFYING</p>
                </div>
              </div>
            </div>

            <div className="hidden md:flex items-center gap-3 lg:gap-5">
              <button className="h-10 px-4 rounded-xl border border-gray-200 bg-white inline-flex items-center gap-2 text-sm font-semibold text-gray-700">
                <MapPin className="h-4 w-4 text-gray-500" />
                <span>Main Branch</span>
                <ChevronDown className="h-4 w-4 text-gray-500" />
              </button>
              <div className="h-10 px-4 rounded-xl bg-green-50 text-green-700 inline-flex items-center gap-2 text-sm font-semibold border border-green-100">
                <span className="h-2.5 w-2.5 rounded-full bg-green-500" />
                <span>Online</span>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <button className="relative h-10 w-10 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 inline-flex items-center justify-center">
                <Bell className="h-5 w-5" />
                <span className="absolute -top-1 -right-1 h-5 min-w-[20px] rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center px-1">{notificationSystem.notifications.newOrders + notificationSystem.notifications.newMessages}</span>
              </button>
              <button className="hidden sm:inline-flex h-10 px-4 rounded-xl bg-green-600 text-white font-semibold items-center gap-2 hover:bg-green-700">
                <Plus className="h-4 w-4" />
                <span>New Order</span>
              </button>
              <button
                onClick={() => {
                  const ok = window.confirm(
                    "Sign out of the kitchen dashboard?\n\nNew orders won't ring on this device until someone signs in again with the API key."
                  );
                  if (ok) handleLogout();
                }}
                className="h-10 w-10 sm:w-auto sm:px-3 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 inline-flex items-center justify-center gap-2"
                title="Sign out of the kitchen dashboard"
                aria-label="Sign out"
              >
                <UserCircle2 className="h-5 w-5" />
                <span className="hidden sm:inline text-sm font-semibold">Sign out</span>
              </button>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 text-xs sm:text-sm text-gray-500">
            <span>{orders.length} active orders</span>
            <div className="flex items-center gap-2">
              <RealTimeIndicator isConnected={isLiveEventsConnected || isPolling} lastUpdate={lastFetch || new Date()} isPolling={isPolling} />
              <Button
                onClick={handleManualRefresh}
                variant="outline"
                size="sm"
                className="h-8 border-green-200 text-green-700 hover:bg-green-50"
                disabled={isPolling}
              >
                <RefreshCw className={`h-3.5 w-3.5 mr-1 ${isPolling ? 'animate-spin' : ''}`} />
                {refreshSuccess ? 'Refreshed' : 'Refresh'}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <div className="overflow-x-auto scrollbar-hide mb-2 sm:mb-3 md:mb-4 lg:mb-6">
          <TabsList className="flex w-full gap-1 sm:gap-2 md:gap-3 min-w-max h-12 sm:h-14 rounded-xl border border-gray-200 bg-white px-2 shadow-sm">
            <TabsTrigger value="orders" className="flex items-center gap-1 sm:gap-2 relative text-xs sm:text-sm px-3 sm:px-4 py-3 sm:py-4 touch-manipulation flex-shrink-0 h-full">
              <Utensils className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
              <span className="hidden xs:inline truncate">Active Orders</span>
            <NotificationBadge count={notificationSystem.notifications.newOrders} />
          </TabsTrigger>
            <TabsTrigger value="customers" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-3 sm:px-4 py-3 sm:py-4 touch-manipulation flex-shrink-0 h-full">
              <Users className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
              <span className="hidden xs:inline truncate">Customers</span>
          </TabsTrigger>
            <TabsTrigger value="messages" className="flex items-center gap-1 sm:gap-2 relative text-xs sm:text-sm px-3 sm:px-4 py-3 sm:py-4 touch-manipulation flex-shrink-0 h-full">
              <MessageSquare className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
              <span className="hidden xs:inline truncate">Messages</span>
            <NotificationBadge count={notificationSystem.notifications.newMessages} />
          </TabsTrigger>
            <TabsTrigger value="analytics" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-3 sm:px-4 py-3 sm:py-4 touch-manipulation flex-shrink-0 h-full">
              <BarChart3 className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
              <span className="hidden xs:inline truncate">Reports</span>
          </TabsTrigger>
            <TabsTrigger value="products" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-3 sm:px-4 py-3 sm:py-4 touch-manipulation flex-shrink-0 h-full">
              <ClipboardList className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
              <span className="hidden xs:inline truncate">Menu</span>
          </TabsTrigger>
            <TabsTrigger value="completed" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-3 sm:px-4 py-3 sm:py-4 touch-manipulation flex-shrink-0 h-full">
              <Archive className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
              <span className="hidden xs:inline truncate">Inventory</span>
          </TabsTrigger>
            <TabsTrigger value="history" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-3 sm:px-4 py-3 sm:py-4 touch-manipulation flex-shrink-0 h-full">
              <Clock className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
              <span className="hidden xs:inline truncate">History</span>
          </TabsTrigger>
            <TabsTrigger value="addons" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-3 sm:px-4 py-3 sm:py-4 touch-manipulation flex-shrink-0 h-full">
              <Truck className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
              <span className="hidden xs:inline truncate">Deliveries</span>
          </TabsTrigger>
            <TabsTrigger value="combos" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-3 sm:px-4 py-3 sm:py-4 touch-manipulation flex-shrink-0 h-full">
              <Package className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
              <span className="hidden xs:inline truncate">Combos</span>
          </TabsTrigger>
            <TabsTrigger value="config" className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm px-3 sm:px-4 py-3 sm:py-4 touch-manipulation flex-shrink-0 h-full">
              <Settings className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
              <span className="hidden xs:inline truncate">Settings</span>
          </TabsTrigger>
        </TabsList>
        </div>

        {/* Orders Tab */}
        <TabsContent value="orders">
          {ordersLoading ? (
            <div className="flex items-center justify-center h-64">
              <div className="text-center">
                <RefreshCw className="h-8 w-8 animate-spin mx-auto mb-2 text-orange-500" />
                <p className="text-gray-600">Loading orders...</p>
              </div>
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm p-10 sm:p-14 text-center">
              <div className="mx-auto mb-5 h-24 w-24 rounded-2xl bg-green-50 border border-green-100 flex items-center justify-center">
                <ClipboardList className="h-12 w-12 text-green-500" />
              </div>
              <h3 className="text-3xl font-bold text-gray-900 mb-2">No active orders</h3>
              <p className="text-gray-500 mb-7">New orders from customers will appear here automatically.</p>
              <Button
                variant="outline"
                className="border-green-300 text-green-700 hover:bg-green-50"
                onClick={() => setActiveTab("history")}
              >
                <Clock className="h-4 w-4 mr-2" />
                View Order History
              </Button>
            </div>
          ) : (
            <div className="relative">
              {/* Bulk Update Button for Pending Orders */}
              {orders.some(order => order.status.toLowerCase() === "pending") && (
                <div className="flex items-center justify-center mb-3 sm:mb-4">
                  <Button
                    onClick={bulkUpdatePendingOrders}
                    disabled={bulkUpdating}
                    className="bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white shadow-lg hover:shadow-xl transition-all duration-300 transform hover:scale-105 active:scale-95 disabled:scale-100 disabled:opacity-50 flex items-center gap-2 px-4 py-2 text-sm sm:text-base"
                  >
                    {bulkUpdating ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span>Updating...</span>
                      </>
                    ) : (
                      <>
                        <span>🔄</span>
                        <span>Update All Pending Orders to Received</span>
                      </>
                    )}
                  </Button>
                </div>
              )}
              
              {/* Success/Error Messages */}
              {successMessage && (
                <div className="mb-3 sm:mb-4 p-3 bg-green-50 border border-green-200 rounded-lg text-center">
                  <p className="text-green-700 text-sm font-medium">{successMessage}</p>
                </div>
              )}
              {error && (
                <div className="mb-3 sm:mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-center">
                  <p className="text-red-700 text-sm font-medium">{error}</p>
                </div>
              )}
              
              {/* Orders Count */}
              <div className="flex items-center justify-center mb-2 sm:mb-3 md:mb-4">
                <div className="text-xs sm:text-sm text-gray-600 text-center px-3 py-2 bg-white/80 backdrop-blur-sm rounded-lg shadow-sm flex items-center gap-2">
                  <span>{Math.min(visibleOrders.length, orders.length)} of {orders.length} active orders</span>
                  {isPolling && (
                    <RefreshCw className="h-3 w-3 animate-spin text-green-500" />
                  )}
                </div>
              </div>

              {/* Responsive Grid Display */}
              <div className="grid grid-cols-1 sm:grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-2 2xl:grid-cols-3 gap-4 sm:gap-6 md:gap-8">
                {visibleOrders.map((order, index) => {
                  const spiceLevel = getSpiceLevel(order.spice_level);
                  const animationDelay = index * 0.1; // Stagger the animations

                  return (
                    <Card
                      key={order.id}
                      className="w-full max-w-lg sm:max-w-xl md:max-w-2xl lg:max-w-none shadow-xl border-2 border-gray-200 bg-gradient-to-br from-white to-gray-50 relative rounded-xl overflow-hidden touch-manipulation"
                    >
                      {/* Zoom Button - Top Left */}
                      <button
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openOrderModal(order);
                        }}
                        className="absolute top-2 left-2 sm:top-3 sm:left-3 h-8 w-8 sm:h-9 sm:w-9 p-0 rounded-lg bg-gradient-to-br from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white flex items-center justify-center transition-all duration-200 touch-manipulation shadow-lg hover:shadow-xl active:scale-95 z-10 cursor-pointer"
                        title="View full order details (Click to zoom)"
                      >
                        <ZoomIn className="h-4 w-4 sm:h-4 sm:w-4" />
                      </button>
                      
                      {/* Quick "mark delivered" - Top Right. This completes the order, so it asks first. */}
                      <button
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const ok = window.confirm(
                            `Mark order #${order.id} as delivered?\n\nIt will leave the active orders board.`
                          );
                          if (ok) closeOrder(order.id);
                        }}
                        disabled={updatingOrders.has(order.id)}
                        className="absolute top-2 right-2 sm:top-3 sm:right-3 h-8 w-8 sm:h-9 sm:w-9 p-0 rounded-md hover:bg-green-100 hover:text-green-700 flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 touch-manipulation bg-white shadow-md border-2 border-green-200 text-green-700 z-10"
                        title={`Mark order #${order.id} as delivered`}
                        aria-label={`Mark order #${order.id} as delivered`}
                      >
                        {updatingOrders.has(order.id) ? (
                          <span className="animate-spin text-green-700 text-sm">⏳</span>
                        ) : (
                          <CheckCircle className="h-4 w-4 sm:h-5 sm:w-5" />
                        )}
                      </button>

                      <CardHeader className="pb-6 sm:pb-7 md:pb-8 pl-20 sm:pl-24 md:pl-28 pr-20 sm:pr-24 md:pr-28 bg-gradient-to-r from-gray-50 to-white border-b-2 border-gray-200 p-6 sm:p-7 md:p-8">
                        <div className="flex flex-col gap-3 sm:gap-4 mb-4 sm:mb-5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3 sm:gap-4">
                              <div className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 bg-gradient-to-br from-green-400 to-green-600 rounded-full flex items-center justify-center shadow-lg flex-shrink-0">
                                <span className="text-base sm:text-lg md:text-xl font-bold text-white">#{order.id}</span>
                            </div>
                              <div className="min-w-0 flex-1">
                                <CardTitle className="text-lg sm:text-xl md:text-2xl font-bold text-gray-900 truncate">Order #{order.id}</CardTitle>
                            </div>
                          </div>
                          
                          <div className="text-right">
                              {(() => {
                                const pricing = getVerifiedPricingBreakdown(order);
                                return (
                                  <>
                              <div className="text-lg sm:text-xl md:text-2xl font-bold text-green-600">
                              {formatCurrency(pricing.hasVerifiedDiscount ? pricing.verifiedPayableTotal : pricing.payableTotal)}
                            </div>
                              <div className="text-xs sm:text-sm text-gray-500">Payable Total</div>
                              {pricing.hasLoyaltyDiscount && !order.coupon_code && (
                                <div className="mt-2 rounded-md border border-green-200 bg-green-50 px-2 py-1.5 text-right">
                                  <div className="text-xs text-gray-700">Subtotal: {formatCurrency(pricing.subtotal)}</div>
                                  <div className="text-xs font-semibold text-red-600">Loyalty Discount: -{formatCurrency(pricing.loyaltyDiscount)}</div>
                                  <div className="text-xs font-semibold text-green-700">
                                    Payable: {formatCurrency(pricing.hasVerifiedDiscount ? pricing.verifiedPayableTotal : pricing.payableTotal)}
                                  </div>
                                  {pricing.hasVerifiedDiscount && (
                                    <div className="text-xs font-semibold text-emerald-700">
                                      Applied Amount: -{formatCurrency(pricing.appliedDiscount)}
                                    </div>
                                  )}
                                </div>
                              )}
                                  </>
                                )
                              })()}
                              {/* Payment Status Badge - Always Show */}
                              <div className="mt-3 flex flex-col items-end gap-2">
                                {(() => {
                                  const paymentStatus = order.payment_status?.toLowerCase() || 'pending';
                                  const hasPaymentReceived = order.payment_received_at !== null && order.payment_received_at !== undefined;
                                  const isPaid = paymentStatus === 'paid' || paymentStatus === 'received' || hasPaymentReceived;
                                  
                                  return isPaid ? (
                                    <Badge className="bg-gradient-to-r from-green-500 to-green-600 text-white px-4 py-2.5 text-sm font-semibold shadow-lg">
                                      <CheckCircle className="h-4 w-4 mr-1.5" />
                                      Paid
                                    </Badge>
                                  ) : (
                                    <>
                                      <Badge className="bg-gradient-to-r from-orange-500 to-orange-600 text-white px-3 py-1.5 text-xs font-semibold">
                                        <span className="mr-1">⏳</span>
                                        Payment Pending
                                      </Badge>
                                      <button
                                        onClick={(e) => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          markPaymentReceived(order.id);
                                        }}
                                        disabled={updatingOrders.has(order.id)}
                                        className="inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold text-white bg-gradient-to-r from-purple-600 to-purple-700 hover:from-purple-700 hover:to-purple-800 rounded-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed shadow-md hover:shadow-lg active:scale-95 touch-manipulation min-h-[48px] min-w-[140px]"
                                        title="Mark Payment as Received"
                                      >
                                        {updatingOrders.has(order.id) ? (
                                          <>
                                            <RefreshCw className="h-5 w-5 animate-spin" />
                                            <span>Marking...</span>
                                          </>
                                        ) : (
                                          <>
                                            <CheckCircle className="h-5 w-5" />
                                            <span>Mark as Paid</span>
                                          </>
                                        )}
                                      </button>
                                    </>
                                  );
                                })()}
                                {/* Drive & Pick: Pickup type + CUSTOMER HERE */}
                                {(order.pickup_type || order.customer_here_at) && (
                                  <div className="flex flex-wrap justify-end gap-2 mt-1">
                                    {order.pickup_type === 'bring_to_street' && (
                                      <Badge variant="outline" className="border-amber-500 text-amber-700">Bring to Street</Badge>
                                    )}
                                    {order.pickup_type === 'i_will_pick' && (
                                      <Badge variant="outline" className="border-amber-500 text-amber-700">I Will Pick</Badge>
                                    )}
                                    {order.customer_here_at && (
                                      <Badge className="bg-orange-600 text-white font-semibold">CUSTOMER HERE</Badge>
                                    )}
                                  </div>
                                )}
                                {/* Chat with Customer Button - Always Show */}
                                {token && (
                                  <button
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setChatWidgetState({ 
                                        open: true, 
                                        waId: order.wa_id, 
                                        customerName: order.profile_name,
                                        orderId: order.id,
                                      });
                                    }}
                                    className="inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold text-white bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 rounded-lg transition-all duration-200 shadow-md hover:shadow-lg active:scale-95 touch-manipulation min-h-[48px] min-w-[140px]"
                                    title="Chat with Customer"
                                  >
                                    <MessageSquare className="h-5 w-5" />
                                    <span>Chat with Customer</span>
                                  </button>
                                )}
                                
                              </div>
                            </div>
                          </div>
                          
                          <div className="text-base sm:text-lg text-gray-600 font-medium">
                            {new Date(order.created_at).toLocaleDateString()} • {new Date(order.created_at).toLocaleTimeString()}
                          </div>
                          {order.scheduled_delivery_at && (
                            <div className="mt-1 text-sm font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 inline-flex items-center gap-1">
                              📅 Scheduled: {new Date(order.scheduled_delivery_at).toLocaleDateString()} at {new Date(order.scheduled_delivery_at).toLocaleTimeString()}
                            </div>
                          )}
                        </div>
                        
                        {/* Customer Info */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
                          <div className="flex items-center gap-2 sm:gap-3 p-2 sm:p-3 bg-white rounded-lg border border-gray-200 shadow-sm">
                            <div className="w-5 h-5 sm:w-6 sm:h-6 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
                              <User className="h-3 w-3 sm:h-4 sm:w-4 text-blue-600" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-sm sm:text-base text-gray-900 break-words">{order.profile_name || 'Unknown'}</div>
                              <div className="text-xs sm:text-sm text-gray-600">Customer</div>
                            </div>
                            <Badge variant="outline" className="ml-auto bg-green-50 text-green-700 border-green-300 text-xs sm:text-sm px-2 py-1 flex-shrink-0">
                              {order.customer_total_orders || 0}
                            </Badge>
                          </div>
                          
                          <div className="flex items-center gap-2 sm:gap-3 p-2 sm:p-3 bg-white rounded-lg border border-gray-200 shadow-sm">
                            <div className="w-5 h-5 sm:w-6 sm:h-6 bg-purple-100 rounded-full flex items-center justify-center flex-shrink-0">
                              <Phone className="h-3 w-3 sm:h-4 sm:w-4 text-purple-600" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-sm sm:text-base text-gray-900 break-words">{order.wa_id || 'No ID'}</div>
                              <div className="text-xs sm:text-sm text-gray-600">Phone/ID</div>
                            </div>
                          </div>
                        </div>

                        {/* Coupon Banner */}
                        {order.coupon_code && (
                          <div className="mt-2 flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-300 rounded-lg">
                            <span className="text-base">🏷️</span>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-amber-900 text-sm">Coupon:</span>
                                <span className="font-mono font-bold text-amber-800 tracking-wider text-sm">{order.coupon_code}</span>
                              </div>
                              {couponVerifyByOrder[order.id]?.template_name && (
                                <div className="mt-0.5 text-xs text-amber-700 italic">{couponVerifyByOrder[order.id].template_name}</div>
                              )}
                              {couponVerifyByOrder[order.id]?.status === "valid" && (couponVerifyByOrder[order.id]?.verifiedDiscount || 0) > 0 && (() => {
                                const verified = couponVerifyByOrder[order.id];
                                const pct = verified?.discount_percentage || 0;
                                return (
                                  <div className="mt-1.5 text-xs font-semibold text-emerald-800 space-y-0.5">
                                    <div>Discount: -{Math.round(verified.verifiedDiscount || 0).toLocaleString()} RWF ({Number(pct).toFixed(0)}%)</div>
                                    <div className="text-emerald-700">Final: {formatCurrency(Math.max(calculateOrderTotal(order) - Number(verified.verifiedDiscount || 0), 0))}</div>
                                    {verified.remaining_uses != null && (
                                      <div className="text-amber-600">Uses left: {verified.remaining_uses}</div>
                                    )}
                                  </div>
                                );
                              })()}
                              {couponVerifyByOrder[order.id]?.status === "invalid" && couponVerifyByOrder[order.id]?.error && (
                                <div className="mt-1 text-xs font-medium text-red-700">
                                  {couponVerifyByOrder[order.id]?.error}
                                </div>
                              )}
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={
                                couponVerifyByOrder[order.id]?.status === "loading" ||
                                ((couponVerifyByOrder[order.id]?.cooldownUntil || 0) > Date.now())
                              }
                              onClick={() => handleVerifyCouponLive(order)}
                              className="h-7 px-2 text-xs border-amber-400 text-amber-800 hover:bg-amber-100"
                              title="Validate coupon against api.fidloy.com"
                            >
                              {couponVerifyByOrder[order.id]?.status === "loading"
                                ? "Verifying..."
                                : ((couponVerifyByOrder[order.id]?.cooldownUntil || 0) > Date.now())
                                  ? `Wait ${Math.max(1, Math.ceil(((couponVerifyByOrder[order.id]?.cooldownUntil || 0) - Date.now()) / 1000))}s`
                                  : "Validate (Fidloy)"}
                            </Button>
                            {couponVerifyByOrder[order.id]?.status === "valid" ? (
                              <span className="text-xs font-semibold text-emerald-700 bg-emerald-100 border border-emerald-300 rounded-full px-2 py-0.5 flex-shrink-0">✓ Verified + Redeemed</span>
                            ) : couponVerifyByOrder[order.id]?.status === "invalid" ? (
                              <span className="text-xs font-semibold text-red-700 bg-red-100 border border-red-300 rounded-full px-2 py-0.5 flex-shrink-0">✗ Invalid</span>
                            ) : order.coupon_redeem_status === 'success' ? (
                              <span className="text-xs font-semibold text-green-700 bg-green-100 border border-green-300 rounded-full px-2 py-0.5 flex-shrink-0">✓ Redeemed</span>
                            ) : (
                              <span className="text-xs font-semibold text-amber-700 bg-amber-100 border border-amber-300 rounded-full px-2 py-0.5 flex-shrink-0">Pending</span>
                            )}
                          </div>
                        )}
                      </CardHeader>

                      <CardContent className="space-y-6 p-6 sm:p-7 md:p-8">
                        {/* Rider Information Section - Prominent display on card */}
                        {(order.rider_name || order.rider_phone) && (
                          <div className="bg-gradient-to-r from-blue-50 to-cyan-50 rounded-xl p-4 sm:p-5 border-2 border-blue-300 shadow-md">
                            <div className="flex items-center gap-2 mb-3">
                              <Truck className="h-5 w-5 text-blue-600" />
                              <h4 className="font-bold text-blue-900 text-base sm:text-lg">🚚 Delivery Rider Assigned</h4>
                            </div>
                            <div className="space-y-2">
                              {order.rider_name && (
                                <div className="flex items-center gap-2">
                                  <User className="h-4 w-4 text-blue-600" />
                                  <span className="font-semibold text-gray-900 text-sm sm:text-base">Name: {order.rider_name}</span>
                                </div>
                              )}
                              {order.rider_phone && (
                                <div className="flex items-center gap-2">
                                  <Phone className="h-4 w-4 text-blue-600" />
                                  <span className="text-gray-700 text-sm sm:text-base">Phone: {order.rider_phone}</span>
                                </div>
                              )}
                              {order.rider_assigned_at && (
                                <div className="flex items-center gap-2 text-xs sm:text-sm text-gray-600 mt-2 pt-2 border-t border-blue-200">
                                  <Clock className="h-3 w-3" />
                                  <span>Assigned: {new Date(order.rider_assigned_at).toLocaleString()}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                        
                        {/* Food Items - Table Format */}
                          <div className="bg-white rounded-xl p-6 sm:p-7 border-2 border-gray-200 shadow-sm">
                          <div className="flex items-center gap-3 mb-4">
                                <span className="text-xl sm:text-2xl">🍽️</span>
                                <h4 className="font-bold text-base sm:text-lg text-gray-800">Food Items</h4>
                            </div>
                            
                          {/* Parse and display all items: split main vs add-ons using raw item (before order fallbacks) to avoid duplicates */}
                                      {(() => {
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

                              const mainItems = rawMain.map((item: any) => ({
                                name: item.name || '',
                                size: item.size || order.size || '',
                                quantity: item.quantity || order.quantity || 1,
                                ingredients: (item.ingredients && Array.isArray(item.ingredients) && item.ingredients.length > 0) ? item.ingredients : (Array.isArray(order.ingredients) && order.ingredients.length > 0 ? order.ingredients : []),
                                spice_level: (item.spice_level && item.spice_level !== 'None' && item.spice_level !== 'none' && item.spice_level !== '') ? item.spice_level : (order.spice_level && order.spice_level !== 'None' && order.spice_level !== 'none' && order.spice_level !== '' ? order.spice_level : 'None'),
                                sauce: (item.sauce && item.sauce !== 'None' && item.sauce !== 'none' && item.sauce !== '') ? item.sauce : (order.sauce && order.sauce !== 'None' && order.sauce !== 'none' && order.sauce !== '' ? order.sauce : 'None'),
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

                              if (mainItems.length === 0 && addonOnlyItems.length === 0) {
                                return <div className="text-center p-4 text-gray-500 italic">No items found</div>;
                              }

                              return (
                                <div className="overflow-x-auto space-y-3">
                                  {addonOnlyItems.length > 0 && (
                                    <div className="p-3 bg-amber-50 rounded-lg border border-amber-200">
                                      <span className="text-xs font-semibold text-amber-800">Add-ons: </span>
                                      <span className="text-sm text-amber-900">
                                        {addonOnlyItems.map((row: { name: string; quantity: number; price: number }) =>
                                          `${row.name}${row.quantity > 1 ? ` ×${row.quantity}` : ''}${row.price > 0 ? ` (${Number(row.price).toLocaleString()} RWF)` : ''}`
                                        ).join(', ')}
                                      </span>
                                    </div>
                                  )}
                                  {mainItems.length > 0 && (
                                  <table className="w-full border-collapse">
                                    <thead>
                                      <tr className="bg-gradient-to-r from-green-50 to-blue-50 border-b-2 border-gray-300">
                                        <th className="text-left p-3 text-xs sm:text-sm font-bold text-gray-700">#</th>
                                        <th className="text-left p-3 text-xs sm:text-sm font-bold text-gray-700">Size</th>
                                        <th className="text-left p-3 text-xs sm:text-sm font-bold text-gray-700">Qty</th>
                                        <th className="text-left p-3 text-xs sm:text-sm font-bold text-gray-700">Ingredients</th>
                                        <th className="text-left p-3 text-xs sm:text-sm font-bold text-gray-700">Spice</th>
                                        <th className="text-left p-3 text-xs sm:text-sm font-bold text-gray-700">Sauce</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {mainItems.map((item: any, idx: number) => {
                                        // Get ingredients - ensure it's always an array
                                        const itemIngredients: string[] = Array.isArray(item.ingredients) && item.ingredients.length > 0
                                          ? item.ingredients
                                          : (Array.isArray(order.ingredients) && order.ingredients.length > 0
                                              ? order.ingredients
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
                                          : (order.spice_level && order.spice_level !== 'None' && order.spice_level !== 'none' && order.spice_level !== ''
                                              ? order.spice_level
                                              : 'None');
                                        // Remove "Drinks:" text from spice
                                        itemSpice = itemSpice.split('Drinks:')[0].split('🥤')[0].trim();
                                        
                                        // Clean sauce - remove "Drinks:" and corrupted characters
                                        let itemSauce = (item.sauce && item.sauce !== 'None' && item.sauce !== 'none' && item.sauce !== '')
                                          ? item.sauce
                                          : (order.sauce && order.sauce !== 'None' && order.sauce !== 'none' && order.sauce !== ''
                                              ? order.sauce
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
                                        
                                        const rowQuantity = item.quantity || order.quantity || 1;
                                        const coffeeSize = (item.size || order.size || '').trim();
                                        const coffeeDisplay = `${idx + 1}. 🥪 ${coffeeParsed.type || item.name || 'Coffee'}${coffeeSize ? ` (${coffeeSize})` : ''} (x${rowQuantity})`;

                                        if (coffeeParsed.isCoffee) {
                                          return (
                                            <tr key={idx} className="border-b border-gray-200 bg-amber-50/40">
                                              <td className="p-3 text-xs sm:text-sm font-semibold text-gray-600">{idx + 1}</td>
                                              <td className="p-3 text-xs sm:text-sm font-semibold text-gray-800" colSpan={5}>
                                                {coffeeDisplay}
                                              </td>
                                            </tr>
                                          );
                                        }

                                                              return (
                                          <tr key={idx} className="border-b border-gray-200 hover:bg-gray-50">
                                            <td className="p-3 text-xs sm:text-sm font-semibold text-gray-600">{idx + 1}</td>
                                            <td className="p-3 text-xs sm:text-sm font-semibold text-gray-800">
                                              {sizeColumnLabel != null ? (
                                                sizeColumnLabel
                                              ) : (
                                                displaySize
                                              )}
                                            </td>
                                            <td className="p-3 text-xs sm:text-sm text-gray-700">×{rowQuantity}</td>
                                            <td className="p-3 text-xs sm:text-sm">
                                              {itemIngredients.length > 0 ? (
                                                  <div className="flex flex-wrap gap-1">
                                                  {itemIngredients.map((ing: string, ingIdx: number) => (
                                                    <span key={ingIdx} className="px-1.5 py-0.5 bg-blue-100 text-blue-700 text-xs rounded capitalize">
                                                      {ing.replace('-', ' ')}
                                                      </span>
                                                    ))}
                                                                      </div>
                                              ) : (
                                                <span className="text-gray-400 text-xs italic">No ingredients listed</span>
                                              )}
                                            </td>
                                            <td className="p-3 text-xs sm:text-sm text-gray-700 capitalize">
                                              {itemSpice}
                                            </td>
                                            <td className="p-3 text-xs sm:text-sm text-gray-700 capitalize">
                                              {itemSauce !== 'None' ? itemSauce.replace('-', ' ') : 'None'}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                  )}
                                                                      </div>
                              );
                            } catch (error) {
                              console.error('Error parsing items:', error);
                              return (
                                <div className="text-center p-4 text-red-600 text-sm">
                                  Error displaying items. Showing legacy format.
                                                                      </div>
                              );
                            }
                                                            })()}
                                                  </div>
                                                  
                        {/* Drinks Section - Always show */}
                                                      {(() => {
                          try {
                            let drinks: any[] = [];
                            if (order.drinks) {
                              if (typeof order.drinks === 'string') {
                                try {
                                  drinks = JSON.parse(order.drinks);
                                } catch (e) {
                                  console.error('Error parsing drinks JSON:', e, order.drinks);
                                  drinks = [];
                                }
                              } else if (Array.isArray(order.drinks)) {
                                drinks = order.drinks;
                              }
                            }
                            
                            // Clean up drink names (remove leading commas, trim whitespace)
                            drinks = drinks.map((drink: any) => ({
                              ...drink,
                              name: drink.name ? drink.name.replace(/^,\s*/, '').trim() : 'Drink'
                            }));
                            
                            console.log('Parsed drinks:', drinks);
                            
                                                        return (
                              <div className="bg-white rounded-xl p-6 sm:p-7 border-2 border-gray-200 shadow-sm">
                                <div className="flex items-center gap-3 mb-4">
                                  <span className="text-xl sm:text-2xl">🥤</span>
                                  <h4 className="font-bold text-base sm:text-lg text-gray-800">Drinks</h4>
                                                                </div>
                                {Array.isArray(drinks) && drinks.length > 0 ? (
                                  <div className="space-y-2">
                                    {drinks.map((drink: any, idx: number) => (
                                      <div key={idx} className="flex items-center justify-between p-3 bg-blue-50 rounded-lg border border-blue-200">
                                        <div className="flex items-center gap-3">
                                          <span className="text-lg">🥤</span>
                                          <div>
                                            <div className="font-semibold text-gray-800">{drink.name || 'Drink'}</div>
                                            <div className="text-xs text-gray-600">Quantity: ×{drink.quantity || 1}</div>
                                                                </div>
                                                              </div>
                                        <div className="text-sm font-semibold text-green-600">
                                          {drink.price ? `${drink.price.toLocaleString()} RWF` : '1,500 RWF'}
                                                                </div>
                                                                </div>
                                                                  ))}
                                                                </div>
                                ) : (
                                  <div className="text-center py-4 text-gray-500 text-sm italic">
                                    None
                                                              </div>
                                                            )}
                                                                </div>
                            );
                                        } catch (error) {
                            console.error('Error displaying drinks:', error, order.drinks);
                            return (
                              <div className="bg-white rounded-xl p-6 sm:p-7 border-2 border-gray-200 shadow-sm">
                                <div className="flex items-center gap-3 mb-4">
                                  <span className="text-xl sm:text-2xl">🥤</span>
                                  <h4 className="font-bold text-base sm:text-lg text-gray-800">Drinks</h4>
                                    </div>
                                <div className="text-center py-4 text-gray-500 text-sm italic">
                                  None
                                  </div>
                                    </div>
                            );
                                        }
                                      })()}

                        {/* Delivery Info with OpenStreetMap */}
                        {(() => {
                          // Check if location is valid - accept coordinates, addresses, or any non-default value
                          const deliveryInfo = order.delivery_info || '';
                          const deliveryInfoLower = deliveryInfo.toLowerCase().trim();
                          
                          const isInvalidLocation = 
                            deliveryInfoLower === '' ||
                            deliveryInfoLower === 'to be arranged with delivery person' ||
                            deliveryInfoLower === 'location shared' ||
                            deliveryInfoLower === 'none';
                          
                          // Prefer backend-parsed coordinates, fallback to frontend parsing
                          let latitude: number | null = null;
                          let longitude: number | null = null;
                          let address: string = deliveryInfo;
                          
                          if (order.delivery_latitude !== null && order.delivery_latitude !== undefined &&
                              order.delivery_longitude !== null && order.delivery_longitude !== undefined) {
                            // Use backend-parsed coordinates
                            latitude = order.delivery_latitude;
                            longitude = order.delivery_longitude;
                            address = order.delivery_address || deliveryInfo;
                          } else {
                            // Fallback to frontend parsing
                            const parsed = parseCoordinates(deliveryInfo);
                            latitude = parsed.latitude;
                            longitude = parsed.longitude;
                            address = parsed.address;
                          }
                          
                          // Check if we have valid coordinates
                          const hasValidCoordinates = latitude !== null && longitude !== null && 
                            !isNaN(latitude) && !isNaN(longitude) &&
                            latitude >= -90 && latitude <= 90 &&
                            longitude >= -180 && longitude <= 180;
                          
                          if (!isInvalidLocation || hasValidCoordinates) {
                            // Format coordinates for external maps
                            let mapsQuery = deliveryInfo;
                            if (hasValidCoordinates) {
                              mapsQuery = `${latitude},${longitude}`;
                            }
                            
                            return (
                              <div className="bg-white border-2 border-blue-200 rounded-lg p-4 sm:p-5 shadow-lg">
                                <div className="flex items-center gap-3 mb-4">
                                  <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
                                    <span className="text-xl">🚚</span>
                                  </div>
                                  <div className="flex-1">
                                    <h3 className="text-lg sm:text-xl font-bold text-blue-900">Delivery Location</h3>
                                    {address && !hasValidCoordinates && (
                                      <div className="text-sm text-blue-700 mt-1 bg-blue-50 p-2 rounded-lg border border-blue-200">
                                        {address}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                
                                {/* Delivery Address Information */}
                                {hasValidCoordinates ? (
                                  <div className="mb-4">
                                    <DeliveryMap
                                      id={order.id}
                                      latitude={latitude!}
                                      longitude={longitude!}
                                      address={address}
                                      height="300px"
                                      zoom={15}
                                    />
                                  </div>
                                ) : (
                                  <div className="text-sm text-blue-700 mb-4 bg-blue-50 p-3 rounded-lg border border-blue-200">
                                    {deliveryInfo}
                                  </div>
                                )}
                                
                                {/* Action Buttons */}
                                <div className="flex flex-wrap gap-2">
                                  <Button
                                    onClick={() => copyDeliveryInfo(order)}
                                    className="inline-flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors text-sm font-medium"
                                  >
                                    <Copy size={16} />
                                    Copy Address
                                  </Button>
                                </div>
                              </div>
                            );
                          }
                          return null;
                        })()}
                        {(!order.delivery_info || 
                          order.delivery_info.trim() === '' || 
                          order.delivery_info.toLowerCase() === 'to be arranged with delivery person' ||
                          order.delivery_info.toLowerCase() === 'location shared') && (
                          <div className="bg-white border-2 border-orange-200 rounded-lg p-3 shadow-sm">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 bg-orange-100 rounded-full flex items-center justify-center">
                                <span className="text-lg">⚠️</span>
                              </div>
                              <div className="flex-1">
                                <h3 className="text-lg font-bold text-orange-900">Location Required</h3>
                                <div className="text-sm text-orange-700 mt-2 bg-orange-50 p-2 rounded-lg border border-orange-200">
                                  ⚠️ Please contact customer to get delivery location
                                </div>
                                <Button
                                  onClick={() => requestLocation(order.id, order.wa_id)}
                                  className="mt-3 w-full sm:w-auto inline-flex items-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors text-sm font-medium"
                                >
                                  <span>📍</span>
                                  Request Location from Customer
                                </Button>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Action Buttons */}
                        <div className="bg-gradient-to-r from-gray-50 to-white p-6 sm:p-7 rounded-xl border-2 border-gray-200 shadow-sm">
                          <div className="flex items-center gap-3 mb-3">
                            <div className="w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center">
                              <span className="text-sm">⚡</span>
                            </div>
                            <h4 className="font-bold text-base sm:text-lg text-gray-900">Order Actions</h4>
                          </div>
                          
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                            <OrderStatusDialog
                              orderId={order.id}
                              currentStatus={order.status}
                              customerName={order.profile_name}
                              phoneNumber={order.wa_id}
                              token={token}
                              onStatusUpdated={handleOrderStatusUpdated}
                            />

                            {order.status.toLowerCase() === "received" && (
                              <button
                                onClick={() => updateOrderStatus(order.id, "preparing")}
                                disabled={updatingOrders.has(order.id)}
                                className="w-full inline-flex items-center justify-center gap-3 whitespace-nowrap rounded-xl text-base sm:text-lg font-bold ring-offset-background transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-gradient-to-r from-orange-500 to-orange-600 text-white hover:from-orange-600 hover:to-orange-700 active:scale-95 disabled:scale-100 h-12 sm:h-14 px-6 sm:px-8 shadow-lg hover:shadow-xl touch-manipulation"
                              >
                                {updatingOrders.has(order.id) ? (
                                  <span className="animate-spin text-lg">⏳</span>
                                ) : (
                                  <span className="text-xl">🔥</span>
                                )}
                                <span className="hidden xs:inline">{updatingOrders.has(order.id) ? "Updating..." : "Start Prep"}</span>
                                <span className="xs:hidden">{updatingOrders.has(order.id) ? "..." : "Prep"}</span>
                              </button>
                            )}

                            {order.status.toLowerCase() === "preparing" && (
                              <button
                                onClick={() => updateOrderStatus(order.id, "ready")}
                                disabled={updatingOrders.has(order.id)}
                                className="w-full inline-flex items-center justify-center gap-3 whitespace-nowrap rounded-xl text-base sm:text-lg font-bold ring-offset-background transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-gradient-to-r from-green-600 to-green-700 text-white hover:from-green-700 hover:to-green-800 active:scale-95 disabled:scale-100 h-12 sm:h-14 px-6 sm:px-8 shadow-lg hover:shadow-xl touch-manipulation"
                              >
                                {updatingOrders.has(order.id) ? (
                                  <span className="animate-spin text-lg">⏳</span>
                                ) : (
                                  <span className="text-xl">✅</span>
                                )}
                                <span className="hidden xs:inline">{updatingOrders.has(order.id) ? "Updating..." : "Mark Ready"}</span>
                                <span className="xs:hidden">{updatingOrders.has(order.id) ? "..." : "Ready"}</span>
                              </button>
                            )}

                            {order.status.toLowerCase() === "ready" && (
                              <button
                                onClick={() => updateOrderStatus(order.id, "delivered")}
                                disabled={updatingOrders.has(order.id)}
                                className="w-full inline-flex items-center justify-center gap-3 whitespace-nowrap rounded-xl text-base sm:text-lg font-bold ring-offset-background transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-gradient-to-r from-emerald-500 via-green-500 to-teal-500 text-white hover:from-emerald-600 hover:via-green-600 hover:to-teal-600 active:scale-95 disabled:scale-100 h-12 sm:h-14 px-6 sm:px-8 shadow-xl hover:shadow-2xl touch-manipulation relative overflow-hidden group"
                              >
                                {/* Animated background effect */}
                                <div className="absolute inset-0 bg-gradient-to-r from-white/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 transform -skew-x-12 -translate-x-full group-hover:translate-x-full"></div>
                                
                                {updatingOrders.has(order.id) ? (
                                  <span className="animate-spin text-lg relative z-10">⏳</span>
                                ) : (
                                  <span className="text-xl relative z-10">✅</span>
                                )}
                                <span className="hidden xs:inline relative z-10">{updatingOrders.has(order.id) ? "Updating..." : "Mark as Delivered"}</span>
                                <span className="xs:hidden relative z-10">{updatingOrders.has(order.id) ? "..." : "Delivered"}</span>
                                
                                {/* Success checkmark animation */}
                                {!updatingOrders.has(order.id) && (
                                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                    <div className="w-6 h-6 border-2 border-white rounded-full flex items-center justify-center">
                                      <div className="w-2 h-2 bg-white rounded-full"></div>
                                    </div>
                                  </div>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              <LoadMoreButton
                onClick={() => setVisibleOrderCount((current) => current + ORDERS_VISIBLE_PAGE_SIZE)}
                loading={false}
                hasMore={visibleOrderCount < orders.length}
                currentCount={Math.min(visibleOrders.length, orders.length)}
                totalCount={orders.length}
                disabled={!!error}
              />
            </div>
          )}
        </TabsContent>

        {/* Customers Tab */}
        <TabsContent value="customers">
          <CustomersTableView token={token} />
        </TabsContent>

        {/* Messages Tab */}
        <TabsContent value="messages">
          <MessagesView token={token} />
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

        {/* Combos Tab */}
        <TabsContent value="combos">
          <CombosManagement token={token} />
        </TabsContent>

        {/* App Config Tab (source availability + site config) */}
        <TabsContent value="config">
          <AppConfigManagement />
        </TabsContent>

        {/* Completed Orders Tab */}
        <TabsContent value="completed">
          <CompletedOrdersCalendarView token={token} />
        </TabsContent>

        {/* Order History Tab */}
        <TabsContent value="history">
          <DeliveredOrdersView token={token} />
        </TabsContent>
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
          onUpdateOrder={updateOrderStatus}
          onOrderUpdated={handleOrderStatusUpdated}
          token={token}
        />
        
        {/* New-order alarm: keeps ringing until someone acknowledges it */}
        {ringingOrderIds.length > 0 && (
          <div
            role="alertdialog"
            aria-label="New order"
            className="fixed inset-x-0 top-0 z-[9999] flex justify-center p-3 sm:p-4 pointer-events-none"
          >
            <div className="pointer-events-auto w-full max-w-xl rounded-2xl border-4 border-orange-500 bg-white shadow-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-3 sm:gap-4 animate-pulse">
              <Bell className="h-8 w-8 text-orange-600 flex-shrink-0" aria-hidden="true" />
              <div className="flex-1 text-center sm:text-left">
                <div className="text-xl font-black text-orange-600">
                  {ringingOrderIds.length === 1 ? "New order!" : `${ringingOrderIds.length} new orders!`}
                </div>
                <div className="text-sm text-gray-700 font-medium">
                  Order {ringingOrderIds.map((id) => `#${id}`).join(", ")} — the sound repeats until you tap the button.
                </div>
              </div>
              <button
                onClick={acknowledgeNewOrders}
                className="w-full sm:w-auto min-h-[52px] px-6 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-lg font-bold shadow-lg"
              >
                Got it — show orders
              </button>
            </div>
          </div>
        )}

        {/* Floating Chat Widget - rendered at page level */}
        {(() => {
          if (chatWidgetState && token) {
            console.log("[page.tsx] Rendering ChatWidget", {
              customerName: chatWidgetState.customerName,
              phoneNumber: chatWidgetState.waId,
              orderId: chatWidgetState.orderId,
              token,
              open: chatWidgetState.open
            });
            return (
              <ChatWidget
                customerName={chatWidgetState.customerName}
                phoneNumber={chatWidgetState.waId}
                orderId={chatWidgetState.orderId}
                token={token}
                trigger={(
                  <button
                    className="fixed bottom-4 right-4 z-50 inline-flex h-14 w-14 items-center justify-center rounded-full bg-green-600 text-white shadow-xl hover:bg-green-700 transition-colors"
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
                onNewMessage={(message) => {
                  console.log("New message received:", message);
                  notificationSystem.triggerNewMessageNotification(1);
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
