"use client"

import { emailOf, phoneOf } from "@/lib/contact"
import { useState, useEffect, type ReactNode } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { 
  User, 
  Phone, 
  Clock, 
  CheckCircle,
  X,
  ZoomIn,
  Utensils,
  Droplets,
  Flame,
  MessageSquare,
  Truck,
  Package,
  Calendar,
  Tag,
  ShieldCheck,
  ShieldX,
  RefreshCw
} from "lucide-react"
import { config } from "@/lib/config"
import { ChatWidget } from "./chat-widget"
import { type Order } from "../hooks/use-real-time-orders"
import { DeliveryMap, parseCoordinates } from "./delivery-map"
import { hasDeliveryLocation, sharedChoices, withoutRepeat } from "./order-card"

// Helper function to get stored token
function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem("kitchen_token")
}

// Helper function to get solid color and styling for ingredients
function getIngredientStyle(ingredientName: string): { bgColor: string; textColor: string; shadow: string } {
  const ing = ingredientName.toLowerCase().trim()
  
  // Red ingredients - Tomatoes, red peppers, red onions
  if (ing.includes('tomato') || (ing.includes('pepper') && ing.includes('red')) || 
      (ing.includes('onion') && ing.includes('red'))) {
    return {
      bgColor: 'bg-red-600',
      textColor: 'text-white',
      shadow: 'shadow-red-600/60'
    }
  }
  
  // Green vegetables - Lettuce, cabbage, cucumber, avocado, spinach, herbs
  if (ing.includes('lettuce') || ing.includes('cabbage') || ing.includes('cucumber') || 
      ing.includes('avocado') || ing.includes('spinach') || ing.includes('herb') ||
      ing.includes('green')) {
    return {
      bgColor: 'bg-green-600',
      textColor: 'text-white',
      shadow: 'shadow-green-600/60'
    }
  }
  
  // Yellow/Orange - Yellow peppers, corn, carrots
  if (ing.includes('yellow') || ing.includes('corn') || ing.includes('carrot') || 
      (ing.includes('pepper') && ing.includes('yellow'))) {
    return {
      bgColor: 'bg-yellow-500',
      textColor: 'text-gray-900',
      shadow: 'shadow-yellow-500/60'
    }
  }
  
  // Purple/White - Onions (general), purple cabbage
  if (ing.includes('onion') || (ing.includes('cabbage') && ing.includes('purple'))) {
    return {
      bgColor: 'bg-purple-600',
      textColor: 'text-white',
      shadow: 'shadow-purple-600/60'
    }
  }
  
  // Meat - Brown/Amber shades
  if (ing.includes('chicken') || ing.includes('beef') || ing.includes('lamb') || 
      ing.includes('pork') || ing.includes('meat') || ing.includes('turkey')) {
    return {
      bgColor: 'bg-amber-800',
      textColor: 'text-white',
      shadow: 'shadow-amber-800/60'
    }
  }
  
  // Cheese/Dairy - Light yellow
  if (ing.includes('cheese') || ing.includes('dairy') || ing.includes('cream') || 
      ing.includes('milk') || ing.includes('yogurt')) {
    return {
      bgColor: 'bg-yellow-300',
      textColor: 'text-gray-900',
      shadow: 'shadow-yellow-300/60'
    }
  }
  
  // Sauces/Condiments - Orange
  if (ing.includes('sauce') || ing.includes('mayo') || ing.includes('ketchup') || 
      ing.includes('mustard') || ing.includes('dressing')) {
    return {
      bgColor: 'bg-orange-600',
      textColor: 'text-white',
      shadow: 'shadow-orange-600/60'
    }
  }
  
  // Spices/Seasonings - Brown
  if (ing.includes('spice') || ing.includes('pepper') || ing.includes('salt') || 
      ing.includes('garlic') || ing.includes('ginger')) {
    return {
      bgColor: 'bg-amber-700',
      textColor: 'text-white',
      shadow: 'shadow-amber-700/60'
    }
  }
  
  // Default - Blue for unknown ingredients
  return {
    bgColor: 'bg-blue-600',
    textColor: 'text-white',
    shadow: 'shadow-blue-600/60'
  }
}

interface OrderDetailModalProps {
  order: Order | null
  open: boolean
  onOpenChange: (open: boolean) => void
  formatCurrency: (amount: number | null | undefined) => string
  calculateOrderTotal: (order: Order) => number
  getBreadChoice: (size: string | null | undefined, item?: any) => string
  getSizeDisplayName: (productName: string) => string
  getSpiceLevel: (level: string | null) => { color: string; icon: ReactNode; label: string }
  parseCoffeeItem?: (item: any) => { isCoffee: boolean; type: string; sugarDisplay: string }
  onOpenChat?: (waId: string, customerName: string, orderId?: number) => void
  onUpdateOrder?: (orderId: number, status: string, riderName?: string, riderPhone?: string, deliveryComment?: string) => Promise<void>
  onOrderUpdated?: (forceRefresh?: boolean) => void
  onCopyAddress?: (order: Order) => void
  token?: string | null
}

