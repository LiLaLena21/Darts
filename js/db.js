// Supabase-Zugriff. Der Publishable Key ist öffentlich gedacht, den Schutz übernimmt RLS.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';

export const sb = createClient(
  'https://cnyrvstjjrmbastmihkn.supabase.co',
  'sb_publishable_zohF9kykB-3p8ATtSimzUA_xwSyBU-p',
  { auth: { persistSession: true, autoRefreshToken: true } }
);

const must = ({ data, error }) => { if (error) throw error; return data; };

export const db = {
  async session() { return (await sb.auth.getSession()).data.session; },
  signIn: (email, password) => sb.auth.signInWithPassword({ email, password }),
  signUp: (email, password) => sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href.split('#')[0] } }),
  signOut: () => sb.auth.signOut(),

  profiles: async () => must(await sb.from('darts_profiles').select('id,name,color,active_set').order('created_at')),
  createProfile: async (id, name, color) => must(await sb.from('darts_profiles').insert({ id, name, color }).select().single()),

  updateProfile: async (id, patch) => must(await sb.from('darts_profiles').update(patch).eq('id', id)),
  sets: async () => must(await sb.from('darts_sets').select('*').eq('archived', false).order('created_at')),
  createSet: async (name, weight) => must(await sb.from('darts_sets').insert({ name, weight }).select().single()),
  archiveSet: async (id) => must(await sb.from('darts_sets').update({ archived: true }).eq('id', id)),

  createGame: async (g) => must(await sb.from('darts_games').insert(g).select().single()),
  updateGame: async (id, patch) => must(await sb.from('darts_games').update(patch).eq('id', id)),
  game: async (id) => must(await sb.from('darts_games').select('*').eq('id', id).single()),
  runningGames: async (me) => must(await sb.from('darts_games').select('*')
    .eq('status', 'running').contains('players', [me]).order('created_at', { ascending: false }).limit(10)),
  lastMatch: async (me) => must(await sb.from('darts_games').select('*,darts_throws(player_id,guest,seq,segment,mult,score)')
    .eq('mode', 'x01').eq('status', 'finished').contains('players', [me])
    .order('finished_at', { ascending: false }).limit(1)),

  throws: async (gameId) => must(await sb.from('darts_throws').select('*').eq('game_id', gameId).order('seq')),
  addThrow: async (t) => must(await sb.from('darts_throws').insert(t)),
  deleteThrow: async (id) => must(await sb.from('darts_throws').delete().eq('id', id)),

  // Alle Spiele, an denen ich beteiligt bin, samt Würfen (für die Statistik)
  async history(me, sinceIso) {
    let q = sb.from('darts_games').select('id,mode,settings,players,status,winner,created_at,finished_at,darts_throws(player_id,guest,seq,segment,mult,score,set_id)')
      .contains('players', [me]).neq('status', 'aborted').order('created_at');
    if (sinceIso) q = q.gte('created_at', sinceIso);
    const rows = must(await q.limit(1000));
    return rows.map((g) => ({ ...g, throws: (g.darts_throws || []).sort((a, b) => a.seq - b.seq) }));
  },

  watch(gameId, onChange) {
    const ch = sb.channel('game-' + gameId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'darts_throws', filter: `game_id=eq.${gameId}` }, onChange)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'darts_games', filter: `id=eq.${gameId}` }, onChange)
      .subscribe();
    return () => sb.removeChannel(ch);
  },
};
