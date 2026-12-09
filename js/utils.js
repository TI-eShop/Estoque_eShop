/* Produção - e-Shop Casa — utilidades: configuração, permissões, datas, avisos, janela e confirmação */
'use strict';

const CFG = window.PRODUCAO_CONFIG || {};
const DEMO = !!window.DEMO_SEED || !CFG.supabaseUrl;
const LOGIN_DOMAIN = CFG.loginDomain || 'producao.app';
/* senha curta (4 ou 5 caracteres): recebe um complemento antes de ir ao Supabase, que exige 6 (mesma regra do Estoque) */
const PASSWORD_PAD = CFG.passwordPad || '#prod';
const senhaAuth = s => s.length < 6 ? s + PASSWORD_PAD : s;
/* ---------- modo claro / escuro (fica salvo no aparelho) ---------- */
function aplicarTema(t){
  const esc = t==='escuro';
  if(esc) document.documentElement.dataset.tema='escuro'; else delete document.documentElement.dataset.tema;
  document.querySelectorAll('[data-tema-toggle]').forEach(b=>{ b.textContent = esc ? '☀️ Claro' : '🌙 Escuro'; b.setAttribute('aria-label', esc?'Mudar para modo claro':'Mudar para modo escuro'); });
  const m=document.querySelector('meta[name="theme-color"]'); if(m) m.content = esc ? '#0E141B' : '#1E2A38';
}
function alternarTema(){
  const novo = document.documentElement.dataset.tema==='escuro' ? 'claro' : 'escuro';
  try{ localStorage.setItem('producao_tema', novo); }catch(e){}
  aplicarTema(novo);
}
const MIN_SENHA = 4;   // mínimo para entrar e para criar login (igual ao Estoque)
/* usuário do login igual ao Estoque: "Lucas D" vira "lucas.d" (sem acento, minúsculo, espaço vira ponto) */
const slugUsuario = s => String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'.').replace(/^\.+|\.+$/g,'');
const INATIVIDADE_MIN = CFG.logoutMinutos || 20;

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* soma dias a uma data 'AAAA-MM-DD' (sem problema de fuso) */
const somaDias = (d,n) => { const [a,m,dd]=d.split('-').map(Number); const x=new Date(Date.UTC(a,m-1,dd+n)); return x.toISOString().slice(0,10); };
const hoje = () => new Date(Date.now() - new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
const diasAtras = n => { const d=new Date(); d.setDate(d.getDate()-n); return new Date(d - d.getTimezoneOffset()*60000).toISOString().slice(0,10); };
const fmtData = s => s ? s.split('-').reverse().join('/') : '';
const fmtDH = s => { if(!s) return '—'; const d=new Date(s); return isNaN(d)?'—':d.toLocaleDateString('pt-BR')+' às '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}); };
const num = n => (n||0).toLocaleString('pt-BR');
function toast(msg, ms=2600){ const t=$('#toast'); t.textContent=msg; t.classList.toggle('erro', /^(Erro|Não|Nada|Preencha|A senha|Usuário:|Informe|Nenhum)/.test(msg)); t.classList.remove('hide'); clearTimeout(t._h); t._h=setTimeout(()=>t.classList.add('hide'),ms); }
const PAPEL_NOME = {admin_master:'Admin Master', admin:'Admin', expedicao:'Expedição', producao:'Produção'};
/* quem pode o quê */
const PERM = {
  colar:        ['admin_master','admin','expedicao'],
  editarBase:   ['admin_master','admin'],
  mudarStatus:  ['admin_master','admin','producao'],
  excluirLote:  ['admin_master','expedicao'],
  editarLote:   ['admin_master','expedicao'],
  teto:         ['admin_master','admin','producao'],
  usuarios:     ['admin_master'],
};
const posso = acao => !!USER && PERM[acao].includes(USER.papel);
/* Expedição só edita/apaga lote que ainda está Aberto; Admin Master sempre */
const possoNoLote = (acao,l) => posso(acao) && (USER.papel==='admin_master' || l.status==='aberto');
const STATUS_NOME = {aberto:'Aberto', em_producao:'Em produção', concluido:'Concluído'};
const CAMPOS = ['sku','nome','tipo','cor_box','cor_colchao','tamanho','modelo_colchao','modelo_box','bipartido'];
const ROTULO = {sku:'SKU',nome:'Nome',tipo:'Tipo',cor_box:'Cor base/box',cor_colchao:'Cor colchão',tamanho:'Tamanho',modelo_colchao:'Modelo',modelo_box:'Modelo box',bipartido:'Bipartido?'};
/* colunas que aparecem na aba Base, nesta ordem */
const VISTA = ['sku','nome','tipo','tamanho','modelo_colchao','cor_box','cor_colchao'];
/* o Tipo da planilha define o box: "Baú Bipartido", "Base Avulso", "Colchão Avulso"... */
/* categoria do box no resumo (bipartido só existe em Casal e Queen, então não separa por tamanho) */
const versaoBox = i => i.modelo_box || null;
function tipoParaBox(tipo){ tipo=(tipo||'').trim(); const mb = (!tipo || tipo==='Colchão Avulso') ? null : (tipo.replace(' Avulso','').trim()||null);
  return { modelo_box: mb, bipartido: mb ? (mb.includes('Bipartido')?'Bipartido':'Box') : null }; }
const TIPOS = ['Baú','Base','Baú Bipartido','Base Bipartido','Baú Avulso','Base Avulso','Baú Bipartido Avulso','Base Bipartido Avulso','Colchão Avulso'];

/* ordem de exibição (o que não estiver na lista vai no fim, em ordem alfabética) */
const ORDEM = {
  bipartido:['Bipartido','Box'],
  modelo_box:['Baú Bipartido','Base Bipartido','Baú','Base'],
  _mb:['Baú Bipartido','Base Bipartido','Baú','Base'],
  tamanho:['Solteiro','Viúva','Casal','Queen','King'],
  modelo_colchao:['D20','Life Gold D26','D33','LIFE D33','PRIME D45','Comfort Class','Paris','Londres'],
};
function ordenar(campo){ const o=ORDEM[campo]||[]; return (a,b)=>{ const ia=o.indexOf(a), ib=o.indexOf(b);
  if(ia>=0&&ib>=0) return ia-ib; if(ia>=0) return -1; if(ib>=0) return 1; return String(a).localeCompare(String(b),'pt-BR'); }; }


/* ---------- confirmação ---------- */
function pergunta(msg){ return new Promise(res=>{ $('#pergMsg').textContent=msg; $('#perg').classList.remove('hide');
  const fim=v=>{ $('#perg').classList.add('hide'); $('#pergSim').onclick=$('#pergNao').onclick=null; res(v); };
  $('#pergSim').onclick=()=>fim(true); $('#pergNao').onclick=()=>fim(false); }); }
/* ---------- modal ---------- */
function abrirModal(html){ $('#modalBody').innerHTML=html; $('#modal').classList.remove('hide'); const f=$('#modalBody').querySelector('input:not([readonly]),textarea'); f&&setTimeout(()=>f.focus(),50); }
function fecharModal(){ $('#modal').classList.add('hide'); $('#modalBody').innerHTML=''; }