export function OrderDetailModal({
  order,
  open,
  onOpenChange,
  formatCurrency,
  calculateOrderTotal,
  getBreadChoice,
  getSizeDisplayName,
  getSpiceLevel,
  parseCoffeeItem,
  onOpenChat,
  onUpdateOrder,
  onOrderUpdated,
  onCopyAddress,
  token,
}: OrderDetailModalProps) {
  const [ingredientsMap, setIngredientsMap] = useState<Record<string, string>>({})
  const [loadingIngredients, setLoadingIngredients] = useState(false)
  const [riderName, setRiderName] = useState("")
  const [riderPhone, setRiderPhone] = useState("")
  const [deliveryComment, setDeliveryComment] = useState("")
  const [isAssigningRider, setIsAssigningRider] = useState(false)
  const [isMarkingDelivered, setIsMarkingDelivered] = useState(false)
  const [showRiderForm, setShowRiderForm] = useState(false)

  // Coupon fields – enriched by fetching from server when modal opens
  const [enrichedCouponCode, setEnrichedCouponCode] = useState<string | null>(null)
  const [enrichedCouponDiscount, setEnrichedCouponDiscount] = useState<number | null>(null)
  const [enrichedCouponRedeemStatus, setEnrichedCouponRedeemStatus] = useState<string | null>(null)
  const [loadingCoupon, setLoadingCoupon] = useState(false)

  // Resolved coupon values: prefer server-fetched over prop fallback
  const displayCouponCode = enrichedCouponCode ?? order?.coupon_code ?? null
  const displayCouponDiscount = enrichedCouponDiscount ?? order?.coupon_discount_amount ?? null
  const displayCouponRedeemStatus = enrichedCouponRedeemStatus ?? order?.coupon_redeem_status ?? null

  // Coupon re-verify state
  const [couponVerifyStatus, setCouponVerifyStatus] = useState<'idle' | 'loading' | 'valid' | 'invalid'>('idle')
  const [couponVerifyResult, setCouponVerifyResult] = useState<{
    discount_amount: number
    discount_percentage: number
    final_amount: number
    coupon_type: string
    error?: string
  } | null>(null)

  const handleReverifyCoupon = async () => {
    if (!order || !displayCouponCode) return
    setCouponVerifyStatus('loading')
    setCouponVerifyResult(null)
    try {
      const storedToken = getStoredToken()
      const amount = order.food_total ?? 0
      const phone = order.customer_phone_number || order.wa_id || undefined
      const email = order.customer_email || undefined
      const body: Record<string, unknown> = {
        code: displayCouponCode,
        amount: amount > 0 ? amount : 1,
        transaction_id: order.id,
      }
      if (phone) body.phone = phone
      if (email) body.email = email

      const res = await fetch('/api/coupons/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${storedToken ?? ''}`,
        },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (data.verified && data.redeemed === true) {
        setCouponVerifyStatus('valid')
        setCouponVerifyResult({
          discount_amount: data.discount_amount ?? 0,
          discount_percentage: data.discount_percentage ?? 0,
          final_amount: data.final_amount ?? 0,
          coupon_type: data.coupon_type ?? 'fixed',
        })
      } else {
        setCouponVerifyStatus('invalid')
        setCouponVerifyResult({
          discount_amount: 0,
          discount_percentage: 0,
          final_amount: amount,
          coupon_type: 'fixed',
          error: data.redeem_error || data.error || 'Coupon verification/redeem failed',
        })
      }
    } catch (err) {
      setCouponVerifyStatus('invalid')
      setCouponVerifyResult({
        discount_amount: 0,
        discount_percentage: 0,
        final_amount: order.food_total ?? 0,
        coupon_type: 'fixed',
        error: err instanceof Error ? err.message : 'Network error',
      })
    }
  }

  // Reset coupon verify state when order changes
  useEffect(() => {
    setCouponVerifyStatus('idle')
    setCouponVerifyResult(null)
    setEnrichedCouponCode(null)
    setEnrichedCouponDiscount(null)
    setEnrichedCouponRedeemStatus(null)
  }, [order?.id])

  // Fetch fresh order data (includes coupon fields from raw_message) when modal opens
  useEffect(() => {
    if (!open || !order?.id) return
    const fetchCouponInfo = async () => {
      setLoadingCoupon(true)
      try {
        const storedToken = getStoredToken()
        const res = await fetch(`/api/orders/${order.id}`, {
          headers: { Authorization: `Bearer ${storedToken ?? ''}` },
        })
        if (res.ok) {
          const data = await res.json()
          if (data.coupon_code) setEnrichedCouponCode(data.coupon_code)
          if (data.coupon_discount_amount != null) setEnrichedCouponDiscount(data.coupon_discount_amount)
          if (data.coupon_redeem_status) setEnrichedCouponRedeemStatus(data.coupon_redeem_status)
        }
      } catch {
        // Non-fatal – fall back to prop values
      } finally {
        setLoadingCoupon(false)
      }
    }
    fetchCouponInfo()
  }, [open, order?.id])
  
  // Load rider info when order changes
  useEffect(() => {
    if (order) {
      const hasRider = !!(order.rider_name || order.rider_phone)
      setRiderName(order.rider_name || "")
      setRiderPhone(order.rider_phone || "")
      setDeliveryComment(order.delivery_comment || "")
      // Show form only if no rider is assigned
      setShowRiderForm(!hasRider)
      // Debug: Log order status to help troubleshoot
      console.log("📦 Order Detail Modal - Order Data Loaded:", {
        order_id: order.id,
        status: order.status,
        rider_name: order.rider_name || "None",
        rider_phone: order.rider_phone || "None",
        rider_assigned_at: order.rider_assigned_at || "None",
        hasRider,
        showRiderForm: !hasRider,
        localState: {
          riderName: order.rider_name || "",
          riderPhone: order.rider_phone || ""
        }
      })
      
      // Verify rider data persistence
      if (hasRider) {
        console.log("✅ RIDER DATA PERSISTED - Modal loaded with rider info:", {
          name: order.rider_name,
          phone: order.rider_phone,
          assigned_at: order.rider_assigned_at
        });
      } else {
        console.log("⚠️ No rider data found in order object");
      }
    }
  }, [order])

  // Fetch ingredients when modal opens
  useEffect(() => {
    if (open) {
      const fetchIngredients = async () => {
        setLoadingIngredients(true)
        try {
          const token = getStoredToken()
          if (!token) {
            console.error("❌ No token available to fetch ingredients")
            setLoadingIngredients(false)
            return
          }

          console.log("🔍 Fetching ingredients from API...")
          console.log("🔑 Using token:", token ? `${token.substring(0, 20)}...` : 'NO TOKEN')
          
          // Try the Next.js API route first
          let response = await fetch("/api/ingredients", {
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
          })
          
          console.log("📡 Next.js API Response status:", response.status, response.statusText)
          
          // If Next.js API fails, try direct backend API
          if (!response.ok) {
            console.log("⚠️ Next.js API failed, trying direct backend API...")
            const backendUrl = `${config.api.baseUrl}/api/ingredients`
            console.log("🌐 Backend URL:", backendUrl)
            
            response = await fetch(backendUrl, {
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
            })
            console.log("📡 Direct Backend API Response status:", response.status, response.statusText)
          }
          
          if (response.ok) {
            const ingredients = await response.json()
            console.log("✅ Fetched ingredients from API:", ingredients)
            console.log("📊 Total ingredients:", ingredients?.length || 0)
            
            if (!ingredients) {
              console.error("❌ No ingredients returned - response is null/undefined")
              setLoadingIngredients(false)
              return
            }
            
            if (!Array.isArray(ingredients)) {
              console.error("❌ Invalid response format - expected array, got:", typeof ingredients, ingredients)
              setLoadingIngredients(false)
              return
            }
            
            if (ingredients.length === 0) {
              console.warn("⚠️ API returned empty ingredients array - no ingredients in database")
              setLoadingIngredients(false)
              return
            }
            
            console.log("✅ Valid ingredients array received with", ingredients.length, "items")
            
            // Create a comprehensive map from ingredient name to image_url
            const map: Record<string, string> = {}
            
            ingredients.forEach((ing: any) => {
              const imageUrl = ing.image_url || ''
              
              // Helper to normalize strings for matching
              const normalize = (str: string): string[] => {
                if (!str) return []
                const lower = str.toLowerCase().trim()
                return [
                  lower,                                    // Original: "chicken-breast"
                  lower.replace(/-/g, ' '),                // "chicken breast"
                  lower.replace(/\s+/g, '-'),              // "chicken-breast" (if had spaces)
                  lower.replace(/[-\s_]/g, ''),            // "chickenbreast"
                  lower.replace(/[^\w]/g, ''),              // Remove all non-word chars
                ].filter(v => v && v.length > 0)
              }
              
              // Map by name field (even if no image_url, so we can match it)
              if (ing.name) {
                const variations = normalize(ing.name)
                variations.forEach(variation => {
                  map[variation] = imageUrl // Will be empty string if no image_url
                })
                if (imageUrl) {
                  console.log(`✅ Mapped "${ing.name}" (${variations.length} variations) -> ${imageUrl}`)
                } else {
                  console.warn(`⚠️ Mapped "${ing.name}" but has no image_url`)
                }
              }
              
              // Map by display_name field
              if (ing.display_name && ing.display_name !== ing.name) {
                const variations = normalize(ing.display_name)
                variations.forEach(variation => {
                  map[variation] = imageUrl // Will be empty string if no image_url
                })
                if (imageUrl) {
                  console.log(`✅ Mapped display_name "${ing.display_name}" (${variations.length} variations) -> ${imageUrl}`)
                } else {
                  console.warn(`⚠️ Mapped display_name "${ing.display_name}" but has no image_url`)
                }
              }
            })
            
            console.log("✅ Ingredients map created with", Object.keys(map).length, "keys")
            console.log("📋 All map keys:", Object.keys(map))
            
            // Log all ingredients with their images for debugging
            if (ingredients.length > 0) {
              console.table(ingredients.map((ing: any) => ({
                name: ing.name,
                display_name: ing.display_name,
                image_url: ing.image_url,
                hasImage: !!ing.image_url
              })))
            }
            
            setIngredientsMap(map)
          } else {
            const errorText = await response.text()
            console.error("❌ Failed to fetch ingredients:", {
              status: response.status,
              statusText: response.statusText,
              error: errorText
            })
          }
        } catch (error) {
          console.error("❌ Error fetching ingredients:", error)
          if (error instanceof Error) {
            console.error("Error details:", error.message, error.stack)
          }
        } finally {
          setLoadingIngredients(false)
        }
      }
      fetchIngredients()
    } else {
      // Reset map when modal closes
      setIngredientsMap({})
    }
  }, [open])

  // Helper function to get ingredient image URL from the API data
  const getIngredientImageUrl = (ingredientName: string): string | null => {
    if (!ingredientName || Object.keys(ingredientsMap).length === 0) {
      return null
    }
    
    // Normalize the input ingredient name (same logic as when creating the map)
    const normalize = (str: string): string[] => {
      if (!str) return []
      const lower = str.toLowerCase().trim()
      return [
        lower,                                    // Original: "chicken-breast"
        lower.replace(/-/g, ' '),                // "chicken breast"
        lower.replace(/\s+/g, '-'),              // "chicken-breast" (if had spaces)
        lower.replace(/[-\s_]/g, ''),            // "chickenbreast"
        lower.replace(/[^\w]/g, ''),              // Remove all non-word chars
      ].filter(v => v && v.length > 0)
    }
    
    const variations = normalize(ingredientName)
    
    // Try exact matches first
    for (const variation of variations) {
      if (ingredientsMap[variation] && ingredientsMap[variation].trim() !== '') {
        const imageUrl = ingredientsMap[variation]
        console.log(`✅ Found image for "${ingredientName}" (matched: "${variation}"): ${imageUrl}`)
        return imageUrl
      }
    }
    
    // Try fuzzy matching - find closest match
    const inputLower = ingredientName.toLowerCase().trim()
    const fuzzyMatch = Object.keys(ingredientsMap).find(key => {
      const keyLower = key.toLowerCase()
      // Check if one contains the other (at least 3 characters to avoid false matches)
      if (inputLower.length >= 3 && keyLower.length >= 3) {
        return keyLower.includes(inputLower) || inputLower.includes(keyLower)
      }
      return false
    })
    
    if (fuzzyMatch && ingredientsMap[fuzzyMatch] && ingredientsMap[fuzzyMatch].trim() !== '') {
      console.log(`✅ Fuzzy matched "${ingredientName}" -> "${fuzzyMatch}": ${ingredientsMap[fuzzyMatch]}`)
      return ingredientsMap[fuzzyMatch]
    }
    
    console.warn(`❌ No image found for ingredient: "${ingredientName}"`)
    console.log(`   Tried variations:`, variations)
    console.log(`   Available keys (first 10):`, Object.keys(ingredientsMap).slice(0, 10))
    return null
  }

  if (!order) return null

  // Parse items from order (raw first, then split before applying order fallbacks)
  let rawItems: any[] = []
  try {
    if (order.items) {
      const parsed = typeof order.items === 'string' ? JSON.parse(order.items) : order.items
      rawItems = Array.isArray(parsed) ? parsed : []
    }
    if (rawItems.length === 0) {
      const orderIngredients = Array.isArray(order.ingredients)
        ? order.ingredients
        : (order.ingredients ? [order.ingredients] : [])
      rawItems = [{
        size: order.size || '',
        quantity: order.quantity || 1,
        ingredients: orderIngredients,
        spice_level: order.spice_level || 'None',
        sauce: order.sauce || 'None',
        price: 0,
        product_id: null,
        preset_id: null
      }]
    }
  } catch (error) {
    console.error('Error parsing items:', error)
    rawItems = []
  }

  // Classify using RAW item only. Add-on = type 'addon' OR standalone addon (has name but no size and no ingredients).
  // WhatsApp/website items have no product_id/preset_id but have size+ingredients → main item, not addon.
  const isAddonItem = (item: any) => {
    if (item.type === 'addon') return true
    const noMainShape = !(item.size && String(item.size).trim()) && (!item.ingredients || !Array.isArray(item.ingredients) || item.ingredients.length === 0)
    const hasName = item.name != null && String(item.name).trim() !== ''
    const noIds = item.product_id == null && item.preset_id == null
    return hasName && noIds && noMainShape
  }
  const rawMain = rawItems.filter((item: any) => !isAddonItem(item))
  const rawAddons = rawItems.filter((item: any) => isAddonItem(item))
  const shared = sharedChoices(order, rawMain)

  // Apply order-level fallbacks only to main items (so add-ons never inherit main item's size/ingredients)
  const mainItems = rawMain.map((item: any) => ({
    name: item.name || '',
    size: item.size || order.size || '',
    quantity: item.quantity || order.quantity || 1,
    ingredients: (item.ingredients && Array.isArray(item.ingredients) && item.ingredients.length > 0)
      ? item.ingredients
      : (Array.isArray(shared.ingredients) && shared.ingredients.length > 0 ? shared.ingredients : []),
    spice_level: (item.spice_level && item.spice_level !== 'None' && item.spice_level !== 'none' && item.spice_level !== '')
      ? item.spice_level
      : (shared.spice_level && shared.spice_level !== 'None' && shared.spice_level !== 'none' && shared.spice_level !== '' ? shared.spice_level : 'None'),
    sauce: (item.sauce && item.sauce !== 'None' && item.sauce !== 'none' && item.sauce !== '')
      ? item.sauce
      : (shared.sauce && shared.sauce !== 'None' && shared.sauce !== 'none' && shared.sauce !== '' ? shared.sauce : 'None'),
    price: item.price || 0,
    product_display_name: item.product_display_name ?? null,
    product_label: item.product_label ?? null,
  }))

  // Add-ons: from standalone addon items (rawAddons) and from item.addons (website/WhatsApp parsed addons)
  const addonByName = new Map<string, { name: string; quantity: number; price: number }>()
  for (const item of rawAddons) {
    const name = (item.name || 'Add-on').trim() || 'Add-on'
    const qty = typeof item.quantity === 'number' ? item.quantity : parseInt(String(item.quantity), 10) || 1
    const price = typeof item.price === 'number' ? item.price : parseFloat(String(item.price)) || 0
    const existing = addonByName.get(name)
    if (existing) {
      existing.quantity += qty
      existing.price += price * qty
    } else {
      addonByName.set(name, { name, quantity: qty, price: price * qty })
    }
  }
  for (const item of rawMain) {
    const addons = item.addons && Array.isArray(item.addons) ? item.addons : []
    for (const a of addons) {
      const name = (a.name || 'Add-on').trim() || 'Add-on'
      const price = typeof a.price === 'number' ? a.price : parseFloat(String(a.price)) || 0
      const existing = addonByName.get(name)
      if (existing) {
        existing.quantity += 1
        existing.price += price
      } else {
        addonByName.set(name, { name, quantity: 1, price })
      }
    }
  }
  const addonOnlyItems = Array.from(addonByName.values())

  // Parse drinks
  let drinks: any[] = []
  try {
    if (order.drinks) {
      if (typeof order.drinks === 'string') {
        drinks = JSON.parse(order.drinks)
      } else if (Array.isArray(order.drinks)) {
        drinks = order.drinks
      }
    }
    drinks = drinks.map((drink: any) => ({
      ...drink,
      name: drink.name ? drink.name.replace(/^,\s*/, '').trim() : 'Drink'
    }))
  } catch (error) {
    console.error('Error parsing drinks:', error)
    drinks = []
  }

  const spiceLevel = getSpiceLevel(order.spice_level)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="left-auto right-0 top-0 block h-dvh max-h-dvh w-full max-w-full translate-x-0 translate-y-0 overflow-y-auto p-3 pt-12 sm:max-w-[640px] sm:rounded-none sm:p-6 sm:pt-12 data-[state=closed]:!slide-out-to-right data-[state=open]:!slide-in-from-right">
        <DialogHeader className="relative">
          <DialogTitle className="text-xl sm:text-2xl md:text-3xl font-bold mb-4 pr-32 sm:pr-0">
            Order #{order.id}
          </DialogTitle>
          {/* Chat button - positioned absolutely to always be visible */}
          <Button
            onClick={() => {
              if (onOpenChat && order) {
                onOpenChat(order.wa_id, order.profile_name, order.id)
              }
            }}
            variant="default"
            className="absolute top-0 right-0 flex items-center gap-2 bg-brand hover:bg-brand-dark text-white shadow-lg"
            size="sm"
          >
            <MessageSquare className="h-4 w-4" />
            <span className="hidden sm:inline whitespace-nowrap">Chat with Customer</span>
            <span className="sm:hidden">Chat</span>
          </Button>
        </DialogHeader>

        <div className="space-y-6">
          <div className="text-[15px]">
            <b>{order.profile_name || "Unknown"}</b>{" "}
            <span className="text-gray-600">· {phoneOf(order) || "No phone number"}{emailOf(order) && ` · ${emailOf(order)}`} · {order.customer_total_orders || 0} orders</span>
            <div className="mt-1 text-gray-600">Ordered {new Date(order.created_at).toLocaleString()}</div>
            <div className="mt-1 text-xl font-extrabold text-green-700">{formatCurrency(calculateOrderTotal(order))}</div>
          </div>

          {/* Drive & Pick / Coffee order: Pickup type + PAID / CUSTOMER HERE */}
          {(order.pickup_type || order.customer_here_at) && (
            <div className="bg-amber-50 rounded-lg p-4 border-2 border-amber-300 flex flex-wrap items-center gap-3">
              {order.pickup_type && (
                <Badge variant="secondary" className="text-sm">
                  Pickup: {order.pickup_type === 'bring_to_street' ? 'Bring to Street' : order.pickup_type === 'i_will_pick' ? 'I Will Pick' : order.pickup_type}
                </Badge>
              )}
              {order.payment_status === 'paid' && (
                <Badge className="bg-green-600">PAID</Badge>
              )}
              {order.customer_here_at && (
                <Badge className="bg-orange-600 text-lg px-4 py-1">CUSTOMER HERE</Badge>
              )}
            </div>
          )}

          {/* Scheduled delivery (when order is scheduled) */}
          {order.scheduled_delivery_at && (
            <div className="bg-gradient-to-r from-amber-50 to-orange-50 rounded-lg p-4 border-2 border-amber-300 shadow-md">
              <div className="flex items-center gap-2 mb-2">
                <Calendar className="h-5 w-5 text-amber-600" />
                <h4 className="font-bold text-amber-900 text-base sm:text-lg">📅 Scheduled delivery</h4>
              </div>
              <p className="text-amber-800 font-medium">
                {new Date(order.scheduled_delivery_at).toLocaleDateString(undefined, { dateStyle: "medium" })} at {new Date(order.scheduled_delivery_at).toLocaleTimeString(undefined, { timeStyle: "short" })}
              </p>
              <p className="text-amber-700 text-sm mt-1">Customer requested this preferred delivery time.</p>
            </div>
          )}

          {/* Food Items - Large Format for Kitchen (add-ons are shown in one line, not as separate items) */}
          <div className="bg-white rounded-lg p-6 border-2 border-gray-200">
            <h3 className="text-2xl font-bold mb-6 flex items-center gap-2">
              <Utensils className="h-6 w-6" />
              Food Items
            </h3>

            {/* Single line for all add-ons (e.g. Chips, Extra cheese) */}
            {addonOnlyItems.length > 0 && (
              <div className="mb-6 p-4 bg-amber-50 rounded-lg border-2 border-amber-200">
                <div className="text-sm font-semibold text-amber-800 mb-2">Add-ons</div>
                <div className="flex flex-wrap gap-2">
                  {addonOnlyItems.map((row: { name: string; quantity: number; price: number }) => (
                    <span key={row.name} className="inline-flex items-center px-3 py-1 rounded-full bg-amber-200 text-amber-900 font-medium">
                      {row.name}{row.quantity > 1 ? ` ×${row.quantity}` : ''}
                      {row.price > 0 ? ` (${Number(row.price).toLocaleString()} RWF)` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}
            
            {mainItems.map((item: any, idx: number) => {
              const itemIngredients: string[] = Array.isArray(item.ingredients) && item.ingredients.length > 0
                ? item.ingredients
                : (Array.isArray(shared.ingredients) && shared.ingredients.length > 0
                    ? shared.ingredients
                    : [])
              
              const coffeeParsed = parseCoffeeItem ? parseCoffeeItem(item) : { isCoffee: false, type: '', sugarDisplay: '' }
              let rawSize = item.size || order.size
              if (!rawSize || rawSize === 'N/A' || rawSize.trim() === '') {
                rawSize = order.size
              }
              const productName = getBreadChoice(rawSize, item)
              const displaySize = getSizeDisplayName(productName)
              // Prefer saved product_label (e.g. "Medium Sandwich", "Light Twister (Wrap)", "Ultimate Combo (Large Sandwich)")
              const productTypeLabel = withoutRepeat(item.product_label
                || (item.product_display_name ? `${item.name || displaySize} (${item.product_display_name})` : null)
                || (coffeeParsed.isCoffee ? coffeeParsed.type : displaySize)
                || "")
              
              let itemSpice = (item.spice_level && item.spice_level !== 'None' && item.spice_level !== 'none' && item.spice_level !== '')
                ? item.spice_level
                : (shared.spice_level && shared.spice_level !== 'None' && shared.spice_level !== 'none' && shared.spice_level !== ''
                    ? shared.spice_level
                    : 'None')
              itemSpice = itemSpice.split('Drinks:')[0].split('🥤')[0].trim()
              
              let itemSauce = (item.sauce && item.sauce !== 'None' && item.sauce !== 'none' && item.sauce !== '')
                ? item.sauce
                : (shared.sauce && shared.sauce !== 'None' && shared.sauce !== 'none' && shared.sauce !== ''
                    ? shared.sauce
                    : 'None')
              itemSauce = itemSauce
                .replace(/\s*[A-Za-z\s]+Wrap\s*x\d+.*?Price.*?RWF.*?/gi, '')
                .replace(/\s*[A-Za-z\s]+Sandwich\s*x\d+.*?Price.*?RWF.*?/gi, '')
                .replace(/\s*Price\s*[\d,]+\s*RWF.*?/gi, '')
                .replace(/\s*Total\s*[\d,]+\s*RWF.*?/gi, '')
                .replace(/\s*x\d+.*?/gi, '')
                .replace(/\s*Ingredients.*?$/gi, '')
                .split('Drinks:')[0]
                .split('🥤')[0]
                .split('Food Total:')[0]
                .split('Delivery:')[0]
                .replace(/\s*(Regular|Fresh|Signature)\s+Wrap\s*/gi, '')
                .replace(/\s*(Large|Medium|Small)\s+Sandwich\s*/gi, '')
                .replace(/\s*Shawarma\s*(Pro\s+Max)?\s*/gi, '')
                .replace(/[^\w\s-]/g, '')
                .replace(/\s+/g, ' ')
                .trim()
              
              if (!itemSauce || itemSauce === '') {
                itemSauce = 'None'
              }

              const itemSpiceLevel = getSpiceLevel(itemSpice)

              return (
                <div key={idx} className="mb-8 p-6 bg-gradient-to-br from-blue-50 to-green-50 rounded-xl border-2 border-blue-300">
                  <div className="flex items-center justify-between mb-4">
                    <div className="text-3xl font-bold text-gray-800">
                      Item #{idx + 1} - {productTypeLabel}
                    </div>
                    <div className="text-2xl font-bold text-green-600">
                      ×{item.quantity || order.quantity || 1}
                    </div>
                  </div>

                  {/* Coffee: Sugar (teaspoons) */}
                  {coffeeParsed.isCoffee && (
                    <div className="mb-6 p-4 bg-amber-50 rounded-lg border-2 border-amber-300">
                      <div className="text-xl font-bold text-amber-800">{coffeeParsed.sugarDisplay}</div>
                    </div>
                  )}

                  {/* Ingredients - Large and Easy to Read with Images */}
                  <div className="mb-6">
                    <div className="text-2xl font-bold text-gray-800 mb-4 flex items-center gap-2">
                      <Utensils className="h-6 w-6" />
                      Ingredients:
                    </div>
                    
                    {itemIngredients.length > 0 ? (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {itemIngredients.map((ing: string, ingIdx: number) => {
                          const ingredientName = ing.replace(/-/g, ' ').trim()
                          const style = getIngredientStyle(ingredientName)
                          
                          return (
                            <div
                              key={ingIdx}
                              className={`${style.bgColor} ${style.textColor} rounded-xl sm:rounded-2xl shadow-lg sm:shadow-2xl ${style.shadow} hover:shadow-3xl hover:scale-105 transition-all duration-300 flex items-center justify-center min-h-[72px] p-2 border-2 border-black/10 overflow-hidden`}
                            >
                              <div className="text-center w-full px-2">
                                <div className={`break-words text-lg font-extrabold capitalize leading-tight`}
                                  style={{
                                    textShadow: style.textColor === 'text-white' 
                                      ? '2px 2px 4px rgba(0,0,0,0.5), 0 0 8px rgba(0,0,0,0.3)' 
                                      : '1px 1px 2px rgba(0,0,0,0.2)'
                                  }}
                                  title={ingredientName}
                                >
                                  {ingredientName}
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="text-gray-500 text-xl italic bg-gray-50 p-4 rounded-lg">No ingredients listed</div>
                    )}
                  </div>

                  {/* Spice and Sauce - Large Format */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white p-6 rounded-lg border-2 border-orange-300 shadow-md">
                      <div className="text-xl font-bold text-gray-800 mb-3 flex items-center gap-2">
                        {itemSpiceLevel.icon}
                        Spice Level
                      </div>
                      <div className={`text-3xl font-bold capitalize ${itemSpiceLevel.color.replace('bg-', 'text-').replace('text-', '')}`}>
                        {itemSpice}
                      </div>
                    </div>
                    <div className="bg-white p-6 rounded-lg border-2 border-blue-300 shadow-md">
                      <div className="text-xl font-bold text-gray-800 mb-3 flex items-center gap-2">
                        <Droplets className="h-6 w-6" />
                        Sauce
                      </div>
                      <div className="text-3xl font-bold capitalize">
                        {itemSauce !== 'None' ? itemSauce.replace('-', ' ') : 'None'}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Drinks */}
          {drinks.length > 0 && (
            <div className="bg-white rounded-lg p-6 border-2 border-gray-200">
              <h3 className="text-2xl font-bold mb-4 flex items-center gap-2">
                <span className="text-2xl">🥤</span>
                Drinks
              </h3>
              <div className="space-y-3">
                {drinks.map((drink: any, idx: number) => (
                  <div key={idx} className="bg-blue-50 p-4 rounded-lg border-2 border-blue-200">
                    <div className="flex items-center justify-between">
                      <div className="text-xl font-semibold">{drink.name || 'Drink'}</div>
                      <div className="text-lg text-gray-600">×{drink.quantity || 1}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Delivery location */}
          {!order.pickup_type && hasDeliveryLocation(order) && (() => {
            const parsed = parseCoordinates(order.delivery_info || "")
            const latitude = order.delivery_latitude ?? parsed.latitude
            const longitude = order.delivery_longitude ?? parsed.longitude
            const address = order.delivery_address || parsed.address || order.delivery_info
            return (
              <div className="space-y-3 rounded-lg border-2 border-blue-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xl font-bold">Delivery location</h3>
                  <Button type="button" variant="outline" className="min-h-[44px]" onClick={() => onCopyAddress?.(order)}>
                    Copy address
                  </Button>
                </div>
                <div className="break-words text-[15px]">{address}</div>
                {latitude != null && longitude != null && !isNaN(latitude) && !isNaN(longitude) && (
                  <DeliveryMap id={order.id} latitude={latitude} longitude={longitude} address={address} height="260px" zoom={15} />
                )}
              </div>
            )
          })()}

          {/* Preset Info */}
          {order.preset_name && (
            <div className="bg-gradient-to-r from-purple-50 to-pink-50 rounded-lg p-6 border-2 border-purple-200">
              <div className="text-xl font-bold mb-2">Preset Order: {order.preset_name}</div>
            </div>
          )}

          {/* Coupon Section */}
          {(displayCouponCode || loadingCoupon) && (
            <div className={`rounded-lg p-5 border-2 ${
              couponVerifyStatus === 'valid' ? 'bg-green-50 border-green-400' :
              couponVerifyStatus === 'invalid' ? 'bg-red-50 border-red-400' :
              'bg-amber-50 border-amber-300'
            }`}>
              <h3 className="text-xl font-bold mb-3 flex items-center gap-2">
                <Tag className="h-5 w-5" />
                Coupon Applied by Customer
                {loadingCoupon && <RefreshCw className="h-4 w-4 animate-spin text-amber-600" />}
              </h3>
              {displayCouponCode && (
              <div className="flex flex-wrap items-start gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-semibold text-gray-600">Coupon Code:</span>
                    <span className="font-mono font-bold text-lg tracking-widest">{displayCouponCode}</span>
                  </div>
                  {displayCouponDiscount != null && displayCouponDiscount > 0 && (
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-semibold text-gray-600">Claimed Discount:</span>
                      <span className="font-bold text-green-700">
                        -{displayCouponDiscount.toLocaleString()} RWF
                      </span>
                    </div>
                  )}
                  {order.food_total != null && displayCouponDiscount != null && displayCouponDiscount > 0 && (
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-semibold text-gray-600">Order Total After Coupon:</span>
                      <span className="font-bold">
                        {order.food_total.toLocaleString()} RWF
                      </span>
                    </div>
                  )}
                  {displayCouponRedeemStatus && (
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-gray-600">Redeem Status:</span>
                      <span className={`text-sm font-medium px-2 py-0.5 rounded-full ${
                        displayCouponRedeemStatus === 'success' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                      }`}>{displayCouponRedeemStatus}</span>
                    </div>
                  )}

                  {/* Verify result display */}
                  {couponVerifyStatus === 'valid' && couponVerifyResult && (
                    <div className="mt-3 p-3 bg-green-100 rounded-lg border border-green-400 space-y-1">
                      <div className="flex items-center gap-2 font-bold text-green-800">
                        <ShieldCheck className="h-5 w-5" />
                        Coupon VERIFIED and REDEEMED ✓
                      </div>
                      <div className="text-sm text-green-900">
                        Type: {couponVerifyResult.coupon_type === 'percentage' ? `Percentage (${couponVerifyResult.discount_percentage}%)` : 'Fixed amount'}
                      </div>
                      <div className="text-sm text-green-900 font-semibold">
                        Verified discount: -{couponVerifyResult.discount_amount.toLocaleString()} RWF
                      </div>
                      <div className="text-sm text-green-900">
                        Payable after discount: {couponVerifyResult.final_amount.toLocaleString()} RWF
                      </div>
                    </div>
                  )}

                  {couponVerifyStatus === 'invalid' && couponVerifyResult && (
                    <div className="mt-3 p-3 bg-red-100 rounded-lg border border-red-400 space-y-1">
                      <div className="flex items-center gap-2 font-bold text-red-800">
                        <ShieldX className="h-5 w-5" />
                        Coupon REJECTED — do not apply discount
                      </div>
                      <div className="text-sm text-red-900">
                        {couponVerifyResult.error}
                      </div>
                    </div>
                  )}
                </div>

                {/* Re-verify button */}
                <div className="flex-shrink-0">
                  <Button
                    onClick={handleReverifyCoupon}
                    disabled={couponVerifyStatus === 'loading'}
                    variant="outline"
                    className={`flex items-center gap-2 font-semibold ${
                      couponVerifyStatus === 'valid'
                        ? 'border-green-500 text-green-700 hover:bg-green-50'
                        : couponVerifyStatus === 'invalid'
                        ? 'border-red-500 text-red-700 hover:bg-red-50'
                        : 'border-amber-500 text-amber-700 hover:bg-amber-50'
                    }`}
                  >
                    <RefreshCw className={`h-4 w-4 ${couponVerifyStatus === 'loading' ? 'animate-spin' : ''}`} />
                    {couponVerifyStatus === 'loading'
                      ? 'Verifying...'
                      : couponVerifyStatus === 'valid'
                      ? 'Re-verify'
                      : couponVerifyStatus === 'invalid'
                      ? 'Re-verify'
                      : 'Verify on Live Server'}
                  </Button>
                  <p className="text-xs text-gray-500 mt-1 max-w-[150px] text-center">
                    Check this coupon is real and not invented
                  </p>
                </div>
              </div>
              )}
            </div>
          )}

          {/* Rider Assignment Section - Always visible except when delivered */}
          {order && order.status !== 'delivered' && (
          <div className="bg-gradient-to-r from-blue-50 to-cyan-50 rounded-lg p-6 border-2 border-blue-200 mt-6 sticky top-0 z-10">
            <h3 className="text-2xl font-bold mb-4 flex items-center gap-2">
              <Truck className="h-6 w-6" />
              Delivery Rider Assignment
            </h3>
            
            {/* Current Rider Info - Show if rider is assigned (from order prop or local state) */}
            {((order.rider_name || order.rider_phone) || (riderName || riderPhone)) && (
              <div className="mb-4 p-4 bg-white rounded-lg border border-blue-300">
                <div className="text-sm font-semibold text-gray-600 mb-2">Current Rider:</div>
                <div className="flex items-center gap-4 flex-wrap">
                  {(order.rider_name || riderName) && (
                    <div className="flex items-center gap-2">
                      <User className="h-4 w-4 text-blue-600" />
                      <span className="font-semibold">{order.rider_name || riderName}</span>
                    </div>
                  )}
                  {(order.rider_phone || riderPhone) && (
                    <div className="flex items-center gap-2">
                      <Phone className="h-4 w-4 text-blue-600" />
                      <span>{order.rider_phone || riderPhone}</span>
                    </div>
                  )}
                </div>
                {(order.rider_assigned_at || (order.rider_name || riderName)) && (
                  <div className="mt-2 text-xs text-gray-500">
                    {order.rider_assigned_at ? (
                      <>Assigned: {new Date(order.rider_assigned_at).toLocaleString()}</>
                    ) : (
                      <>Rider assigned (time not available)</>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Delivery Status */}
            {order.delivered_at && (
              <div className="mb-4 p-4 bg-green-50 rounded-lg border border-green-300">
                <div className="flex items-center gap-2 text-green-700 font-semibold mb-3">
                  <CheckCircle className="h-5 w-5" />
                  <span className="text-lg">Order Delivered</span>
                </div>
                <div className="text-sm text-gray-700 space-y-2">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-green-600" />
                    <span className="font-semibold">Delivered at:</span>
                    <span>{new Date(order.delivered_at).toLocaleString()}</span>
                  </div>
                  {order.rider_assigned_at && (
                    <div className="flex items-center gap-2">
                      <Truck className="h-4 w-4 text-green-600" />
                      <span className="font-semibold">Rider assigned at:</span>
                      <span>{new Date(order.rider_assigned_at).toLocaleString()}</span>
                    </div>
                  )}
                  {order.rider_assigned_at && order.delivered_at && (
                    (() => {
                      const deliveryTimeMs = new Date(order.delivered_at).getTime() - new Date(order.rider_assigned_at).getTime();
                      const deliveryTimeMinutes = Math.round(deliveryTimeMs / (1000 * 60));
                      const deliveryTimeHours = Math.floor(deliveryTimeMinutes / 60);
                      const remainingMinutes = deliveryTimeMinutes % 60;
                      const timeDisplay = deliveryTimeHours > 0 
                        ? `${deliveryTimeHours}h ${remainingMinutes}m`
                        : `${deliveryTimeMinutes} minutes`;
                      
                      return (
                        <div className="mt-3 pt-3 border-t border-green-200">
                          <div className="flex items-center gap-2 text-base font-bold text-green-800">
                            <Clock className="h-5 w-5" />
                            <span>Total Delivery Time: {timeDisplay}</span>
                          </div>
                          <div className="text-xs text-gray-600 mt-1">
                            From assignment to delivery completion
                          </div>
                        </div>
                      );
                    })()
                  )}
                </div>
                {order.delivery_comment && (
                  <div className="mt-3 pt-3 border-t border-green-200">
                    <div className="text-sm font-semibold text-gray-700 mb-1">Delivery Comment:</div>
                    <div className="text-sm text-gray-600 bg-white p-2 rounded border border-green-200">
                      {order.delivery_comment}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Rider Assignment Form - Only show if no rider assigned or user wants to change */}
            {showRiderForm ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="riderName">Rider Name</Label>
                    <Input
                      id="riderName"
                      value={riderName}
                      onChange={(e) => setRiderName(e.target.value)}
                      placeholder="Enter rider name"
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="riderPhone">Rider Phone</Label>
                    <Input
                      id="riderPhone"
                      value={riderPhone}
                      onChange={(e) => setRiderPhone(e.target.value)}
                      placeholder="Enter rider phone number"
                      className="bg-white"
                    />
                  </div>
                </div>
                
                <div className="flex gap-2">
                  <Button
                    onClick={async () => {
                      if (!riderName || !riderPhone) {
                        console.error("❌ Rider name or phone is missing");
                        return;
                      }
                      if (!onUpdateOrder) {
                        console.error("❌ onUpdateOrder function is not provided");
                        return;
                      }
                      if (!order || !order.id) {
                        console.error("❌ Order or order.id is missing");
                        return;
                      }
                      
                      console.log(`🚴 Starting rider assignment for order ${order.id}:`, {
                        riderName,
                        riderPhone,
                        orderStatus: order.status,
                        hasOnUpdateOrder: !!onUpdateOrder
                      });
                      
                      setIsAssigningRider(true)
                      try {
                        console.log(`📤 Calling onUpdateOrder with:`, {
                          orderId: order.id,
                          status: order.status,
                          riderName,
                          riderPhone
                        });
                        
                        await onUpdateOrder(order.id, order.status, riderName, riderPhone)
                        
                        console.log(`✅ onUpdateOrder completed successfully`);
                        
                        // Update order object to reflect the change immediately
                        if (order) {
                          order.rider_name = riderName
                          order.rider_phone = riderPhone
                          order.rider_assigned_at = new Date().toISOString()
                          console.log(`📝 Updated local order object:`, {
                            rider_name: order.rider_name,
                            rider_phone: order.rider_phone,
                            rider_assigned_at: order.rider_assigned_at
                          });
                        }
                        // Hide form and show rider info
                        setShowRiderForm(false)
                        // Clear form fields
                        setRiderName("")
                        setRiderPhone("")
                        // Notify parent to refresh order list immediately (force refresh)
                        if (onOrderUpdated) {
                          console.log(`🔄 Calling onOrderUpdated(true) to force refresh`);
                          // Call with force flag to bypass debounce
                          onOrderUpdated(true)
                        } else {
                          console.warn("⚠️ onOrderUpdated is not provided");
                        }
                      } catch (error) {
                        console.error("❌ Failed to assign rider:", error)
                        alert(`Failed to assign rider: ${error instanceof Error ? error.message : String(error)}`)
                      } finally {
                        setIsAssigningRider(false)
                      }
                    }}
                    disabled={!riderName || !riderPhone || isAssigningRider}
                    className="bg-brand hover:bg-brand-dark"
                  >
                    <Truck className="h-4 w-4 mr-2" />
                    {isAssigningRider ? "Assigning..." : "Assign Rider"}
                  </Button>
                </div>
              </div>
            ) : (
              /* Show edit button if rider is assigned OR if we have rider data in local state */
              ((order.rider_name || order.rider_phone) || (riderName || riderPhone)) && (
                <div className="flex gap-2">
                  <Button
                    onClick={() => {
                      // Pre-fill form with current rider info (from order prop or local state)
                      setRiderName(order.rider_name || riderName || "")
                      setRiderPhone(order.rider_phone || riderPhone || "")
                      // Show form to allow editing
                      setShowRiderForm(true)
                      console.log("📝 Opening rider form with:", {
                        riderName: order.rider_name || riderName,
                        riderPhone: order.rider_phone || riderPhone
                      })
                    }}
                    variant="outline"
                    className="bg-white hover:bg-gray-50"
                  >
                    <Truck className="h-4 w-4 mr-2" />
                    Change Rider
                  </Button>
                </div>
              )
            )}

            {/* Mark as Delivered Section */}
            {order.status !== 'delivered' && (
              <div className="mt-6 pt-6 border-t border-blue-300">
                <h4 className="text-lg font-semibold mb-3 flex items-center gap-2">
                  <Package className="h-5 w-5" />
                  Mark as Delivered
                </h4>
                <div className="space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor="deliveryComment">Delivery Comment (Optional)</Label>
                    <Textarea
                      id="deliveryComment"
                      value={deliveryComment}
                      onChange={(e) => setDeliveryComment(e.target.value)}
                      placeholder="Add any notes about the delivery..."
                      className="bg-white min-h-[80px]"
                    />
                  </div>
                  <Button
                    onClick={async () => {
                      if (!onUpdateOrder) return
                      setIsMarkingDelivered(true)
                      try {
                        await onUpdateOrder(order.id, "delivered", undefined, undefined, deliveryComment)
                        if (onOrderUpdated) {
                          onOrderUpdated(true)
                        }
                        onOpenChange(false)
                      } catch (error) {
                        console.error("Failed to mark as delivered:", error)
                      } finally {
                        setIsMarkingDelivered(false)
                      }
                    }}
                    disabled={isMarkingDelivered}
                    className="w-full bg-brand hover:bg-brand-dark"
                  >
                    <CheckCircle className="h-4 w-4 mr-2" />
                    {isMarkingDelivered ? "Marking..." : "Mark as Delivered"}
                  </Button>
                </div>
              </div>
            )}
          </div>
          )}
        </div>
      </DialogContent>
      
    </Dialog>
  )
}
