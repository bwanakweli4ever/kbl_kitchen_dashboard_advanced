"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "https://backend.kblbites.com";

/** Phone photos are far larger than the app needs, so shrink them before sending. */
async function shrink(file: File, maxSide: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot prepare the picture.");
  context.fillStyle = "#ffffff"; // JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not prepare the picture."))),
      "image/jpeg",
      0.86
    )
  );
}

/** The picture customers see, with a click to change it. */
export function CoffeeImageField({
  itemName,
  imageUrl,
  maxSide = 1000,
  onChange,
}: {
  itemName: string;
  imageUrl: string;
  maxSide?: number;
  onChange: (imageUrl: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const upload = async (file: File) => {
    setUploading(true);
    setError("");
    try {
      const picture = await shrink(file, maxSide).catch(() => {
        throw new Error("This file is not a picture we can use. Try a JPEG or PNG.");
      });
      const response = await fetch("/api/config/coffee-images", {
        method: "POST",
        headers: { Authorization: `Bearer ${localStorage.getItem("kitchen_token") ?? ""}` },
        body: picture,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "The picture was not saved.");
      onChange(result.image_url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The picture was not saved.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="w-20">
      <button
        type="button"
        disabled={uploading}
        aria-label={`${imageUrl ? "Change" : "Add"} picture of ${itemName || "this bag"}`}
        onClick={() => input.current?.click()}
        className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-lg border bg-muted hover:opacity-80"
      >
        {uploading ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl.startsWith("/") ? `${API_BASE_URL}${imageUrl}` : imageUrl}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <ImagePlus className="h-6 w-6 text-muted-foreground" />
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload(file);
        }}
      />
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}
