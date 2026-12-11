import { createClient } from '@supabase/supabase-js';

// 1. Supabase para Contenido Web (Dinámicas: eventos, sorteos, participaciones)
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://przzwhwkiqjsjimfnmgy.supabase.co';
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InByenp3aHdraXFqc2ppbWZubWd5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA4NDYyODMsImV4cCI6MjEwNjQyMjI4M30.Z3SYD3Yp9r3mfI7cHlnRK5Z8HbRkOttQmBsTz2H1OTQ';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// 2. Supabase para Autenticación de Twitch, Perfiles, Minijuegos, Puntos y Leaderboards
const supabaseMinigamesUrl = import.meta.env.VITE_SUPABASE_MINIGAMES_URL || 'https://przzwhwkiqjsjimfnmgy.supabase.co';
const supabaseMinigamesAnonKey = import.meta.env.VITE_SUPABASE_MINIGAMES_ANON_KEY || '';

export const supabaseMinigames = createClient(supabaseMinigamesUrl, supabaseMinigamesAnonKey);
export const supabaseAuth = supabaseMinigames;

// 3. Supabase Builder / Database Central (hddzijixsigsqsmabtej)
const supabaseBuilderUrl = import.meta.env.VITE_SUPABASE_BUILDER_URL || 'https://hddzijixsigsqsmabtej.supabase.co';
const supabaseBuilderAnonKey = import.meta.env.VITE_SUPABASE_BUILDER_ANON_KEY || 'sb_publishable_bJGAVsHsVrSu2KAhbEC7DA_DpYnxDAp';

export const supabaseBuilder = createClient(supabaseBuilderUrl, supabaseBuilderAnonKey);

// 4. Supabase TCG (uawyiubcubczmujetczo) para vincular sobres del Visor TCG desde el Perfil Web
const supabaseTcgUrl = import.meta.env.VITE_TCG_SUPABASE_URL || 'https://uawyiubcubczmujetczo.supabase.co';
const supabaseTcgAnonKey = import.meta.env.VITE_TCG_SUPABASE_ANON_KEY || 'sb_publishable_mpnDW2dhMQv5706gNlxvQw_S4HmrPQD';

export const supabaseTcg = createClient(supabaseTcgUrl, supabaseTcgAnonKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
