// ===== Modo claro / escuro =====
// O botão 🌙/☀️ fica no topo (ao lado de Sair) e na tela de login.
// A escolha fica salva neste aparelho (cada celular/tablet lembra o seu).
const Tema = {
  CHAVE: 'estoque_tema',

  atual() { return document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro'; },

  aplicar(t) {
    const escuro = t === 'escuro';
    if (escuro) document.documentElement.dataset.tema = 'escuro';
    else delete document.documentElement.dataset.tema;
    document.querySelectorAll('[data-tema-toggle]').forEach((b) => {
      b.textContent = escuro ? '☀️ Claro' : '🌙 Escuro';
      b.setAttribute('aria-label', escuro ? 'Mudar para modo claro' : 'Mudar para modo escuro');
    });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = escuro ? '#0E141B' : '#1E2A38';
  },

  alternar() {
    const novo = this.atual() === 'escuro' ? 'claro' : 'escuro';
    try { localStorage.setItem(this.CHAVE, novo); } catch (e) { /* navegador sem armazenamento */ }
    this.aplicar(novo);
  },

  init() {
    document.querySelectorAll('[data-tema-toggle]').forEach((b) => b.addEventListener('click', () => this.alternar()));
    this.aplicar(this.atual());
  }
};

document.addEventListener('DOMContentLoaded', () => Tema.init());
