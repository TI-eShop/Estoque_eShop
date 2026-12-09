/* Produção - e-Shop Casa — aba Lotes: lista, produtos a fazer, editar e excluir */
'use strict';

/* =========================== LOTES =========================== */
async function telaLotes(){ if(!$('#ltDe').value){ $('#ltDe').value=diasAtras(30); $('#ltAte').value=somaDias(hoje(),30); } await listarLotes(); }
['#ltDe','#ltAte'].forEach(s=>$(s).addEventListener('change',listarLotes));
async function listarLotes(){
  let ls=[]; try{ ls=await DB.lotes($('#ltDe').value,$('#ltAte').value); }catch(e){ toast('Erro: '+e.message,5000); }
  LOTES_CACHE=ls;
  $('#ltList').innerHTML = ls.length ? ls.map(l=>`<div class="card"><div class="row" style="justify-content:space-between">
      <div style="flex:1 1 200px"><b>Lote #${l.id}</b> · ${fmtData(l.data)} ${l.descricao?'· '+esc(l.descricao):''}<div class="muted">${l.n_itens} pedidos${l.partes>1?` · <b style="color:var(--brass-dark)">Parte ${l.parte} de ${l.partes}</b>`:''}</div></div>
      <span class="pill st-${l.status}" style="flex:0 0 auto">${STATUS_NOME[l.status]}</span></div>
      <div class="hist">Enviado por <b>${esc(l.criado_por_nome||'—')}</b> em ${fmtDH(l.criado_em)}${l.status_em?`<br>Status "${STATUS_NOME[l.status]}" por <b>${esc(l.status_por_nome||'—')}</b> em ${fmtDH(l.status_em)}`:''}</div>
      <div class="row" style="margin-top:10px">
        <button class="btn sm ghost" data-ver="${l.id}">Ver itens e histórico</button>
        ${posso('mudarStatus')?`<select data-st="${l.id}" style="flex:0 1 170px;min-height:34px;padding:4px 8px">${Object.entries(STATUS_NOME).map(([k,v])=>`<option value="${k}" ${k===l.status?'selected':''}>${v}</option>`).join('')}</select>`:''}
        ${possoNoLote('editarLote',l)?`<button class="btn sm ghost" data-edit="${l.id}">Editar</button>`:''}
        ${possoNoLote('excluirLote',l)?`<button class="btn sm bad" data-del="${l.id}">Excluir</button>`:''}
      </div>
      <button class="lprodbtn${LOTES_ABERTOS.has(l.id)?' on':''}" data-prod="${l.id}"><span class="seta">▸</span> Produtos a fazer</button>
      <div class="lprod${LOTES_ABERTOS.has(l.id)?'':' hide'}" id="lp-${l.id}"></div></div>`).join('') : '<div class="card muted">Nenhum lote nesse período.</div>';
  for(const id of LOTES_ABERTOS) if($('#lp-'+id)) desenharProdutosLote(id);
}
/* visão dos produtos de um lote (abre e fecha dentro do card) */
const LOTES_ABERTOS = new Set();
/* editar lote: data, descrição, quantidades, remover e acrescentar pedidos */
async function editarLote(l){
  let its=[]; try{ its=(await DB.itens([l.id])).sort((a,b)=>(a.ordem??a.id)-(b.ordem??b.id)); }catch(e){ toast('Erro: '+e.message,5000); return; }
  const tirar=new Set();
  abrirModal(`<h2>Editar lote #${l.id}</h2>
    ${l.partes>1?`<p class="muted" style="margin-top:-4px">Parte ${l.parte} de ${l.partes}. Mudanças aqui não redividem as outras partes.</p>`:''}
    <div class="grid2"><div><label class="f">Data</label><input type="date" id="edData" value="${esc(l.data)}"></div>
      <div><label class="f">Descrição</label><input id="edDesc" value="${esc(l.descricao||'')}"></div></div>
    <div class="kpis" id="edKpis" style="margin-top:12px"></div><div id="edAviso"></div>
    <label class="f">Pedidos (${its.length})</label>
    <div class="scroll" style="max-height:42vh"><table class="tbl"><thead><tr><th class="n">#</th><th>SKU</th><th>Produto</th><th class="n">Qtd</th><th></th></tr></thead><tbody id="edTb">
      ${its.map((i,k)=>`<tr data-id="${i.id}"><td class="n muted">${i.ordem??k+1}</td><td><b>${esc(i.sku)}</b></td><td>${esc(i.titulo)}${tagComp(i)}</td>
        <td class="n"><input type="number" min="1" value="${i.qtd}" data-q="${i.id}" style="width:72px;min-height:38px;padding:6px 8px;text-align:center"></td>
        <td><button class="btn sm ghost" data-tira="${i.id}" title="Remover pedido">✕</button></td></tr>`).join('')}
    </tbody></table></div>
    <label class="f">Acrescentar pedidos no fim do lote (opcional — cole SKU, Produtos e Quantidade)</label>
    <textarea id="edAdd" style="min-height:90px"></textarea>
    <div class="row" style="margin-top:14px"><button class="btn acc" id="edSalvar">Salvar alterações</button><button class="btn ghost" data-close>Cancelar</button></div>`);
  const qtdDe=i=>{ const v=+document.querySelector(`[data-q="${i.id}"]`).value; return v>0?v:i.qtd; };
  const refaz=(i,q)=>{ const p=acharProduto(i.sku); let r=p?montarItem(i.sku,i.titulo,q,p):{...i,qtd:q}; if(i.componente) r=soComponente(r,i.componente,q); else if(ehConjugado(r)){ r.modelo_box=null; r.cor_box=null; r.qtd_box=null; }
    if(i.origem==='estoque') r={...r, origem:'estoque', estoque_qtd:q*(i.componente==='box'&&r.bipartido==='Bipartido'?UNID_BIP:1)};
    return r; };
  const recalc=()=>{ const novos=lerColado($('#edAdd').value).linhas.map(x=>montarItem(x.sku,x.titulo,x.qtd,acharProduto(x.sku)));
    const fic=its.filter(i=>!tirar.has(i.id)).map(i=>refaz(i,qtdDe(i)));
    const s=somaCarga([...fic,...novos]);
    $('#edKpis').innerHTML=kpi('Baús · peças',fmtTeto(s.bau,TETO.bau))+kpi('Base · peças',fmtTeto(s.base,TETO.base))+kpi('Colchões',fmtTeto(s.colchao,TETO.colchao));
    const passa=s.bau>TETO.bau||s.base>TETO.base||s.colchao>TETO.colchao;
    $('#edAviso').innerHTML=passa?`<div class="alert warn">Com essas alterações o lote passa do teto. Dá para salvar assim mesmo, ou mandar os pedidos a mais num lote novo pela aba Colar.</div>`:''; };
  recalc();
  $('#edTb').addEventListener('input',recalc); $('#edAdd').addEventListener('input',recalc);
  $('#edTb').addEventListener('click',e=>{ const id=+e.target.dataset.tira; if(!id) return; const tr=e.target.closest('tr');
    if(tirar.has(id)){ tirar.delete(id); tr.style.opacity=''; tr.style.textDecoration=''; e.target.textContent='✕'; }
    else{ tirar.add(id); tr.style.opacity='.45'; tr.style.textDecoration='line-through'; e.target.textContent='↺'; } recalc(); });
  $('#edSalvar').onclick=async ev=>{
    const add=lerColado($('#edAdd').value);
    if(add.erros.length){ toast('Erro: '+add.erros[0],5000); return; }
    if(tirar.size===its.length && !add.linhas.length){ toast('Não dá para deixar o lote vazio. Para apagar, use Excluir.',5000); return; }
    if(tirar.size && !await pergunta(`Remover ${tirar.size} pedido(s) deste lote?`)) return;
    ev.target.disabled=true;
    try{
      const patch={}; const dt=$('#edData').value, ds=$('#edDesc').value.trim()||null;
      if(dt && dt!==l.data) patch.data=dt; if(ds!==(l.descricao||null)) patch.descricao=ds;
      if(Object.keys(patch).length) await DB.atualizarLotes([l.id],patch);
      for(const i of its){ if(tirar.has(i.id)) continue; const q=qtdDe(i);
        if(q!==i.qtd){ const {sku,titulo,id,lote_id,ordem,...m}=refaz(i,q); await DB.atualizarItem(i.id, m); } }
      if(tirar.size) await DB.excluirItens([...tirar]);
      if(add.linhas.length){ let ord=Math.max(0,...its.map(i=>i.ordem||0));
        await DB.inserirItens(l.id, add.linhas.map(x=>{ const r=refaz({sku:x.sku,titulo:x.titulo},x.qtd); return {...r, componente:null, origem:'producao', ordem:++ord}; })); }
      fecharModal(); toast('Lote atualizado.'); LOTES_ABERTOS.has(l.id); listarLotes();
    }catch(e){ toast('Erro: '+e.message,5000); ev.target.disabled=false; }
  };
}
async function desenharProdutosLote(id){
  const box=$('#lp-'+id); if(!box) return;
  box.innerHTML='<p class="muted">Carregando…</p>';
  let its=[]; try{ its=await DB.itens([id]); }catch(e){ box.innerHTML=`<p class="muted">Erro: ${esc(e.message)}</p>`; return; }
  const es=its.filter(i=>i.origem==='estoque').sort((a,b)=>(a.ordem??a.id)-(b.ordem??b.id));
  its=its.filter(i=>i.origem!=='estoque').map(i=>{ if(i.encontrado) return i; const p=acharProduto(i.sku); return p ? {...i, ...montarItem(i.sku,i.titulo,i.qtd,p)} : i; });
  const bx=its.filter(i=>i.modelo_box && !ehConjugado(i)).map(i=>({...i,_mb:versaoBox(i)})), co=its.filter(i=>i.modelo_colchao);
  const rB=agrupar(bx,['_mb','tamanho','cor_box'],'qtd_box'), rC=agrupar(co,['modelo_colchao','tamanho','cor_colchao'],'qtd');
  const falt=its.filter(i=>!i.encontrado);
  const cl = somaCarga(its);
  box.innerHTML = `<div class="kpis">${kpi('Baús · peças',fmtTeto(cl.bau,TETO.bau))}${kpi('Base · peças',fmtTeto(cl.base,TETO.base))}${kpi('Colchões',fmtTeto(cl.colchao,TETO.colchao))}${falt.length?kpi('Sem cadastro',falt.length,'var(--bad)'):''}</div>
    ${falt.length?`<div class="alert bad">Fora da conta por falta de cadastro: ${[...new Set(falt.map(i=>esc(i.sku)))].join(', ')}</div>`:''}
    <div class="cols${rB.total&&rC.total?'':' um'}">
      ${rB.total?`<div><h3>Box (base e baú)</h3>${htmlGrupo(rB,['_mb','tamanho','cor_box'],'','lote',true)}</div>`:''}
      ${rC.total?`<div><h3>Colchões</h3>${htmlGrupo(rC,['modelo_colchao','tamanho','cor_colchao'],'','lote',true)}</div>`:''}
      ${!rB.total&&!rC.total?`<p class="muted">Nada a produzir neste lote${es.length?': tudo já tem no estoque':''}.</p>`:''}
    </div>${es.length?`<h3 style="margin:16px 0 8px">Já tem no estoque · ${num(es.reduce((s,i)=>s+(i.estoque_qtd||0),0))} peça(s)</h3>${htmlNoEstoque(es)}`:''}`;
}
$('#ltList').addEventListener('change', async e=>{
  const id=+e.target.dataset.st; if(!id || !posso('mudarStatus')) return;
  try{ await DB.atualizarLotes([id],{status:e.target.value}); toast('Status atualizado.'); listarLotes(); }catch(err){ toast('Erro: '+err.message,5000); } });
