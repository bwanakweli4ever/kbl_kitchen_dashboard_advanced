"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { CoffeeImageField } from "./coffee-image-field";

export interface AppSlide {
  id: string;
  image_url: string;
  text: string;
  available: boolean;
}

const MAX_SLIDES = 10;

export function appSlidesProblem(slides: AppSlide[] = []): string | null {
  return slides.some((slide) => !slide.image_url) ? "Every slide needs a picture. Add one or remove the slide." : null;
}

/** The pictures at the top of the app's Menu page. Saved with the settings. */
export function AppSlidesEditor({
  slides,
  onChange,
}: {
  slides: AppSlide[];
  /** Gets a function, because a picture can finish uploading after other edits. */
  onChange: (change: (slides: AppSlide[]) => AppSlide[]) => void;
}) {
  const update = (id: string, change: Partial<AppSlide>) =>
    onChange((current) => current.map((slide) => (slide.id === id ? { ...slide, ...change } : slide)));
  const swap = (a: number, b: number) =>
    onChange((current) => {
      const next = [...current];
      [next[a], next[b]] = [next[b], next[a]];
      return next;
    });

  return (
    <div className="space-y-3">
      {!slides.some((slide) => slide.available) && (
        <p className="text-sm text-muted-foreground">
          The app shows its three built-in pictures until you add a slide.
        </p>
      )}
      {slides.map((slide, index) => (
        <div key={slide.id} className="flex flex-wrap items-end gap-3 rounded-lg border p-3">
          <CoffeeImageField
            itemName={`slide ${index + 1}`}
            imageUrl={slide.image_url}
            maxSide={1400}
            onChange={(image_url) => update(slide.id, { image_url })}
          />
          <div className="min-w-40 flex-1 space-y-1">
            <Label htmlFor={`${slide.id}-text`}>Text on the picture (optional)</Label>
            <Input
              id={`${slide.id}-text`}
              value={slide.text}
              maxLength={60}
              onChange={(e) => update(slide.id, { text: e.target.value })}
            />
          </div>
          <div className="flex h-10 items-center gap-2">
            <Switch
              id={`${slide.id}-available`}
              checked={slide.available}
              onCheckedChange={(available) => update(slide.id, { available })}
            />
            <Label htmlFor={`${slide.id}-available`}>Show in the app</Label>
          </div>
          <div className="flex">
            <Button type="button" variant="ghost" size="icon" disabled={index === 0} aria-label={`Move slide ${index + 1} up`} onClick={() => swap(index, index - 1)}>
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" disabled={index === slides.length - 1} aria-label={`Move slide ${index + 1} down`} onClick={() => swap(index, index + 1)}>
              <ArrowDown className="h-4 w-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove slide ${index + 1}`} onClick={() => onChange((current) => current.filter((other) => other.id !== slide.id))}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={slides.length >= MAX_SLIDES}
        onClick={() => onChange((current) => [...current, { id: `slide_${crypto.randomUUID()}`, image_url: "", text: "", available: true }])}
      >
        <Plus className="mr-2 h-4 w-4" />
        Add slide
      </Button>
    </div>
  );
}
