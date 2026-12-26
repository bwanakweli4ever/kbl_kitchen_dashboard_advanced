"use client"

import { useState, useEffect, useRef, useCallback } from "react"

interface UseNotificationsProps {
  token: string | null
  isActive: boolean
}

const SETTINGS_KEY = "notification-settings"
const SOUND_URL = "/sounds/simple-notification.mp3"

function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}")
    return { soundEnabled: saved.soundEnabled ?? true, volume: saved.volume ?? 70 }
  } catch {
    return { soundEnabled: true, volume: 70 }
  }
}

/**
 * Sound and browser notifications for the kitchen.
 *
 * Browsers refuse to play sound on a page until someone has tapped or typed on it (after every
 * reload). `soundReady` is false during that time so the dashboard can say so, and the first tap
 * anywhere unlocks it.
 */
export function useNotifications({ isActive }: UseNotificationsProps) {
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [volume, setVolume] = useState(70)
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [soundReady, setSoundReady] = useState(true)
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default")

  const contextRef = useRef<AudioContext | null>(null)
  const bufferRef = useRef<AudioBuffer | null>(null)
  const playingRef = useRef<AudioScheduledSourceNode | null>(null)
  const soundEnabledRef = useRef(soundEnabled)
  const volumeRef = useRef(volume)
  soundEnabledRef.current = soundEnabled
  volumeRef.current = volume

  useEffect(() => {
    const saved = readSettings()
    setSoundEnabled(saved.soundEnabled)
    setVolume(saved.volume)
    setSettingsLoaded(true)
    setPermission("Notification" in window ? Notification.permission : "unsupported")
  }, [])

  useEffect(() => {
    if (!settingsLoaded) return
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ soundEnabled, volume }))
  }, [soundEnabled, volume, settingsLoaded])

  // Prepare the sound, and unlock it on the first tap or key press.
  useEffect(() => {
    if (!isActive) return
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioContextClass) {
      setSoundReady(false)
      return
    }

    let cancelled = false
    const context: AudioContext = new AudioContextClass()
    contextRef.current = context
    const syncReady = () => {
      if (!cancelled) setSoundReady(context.state === "running")
    }
    context.onstatechange = syncReady
    // Give the browser a moment to start it, so the "sound is off" bar does not flash.
    const firstCheck = setTimeout(syncReady, 800)

    fetch(SOUND_URL)
      .then((response) => {
        if (!response.ok) throw new Error(`sound file: HTTP ${response.status}`)
        return response.arrayBuffer()
      })
      .then((data) => context.decodeAudioData(data))
      .then((buffer) => {
        if (!cancelled) bufferRef.current = buffer
      })
      .catch((error) => console.warn("Alert sound not loaded, a beep will be used:", error))

    const unlock = () => {
      if (context.state !== "running" && context.state !== "closed") {
        context.resume().then(syncReady).catch(() => undefined)
      }
    }
    const events = ["pointerdown", "touchend", "keydown"] as const
    events.forEach((name) => window.addEventListener(name, unlock, { capture: true, passive: true }))

    return () => {
      cancelled = true
      clearTimeout(firstCheck)
      events.forEach((name) => window.removeEventListener(name, unlock, { capture: true }))
      context.onstatechange = null
      void context.close().catch(() => undefined)
      contextRef.current = null
      bufferRef.current = null
    }
  }, [isActive])

  // Returns true when the sound really played.
  const playNow = useCallback(async () => {
    const context = contextRef.current
    if (!context || context.state === "closed") return false
    if (context.state !== "running") {
      // resume() can stay pending for ever while the browser blocks sound, so don't wait on it.
      await Promise.race([
        context.resume().catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, 300)),
      ])
    }
    // Re-read: TypeScript can't see that resume() changes the state.
    if ((context.state as AudioContextState) !== "running") {
      setSoundReady(false)
      return false
    }

    try {
      playingRef.current?.stop()
    } catch {
      // already finished
    }
    const gain = context.createGain()
    gain.gain.value = volumeRef.current / 100
    gain.connect(context.destination)

    if (bufferRef.current) {
      const source = context.createBufferSource()
      source.buffer = bufferRef.current
      source.connect(gain)
      source.start()
      playingRef.current = source
    } else {
      const beep = context.createOscillator()
      beep.type = "square"
      beep.frequency.setValueAtTime(880, context.currentTime)
      beep.frequency.setValueAtTime(660, context.currentTime + 0.25)
      beep.connect(gain)
      beep.start()
      beep.stop(context.currentTime + 0.6)
      playingRef.current = beep
    }
    return true
  }, [])

  const playNotificationSound = useCallback(() => {
    if (soundEnabledRef.current) void playNow()
  }, [playNow])

  const requestNotificationPermission = useCallback(async () => {
    if (!("Notification" in window)) return
    setPermission(await Notification.requestPermission())
  }, [])

  const showBrowserNotification = useCallback(async (title: string, body: string, tag: string) => {
    if (!("Notification" in window) || Notification.permission !== "granted") return
    // `renotify` makes the device alert again when a notification with the same tag is replaced.
    const options = { body, icon: "/logo.png", badge: "/logo.png", tag, renotify: true, requireInteraction: true }
    try {
      const registration = await navigator.serviceWorker?.getRegistration()
      if (registration) {
        await registration.showNotification(title, options)
      } else {
        const notification = new Notification(title, options)
        notification.onclick = () => {
          window.focus()
          notification.close()
        }
      }
    } catch (error) {
      console.warn("Browser notification failed:", error)
    }
  }, [])

  /** One alert = one sound + one browser notification. */
  const announce = useCallback(
    (title: string, body: string, tag: string) => {
      playNotificationSound()
      void showBrowserNotification(title, body, tag)
    },
    [playNotificationSound, showBrowserNotification],
  )

  return {
    announce,
    showBrowserNotification,
    soundEnabled,
    setSoundEnabled,
    volume,
    setVolume,
    soundReady,
    permission,
    requestNotificationPermission,
    playNotificationSound,
    playTestSound: playNow,
  }
}
