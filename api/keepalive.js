// Mantém o Supabase acordado: o plano gratuito pausa o projeto depois de 7 dias sem uso.
// Roda uma vez por dia pelo agendador da Vercel (vercel.json → schedules). É uma função privada:
// não tem endereço público, só o agendador consegue chamá-la.
import { handleSchedule } from '@vercel/schedules';
import { supabaseUrl, supabaseAnonKey } from '../public/supabase-config.js';

export const POST = handleSchedule(async (run) => {
  if (!supabaseUrl || !supabaseAnonKey) {
    console.log('Supabase ainda não configurado; nada a fazer.');
    return;
  }
  // consulta leve na API do banco: conta como uso do projeto
  const res = await fetch(`${supabaseUrl}/rest/v1/profiles?select=id&limit=1`, {
    headers: { apikey: supabaseAnonKey },
  });
  if (!res.ok) throw new Error(`Supabase respondeu ${res.status}: ${await res.text()}`);
  console.log(`Supabase acordado (${run.name} ${run.executionId}).`);
});
