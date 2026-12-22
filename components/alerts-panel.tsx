"use client"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"

export type KitchenAlert = {
  id: string
  kind: "order" | "message"
  title: string
  detail?: string
  at: number
  orderId?: number
  waId?: string
  customerName?: string
}

export type AlertSoundControls = {
  soundEnabled: boolean
  setSoundEnabled: (value: boolean) => void
  soundReady: boolean
  permission: NotificationPermission | "unsupported"
  requestNotificationPermission: () => Promise<void>
  playTestSound: () => Promise<boolean>
}

/** Sound switch, test button and browser-alert permission. Used in the Alerts panel and in Shop settings. */
export function AlertControls({ controls }: { controls: AlertSoundControls }) {
  const { soundEnabled, setSoundEnabled, soundReady, permission, requestNotificationPermission, playTestSound } = controls
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm font-semibold text-gray-800">
          <Switch
            checked={soundEnabled}
            onCheckedChange={setSoundEnabled}
            className="data-[state=checked]:bg-green-700"
            aria-label="Alert sound"
          />
          Sound: {!soundEnabled ? "Off" : soundReady ? "On" : "Waiting for a tap"}
        </label>
        <Button type="button" variant="outline" className="ml-auto min-h-[44px]" onClick={() => void playTestSound()}>
          Play test sound
        </Button>
      </div>
      {permission === "default" && (
        <Button type="button" variant="outline" className="min-h-[44px]" onClick={() => void requestNotificationPermission()}>
          Allow browser alerts
        </Button>
      )}
      {permission === "denied" && (
        <p className="text-sm text-gray-600">
          Browser alerts are blocked for this site. The sound still works. To allow them, open the site settings next to the
          address bar.
        </p>
      )}
      {permission === "granted" && <p className="text-sm text-gray-600">Browser alerts are allowed on this device.</p>}
    </div>
  )
}

function agoLabel(at: number) {
  const minutes = Math.floor((Date.now() - at) / 60000)
  return minutes < 1 ? "just now" : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`
}

export function AlertsPanel({
  alerts,
  controls,
  onClose,
  onOpen,
  onDismiss,
  onClearAll,
}: {
  alerts: KitchenAlert[]
  controls: AlertSoundControls
  onClose: () => void
  onOpen: (alert: KitchenAlert) => void
  onDismiss: (id: string) => void
  onClearAll: () => void
}) {
  return (
    <div
      role="dialog"
      aria-label="Alerts"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
      className="fixed right-3 top-[76px] z-[45] flex max-h-[calc(100dvh-96px)] w-[min(380px,calc(100%-24px))] flex-col gap-3 overflow-y-auto rounded-2xl border border-gray-200 bg-white p-4 shadow-2xl sm:right-5"
    >
      <div className="flex items-center">
        <h2 className="flex-1 text-lg font-bold text-gray-900">Alerts</h2>
        <Button type="button" variant="outline" className="min-h-[40px]" onClick={onClose} autoFocus>
          Close
        </Button>
      </div>

      {alerts.length === 0 && (
        <p className="rounded-xl border-2 border-dashed border-gray-200 p-4 text-center text-sm text-gray-600">
          Nothing new. Orders and messages will show up here.
        </p>
      )}
      {alerts.map((alert) => (
        <div key={alert.id} className="flex items-stretch gap-2">
          <button
            type="button"
            onClick={() => onOpen(alert)}
            className={`min-w-0 flex-1 rounded-xl border px-3 py-2.5 text-left text-gray-900 ${
              alert.kind === "order"
                ? "border-orange-300 bg-orange-50 hover:bg-orange-100"
                : "border-blue-200 bg-blue-50 hover:bg-blue-100"
            }`}
          >
            <span className="block text-sm font-semibold">{alert.title}</span>
            {alert.detail && <span className="block truncate text-sm text-gray-700">{alert.detail}</span>}
            <span className="block text-xs text-gray-600">
              {agoLabel(alert.at)} · {alert.kind === "order" ? "open board" : "open chat"}
            </span>
          </button>
          <Button type="button" variant="outline" className="h-auto min-h-[44px]" onClick={() => onDismiss(alert.id)}>
            Dismiss
          </Button>
        </div>
      ))}
      {alerts.length > 0 && (
        <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClearAll}>
          Mark all as read
        </Button>
      )}

      <div className="border-t border-gray-200 pt-3">
        <AlertControls controls={controls} />
      </div>
    </div>
  )
}
