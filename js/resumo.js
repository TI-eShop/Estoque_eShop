/* Produção - e-Shop Casa — aba Resumo: totais por categoria, filtros e impressão */
'use strict';

/* =========================== RESUMO =========================== */
let RS_LOTES=[], RS_SEL=new Set(), RS_ITENS=[], RS_EST=[];
async function telaResumo(){
  desenharTeto();
  if(!$('#rsDe').value){ $('#rsDe').value=diasAtras(7); $('#rsAte').value=somaDias(hoje(),30); }
  $('#btnEmProd').classList.toggle('hide', !posso('mudarStatus'));
  await carregarLotesResumo(true);
}
async function carregarLotesResumo(selTodos){
  try{
    const st=$('#rsStatus').value;
    RS_LOTES=(await DB.lotes($('#rsDe').value, $('#rsAte').value)).filter(l=> st==='pend' ? l.status!=='concluido' : (!st || l.status===st));
  }catch(e){ toast('Erro: '+e.message,5000); RS_LOTES=[]; }
  if(selTodos) RS_SEL=new Set(RS_LOTES.map(l=>l.id));
  else RS_SEL=new Set([...RS_SEL].filter(id=>RS_LOTES.some(l=>l.id===id)));
  $('#rsLotes').innerHTML = RS_LOTES.length ? RS_LOTES.map(l=>`<label><input type="checkbox" value="${l.id}" ${RS_SEL.has(l.id)?'checked':''}>
     <span style="flex:1"><b>#${l.id}</b> · ${fmtData(l.data)} ${l.descricao?'· '+esc(l.descricao):''}<br><span class="muted">${l.n_itens} pedidos${l.partes>1?` · Parte ${l.parte} de ${l.partes}`:''}</span></span>
     <span class="pill st-${l.status}">${STATUS_NOME[l.status]}</span></label>`).join('')
     : '<p class="muted">Nenhum lote nesse período.</p>';
  await montarResumo();
}
['#rsDe','#rsAte','#rsStatus'].forEach(s=>$(s).addEventListener('change',()=>carregarLotesResumo(true)));
$('#rsLotes').addEventListener('change',e=>{ const id=+e.target.value; e.target.checked?RS_SEL.add(id):RS_SEL.delete(id); montarResumo(); });

function agrupar(itens, chaves, campoQtd){
  const raiz={total:0, filhos:new Map()};
  for(const it of itens){ const q=it[campoQtd]||0; if(!q) continue; let n=raiz; n.total+=q;
    for(const k of chaves){ const v=it[k]||'(vazio)'; if(!n.filhos.has(v)) n.filhos.set(v,{total:0,filhos:new Map()}); n=n.filhos.get(v); n.total+=q; } }
  return raiz;
}
const filhosOrd=(n,campo)=>[...n.filhos.entries()].sort((a,b)=>ordenar(campo)(a[0],b[0]));
function htmlGrupo(raiz, campos, vazio, sec, semCaixa){
  // campos: [nível do cabeçalho escuro, nível da faixa laranja, nível das linhas]
  if(!raiz.total) return `<p class="muted">${vazio}</p>`;
  let h='';
  for(const [g1,n1] of filhosOrd(raiz,campos[0])){
    const k=sec+'|'+g1, off=!semCaixa && FILTRO.semPrint.has(k);
    h+=`<div class="grp${off?' semprint':''}"><div class="gh"><span>${esc(g1)}</span><span style="display:flex;gap:12px;align-items:center">${semCaixa?'':`<label><input type="checkbox" data-pk="${esc(k)}" ${off?'':'checked'}>Imprimir</label>`}<b class="tg">${num(n1.total)}</b></span></div>`;
    for(const [g2,n2] of filhosOrd(n1,campos[1])){
      h+=`<div class="sh"><span>${esc(g2)}</span><b class="ts">${num(n2.total)}</b></div>`;
      for(const [g3,n3] of filhosOrd(n2,campos[2])) h+=`<div class="ln"><span>${esc(g3)}</span><b>${num(n3.total)}</b></div>`;
    }
    h+='</div>';
  }
  return h;
}
/* filtros do resumo (ficam salvos no aparelho) */
const FILTRO = (()=>{ let s={}; try{ s=JSON.parse(localStorage.getItem('producao_filtro_resumo'))||{}; }catch(e){}
  return { semBox:new Set(s.semBox||[]), semCol:new Set(s.semCol||[]), semTam:new Set(s.semTam||[]), semPrint:new Set(s.semPrint||[]), ordem:s.ordem||'mtc' }; })();
