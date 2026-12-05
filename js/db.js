// Cliente do Supabase (usado por todos os módulos).
// Aparelho compartilhado: a sessão fica SÓ na memória da página (persistSession: false).
// Nada é gravado no navegador; recarregar ou fechar a página encerra o login.
const db = /COLE_AQUI/.test(APP_CONFIG.SUPABASE_URL + APP_CONFIG.SUPABASE_KEY) ? null : supabase.createClient(APP_CONFIG.SUPABASE_URL, APP_CONFIG.SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false }
});
// Limpa sessões que versões antigas possam ter deixado salvas neste aparelho.
try {
  [localStorage, sessionStorage].forEach((st) => Object.keys(st)
    .filter((k) => k.startsWith('sb-') || k.includes('mattress_session'))
    .forEach((k) => st.removeItem(k)));
} catch (e) { /* ignora */ }

// Erro de função/tabela que ainda não existe no banco (falta rodar um SQL).
function dbMissing(error) {
  const text = ((error && error.message) || '') + ' ' + ((error && error.code) || '');
  return /42P01|42883|PGRST202|PGRST205|does not exist|schema cache|Could not find the function/i.test(text);
}
