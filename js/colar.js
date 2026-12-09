/* Produção - e-Shop Casa — aba Colar: conferir a lista e enviar para a produção */
'use strict';

/* =========================== COLAR =========================== */
function telaColar(){ if(!$('#lvData').value) $('#lvData').value=hoje(); desenharTeto();
  $('#lbUsaEstoque').classList.toggle('hide', !ESTOQUE_LIGADO);
  if(!telaColar._ini){ telaColar._ini=1; try{ if(localStorage.getItem('producao_usa_estoque')==='0') $('#usaEstoque').checked=false; }catch(e){} } }
function desenharTeto(){
  document.querySelectorAll('.tetoTxt').forEach(el=>el.innerHTML = `Baús <b>${num(TETO.bau)}</b> peças · Base <b>${num(TETO.base)}</b> peças · Colchões <b>${num(TETO.colchao)}</b>`
    + (TETO_INFO.por?`<br>Última alteração: <b>${esc(TETO_INFO.por)}</b> em ${fmtDH(TETO_INFO.em)}`:''));
  $('#btnTeto').classList.toggle('hide', !posso('teto'));
}
$('#btnTetoHist').onclick=async()=>{
  let h=[]; try{ h=await DB.histTeto(); }catch(e){ toast('Erro: '+e.message,5000); return; }
  const f=v=>v?`Baús ${num(v.bau)} · Base ${num(v.base)} · Colchões ${num(v.colchao)}`:'—';
  abrirModal(`<h2>Histórico do teto</h2>${h.length?`<div class="scroll" style="max-height:60vh"><table class="tbl"><thead><tr><th>Quando</th><th>Quem</th><th>Antes</th><th>Depois</th></tr></thead><tbody>
    ${h.map(x=>`<tr><td style="white-space:nowrap">${fmtDH(x.em)}</td><td><b>${esc(x.por_nome||'—')}</b></td><td>${f(x.de)}</td><td>${f(x.para)}</td></tr>`).join('')}</tbody></table></div>`
    :'<p class="muted">O teto ainda não foi alterado. Está valendo o padrão: Baús 250, Base 400, Colchões 450.</p>'}
    <div class="row" style="margin-top:14px"><button class="btn ghost" data-close>Fechar</button></div>`);
};
$('#btnTeto').onclick=()=>{
  if(!posso('teto')) return;
  abrirModal(`<h2>Teto de produção por parte</h2><p class="muted">Cada categoria enche até o próprio teto, de cima para baixo; o que passar vai para a próxima parte. Bipartido conta 2 peças por venda. A alteração fica registrada no histórico com o seu nome.</p>
    <div class="grid2"><div><label class="f">Baús (peças)</label><input type="number" min="1" id="tBau" value="${TETO.bau}"></div>
    <div><label class="f">Base (peças)</label><input type="number" min="1" id="tBase" value="${TETO.base}"></div>
    <div><label class="f">Colchões</label><input type="number" min="1" id="tCol" value="${TETO.colchao}"></div></div>
    <div class="row" style="margin-top:14px"><button class="btn acc" id="tSalvar">Salvar</button><button class="btn ghost" data-close>Cancelar</button></div>`);
$('#tSalvar').onclick=async ev=>{
    const v={base:+$('#tBase').value, bau:+$('#tBau').value, colchao:+$('#tCol').value};
    if(!(v.base>0&&v.bau>0&&v.colchao>0)){ toast('Informe números maiores que zero.'); return; }
    ev.target.disabled=true;
    if(v.base===TETO.base && v.bau===TETO.bau && v.colchao===TETO.colchao){ fecharModal(); return; }
    try{ await DB.salvarTeto(v); TETO=v; TETO_INFO={por:USER.nome, em:new Date().toISOString()}; fecharModal(); desenharTeto(); if(PREVIEW.length) desenharPreview(); toast('Teto atualizado e registrado no histórico.'); }
    catch(e){ toast('Erro: '+e.message,5000); ev.target.disabled=false; }
  };
};
$('#btnLimpar').onclick=()=>{ $('#pasteBox').value=''; PREVIEW=[]; $('#preview').classList.add('hide'); };
$('#btnProcessar').onclick=async ev=>{
  const {linhas, erros} = lerColado($('#pasteBox').value);
  if(!linhas.length){ toast('Nada para conferir. Cole as linhas primeiro.'); return; }
  PREVIEW = linhas.map(l=>montarItem(l.sku, l.titulo, l.qtd, acharProduto(l.sku)));
  PREVIEW._erros = erros;
  if(usarEstoque()){ ev.target.disabled=true; ev.target.textContent='Consultando estoque…'; await carregarEstoque(); ev.target.disabled=false; ev.target.textContent='Conferir'; } else ESTQ=null;
  desenharPreview();
};
$('#usaEstoque').addEventListener('change', async e=>{ try{ localStorage.setItem('producao_usa_estoque', e.target.checked?'1':'0'); }catch(x){}
  if(PREVIEW.length){ await carregarEstoque(); desenharPreview(); } });
