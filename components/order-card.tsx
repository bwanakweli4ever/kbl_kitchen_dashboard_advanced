"use client"

import type { ReactNode } from "react"
import { ClipboardList, MessageSquare, UserRound } from "lucide-react"
import type { Order } from "@/hooks/use-real-time-orders"
import { emailOf, phoneOf } from "@/lib/contact"

export type CardItem = {
  quantity: number
  name: string
  details?: string
  /** What goes in it: ingredients, or for a deal each product ("1 x KBL Tacos"). */
  parts?: string[]
  spice?: string
  sauce?: string
}

/** "Tacos and drinks (Tacos and drinks)" is saved when the product and its size share a name. */
export function withoutRepeat(name: string) {
  const match = name.trim().match(/^(.+?)\s*\((.+)\)$/)
  return match && match[1].trim().toLowerCase() === match[2].trim().toLowerCase() ? match[1].trim() : name
}

const isChosen = (value: unknown) =>
  Array.isArray(value) ? value.length > 0 : !!value && !["", "none"].includes(String(value).trim().toLowerCase())

/**
 * The order itself also stores ingredients, sauce and spice, copied from its first item. They may fill
 * a gap only when there is one item, or when no item has its own: otherwise a tacos deal would show
 * the sauce chosen for the sandwich next to it.
 */
export function sharedChoices(order: Order, items: any[]): Pick<Order, "ingredients" | "sauce" | "spice_level"> {
  const usable = (field: "ingredients" | "sauce" | "spice_level") => items.length === 1 || !items.some((item) => isChosen(item[field]))
  return {
    ingredients: usable("ingredients") ? order.ingredients : [],
    sauce: usable("sauce") ? order.sauce : "None",
    spice_level: usable("spice_level") ? order.spice_level : "None",
  }
}

const COUNTED = /^(\d+)\s*[x×]\s*(.+)$/i

function hasRealName(name?: string | null) {
  return !["", "unknown", "customer", "unknown customer"].includes((name || "").trim().toLowerCase())
}

export function isPickupOrder(order: Order) {
  return !!order.pickup_type || /pick\s*-?\s*up/i.test(order.delivery_info || "")
}

export function isOrderPaid(order: Order) {
  const status = (order.payment_status || "").toLowerCase()
  return status === "paid" || status === "received" || !!order.payment_received_at
}

export function hasDeliveryLocation(order: Order) {
  if (order.delivery_latitude != null && order.delivery_longitude != null) return true
  const info = (order.delivery_info || "").trim().toLowerCase()
  return !["", "none", "location shared", "to be arranged with delivery person"].includes(info)
}

/** The app adds the customer's car to the pickup: "Bring to Street: White RAV4". */
export function carOf(order: Order) {
  return (order.delivery_address || order.delivery_info || "").match(/^Bring to Street:\s*(.+)$/i)?.[1]
}

function typeLabel(order: Order) {
  if (order.pickup_type === "bring_to_street") {
    const car = carOf(order)
    return car ? `Bring to car: ${car}` : "Pickup — bring to street"
  }
  if (order.pickup_type === "i_will_pick") return "Pickup — I will pick"
  return isPickupOrder(order) ? "Pickup" : "Delivery"
}

function visitsLabel(count: number) {
  if (!count || count <= 1) return "1st order"
  const tens = count % 100
  const suffix = tens >= 11 && tens <= 13 ? "th" : ["th", "st", "nd", "rd"][count % 10] || "th"
  return `${count}${suffix} order`
}

/** "alex bwana" -> "AB", "Alex" -> "A". Empty when the name has no letters, such as only emoji. */
function initialsOf(name: string) {
  const words = name.split(/\s+/).map((word) => word.match(/\p{L}/u)?.[0]).filter(Boolean) as string[]
  return (words.length > 1 ? words[0] + words[words.length - 1] : words[0] || "").toUpperCase()
}

// All dark enough for white letters
const AVATAR_COLOURS = ["#1D4ED8", "#B91C1C", "#047857", "#7E22CE", "#9A3412", "#0E7490", "#BE185D", "#4D5B13"]

/** The same customer always gets the same colour, so staff recognise regulars at a glance. */
function avatarColour(key: string) {
  let sum = 0
  for (const char of key) sum = (sum * 31 + char.charCodeAt(0)) >>> 0
  return AVATAR_COLOURS[sum % AVATAR_COLOURS.length]
}

