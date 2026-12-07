// Login, sessão e permissões — feitos pelo Supabase Auth.
// O navegador guarda só o token do login; quem decide o que cada um pode fazer é o banco.
const Auth = {
  user: null, // { id, username, role, mode, label }

  isAdmin() { return !!this.user && this.user.mode === 'admin'; },
  isMaster() { return !!this.user && this.user.role === 'master'; },

  roleLabel(role) {
    if (role === 'entrada') return 'Operador de Entrada';
    if (role === 'saida') return 'Operador de Saída';
    if (role === 'devolucao') return 'Operador de Devolução';
    if (role === 'master') return 'Administrador Master';
    return 'Administrador';
  },

  // "Lucas D'" -> "lucas.d" (mesma regra da função gerenciar-usuario).
  slug(username) {
    return String(username || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '');
  },

  // Senha enviada ao Supabase: as curtas (< 6) recebem o complemento.
  authPassword(password) {
    return password.length < 6 ? password + APP_CONFIG.PASSWORD_PAD : password;
  },

  emailOf(username) { return `${this.slug(username)}@${APP_CONFIG.EMAIL_DOMAIN}`; },

  // Lê o perfil de quem está logado. Sem perfil = sem acesso.
  async loadProfile(authUser) {
    const { data, error } = await db.from('perfis').select('username, role').eq('id', authUser.id).maybeSingle();
    if (error) {
      console.error('Erro ao ler o perfil:', error);
      return { erro: dbMissing(error) ? 'Falta rodar o arquivo sql/seguranca.sql no Supabase.' : 'Erro ao ler o perfil.' };
    }
    if (!data) return { erro: 'Este login não tem perfil de acesso. Fale com o administrador.' };
    const role = data.role;
    return {
      user: {
        id: authUser.id,
        email: authUser.email,
        username: data.username,
        role,
        mode: role === 'master' ? 'admin' : role,
        label: this.roleLabel(role)
      }
    };
  },

  // Retorna true se o login deu certo.
  async login(usernameRaw, passwordRaw) {
    const username = usernameRaw.trim();
    if (!this.slug(username) || !passwordRaw) { UI.loginMsg('Preencha usuário e senha.', 'error'); return false; }
    UI.loginMsg('Verificando...');

    const { data, error } = await db.auth.signInWithPassword({ email: this.emailOf(username), password: this.authPassword(passwordRaw) });
    if (error || !data.user) {
      const muitas = error && /rate|too many/i.test(error.message || '');
      UI.loginMsg(muitas ? 'Muitas tentativas. Aguarde alguns minutos.' : 'Usuário ou senha incorretos.', 'error');
      return false;
    }

    const res = await this.loadProfile(data.user);
    if (res.erro) {
      await db.auth.signOut({ scope: 'local' });
      UI.loginMsg(res.erro, 'error');
      return false;
    }
    this.user = res.user;
    db.rpc('registrar_login').then(() => {}, () => {});
    return true;
  },

  // Confere a senha de novo antes de ações perigosas (zerar). Não guarda a senha.
  async reverify(password) {
    if (!this.user || !password) return false;
    const { error } = await db.auth.signInWithPassword({ email: this.user.email, password: this.authPassword(password) });
    return !error;
  },

  // Recupera a sessão depois de recarregar a página (na mesma aba).
  async restore() {
    const { data } = await db.auth.getSession();
    const session = data && data.session;
    if (!session) return false;
    const res = await this.loadProfile(session.user);
    if (res.erro) { await this.logout(); return false; }
    this.user = res.user;
    return true;
  },

  async logout() {
    this.user = null;
    // scope 'local': encerra só ESTE aparelho (o mesmo login em outro celular continua).
    try { await db.auth.signOut({ scope: 'local' }); } catch (e) { /* sem rede: a sessão já saiu da memória */ }
  }
};
