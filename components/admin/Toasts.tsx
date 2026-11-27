"use client";

import { Toaster } from "sonner";

/**
 * One toaster for the signed-in app. Call toast() from "sonner" anywhere in the admin.
 * Bottom-centre on phones sits above the bottom navigation; top-right on desktop.
 */
export default function Toasts() {
  return (
    <Toaster
      theme="dark"
      position="bottom-center"
      offset={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom))" }}
      mobileOffset={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom))" }}
      closeButton
      richColors={false}
      visibleToasts={3}
      toastOptions={{
        duration: 4000,
        classNames: {
          toast: "!rounded-none !border !border-white/12 !bg-[#2c2420]/95 !text-[#faf8f4] !shadow-[0_18px_50px_-12px_rgba(0,0,0,0.7)] backdrop-blur-xl !font-sans",
          description: "!text-white/55",
          actionButton: "!rounded-none !bg-[#82000d] !text-[#faf8f4] !text-[10px] !font-bold !uppercase !tracking-[0.14em]",
          cancelButton: "!rounded-none !bg-white/10 !text-white/80",
          closeButton: "!border-white/15 !bg-[#2c2420] !text-white/60",
          success: "[&_[data-icon]]:!text-[#cea8aa]",
          error: "[&_[data-icon]]:!text-[#f0a08a]",
          warning: "[&_[data-icon]]:!text-[#d1b97e]",
        },
      }}
    />
  );
}
