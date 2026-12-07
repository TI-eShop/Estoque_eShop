// Cliente do Supabase (usado por todos os módulos).
// A sessão fica no sessionStorage, que é de UMA aba só e some quando ela é fechada.
//  - fechar a aba/navegador -> login encerrado
//  - abrir o site numa aba nova -> pede login
//  - recarregar a página -> continua logado
//  - sair para outra página e voltar -> pede login (limpeza abaixo)
(function limparSessao() {
  try {
    const nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    const recarregou = nav ? nav.type === 'reload' : (performance.navigation && performance.navigation.type === 1);
    const apagar = (st, tudo) => Object.keys(st)
      .filter((k) => k.includes('mattress_session') || (tudo && k.startsWith('sb-')))
      .forEach((k) => st.removeItem(k));
    apagar(localStorage, true);          // nunca guarda login no localStorage
    apagar(sessionStorage, !recarregou); // só mantém a sessão se foi um "recarregar"
  } catch (e) { /* ignora */ }
})();

const db = /COLE_AQUI/.test(APP_CONFIG.SUPABASE_URL + APP_CONFIG.SUPABASE_KEY) ? null : supabase.createClient(APP_CONFIG.SUPABASE_URL, APP_CONFIG.SUPABASE_KEY, {
  auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});

// Erro de função/tabela que ainda não existe no banco (falta rodar um SQL).
function dbMissing(error) {
  const text = ((error && error.message) || '') + ' ' + ((error && error.code) || '');
  return /42P01|42883|PGRST202|PGRST205|does not exist|schema cache|Could not find the function/i.test(text);
}