$('#ltList').addEventListener('click', async e=>{
  const pb=e.target.closest('[data-prod]');
  if(pb){ const id=+pb.dataset.prod, box=$('#lp-'+id), abrir=!LOTES_ABERTOS.has(id);
    abrir?LOTES_ABERTOS.add(id):LOTES_ABERTOS.delete(id);
    pb.classList.toggle('on',abrir); box.classList.toggle('hide',!abrir);
    if(abrir) desenharProdutosLote(id); return; }
  const d=e.target.dataset;
  if(d.edit){ const l=LOTES_CACHE.find(x=>x.id===+d.edit); if(l && possoNoLote('editarLote',l)) editarLote(l); return; }
  if(d.del && possoNoLote('excluirLote', LOTES_CACHE.find(x=>x.id===+d.del)||{})){ if(!await pergunta(`Excluir o lote #${d.del} e todos os itens? Não dá para desfazer.`)) return;
    try{ await DB.excluirLote(+d.del); toast('Lote excluído.'); listarLotes(); }catch(err){ toast('Erro: '+err.message,5000); } }
  if(d.ver){ const [its,hist]=await Promise.all([DB.itens([+d.ver]), DB.historico(+d.ver).catch(()=>[])]);
    const l=LOTES_CACHE.find(x=>x.id===+d.ver)||{};
    abrirModal(`<h2>Lote #${d.ver} — ${its.length} linhas</h2>
      <div class="hist" style="margin:-4px 0 12px">Enviado por <b>${esc(l.criado_por_nome||'—')}</b> em ${fmtDH(l.criado_em)}
        ${hist.map(h=>`<br>${fmtDH(h.em)} · <b>${esc(h.por_nome||'—')}</b> mudou de ${STATUS_NOME[h.status_de]||'—'} para <b>${STATUS_NOME[h.status_para]}</b>`).join('')}</div>
      <div class="scroll"><table class="tbl"><thead><tr><th class="n">#</th><th>SKU</th><th>Produto</th><th class="n">Qtd</th><th class="n">Box</th><th>Modelo box</th><th>Colchão</th><th>Tam.</th></tr></thead><tbody>
      ${its.sort((a,b)=>(a.ordem??a.id)-(b.ordem??b.id)||a.id-b.id).map((i,k)=>`<tr class="${i.encontrado?'':'miss'}"><td class="n muted">${i.ordem??k+1}</td><td>${esc(i.sku)}</td><td>${esc(i.titulo)}${tagComp(i)}</td><td class="n">${i.qtd}</td><td class="n">${i.qtd_box??''}</td><td>${esc(versaoBox(i))} ${esc(i.cor_box)}</td><td>${esc(i.modelo_colchao)} ${esc(i.cor_colchao)}</td><td>${esc(i.tamanho)}</td></tr>`).join('')}
      </tbody></table></div><div class="row" style="margin-top:12px"><button class="btn ghost" data-close>Fechar</button></div>`); }
});
