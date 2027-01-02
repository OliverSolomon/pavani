import {
  PiAddressBook,
  PiBell,
  PiCalendarCheck,
  PiCheckCircle,
  PiClock,
  PiImages,
  PiMagnifyingGlass,
  PiShareNetwork,
  PiUserFocus,
  PiWarning,
  PiWhatsappLogo,
} from "react-icons/pi";

const MAP: Record<string, { Icon: typeof PiBell; tone: string }> = {
  "lead.new": { Icon: PiAddressBook, tone: "text-[#cea8aa] bg-[#82000d]/20" },
  "lead.assigned": { Icon: PiUserFocus, tone: "text-[#d1b97e] bg-[#d1b97e]/15" },
  "whatsapp.click": { Icon: PiWhatsappLogo, tone: "text-[#cea8aa] bg-[#82000d]/20" },
  "whatsapp.message": { Icon: PiWhatsappLogo, tone: "text-[#cea8aa] bg-[#82000d]/20" },
  "todo.assigned": { Icon: PiCalendarCheck, tone: "text-[#d1b97e] bg-[#d1b97e]/15" },
  "todo.added": { Icon: PiCalendarCheck, tone: "text-white/80 bg-white/10" },
  "todo.due": { Icon: PiClock, tone: "text-[#f0a08a] bg-[#f0a08a]/15" },
  "todo.done": { Icon: PiCheckCircle, tone: "text-[#cea8aa] bg-[#82000d]/20" },
  "media.added": { Icon: PiImages, tone: "text-white/80 bg-white/10" },
  "shared.item": { Icon: PiShareNetwork, tone: "text-[#b9a8ff] bg-[#7b61ff]/15" },
  "seo.alert": { Icon: PiWarning, tone: "text-[#f0a08a] bg-[#f0a08a]/15" },
  "seo.unsent": { Icon: PiMagnifyingGlass, tone: "text-[#e8dcbf] bg-[#c49027]/15" },
};

export function NotificationIcon({ kind }: { kind: string }) {
  const { Icon, tone } = MAP[kind] ?? { Icon: PiBell, tone: "text-white/70 bg-white/10" };
  return (
    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tone}`}>
      <Icon size={16} aria-hidden="true" />
    </span>
  );
}

export function timeAgoShort(value: string | Date, now: number) {
  const seconds = Math.max(0, Math.round((now - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  if (seconds < 604800) return `${Math.round(seconds / 86400)} d ago`;
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