function desenharPreview(){
  const falt = PREVIEW.filter(i=>!i.encontrado), conj = PREVIEW.filter(i=>i.encontrado && ehConjugado(i));
  const {est, prod} = separarEstoque(PREVIEW);
  const partes = dividirPorProduto(prod, TETO), np = partes.length;
  const tot = somaCarga(partes.flat()), uEst = est.reduce((s,i)=>s+(i.estoque_qtd||0),0);
  $('#pvKpis').innerHTML = kpi('Partes',np)+kpi('Baús · peças',tot.bau)+kpi('Base · peças',tot.base)+kpi('Colchões',tot.colchao)+(ESTQ?.ok?kpi('Já no estoque · peças',uEst,'var(--ok)'):'')+kpi('Pedidos (linhas)',PREVIEW.length)+(falt.length?kpi('Sem cadastro',falt.length,'var(--bad)'):'');
  let al='';
  if(ESTQ?.ok) al+=`<div class="alert ok">Estoque consultado às ${new Date(ESTQ.em).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}: <b>${num(uEst)} peça(s)</b> já têm no estoque e não vão para a produção.</div>`;
  else if(ESTQ && !ESTQ.ok) al+=`<div class="alert warn"><b>Não consegui consultar o estoque</b> (${esc(ESTQ.erro)}). Se enviar assim, tudo vai para a produção.</div>`;
  if(np>1) al+=`<div class="alert warn">A lista passou do teto: ficou em <b>${np} partes</b>. Cada categoria enche até o teto de cima para baixo; quando um pedido não cabe inteiro, o box e o colchão dele podem ficar em partes diferentes (marcados "só box" / "só colchão").</div>`;
  if(conj.length) al+=`<div class="alert warn"><b>${conj.length} pedido(s) de Conjugado</b>: produto fora de linha, o box não entra na produção (${[...new Set(conj.map(i=>esc(i.sku)))].join(', ')}).</div>`;
  if(PREVIEW._erros?.length) al+=`<div class="alert warn"><b>Linhas ignoradas:</b><br>${PREVIEW._erros.map(esc).join('<br>')}</div>`;
  if(falt.length) al+= posso('editarBase')
    ? `<div class="alert bad"><b>${falt.length} SKU(s) não estão na base</b> e não entram no resumo nem no teto. Toque em <b>Cadastrar</b> na linha vermelha para corrigir antes de enviar.</div>`
    : `<div class="alert bad"><b>${falt.length} SKU(s) não estão na base:</b> ${[...new Set(falt.map(i=>esc(i.sku)))].join(', ')}. Pode enviar e avisar um Admin para cadastrar: assim que cadastrar, eles entram no resumo sozinhos.</div>`;
  else al+=`<div class="alert ok">Todos os SKUs foram encontrados na base.</div>`;
  $('#pvAlert').innerHTML=al;
  $('#pvEst').innerHTML = est.length ? `<div class="card"><h2>Já tem no estoque · ${num(uEst)} peça(s)</h2><p class="muted" style="margin-top:-4px">Quanto este pedido usa de cada peça e quanto tem no estoque agora. Essas peças não vão para a produção.</p>${htmlNoEstoque(est, ESTQ.saldo)}</div>` : '';
  const visto=new Set();
  const botoes=i=>{ const idx=i.ordem-1, prim=!visto.has(idx); visto.add(idx);
    return !prim?'':`${i.encontrado||!posso('editarBase')?'':`<button class="btn sm acc" data-cad="${idx}">Cadastrar</button> `}<button class="btn sm ghost" data-rm="${idx}" title="Remover pedido">✕</button>`; };
  let h=`<thead><tr><th class="n">#</th><th>SKU</th><th>Produto</th><th class="n">Qtd</th><th>Box</th><th class="n">Peças</th><th>Colchão</th><th>Tamanho</th><th></th></tr></thead><tbody>`;
  if(est.length){
    h+=`<tr><td colspan="9" style="background:var(--ok);color:#fff;font-weight:700">Já tem no estoque · ${num(uEst)} peça(s) — não vão para a produção</td></tr>`;
    h+=est.map(i=>`<tr><td class="n muted">${i.ordem}</td><td><b>${esc(i.sku)}</b></td><td style="min-width:220px">${esc(i.titulo)}${tagComp(i)}<div class="muted" style="font-size:12px">No estoque: ${esc(i.estoque_sku)} · ${num(i.estoque_qtd)} un.</div></td><td class="n">${i.qtd}</td>
      <td>${i.componente==='box'?esc(versaoBox(i)||'')+' '+esc(i.cor_box):''}</td><td class="n">${i.componente==='box'?i.qtd_box:''}</td><td>${i.componente==='colchao'?esc(i.modelo_colchao)+' '+esc(i.cor_colchao):''}</td><td>${esc(i.tamanho)}</td>
      <td style="white-space:nowrap">${botoes(i)}</td></tr>`).join('');
  }
  partes.forEach((p,k)=>{
    const s=somaCarga(p), cheia=s.bau>=TETO.bau&&s.base>=TETO.base&&s.colchao>=TETO.colchao;
    h+=`<tr><td colspan="9" style="background:var(--navy);color:#fff;font-weight:700">Parte ${k+1}${np>1?' de '+np:''}${np>1?' · '+fmtData(somaDias($('#lvData').value||hoje(),k)):''} · Baús ${fmtTeto(s.bau,TETO.bau)} · Base ${fmtTeto(s.base,TETO.base)} · Colchões ${fmtTeto(s.colchao,TETO.colchao)}${cheia?' · cheia':''}</td></tr>`;
    h+=p.map(i=>{
      return `<tr class="${i.encontrado?'':'miss'}"><td class="n muted">${i.ordem}</td><td><b>${esc(i.sku)}</b></td><td style="min-width:220px">${esc(i.titulo)}${tagComp(i)}${ESTQ?.ok&&i._est?`<div class="muted" style="font-size:12px">Saldo no estoque: ${esc(i._est)}</div>`:''}</td><td class="n">${i.qtd}</td>
      <td>${esc(versaoBox(i)||'')} ${esc(i.cor_box)}</td><td class="n">${i.qtd_box??''}</td><td>${esc(i.modelo_colchao)} ${esc(i.cor_colchao)}</td><td>${esc(i.tamanho)}</td>
      <td style="white-space:nowrap">${botoes(i)}</td></tr>`; }).join('');
  });
  $('#pvTbl').innerHTML = h+'</tbody>';
  if(!np && est.length) h+=`<tr><td colspan="9" class="muted">Nada para produzir: tudo já tem no estoque.</td></tr>`;
  $('#btnSalvarLote').textContent = np>1 ? `Enviar ${np} lotes (Parte 1 a ${np})` : 'Enviar lote';
  $('#preview').classList.remove('hide');
}
$('#pvTbl').onclick = e=>{
  const c=e.target.dataset.cad, r=e.target.dataset.rm;
  if(c!==undefined){ const it=PREVIEW[c]; abrirProduto({sku:it.sku, nome:it.titulo}, true, ()=>{ PREVIEW.forEach((x,k)=>{ if(!x.encontrado){ const p=acharProduto(x.sku); if(p) PREVIEW[k]={...x, ...montarItem(x.sku,x.titulo,x.qtd,p)};} }); desenharPreview(); }); }
  if(r!==undefined){ PREVIEW.splice(+r,1); PREVIEW.length?desenharPreview():$('#preview').classList.add('hide'); }
};
$('#btnSalvarLote').onclick = async e=>{
  if(!PREVIEW.length) return;
  const falt=PREVIEW.filter(i=>!i.encontrado).length;
  if(falt && !await pergunta(`${falt} SKU(s) sem cadastro não vão aparecer no resumo até serem cadastrados. Enviar mesmo assim?`)) return;
  e.target.disabled=true;
  try{
    let sep = separarEstoque(PREVIEW);
    if(ESTQ?.ok){   // confere de novo na hora de enviar: o estoque pode ter mudado
      const assin=s=>JSON.stringify(s.est.map(i=>[i.ordem,i.componente,i.estoque_qtd]));
      const antes=assin(sep); await carregarEstoque(); sep=separarEstoque(PREVIEW);
      if(!ESTQ?.ok || assin(sep)!==antes){ desenharPreview(); toast('O estoque mudou desde a conferência. Confira a lista de novo e envie.',6000); return; } }
    const partes = dividirPorProduto(sep.prod, TETO), desc=$('#lvDesc').value.trim(), data=$('#lvData').value||hoje();
    if(!partes.length) partes.push([]);
    if(sep.est.length) partes[0] = [...sep.est, ...partes[0]].sort((a,b)=>a.ordem-b.ordem || (a.origem==='estoque'?0:1)-(b.origem==='estoque'?0:1));
    const np=partes.length, soEst=!sep.prod.length;
    const grupo = Date.now().toString(36)+Math.random().toString(36).slice(2,7);
    const ids=[];
    for(let k=0;k<np;k++){
      // todas as linhas com as mesmas colunas: no envio em lote, coluna que falta vira vazio (e "origem" não pode ser vazia)
      const itens = partes[k].map(({_est,...i})=>({...i, origem:i.origem||'producao', estoque_code:i.estoque_code??null, estoque_sku:i.estoque_sku??null, estoque_qtd:i.estoque_qtd??null, componente:i.componente??null}));
      const l = await DB.criarLote({data:somaDias(data,k), descricao:(desc||'Pedidos')+(np>1?` — Parte ${k+1} de ${np}`:'')+(soEst?' (só estoque)':''), grupo, parte:k+1, partes:np}, itens);
      ids.push('#'+l.id);
    }
    const uE=sep.est.reduce((s,i)=>s+(i.estoque_qtd||0),0), tE=uE?` ${num(uE)} peça(s) já tinham no estoque.`:'';
    toast((np>1 ? `${np} lotes enviados para a produção (${ids.join(', ')}).` : soEst ? `Lote ${ids[0]} criado: tudo já tem no estoque.` : `Lote ${ids[0]} enviado para a produção (${PREVIEW.length} pedidos).`)+tE, 5500);
    $('#btnLimpar').click(); $('#lvDesc').value='';
  }catch(err){ toast('Erro ao salvar: '+err.message, 5000); }
  finally{ e.target.disabled=false; }
};
const kpi=(t,v,cor)=>`<div class="kpi"><b style="${cor?'color:'+cor:''}">${typeof v==='number'?num(v):esc(v)}</b><span>${t}</span></div>`;

// mudou a data: atualiza as datas das partes na conferência (Parte 2 = +1 dia, Parte 3 = +2...)
$('#lvData').addEventListener('change', ()=>{ if(PREVIEW.length) desenharPreview(); });
