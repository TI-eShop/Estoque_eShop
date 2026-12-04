// Edge Function "gerenciar-usuario" — cria e exclui logins.
// Roda no servidor do Supabase, com a chave SECRETA (service role), que nunca vai para o navegador.
// Só atende quem estiver logado com perfil "master".
//
// Como publicar (pelo painel, sem instalar nada):
//   Supabase > Edge Functions > Deploy a new function > Via Editor
//   Nome: gerenciar-usuario   ·  cole este arquivo  ·  Deploy.
// Depois do Deploy: abra a função > Details > desligue "Verify JWT with legacy secret" > Save.
// (A própria função confere o login e o perfil master logo abaixo, então isso continua seguro.)
// As variáveis SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY já existem lá automaticamente.

import { createClient } from 'npm:@supabase/supabase-js@2';

// Mesmo domínio e mesma regra do js/config.js e js/auth.js (precisam ser iguais).
const EMAIL_DOMAIN = 'estoque.local';
const PERFIS = ['entrada', 'saida', 'devolucao', 'admin'];
// Senhas curtas: o Supabase exige 6+; as menores recebem este complemento (igual ao js/config.js).
const PASSWORD_PAD = '#estq';
const MIN_PASSWORD = 4;
const authPassword = (s: string) => (s.length < 6 ? s + PASSWORD_PAD : s);

function slug(username: string): string {
  return username
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

// Chave secreta do servidor: a nova (sb_secret_..., em SUPABASE_SECRET_KEYS) ou, se não houver, a antiga.
// Pega a chave "default"; se ela tiver sido apagada (troca de chave), usa a primeira que existir.
function chaveSecreta(): string | undefined {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    const k = keys['default'] ?? Object.values(keys)[0];
    if (typeof k === 'string' && k) return k;
  } catch { /* ignora */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? undefined;
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function resposta(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return resposta(405, { erro: 'Método não permitido' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const service = chaveSecreta();
  if (!service) return resposta(500, { erro: 'Chave secreta não encontrada no servidor.' });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  // 1) Quem está chamando? (token do login, enviado pelo app no cabeçalho Authorization)
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token || token.startsWith('sb_')) return resposta(401, { erro: 'Faça login novamente.' });
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return resposta(401, { erro: 'Faça login novamente.' });

  // 2) É o master?
  const { data: perfil } = await admin.from('perfis').select('role').eq('id', user.id).maybeSingle();
  if (perfil?.role !== 'master') return resposta(403, { erro: 'Apenas o master pode gerenciar logins.' });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return resposta(400, { erro: 'Pedido inválido.' }); }

  // 3) Criar login
  if (body.acao === 'criar') {
    const username = String(body.username ?? '').trim();
    const senha = String(body.senha ?? '');
    const role = String(body.role ?? '');

    if (username.length < 3 || !slug(username)) return resposta(400, { erro: 'Nome de usuário muito curto.' });
    if (senha.length < MIN_PASSWORD) return resposta(400, { erro: `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.` });
    if (!PERFIS.includes(role)) return resposta(400, { erro: 'Perfil inválido.' });

    const { data: criado, error } = await admin.auth.admin.createUser({
      email: `${slug(username)}@${EMAIL_DOMAIN}`,
      password: authPassword(senha),
      email_confirm: true, // não envia e-mail nenhum
    });
    if (error || !criado.user) {
      const jaExiste = /already|registered|exists/i.test(error?.message ?? '');
      return resposta(400, { erro: jaExiste ? 'Já existe um login com esse nome.' : (error?.message ?? 'Erro ao criar.') });
    }

    const { error: perfilErro } = await admin.from('perfis').insert({ id: criado.user.id, username, role });
    if (perfilErro) {
      await admin.auth.admin.deleteUser(criado.user.id); // desfaz para não sobrar login sem perfil
      const jaExiste = /duplicate|unique/i.test(perfilErro.message);
      return resposta(400, { erro: jaExiste ? 'Já existe um login com esse nome.' : perfilErro.message });
    }
    return resposta(200, { ok: true });
  }

  // 4) Excluir login
  if (body.acao === 'excluir') {
    const id = String(body.id ?? '');
    if (!id) return resposta(400, { erro: 'Login inválido.' });
    if (id === user.id) return resposta(400, { erro: 'Você não pode excluir o próprio login.' });

    const { data: alvo } = await admin.from('perfis').select('role').eq('id', id).maybeSingle();
    if (alvo?.role === 'master') return resposta(400, { erro: 'Não é possível excluir o master.' });

    const { error } = await admin.auth.admin.deleteUser(id); // o perfil some junto (on delete cascade)
    if (error) return resposta(400, { erro: error.message });
    return resposta(200, { ok: true });
  }

  return resposta(400, { erro: 'Ação desconhecida.' });
});
