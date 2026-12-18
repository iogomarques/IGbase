/* IG Base 1.10.101: histórico padrão de todos os subsites, no modelo do Solar Organization (pedido do usuário, 18/12/2026):
   busca por cliente, "Cliente selecionado / Todos os clientes", ordenar, "Mais filtros" (ano, período, referência),
   marcar e excluir marcados, e um cartão por item com os botões de ação. O usuário aprende uma vez e usa em todo o site.
   Cada subsite entrega a lista pronta (itens) e trata os cliques dos botões pelo próprio data-action.

   IGHistorico.render(host, {
     id: 'dist',                         // guarda os filtros deste histórico
     itemNome: ['rateio', 'rateios'],    // singular e plural para "N rateios encontrados"
     cliente: {id, nome} | null,         // cliente aberto no subsite (escopo "Cliente selecionado")
     itens: [{id, clienteId, clienteNome, busca:[...], referencia:'NOV/2026', salvoEm:ISO, tipo,
              titulo, linhas:[html], extra:html, acoes:[{rotulo, estilo:'primary'|'danger'|'', attrs:{'data-action':'x', ...}}]}],
     tipos: [['', 'Todos os tipos'], ['aberto', 'Abertos'], ...] (opcional),
     refRotulo: 'Mês do rateio', vazio: 'Nenhum rateio salvo ainda.', excluirAcao: 'excluir-marcados' (opcional)
   });
   IGHistorico.marcados(host) devolve os ids marcados. */
