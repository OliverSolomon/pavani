import type { IconType } from "react-icons";
import {
  PiAddressBook,
  PiAddressBookFill,
  PiBell,
  PiBellFill,
  PiCalendarCheck,
  PiChartLineUp,
  PiChartLineUpFill,
  PiCalendarCheckFill,
  PiClipboardText,
  PiClipboardTextFill,
  PiEnvelopeSimple,
  PiEnvelopeSimpleFill,
  PiGoogleLogo,
  PiGoogleLogoFill,
  PiImages,
  PiImagesFill,
  PiMagnifyingGlass,
  PiMagnifyingGlassFill,
  PiMegaphone,
  PiMegaphoneFill,
  PiNewspaper,
  PiNewspaperFill,
  PiPaintBrush,
  PiPaintBrushFill,
  PiPlugsConnected,
  PiPlugsConnectedFill,
  PiShareNetwork,
  PiShareNetworkFill,
  PiUserCircle,
  PiUserCircleFill,
  PiUsersThree,
  PiUsersThreeFill,
  PiWhatsappLogo,
  PiWhatsappLogoFill,
} from "react-icons/pi";

/** One icon set for the sidebar, the phone tab bar and the More grid: [outline, filled when active]. */
export const NAV_ICONS = {
  leads: [PiAddressBook, PiAddressBookFill],
  whatsapp: [PiWhatsappLogo, PiWhatsappLogoFill],
  tasks: [PiCalendarCheck, PiCalendarCheckFill],
  shared: [PiShareNetwork, PiShareNetworkFill],
  forms: [PiClipboardText, PiClipboardTextFill],
  mail: [PiEnvelopeSimple, PiEnvelopeSimpleFill],
  content: [PiNewspaper, PiNewspaperFill],
  library: [PiImages, PiImagesFill],
  design: [PiPaintBrush, PiPaintBrushFill],
  posts: [PiMegaphone, PiMegaphoneFill],
  search: [PiMagnifyingGlass, PiMagnifyingGlassFill],
  ads: [PiChartLineUp, PiChartLineUpFill],
  google: [PiGoogleLogo, PiGoogleLogoFill],
  team: [PiUsersThree, PiUsersThreeFill],
  integrations: [PiPlugsConnected, PiPlugsConnectedFill],
  notifications: [PiBell, PiBellFill],
  account: [PiUserCircle, PiUserCircleFill],
} as const satisfies Record<string, readonly [IconType, IconType]>;

export type NavIcon = keyof typeof NAV_ICONS;

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  badge?: number;
}
