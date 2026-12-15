"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDocViewer } from "./doc-viewer";

/** Large form dialog with the dark navy header used throughout the app. */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  size = "lg",
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  size?: "md" | "lg" | "xl";
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  // A paper opened beside the form: the form moves to the left half and stays usable.
  const docOpen = !!useDocViewer().current;
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} modal={docOpen ? false : true} disablePointerDismissal={docOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[3px] transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <DialogPrimitive.Popup
          className={cn(
            "modal-popup fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-line outline-none transition-all data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
            size === "md" && "max-w-2xl",
            size === "lg" && "max-w-4xl",
            size === "xl" && "max-w-6xl",
          )}
        >
          <div className="flex shrink-0 items-start justify-between gap-4 bg-navy px-5 py-4 text-white sm:px-8 sm:py-5">
            <div>
              <DialogPrimitive.Title className="text-lg font-bold sm:text-xl">{title}</DialogPrimitive.Title>
              {description && <DialogPrimitive.Description className="mt-1 text-sm text-slate-300">{description}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white" aria-label="Close">
              <X className="size-5" />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-8 sm:py-6">{children}</div>
          {footer && <div className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-slate-200 px-5 py-4 sm:px-8">{footer}</div>}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