(function(root){'use strict';
 const MESES=['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];
 const estados={},configs=new WeakMap();
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const padrao=()=>({busca:'',escopo:'atual',ordem:'recentes',tipo:'',ano:'',baseData:'referencia',de:'',ate:'',ref:''});
 /* "NOV/2026", "11/2026" ou "2026-11" → 202611. */
 function refNum(ref){const s=String(ref||'').trim().toUpperCase();let m=/^([A-ZÇ]{3})\/(\d{4})$/.exec(s);if(m){const i=MESES.indexOf(m[1]);return i<0?null:+m[2]*100+i+1;}
  m=/^(\d{1,2})\/(\d{4})$/.exec(s);if(m)return +m[2]*100+ +m[1];m=/^(\d{4})-(\d{2})/.exec(s);return m?+m[1]*100+ +m[2]:null;}
 function refTexto(ref){const n=refNum(ref);return n?MESES[n%100-1]+'/'+Math.floor(n/100):String(ref||'');}
 /* Data sem hora (AAAA-MM-DD) é do dia local: new Date('2026-12-18') seria meia-noite UTC e viraria 17/12 no Brasil. */
 const quando=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))?new Date(v+'T12:00:00'):new Date(v);
 function dataISO(v){const d=quando(v);if(!isFinite(d.getTime()))return '';const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());}
 /* Período do item no filtro: o mês da referência (primeiro e último dia) ou o dia do salvamento. */
 function periodo(it,base){if(base==='salvamento'){const d=dataISO(it.salvoEm);return d?{ano:+d.slice(0,4),ini:d,fim:d}:null;}
  const n=refNum(it.referencia);if(!n){const d=dataISO(it.salvoEm);return d?{ano:+d.slice(0,4),ini:d,fim:d}:null;}
  const a=Math.floor(n/100),m=n%100,ult=new Date(a,m,0).getDate(),p=x=>String(x).padStart(2,'0');return {ano:a,ini:a+'-'+p(m)+'-01',fim:a+'-'+p(m)+'-'+p(ult)};}
 function erroFiltros(f){if(f.ano&&!/^\d{4}$/.test(f.ano))return 'Informe um ano com quatro dígitos.';if(f.de&&f.ate&&f.de>f.ate)return 'A data inicial deve ser anterior ou igual à data final.';return '';}
 function filtrar(cfg,f){if(erroFiltros(f))return [];const cli=cfg.cliente,termo=norm(f.busca),ref=norm(f.ref);
  const lista=(cfg.itens||[]).filter(it=>{
   if(f.escopo!=='todos'&&cli&&it.clienteId!==cli.id)return false;
   if(termo&&!norm([it.clienteNome,...(it.busca||[])].join(' ')).includes(termo))return false;
   if(f.tipo&&it.tipo!==f.tipo)return false;
   if(f.ano||f.de||f.ate){const p=periodo(it,f.baseData);if(!p)return false;if(f.ano&&String(p.ano)!==f.ano)return false;if(f.de&&p.fim<f.de)return false;if(f.ate&&p.ini>f.ate)return false;}
   if(ref){const d=dataISO(it.salvoEm);if(!norm([refTexto(it.referencia),it.referencia,d.split('-').reverse().join('/')].join(' ')).includes(ref))return false;}
   return true;});
  const salvo=it=>quando(it.salvoEm).getTime()||0,nome=it=>String(it.clienteNome||'');
  if(f.ordem==='cliente-az')return lista.sort((a,b)=>nome(a).localeCompare(nome(b),'pt-BR')||salvo(b)-salvo(a));
  if(f.ordem==='cliente-za')return lista.sort((a,b)=>nome(b).localeCompare(nome(a),'pt-BR')||salvo(b)-salvo(a));
  if(f.ordem==='antigos')return lista.sort((a,b)=>f.baseData==='salvamento'?salvo(a)-salvo(b):(refNum(a.referencia)||0)-(refNum(b.referencia)||0)||salvo(a)-salvo(b));
  /* "Mais recentes": pelo mês de referência (como o Organization), mesmo mês pelo salvamento; com "Data de salvamento", só por ela. */
  return lista.sort((a,b)=>f.baseData==='salvamento'?salvo(b)-salvo(a):(refNum(b.referencia)||0)-(refNum(a.referencia)||0)||salvo(b)-salvo(a));}
 function itemHtml(it,marcar){const data=it.salvoEm?quando(it.salvoEm):null,dataTxt=data&&isFinite(data.getTime())?data.toLocaleDateString('pt-BR'):'não informada';
  return '<div class="igh-item" data-igh-item="'+esc(it.id)+'">'+(marcar?'<label class="igh-marcar"><input type="checkbox" data-igh-sel="'+esc(it.id)+'" aria-label="Marcar '+esc(it.titulo||'')+'"></label>':'')+
   '<div class="igh-info"><b>'+esc(it.titulo||'')+'</b>'+(it.linhas||[]).map(l=>'<span>'+l+'</span>').join('')+'<span>'+esc(it.salvoRotulo||'Salvo em')+' '+esc(dataTxt)+'</span></div>'+(it.extra||'')+
   ((it.acoes||[]).length?'<div class="igh-acoes">'+it.acoes.map(a=>'<button type="button" class="igh-btn'+(a.estilo?' igh-'+a.estilo:'')+'"'+Object.entries(a.attrs||{}).map(([k,v])=>' '+k+'="'+esc(v)+'"').join('')+'>'+esc(a.rotulo)+'</button>').join('')+'</div>':'')+'</div>';}
 function listaHtml(cfg,f){const erro=erroFiltros(f);if(erro)return '<div class="igh-vazio" role="alert"><p>'+esc(erro)+'</p></div>';
  const itens=filtrar(cfg,f),[um,varios,gen]=cfg.itemNome||['item','itens'],marcar=!!cfg.excluirAcao&&itens.length>1,o=gen==='a'?'a':'o';
  return '<p class="igh-hint">'+itens.length+' '+(itens.length===1?um:varios)+' encontrad'+o+(itens.length===1?'':'s')+'.</p>'+
   (marcar?'<div class="igh-marcados"><label><input type="checkbox" data-igh-todos> Marcar todos</label><button type="button" class="igh-btn igh-danger" data-action="'+esc(cfg.excluirAcao)+'" data-igh-excluir disabled>Excluir marcados</button></div>':'')+
   (itens.length?itens.map(it=>itemHtml(it,marcar)).join(''):'<div class="igh-vazio"><p>'+esc((cfg.itens||[]).length?'Nenhum item corresponde aos filtros selecionados.':(cfg.vazio||'Nada salvo ainda.'))+'</p></div>');}
 function resumo(f,cfg){const p=[];if(f.tipo){const t=((cfg&&cfg.tipos)||[]).find(x=>x[0]===f.tipo);p.push('Tipo: '+(t?t[1]:f.tipo));}if(f.ano)p.push('Ano '+f.ano);if(f.de||f.ate)p.push((f.de?f.de.split('-').reverse().join('/'):'Início')+' até '+(f.ate?f.ate.split('-').reverse().join('/'):'hoje'));if(f.baseData==='salvamento')p.push('Por salvamento');if(f.ref)p.push('Referência: '+f.ref);return p;}
 const maisTxt=n=>'Mais filtros'+(n?' ('+n+(n===1?' ativo)':' ativos)'):'');
 function filtrosHtml(cfg,f){const opt=(ops,v)=>ops.map(([k,t])=>'<option value="'+esc(k)+'"'+(k===v?' selected':'')+'>'+esc(t)+'</option>').join('');
  const sel=(id,label,key,ops)=>'<div class="igh-field"><label for="igh-'+cfg.id+'-'+id+'">'+label+'</label><select id="igh-'+cfg.id+'-'+id+'" data-igh-f="'+key+'">'+opt(ops,f[key])+'</select></div>';
  const inp=(id,label,key,tipo,ph)=>'<div class="igh-field"><label for="igh-'+cfg.id+'-'+id+'">'+label+'</label><input id="igh-'+cfg.id+'-'+id+'" type="'+tipo+'" data-igh-f="'+key+'" value="'+esc(f[key])+'"'+(ph?' placeholder="'+esc(ph)+'"':'')+(tipo==='search'?' autocomplete="off"':'')+'></div>';
  const n=resumo(f,cfg).length;
  return '<div class="igh-filtros" aria-label="Filtros do histórico"><div class="igh-principal">'+inp('busca','Buscar cliente','busca','search',cfg.buscaPlaceholder||'Nome, documento ou UC')+
   sel('escopo','Consultar','escopo',cfg.cliente?[['atual','Cliente selecionado'],['todos','Todos os clientes']]:[['atual','Todos os clientes']])+
   sel('ordem','Ordenar','ordem',[['recentes',(cfg.refRotulo||'Mês')+' mais recente'],['antigos',(cfg.refRotulo||'Mês')+' mais antigo'],['cliente-az','Cliente: A–Z'],['cliente-za','Cliente: Z–A']])+'</div>'+
   '<details class="igh-mais"'+(n?' open':'')+'><summary data-igh-mais>'+maisTxt(n)+'</summary><div class="igh-grid">'+(cfg.tipos?sel('tipo','Tipo','tipo',cfg.tipos):'')+
   sel('base','Filtrar datas por','baseData',[['referencia',cfg.refRotulo||'Mês de referência'],['salvamento','Data de salvamento']])+inp('ano','Ano','ano','text','Ex.: 2026')+inp('de','De','de','date')+inp('ate','Até','ate','date')+inp('ref','Referência ou data','ref','search','Ex.: NOV/2026')+'</div></details>'+
   '<div class="igh-rodape"><p class="igh-hint" data-igh-resumo>'+esc(n?'Filtros ativos: '+resumo(f,cfg).join(' · '):'Todos os tipos e períodos.')+'</p><button type="button" class="igh-btn igh-ghost" data-igh-limpar>Limpar filtros</button></div></div>';}
 function atualizarLista(host){const cfg=configs.get(host);if(!cfg)return;const f=estados[cfg.id],l=host.querySelector('[data-igh-lista]');if(l)l.innerHTML=listaHtml(cfg,f);
  const p=resumo(f,cfg),r=host.querySelector('[data-igh-resumo]'),s=host.querySelector('[data-igh-mais]');if(r)r.textContent=p.length?'Filtros ativos: '+p.join(' · '):'Todos os tipos e períodos.';if(s)s.textContent=maisTxt(p.length);}
 function ligar(host){if(host.__igh)return;host.__igh=true;
  const mudou=e=>{const t=e.target,cfg=configs.get(host);if(!cfg)return;
   if(t.dataset.ighF!==undefined){estados[cfg.id][t.dataset.ighF]=t.value;if(e.type==='change'||t.type==='search'||t.dataset.ighF==='ano')atualizarLista(host);return;}
   if(t.matches('[data-igh-todos]'))for(const c of host.querySelectorAll('[data-igh-sel]'))c.checked=t.checked;
   if(t.matches('[data-igh-todos],[data-igh-sel]')){const b=host.querySelector('[data-igh-excluir]');if(b)b.disabled=!host.querySelector('[data-igh-sel]:checked');}};
  host.addEventListener('input',mudou);host.addEventListener('change',mudou);
  host.addEventListener('click',e=>{if(!e.target.closest('[data-igh-limpar]'))return;const cfg=configs.get(host);estados[cfg.id]=padrao();render(host,cfg);});}
 function render(host,cfg){if(!host)return;cfg=Object.assign({id:'h'},cfg);if(!estados[cfg.id])estados[cfg.id]=padrao();configs.set(host,cfg);ligar(host);
  host.innerHTML=(cfg.antes||'')+filtrosHtml(cfg,estados[cfg.id])+'<div class="igh-lista" data-igh-lista aria-live="polite">'+listaHtml(cfg,estados[cfg.id])+'</div>';}
 function marcados(host){return [...(host?host.querySelectorAll('[data-igh-sel]:checked'):[])].map(c=>c.dataset.ighSel);}
 /* Ao sair da conta: esquece busca e filtros (sem id, de todos os históricos). */
 function limpar(id){if(id)delete estados[id];else for(const k of Object.keys(estados))delete estados[k];}
 const api={render,marcados,limpar,refNum,refTexto,filtrar:(cfg,f)=>filtrar(cfg,Object.assign(padrao(),f||{})),padrao};
 root.IGHistorico=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
