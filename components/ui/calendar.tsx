"use client"

import type * as React from "react"
import { DayPicker } from "react-day-picker"

import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

export type CalendarProps = React.ComponentProps<typeof DayPicker>

function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3 border rounded-lg bg-white", className)}
      classNames={{
        // Class names of react-day-picker v9.
        months: "relative",
        month: "space-y-3",
        month_caption: "flex h-11 items-center justify-center",
        caption_label: "text-base font-bold",
        nav: "absolute inset-x-0 top-0 flex h-11 items-center justify-between",
        button_previous: cn(buttonVariants({ variant: "outline" }), "h-11 w-11 bg-white p-0"),
        button_next: cn(buttonVariants({ variant: "outline" }), "h-11 w-11 bg-white p-0"),
        month_grid: "w-full table-fixed border-separate border-spacing-1",
        weekday: "h-8 text-center text-xs font-semibold text-gray-600",
        day: "rounded-md p-0 text-center text-sm",
        day_button: "h-10 w-full rounded-md hover:bg-black/5",
        selected: "outline outline-2 outline-green-700",
        today: "font-extrabold underline underline-offset-4",
        outside: "opacity-40",
        disabled: "opacity-40",
        hidden: "invisible",
        ...classNames,
      }}
      {...props}
    />
  )
}
Calendar.displayName = "Calendar"

export { Calendar }
