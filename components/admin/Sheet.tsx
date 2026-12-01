"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { PiX } from "react-icons/pi";

/**
 * A bottom sheet on phones and a centred panel on larger screens.
 * Content scrolls inside; the page behind never moves.
 */
export default function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="ksheet-overlay fixed inset-0 z-[85] bg-[#0e0b09]/70 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby={description ? undefined : undefined}
          className={`ksheet fixed inset-x-0 bottom-0 z-[86] flex max-h-[92dvh] flex-col border-t border-white/12 bg-[#251e1a] shadow-[0_-24px_60px_-12px_rgba(0,0,0,0.6)] outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[86dvh] sm:w-[calc(100vw-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:border ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}
        >
          <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-white/20 sm:hidden" />
          <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-3 sm:pt-5">
            <div className="min-w-0">
              <Dialog.Title className="font-serif text-xl leading-tight">{title}</Dialog.Title>
              {description ? <Dialog.Description className="mt-1 text-sm text-white/55">{description}</Dialog.Description> : <Dialog.Description className="sr-only">{title}</Dialog.Description>}
            </div>
            <Dialog.Close aria-label="Close" className="press -mr-2 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center text-white/55 hover:text-white">
              <PiX size={18} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
          {footer && <div className="shrink-0 border-t border-white/10 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
