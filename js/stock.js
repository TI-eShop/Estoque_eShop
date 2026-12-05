// Estoque: quantidades, bipagem, sincronização com o Supabase e tela do catálogo.
// Confirmação antes de gravar a bipagem (botões grandes, pensados para o celular).
const Confirm = {
  open: false,
  _onYes: null,

  bind() {
    $('btnConfirmYes').addEventListener('click', () => this.close(true));
    $('btnConfirmNo').addEventListener('click', () => this.close(false));
    document.addEventListener('keydown', (e) => { if (this.open && e.key === 'Escape') this.close(false); });
  },

  ask({ tipo, prod, code, qty, onYes }) {
    const entrada = tipo !== 'saida'; // entrada e devolução somam 1
    $('confirmBox').className = 'confirm-box ' + tipo;
    const devolucao = tipo === 'devolucao';
    $('confirmTitle').textContent = devolucao ? 'Registrar DEVOLUÇÃO deste produto?'
      : entrada ? 'Dar ENTRADA neste produto?' : 'Dar SAÍDA neste produto?';
    $('confirmName').textContent = prod.name.trim();
    $('confirmDesc').textContent = prod.desc;
    $('confirmCodes').textContent = `${prod.sku} · ${code}`;
    $('confirmStock').textContent = `Estoque atual: ${qty} → ficará ${entrada ? qty + 1 : qty - 1}`;
    $('btnConfirmYes').textContent = devolucao ? '↺ Confirmar devolução (+1)'
      : entrada ? '✔ Confirmar entrada (+1)' : '✖ Confirmar saída (−1)';
    this._onYes = onYes;
    this.open = true;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    $('confirmModal').classList.remove('hidden');
  },

  close(yes) {
    if (!this.open) return;
    const fn = this._onYes;
    this.open = false;
    this._onYes = null;
    $('confirmModal').classList.add('hidden');
    if (yes && fn) fn();
    else UI.toast('Bipagem não confirmada. Nada foi alterado.', 'error');
    // Foco automático só onde há teclado físico.
    if (window.matchMedia('(hover: hover)').matches) $('barcodeInput').focus();
  }
};