function salvarFiltro(){ try{ localStorage.setItem('producao_filtro_resumo', JSON.stringify({semBox:[...FILTRO.semBox],semCol:[...FILTRO.semCol],semTam:[...FILTRO.semTam],semPrint:[...FILTRO.semPrint],ordem:FILTRO.ordem})); }catch(e){} }
const NIVEIS = { mtc:['M','T','C'], tmc:['T','M','C'], mct:['M','C','T'], cmt:['C','M','T'] };
async function montarResumo(){
  try{ RS_ITENS = await DB.itens([...RS_SEL]); }catch(e){ toast('Erro: '+e.message,5000); RS_ITENS=[]; }
  RS_EST = RS_ITENS.filter(i=>i.origem==='estoque'); RS_ITENS = RS_ITENS.filter(i=>i.origem!=='estoque');
  // item enviado sem cadastro: se o SKU já foi cadastrado na Base, entra no resumo com o cadastro atual
  RS_ITENS = RS_ITENS.map(i=>{ if(i.encontrado) return i; const p=acharProduto(i.sku); return p ? {...i, ...montarItem(i.sku,i.titulo,i.qtd,p)} : i; });
  desenharResumo();
}
function chipsHtml(vals, desligados, campo, cls){
  return vals.length ? vals.map(([v,q])=>`<button class="chip ${cls}${desligados.has(v)?'':' on'}" data-chip="${campo}" data-v="${esc(v)}">${esc(v)}<small>${num(q)}</small></button>`).join('') : '<span class="muted">Nada nos lotes selecionados.</span>';
}
function somaPor(arr, campo, qc){ const m=new Map(); arr.forEach(i=>m.set(i[campo],(m.get(i[campo])||0)+(i[qc]||0))); return [...m.entries()].sort((a,b)=>ordenar(campo)(a[0],b[0])); }
function desenharResumo(){
  const boxTodos = RS_ITENS.filter(i=>i.modelo_box && !ehConjugado(i)).map(i=>({...i,_mb:versaoBox(i)})), colTodos = RS_ITENS.filter(i=>i.modelo_colchao);
  // chips (com as quantidades totais, antes do filtro)
  $('#fBox').innerHTML = chipsHtml(somaPor(boxTodos,'_mb','qtd_box'), FILTRO.semBox, 'box', 'box');
  $('#fCol').innerHTML = chipsHtml(somaPor(colTodos,'modelo_colchao','qtd'), FILTRO.semCol, 'col', 'col');
  const tams=new Map(); boxTodos.forEach(i=>tams.set(i.tamanho,(tams.get(i.tamanho)||0)+i.qtd_box)); colTodos.forEach(i=>tams.set(i.tamanho,(tams.get(i.tamanho)||0)+i.qtd));
  $('#fTam').innerHTML = chipsHtml([...tams.entries()].sort((a,b)=>ordenar('tamanho')(a[0],b[0])), FILTRO.semTam, 'tam', '');
  $('#fOrdem').value = FILTRO.ordem;
  // aplica filtros
  const boxItens = boxTodos.filter(i=>!FILTRO.semBox.has(i._mb) && !FILTRO.semTam.has(i.tamanho));
  const colItens = colTodos.filter(i=>!FILTRO.semCol.has(i.modelo_colchao) && !FILTRO.semTam.has(i.tamanho));
  const nv = NIVEIS[FILTRO.ordem]||NIVEIS.mtc;
  const cB = nv.map(x=>({M:'_mb',T:'tamanho',C:'cor_box'})[x]), cC = nv.map(x=>({M:'modelo_colchao',T:'tamanho',C:'cor_colchao'})[x]);
  const rBox = agrupar(boxItens, cB, 'qtd_box'), rCol = agrupar(colItens, cC, 'qtd');
  const mostraBox = boxTodos.length && boxItens.length, mostraCol = colTodos.length && colItens.length;
  $('#rsBox').innerHTML = htmlGrupo(rBox, cB, boxTodos.length?'Nenhum box com esses filtros.':'Nenhum box nos lotes selecionados.', 'box');
  $('#rsCol').innerHTML = htmlGrupo(rCol, cC, colTodos.length?'Nenhum colchão com esses filtros.':'Nenhum colchão nos lotes selecionados.', 'col');
  $('#cardBox').classList.toggle('hide', !mostraBox && !!mostraCol);
  $('#cardCol').classList.toggle('hide', !mostraCol && !!mostraBox);
  $('#rsCols').classList.toggle('um', !mostraBox || !mostraCol);
  // quadro sem nada marcado para imprimir não sai no papel
  $('#cardBox').classList.toggle('vazio', !$('#rsBox input[data-pk]:checked'));
  $('#cardCol').classList.toggle('vazio', !$('#rsCol input[data-pk]:checked'));
  const nImp = document.querySelectorAll('#rsCols input[data-pk]:checked').length, nGrp = document.querySelectorAll('#rsCols input[data-pk]').length;
  $('#btnPrint').textContent = nImp===nGrp ? 'Imprimir' : `Imprimir (${nImp} de ${nGrp} quadros)`;
  const cg = somaCarga(boxItens);
  const filtrado = FILTRO.semBox.size||FILTRO.semCol.size||FILTRO.semTam.size;
  const fc=(FILTRO.semBox.size||FILTRO.semCol.size||FILTRO.semTam.size)?' (filtro)':'';
  $('#rsKpis').innerHTML = kpi('Baús'+fc+' · peças',cg.bau)+kpi('Base'+fc+' · peças',cg.base)+kpi('Colchões'+fc,rCol.total);
  const falt = RS_ITENS.filter(i=>!i.encontrado);
  const uE=RS_EST.reduce((s,i)=>s+(i.estoque_qtd||0),0);
  $('#rsAlert').innerHTML = (falt.length ? `<div class="alert bad noprint"><b>${falt.length} linha(s) com SKU sem cadastro</b> ficaram fora do resumo: ${[...new Set(falt.map(i=>esc(i.sku)))].join(', ')}. Assim que um Admin cadastrar na aba Base, elas entram no resumo.</div>` : '')
    + (uE ? `<div class="alert ok noprint"><b>${num(uE)} peça(s)</b> destes lotes já tinham no estoque e não entram neste resumo. A lista fica na aba Lotes, em "Produtos a fazer".</div>` : '');
  const ls = RS_LOTES.filter(l=>RS_SEL.has(l.id));
  $('#phTitle').textContent = 'Resumo de produção - e-Shop Casa';
  const fx=[]; if(FILTRO.semBox.size) fx.push('sem '+[...FILTRO.semBox].join(', ')); if(FILTRO.semCol.size) fx.push('sem '+[...FILTRO.semCol].join(', ')); if(FILTRO.semTam.size) fx.push('sem '+[...FILTRO.semTam].join(', '));
  $('#phSub').textContent = `Lotes: ${ls.map(l=>'#'+l.id+(l.descricao?' '+l.descricao:'')).join(', ')} · ${fmtData($('#rsDe').value)} a ${fmtData($('#rsAte').value)}${fx.length?' · filtro: '+fx.join('; '):''} · impresso em ${new Date().toLocaleString('pt-BR')}`;
}
$('#rsFiltros').addEventListener('click', e=>{
  const c=e.target.closest('[data-chip]'), l=e.target.closest('[data-f]');
  if(c){ const set={box:FILTRO.semBox,col:FILTRO.semCol,tam:FILTRO.semTam}[c.dataset.chip], v=c.dataset.v; set.has(v)?set.delete(v):set.add(v); }
  else if(l){ const f=l.dataset.f, mb=new Set(RS_ITENS.filter(i=>i.modelo_box).map(versaoBox)), mc=new Set(RS_ITENS.filter(i=>i.modelo_colchao).map(i=>i.modelo_colchao));
    if(f==='tudo'){ FILTRO.semBox.clear(); FILTRO.semCol.clear(); FILTRO.semTam.clear(); }
    if(f==='box'){ FILTRO.semBox.clear(); mc.forEach(v=>FILTRO.semCol.add(v)); }
    if(f==='col'){ FILTRO.semCol.clear(); mb.forEach(v=>FILTRO.semBox.add(v)); }
    if(f==='pt') FILTRO.semPrint.clear();
    if(f==='pn') document.querySelectorAll('#rsCols input[data-pk]').forEach(i=>FILTRO.semPrint.add(i.dataset.pk));
  } else return;
  salvarFiltro(); desenharResumo();
});
$('#fOrdem').addEventListener('change', e=>{ FILTRO.ordem=e.target.value; FILTRO.semPrint.clear(); salvarFiltro(); desenharResumo(); });
$('#rsCols').addEventListener('change', e=>{ const k=e.target.dataset.pk; if(!k) return; e.target.checked?FILTRO.semPrint.delete(k):FILTRO.semPrint.add(k); salvarFiltro(); desenharResumo(); });
$('#btnPrint').onclick=()=>window.print();
$('#btnEmProd').onclick=async()=>{
  const ids=[...RS_SEL].filter(id=>RS_LOTES.find(l=>l.id===id)?.status==='aberto');
  if(!ids.length){ toast('Nenhum lote aberto selecionado.'); return; }
  if(!posso('mudarStatus')) return;
  try{ await DB.atualizarLotes(ids,{status:'em_producao'}); toast(`${ids.length} lote(s) marcados como em produção.`); carregarLotesResumo(false); }catch(e){ toast('Erro: '+e.message,5000); }
};
$('#btnCsv').onclick=()=>{
  const L=[['Seção','Bipartido?','Modelo','Tamanho','Cor','Quantidade']];
  const add=(sec,arr,campos,qc)=>{ const m=new Map(); arr.forEach(i=>{ const k=campos.map(c=>i[c]||'').join('\u0001'); m.set(k,(m.get(k)||0)+(i[qc]||0)); });
    [...m.entries()].sort().forEach(([k,v])=>{ const p=k.split('\u0001'); L.push(sec==='Box'?['Box',...p,v]:['Colchão','',...p,v]); }); };
  add('Box', RS_ITENS.filter(i=>i.modelo_box).map(i=>({...i,_mb:versaoBox(i)})), ['bipartido','_mb','tamanho','cor_box'], 'qtd_box');
  add('Colchão', RS_ITENS.filter(i=>i.modelo_colchao), ['modelo_colchao','tamanho','cor_colchao'], 'qtd');
  baixarCsv(L, `resumo-producao-${hoje()}.csv`);
};
function baixarCsv(linhas, nome){
  const csv='﻿'+linhas.map(r=>r.map(v=>{ v=String(v??''); return /[";\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; }).join(';')).join('\r\n');
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})); a.download=nome; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
