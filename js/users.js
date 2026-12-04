// Gestão de logins (somente master).
// Criar e excluir passa pela Edge Function "gerenciar-usuario", que roda no servidor
// e confere de novo se quem pediu é o master.
const Users = {
  fmtLogin(v) {
    return `${DateUtil.dateBr(v)} às ${DateUtil.time(v)}`;
  },

  async load() {
    if (!Auth.isMaster()) return;
    const list = $('usersList');
    const { data, error } = await db.from('perfis').select('id, username, role, created_at, ultimo_login')
      .order('created_at', { ascending: true });
    if (error) {
      UI.toast(dbMissing(error) ? 'Falta rodar o arquivo sql/seguranca.sql no Supabase.' : 'Erro ao carregar logins: ' + error.message, 'error');
      return;
    }

    if (!data || data.length === 0) {
      list.innerHTML = '<div class="empty">Nenhum login cadastrado.</div>';
      return;
    }

    const top = list.scrollTop;
    list.innerHTML = data.map((u) => {
      const badge = u.role === 'entrada' ? 'badge-in' : (u.role === 'saida' ? 'badge-out' : (u.role === 'devolucao' ? 'badge-ret' : 'badge-neutral'));
      const created = u.created_at ? DateUtil.dateBr(u.created_at) : '-';
      const last = u.ultimo_login ? this.fmtLogin(u.ultimo_login) : 'sem registro';
      const canDelete = u.role !== 'master' && u.id !== Auth.user.id;
      return `
        <div class="user-item">
          <div class="meta">
            <strong>${esc(u.username)}</strong>
            <small>Criado em ${esc(created)}</small>
            <small>Último login: ${esc(last)}</small>
            <span class="badge ${badge}">${esc(Auth.roleLabel(u.role))}</span>
          </div>
          ${canDelete ? `<button type="button" class="btn-delete" data-id="${esc(u.id)}" data-name="${esc(u.username)}">Excluir</button>` : ''}
        </div>`;
    }).join('');
    list.scrollTop = top;
  },

  // Chama a função do servidor e devolve a mensagem de erro (ou null se deu certo).
  async call(body) {
    const { data, error } = await db.functions.invoke('gerenciar-usuario', { body });
    if (!error) return null;
    // O erro da função vem no corpo da resposta: { erro: '...' }
    try {
      const detail = error.context && typeof error.context.json === 'function' ? await error.context.json() : null;
      if (detail && detail.erro) return detail.erro;
    } catch (e) { /* ignora */ }
    if (/not found|404|Failed to send/i.test(error.message || '')) {
      return 'A função gerenciar-usuario ainda não foi publicada no Supabase.';
    }
    return (data && data.erro) || error.message || 'Erro desconhecido.';
  },

  async create(event) {
    event.preventDefault();
    if (!Auth.isMaster()) { UI.toast('Apenas o master pode criar logins.', 'error'); return; }

    const username = $('newUsername').value.trim();
    const senha = $('newPassword').value;
    const role = $('newRole').value;
    if (senha.length < APP_CONFIG.MIN_PASSWORD) { UI.toast(`A senha precisa ter pelo menos ${APP_CONFIG.MIN_PASSWORD} caracteres.`, 'error'); return; }

    const btn = event.submitter || $('createUserForm').querySelector('button[type="submit"]');
    btn.disabled = true;
    const erro = await this.call({ acao: 'criar', username, senha, role });
    btn.disabled = false;

    if (erro) { UI.toast('Erro ao criar login: ' + erro, 'error'); return; }
    UI.toast(`Login "${username}" criado com sucesso!`, 'success');
    $('createUserForm').reset();
    this.load();
  },

  async remove(id, username) {
    if (!Auth.isMaster()) { UI.toast('Apenas o master pode excluir logins.', 'error'); return; }
    const ok = await UI.dialog({
      title: `Excluir o login "${username}"?`,
      message: 'A pessoa deixa de conseguir entrar. As bipagens dela continuam no histórico.',
      confirmText: 'Excluir login',
      danger: true
    });
    if (ok === null) return;

    const erro = await this.call({ acao: 'excluir', id });
    if (erro) { UI.toast('Erro ao excluir: ' + erro, 'error'); return; }
    UI.toast('Login removido.', 'success');
    this.load();
  }
};