const Stock = {
  data: {},
  search: '',
  scanMode: 'entrada', // só vale para o master: 'entrada', 'saida' ou 'devolucao'

  setScanMode(mode) {
    this.scanMode = ['saida', 'devolucao'].includes(mode) ? mode : 'entrada';
    document.querySelectorAll('#masterMode button').forEach((b) =>
      b.classList.toggle('active', b.dataset.scan === this.scanMode));
  },

  init() {
    Object.keys(productsDB).forEach((code) => {
      this.data[code] = { qty: 0, lastAction: 'Nenhuma' };
    });
    Confirm.bind();
  },

  // ---------- Supabase ----------
  // Mensagem amigável para os erros que vêm das funções do banco.
  rpcError(error, acao) {
    const text = ((error && error.message) || '') + ' ' + ((error && error.code) || '');
    if (dbMissing(error)) return 'Falta rodar o arquivo sql/seguranca.sql no Supabase.';
    if (/Sem saldo/i.test(text)) return '⚠ Produto sem saldo disponível!';
    if (/Sem permissao|42501/i.test(text)) return 'Você não tem permissão para isso.';
    if (/JWT|token/i.test(text)) return 'Sua sessão expirou. Saia e entre de novo.';
    return `Erro ao ${acao}: ${error.message}`;
  },

  // Aplica o resultado que o banco devolveu (quantidade nova + linha do histórico).
  applyResult(code, result) {
    if (!result) return;
    if (this.data[code] && typeof result.qty === 'number') {
      this.data[code].qty = result.qty;
      if (result.historico) this.data[code].lastAction = this.actionLabel(result.historico);
    }
    if (result.historico && result.historico.id) History.add(result.historico);
    this.render();
  },

  actionLabel(h) {
    const who = h.username || '';
    if (h.tipo === 'saida') return `Saida (-1) — ${who}`;
    if (h.tipo === 'devolucao') return `Devolução (+1) — ${who}`;
    if (h.tipo === 'ajuste') return `Ajuste Admin — ${who}`;
    return `Entrada (+1) — ${who}`;
  },

  async load() {
    const { data, error } = await db.from('estoque').select('*');
    if (error) { UI.toast('Erro ao carregar estoque: ' + error.message, 'error'); return; }
    (data || []).forEach((row) => {
      if (this.data[row.code]) {
        this.data[row.code] = { qty: row.qty, lastAction: row.last_action || 'Nenhuma' };
      }
    });
    this.render();
  },

  subscribe() {
    db.channel('realtime:estoque')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estoque' }, (payload) => {
        const row = payload.new;
        if (row && this.data[row.code]) {
          this.data[row.code] = { qty: row.qty, lastAction: row.last_action || 'Nenhuma' };
          this.render();
        }
      })
      .subscribe();
  },

  // ---------- Bipagem ----------
  // Valida o código e pede confirmação; só grava depois do "Confirmar".
  process(raw) {
    const code = String(raw || '').trim();
    const user = Auth.user;
    if (!code || !user) return;
    if (Confirm.open) return; // já há uma confirmação aberta

    const prod = productsDB[code];
    if (!prod) {
      UI.toast(`Atenção: código de barras (${code}) não cadastrado!`, 'error');
      return;
    }

    // entrada, devolução e admin somam 1; saída subtrai 1. O master escolhe no seletor da tela de bipar.
    const tipo = user.mode === 'saida' ? 'saida'
      : user.mode === 'devolucao' ? 'devolucao'
      : Auth.isMaster() ? this.scanMode : 'entrada';
    const item = this.data[code];
    if (tipo === 'saida' && item.qty <= 0) { UI.toast('⚠ Produto sem saldo disponível!', 'error'); return; }

    Confirm.ask({ tipo, prod, code, qty: item.qty, onYes: () => this.apply(code, prod, tipo) });
  },

  // Grava a bipagem já confirmada. Quem soma/subtrai é o banco (função registrar_bipagem),
  // então duas pessoas bipando o mesmo produto ao mesmo tempo não perdem unidades.
  async apply(code, prod, tipo) {
    if (!Auth.user) return;
    const { data, error } = await db.rpc('registrar_bipagem', {
      p_code: code, p_tipo: tipo, p_sku: prod.sku, p_produto: prod.name.trim(), p_descricao: prod.desc
    });
    if (error) {
      console.error('Erro na bipagem:', error);
      UI.toast(this.rpcError(error, 'gravar a bipagem'), 'error');
      return;
    }
    this.applyResult(code, data);
    const label = tipo === 'saida' ? '✖ SAÍDA' : tipo === 'devolucao' ? '↺ DEVOLUÇÃO' : '✔ ENTRADA';
    UI.toast(`${label}: ${prod.name.trim()} (${prod.desc}) · estoque ${data.qty}`, 'success');
  },

  // ---------- Ajustes (somente master; o banco confere de novo) ----------
  async setQty(code, value) {
    if (!Auth.isMaster()) {
      UI.toast('Apenas o master pode editar o estoque.', 'error');
      this.render();
      return;
    }
    const qty = parseInt(value, 10);
    if (isNaN(qty) || qty < 0) { this.render(); return; }
    const prod = productsDB[code];

    const { data, error } = await db.rpc('ajustar_estoque', {
      p_code: code, p_qty: qty, p_sku: prod.sku, p_produto: prod.name.trim(), p_descricao: prod.desc
    });
    if (error) {
      console.error('Erro no ajuste:', error);
      UI.toast(this.rpcError(error, 'ajustar o estoque'), 'error');
      await this.load();
      return;
    }
    this.applyResult(code, data);
  },

  async reset() {
    if (!Auth.isMaster()) {
      UI.toast('Apenas o master pode zerar o estoque.', 'error');
      return;
    }
    const senha = await UI.dialog({
      title: 'Zerar TODO o estoque?',
      message: 'Todos os produtos ficam com 0 unidades. Isso fica registrado no histórico.',
      confirmText: 'Zerar estoque',
      danger: true,
      password: true
    });
    if (senha === null) return;
    if (!(await Auth.reverify(senha))) { UI.toast('Senha incorreta. Nada foi alterado.', 'error'); return; }

    const { data, error } = await db.rpc('zerar_estoque');
    if (error) {
      console.error('Erro ao zerar estoque:', error);
      UI.toast(this.rpcError(error, 'zerar o estoque'), 'error');
      return;
    }
    if (data && data.historico && data.historico.id) History.add(data.historico);
    await this.load();
    UI.toast('✔ Estoque zerado com sucesso!', 'success');
  },

  // ---------- Tela ----------
  render() {
    const list = $('stockList');
    if (!list) return;

    const term = this.search.toLowerCase().trim();
    const master = Auth.isMaster();
    let totalUnits = 0;
    let html = '';
    let shown = 0;

    Object.keys(productsDB).forEach((code) => {
      const prod = productsDB[code];
      const item = this.data[code] || { qty: 0, lastAction: 'Nenhuma' };
      totalUnits += item.qty;

      if (term && !`${prod.name} ${prod.desc} ${prod.sku} ${code}`.toLowerCase().includes(term)) return;
      shown++;

      const badge = item.lastAction.includes('Entrada') ? 'badge-in'
        : (item.lastAction.includes('Saida') ? 'badge-out'
        : (item.lastAction.includes('Devolu') ? 'badge-ret' : 'badge-neutral'));

      const qty = master
        ? `<input type="number" inputmode="numeric" min="0" class="qty-input" value="${item.qty}" data-code="${esc(code)}">`
        : `<strong>${item.qty}</strong>`;

      html += `
        <div class="stock-item">
          <div class="si-main">
            <strong>${esc(prod.name.trim())}</strong>
            <span class="desc">${esc(prod.desc)}</span>
            <span class="codes">${esc(prod.sku)} · ${esc(code)}</span>
            <span class="badge ${badge}">${esc(item.lastAction)}</span>
            <button type="button" class="btn-label" data-code="${esc(code)}">Baixar Etiqueta</button>
          </div>
          <div class="si-qty">${qty}</div>
        </div>`;
    });

    // Não recria a lista enquanto o master está digitando uma quantidade.
    const active = document.activeElement;
    const editing = active && active.classList && active.classList.contains('qty-input');
    if (!editing) {
      const top = list.scrollTop; // mantém a posição da rolagem ao atualizar
      list.innerHTML = html;
      list.scrollTop = top;
    }

    $('noResults').classList.toggle('hidden', shown > 0);
    $('dashTotalUnits').textContent = totalUnits;
    $('totalItems').textContent = `Total geral em estoque: ${totalUnits} unidades`;
  },

  // Baixa a etiqueta (PNG) do produto, guardada no Supabase Storage (bucket "etiquetas",
  // um arquivo por código de barras). O bucket é privado: o download usa o login de quem pediu.
  async downloadLabel(code) {
    const prod = productsDB[code];
    if (!prod || !Auth.user) return;
    const nome = `Etiqueta - ${prod.name.trim()} ${prod.desc} - ${code}`.replace(/[\\/:*?"<>|]/g, '');

    const { data: blob, error } = await db.storage.from(APP_CONFIG.LABELS_BUCKET).download(`${code}.png`);
    if (error || !blob) {
      console.error('Falha ao baixar etiqueta:', error);
      const naoExiste = /not.?found|404|Object not found/i.test(((error && error.message) || '') + ' ' + ((error && error.statusCode) || ''));
      UI.toast(naoExiste ? `Etiqueta de ${prod.name.trim()} (${prod.desc}) ainda não foi enviada.` : 'Não foi possível baixar a etiqueta.', 'error');
      return;
    }

    // Baixar o arquivo pode abrir outra tela no celular; esta marca evita o logout por "saiu do app".
    App.allowLeave(15000);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${nome}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },

  exportCsv() {
    let csv = 'Codigo,SKU,Produto,Descricao,Quantidade,Ultima_Acao\n';
    Object.keys(productsDB).forEach((code) => {
      const p = productsDB[code];
      const s = this.data[code] || { qty: 0, lastAction: 'Nenhuma' };
      csv += [csvCell(code), csvCell(p.sku), csvCell(p.name.trim()), csvCell(p.desc), s.qty, csvCell(s.lastAction)].join(',') + '\n';
    });
    downloadCsv(`estoque_${DateUtil.today()}.csv`, csv);
  }
};
