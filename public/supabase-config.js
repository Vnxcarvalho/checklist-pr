// Projeto do Supabase (Project Settings → API / Data API).
// A URL e a chave pública (anon / publishable) podem ficar no site: quem protege os dados são as
// regras de RLS em supabase/schema.sql. Nunca coloque aqui a chave service_role / secret.
export const supabaseUrl = 'https://dnjzrwxvjhvgtpctdzna.supabase.co';
// ID do cliente OAuth do Google (público; o mesmo cadastrado no Supabase em Sign In / Providers → Google).
// Usado pelo login direto do Google (One Tap + botão), que mostra o endereço do site e não o do Supabase.
export const googleClientId = '1024839109075-901e3oeb085skrgl7uscfgpl8g5lgfk5.apps.googleusercontent.com';
export const supabaseAnonKey = 'sb_publishable_QxADV-TbDVE8TAyeLu1Z6w_v2GYmBig';
