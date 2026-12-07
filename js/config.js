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

  // QUANDO O LOGIN É ENCERRADO
  // Sempre: ao FECHAR a aba/navegador, ao abrir o site numa aba NOVA e ao sair do site
  // para outra página (voltar depois pede login de novo). Recarregar a página mantém o login.
  // Opcional:
  //   LOGOUT_ON_TAB_SWITCH: true  -> também sai ao trocar de aba ou de aplicativo
  //   INACTIVITY_MINUTES: 10      -> também sai depois de 10 minutos sem tocar na tela (0 = desligado)
  LOGOUT_ON_TAB_SWITCH: false,
  INACTIVITY_MINUTES: 0,

  // Fuso usado para decidir em que "dia" cada bipagem cai (virada à meia-noite daqui).
  TIMEZONE: 'America/Sao_Paulo',

  // Tabela do histórico e quantidade de registros carregados por vez.
  HISTORY_TABLE: 'historico_bipagens',
  HISTORY_PAGE_SIZE: 1000
};
