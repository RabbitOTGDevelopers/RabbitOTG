/* Site settings. Edit this file when you deploy; nothing else needs to change. */
const CONFIG = {
  goal: 1000, // worker registration milestone
  supabaseUrl: '', // e.g. https://abcdxyz.supabase.co. Empty means preview mode: nothing is saved or counted.
  supabaseAnonKey: '', // the project's public "anon" key or "publishable" key (safe in the browser; the database rules protect the data)
  shareUrl: 'https://rabbitotg.com/#join', // public address of the registration page, e.g. https://rabbitotg.com/#join. Empty uses this page.
  contactEmail: 'privacy@rabbitotg.com', // shown in the privacy statement for access and correction requests
  legalReviewed: false, // set true once a lawyer has approved the privacy text; false shows a "draft" note on it
  picsVersion: '2026-11-v3' // stored with each registration so you know which statement the person agreed to
};
