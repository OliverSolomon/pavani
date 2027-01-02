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
  PiGearSix,
  PiGearSixFill,
  PiGoogleLogo,
  PiGoogleLogoFill,
  PiHouseLine,
  PiHouseLineFill,
  PiImages,
  PiImagesFill,
  PiMagnifyingGlass,
  PiMagnifyingGlassFill,
  PiMegaphone,
  PiMegaphoneFill,
  PiNewspaper,
  PiNewspaperFill,
  PiNotePencil,
  PiNotePencilFill,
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
  listings: [PiHouseLine, PiHouseLineFill],
  content: [PiNewspaper, PiNewspaperFill],
  blog: [PiNotePencil, PiNotePencilFill],
  settings: [PiGearSix, PiGearSixFill],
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

/** Sidebar sections; pages without one are the everyday pages pinned at the top. */
export type NavGroup = "website" | "marketing" | "workspace";

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  badge?: number;
  group?: NavGroup;
}
