const local = ["localhost", "127.0.0.1"].includes(location.hostname);
export const publicOrigin = local ? location.origin : "https://forsale.tours";
export const websiteOrigin = (offering: string) =>
  local
    ? location.origin
    : offering === "For lease"
      ? "https://forrent.tours"
      : "https://forsale.tours";
export const studioUrl = local
  ? "/studio"
  : "https://admin.forsale.tours/studio";
