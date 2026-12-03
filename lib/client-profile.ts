export const greetings = {
  neutral: "Te damos la bienvenida",
  feminine: "Bienvenida",
  masculine: "Bienvenido",
} as const;

export type Greeting = keyof typeof greetings;

export type ClientProfile = {
  displayName: string;
  greeting: Greeting;
  event: string;
  partnerOne?: string | null;
  partnerTwo?: string | null;
  eventDate?: string | null;
  mapsUrl?: string | null;
  driveUrl?: string | null;
  contacts?: GuestContact[];
  guestSlug?: string | null;
  hasGuestCode?: boolean;
};

export type GuestContact = { id: string; label: string; phone: string };
