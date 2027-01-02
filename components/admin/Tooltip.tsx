"use client";

import * as Popover from "@radix-ui/react-popover";
import { useCallback, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from "react";
import { PiInfo } from "react-icons/pi";

const OPEN_DELAY = 300;
const CLOSE_DELAY = 120;

/**
 * A short explanation that appears beside a control: on hover (after a short delay), on keyboard focus, and on tap on
 * phones, where there is no hover. Built on Radix Popover rather than Radix Tooltip because a tooltip there never opens
 * on touch. The workspace layout owns <body> (body.admin-root), so the default portal keeps the workspace typeface.
 *
 * The child must be a single element that can take a ref and event handlers (a button or link). Its action still runs
 * on tap; the explanation simply appears with it. For a control whose only job is to explain, use <HelpTip>.
 */
export function Tooltip({ content, children, side = "top", toggle = false }: { content: ReactNode; children: ReactElement; side?: "top" | "bottom" | "left" | "right"; toggle?: boolean }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anchor = useRef<HTMLDivElement | null>(null);
  const id = useId();

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const later = useCallback((value: boolean, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(value), ms);
  }, []);
  useEffect(() => clear, []);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Anchor
        asChild
        ref={anchor}
        aria-describedby={`${id}-text`}
        onPointerEnter={(e) => e.pointerType === "mouse" && later(true, OPEN_DELAY)}
        onPointerLeave={(e) => e.pointerType === "mouse" && later(false, CLOSE_DELAY)}
        onPointerDown={(e) => {
          clear();
          // A mouse click on a help icon pins it open; a tap on a phone toggles it, as hover does not exist there.
          if (e.pointerType !== "mouse") setOpen((v) => !v);
          else if (toggle) setOpen(true);
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) {
            clear();
            setOpen(true);
          }
        }}
        onBlur={() => later(false, 0)}
        onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), setOpen(false))}
      >
        {children}
      </Popover.Anchor>
      <span id={`${id}-text`} hidden>
        {content}
      </span>
      <Popover.Portal>
        <Popover.Content
          role="tooltip"
          side={side}
          sideOffset={6}
          collisionPadding={12}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            if (anchor.current?.contains(e.target as Node)) e.preventDefault();
          }}
          onPointerEnter={(e) => e.pointerType === "mouse" && clear()}
          onPointerLeave={(e) => e.pointerType === "mouse" && later(false, CLOSE_DELAY)}
          className="kpop-content z-[95] max-w-[min(260px,calc(100vw-24px))] border border-white/10 bg-[#faf8f4] px-3 py-2 text-xs leading-relaxed text-[#1c1714] shadow-[0_12px_32px_-8px_rgba(0,0,0,0.65)]"
        >
          {content}
          <Popover.Arrow className="fill-[#faf8f4]" width={10} height={5} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** A small "ⓘ" that explains a heading or a status. It opens on hover, focus, click or tap. */
export function HelpTip({ label, children, side }: { label: string; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <Tooltip content={children} side={side} toggle>
      <button type="button" aria-label={`What is ${label}?`} className="-my-1.5 inline-flex h-7 w-7 shrink-0 items-center justify-center align-middle text-white/45 transition-colors hover:text-white focus-visible:text-white">
        <PiInfo size={15} aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
