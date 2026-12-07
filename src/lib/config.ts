// Informations imprimées sur le reçu — à compléter avec les vraies coordonnées du Black Yard
export const BUSINESS = {
  name: 'BLACK YARD',
  tagline: 'Snack - Douala',
  phone: 'Tél : 6XX XX XX XX',
  thanks: 'Merci pour votre visite, à très bientôt !'
};

export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
export const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '';
/** Sans configuration Supabase, l'application tourne en mode démo, 100 % sur le téléphone */
export const IS_DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;