const chip = "inline-flex items-center rounded-full px-2.5 py-1 text-[13px] font-semibold"
const smallButton =
  "inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[10px] border border-[#C9D3CB] bg-white px-2 text-[15px] font-semibold text-[#13201A] hover:bg-[#F0F5F0] disabled:opacity-60"

export function OrderCard({
  order,
  items,
  ago,
  total,
  discountNote,
  priceWarning,
  statusNote,
  isNew,
  step,
  busy,
  coupon,
  onStep,
  onDetails,
  onChat,
  onMarkPaid,
  onAskLocation,
  onAskPhone,
  askedPhone,
  onCopyAddress,
  changeStatus,
}: {
  order: Order
  items: CardItem[]
  ago: string
  total: string
  discountNote?: string
  priceWarning?: string
  statusNote?: string
  isNew: boolean
  step: { label: string; className: string } | null
  busy: boolean
  coupon?: { state: string; tone: "neutral" | "good" | "bad"; buttonLabel: string; disabled: boolean; onCheck: () => void }
  onStep: () => void
  onDetails: () => void
  onChat: () => void
  onMarkPaid: () => void
  onAskLocation: () => void
  onAskPhone: () => void
  askedPhone?: "sending" | "sent" | "not_notified"
  onCopyAddress: () => void
  changeStatus: ReactNode
}) {
  const paid = isOrderPaid(order)
  const pickup = isPickupOrder(order)
  const border = order.customer_here_at ? "border-orange-700" : isNew ? "border-orange-300" : "border-[#DDE4DE]"
  const address = order.delivery_address || order.delivery_info
  const phone = phoneOf(order)
  const email = phone ? "" : emailOf(order)
  const named = hasRealName(order.profile_name)
  const initials = named ? initialsOf(order.profile_name) : ""

  return (
    <article id={`order-${order.id}`} className={`flex scroll-mt-4 flex-col gap-2.5 rounded-xl border-2 bg-white p-3.5 ${border}`}>
      {/* Who ordered comes first: staff call customers by name */}
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-[22px] font-extrabold text-white"
          style={{ backgroundColor: avatarColour(phoneOf({ wa_id: order.wa_id }) || order.wa_id || order.profile_name || "") }}
        >
          {initials || <UserRound className="h-7 w-7" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="break-words text-[28px] font-extrabold leading-[1.1]">{named ? order.profile_name : phone || email || "No name given"}</div>
          <div className="mt-1 text-[15px] font-semibold text-[#4A5A50]">
            {visitsLabel(order.customer_total_orders)}
            {named && phone && (
              <>
                {" · "}
                <a href={`tel:${phone}`} className="underline-offset-2 hover:underline">
                  {phone}
                </a>
              </>
            )}
            {named && email && <span className="block break-all">{email}</span>}
          </div>
        </div>
      </div>

      {!phone && (
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-orange-300 bg-orange-50 px-2.5 py-2 text-sm">
          <span className="min-w-0 flex-1 text-orange-900">
            <b className="block">No phone number</b>
            {askedPhone === "sent" && "Asked. It will show here when they reply."}
            {askedPhone === "not_notified" && "Asked in the app chat, but their phone got no notification. They will see it when they open the chat."}
          </span>
          <button type="button" className={smallButton} disabled={askedPhone === "sending"} onClick={onAskPhone}>
            {askedPhone === "sending" ? "Sending…" : askedPhone ? "Ask again" : "Ask for phone number"}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-baseline gap-2 border-t border-[#DDE4DE] pt-2.5">
        <span className="text-xl font-extrabold">#{order.id}</span>
        <span className="text-sm font-semibold text-[#4A5A50]" title={new Date(order.created_at).toLocaleString()}>
          {ago}
        </span>
        <span className="ml-auto text-lg font-extrabold text-brand">{total}</span>
      </div>
      {discountNote && <div className="-mt-2 text-right text-[13px] text-[#4A5A50]">{discountNote}</div>}
      {priceWarning && (
        <div role="note" className="rounded-[10px] border border-red-300 bg-red-50 px-2.5 py-2 text-sm font-semibold text-red-800">
          {priceWarning}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        <span className={`${chip} bg-indigo-50 text-blue-900`}>{typeLabel(order)}</span>
        <span className={`${chip} ${paid ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900"}`}>
          {paid ? "Paid" : "Not paid yet"}
        </span>
        {order.customer_here_at && <span className={`${chip} bg-orange-700 text-white`}>Customer is here</span>}
        {order.scheduled_delivery_at && (
          <span className={`${chip} bg-amber-100 text-amber-900`}>
            Scheduled{" "}
            {new Date(order.scheduled_delivery_at).toLocaleString([], {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        )}
        {statusNote && <span className={`${chip} bg-purple-100 text-purple-900`}>{statusNote}</span>}
      </div>

      <ul className="flex flex-col divide-y divide-[#DDE4DE] rounded-[10px] bg-[#F3F6F2] px-3">
        {items.length === 0 && <li className="py-2.5 text-base">No items found — open Details</li>}
        {items.map((item, index) => {
          const parts = item.parts || []
          const isDeal = parts.length > 0 && parts.every((part) => COUNTED.test(part))
          return (
            <li key={index} className="flex gap-2.5 py-2.5">
              <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg bg-[#13201A] px-1.5 text-lg font-extrabold text-white">
                {item.quantity}
                <span className="sr-only"> times</span>
              </span>
              <div className="min-w-0 flex-1 break-words">
                <div className="pt-0.5 text-lg font-extrabold leading-snug">{item.name}</div>
                {isDeal ? (
                  <ul className="mt-1 flex flex-col gap-0.5 text-base font-semibold">
                    {parts.map((part, partIndex) => {
                      const [, count, name] = part.match(COUNTED) as RegExpMatchArray
                      return (
                        <li key={partIndex}>
                          {count} × {name}
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  parts.length > 0 && <div className="mt-0.5 text-base">{parts.join(", ")}</div>
                )}
                {item.sauce && (
                  <div className="mt-0.5 text-base">
                    <b>Sauce:</b> {item.sauce}
                  </div>
                )}
                {item.spice && (
                  <div className="mt-0.5 text-base">
                    <b>Spice:</b> {item.spice}
                  </div>
                )}
                {item.details && <div className="text-[15px] text-[#4A5A50]">{item.details}</div>}
              </div>
            </li>
          )
        })}
      </ul>

      {order.coupon_code && coupon && (
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-amber-300 bg-amber-50 px-2.5 py-2 text-sm">
          <b className="break-all">Coupon {order.coupon_code}</b>
          <span
            className={coupon.tone === "good" ? "font-semibold text-green-800" : coupon.tone === "bad" ? "font-semibold text-red-700" : ""}
          >
            {coupon.state}
          </span>
          <button type="button" className={`${smallButton} ml-auto`} disabled={coupon.disabled} onClick={coupon.onCheck}>
            {coupon.buttonLabel}
          </button>
        </div>
      )}

      {!pickup &&
        (hasDeliveryLocation(order) ? (
          <div className="flex flex-wrap items-center gap-2 rounded-[10px] bg-[#F7F9F6] px-2.5 py-2 text-sm">
            <span className="min-w-0 flex-1 break-words">
              <b>Deliver to:</b> {address || "Pin shared — open Details for the map"}
            </span>
            <button type="button" className={smallButton} onClick={onCopyAddress}>
              Copy address
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-orange-300 bg-orange-50 px-2.5 py-2 text-sm">
            <b className="text-orange-900">No delivery location yet</b>
            <button type="button" className={`${smallButton} ml-auto`} onClick={onAskLocation}>
              Ask customer for location
            </button>
          </div>
        ))}

      {(order.rider_name || order.rider_phone) && (
        <div className="rounded-[10px] bg-blue-50 px-2.5 py-2 text-sm">
          <b>Rider:</b> {[order.rider_name, order.rider_phone].filter(Boolean).join(" · ")}
        </div>
      )}

      {step && (
        <button
          type="button"
          onClick={onStep}
          disabled={busy}
          className={`min-h-[60px] w-full rounded-xl px-4 text-lg font-bold text-white disabled:opacity-60 ${step.className}`}
        >
          {busy ? "Updating…" : step.label}
        </button>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={smallButton} onClick={onDetails}>
          <ClipboardList className="h-[18px] w-[18px]" aria-hidden="true" />
          Details
        </button>
        <button type="button" className={smallButton} onClick={onChat}>
          <MessageSquare className="h-[18px] w-[18px]" aria-hidden="true" />
          Chat
        </button>
        {!paid && (
          <button
            type="button"
            className={`${smallButton} !border-brand !text-brand`}
            disabled={busy}
            onClick={onMarkPaid}
          >
            Mark paid
          </button>
        )}
        <div className={paid ? "col-span-2" : ""}>{changeStatus}</div>
      </div>
    </article>
  )
}
