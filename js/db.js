// Cliente do Supabase (usado por todos os módulos).
// A sessão fica no sessionStorage: ao fechar a aba, o login é encerrado.
const db = /COLE_AQUI/.test(APP_CONFIG.SUPABASE_URL) ? null : supabase.createClient(APP_CONFIG.SUPABASE_URL, APP_CONFIG.SUPABASE_KEY, {
  auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true }
});

// Erro de função/tabela que ainda não existe no banco (falta rodar um SQL).
function dbMissing(error) {
  const text = ((error && error.message) || '') + ' ' + ((error && error.code) || '');
  return /42P01|42883|PGRST202|PGRST205|does not exist|schema cache|Could not find the function/i.test(text);
}
