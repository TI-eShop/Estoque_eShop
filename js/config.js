// Configurações gerais do sistema.
window.APP_CONFIG = {
  // A chave "anon" é PÚBLICA por natureza (vai para todo navegador). Ela é segura
  // porque o banco só libera dados para quem fez login (ver sql/seguranca.sql).
  // >>> CONTA NOVA: cole aqui os dados do projeto novo <<<
  // Supabase > Project Settings > API (ou Data API):
  //   Project URL  -> SUPABASE_URL
  //   Publishable key (sb_publishable_...) -> SUPABASE_KEY   (NUNCA a "Secret key" sb_secret_...)
  SUPABASE_URL: 'https://ksdckgxbirsjyedocswh.supabase.co',
  SUPABASE_KEY: 'sb_publishable_6FH-KWECfybVLmPCuDqGmQ_km4jzHFW',

  // O usuário digita só o nome ("operador1"); por trás, o login usa operador1@estoque.local.
  // Precisa ser igual ao EMAIL_DOMAIN da função supabase/functions/gerenciar-usuario.
  EMAIL_DOMAIN: 'estoque.local',

  // Senhas curtas: o Supabase exige no mínimo 6 caracteres. Senhas com menos de 6
  // recebem este complemento por trás (igual na função gerenciar-usuario).
  // NÃO é segredo e NÃO deixa a senha mais forte: só permite senhas de 4–5 caracteres.
  // Não mude depois de criar os logins, senão as senhas curtas param de funcionar.
  PASSWORD_PAD: '#estq',
  MIN_PASSWORD: 4,

  // Bucket do Supabase Storage com as etiquetas: um arquivo <codigo-de-barras>.png por produto.
  // Só quem está logado consegue baixar (ver sql/instalacao-completa.sql, parte D).
  LABELS_BUCKET: 'etiquetas',

  // APARELHO COMPARTILHADO: o login nunca fica salvo.
  // - sair do app (trocar de aplicativo, bloquear a tela, fechar) encerra o login;
  // - recarregar a página encerra o login;
  // - depois de X minutos sem tocar na tela, encerra o login.
  LOGOUT_ON_LEAVE: true,
  INACTIVITY_MINUTES: 5,

  // Fuso usado para decidir em que "dia" cada bipagem cai (virada à meia-noite daqui).
  TIMEZONE: 'America/Sao_Paulo',

  // Tabela do histórico e quantidade de registros carregados por vez.
  HISTORY_TABLE: 'historico_bipagens',
  HISTORY_PAGE_SIZE: 1000
};
