"use client"

import type { ReactNode } from "react"
import { ClipboardList, MessageSquare } from "lucide-react"
import type { Order } from "@/hooks/use-real-time-orders"

export type CardItem = { quantity: number; name: string; details: string }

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

function typeLabel(order: Order) {
  if (order.pickup_type === "bring_to_street") return "Pickup — bring to street"
  if (order.pickup_type === "i_will_pick") return "Pickup — I will pick"
  return isPickupOrder(order) ? "Pickup" : "Delivery"
}

function visitsLabel(count: number) {
  if (!count || count <= 1) return "1st order"
  const tens = count % 100
  const suffix = tens >= 11 && tens <= 13 ? "th" : ["th", "st", "nd", "rd"][count % 10] || "th"
  return `${count}${suffix} order`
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
  onCopyAddress: () => void
  changeStatus: ReactNode
}) {
  const paid = isOrderPaid(order)
  const pickup = isPickupOrder(order)
  const border = order.customer_here_at ? "border-orange-700" : isNew ? "border-orange-300" : "border-[#DDE4DE]"
  const address = order.delivery_address || order.delivery_info

  return (
    <article id={`order-${order.id}`} className={`flex scroll-mt-4 flex-col gap-2.5 rounded-xl border-2 bg-white p-3.5 ${border}`}>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-2xl font-extrabold">#{order.id}</span>
        <span className="text-sm font-semibold text-[#4A5A50]" title={new Date(order.created_at).toLocaleString()}>
          {ago}
        </span>
        <span className="ml-auto text-lg font-extrabold text-green-700">{total}</span>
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

      <div className="break-words text-[15px] font-semibold">
        {order.profile_name || "Unknown"}{" "}
        <span className="font-medium text-[#4A5A50]">· {visitsLabel(order.customer_total_orders)}</span>
      </div>

      <ul className="flex list-disc flex-col gap-1.5 rounded-[10px] bg-[#F7F9F6] py-2.5 pl-7 pr-3">
        {items.length === 0 && <li className="text-[15px]">No items found — open Details</li>}
        {items.map((item, index) => (
          <li key={index} className="text-[15px]">
            <b>
              {item.quantity}× {item.name}
            </b>
            {item.details && <div className="text-sm text-[#4A5A50]">{item.details}</div>}
          </li>
        ))}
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
            className={`${smallButton} !border-violet-300 !text-purple-800`}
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
