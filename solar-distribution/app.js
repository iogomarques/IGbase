/* Solar Distribution: interface no modelo do Solar Organization/Budget (lateral, título, abas). */
(function(){'use strict';
const E=SolarDistribution,$=id=>document.getElementById(id),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;',
  '<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kwh=(v,d=0)=>v===null||v===undefined||!Number.isFinite(v)?'—':E.fmt(v,d)+' kWh';
const val=v=>v===null||v===undefined?'':String(v).replace('.',',');
const TABS=['rateio','usinas','unidades','historico'];
let db=null,user=null,store=null,data=E.fresh(),dirty=false,generation=0,sideMode='clientes',sel={cliente:null,
  usina:null,unidade:null},review=[],busy=false,empresas=null;
try{const v=localStorage.getItem('igbase:solar-distribution:lateral');
 /* 1.10.106: a lateral é sempre de clientes (escolha antiga de usinas/unidades é ignorada) */}catch(e){}
/* Aviso no topo: mensagens de sucesso somem sozinhas (não ficam cobrindo a tela); avisos e erros ficam até a próxima ação. Clique fecha. */
let noticeTimer=null;
const notify=(t,kind='success')=>{clearTimeout(noticeTimer);
 const n=$('notice');
 n.className=kind;
 n.textContent=t;
 if(kind==='success'&&t)noticeTimer=setTimeout(()=>{if(n.textContent===t)n.textContent='';
  },7000);
 };
const mesesTxt=m=>E.fmt(m,m%1?1:0)+(m<2?' mês':' meses');
const draftKey=()=>'igbase:solar-distribution:v1:'+user.id;
function timeout(p,ms=20000){let t;
 return Promise.race([p,new Promise((_,r)=>t=setTimeout(()=>r(Error('Tempo de conexão excedido. Tente novamente.')),ms))]).finally(()=>clearTimeout(t));
 }
async function lib(name,urls,test){if(test())return;
 for(const url of urls){try{await timeout(new Promise((ok,no)=>{const s=document.createElement('script');
    s.src=url;
    s.onload=()=>test()?ok():no(Error('Biblioteca inválida'));
    s.onerror=no;
    document.head.append(s);
    }));
   return;
   }catch(e){}}throw Error('Não foi possível carregar '+name+'. Confira sua conexão.');
 }
/* 1.10.52 (pedido do usuário): cada alteração é salva sozinha na conta (1,5 s depois da última). O botão continua para salvar na hora. */
let edicoes=0,salvarAutoTimer=null;
function agendarSalvar(){clearTimeout(salvarAutoTimer);salvarAutoTimer=setTimeout(salvarAuto,1500);}
async function salvarAuto(){if(!store||!dirty)return;
 if(busy){agendarSalvar();
  return;
  }const v=edicoes;
 busy=true;
 try{await store.save(data);
  if(v===edicoes){dirty=false;
   try{localStorage.removeItem(draftKey());
    }catch(e){}$('save').textContent='Salvar agora';
   $('save').closest('.dist-toolbar')?.classList.remove('sujo');
   $('storage-note').textContent='Salvo na conta às '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
   const av=document.querySelector('.dist-consulta.feito');
   if(av)av.innerHTML=av.innerHTML.replace(' (salvando na conta…)',' e estão salvos na conta');
   }else agendarSalvar();
  }catch(e){$('storage-note').textContent='Não foi possível salvar sozinho: '+e.message+' Clique em "Salvar agora".';
  notify('Não foi possível salvar: '+e.message,'error');
  }finally{busy=false;
  }}
function touch(){E.organizarClientes(data);
 dirty=true;
 edicoes++;
 if(tab()==='usinas'||tab()==='unidades')ultimaAlteracaoTab=tab();
 agendarSalvar();
 $('storage-note').textContent='Salvando as alterações na conta…';
 $('save').closest('.dist-toolbar')?.classList.add('sujo');
 try{localStorage.setItem(draftKey(),JSON.stringify({savedAt:new Date().toISOString(),data}));
  }catch(e){}$('save').textContent='Salvar agora';
 renderDepois();
 }
/* Redesenha depois que o navegador move o foco (Tab/Enter): assim o campo seguinte continua com o cursor. */
let renderTimer=null,pressionado=false,renderPendente=false;
function renderDepois(){clearTimeout(renderTimer);if(pressionado){renderPendente=true;return;}renderTimer=setTimeout(render,0);}
/* Editar um campo e clicar direto num botão: a saída do campo redesenhava a tela antes do clique, e o clique se perdia.
   Com o ponteiro pressionado, o redesenho espera o clique acontecer. */
document.addEventListener('pointerdown',()=>{pressionado=true;},true);
document.addEventListener('pointerup',()=>{pressionado=false;if(renderPendente){renderPendente=false;renderTimer=setTimeout(render,0);}},true);
document.addEventListener('pointercancel',()=>{pressionado=false;if(renderPendente){renderPendente=false;renderTimer=setTimeout(render,0);}},true);
document.addEventListener('toggle',e=>{if(e.target&&e.target.id==='dist-editar')editarAberto=e.target.open;
 if(e.target&&e.target.dataset&&e.target.dataset.editarFicha)fichaAberta[e.target.dataset.editarFicha]=e.target.open;
 },true);
function focoAtual(){const el=document.activeElement;
 if(!el||!el.matches||!el.matches('input,select,textarea'))return null;
 const s=el.id?'#'+CSS.escape(el.id):[...el.attributes].filter(a=>a.name.startsWith('data-')).map(a=>'['+a.name+'="'+CSS.escape(a.value)+'"]').join('');
 if(!s)return null;
 let pos=null;
 try{pos=el.selectionStart===null?null:[el.selectionStart,el.selectionEnd];
  }catch(e){}return {s:el.tagName.toLowerCase()+s,pos};
 }
function restaurarFoco(f){if(!f)return;
 const el=document.querySelector(f.s);
 if(!el||el===document.activeElement)return;
 el.focus({preventScroll:true});
 if(f.pos)try{el.setSelectionRange(f.pos[0],f.pos[1]);
  }catch(e){}}
function tab(){const h=location.hash.slice(1);return TABS.includes(h)?h:'rateio';}
const usinaById=id=>data.usinas.find(u=>u.id===id),unidadeById=id=>data.unidades.find(u=>u.id===id),clienteById=id=>(data.clientes||[]).find(c=>c.id===id);
/* Cliente em foco: o escolhido na lateral; com um cliente só, ele mesmo. */
function clienteAtual(){const c=clienteById(sel.cliente);
 if(c)return c;
 const at=(data.clientes||[]).filter(x=>!x.arquivado);
 return at.length===1?at[0]:null;
 } /* 1.10.106: arquivados não contam */
const clientesAtivos=()=>(data.clientes||[]).filter(c=>!c.arquivado);
const arquivadoId=id=>!!(data.clientes||[]).find(c=>c.id===id&&c.arquivado);
const doCliente=(c,tipo)=>c?E.itensCliente(data,c.id)[tipo]:data[tipo].filter(x=>!arquivadoId(x.clienteId));

/* ---------- Sessão ---------- */
async function boot(){const g=++generation;$('loading').hidden=false;$('auth').hidden=true;try{
 if(!window.supabase)await lib('a conexão IG Base',['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js',
   'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js'],()=>!!window.supabase?.createClient);
 if(!db){db=supabase.createClient('https://zhkolwskpqhlovvdrbmv.supabase.co','sb_publishable_3bqhMMM6CndF6MKl5N1FoA_GaS_mq7E');
  db.auth.onAuthStateChange((ev,s)=>{if(ev==='SIGNED_OUT'){window.IGHistorico?.limpar();
    activate(null);
    }else if((ev==='SIGNED_IN'||ev==='TOKEN_REFRESHED')&&s?.user?.id!==user?.id)setTimeout(()=>activate(s?.user||null),0);
   });
  }
 const r=await timeout(db.auth.getSession());if(g!==generation)return;if(r.error)throw r.error;await activate(r.data.session?.user||null);
}catch(e){if(g!==generation)return;
$('loading').hidden=true;
$('auth').hidden=false;
$('retry').hidden=false;
notify(e.message||'Não foi possível conectar.','error');
}}
async function activate(next){if(next&&window.IGAccount&&IGAccount.bloquearSemAcesso&&await IGAccount.bloquearSemAcesso(db,next))return;
 const g=++generation;
 user=next;
 store=null;
 data=E.fresh();
 dirty=false;
 review=[];
 escolhendoCliente=false;
 sel={cliente:null,usina:null,unidade:null};
 empresas=null;
 document.body.classList.toggle('signed-in',!!user);
 $('loading').hidden=!!user;
 $('auth').hidden=!!user;
 $('workspace').hidden=true;
 $('budget-navigation').hidden=!user;
 $('side-panel').hidden=!user;
 $('dist-account').innerHTML='';
 if(!user){$('loading').hidden=true;render();return;}
 let name=user.user_metadata?.username;
 try{const p=await timeout(db.from('perfis_usuario').select('username').eq('user_id',user.id).maybeSingle());
  name=p.data?.username||name;
  }catch(e){}
 if(g!==generation)return;
 $('dist-account').innerHTML=IGAccount.html(name,'<button type="button" id="dist-settings">Configurações</button><button type="button" id="dist-signout">Sair da conta</button>');
 $('dist-settings').onclick=()=>IGAccount.openSettings(name,'solar-distribution');
 $('dist-signout').onclick=async()=>{if(dirty&&!confirm('Há alterações não salvas. Sair mesmo assim?'))return;
  const r=await db.auth.signOut();
  if(r.error)notify(r.error.message,'error');
  };
 try{const s=IGDistributionStore.service(db,user);
  await timeout(s.load());
  if(g!==generation)return;
  store=s;
  data=s.data;
  }catch(e){if(g!==generation)return;
  $('loading').hidden=true;
  notify('Não foi possível abrir os dados do Solar Distribution. '+e.message,'error');
  return;
  }
 try{const raw=localStorage.getItem(draftKey());
  if(raw){const d=JSON.parse(raw);
   E.validate(d.data);
   if(JSON.stringify(d.data)!==JSON.stringify(data)){if(confirm('Há alterações deste navegador que não foram salvas na conta ('+
     new Date(d.savedAt).toLocaleString('pt-BR')+'). Recuperar essas alterações?')){data=d.data;
     dirty=true;
     $('save').textContent='Salvar agora';
     $('save').closest('.dist-toolbar')?.classList.add('sujo');
     $('storage-note').textContent='Alterações recuperadas deste navegador (ainda não salvas na conta).';
     /* revisão 1.10.97 (R1) */}else localStorage.removeItem(draftKey());
    }}}catch(e){}
 E.organizarClientes(data);
 /* Empresas do IG Base (as mesmas do Organization e do Budget) para o cabeçalho do relatório. Só leitura aqui. */
 try{const s=IGCompanies.service(db,user);await timeout(s.load());if(g!==generation)return;empresas=s;}catch(e){empresas=null;}
 sel.usina=data.usinas[0]?.id||null;sel.unidade=data.unidades[0]?.id||null;$('loading').hidden=true;$('workspace').hidden=false;render();
 if(window.IGFaturasEquatorial)IGFaturasEquatorial.manutencao(db,user.id,t=>notify(t,'warn'));}
async function save(){if(!store||busy)return;
 busy=true;
 $('save').disabled=true;
 try{await store.save(data);
  data=store.data;
  dirty=false;
  try{localStorage.removeItem(draftKey());
   }catch(e){}$('save').textContent='Salvar agora';
  $('storage-note').textContent='Salvo na conta às '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  $('save').closest('.dist-toolbar')?.classList.remove('sujo');
  notify('Dados salvos na sua conta.');
  render();
  }catch(e){notify('Não foi possível salvar: '+e.message,'error');
  }finally{busy=false;
  $('save').disabled=false;
  }}

/* ---------- Render ---------- */
function render(){clearTimeout(renderTimer);
 calcCache=null;
 const foco=focoAtual();
 renderSide();
 renderHeading();
 const t=tab();
 for(const a of document.querySelectorAll('[data-tab]')){if(a.dataset.tab===t)a.setAttribute('aria-current','page');
  else a.removeAttribute('aria-current');
  }
 for(const s of document.querySelectorAll('[data-page]'))s.hidden=s.dataset.page!==t;
 if(!user||!store)return;
 ({rateio:renderRateio,usinas:renderUsinas,unidades:renderUnidades,historico:renderHistorico})[t]();
 ligarArquivoFaturas();
 /* Endereço antigo da aba "Lançar faturas" (#faturas): abre o Rateio já no lançamento. */
 if(location.hash==='#faturas'){history.replaceState(null,'',location.pathname+location.search+'#rateio');
  mostrarLancamento();
  }restaurarFoco(foco);
 conferirAtualizacao();
 }
/* 1.10.91 (pedido do usuário): aviso "Atualizar" (shared/atualizar.js) quando o que está pronto ficou velho:
   faturas lidas e ainda não aplicadas, ou rateio do histórico diferente do rateio atual do cliente. */
function assinaturaAtual(cl){const c=calc(),ids=new Set(E.resumoCliente(data,c,cl.id).usinas.map(u=>u.id));
 return c.usinas.filter(u=>ids.has(u.usinaId)&&Object.keys(u.final).length).map(u=>u.usinaId+'='+Object.entries(u.final).map(([id,
   p])=>id+':'+p).sort().join(',')+'|'+(u.energia.reserva||0)).sort().join(';');
 }
const assinaturaSalva=r=>r.usinas.map(u=>u.usinaId+'='+u.linhas.map(l=>l.unidadeId+':'+l.percentual).sort().join(',')+'|'+(u.reserva||0)).sort().join(';');
function irESalvarRateio(){if(tab()!=='rateio'){location.hash='rateio';
  render();
  }const b=document.querySelector('[data-action="salvar-rateio"]');
 if(b)b.click();
 else notify('Abra o rateio do cliente para salvar no histórico.','warn');
 }
function conferirAtualizacao(){const A=window.IGAtualizar;if(!A)return;if(!user||!store){A.limpar();return;}
 const lidas=review.filter(r=>!r.erro).length;
 A.conferir('dist-faturas',lidas>0,{titulo:'Faturas lidas e ainda não aplicadas',texto:' '+(lidas===1?'1 fatura lida':
   lidas+' faturas lidas')+' no lançamento. O rateio na tela ainda não usa esses dados.',botao:'Aplicar faturas',
   acao:()=>{if(tab()!=='rateio'){location.hash='rateio';
    render();
    }aplicarFaturas();
   }});
 let velho=null;
 const cl=clienteAtual();
 if(cl){const ult=data.rateios.filter(r=>r.clienteId===cl.id).sort((a,b)=>String(b.savedAt).localeCompare(String(a.savedAt)))[0];
  if(ult){const it=E.itensCliente(data,cl.id),depois=[...it.usinas,...it.unidades].some(x=>x.fatura&&x.fatura.lidaEm&&
    x.fatura.lidaEm>ult.savedAt),mudou=assinaturaAtual(cl)!==assinaturaSalva(ult),quando=new Date(ult.savedAt).toLocaleDateString('pt-BR');
   if(mudou||depois)velho=' '+(mudou?'As porcentagens de '+cl.nome+' mudaram desde o rateio salvo em '+quando+
     '. O relatório e os formulários do histórico ainda mostram o antigo.':'Há faturas de '+cl.nome+' aplicadas depois do rateio salvo em '+
     quando+'. O relatório do histórico ainda usa os dados antigos.');
   }}
 A.conferir('dist-historico',!!velho,{titulo:'Rateio do histórico desatualizado',texto:velho||'',botao:'Atualizar o histórico',acao:irESalvarRateio});}
function renderHeading(){const t=tab(),titles={rateio:['Rateio','Tudo do cliente numa página: lance as faturas, confira os dados logo abaixo e feche o rateio.'],
  usinas:['Usinas','Consulta: veja cada usina geradora e quem recebe dela. Se precisar, edite: o rateio é refeito na hora.'],
  unidades:['Unidades','Consulta: veja o consumo, o saldo e de qual usina cada unidade recebe. Se precisar, edite: o rateio é refeito na hora.'],
  historico:['Histórico','Rateios salvos e formulários de solicitação. Dá para excluir um ou vários.']};
 if(!user){$('dist-title').textContent='Solar Distribution';
  $('dist-subtitle').textContent='Rateio dos créditos de energia entre usinas e unidades.';
  return;
  }const [a,b]=titles[t];
 $('dist-title').textContent=a;
 $('dist-subtitle').textContent=b;
 }
/* Filtros da lateral, no padrão do Solar Organization (buscar, filtrar, ordenar, limpar). Só mudam a lista exibida; a ordem do rateio continua a da lateral sem filtro. */
const SIDE_FILTER_DEFAULT={clientes:{situacao:'',ordem:'az'},usinas:{ordem:'rateio'},unidades:{fases:'',situacao:'',ordem:'az'}};
let sideFilter=JSON.parse(JSON.stringify(SIDE_FILTER_DEFAULT));
const PEN='<svg class="igi" width="17" height="17" aria-hidden="true"><use href="/assets/icons/sprite.svg?v=1.10.117#editar"/></svg>';
function sideOpt(list,v){return list.map(([k,t])=>'<option value="'+k+'"'+(k===v?' selected':'')+'>'+t+'</option>').join('');}
function mostrarNoRateio(sel){requestAnimationFrame(()=>{const el=document.querySelector('[data-page=rateio] '+sel);
  if(!el)return;
  el.scrollIntoView({behavior:'smooth',block:'center'});
  el.classList.add('dist-flash');
  setTimeout(()=>el.classList.remove('dist-flash'),1600);
  });
 }
/* No celular os filtros ficam recolhidos em "Filtros" para o rateio aparecer logo; no computador, abertos como no Organization. */
function renderSideFilters(){const f=sideFilter[sideMode],ativos=Object.entries(f).filter(([k,v])=>v&&v!==SIDE_FILTER_DEFAULT[sideMode][k]).length,
  box=$('side-filters'),aberto=box.dataset.aberto?box.dataset.aberto==='1':!matchMedia('(max-width: 900px)').matches;
 box.innerHTML='<details class="side-filters-box"'+(aberto?' open':'')+'><summary>Filtros'+(ativos?' ('+ativos+
   ')':'')+'</summary><div class="side-filters-body">'+(sideMode==='clientes'?
 '<label class="filter-label" for="side-situacao-cli">Situação</label><select id="side-situacao-cli" data-side-filter="situacao">'+
   sideOpt([['','Ativos'],['pendente','Com pendências'],['falta','Geração não atende'],['pronto','Rateio pronto'],
   ['arquivados','Arquivados']],f.situacao)+'</select><label class="filter-label" for="side-ordem-cli">Ordenar clientes</label><select id="side-ordem-cli" data-side-filter="ordem">'+
   sideOpt([['az','Nome: A–Z'],['za','Nome: Z–A'],['pendencias','Mais pendências'],['unidades','Mais unidades']],
   f.ordem)+'</select><button type="button" class="ghost side-clear" data-action="limpar-filtros-lateral">Limpar filtros</button>':sideMode==='usinas'?
 '<label class="filter-label" for="side-ordem">Ordenar usinas</label><select id="side-ordem" data-side-filter="ordem">'+
   sideOpt([['rateio','Ordem do rateio'],['az','Nome: A–Z'],['za','Nome: Z–A'],['geracao','Maior geração'],['unidades',
   'Mais unidades']],f.ordem)+'</select><button type="button" class="ghost side-clear" data-action="limpar-filtros-lateral">Limpar filtros</button>':
 '<label class="filter-label" for="side-fases">Tipo de ligação</label><select id="side-fases" data-side-filter="fases">'+
   sideOpt([['','Todas'],['MONO','Monofásica'],['BI','Bifásica'],['TRI','Trifásica']],f.fases)+'</select>'+
 '<label class="filter-label" for="side-situacao">Situação</label><select id="side-situacao" data-side-filter="situacao">'+
   sideOpt([['','Todas'],['alerta','Não compensado acima do mínimo'],['sem-usina','Sem usina ligada'],['prioritaria',
   'Prioritárias']],f.situacao)+'</select>'+
 '<label class="filter-label" for="side-ordem-un">Ordenar unidades</label><select id="side-ordem-un" data-side-filter="ordem">'+
   sideOpt([['az','Nome: A–Z'],['za','Nome: Z–A'],['consumo','Maior consumo'],['nao-compensado','Maior não compensado']],
   f.ordem)+'</select><button type="button" class="ghost side-clear" data-action="limpar-filtros-lateral">Limpar filtros</button>')+'</div></details>';
 box.querySelector('details').addEventListener('toggle',e=>{box.dataset.aberto=e.target.open?'1':'0';
  });
 }
/* Cálculo geral, uma vez por desenho da tela (a lateral e o rateio usam o mesmo resultado). */
let calcCache=null;const calc=()=>calcCache||(calcCache=E.calcular(data));
function estadoCliente(c){const r=E.resumoCliente(data,calc(),c.id);
 return {r,n:r.pendencias.length,cls:r.pendencias.length?'side-alerta':r.deficit>0.5?'side-falta':'done',txt:r.pendencias.length?
   r.pendencias.length+(r.pendencias.length>1?' pendências':' pendência'):r.deficit>0.5?'faltam '+kwh(r.deficit)+'/mês':'rateio pronto'};
 }
function renderSide(){if(user)renderSideFilters();
 if(!user){$('side-list').innerHTML='';
  return;
  }for(const b of document.querySelectorAll('[data-side-mode]'))b.setAttribute('aria-pressed',String(b.dataset.sideMode===sideMode));
 const q=$('side-search').value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,''),norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
 const cli=clienteById(sel.cliente),chip=cli&&sideMode!=='clientes'?'<span class="side-chip">Cliente: '+esc(cli.nome)+
   ' <button type="button" data-action="cliente-todos" aria-label="Mostrar todos os clientes">×</button></span>':'';
 if(sideMode==='clientes'){$('side-search').placeholder='Buscar cliente, usina, unidade ou UC';
  $('side-new').textContent='+ Novo cliente';
  const nAtivos=(data.clientes||[]).filter(c=>!c.arquivado).length,nArq=(data.clientes||[]).length-nAtivos;
  $('side-label').textContent='Clientes ('+nAtivos+')'+(nArq?' · '+nArq+(nArq===1?' arquivado':' arquivados'):
    ''); /* 1.10.106: arquivados não contam como clientes */
  const f=sideFilter.clientes,linhas=(data.clientes||[]).map(c=>{const it=E.itensCliente(data,c.id);
   return {c,it,st:estadoCliente(c),busca:norm([c.nome,c.documento,...it.usinas.map(u=>u.nome+' '+u.uc),...it.unidades.map(u=>u.nome+' '+u.uc)].join(' '))};
   })
   .filter(x=>(!q||x.busca.includes(q))&&(f.situacao==='arquivados'?!!x.c.arquivado:!x.c.arquivado&&(!f.situacao||
     (f.situacao==='pendente'?x.st.n>0:f.situacao==='falta'?x.st.r.deficit>0.5:x.st.n===0&&x.st.r.deficit<=0.5))));
  linhas.sort((a,b)=>f.ordem==='za'?b.c.nome.localeCompare(a.c.nome,'pt-BR'):f.ordem==='pendencias'?b.st.n-a.st.n:
    f.ordem==='unidades'?b.it.unidades.length-a.it.unidades.length:a.c.nome.localeCompare(b.c.nome,'pt-BR'));
  $('side-list').innerHTML=(nAtivos>1?'<div class="side-item"><button type="button" class="side-row'+(!cli?' active':
    '')+'" data-action="cliente-todos"><span class="side-dot" aria-hidden="true"></span><span class="side-meta"><span class="side-name">Todos os clientes</span><span class="side-sub">Painel geral</span></span></button></div>':'')+
   linhas.map(({c,it,st})=>'<div class="side-item"><button type="button" class="side-row'+(clienteAtual()?.id===c.id?
     ' active':'')+'" data-side-cliente="'+esc(c.id)+'" title="Ver o rateio deste cliente"><span class="side-dot '+
     st.cls+'" aria-hidden="true"></span><span class="side-meta"><span class="side-name">'+esc(c.nome)+'</span><span class="side-sub">'+
     it.usinas.length+(it.usinas.length===1?' usina':' usinas')+' · '+it.unidades.length+(it.unidades.length===1?' unidade':
     ' unidades')+' · '+(c.arquivado?'arquivado':st.txt)+'</span></span></button><button type="button" class="edit-btn" data-side-edit-cliente="'+
     esc(c.id)+'" title="Editar cliente" aria-label="Editar cliente '+esc(c.nome)+'">'+PEN+'</button></div>').join('')||
     '<p class="side-empty">'+((data.clientes||[]).length?(f.situacao==='arquivados'?'Nenhum cliente arquivado.':'Nenhum cliente com esses filtros.'):
     'Nenhum cliente ainda. Comece em "Lançar faturas".')+'</p>'+(f.situacao!=='arquivados'&&(data.clientes||[]).some(c=>
     c.arquivado)?'<p class="side-empty">Clientes arquivados: Filtros → Situação → Arquivados.</p>':'');
   return;
   }
 if(sideMode==='usinas'){$('side-search').placeholder='Buscar usina';
  $('side-new').textContent='+ Nova usina';
  $('side-label').innerHTML=chip+'Usinas geradoras (ordem do rateio)';
  const nUn=u=>data.unidades.filter(x=>x.usinas.includes(u.id)).length,o=sideFilter.usinas.ordem,rows=doCliente(cli,
    'usinas').filter(u=>!q||norm(u.nome+' '+u.uc).includes(q));
  if(o!=='rateio')rows.sort((a,b)=>o==='az'?a.nome.localeCompare(b.nome,'pt-BR'):o==='za'?b.nome.localeCompare(a.nome,
    'pt-BR'):o==='geracao'?(E.energiaUsina(b,E.periodoUsina(data,b)).disponivel||0)-(E.energiaUsina(a,E.periodoUsina(data,a)).disponivel||0):nUn(b)-nUn(a));
  $('side-list').innerHTML=rows.map(u=>{const en=E.energiaUsina(u,E.periodoUsina(data,u)),n=nUn(u),dono=!cli&&clienteById(u.clienteId);
   return '<div class="side-item"><button type="button" class="side-row'+(sel.usina===u.id&&(tab()==='usinas'||
     tab()==='rateio')?' active':'')+'" data-side-usina="'+esc(u.id)+'" title="Ver o rateio desta usina"><span class="side-dot '+
     (en.disponivel===null?'side-alerta':'done')+'" aria-hidden="true"></span><span class="side-meta"><span class="side-name">'+
     esc(u.nome)+'</span><span class="side-sub">'+(en.disponivel===null?'Falta a geração':kwh(en.disponivel)+'/mês')+
     ' · '+n+' unidade(s)'+(dono?' · '+esc(dono.nome):'')+'</span></span></button><button type="button" class="edit-btn" data-side-edit-usina="'+
     esc(u.id)+'" title="Editar usina" aria-label="Editar usina '+esc(u.nome)+'">'+PEN+'</button></div>';
   }).join('')||'<p class="side-empty">'+(data.usinas.length?'Nenhuma usina encontrada.':'Nenhuma usina ainda. Cadastre ou lance a fatura da geradora.')+'</p>';
  }
 else{$('side-search').placeholder='Buscar unidade';$('side-new').textContent='+ Nova unidade';$('side-label').innerHTML=chip+'Unidades que recebem créditos';
  const f=sideFilter.unidades,acima=u=>E.num(u.naoCompensado)!==null&&E.num(u.naoCompensado)>E.minimoUnidade(u)+0.5;
  const rows=doCliente(cli,'unidades').filter(u=>(!q||norm(u.nome+' '+u.uc).includes(q))&&(!f.fases||u.fases===f.fases)&&
    (!f.situacao||(f.situacao==='alerta'?acima(u):f.situacao==='sem-usina'?!u.usinas.length:!!u.prioritaria)));
  rows.sort((a,b)=>f.ordem==='za'?b.nome.localeCompare(a.nome,'pt-BR'):f.ordem==='consumo'?(E.num(b.consumoMedio)||
    0)-(E.num(a.consumoMedio)||0):f.ordem==='nao-compensado'?(E.num(b.naoCompensado)||0)-(E.num(a.naoCompensado)||
    0):a.nome.localeCompare(b.nome,'pt-BR'));
  $('side-list').innerHTML=rows.map(u=>{const dono=!cli&&clienteById(u.clienteId);
   return '<div class="side-item"><button type="button" class="side-row'+(sel.unidade===u.id&&tab()==='unidades'?
     ' active':'')+'" data-side-unidade="'+esc(u.id)+'" title="Ver esta unidade no rateio"><span class="side-dot'+(acima(u)?
     ' side-alerta':u.usinas.length?' done':'')+'" aria-hidden="true"></span><span class="side-meta"><span class="side-name">'+
     esc(u.nome)+(u.prioritaria?' <span class="tiny">· prioritária</span>':'')+(u.foraDoRateio?' <span class="tiny">· fora do rateio</span>':
     '')+'</span><span class="side-sub">'+(u.consumoMedio===null?'Consumo não informado':kwh(E.num(u.consumoMedio))+
     ' médio')+' · '+u.usinas.length+' usina(s)'+(dono?' · '+esc(dono.nome):'')+'</span></span></button><button type="button" class="edit-btn" data-side-edit-unidade="'+
     esc(u.id)+'" title="Editar unidade" aria-label="Editar unidade '+esc(u.nome)+'">'+PEN+'</button></div>';
   }).join('')||'<p class="side-empty">'+(data.unidades.length?'Nenhuma unidade com esses filtros.':'Nenhuma unidade ainda. Cadastre ou lance as faturas.')+'</p>';
  }}
function fonteTxt(en,us){return en.fonte==='media3'?(en.meses>=3?'média dos últimos 3 meses':en.meses===2?'média de 2 meses':
  'geração esperada informada')+', '+esc(us.monitoramento||'monitoramento'):en.fonte==='fatura'?'injetada na rede'+
  (en.meses>1?', média de '+en.meses+' meses':', último mês')+' da fatura':E.FONTES[en.fonte];
 }
/* Ajuste do consumo direto na linha do rateio (ex.: +334 kWh por dois ares novos), sem sair da tela. Fica aberto depois de mudar, para ver o efeito. */
let ajusteAberto=null;
function ajusteInline(un){const id=esc(un.id),aj=E.ajusteConsumo(un);
 return '<details class="dist-aj-inline"'+(ajusteAberto===un.id?' open':'')+'><summary>'+(aj?'mudar ajuste':'+ consumo previsto')+
   '</summary><label>Somar ou tirar (kWh/mês)<input type="text" inputmode="decimal" data-aj-consumo="'+id+'" value="'+
   esc(val(un.consumoAjuste))+'" placeholder="ex.: 334 ou -50"></label><label>Motivo<input type="text" data-aj-motivo="'+
   id+'" value="'+esc(un.consumoAjusteMotivo||'')+'" maxlength="120" placeholder="ex.: 2 ares novos"></label><p class="tiny">Use quando a média da fatura não mostra uma mudança que vem (aparelho novo, mais gente na casa). Fica guardado ao lançar faturas novas. Vazio ou 0 tira o ajuste.</p></details>';
 }
/* Unidades que saem do rateio desta usina: as marcadas "fora do rateio" e as que têm % cadastrado hoje mas não estão mais ligadas. */
function saemDoRateio(us,c){const p=E.pedidoEquatorial(data,c,us.id),fora=data.unidades.filter(un=>un.foraDoRateio&&
  un.usinas.includes(us.id)),ids=new Set([...fora.map(u=>u.id),...(p?p.exclusoes.map(x=>x.unidadeId):[])]);
 if(!ids.size)return '';
 return '<div class="dist-saem"><strong>Saem do rateio</strong><ul>'+[...ids].map(id=>{const un=unidadeById(id),hoje=E.cadastroAtual(un,us);
  return '<li><span>'+esc(un.nome)+' <span class="tiny">UC '+esc(un.uc||'—')+(hoje>0?' · hoje '+E.fmt(hoje,hoje%1?
    2:0)+'% → vai no <strong>pedido de exclusão</strong>':' · sem % cadastrado hoje: basta não incluir')+'</span></span>'+
    (un.foraDoRateio?'<button type="button" class="ghost" data-action="voltar-rateio" data-unidade="'+esc(id)+'">Voltar ao rateio</button>':
    '<span class="tiny">desligada desta usina</span>')+'</li>';
  }).join('')+'</ul></div>';
 }
/* 1.10.48 (pedido do usuário): um lugar só para editar os dados do cliente, das usinas (inclusive o contato do formulário
   da Equatorial) e das unidades (consumo, consumo previsto, saída do rateio). Ao sair de cada campo, tudo é recalculado:
   rateio, relatório, formulários e pedido de exclusão usam sempre os dados atuais. */
let editarAberto=false;
function painelEditar(cli,r){const idU=us=>'data-u-id="'+esc(us.id)+'"',idN=un=>'data-n-id="'+esc(un.id)+'"';
 const usinas=r.usinas.map(us=>'<fieldset class="dist-editar-bloco"><legend>Usina: '+esc(us.nome)+'</legend><div class="settings-grid">'+
  field('Nome da usina','data-u','nome',us.nome,'text',idU(us))+field('UC da geradora','data-u','uc',us.uc,'text',idU(us))+
  '<label>Geração esperada (kWh/mês)<input type="text" inputmode="decimal" data-mes="0" '+idU(us)+' value="'+esc(val(Array.isArray(us.geracaoMeses)?
    us.geracaoMeses[0]:us.geracaoReal))+'"></label>'+
  field('E-mail (formulário da Equatorial)','data-u','email',us.email||'','email',idU(us))+field('Telefone','data-u',
    'telefone',us.telefone||'','tel',idU(us))+field('Celular','data-u','celular',us.celular||'','tel',idU(us))+
  field('Endereço','data-u','endereco',us.endereco||'','text',idU(us))+field('Bairro','data-u','bairro',us.bairro||
    '','text',idU(us))+field('CEP','data-u','cep',us.cep||'','text',idU(us))+field('Cidade','data-u','cidade',us.cidade||
    '','text',idU(us))+field('Classe','data-u','classe',us.classe||'','text',idU(us))+
  '</div></fieldset>').join('');
 const unidades=r.unidades.map(un=>'<fieldset class="dist-editar-bloco'+(un.foraDoRateio?' fora':'')+'"><legend>Unidade: '+
   esc(un.nome)+(un.foraDoRateio?' <span class="tiny">· fora do rateio</span>':'')+'</legend><div class="settings-grid">'+
  field('Nome','data-n','nome',un.nome,'text',idN(un))+field('UC','data-n','uc',un.uc,'text',idN(un))+field('Consumo médio da fatura (kWh/mês)',
    'data-n','consumoMedio',val(un.consumoMedio),'text','inputmode="decimal" '+idN(un))+field('Consumo do último mês (kWh)',
    'data-n','consumoMes',val(un.consumoMes),'text','inputmode="decimal" '+idN(un))+
  '<label>Consumo previsto: somar ou tirar (kWh/mês)<input type="text" inputmode="decimal" data-aj-consumo="'+
    esc(un.id)+'" value="'+esc(val(un.consumoAjuste))+'" placeholder="ex.: 334 ou -50"></label>'+
  '<label>Motivo do consumo previsto<input type="text" data-aj-motivo="'+esc(un.id)+'" value="'+esc(un.consumoAjusteMotivo||
    '')+'" maxlength="120" placeholder="ex.: 2 ares novos"></label>'+
  '<label class="check"><input type="checkbox" data-fora-rateio="'+esc(un.id)+'" '+(un.foraDoRateio?'checked':
    '')+'> Fora do rateio (se tiver % hoje, gera o pedido de exclusão)</label>'+
  '</div></fieldset>').join('');
 return '<details class="dist-editar" id="dist-editar"'+(editarAberto?' open':'')+'><summary>Editar dados do cliente <span class="tiny">(cliente, usinas, contato do formulário e unidades)</span></summary>'+
  '<fieldset class="dist-editar-bloco"><legend>Cliente</legend><div class="settings-grid">'+field('Nome do cliente',
    'data-cli','nome',cli.nome)+field('CPF/CNPJ','data-cli','documento',cli.documento)+field('E-mail','data-cli','email',
    cli.email||'','email')+field('Telefone','data-cli','telefone',cli.telefone||'','tel')+'</div></fieldset>'+
  usinas+unidades+'<p class="hint">Cada campo vale assim que você sai dele: o rateio, o relatório, os formulários e o pedido de exclusão passam a usar os dados novos, e o site salva sozinho na sua conta.</p></details>';
  }
function alertList(list){if(!list.length)return '';
 const icon={erro:'Corrigir',aviso:'Atenção',info:'Informação'};
 return '<ul class="dist-alerts">'+list.map(a=>'<li class="'+a.tipo+'"><strong>'+icon[a.tipo]+':</strong> '+esc(a.texto)+'</li>').join('')+'</ul>';
 }
const ETAPAS=[['faturas','Faturas'],['geracao','Geração'],['ligacoes','Ligações'],['ajuste','Ajuste 100%'],['relatorio','Relatório']];
/* Barra do rateio de uma usina: um segmento por unidade, com a porcentagem final. */
function barraRateio(u,us){const ids=Object.keys(u.final);
 return '<div class="dist-barra" role="img" aria-label="Rateio da usina '+esc(us.nome)+'">'+ids.map((id,i)=>'<span class="seg seg-'+
   (i%8)+'" style="width:'+Math.max(0,u.final[id])+'%" title="'+esc(unidadeById(id)?.nome||'')+': '+u.final[id]+'%">'+
   (u.final[id]>=7?u.final[id]+'%':'')+'</span>').join('')+(u.energia.reserva?'<span class="seg seg-reserva" style="width:'+
   u.energia.reserva+'%" title="Geradora: '+u.energia.reserva+'%"></span>':'')+'</div><ul class="dist-legenda">'+
   ids.map((id,i)=>'<li><span class="seg-'+(i%8)+'"></span>'+esc(unidadeById(id)?.nome||'')+' <strong>'+u.final[id]+'%</strong></li>').join('')+'</ul>';
 }
/* 1.10.57 (pedido do usuário, skill revenue-centric-design): o painel geral diz por onde começar, em vez de só contar. */
function comecePorAqui(cards,pend,falta){const urg=cards.find(k=>k.st.n),fal=cards.find(k=>!k.st.n&&k.st.r.deficit>0.5);
 if(urg){const p=urg.st.r.pendencias[0];
  return '<div class="panel dist-comece"><div><span class="dist-comece-rotulo">Comece por aqui</span><h2>'+esc(urg.x.nome)+
    '</h2><p>'+esc(p?p.texto:'Há passos pendentes no rateio.')+'</p>'+(pend>1?'<p class="hint">Mais '+(pend-1)+(pend-1>1?
    ' clientes com pendências':' cliente com pendências')+' na lista abaixo.</p>':'')+'</div><button type="button" class="primary" data-side-cliente="'+
    esc(urg.x.id)+'">Resolver →</button></div>';
  }
 if(fal)return '<div class="panel dist-comece alerta"><div><span class="dist-comece-rotulo">Atenção</span><h2>'+
   esc(fal.x.nome)+'</h2><p>A geração não atende o consumo: faltam '+kwh(fal.st.r.deficit)+'/mês. Ajuste o rateio ou amplie a usina.</p></div><button type="button" class="primary" data-side-cliente="'+
   esc(fal.x.id)+'">Ver o rateio →</button></div>';
 return cards.length?'<div class="panel dist-comece pronto"><div><span class="dist-comece-rotulo">Tudo em dia</span><h2>Todos os rateios estão fechados</h2><p>Quando chegarem as faturas do próximo mês, lance logo abaixo para conferir.</p></div></div>':'';
 }
/* 1.10.101: base do consumo do cliente (mês da fatura, 3, 6 ou 13 meses), escolhida no início do lançamento. */
function baseTxt(cli){const b=cli?E.baseCliente(data,cli.id):null;
 return b?E.BASES[b]:'como antes (unidades: média da fatura; geradoras: '+E.periodoGeradora(data)+' meses)';
 }
/* Revisão R1 (1.10.101): consumo da unidade na base do cliente, antes do ajuste manual (o que aparece como "fatura X ± ajuste"). */
function consumoBase(un){return E.consumoNaBase(un,E.baseDe(data,un)).valor;}
/* Revisão R2: cli pode ser o cliente novo da revisão ({id:'__novo'}): a escolha fica em reviewCli.baseConsumo até o cliente ser criado. */
function baseSelectHtml(cli,obrig){const b=cli.id==='__novo'?(reviewCli.baseConsumo||null):E.baseCliente(data,
  cli.id),cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
 return '<div class="dist-modo dist-base"><label>Base do consumo do rateio'+(obrig&&!b?' <strong>(escolha antes de aplicar as faturas)</strong>':
   '')+'<select data-cli-base="'+esc(cli.id)+'">'+(b?'':'<option value="" selected>'+(obrig?'Escolha a base…':'Como antes: unidades pela média da fatura; geradoras '+
   E.periodoGeradora(data)+' meses')+'</option>')+['mes','3','6','13'].map(k=>'<option value="'+k+'" '+(b===k?'selected':
   '')+'>'+esc(cap(E.BASES[k]))+'</option>').join('')+'</select></label>'+
 '<p class="hint">Vale para as unidades e para a geradora deste cliente. <strong>Consumo do mês</strong>: considera que, a partir deste mês, o cliente consome isso todo mês. <strong>Médias</strong>: os últimos meses do histórico da fatura. A geração do monitoramento entra pelos meses informados (até 3).</p></div>';
 }
function avisoBaseHtml(cli,r){const b=E.baseCliente(data,cli.id);
 if(!b)return '';
 const sem=[...noRateioLista(r.unidades).filter(un=>E.consumoNaBase(un,b).semDados).map(un=>un.nome),...r.usinas.filter(us=>
   {const en=E.energiaUsina(us,E.periodoUsina(data,us));
  return en.disponivel!==null&&en.fonte!=='estimada'&&(en.periodoUsado!==E.periodoUsina(data,us)||en.semMesesFatura);
  }).map(us=>us.nome)];
 return sem.length?'<p class="dist-aviso">Para usar '+esc(E.BASES[b])+' em '+esc(sem.join(', '))+', lance de novo a fatura (os meses passaram a ser guardados agora). Até lá, '+
   (sem.length>1?'esses usam':'usa')+' a média da fatura.</p>':'';
 }
function noRateioLista(l){return E.noRateio(l||[]);}
/* Mês do rateio: a fatura mais recente aplicada nas usinas e unidades do cliente. */
function mesDoRateio(cli){const it=E.itensCliente(data,cli.id);
 let m=0;
 for(const x of [...it.usinas,...it.unidades]){const v=E.mesRef(x.fatura&&x.fatura.referencia);
  if(v&&v>m)m=v;
  }return m?E.mesTexto(m):null;
 }
function renderRateio(){const host=document.querySelector('[data-page=rateio]');
 if(escolhendoCliente&&!review.length){host.innerHTML=escolhaClienteHtml();return;}
 if(!data.usinas.length&&!data.unidades.length){host.innerHTML=htmlLancamento(clienteAtual());
  return;
  } /* revisão R1: com cliente escolhido aparece o botão das faturas */
 const c=calc(),cli=clienteAtual();const metric=(k,v)=>'<div class="metric"><span>'+k+'</span><strong>'+v+'</strong></div>';
 /* Sem cliente escolhido: painel geral com um cartão por cliente. */
 if(!cli){const nArq=(data.clientes||[]).filter(c=>c.arquivado).length,cards=clientesAtivos().map(x=>{const st=estadoCliente(x),it=E.itensCliente(data,x.id);
   return {x,st,it};
   }).sort((a,b)=>b.st.n-a.st.n||a.x.nome.localeCompare(b.x.nome,'pt-BR'));
  const pend=cards.filter(k=>k.st.n).length,falta=cards.filter(k=>!k.st.n&&k.st.r.deficit>0.5).length;
  host.innerHTML=comecePorAqui(cards,pend,falta)+'<div class="panel"><div class="metrics">'+metric('Prontos',String(cards.length-pend-falta)+
    ' de '+cards.length)+metric('Com pendências',String(pend))+metric('Geração não atende',String(falta))+'</div><p class="hint">Clique num cliente para ver as usinas, as unidades e o rateio dele. Use a busca da lateral para achar por nome, UC ou CPF/CNPJ.'+
    (nArq?' '+nArq+(nArq>1?' clientes arquivados não aparecem aqui':' cliente arquivado não aparece aqui')+' (lateral: Filtros → Situação → Arquivados).':
    '')+'</p></div>'+htmlLancamento(null)+'<div class="dist-clientes">'+
   cards.map(({x,st,it})=>'<button type="button" class="panel dist-cliente-card" data-side-cliente="'+esc(x.id)+
     '"><span class="dist-cliente-topo"><strong>'+esc(x.nome)+'</strong><span class="pill '+(st.n?'warn':st.r.deficit>0.5?
     'bad':'ok')+'">'+esc(st.txt)+'</span></span><span class="tiny">'+esc(x.documento||'CPF/CNPJ não informado')+'</span><span class="dist-cliente-numeros"><span><strong>'+
     it.usinas.length+'</strong> '+(it.usinas.length===1?'usina':'usinas')+'</span><span><strong>'+it.unidades.length+
     '</strong> '+(it.unidades.length===1?'unidade':'unidades')+'</span><span><strong>'+kwh(st.r.energia)+'</strong> para o rateio</span></span></button>').join('')+'</div>';
   return;
   }
 const r=E.resumoCliente(data,c,cli.id),bloqueiam=r.pendencias.filter(p=>p.etapa!=='formulario'),prio=E.modo(data)==='prioritaria',
   feitas=new Set(ETAPAS.map(e=>e[0]).filter(e=>!r.pendencias.some(p=>p.etapa===e||(e==='faturas'&&p.etapa==='dados'))));
 if(bloqueiam.length)feitas.delete('relatorio');
 /* Avisos de uma unidade que está numa tabela aparecem na própria linha; em cima ficam os gerais e um resumo. */
 const nasTabelas=new Set(),porUn={},mostrados=new Set();for(const u of r.porUsina)for(const id of Object.keys(u.final))nasTabelas.add(id);
 for(const a of r.alertas)if(a.unidadeId&&a.tipo!=='info'&&nasTabelas.has(a.unidadeId))(porUn[a.unidadeId]=porUn[a.unidadeId]||[]).push(a);
 const nAvUn=Object.keys(porUn).length,topo=r.alertas.filter(a=>a.tipo!=='info'&&a.tipo!=='erro'&&!(a.unidadeId&&
   nasTabelas.has(a.unidadeId))).concat(nAvUn?[{tipo:'aviso',texto:nAvUn+(nAvUn>1?' unidades precisam':' unidade precisa')+
   ' de atenção: o aviso aparece embaixo do nome, na tabela.'}]:[]);
 /* 1. Cliente, etapas e o que falta fazer. */
 let html='<section class="panel dist-cliente-head"><div class="section-title"><div><h2>'+esc(cli.nome)+'</h2><p class="hint">'+
   esc(cli.documento||'CPF/CNPJ não informado')+' · '+r.usinas.length+(r.usinas.length===1?' usina':' usinas')+' · '+
   r.unidades.length+(r.unidades.length===1?' unidade':' unidades')+'</p></div>'+'<div class="actions">'+((data.clientes||
   []).filter(c=>!c.arquivado).length>1||cli.arquivado?'<button type="button" class="ghost" data-action="cliente-todos">Todos os clientes</button>':
   '')+'<button type="button" data-action="arquivar-cliente" title="'+(cli.arquivado?'Volta para a lista de clientes':
   'Some da lista e do painel; nada é apagado')+'">'+(cli.arquivado?'Reativar cliente':'Arquivar cliente')+'</button><button type="button" class="danger" data-action="excluir-cliente">Excluir cliente</button></div></div>'+
   (cli.arquivado?'<p class="dist-aviso">Cliente arquivado: não aparece na lista nem no painel geral. Nada foi apagado; clique em "Reativar cliente" para voltar.</p>':'')+
  '<ol class="dist-etapas" aria-label="Etapas do rateio">'+ETAPAS.map(([k,t],i)=>'<li class="'+(feitas.has(k)?
    'feita':r.pendencias.some(p=>p.etapa===k)?'pendente':'')+'"><span>'+(feitas.has(k)?'✓':i+1)+'</span>'+t+'</li>').join('')+'</ol>'+
  (r.pendencias.length?'<div class="dist-checklist"><h3>O que falta para fechar o rateio</h3><ol>'+r.pendencias.map((p,
    i)=>'<li>'+esc(p.texto)+' <button type="button" class="dist-resolver" data-pendencia="'+i+'">'+({faturas:'Lançar faturas',
    geracao:'Preencher a geração',ligacoes:'Marcar as ligações',dados:'Preencher',ajuste:'Ajustar',formulario:'Preencher o contato'}[p.etapa]||
    'Resolver')+' →</button></li>').join('')+'</ol></div>':'<p class="dist-pronto">Tudo pronto: no fim da página, gere o <strong>relatório do cliente</strong> e os <strong>formulários da Equatorial</strong> (um PDF por usina).</p>')+
  (!E.baseCliente(data,cli.id)&&r.unidades.length?'<p class="dist-aviso dist-base-aviso">Este cliente ainda usa a regra antiga do consumo: unidades pela média de 13 meses da fatura. <button type="button" class="ghost" data-action="ir-base">Escolher a base do consumo</button></p>':
    '')+'</section>'+htmlLancamento(cli)+'<section class="panel dist-editar-sec">'+painelEditar(cli,r)+'</section>';
 /* 2. Mapa do cliente: cada usina com a barra do rateio. */
 const comBarra=r.porUsina.filter(u=>Object.keys(u.final).length&&u.energia.disponivel!==null);
 if(comBarra.length)html+='<section class="panel"><h2>Mapa do rateio</h2><div class="dist-mapa">'+comBarra.map(u=>{const us=usinaById(u.usinaId);
  return '<div class="dist-mapa-usina"><div class="dist-mapa-topo"><strong>'+esc(us.nome)+'</strong><span class="tiny">'+
    kwh(u.energia.disponivel)+'/mês para o rateio</span></div>'+barraRateio(u,us)+'</div>';
  }).join('')+'</div></section>';
 /* 3. Configuração e resumo do cliente. */
 html+='<section class="panel dist-resumo"><details class="dist-config"><summary><strong>Configurações do rateio:</strong> '+
   esc(E.MODOS[E.modo(data)]||'')+' · '+(E.usaSaldo(data)?'considera o saldo':'sem considerar o saldo')+' · consumo: '+
   esc(baseTxt(cli))+' <span class="tiny">(alterar)</span></summary><div class="dist-modo"><label>Modo de distribuição<select data-config="modo">'+
   Object.entries(E.MODOS).map(([k,v])=>'<option value="'+k+'" '+(E.modo(data)===k?'selected':'')+'>'+esc(v)+'</option>').join('')+
   '</select></label><p class="hint">'+(prio?'As unidades marcadas como prioritárias recebem primeiro o suficiente para todo o consumo; o que sobra é dividido entre as demais na proporção do consumo. Marque a prioridade na coluna "Prioritária".':
   'Toda a energia é dividida na proporção do que cada unidade precisa compensar: consumo menos o mínimo (30, 50 ou 100 kWh), que nunca é compensado.')+'</p></div>'+
 '<div class="dist-modo"><label>Saldo das unidades<select data-config="considerarSaldo"><option value="nao" '+
   (E.usaSaldo(data)?'':'selected')+'>Não considerar: só o consumo da unidade</option><option value="sim" '+(E.usaSaldo(data)?
   'selected':'')+'>Considerar o saldo de cada unidade</option></select></label>'+'<p class="hint">'+(E.usaSaldo(data)?
   'Unidade com saldo para mais de 3 meses (90 dias) fica com 1%, o mínimo da Equatorial; as demais recebem pelo consumo. Refaça o rateio em 3 meses.':
   'O saldo guardado não muda a porcentagem: bom para deixar o rateio muito tempo sem mexer. A tabela mostra quanto tempo o saldo de cada unidade dura. Toda unidade recebe no mínimo 1%, em números inteiros.')+
   '</p></div>'+baseSelectHtml(cli,false)+avisoBaseHtml(cli,r)+'<p class="hint">Modo e saldo valem para todos os clientes da conta; a base do consumo é deste cliente.</p></details><div id="summary" class="metrics">'+
   metric('Geração considerada',kwh(r.porUsina.reduce((t,u)=>t+(u.energia.bruta||0),0))+'/mês')+metric('Energia para o rateio',
   kwh(r.energia)+'/mês')+metric(E.usaSaldo(data)?'A compensar (consumo − mínimo, sem quem tem saldo)':'A compensar (consumo − mínimo)',
   kwh(r.compensar)+'/mês')+metric('Situação',r.deficit>0.5?'Faltam '+kwh(r.deficit):'Atende')+metric('Rateio',r.ok?
   'Fechado em 100%':'Pendente')+'</div>'+alertList(topo)+(r.alertas.some(a=>a.tipo==='info')?'<details class="dist-info"><summary>Datas de leitura ('+
   r.alertas.filter(a=>a.tipo==='info').length+')</summary>'+alertList(r.alertas.filter(a=>a.tipo==='info'))+'</details>':
   '')+'<details class="comparison-method"><summary>Como o rateio sugerido é calculado</summary><p class="hint">Cada unidade precisa de crédito só para o consumo (na base escolhida) menos o mínimo (30, 50 ou 100 kWh), porque o mínimo a Equatorial cobra de qualquer jeito. Começando pela usina que atende menos unidades, cada uma divide a energia na proporção dessa necessidade. Primeiro atende as unidades que só recebem dela; o que sobra vai para as que também recebem de outras usinas, e o que faltar passa para a próxima usina. As porcentagens são inteiras e fecham 100% (menos a parte da geradora, se houver). Seus ajustes somam ou tiram pontos.</p></details></section>';
 /* 4. Uma tabela por usina do cliente. */
 for(const u of r.porUsina){const us=usinaById(u.usinaId),ids=Object.keys(u.final),ligadas=data.unidades.filter(un=>un.usinas.includes(us.id));
  if(!ligadas.length){html+='<div class="panel dist-usina" data-usina="'+esc(us.id)+'"><h2>'+esc(us.nome)+'</h2><p class="muted">Nenhuma unidade ligada. Marque as unidades que recebem desta usina em <a href="#usinas" data-open-usina="'+esc(us.id)+'">Usinas</a>.</p></div>';
   continue;
   }
  /* Usina com unidades, mas sem geração: pede os dados ali mesmo (comum logo depois de lançar a fatura da geradora). */
  if(u.energia.disponivel===null){const inj=E.num(us.injecao3)??E.num(us.injecaoFatura),idu='data-u-id="'+esc(us.id)+'"';
   html+='<article class="panel dist-usina dist-falta" data-usina="'+esc(us.id)+'"><div class="section-title"><div><h2>'+
     esc(us.nome)+'</h2><p class="hint">UC '+esc(us.uc||'—')+' · '+ligadas.length+' unidade(s): '+esc(ligadas.map(x=>
     x.nome).join(', '))+'</p></div><span class="pill bad">Falta a geração</span></div><p>Para calcular o rateio, informe a geração esperada <strong>ou</strong> a potência desta usina.</p><div class="settings-grid dist-falta-geracao"><label>Geração esperada da UFV (kWh/mês)<input type="text" inputmode="decimal" data-mes="0" '+
     idu+' value="'+esc(val(Array.isArray(us.geracaoMeses)?us.geracaoMeses[0]:us.geracaoReal))+'"></label>'+
   field('ou Potência instalada (kWp)','data-u','kwp',val(us.kwp),'text','inputmode="decimal" '+idu)+'</div>'+
   (inj!==null?'<div class="actions"><button data-action="usar-injecao" data-usina="'+esc(us.id)+'">Usar a energia injetada da fatura ('+
     kwh(inj)+'/mês)</button></div>':'')+'<p class="hint">Mais opções (fator, meses de geração, consumo da geradora) em <a href="#usinas" data-open-usina="'+
     esc(us.id)+'">Usinas</a>.</p></article>';
   continue;
   }
  const liq=u.energia.liquida!==null&&Math.abs(u.energia.liquida-u.energia.bruta)>0.5?' → <strong>'+kwh(u.energia.liquida)+
    ' para o rateio</strong> (descontado o consumo da geradora'+(u.energia.autoconsumo?': autoconsumo '+kwh(u.energia.autoconsumo)+
    ' (geração − injetada)':'')+(u.energia.rede?(u.energia.autoconsumo?' +':':')+' consumo da rede acima do mínimo '+
    kwh(u.energia.rede):'')+(u.energia.alinhado?(u.energia.alinhado===1?', injetada e rede do mesmo mês da fatura':
    ', injetada e rede dos mesmos '+u.energia.alinhado+' meses da fatura'):(u.energia.periodoUsado===1?', mês da fatura':
    ', média de '+u.energia.periodoUsado+' meses'))+')'+(u.energia.semMesesFatura?'. A geração é de menos de 3 meses: lance de novo a fatura da geradora para comparar com os mesmos meses':
    '')+(u.energia.faltaGeradora>0.5?'. A própria geradora consome '+kwh(u.energia.faltaGeradora)+' a mais do que gera: isso entra no que falta':''):'';
  html+='<article class="panel dist-usina" data-usina="'+esc(us.id)+'"><div class="section-title"><div><h2>'+esc(us.nome)+
    ' <span class="pill gd" title="Classificação na Geração Distribuída">'+esc(us.gd||'GD não informada')+'</span></h2><p class="hint">UC '+
    esc(us.uc||'—')+' · '+kwh(u.energia.bruta)+' '+(u.energia.origem==='real'?'('+fonteTxt(u.energia,us)+')':'(estimada: '+
    val(us.kwp)+' kWp × '+val(us.fator)+')')+liq+(u.energia.reserva?' · geradora fica com '+u.energia.reserva+'%':
    '')+'</p></div><span class="pill '+(u.ok?'ok':'bad')+'" data-pill="'+esc(us.id)+'">'+u.soma+'% de '+u.alvo+'%</span></div>';
  html+='<div class="table-wrap"><table class="dist-table"><thead><tr><th>Unidade</th>'+(prio?'<th>Prioritária</th>':
    '')+'<th title="Na base escolhida para o cliente">Consumo</th><th title="Consumo menos o mínimo que a Equatorial cobra mesmo com créditos (custo de disponibilidade)">A compensar<div class="tiny">consumo − mínimo</div></th><th>Saldo</th><th>Rateio atual</th><th>Sugerido</th><th>Ajuste</th><th>Final</th><th>Crédito no mês</th><th>Saldo depois</th></tr></thead><tbody>';
  ids.forEach((id,i)=>{const un=unidadeById(id),pu=c.unidades.find(x=>x.id===id),atual=(un.fatura?.rateioCadastrado||
    []).find(x=>E.ucKey(x.uc)===E.ucKey(us.uc));
   const credito=u.energia.liquida===null?null:u.energia.liquida*u.final[id]/100;
   const avs=porUn[id]&&!mostrados.has(id)?porUn[id]:[];mostrados.add(id);
   html+='<tr data-prio-row="'+esc(id)+'"'+(avs.length?' class="dist-row-alerta"':'')+'><td class="material-cell"><strong><span class="dist-cor seg-'+
     (i%8)+'" aria-hidden="true"></span>'+esc(un.nome)+'</strong><div class="tiny">UC '+esc(un.uc||'—')+' · recebe como '+
     esc(us.gd||'GD não informada')+'</div>'+(avs.length?'<details class="dist-row-alerts"><summary>'+avs.length+(avs.length>1?
     ' avisos':' aviso')+'</summary><ul>'+avs.map(a=>'<li class="'+a.tipo+'">'+esc(a.texto.startsWith(un.nome+': ')?
     a.texto.slice(un.nome.length+2):a.texto)+'</li>').join('')+'</ul></details>':'')+ajusteInline(un)+'<button type="button" class="dist-tirar" data-action="tirar-rateio" data-unidade="'+
     esc(id)+'" title="A unidade sai do rateio (pedido de exclusão à Equatorial, se ela tiver % hoje). Nada é apagado: dá para voltar.">tirar do rateio</button></td>'+
     (prio?'<td><input type="checkbox" data-prio="'+esc(id)+'" '+(un.prioritaria?'checked':'')+' aria-label="'+esc(un.nome)+
     ' prioritária"></td>':'')+'<td>'+kwh(E.consumoConsiderado(un,data))+(E.ajusteConsumo(un)?'<div class="tiny dist-ajustado" title="'+
     esc(un.consumoAjusteMotivo||'Ajuste manual')+'">fatura '+E.fmt(consumoBase(un),0)+(E.ajusteConsumo(un)>0?' + ':
     ' − ')+E.fmt(Math.abs(E.ajusteConsumo(un)),0)+' ajuste'+(un.consumoAjusteMotivo?' ('+esc(un.consumoAjusteMotivo)+
     ')':'')+'</div>':'')+'</td><td>'+(E.coberta(un,data)?'<span class="tiny">saldo cobre 3 meses → 1%</span>':kwh(E.necessidade(un,
     data))+'<div class="tiny">'+formulaCompensar(un)+'</div>')+'</td><td>'+kwh(E.num(un.saldo))+'</td><td>'+(atual?
     atual.percentual+'%':'—')+'</td><td>'+u.sugerido[id]+'%</td><td><input class="dist-ajuste" type="number" step="1" inputmode="numeric" data-ajuste="'+
     esc(id)+'" data-usina-aj="'+esc(us.id)+'" value="'+(E.num(us.ajustes?.[id])||'')+'" placeholder="0" aria-label="Ajuste em pontos para '+
     esc(un.nome)+'"></td><td><strong data-final="'+esc(us.id+'|'+id)+'">'+u.final[id]+'%</strong>'+(atual&&atual.percentual!==u.final[id]?
     '<div class="tiny">'+(u.final[id]>atual.percentual?'+':'')+(u.final[id]-atual.percentual)+(Math.abs(u.final[id]-atual.percentual)===1?
     ' pt':' pts')+' do atual</div>':'')+'</td><td>'+kwh(credito)+'</td><td>'+(pu.projetado===null?'—':kwh(pu.projetado))+
     (pu.meses>=0.1?'<div class="tiny">saldo dura ~'+mesesTxt(pu.meses)+' · novo rateio em '+mesFuturo(pu.meses)+'</div>':'')+'</td></tr>';
   });
  html+='</tbody></table></div>'+saemDoRateio(us,c)+'<div class="actions"><button data-action="limpar-ajustes" data-usina="'+
    esc(us.id)+'">Limpar ajustes</button></div></article>';
  }
 /* 5. Documento para o cliente e histórico. */
 const emp=empresas?empresas.companies:[],empSel=empresaRelatorio();
 html+='<section class="panel dist-documentos" id="dist-documentos"><h2>Documentos</h2><h3>Relatório do cliente</h3><p class="hint">PDF para o cliente: a empresa no cabeçalho, a situação de cada usina, o rateio de cada unidade e os pontos de atenção (uma folha).</p><div class="settings-grid">'+
  (empresas?'<label>Empresa no cabeçalho<select data-config-empresa>'+'<option value="">Sem empresa</option>'+
    emp.map(x=>'<option value="'+esc(x.id)+'" '+(empSel&&empSel.id===x.id?'selected':'')+'>'+esc(x.nomeEmpresa)+'</option>').join('')+
    '</select></label>':'<p class="hint">Empresas indisponíveis agora. <a href="/empresas/">Cadastrar empresas no IG Base</a></p>')+
  '</div><div class="actions"><button class="primary" data-action="relatorio">Relatório do cliente (PDF)</button></div>'+
  /* Formulários da Equatorial: um PDF por usina, para quem faz o pedido à distribuidora (não vão para o cliente). */
  (r.porUsina.some(u=>Object.keys(u.final).length)?'<h3>Formulários da Equatorial</h3><p class="hint">Um PDF por usina, para o pedido de rateio à distribuidora (não vai para o cliente). Se uma unidade com % cadastrado hoje sai do rateio, vem também o pedido de exclusão. O contato abaixo vai no formulário.</p><ul class="dist-forms">'+
    r.porUsina.filter(u=>Object.keys(u.final).length).map(u=>{const us=usinaById(u.usinaId),sem=r.pendencias.some(p=>
    p.etapa==='formulario'&&p.usinaId===us.id),idU='data-u-id="'+esc(us.id)+'"';
   return '<li><div class="dist-forms-topo"><span><strong>'+esc(us.nome)+'</strong> <span class="tiny">UC '+esc(us.uc||
     '—')+' · '+Object.keys(u.final).length+' unidade(s)'+(sem?' · <b class="bad">falta o contato</b>':'')+'</span></span><span class="dist-forms-botoes"><button data-action="formulario" data-usina="'+
     esc(us.id)+'">Formulário (PDF)</button>'+(E.pedidoEquatorial(data,c,us.id)?.exclusoes.length?'<button data-action="formulario-exclusao" data-usina="'+
     esc(us.id)+'">Pedido de exclusão (PDF)</button>':'')+'</span></div><div class="dist-forms-contato">'+field('E-mail',
     'data-u','email',us.email||'','email',idU)+field('Telefone','data-u','telefone',us.telefone||'','tel',idU)+'</div></li>';
   }).join('')+'</ul>':'')+
  '<h3>Histórico</h3><div class="actions"><button data-action="salvar-rateio">Salvar este rateio no histórico</button></div><p class="hint">'+
    (bloqueiam.length?'Ainda falta: '+esc(bloqueiam[0].texto)+' Ao clicar, o site leva você até lá. ':'')+'O histórico guarda as porcentagens e o relatório deste dia; dá para excluir na aba Histórico.</p></section>';
 host.innerHTML=html;}
/* Leva o usuário ao que falta: abre a aba certa, rola até o campo e destaca (shared/falta.js). O processo fica parado até resolver. */
function irParaPendencia(p){const q=CSS.escape,ir=(hash,seletor)=>{if(tab()!==hash)location.hash=hash;
  render();
  setTimeout(()=>{if(!(window.IGFalta&&IGFalta.marcar(seletor,p.texto)))notify(p.texto,'warn');
   },120);
  };
 notify('Falta um passo: '+p.texto,'warn');
 if(p.etapa==='faturas')return ir('rateio','#dist-lancar .file-button');
 if(p.etapa==='geracao')return ir('rateio','[data-usina="'+q(p.usinaId)+'"] [data-mes="0"]');
 if(p.etapa==='ajuste')return ir('rateio','[data-usina="'+q(p.usinaId)+'"] .dist-table');
 if(p.etapa==='formulario'&&p.usinaId)return ir('rateio','#dist-documentos [data-u="email"][data-u-id="'+q(p.usinaId)+'"]');
 if(p.usinaId){sel.usina=p.usinaId;fichaAberta.usina=true;return ir('usinas','[data-page=usinas] .dist-links');}
 if(p.unidadeId){sel.unidade=p.unidadeId;
  fichaAberta.unidade=true;
  return ir('unidades',p.etapa==='dados'?'[data-n="consumoMedio"]':'[data-page=unidades] .dist-links');
  }}
/* "A compensar" = consumo − mínimo não compensado (custo de disponibilidade: 30 mono, 50 bi, 100 tri). */
function formulaCompensar(un){if(E.coberta(un,data))return 'saldo cobre 3 meses';
 const c=E.consumoConsiderado(un,data),m=E.minimoUnidade(un),fase={MONO:'mono',BI:'bi',TRI:'tri'}[un.fases]||'';
 return c===null?'consumo não informado':E.fmt(c,0)+' − '+E.fmt(m,0)+' (mínimo'+(fase?' '+fase:'')+')';
 }
function mesFuturo(meses){const d=new Date();d.setDate(d.getDate()+Math.round(meses*30));return d.toLocaleDateString('pt-BR',{month:'short',year:'numeric'});}
/* Empresa do relatório: a escolhida aqui; senão a do Organization (mesmo cadastro de empresas). */
function empresaRelatorio(){if(!empresas)return null;
 if(data.empresaId===null)return null;
 return (data.empresaId&&empresas.get(data.empresaId))||empresas.selected('solar-distribution')||empresas.selected('solar-organization')||empresas.companies[0]||null;
 }

function field(label,attr,key,value,type='text',extra=''){return '<label>'+label+'<input '+attr+'="'+key+'" type="'+
  type+'" value="'+esc(value??'')+'" '+extra+'></label>';
 }
function selCliente(attr,id){return '<label>Cliente<select '+attr+'="clienteId">'+(data.clientes||[]).map(c=>'<option value="'+
  esc(c.id)+'" '+(c.id===id?'selected':'')+'>'+esc(c.nome)+'</option>').join('')+'</select></label>';
 }
/* 1.10.52 (pedido do usuário): Usinas e Unidades são para consultar; a edição fica num bloco recolhido.
   Qualquer alteração já refaz o rateio, o relatório e os formulários, e o site salva sozinho. */
const fichaAberta={usina:false,unidade:false};let ultimaAlteracaoTab='';
function resumoDoCliente(clienteId){if(!clienteId||!clienteById(clienteId))return null;
 try{return E.resumoCliente(data,calc(),clienteId);
  }catch(e){return null;
  }}
function fichaItem(k,v){return '<div><dt>'+k+'</dt><dd>'+v+'</dd></div>';}
function avisoConsulta(qual,clienteId){const feito=ultimaAlteracaoTab===tab(),cli=clienteById(clienteId);
 return '<p class="dist-consulta'+(feito?' feito':'')+'">'+(feito?'✓ Alteração aplicada: o rateio, o relatório e os formulários'+
   (cli?' de '+esc(cli.nome):'')+' já usam os dados novos'+(dirty?' (salvando na conta…)':' e estão salvos na conta')+
   '.':'Esta tela é para consultar. Para corrigir algo, abra <strong>Editar dados desta '+qual+'</strong>: o rateio é refeito na hora e o site salva sozinho.')+
   (cli?' <button type="button" class="link" data-side-cliente="'+esc(cli.id)+'">Ver o rateio de '+esc(cli.nome)+' →</button>':'')+'</p>';
 }
function consultaUsina(us,en,idx){const cli=clienteById(us.clienteId),r=resumoDoCliente(us.clienteId),u=r&&r.porUsina.find(x=>x.usinaId===us.id),fin=u?u.final:{};
 const recebem=data.unidades.filter(un=>un.usinas.includes(us.id)).map(un=>esc(un.nome)+(fin[un.id]!=null?' <strong>'+
   fin[un.id]+'%</strong>':'')+(un.foraDoRateio?' <span class="tiny">(fora do rateio)</span>':'')).join('<br>')||
   '<span class="muted">nenhuma unidade ligada</span>';
 return avisoConsulta('usina',us.clienteId)+'<div class="panel dist-ficha-panel"><div class="section-title"><div><h2><svg class="igi" width="22" height="22" aria-hidden="true"><use href="/assets/icons/sprite.svg?v=1.10.117#usina"/></svg> '+
   esc(us.nome)+' <span class="pill gd">'+esc(us.gd||'GD não informada')+'</span></h2><p class="hint">'+(cli?'Cliente '+
   esc(cli.nome)+' · ':'')+'UC '+esc(us.uc||'—')+' · '+(idx+1)+'ª no rateio</p></div></div><dl class="dist-ficha">'+
  fichaItem('Titular',esc(us.titular||'—')+(us.documento?'<div class="tiny">'+esc(us.documento)+'</div>':''))+
  fichaItem('Potência',us.kwp!=null&&us.kwp!==''?esc(val(us.kwp))+' kWp':'—')+
  fichaItem('Geração usada',en.disponivel===null?'<span class="bad">falta a geração</span>':kwh(en.bruta)+'<div class="tiny">'+
    (en.origem==='real'?esc(fonteTxt(en,us)):'estimada: potência × fator')+'</div>')+
  fichaItem('Energia para o rateio',en.liquida===null?'—':kwh(en.liquida)+'/mês'+(en.reserva?'<div class="tiny">geradora fica com '+en.reserva+'%</div>':''))+
  fichaItem('Contato do formulário',(us.email||us.telefone)?esc([us.email,us.telefone].filter(Boolean).join(' · ')):'<span class="bad">falta</span>')+
  fichaItem('Quem recebe desta usina',recebem)+'</dl></div>';}
function consultaUnidade(un){const cli=clienteById(un.clienteId),r=resumoDoCliente(un.clienteId),fases={MONO:'Monofásico',BI:'Bifásico',TRI:'Trifásico'};
 const de=un.usinas.map(id=>{const us=usinaById(id);
  if(!us)return '';
  const u=r&&r.porUsina.find(x=>x.usinaId===id),p=u&&u.final[un.id];
  return esc(us.nome)+(p!=null?' <strong>'+p+'%</strong>':'');
  }).filter(Boolean).join('<br>')||'<span class="bad">não recebe de nenhuma usina</span>';
 return avisoConsulta('unidade',un.clienteId)+'<div class="panel dist-ficha-panel"><div class="section-title"><div><h2><svg class="igi" width="22" height="22" aria-hidden="true"><use href="/assets/icons/sprite.svg?v=1.10.117#unidade"/></svg> '+
   esc(un.nome)+(un.foraDoRateio?' <span class="pill warn">fora do rateio</span>':'')+'</h2><p class="hint">'+(cli?
   'Cliente '+esc(cli.nome)+' · ':'')+'UC '+esc(un.uc||'—')+'</p></div></div><dl class="dist-ficha">'+
  fichaItem('Titular',esc(un.titular||'—')+(un.documento?'<div class="tiny">'+esc(un.documento)+'</div>':''))+
  fichaItem('Fornecimento',esc(fases[un.fases]||'—')+'<div class="tiny">mínimo '+kwh(E.minimoUnidade(un))+'</div>')+
  fichaItem('Consumo usado no rateio',kwh(E.consumoConsiderado(un,data))+'/mês'+(E.ajusteConsumo(un)?'<div class="tiny">fatura '+
    E.fmt(consumoBase(un),0)+(E.ajusteConsumo(un)>0?' + ':' − ')+E.fmt(Math.abs(E.ajusteConsumo(un)),0)+(un.consumoAjusteMotivo?
    ' ('+esc(un.consumoAjusteMotivo)+')':'')+'</div>':''))+
  fichaItem('A compensar',E.coberta(un,data)?'saldo cobre 3 meses':kwh(E.necessidade(un,data))+'/mês')+
  fichaItem('Saldo',kwh(E.num(un.saldo)))+
  fichaItem('Recebe de',de)+
  fichaItem('Última fatura',un.fatura?esc(un.fatura.referencia||'')+(un.leituraAtual?'<div class="tiny">leitura '+
    esc(un.leituraAtual.split('-').reverse().join('/'))+'</div>':''):'—')+'</dl></div>';
  }
/* 1.10.106 (Iogo): usinas e unidades só dentro do cliente escolhido; nada de mostrar a usina de outro cliente. */
function seletorItens(tipo,lista,selId){const nome=tipo==='usina'?'usina':'unidade';
 return '<div class="dist-seletor" role="group" aria-label="'+(tipo==='usina'?'Usinas':'Unidades')+' do cliente">'+
   lista.map(x=>'<button type="button" data-escolher-'+tipo+'="'+esc(x.id)+'" aria-pressed="'+(x.id===selId)+'">'+
   esc(x.nome||'Sem nome')+(x.uc?' <span class="tiny">UC '+esc(x.uc)+'</span>':'')+'</button>').join('')+'<button type="button" class="ghost" data-action="nova-'+
   tipo+'-cliente">+ Nova '+nome+'</button></div>';
 }
function semClienteHtml(o){return '<div class="panel empty-state"><h2>Escolha um cliente</h2><p class="muted">As '+
  o+' ficam dentro de cada cliente. Escolha o cliente na lateral.</p></div>';
 }
function renderUsinas(){const host=document.querySelector('[data-page=usinas]'),cli=clienteAtual();
 if(!cli){host.innerHTML=semClienteHtml('usinas');
  return;
  }const lista=doCliente(cli,'usinas'),us=lista.find(x=>x.id===sel.usina)||lista[0];
 if(us)sel.usina=us.id;
 if(!us){host.innerHTML='<div class="panel empty-state"><h2>Nenhuma usina de '+esc(cli.nome)+'</h2><p class="muted">Lance a fatura da geradora em <a href="#faturas">Lançar faturas</a> ou cadastre à mão.</p><div class="actions"><button class="primary" data-action="nova-usina-cliente">+ Nova usina</button></div></div>';
  return;
  }
 const en=E.energiaUsina(us,E.periodoUsina(data,us)),idx=lista.indexOf(us); /* 1.10.107: posição entre as usinas deste cliente */
 host.innerHTML=seletorItens('usina',lista,us.id)+consultaUsina(us,en,idx)+'<details class="dist-editar-dados" data-editar-ficha="usina"'+
   (fichaAberta.usina?' open':'')+'><summary><svg class="igi" width="18" height="18" aria-hidden="true"><use href="/assets/icons/sprite.svg?v=1.10.117#editar"/></svg> Editar dados desta usina</summary><div class="panel"><div class="section-title"><h2>'+
   esc(us.nome)+'</h2><div class="actions"><button data-action="mover-usina" data-dir="-1"'+(idx===0?' disabled':
   '')+'>↑ Antes</button><button data-action="mover-usina" data-dir="1"'+(idx===lista.length-1?' disabled':'')+'>↓ Depois</button><button class="danger" data-action="remover-usina">Remover usina</button></div></div><p class="hint">Ordem no rateio: '+
   (idx+1)+'º. As primeiras usinas atendem antes; o que faltar passa para as seguintes.</p><div class="settings-grid">'+
 field('Nome da usina','data-u','nome',us.nome)+'<label>Classificação GD (Lei 14.300)<select data-u="gd"><option value="">Não informada</option>'+
   E.GDS.map(g=>'<option '+(us.gd===g?'selected':'')+'>'+g+'</option>').join('')+'</select><span class="tiny">Lida da fatura ("INJEÇÃO SCEE … GD I"). GD1: pedido de acesso até 07/01/2023; GD2 e GD3: depois, conforme a Lei 14.300.</span></label>'+
   selCliente('data-u',us.clienteId)+field('UC da geradora','data-u','uc',us.uc)+field('Titular','data-u','titular',
   us.titular)+field('CPF/CNPJ do titular','data-u','documento',us.documento)+
 field('Potência instalada (kWp)','data-u','kwp',val(us.kwp),'text','inputmode="decimal"')+field('Fator de geração (kWh por kWp no mês)',
   'data-u','fator',val(us.fator),'text','inputmode="decimal"')+
 '<label>Fonte da geração usada no rateio<select data-u="fonteGeracao">'+Object.entries(E.FONTES).map(([k,v])=>
   '<option value="'+k+'" '+(E.fonteGeracao(us)===k?'selected':'')+'>'+(k==='media3'?'Média dos últimos 3 meses (monitoramento)':
   k==='estimada'?'Estimada: potência × fator':'Injetada na rede: média de 3 meses da fatura')+'</option>').join('')+'</select></label>'+
 '<label>Monitoramento<select data-u="monitoramento">'+E.MONITORAMENTOS.map(m=>'<option '+((us.monitoramento||
   'APsystems')===m?'selected':'')+'>'+m+'</option>').join('')+'</select></label>'+
 '<fieldset class="dist-meses"><legend>Geração esperada da UFV (kWh/mês) — até 3 meses</legend>'+[0,1,2].map(k=>
   {const v=Array.isArray(us.geracaoMeses)?us.geracaoMeses[k]:(k===0?us.geracaoReal:null);
  return '<label>'+(k===0?'Mês mais recente':k===1?'Mês anterior':'Dois meses antes')+'<input type="text" inputmode="decimal" data-mes="'+k+'" value="'+esc(val(v))+'"></label>';
  }).join('')+'<p class="hint">Informe a geração esperada da UFV. Com mais de um mês (até 3), o site usa a média. Sem nenhum valor, usa a estimativa potência × fator.</p></fieldset>'+
 '<label>Injetada e consumo da rede, média de 13 meses da fatura (kWh)<input type="text" value="'+esc(us.mediaInjecao13!=null?
   'injetada '+E.fmt(us.mediaInjecao13,0)+' · rede '+E.fmt(us.mediaRede13,0):'— (lance a fatura da geradora)')+'" readonly></label>'+
   '<label>Injetada na rede, média de 3 meses da fatura (kWh)<input type="text" value="'+esc(us.injecao3!=null?E.fmt(us.injecao3,
   0)+(us.meses3&&us.meses3<3?' ('+us.meses3+' mês/meses)':''):us.injecaoFatura!=null?E.fmt(us.injecaoFatura,0)+' (só o último mês)':'—')+'" readonly></label>'+
 field('Parte que fica com a geradora (%)','data-u','reservaGeradora',us.reservaGeradora||0,'number','min="0" max="100" step="1"')+
   field('Data da leitura atual','data-u','leituraAtual',us.leituraAtual||'','date')+
 field('Mínimo da geradora (kWh: 30 mono, 50 bi, 100 tri)','data-u','minimoGeradora',val(us.minimoGeradora),'text',
   'inputmode="decimal"')+field('Consumo da geradora da rede, média de 3 meses (kWh)','data-u','consumoGeradora',
   val(us.consumoGeradora),'text','inputmode="decimal"')+field('Saldo da geradora (kWh)','data-u','saldo',val(us.saldo),'text','inputmode="decimal"')+
 '</div><p class="hint">Energia para o rateio: <strong>'+(en.disponivel===null?'informe a potência ou a geração real':
   kwh(en.bruta)+(en.origem==='real'?' ('+fonteTxt(en,us)+')':' (estimada)')+(en.consumoGeradora?(en.autoconsumo?
   ', menos '+kwh(en.autoconsumo)+' que a geradora consome na hora (produção − injetada)':'')+(en.rede?', menos '+
   kwh(en.rede)+' do consumo da rede da geradora acima do mínimo':'')+' = '+kwh(en.liquida)+' para o rateio'+(en.alinhado?
   ' (injetada e rede '+(en.alinhado===1?'do mesmo mês':'dos mesmos '+en.alinhado+' meses')+' da fatura)':''):'')+
   (en.reserva?', das quais '+en.reserva+'% ficam com a geradora':''))+'</strong>. Padrão: média dos últimos 3 meses de geração; sem meses informados, potência × fator 115 (o fator pode ser trocado, ex.: 95, 120, 130). A geradora não fica com nada (0%).</p></div>'+
 '<div class="panel"><h2>Dados do formulário de rateio</h2><p class="hint">Saem no formulário enviado à Equatorial. Classe, endereço, bairro, CEP e cidade vêm da fatura da geradora; e-mail e telefones são informados aqui.</p><div class="settings-grid">'+
   field('Classe','data-u','classe',us.classe||'')+field('Endereço','data-u','endereco',us.endereco||'')+field('Bairro',
   'data-u','bairro',us.bairro||'')+field('CEP','data-u','cep',us.cep||'')+field('Cidade','data-u','cidade',us.cidade||
   '')+field('E-mail','data-u','email',us.email||'','email')+field('Telefone','data-u','telefone',us.telefone||'',
   'tel')+field('Celular','data-u','celular',us.celular||'','tel')+
 '<p class="hint">Tipo de solicitação: o site marca sozinho, comparando com o rateio cadastrado hoje na Equatorial (lido das faturas): <strong>Inclusão</strong> para UC nova, <strong>Alteração</strong> para UC que muda de %, e um <strong>pedido de exclusão</strong> separado para UC que sai.</p><label>Tipo de compensação<select data-u="compensacao">'+
   [['normal','Normal'],['consorcio','Consórcio']].map(([k,t])=>'<option value="'+k+'" '+((us.compensacao||'normal')===k?
   'selected':'')+'>'+t+'</option>').join('')+'</select></label></div></div>'+
 '<div class="panel"><h2>Unidades que recebem desta usina</h2><p class="hint">Marque as unidades. Uma unidade pode receber de várias usinas.</p><div class="dist-links">'+
   (data.unidades.filter(un=>un.clienteId===us.clienteId||un.usinas.includes(us.id)).map(un=>'<label class="check"><input type="checkbox" data-link-usina="'+
   esc(us.id)+'" data-link-unidade="'+esc(un.id)+'" '+(un.usinas.includes(us.id)?'checked':'')+'> '+esc(un.nome)+
   ' <span class="tiny">'+kwh(consumoBase(un))+'</span></label>').join('')||'<p class="muted">Nenhuma unidade cadastrada.</p>')+'</div></div></details>';
 }
function renderUnidades(){const host=document.querySelector('[data-page=unidades]'),cli=clienteAtual();
 if(!cli){host.innerHTML=semClienteHtml('unidades');
  return;
  }const lista=doCliente(cli,'unidades'),un=lista.find(x=>x.id===sel.unidade)||lista[0];
 if(un)sel.unidade=un.id;
 if(!un){host.innerHTML='<div class="panel empty-state"><h2>Nenhuma unidade de '+esc(cli.nome)+'</h2><p class="muted">Lance as faturas em <a href="#faturas">Lançar faturas</a> ou cadastre à mão.</p><div class="actions"><button class="primary" data-action="nova-unidade-cliente">+ Nova unidade</button></div></div>';
  return;
  }
 host.innerHTML=seletorItens('unidade',lista,un.id)+consultaUnidade(un)+'<details class="dist-editar-dados" data-editar-ficha="unidade"'+
   (fichaAberta.unidade?' open':'')+'><summary><svg class="igi" width="18" height="18" aria-hidden="true"><use href="/assets/icons/sprite.svg?v=1.10.117#editar"/></svg> Editar dados desta unidade</summary><div class="panel"><div class="section-title"><h2>'+
   esc(un.nome)+'</h2><button class="danger" data-action="remover-unidade">Remover unidade</button></div><div class="settings-grid">'+
 field('Nome / apelido','data-n','nome',un.nome)+selCliente('data-n',un.clienteId)+'<div class="dist-gd-unidade"><span class="filter-label">Classificação GD</span>'+
   (E.gdUnidade(data,un).map(g=>'<span class="pill gd">'+esc(g.gd||'GD não informada')+'</span> <span class="tiny">da usina '+
   esc(g.nome)+'</span>').join('<br>')||'<span class="tiny">Ligue a unidade a uma usina.</span>')+'<span class="tiny">A unidade recebe os créditos na classificação de cada usina.</span></div>'+
   field('UC','data-n','uc',un.uc)+field('Titular','data-n','titular',un.titular)+field('CPF/CNPJ','data-n','documento',un.documento)+
 '<label>Tipo de fornecimento<select data-n="fases"><option value="MONO" '+(un.fases==='MONO'?'selected':'')+'>Monofásico (30 kWh)</option><option value="BI" '+
   (un.fases==='BI'?'selected':'')+'>Bifásico (50 kWh)</option><option value="TRI" '+(un.fases==='TRI'?'selected':
   '')+'>Trifásico (100 kWh)</option></select></label>'+
 '<label class="check"><input type="checkbox" data-prio="'+esc(un.id)+'" '+(un.prioritaria?'checked':'')+'> Prioritária (usada no modo de distribuição prioritária)</label>'+
   field('Mínimo não compensado (kWh)','data-n','minimo',val(un.minimo),'text','inputmode="decimal"')+field('Consumo médio da fatura (kWh/mês)',
   'data-n','consumoMedio',val(un.consumoMedio),'text','inputmode="decimal"')+
 '<label class="check dist-fora"><input type="checkbox" data-fora-rateio="'+esc(un.id)+'" '+(un.foraDoRateio?'checked':
   '')+'> Fora do rateio (sai no próximo pedido; se tiver % cadastrado hoje, o site gera o pedido de exclusão)</label>'+
   '<fieldset class="dist-ajuste-consumo"><legend>Ajuste do consumo (previsão)</legend>'+field('Somar ou tirar (kWh/mês)',
   'data-n','consumoAjuste',val(un.consumoAjuste),'text','inputmode="decimal" placeholder="ex.: 334 ou -50"')+field('Motivo',
   'data-n','consumoAjusteMotivo',un.consumoAjusteMotivo||'','text','placeholder="ex.: 2 ares-condicionados novos" maxlength="120"')+
   '<p class="hint">Use quando a média da fatura não mostra uma mudança que vem por aí (aparelho novo, mais gente na casa). O rateio usa <strong>'+
   (E.consumoConsiderado(un,data)===null?'—':E.fmt(consumoBase(un),0)+(E.ajusteConsumo(un)?(E.ajusteConsumo(un)>0?
   ' + ':' − ')+E.fmt(Math.abs(E.ajusteConsumo(un)),0)+' = '+E.fmt(E.consumoConsiderado(un,data),0):'')+' kWh/mês')+
   '</strong>. O ajuste fica guardado quando você lança faturas novas.</p></fieldset>'+field('Consumo do último mês (kWh)',
   'data-n','consumoMes',val(un.consumoMes),'text','inputmode="decimal"')+
 field('Saldo de créditos (kWh)','data-n','saldo',val(un.saldo),'text','inputmode="decimal"')+field('Consumo não compensado na última fatura (kWh)',
   'data-n','naoCompensado',val(un.naoCompensado),'text','inputmode="decimal"')+field('Data da leitura atual','data-n',
   'leituraAtual',un.leituraAtual||'','date')+field('Valor da última fatura (R$)','data-n','valorFatura',val(un.valorFatura),'text','inputmode="decimal"')+
 '</div><p class="hint">O rateio usa o consumo menos o mínimo: o mínimo é a parte que a Equatorial cobra mesmo com créditos, então não recebe crédito; não compensado acima dele indica que a geração não cobriu o consumo.</p></div>'+
 '<div class="panel"><h2>Usinas que mandam energia para esta unidade</h2><div class="dist-links">'+(data.usinas.filter(us=>
   us.clienteId===un.clienteId||un.usinas.includes(us.id)).map(us=>'<label class="check"><input type="checkbox" data-link-usina="'+
   esc(us.id)+'" data-link-unidade="'+esc(un.id)+'" '+(un.usinas.includes(us.id)?'checked':'')+'> '+esc(us.nome)+
   '</label>').join('')||'<p class="muted">Nenhuma usina cadastrada.</p>')+'</div>'+(un.fatura?'<p class="tiny">Última fatura lida: '+
   esc(un.fatura.arquivo||'')+' · '+esc(un.fatura.referencia||'')+'</p>':'')+'</div></details>';
 }
/* Lançamento guiado: 1 escolher as faturas · 2 conferir cliente, geração e quem recebe de qual usina · 3 aplicar e ver o rateio.
   Tudo o que o rateio precisa é pedido aqui, antes de aplicar, para não aparecer só depois. */
let reviewCli={id:'',nome:''};
/* Revisão 1.10.98 (R1/R2): "+ Novo cliente" liga a escolha de cliente mesmo quando só existe um cliente (clienteAtual() abriria esse). */
var escolhendoCliente=false;
function clienteDaTela(){return escolhendoCliente?null:clienteAtual();}
const okRev=()=>review.filter(r=>!r.erro&&r.aplicar);
/* 1.10.91: mês do lançamento e leitura completa. Fatura de outro mês, incompleta ou mais antiga que a já aplicada fica
   desmarcada e só entra com "Aplicar mesmo assim"; duas faturas da mesma UC marcadas nunca entram. */
function conferencia(){const lidas=review.filter(r=>!r.erro),c=E.conferirLeitura(lidas,uc=>(usinaByUc(uc)||unidadeByUc(uc))?.fatura?.referencia||null,okRev()),por=new Map();
 lidas.forEach((r,i)=>por.set(r,c.itens[i]));
 return {mes:c.mes,meses:c.meses,de:r=>por.get(r)||{problemas:[],duplicada:false}};
 }
const bloqueada=(r,conf)=>{const x=conf.de(r);return x.duplicada||(x.problemas.length>0&&!r.forcar);};
function clienteDaRevisao(){if(reviewCli.id&&reviewCli.id!=='novo'&&clienteById(reviewCli.id))return {cliente:clienteById(reviewCli.id),novo:false};
 if(reviewCli.id!=='novo'){const aberto0=clienteDaTela();
  if(aberto0)return {cliente:aberto0,novo:false,aberto:true};
  } /* 1.10.98: o cliente escolhido antes das faturas manda */
 if(reviewCli.id!=='novo'){for(const r of okRev()){const k=E.docKey(r.f.documento),c=k&&(data.clientes||[]).find(x=>E.docKey(x.documento)===k);
   if(c)return {cliente:c,novo:false};
   }}
 const g=okRev().find(r=>r.ehGeradora)||okRev()[0];
 return {cliente:null,novo:true,nome:reviewCli.nome||g?.f.titular||'Novo cliente',documento:g?.f.documento||''};
 }
/* Colunas da tabela "quem recebe de qual usina": as geradoras desta leitura e as usinas que o cliente já tem. */
function colunasRevisao(){const cols=[],cli=clienteDaRevisao().cliente;
 for(const r of okRev().filter(r=>r.ehGeradora)){const k='uc:'+E.ucKey(r.f.uc);
  if(r.f.uc&&!cols.some(c=>c.k===k))cols.push({k,nome:usinaByUc(r.f.uc)?.nome||r.nome,uc:r.f.uc});
  }
 if(cli)for(const us of E.itensCliente(data,cli.id).usinas){const k=us.uc?'uc:'+E.ucKey(us.uc):'id:'+us.id;
  if(!cols.some(c=>c.k===k))cols.push({k,nome:us.nome,uc:us.uc,usinaId:us.id});
  }return cols;
 }
function linksPadrao(r,cols){const ks=new Set(cols.map(c=>c.k)),f=r.f,out=new Set();
 for(const x of [...f.rateioCadastrado,...(f.scee?.geradoras||[]),...(f.scee?.ucGeradora?[{uc:f.scee.ucGeradora}]:[])]){const k='uc:'+E.ucKey(x.uc);
  if(ks.has(k))out.add(k);
  }
 const un=unidadeByUc(f.uc);
 if(un)for(const id of un.usinas){const us=usinaById(id);
  if(!us)continue;
  const k=us.uc?'uc:'+E.ucKey(us.uc):'id:'+us.id;
  if(ks.has(k))out.add(k);
  }if(!out.size&&cols.length===1)out.add(cols[0].k);
 return [...out];
 }
/* Marcações sugeridas acompanham as colunas (faturas escolhidas em várias vezes) até o usuário mexer na linha. */
function linksDe(r,cols){const sig=cols.map(c=>c.k).join(',');
 if(!r.links||(!r.linksEditado&&r.linksSig!==sig)){r.links=linksPadrao(r,cols);
  r.linksSig=sig;
  }return r.links;
 }
function mostrarLancamento(){requestAnimationFrame(()=>{const el=$('dist-lancar');if(el)el.scrollIntoView({block:'start',behavior:'smooth'});});}
function ligarArquivoFaturas(){const i=$('faturas-file');if(i)i.onchange=e=>{const files=[...e.target.files];e.target.value='';lerFaturas(files);};}
/* 1.10.52 (pedido do usuário): o lançamento fica no topo do Rateio. Lança as faturas e, logo abaixo, confere e altera os dados. */
/* 1.10.98 (pedido do usuário): o cliente vem primeiro. Sem cliente escolhido não se lê fatura nem se cria usina/unidade:
   escolhe um cliente que já existe ou cria um novo com nome (obrigatório). Tudo o que for lançado fica nesse cliente. */
function escolhaClienteHtml(){const ativos=(data.clientes||[]).filter(c=>!c.arquivado).slice().sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'));
 return '<div class="panel dist-lancar dist-escolher-cliente" id="dist-lancar"><header class="launch-heading"><div><h2>Lançar faturas</h2></div><ol class="launch-steps" aria-label="Etapas do lançamento"><li class="atual"><span>1</span> Cliente</li><li><span>2</span> Faturas</li><li><span>3</span> Rateio e relatório</li></ol></header>'+
  '<p>Primeiro escolha <strong>de quem é o rateio</strong>. As faturas, as usinas e as unidades lançadas ficam todas nesse cliente.</p>'+
  (ativos.length?'<div class="settings-grid"><label>Cliente que já existe<select data-escolher-cliente><option value="">Escolha o cliente…</option>'+
    ativos.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.nome)+(c.documento?' · '+esc(c.documento):'')+'</option>').join('')+
    '</select></label></div><p class="hint dist-ou">ou crie um cliente novo:</p>':'')+
  '<div class="settings-grid"><label>Nome do novo cliente<input id="novo-cliente-nome" autocomplete="off" placeholder="Nome ou razão social do cliente"></label><label>CPF/CNPJ (opcional)<input id="novo-cliente-doc" autocomplete="off"></label></div>'+
  '<div class="actions"><button type="button" class="primary" data-action="criar-cliente">Criar cliente e continuar</button></div></div>';}
const nomeChave=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
function criarClienteEscolha(){const nomeEl=$('novo-cliente-nome'),nome=(nomeEl?.value||'').trim(),doc=($('novo-cliente-doc')?.value||'').trim();
 if(!nome){if(window.IGFalta)IGFalta.marcar(nomeEl,'Informe o nome do cliente.');else notify('Informe o nome do cliente.','warn');return;}
 const k=E.docKey(doc),igual=(data.clientes||[]).find(c=>(k&&E.docKey(c.documento)===k)||nomeChave(c.nome)===nomeChave(nome));
 if(igual){escolhendoCliente=false;
  sel.cliente=igual.id;
  if(igual.arquivado){delete igual.arquivado;
   delete igual.arquivadoEm;
   touch();
   }notify('Esse cliente já existe: '+igual.nome+'. Ele foi aberto para você lançar as faturas.','warn');
  render();
  mostrarLancamento();
  return;
  }
 const c=E.cliente(nome,doc);
 data.clientes=data.clientes||[];
 data.clientes.push(c);
 escolhendoCliente=false;
 sel.cliente=c.id;
 location.hash='rateio';
 touch();
 notify('Cliente '+nome+' criado. Agora escolha as faturas dele.');
 render();
 mostrarLancamento();
 }
function htmlLancamento(cli){const temLeitura=review.length>0,ok=okRev();
 if(!cli&&!temLeitura)return escolhaClienteHtml();
 let html='<div class="panel dist-lancar" id="dist-lancar"><header class="launch-heading"><div><h2>Lançar faturas'+
   (cli?' de '+esc(cli.nome):' de um cliente')+'</h2></div><ol class="launch-steps" aria-label="Etapas do lançamento"><li class="'+
   (temLeitura?'feita':'atual')+'"><span>1</span> Escolher faturas</li><li class="'+(temLeitura?'atual':'')+'"><span>2</span> Conferir e completar</li><li><span>3</span> Rateio e relatório</li></ol></header>'+
  (cli&&!temLeitura?'<p class="hint">Faturas novas da geradora e das unidades: o site lê, você confere logo abaixo e o rateio é refeito.</p>':
    '<p>Escolha as faturas da Equatorial de <strong>um cliente</strong>: a da usina geradora e as das unidades que recebem os créditos. Pode escolher em várias vezes (uma pasta por geradora, por exemplo).</p><ul class="dist-precisa"><li>O site lê sozinho: UC, titular, CPF/CNPJ, fases, consumo médio, saldo e o rateio cadastrado.</li><li>Você completa no passo 2: a <strong>geração esperada de cada usina</strong> (kWh/mês, do monitoramento) e quem recebe de qual usina.</li></ul>')+
  (()=>{const alvo=temLeitura?clienteDaRevisao():{cliente:cli};
   return alvo.cliente?baseSelectHtml(alvo.cliente,true):alvo.novo?baseSelectHtml({id:'__novo'},true):'';
   })()+'<div class="actions"><label class="file-button primary">'+(temLeitura?'Adicionar mais faturas (PDF)':
     'Escolher faturas (PDF)')+'<input id="faturas-file" type="file" accept=".pdf" multiple hidden></label></div></div>';
 if(temLeitura){const dc=clienteDaRevisao(),cols=colunasRevisao(),ger=ok.filter(r=>r.ehGeradora),uns=ok.filter(r=>
   !r.ehGeradora),docs=[...new Set(ok.map(r=>E.docKey(r.f.documento)).filter(Boolean))];
  /* a) Cliente */
  html+='<div class="panel"><h2>2a. Cliente</h2>'+(docs.length>1?'<p class="dist-aviso">As faturas têm titulares com CPF/CNPJ diferentes. Confira se são do mesmo cliente: todas vão para o cliente escolhido abaixo.</p>':
    '')+'<div class="settings-grid"><label>Cliente destas faturas<select data-review-cliente><option value="">'+(dc.novo?
    'Novo cliente (pelo titular da fatura)':(dc.aberto?'Cliente aberto: ':'Encontrado pelo CPF/CNPJ: ')+esc(dc.cliente.nome))+
    '</option>'+(data.clientes||[]).map(c=>'<option value="'+esc(c.id)+'" '+(reviewCli.id===c.id?'selected':'')+'>'+
    esc(c.nome)+'</option>').join('')+'<option value="novo" '+(reviewCli.id==='novo'?'selected':'')+'>Criar um cliente novo</option></select></label>'+
   (dc.novo?'<label>Nome do novo cliente<input data-review-cli-nome value="'+esc(dc.nome)+'"></label>':'')+'</div></div>';
  /* b) Faturas lidas */
  const conf=conferencia(),comProblema=review.filter(r=>!r.erro&&conf.de(r).problemas.length).length;
  html+='<div class="panel"><h2>2b. Faturas lidas ('+review.length+')</h2>'+(conf.mes?'<p class="hint">Mês do lançamento: <strong>'+
    esc(E.mesTexto(conf.mes))+'</strong>'+(conf.meses.length>1?' (as faturas são de '+conf.meses.length+' meses diferentes: '+
    esc(conf.meses.map(E.mesTexto).join(', '))+')':'')+'.</p>':'')+(comProblema?'<p class="dist-aviso dist-aviso-erro">'+
    (comProblema===1?'1 fatura precisa':comProblema+' faturas precisam')+' de conferência (em vermelho). Ela'+(comProblema>1?
    's ficam':' fica')+' de fora até você trocar o arquivo ou marcar <strong>Aplicar mesmo assim</strong>.</p>':'')+
    '<div class="table-wrap"><table class="dist-table"><thead><tr><th>Aplicar</th><th>Fatura e o que foi lido</th><th>Tipo</th><th>UC</th><th>Destino</th><th>Avisos</th><th></th></tr></thead><tbody>'+
    review.map((r,i)=>{const rem='<td><button type="button" class="ghost dist-remover-lida" data-action="remover-lida" data-i="'+
    i+'" title="Tira esta fatura da lista (não apaga o arquivo)">Remover</button></td>';
   if(r.erro)return '<tr><td></td><td>'+esc(r.arquivo)+'</td><td colspan="4" class="bad">'+esc(r.erro)+'</td>'+rem+'</tr>';
   const f=r.f,dest=r.ehGeradora?usinaByUc(f.uc):unidadeByUc(f.uc);
   return '<tr'+(r.aplicar&&bloqueada(r,conf)?' class="dist-lida-bloqueada"':conf.de(r).problemas.length?' class="dist-lida-alerta"':
     '')+'><td><input type="checkbox" data-review="'+i+'" '+(r.aplicar?'checked':'')+' aria-label="Aplicar '+esc(r.arquivo)+
     '"></td><td class="material-cell dist-lido"><strong>'+esc(r.arquivo)+'</strong><div class="tiny">'+(r.ehGeradora?
     'Injetada na rede '+kwh(f.geracaoMedida)+' · consumo da rede '+kwh(f.consumoMes):'Média '+kwh(f.consumoMedio)+
     ' · mês '+kwh(f.consumoMes)+' · saldo '+kwh(f.scee?.saldo))+'<br>'+esc(f.fases||'?')+' · leitura '+esc(f.leituraAtual?
     f.leituraAtual.split('-').reverse().join('/'):'?')+' · '+esc(f.referencia||'')+'</div></td><td><select data-review-tipo="'+
     i+'"><option value="unidade" '+(r.ehGeradora?'':'selected')+'>Unidade</option><option value="usina" '+(r.ehGeradora?
     'selected':'')+'>Usina geradora</option></select></td><td><input data-review-uc="'+i+'" value="'+esc(f.uc||'')+
     '" placeholder="Informe a UC"></td><td class="dist-destino">'+(dest?'<span class="tiny">Atualiza</span><strong>'+
     esc(dest.nome)+'</strong>':'<label>'+(r.ehGeradora?'Nova usina':'Nova unidade')+'<input data-review-nome="'+i+
     '" value="'+esc(r.nome)+'" aria-label="Nome da nova '+(r.ehGeradora?'usina':'unidade')+'"></label>')+'</td><td class="tiny">'+
     (cx=>cx.problemas.length?'<div class="dist-lida-problema">'+cx.problemas.map(p=>'<strong>'+esc(p)+'</strong>').join('<br>')+
     (cx.duplicada?'':'<label class="check"><input type="checkbox" data-review-forcar="'+i+'" '+(r.forcar?'checked':
     '')+'> Aplicar mesmo assim</label>')+'</div>':'')(conf.de(r))+esc((f.avisos||[]).join(' '))+'</td>'+rem+'</tr>';
   }).join('')+'</tbody></table></div></div>';
  /* c) Geração de cada usina */
  if(ger.length)html+='<div class="panel"><h2>2c. Geração de cada usina</h2><p class="hint">Informe a geração esperada da UFV (kWh/mês), do monitoramento (APsystems, SolarEdge…). Se não tiver, informe a potência (kWp): o site usa kWp × 115. <strong>Obrigatório</strong>: sem a geração ou a potência o site não aplica as faturas.</p><div class="dist-geracao-rev">'+
    ger.map(r=>{const i=review.indexOf(r),us=usinaByUc(r.f.uc),atual=us?E.energiaUsina(us,E.periodoUsina(data,us)):null;
   return '<fieldset><legend>'+esc(us?.nome||r.nome)+' <span class="tiny">UC '+esc(r.f.uc||'—')+' · '+esc(r.f.gd||
     'GD não lida')+'</span></legend><div class="settings-grid"><label>Geração esperada (kWh/mês)<input inputmode="decimal" data-review-ger="'+
     i+'" value="'+esc(r.geracao??'')+'" placeholder="'+(atual&&atual.disponivel!==null?'hoje: '+E.fmt(atual.bruta,
     0):'ex.: 1.200')+'"></label><label>ou Potência (kWp)<input inputmode="decimal" data-review-kwp="'+i+'" value="'+
     esc(r.kwp??'')+'" placeholder="'+(us&&us.kwp!=null?'hoje: '+val(us.kwp):'ex.: 10,5')+'"></label></div>'+(r.f.injecao3!=null?
     '<p class="tiny">A fatura mostra '+kwh(r.f.injecao3)+'/mês injetados na rede ('+((r.f.meses3||1)>1?'média de '+
     (r.f.meses3)+' meses':'último mês')+') e '+kwh(r.f.consumoRede3)+' de consumo da rede. A fatura não mostra o que a usina produziu: o que ela usa na hora (autoconsumo) é a geração do monitoramento menos a injetada. Consumo total da geradora = autoconsumo + consumo da rede; o site desconta isso sozinho e só o que sobra vai para as unidades.</p>':'')+'</fieldset>';
   }).join('')+'</div></div>';
  /* d) Quem recebe de qual usina */
  if(uns.length&&cols.length){html+='<div class="panel"><h2>2d. Quem recebe de qual usina</h2><p class="hint">Já vem marcado pelo cadastro atual da Equatorial (o que aparece na fatura). Ajuste para o plano novo, se for diferente. <strong>Cada unidade precisa receber de pelo menos uma usina.</strong></p><p class="hint">O consumo de alguma unidade vai mudar e a média da fatura ainda não mostra (ex.: <strong>dois ares-condicionados novos</strong>)? Clique em <strong>+ consumo previsto</strong> embaixo do nome da unidade e some o que vai aumentar. Opcional; dá para mudar depois na própria tabela do rateio.</p><div class="table-wrap"><table class="dist-table dist-matriz"><thead><tr><th>Unidade</th>'+
    cols.map(c=>'<th>'+esc(c.nome)+'<div class="tiny">UC '+esc(c.uc||'—')+'</div></th>').join('')+'</tr></thead><tbody>'+
    uns.map(r=>{const i=review.indexOf(r),ex=unidadeByUc(r.f.uc),aj=r.ajusteEditado?r.ajuste:ex?ex.consumoAjuste:null,
    mot=r.ajusteEditado?r.ajusteMotivo:ex?ex.consumoAjusteMotivo:'';
    linksDe(r,cols);
    return '<tr><td class="material-cell"><strong>'+esc(ex?.nome||r.nome)+'</strong><div class="tiny">UC '+esc(r.f.uc||
      '—')+' · média '+kwh(r.f.consumoMedio)+'</div><details class="dist-aj-inline"'+(E.num(aj)?' open':'')+'><summary>+ consumo previsto</summary><label>Somar ou tirar (kWh/mês)<input type="text" inputmode="decimal" data-review-aj="'+
      i+'" value="'+esc(val(aj))+'" placeholder="ex.: 334 ou -50"></label><label>Motivo<input type="text" data-review-aj-mot="'+
      i+'" value="'+esc(mot||'')+'" maxlength="120" placeholder="ex.: 2 ares novos"></label></details></td>'+cols.map(c=>
      '<td><input type="checkbox" data-review-link="'+i+'|'+esc(c.k)+'" '+(r.links.includes(c.k)?'checked':'')+' aria-label="'+
      esc(r.nome)+' recebe de '+esc(c.nome)+'"></td>').join('')+'</tr>';
    }).join('')+'</tbody></table></div></div>';
   }
  else if(uns.length)html+='<div class="panel"><h2>2d. Quem recebe de qual usina</h2><p class="dist-aviso">Nenhuma usina geradora nesta leitura nem no cliente escolhido. Adicione a fatura da geradora ou escolha o cliente que já tem a usina.</p></div>';
  html+='<div class="panel"><h2>3. Aplicar</h2><div class="actions"><button class="primary" data-action="aplicar-faturas">Aplicar e ver o rateio de '+
    esc(dc.novo?dc.nome:dc.cliente.nome)+'</button><button data-action="limpar-faturas">Descartar leitura</button></div><p class="hint">Ao aplicar, o site já salva na sua conta e abre o rateio do cliente.</p></div>';
  }
 return html;}
/* 1.10.101 (Iogo, 18/12/2026): histórico no padrão do Solar Organization (shared/historico.js). Todo rateio salvo fica
   guardado por cliente, com o relatório, os formulários e os envios da época; o mais recente de cada cliente está em vigor. */
function renderHistorico(){const host=document.querySelector('[data-page=historico]'),cli=clienteAtual(),recente={};
 const cidDe=r=>r.clienteId||r.usinas.map(u=>usinaById(u.usinaId)?.clienteId).find(Boolean)||'';
 for(const r of data.rateios){const k=cidDe(r);if(!k)continue;if(!recente[k]||String(r.savedAt)>String(recente[k].savedAt))recente[k]=r;}
 const itens=data.rateios.map(r=>{const cid=r.clienteId||r.usinas.map(u=>usinaById(u.usinaId)?.clienteId).find(Boolean)||
   '',c=clienteById(cid),nome=c?.nome||r.clienteNome||'Cliente não encontrado',ult=r.envios&&r.envios.length?r.envios[r.envios.length-1]:
   null,ref=r.referencia||r.relatorio?.referencia||null,varias=r.usinas.length>1;
  const acoes=[];
  if(r.relatorio){acoes.push({rotulo:'Relatório do cliente (PDF)',estilo:'primary',attrs:{'data-action':'relatorio-historico','data-rateio':r.id}});
   acoes.push({rotulo:'Enviar e-mails',attrs:{'data-action':'enviar-emails-rateio','data-rateio':r.id}});
   }
  for(const u of r.usinas){acoes.push({rotulo:'Formulário'+(varias?' '+u.nome:'')+' (PDF)',attrs:{'data-action':
    'formulario-historico','data-rateio':r.id,'data-usina':u.usinaId}});
   if(u.pedido&&u.pedido.exclusoes&&u.pedido.exclusoes.length)acoes.push({rotulo:'Pedido de exclusão'+(varias?
     ' '+u.nome:'')+' (PDF)',attrs:{'data-action':'formulario-historico','data-exclusao':'1','data-rateio':r.id,'data-usina':u.usinaId}});
   }
  acoes.push({rotulo:'Excluir',estilo:'danger',attrs:{'data-action':'excluir-rateio','data-rateio':r.id}});
  const linhas=r.usinas.map(u=>'<strong>'+esc(u.nome)+'</strong> (UC '+esc(u.uc||'—')+'): '+u.linhas.map(l=>esc(l.nome)+
    ' '+l.percentual+'%').join(' · ')+(u.reserva?' · geradora '+u.reserva+'%':''));
  linhas.push('Base do consumo: '+esc(r.baseConsumo?E.BASES[r.baseConsumo]:'média da fatura (unidades) e '+(r.periodoGeradora||
    3)+' meses (geradoras)')+(r.modo==='prioritaria'?' · distribuição prioritária':'')+(r.considerarSaldo?' · com saldo, refazer em 3 meses':''));
  if(r.faturasPdf&&r.faturasPdf.length)linhas.push('Faturas originais (PDF): '+r.faturasPdf.map((f,i)=>'<button type="button" class="igh-btn igh-ghost igh-mini" data-action="fatura-original" data-rateio="'+
    esc(r.id)+'" data-fatura="'+i+'">'+esc(f.nome)+' · '+esc(f.referencia||'')+'</button>').join(' '));
  if(r.relatorio&&r.relatorio.resumo)linhas.push('Situação na época: '+(r.relatorio.resumo.deficit>0.5?'faltavam '+
    kwh(r.relatorio.resumo.deficit)+'/mês':'energia suficiente'));
  linhas.push(ult?'<span class="igh-ok">Enviado por e-mail em '+new Date(ult.em).toLocaleDateString('pt-BR')+(ult.para?
    ' para '+esc(ult.para)+(ult.empresa?' e para a empresa':''):' só para a empresa')+(r.envios.length>1?' ('+r.envios.length+
    ' envios)':'')+'</span>':'Ainda não enviado por e-mail.');
  return {id:r.id,clienteId:cid,clienteNome:nome,busca:[c&&c.documento,...r.usinas.map(u=>(u.uc||'')+' '+u.nome),
    ...r.usinas.flatMap(u=>u.linhas.map(l=>l.nome))],referencia:ref||String(r.savedAt||'').slice(0,7),salvoEm:r.savedAt,
   titulo:nome+' — Rateio '+(ref||'de '+new Date(r.savedAt).toLocaleDateString('pt-BR'))+' — '+r.usinas.length+
     (varias?' usinas':' usina')+(cid&&recente[cid]===r?' (em vigor)':''),linhas,acoes};
   });
 IGHistorico.render(host,{id:'dist',itemNome:['rateio','rateios'],cliente:cli?{id:cli.id,nome:cli.nome}:null,itens,
   refRotulo:'Mês do rateio',excluirAcao:'excluir-marcados',buscaPlaceholder:'Nome, CPF/CNPJ, UC ou unidade',
  vazio:'Nenhum rateio salvo ainda. Salve no fim da aba Rateio quando as porcentagens estiverem fechadas.',
  antes:'<div class="dist-hist-topo"><h2>Rateios salvos'+(cli?' de '+esc(cli.nome):'')+'</h2><p class="hint">Cada rateio salvo fica guardado, com o relatório, os formulários e os envios da época. O mais recente de cada cliente é o que está em vigor.</p></div>'});
  }

const usinaByUc=uc=>uc&&data.usinas.find(u=>E.ucKey(u.uc)===E.ucKey(uc)),unidadeByUc=uc=>uc&&data.unidades.find(u=>E.ucKey(u.uc)===E.ucKey(uc));

/* ---------- Faturas ---------- */
let pdfjsMod=null;
async function loadPdfjs(){if(pdfjsMod)return pdfjsMod;
 let last;
 for(const base of ['https://cdn.jsdelivr.net/npm/pdfjs-dist@6.4.299/legacy/build/','https://unpkg.com/pdfjs-dist@6.4.299/legacy/build/']){
   try{const m=await timeout(import(base+'pdf.mjs'));
   m.GlobalWorkerOptions.workerSrc=base+'pdf.worker.mjs';
   return pdfjsMod=m;
   }catch(e){last=e;
   }}throw Error('Leitor de PDF indisponível: '+(last?.message||''));
 }
async function pdfText(file){const pdfjs=await loadPdfjs();
 const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableScripting:false,useSystemFonts:true});
 try{const pdf=await timeout(task.promise);
  if(pdf.numPages>10)throw Error('Fatura com mais de 10 páginas.');
  const parts=[];
  for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n),content=await page.getTextContent();
   parts.push(E.linesFromItems(content.items));
   }return parts.join('\n');
  }finally{await task.destroy();
  }}
/* Faturas escolhidas em mais de uma vez (ex.: pasta da geradora 1, depois da geradora 2) somam na mesma lista.
   A mesma fatura de novo (mesma UC e mesmo mês, ou mesmo arquivo) não entra duas vezes. "Limpar lista" recomeça. */
async function lerFaturas(files){if(!files.length)return;let novas=0,repetidas=0;const chave=f=>f&&f.uc&&f.referencia?E.ucKey(f.uc)+'|'+f.referencia:null;
 for(const [i,file] of files.entries()){notify('Lendo '+file.name+' ('+(i+1)+' de '+files.length+')…','warn');
  try{if(file.size>15*1024*1024)throw Error('Arquivo acima de 15 MB.');
   const f=E.parseInvoice(await pdfText(file));
   if(!f.uc&&!f.referencia)throw Error('Não parece uma fatura da Equatorial com texto. Confira o arquivo.');
  const k=chave(f);if(review.some(r=>(k&&chave(r.f)===k)||(r.arquivo===file.name&&r.tamanho===file.size))){repetidas++;continue;}
  review.push({arquivo:file.name,tamanho:file.size,file,f,ehGeradora:f.ehGeradora,aplicar:true,nome:(n=>/^\d*$/.test(n)?
    (f.ehGeradora?'Usina':'Unidade')+(f.uc?' UC '+f.uc:''):n)(file.name.replace(/\.pdf$/i,'').replace(/^\d{4}\s+\d{2}\s+/,'').trim())});
  novas++;
  }catch(e){review.push({arquivo:file.name,tamanho:file.size,erro:e.message});
  }}
 let desmarcadas=0;
 if(novas){const conf=conferencia();
  /* revisão R3: confere a lista toda, porque um lote novo pode mudar o mês do lançamento */for(const r of review)if(!r.erro&&
    r.aplicar&&!r.forcar&&conf.de(r).problemas.length){r.aplicar=false;
   desmarcadas++;
   }}
 const total=review.filter(r=>!r.erro).length;
 notify((desmarcadas?(desmarcadas===1?'1 fatura ficou desmarcada':desmarcadas+' faturas ficaram desmarcadas')+
   ' (mês diferente ou leitura incompleta): confira em vermelho. ':'')+(novas===1?'1 fatura nova lida':novas+' faturas novas lidas')+
   (repetidas?', '+(repetidas===1?'1 repetida ignorada':repetidas+' repetidas ignoradas'):'')+'. '+total+' na lista: confira abaixo e aplique, ou escolha mais faturas.');
 render();
 if(novas)$('dist-lancar')?.nextElementSibling?.scrollIntoView({block:'start'});
 }
/* 1.10.102: guarda o PDF original de cada fatura aplicada na pasta comum da conta (3 anos). Roda depois do lançamento e nunca o impede. */
/* Revisão R2: envia primeiro; só marca o ponteiro depois que o salvamento em andamento terminar (senão ele zeraria a alteração), e só se a fatura do item ainda for a mesma. */
let envioOriginais=null;
async function guardarOriginais(lista){if(!window.IGFaturasEquatorial||!user||!db)return;const u0=user,falhas=[],guardados=[];
 for(const r of lista){if(!r.file||!r.f)continue;
  const res=await IGFaturasEquatorial.guardar(db,u0.id,{uc:r.f.uc,referencia:r.f.referencia,arquivo:r.file});
  if(user!==u0)return;
  if(res.ok)guardados.push([r,res]);else falhas.push(r.arquivo);}
 for(let i=0;i<120&&busy;i++)await new Promise(ok=>setTimeout(ok,250));if(user!==u0)return;
 let mudou=false;for(const [r,res] of guardados){const item=r.ehGeradora?usinaByUc(r.f.uc):unidadeByUc(r.f.uc);const refItem=item?.fatura?.referencia;
  if(item&&(!refItem||refItem===r.f.referencia)){item.faturaPdf={uc:r.f.uc,referencia:r.f.referencia,balde:res.balde,caminho:res.caminho};mudou=true;}}
 if(mudou)touch();
 if(falhas.length)notify('As faturas foram aplicadas, mas '+(falhas.length===1?'o PDF original de '+falhas[0]+
   ' não foi guardado':falhas.length+' PDFs originais não foram guardados')+' (sem conexão ou sem espaço). O rateio não muda por isso.','warn');
 }
/* PDFs originais das faturas do cliente (usinas primeiro), copiados para o rateio salvo. */
function faturasDoCliente(cl){const it=E.itensCliente(data,cl.id),out=[];
 for(const x of [...it.usinas,...it.unidades])if(x.faturaPdf&&!x.foraDoRateio)out.push(Object.assign({nome:x.nome},x.faturaPdf));
 return out;
 } /* revisão M3 */
function aplicarFaturas(){const marcadas=okRev();if(!marcadas.length){notify('Marque ao menos uma fatura.','warn');return;}
 /* Não aplica com passo faltando: destaca o que falta (nome do cliente novo, geração de cada usina, ligação de cada unidade). */
 const faltas=[],dc0=clienteDaRevisao(),cols0=colunasRevisao(),conf0=conferencia();
 for(const r of marcadas)if(bloqueada(r,conf0))faltas.push(['[data-review="'+review.indexOf(r)+'"]',r.arquivo+
   ': '+conf0.de(r).problemas.join(' ')+(conf0.de(r).duplicada?'':' Troque o arquivo, desmarque ou marque "Aplicar mesmo assim".')]);
 if(dc0.novo&&!String(dc0.nome||'').trim())faltas.push(['[data-review-cli-nome]','Informe o nome do novo cliente.']);
 if(dc0.cliente?!E.baseCliente(data,dc0.cliente.id):!reviewCli.baseConsumo)faltas.push(['[data-cli-base]','Escolha a base do consumo do rateio (mês da fatura ou média de meses).']);
 for(const r of marcadas.filter(r=>r.ehGeradora)){const i=review.indexOf(r),us=usinaByUc(r.f.uc),tem=E.num(r.geracao)!==null||
   E.num(r.kwp)!==null||(us&&E.energiaUsina(us,E.periodoUsina(data,us)).disponivel!==null);
  if(!tem)faltas.push(['[data-review-ger="'+i+'"]','Informe a geração esperada (kWh/mês) ou a potência (kWp) desta usina.']);
  }
 if(cols0.length){for(const r of marcadas.filter(r=>!r.ehGeradora))if(!linksDe(r,cols0).length)faltas.push([document.querySelector('[data-review-link^="'+
   review.indexOf(r)+'|"]')?.closest('tr')?.querySelector('td'),'Marque de qual usina esta unidade recebe.']);
  }
 else if(marcadas.some(r=>!r.ehGeradora))faltas.push(['.file-button','Adicione a fatura da usina geradora deste cliente, ou escolha em 2a o cliente que já tem a usina.']);
 if(faltas.length){notify('Falta '+(faltas.length>1?faltas.length+' itens':'1 item')+' antes de aplicar: '+faltas[0][1],'warn');
  if(window.IGFalta)IGFalta.marcarTodos(faltas.filter(x=>x[0]));
  return;
  }
 const dc=clienteDaRevisao(),cols=colunasRevisao();
 let cli=dc.cliente;
 if(!cli){cli=E.cliente(dc.nome,dc.documento);
  if(reviewCli.baseConsumo)cli.baseConsumo=reviewCli.baseConsumo;
  data.clientes=data.clientes||[];
  data.clientes.push(cli);
  }
 const porColuna={};
 /* Revisão R2: a fatura nova substitui o PDF guardado do mês anterior; o ponteiro volta quando o PDF novo estiver guardado. */
 for(const r of marcadas){const it=r.ehGeradora?usinaByUc(r.f.uc):unidadeByUc(r.f.uc);if(it)delete it.faturaPdf;}
 for(const r of marcadas.filter(r=>r.ehGeradora)){const f=r.f;
  let us=usinaByUc(f.uc);
  if(!us){us=E.usina(r.nome||'Usina');
   data.usinas.push(us);
   }const refAntes=us.fatura?.referencia||null;
  Object.assign(us,{clienteId:cli.id,uc:f.uc||us.uc,titular:f.titular||us.titular,documento:f.documento||us.documento,
    leituraAtual:f.leituraAtual||us.leituraAtual,consumoGeradora:f.consumoRede3??f.consumoMes??us.consumoGeradora,
    injecao3:f.injecao3??us.injecao3??null,consumoRede3:f.consumoRede3??us.consumoRede3??null,meses3:f.meses3??us.meses3??
    null,minimoGeradora:f.minimo??us.minimoGeradora,mediaInjecao13:f.mediaInjecaoImpressa??us.mediaInjecao13??null,
    mediaRede13:f.mediaConsumoImpressa??us.mediaRede13??null,historicoGeradora:Array.isArray(f.historicoGeradora)?
    f.historicoGeradora.slice(0,13):f.geracaoMedida!=null&&f.consumoMes!=null?[{consumo:f.consumoMes,injecao:f.geracaoMedida}]:
    (us.historicoGeradora??null),classe:f.classe||us.classe||'',endereco:f.endereco||us.endereco||'',bairro:f.bairro||
    us.bairro||'',cep:f.cep||us.cep||'',cidade:f.cidade||us.cidade||'',uf:f.uf||us.uf||'',gd:f.gd||us.gd||'',saldo:
    f.scee?.saldo??us.saldo,injecaoFatura:f.geracaoMedida??us.injecaoFatura,rateioCadastrado:f.rateioCadastrado,fatura:
    {arquivo:r.arquivo,referencia:f.referencia,lidaEm:new Date().toISOString(),geracaoMedida:f.geracaoMedida,rateioCadastrado:f.rateioCadastrado}});
  /* Geração informada no passo 2c: vira o mês mais recente e empurra os antigos (mesmo mês relançado só troca o mais recente); potência só se informada. */
  const g=E.num(r.geracao),k=E.num(r.kwp);
  if(g!==null){us.geracaoMeses=E.empurrarGeracao(Array.isArray(us.geracaoMeses)?us.geracaoMeses:[us.geracaoReal??null],g,!!refAntes&&refAntes===f.referencia);
   us.fonteGeracao='media3';
   }if(k!==null)us.kwp=k;
  porColuna['uc:'+E.ucKey(us.uc)]=us.id;}
 for(const c of cols)if(c.usinaId)porColuna[c.k]=c.usinaId;
 for(const r of marcadas.filter(r=>!r.ehGeradora)){const f=r.f;let un=unidadeByUc(f.uc);if(!un){un=E.unidade(r.nome||'Unidade');data.unidades.push(un);}
  Object.assign(un,{clienteId:cli.id,uc:f.uc||un.uc,titular:f.titular||un.titular,documento:f.documento||un.documento,
    fases:f.fases||un.fases,minimo:f.minimo??un.minimo,consumoMedio:f.consumoMedio??un.consumoMedio,consumoMes:f.consumoMes??
    un.consumoMes,historicoConsumo:Array.isArray(f.historico)&&f.historico.length?f.historico.map(h=>h.consumo):(un.historicoConsumo??
    null),saldo:f.scee?.saldo??un.saldo,saldoExpira30:f.scee?.saldoExpira30??null,saldoExpira60:f.scee?.saldoExpira60??
    null,naoCompensado:f.naoCompensado??un.naoCompensado,leituraAtual:f.leituraAtual||un.leituraAtual,valorFatura:
    f.valorFatura??un.valorFatura,fatura:{arquivo:r.arquivo,referencia:f.referencia,lidaEm:new Date().toISOString(),
    rateioCadastrado:f.rateioCadastrado,scee:f.scee}});
  /* Ligações do passo 2d: valem para as usinas da tabela; ligações com usinas fora dela ficam como estavam. */
  const links=linksDe(r,cols),daTabela=new Set(Object.values(porColuna));
  un.usinas=un.usinas.filter(id=>!daTabela.has(id));
  for(const k of links){const id=porColuna[k];
   if(id&&!un.usinas.includes(id))un.usinas.push(id);
   }
  /* Consumo previsto do passo 2d: só muda o ajuste se o usuário mexeu no campo; senão o ajuste antigo continua. */
  if(r.ajusteEditado){un.consumoAjuste=E.num(r.ajuste)||null;un.consumoAjusteMotivo=un.consumoAjuste?(r.ajusteMotivo||''):'';}
  for(const g of f.gdUsinas||[]){const us=usinaByUc(g.uc);if(us&&g.gd&&!us.gd)us.gd=g.gd;}}
 /* Aplicar já salva na conta: um passo a menos e nada se perde se a pessoa fechar a aba. Se a gravação falhar, fica o rascunho deste navegador e o aviso de erro. */
 const n=marcadas.length,msg=(n===1?'1 fatura aplicada':n+' faturas aplicadas')+' em '+cli.nome;
 review=[];
 reviewCli={id:'',nome:''};
 sel.cliente=cli.id;
 editarAberto=true;
 touch();
 location.hash='rateio';
 render();
 /* No celular a lateral fica em cima: vai direto ao título do rateio. */$('dist-title').scrollIntoView({block:'start'});
 notify(msg+'. Salvando na conta…','warn');
 const lista=marcadas.slice();
 envioOriginais=guardarOriginais(lista);
 save().then(()=>{if(!dirty)notify(msg+' e salvas na conta. Confira abaixo o que falta para fechar o rateio.');
  });
 }

/* ---------- Formulário PDF ---------- */
/* Formulário de Solicitação de Rateio - GD, no modelo da aba RATEIO da planilha. É a etapa final: abre na própria
   página (janela com a prévia) para conferir, e dali baixar, abrir em outra aba ou imprimir pelo leitor de PDF. */
const carregarJspdf=()=>lib('gerador PDF',['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'],()=>!!window.jspdf);
const nomeArquivo=s=>String(s||'').replace(/[\\/:*?"<>|]/g,'').trim();
/* Só o formulário da Equatorial de uma usina (o relatório do cliente já leva todos no fim). */
async function formulario(us,linhas,reserva,quando,tipos){await carregarJspdf();
 const doc=new jspdf.jsPDF({unit:'mm',format:'a4'}),dt=new Date(quando||Date.now()),exc=!!(tipos&&tipos.exclusao);
 IGDistributionReport.formulario(doc,us,linhas,reserva,quando,tipos);
 const name=(exc?'Exclusão ':'Rateio ')+(nomeArquivo(us.nome)||'usina')+' '+dt.toISOString().slice(0,10)+'.pdf',blob=doc.output('blob');
 previaFormulario(URL.createObjectURL(blob),name,blob,exc?'Pedido de exclusão':'Formulário de rateio');
 }
/* Modelo do relatório do cliente: tudo pronto para desenhar (e guardar no histórico sem recalcular depois). */
function modeloRelatorio(cli){const c=calc(),r=E.resumoCliente(data,c,cli.id),agora=new Date().toISOString();
 const usinas=r.porUsina.filter(u=>Object.keys(u.final).length&&u.energia.disponivel!==null).map(u=>{const us=usinaById(u.usinaId);
  return {usinaId:us.id,nome:us.nome,uc:us.uc,bruta:u.energia.bruta,liquida:u.energia.liquida,consumoGeradora:
    u.energia.consumoGeradora,faltaGeradora:u.energia.faltaGeradora,alinhado:u.energia.alinhado||null,reserva:u.energia.reserva,
   gd:us.gd||'',geracaoTxt:kwh(u.energia.bruta)+'/mês ('+(u.energia.origem==='real'?fonteTxt(u.energia,us):'estimada: '+
     val(us.kwp)+' kWp × '+val(us.fator))+')',
   linhas:Object.keys(u.final).map(id=>{const un=unidadeById(id),pu=c.unidades.find(x=>x.id===id),atual=(un.fatura?.rateioCadastrado||
     []).find(x=>E.ucKey(x.uc)===E.ucKey(us.uc));
    return {nome:un.nome,uc:un.uc,consumo:E.consumoConsiderado(un,data),consumoFatura:consumoBase(un),consumoBaseRotulo:
      E.baseDe(data,un)?'base':'fatura',ajuste:E.ajusteConsumo(un)||null,ajusteMotivo:un.consumoAjusteMotivo||'',compensar:
      E.necessidade(un,data),compensarTxt:formulaCompensar(un),atual:atual?atual.percentual:null,final:u.final[id],credito:
      u.energia.liquida*u.final[id]/100,saldo:E.num(un.saldo),saldoDepois:pu.projetado,mesesTxt:pu.meses>=0.1?'saldo dura ~'+mesesTxt(pu.meses):''};
    }),
   exclusoes:(E.pedidoEquatorial(data,c,us.id)?.exclusoes||[]).map(x=>({nome:x.nome,uc:x.uc,percentual:x.percentual}))};});
 const sis=r.sistemas.filter(s=>s.deficit>0.5),amp=sis.length?E.ampliacaoTexto(sis.reduce((a,s)=>a+s.deficit/s.fator,0)):'';
 const ajustes=r.unidades.filter(un=>E.ajusteConsumo(un)).map(un=>un.nome+': consumo ajustado em '+(E.ajusteConsumo(un)>0?
   '+':'−')+E.fmt(Math.abs(E.ajusteConsumo(un)),0)+' kWh/mês sobre '+(E.baseDe(data,un)?E.BASES[E.baseDe(data,un)]:
   'a média da fatura')+' ('+(E.baseDe(data,un)?'base ':'fatura ')+E.fmt(consumoBase(un),0)+' kWh, considerado '+
   E.fmt(E.consumoConsiderado(un,data),0)+' kWh)'+(un.consumoAjusteMotivo?': '+un.consumoAjusteMotivo:'')+'.');
 /* Pontos de atenção enxutos (relatório em 1 folha): os avisos repetidos por unidade viram uma linha por tipo, com as unidades listadas. */
 const avs=r.alertas.filter(a=>a.tipo==='aviso'&&!a.sistema),nomeUn=id=>unidadeById(id)?.nome||'',faltaUn=[],ncUn=[],avisos=[];
 for(const a of avs){if(a.unidadeId&&/: faltam cerca de /.test(a.texto)){const pu=c.unidades.find(x=>x.id===a.unidadeId);
   faltaUn.push(nomeUn(a.unidadeId)+' (faltam ~'+E.fmt(pu&&pu.projetado<0?-pu.projetado:0,0)+' kWh/mês)');
   continue;
   }
  if(a.unidadeId&&a.ampliacao){ncUn.push(nomeUn(a.unidadeId)+' ('+E.fmt(a.ampliacao.kwh,0)+' kWh, '+E.ampliacaoTexto(a.ampliacao.kwp)+')');
   continue;
   }avisos.push(a.texto);
  }
 if(faltaUn.length)avisos.unshift('A geração não cobre todo o consumo, mesmo usando o saldo: '+faltaUn.join('; ')+'.');
 if(ncUn.length)avisos.splice(faltaUn.length?1:0,0,'Na última fatura o não compensado passou do mínimo (faltou crédito; dá para cobrir com mais geração ou uma porcentagem maior): '+ncUn.join('; ')+'.');
 return {titulo:'Relatório de rateio de créditos',data:agora,referencia:mesDoRateio(cli),baseConsumo:E.baseCliente(data,
   cli.id),cliente:{nome:cli.nome,documento:cli.documento,email:cli.email,telefone:cli.telefone},unidades:E.noRateio(r.unidades).length,
  metodo:'Base do consumo: '+baseTxt(cli)+'. '+(E.modo(data)==='prioritaria'?'Distribuição prioritária: unidades marcadas recebem primeiro.':
    'A energia é dividida na proporção do consumo de cada unidade, sem o mínimo de 30/50/100 kWh que a Equatorial cobra de qualquer jeito.')+
    (E.usaSaldo(data)?' Unidades com saldo para mais de 3 meses ficam com 1%.':''),
  resumo:{geracao:usinas.reduce((t,u)=>t+(u.bruta||0),0),energia:r.energia,compensar:r.compensar,deficit:r.deficit,
    ok:r.ok,ampliacao:amp},usinas,avisos:[...ajustes,...new Set(avisos)]};
  }
async function relatorio(model,empresa){await carregarJspdf();const doc=await IGDistributionReport.relatorio(model,empresa);
 const name='Relatório de rateio '+(nomeArquivo(model.cliente.nome)||'cliente')+' '+model.data.slice(0,10)+'.pdf',blob=doc.output('blob');
 previaFormulario(URL.createObjectURL(blob),name,blob,'Relatório do cliente');
 if(doc.__paginas>1)notify('Este relatório tem muitas usinas ou unidades e não coube em uma folha nem no formato mais compacto: saiu com '+doc.__paginas+' folhas.','warn');
 }
function previaFormulario(url,name,blob,titulo='Formulário de rateio'){let d=document.getElementById('dist-form-preview');
 if(!d){d=document.createElement('dialog');
  d.id='dist-form-preview';
  d.className='ig-settings dist-preview';
  d.setAttribute('aria-labelledby','dist-form-preview-title');
  document.body.append(d);
  d.addEventListener('close',()=>{const u=d.dataset.url;
   d.innerHTML='';
   if(u)setTimeout(()=>URL.revokeObjectURL(u),1000);
   });
  d.addEventListener('click',e=>{if(e.target.closest('.ig-settings-close'))d.close();
   });
  }
 d.dataset.url=url;
 d.innerHTML='<button type="button" class="ig-settings-close" aria-label="Fechar a prévia">×</button><h2 class="cfg-modal-title" id="dist-form-preview-title">'+
   esc(titulo)+'</h2><p class="hint">Confira antes de enviar ao cliente ou à distribuidora. Para imprimir, use o botão de impressão do leitor de PDF ou baixe o arquivo.</p><div class="dist-preview-pages" aria-label="Prévia do PDF"><p class="hint">Montando a prévia…</p></div><div class="cfg-actions"><a class="ig-settings-button" href="'+
   url+'" download="'+esc(name)+'">Baixar PDF</a><a class="ig-settings-button" href="'+url+'" target="_blank" rel="noopener">Abrir em outra aba</a></div>';
 if(!d.open)d.showModal();notify(titulo+' pronto: '+name+'. Confira na prévia.');
 /* A prévia é desenhada com o mesmo leitor de PDF das faturas, para aparecer em qualquer navegador (inclusive celular). */
 (async()=>{const box=d.querySelector('.dist-preview-pages');
  try{const pdfjs=await loadPdfjs(),task=pdfjs.getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false,enableScripting:false});
   try{const pdf=await timeout(task.promise);
    const canvases=[];
    for(let n=1;n<=Math.min(pdf.numPages,12);n++){const page=await pdf.getPage(n),vp=page.getViewport({scale:2}),c=document.createElement('canvas');
     c.width=vp.width;
     c.height=vp.height;
     await page.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;
     canvases.push(c);
     }if(d.dataset.url!==url)return;
    box.replaceChildren(...canvases);
    }finally{await task.destroy();
    }}
  catch(e){if(d.dataset.url!==url)return;box.innerHTML='<iframe title="Prévia do formulário de rateio" src="'+url+'"></iframe>';}})();}
const FORM_DADOS=['classe','endereco','bairro','cep','cidade','uf','email','telefone','celular','tipoSolicitacao','compensacao'];
/* ---------- Envio por e-mail (1.10.69, pedido do usuário) ----------
   "Enviar e-mails" num rateio salvo manda dois e-mails pela função "enviar-fatura" do Supabase:
   - cliente: só o relatório do cliente (PDF);
   - empresa (e-mail atual em Empresas): o relatório e os formulários da Equatorial (um por usina, mais o de exclusão).
   O e-mail do cliente é o do próprio cliente do Distribution (cadastro separado do Organization). */
async function pdfFormulario(us,linhas,reserva,quando,tipos){await carregarJspdf();
 const doc=new jspdf.jsPDF({unit:'mm',format:'a4'}),dt=new Date(quando||Date.now()),exc=!!(tipos&&tipos.exclusao);
 IGDistributionReport.formulario(doc,us,linhas,reserva,quando,tipos);
 return {blob:doc.output('blob'),name:(exc?'Exclusão ':'Rateio ')+(nomeArquivo(us.nome)||'usina')+' '+dt.toISOString().slice(0,10)+'.pdf'};}
const emailOk=v=>/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(String(v||'').trim());
function empresaDoRateio(r){const atual=r.empresa&&r.empresa.id&&empresas?empresas.get(r.empresa.id):null;
 return atual?Object.assign({},atual):r.empresa?Object.assign({},r.empresa,{logoBase64:null}):empresaRelatorio();}
function emailEmpresaRateio(r){const e=empresaDoRateio(r)||{},v=String(e.email||'').trim().toLowerCase();return emailOk(v)?v:'';}
let envioRateio=null,enviandoRateio=false;
function abrirEnvioRateio(id){const r=data.rateios.find(x=>x.id===id);
 if(!r||!r.relatorio)return;
 const cli=clienteById(r.clienteId),emailCli=String((cli&&cli.email)||r.relatorio.cliente?.email||'').trim(),emailEmp=emailEmpresaRateio(r);
 const forms=[];
 for(const u of r.usinas){forms.push('Formulário de rateio: '+u.nome);
  if(u.pedido&&u.pedido.exclusoes&&u.pedido.exclusoes.length)forms.push('Pedido de exclusão: '+u.nome);
  }
 const nomeEmp=(empresaDoRateio(r)||{}).nomeEmpresa||'IG Solar',quando=new Date(r.savedAt).toLocaleDateString('pt-BR');
 const msg='Olá, '+(r.clienteNome||'')+'!\n\nSegue em anexo o relatório do rateio de créditos das suas usinas ('+
   quando+').\n\nQualquer dúvida, é só responder este e-mail.\n\n'+nomeEmp;
 envioRateio={id:r.id,empresa:emailEmp};
 let d=document.getElementById('dist-envio');
 if(!d){d=document.createElement('dialog');
  d.id='dist-envio';
  d.className='ig-settings dist-preview';
  d.setAttribute('aria-labelledby','dist-envio-title');
  document.body.append(d);
  d.addEventListener('click',e=>{if(e.target.closest('.ig-settings-close')||e.target.closest('[data-envio-cancelar]'))d.close();
   });
  }
 d.innerHTML='<button type="button" class="ig-settings-close" aria-label="Fechar">×</button><h2 class="cfg-modal-title" id="dist-envio-title">Enviar e-mails</h2>'+
  '<p class="hint">Saem dois e-mails: um para o cliente e outro para a empresa. Se o cliente não tiver e-mail, deixe o campo em branco: tudo vai só para a empresa.</p>'+
  '<h3>1. E-mail para o cliente (opcional)</h3><div class="settings-grid">'+
  '<label>Para<input type="email" id="env-r-para" value="'+esc(emailCli)+'" placeholder="cliente@exemplo.com (em branco: só a empresa recebe)" autocomplete="off"></label>'+
  '<label>Assunto<input type="text" id="env-r-assunto" maxlength="150" value="'+esc('Relatório de rateio de créditos — '+nomeEmp)+'"></label></div>'+
  (cli&&!cli.email?'<label class="checkbox-field"><input type="checkbox" id="env-r-salvar" checked> Salvar este e-mail no cadastro do cliente (Distribution)</label><span class="hint">Desmarque para um envio de teste (por exemplo, para o seu próprio e-mail).</span>':'')+
  '<label>Mensagem<textarea id="env-r-msg" rows="6" maxlength="3000">'+esc(msg)+'</textarea></label>'+
  '<p class="hint">Anexo: relatório do cliente (PDF).</p>'+
  '<h3>2. E-mail para a empresa</h3>'+(emailEmp?'<label class="checkbox-field"><input type="checkbox" id="env-r-empresa" checked> Enviar para a empresa ('+
    esc(emailEmp)+')</label><p class="hint">Anexos: relatório do cliente e '+forms.length+' formulário(s) da Equatorial: '+
    esc(forms.join('; '))+'.</p>':'<p class="hint">A empresa não tem e-mail no cadastro, então só sai o e-mail do cliente. Cadastre o e-mail em Empresas.</p>')+
  '<p class="hint" id="env-r-status" role="status"></p><div class="cfg-actions"><button type="button" class="ig-settings-button" data-envio-cancelar>Cancelar</button><button type="button" class="ig-settings-button primary" data-action="confirmar-envio-rateio">Enviar e-mails</button></div>';
 if(!d.open)d.showModal();const f=document.getElementById(emailCli?'env-r-assunto':'env-r-para');if(f)f.focus();}
async function anexoPdf(blob,nome){const b64=await new Promise((ok,no)=>{const r=new FileReader();
  r.onload=()=>ok(String(r.result).split(',')[1]||'');
  r.onerror=()=>no(Error('Não foi possível preparar o PDF.'));
  r.readAsDataURL(blob);
  });
 return {nomeArquivo:nome,pdfBase64:b64};
 }
async function chamarEnvioEmail(corpo){const resp=await db.functions.invoke('enviar-fatura',{body:corpo});
 if(resp.error){let det='';
  try{const c=resp.error.context&&await resp.error.context.json();
   det=c&&c.erro||'';
   }catch(e){}const st=resp.error.context&&resp.error.context.status;
  if(st===404||/not found|Failed to send a request/i.test(resp.error.message||''))throw Error('O envio por e-mail ainda não está configurado no Supabase (falta publicar a função "enviar-fatura").');
  throw Error(det||resp.error.message||'Não foi possível enviar.');
  }
 return (resp.data&&resp.data.id)||null;}
async function confirmarEnvioRateio(){if(enviandoRateio||!envioRateio)return;const r=data.rateios.find(x=>x.id===envioRateio.id);if(!r)return;
 const st=document.getElementById('env-r-status'),bt=document.querySelector('[data-action="confirmar-envio-rateio"]'),
   para=String(document.getElementById('env-r-para').value||'').trim().toLowerCase(),assunto=String(document.getElementById('env-r-assunto').value||
   '').trim(),msg=document.getElementById('env-r-msg').value||'';
 const empEl=document.getElementById('env-r-empresa'),paraEmp=envioRateio.empresa&&(!empEl||empEl.checked)?envioRateio.empresa:'';
 /* 1.10.72 (pedido do usuário): cliente sem e-mail → o relatório e os formulários vão só para a empresa. */
 if(para&&!emailOk(para)){st.textContent='Confira o e-mail do cliente (ou deixe em branco para enviar só para a empresa).';
  document.getElementById('env-r-para').focus();
  return;
  }
 if(!para&&!paraEmp){st.textContent=envioRateio.empresa?'Informe o e-mail do cliente ou marque o envio para a empresa.':
   'Informe o e-mail do cliente. A empresa não tem e-mail cadastrado.';
  document.getElementById('env-r-para').focus();
  return;
  }
 if(para&&!assunto){st.textContent='Informe o assunto.';return;}
 if(paraEmp){const totalEmp=1+r.usinas.reduce((n,u)=>n+1+(u.pedido&&u.pedido.exclusoes&&u.pedido.exclusoes.length?1:0),0);
  if(totalEmp>12){st.textContent='O e-mail da empresa teria '+totalEmp+' PDFs e o limite é 12. Desmarque o e-mail da empresa e baixe os formulários pelo histórico.';
   return;
   }}
 enviandoRateio=true;bt.disabled=true;bt.textContent='Enviando…';st.textContent='Gerando os PDFs…';let clienteOk=false;
 try{await carregarJspdf();
  const emp=empresaDoRateio(r),docRel=await IGDistributionReport.relatorio(r.relatorio,emp),nomeRel='Relatório de rateio '+
    (nomeArquivo(r.relatorio.cliente.nome)||'cliente')+' '+r.relatorio.data.slice(0,10)+'.pdf';
  const relatorioAnexo=await anexoPdf(docRel.output('blob'),nomeRel);let anexosEmp=null;
  if(paraEmp){anexosEmp=[relatorioAnexo];const atual=u=>usinaById(u.usinaId)||{};
   for(const u of r.usinas){const dados={};for(const k of FORM_DADOS)dados[k]=u[k]!==undefined?u[k]:atual(u)[k];const us=Object.assign({},u,dados);
    const f=await pdfFormulario(us,u.linhas,u.reserva,r.savedAt,u.pedido?{inclusao:u.pedido.inclusao,alteracao:u.pedido.alteracao}:undefined);
    anexosEmp.push(await anexoPdf(f.blob,f.name));
    if(u.pedido&&u.pedido.exclusoes&&u.pedido.exclusoes.length){const x=await pdfFormulario(us,u.pedido.exclusoes,0,r.savedAt,{exclusao:true});
     anexosEmp.push(await anexoPdf(x.blob,x.name));
     }}}
  const registro={para,em:new Date().toISOString()};let aviso='';
  if(para){st.textContent='Enviando para '+para+'…';
   registro.id=await chamarEnvioEmail({para,assunto,mensagem:msg,anexos:[relatorioAnexo]});
   clienteOk=true;
   }else registro.soEmpresa=true;
  if(paraEmp){st.textContent='Enviando para a empresa ('+paraEmp+')…';
   const msgEmp='Rateio de '+(r.clienteNome||'cliente')+' salvo em '+new Date(r.savedAt).toLocaleString('pt-BR')+
     (para?'. O relatório foi enviado para '+para+' em '+new Date().toLocaleString('pt-BR')+'.':'. O cliente não tem e-mail cadastrado: o relatório NÃO foi enviado a ele por e-mail. Entregue por outro meio.')+
     '\n\nEm anexo: o relatório do cliente e os formulários da Equatorial para protocolar.\n\nIG Base';
   try{registro.idEmpresa=await chamarEnvioEmail({para:paraEmp,assunto:'Rateio — '+(r.clienteNome||'cliente')+
     (para?'':' (cliente sem e-mail)')+' (relatório e formulários da Equatorial)',mensagem:msgEmp,anexos:anexosEmp});
    registro.empresa=paraEmp;
    if(!para)clienteOk=true;
    }catch(e){if(!para)throw e;
    aviso=e.message||'erro';
    }}
  r.envios=(r.envios||[]).concat([registro]);
  const cli=clienteById(r.clienteId),salvar=document.getElementById('env-r-salvar');
  if(para&&cli&&!cli.email&&salvar&&salvar.checked)cli.email=para;
  touch();
  await save();
  if(aviso){envioRateio=null;
   bt.textContent='Enviado ao cliente';
   st.textContent='O cliente recebeu. O e-mail da empresa falhou: '+aviso;
   notify('Relatório enviado ao cliente; o e-mail da empresa falhou.','warn');
   render();
   return;
   }
  envioRateio=null;
  document.getElementById('dist-envio').close();
  notify(para?'Enviado para '+para+(registro.empresa?' e para a empresa ('+registro.empresa+')':'')+'.':'Cliente sem e-mail: enviado só para a empresa ('+registro.empresa+').');
  render();
 }catch(e){if(clienteOk){envioRateio=null;
  bt.textContent=para?'Enviado ao cliente':'Enviado à empresa';
  }st.textContent=(clienteOk?(para?'O cliente recebeu':'A empresa recebeu')+', mas houve um erro depois: ':'')+(e.message||'Não foi possível enviar.');
 }
 finally{enviandoRateio=false;if(envioRateio&&document.body.contains(bt)){bt.disabled=false;bt.textContent='Enviar e-mails';}}}
function linhasDe(us,finais){return Object.entries(finais).map(([id,p])=>{const un=unidadeById(id);
  return {unidadeId:id,uc:un?.uc||'',nome:un?.nome||'',titular:un?.titular||'',documento:un?.documento||'',percentual:p};
  });
 }

/* ---------- Eventos ---------- */
const NUMERIC=new Set(['consumoAjuste','kwp','fator','minimoGeradora','geracaoReal','injecaoFatura','consumoGeradora',
  'saldo','minimo','consumoMedio','consumoMes','naoCompensado','valorFatura']);
document.addEventListener('change',e=>{const t=e.target;
 if(t.dataset.u){const us=usinaById(t.dataset.uId||sel.usina);
  if(!us)return;
  const k=t.dataset.u;
  us[k]=t.type==='checkbox'?t.checked:k==='reservaGeradora'?Math.max(0,Math.min(100,Math.round(E.num(t.value)||
    0))):NUMERIC.has(k)?E.num(t.value):t.value.trim();
  if(NUMERIC.has(k)&&t.value.trim()&&us[k]===null)notify('Número inválido em '+t.closest('label').textContent.trim()+'.','warn');
  touch();
  return;
  }
 if(t.dataset.n){const un=unidadeById(t.dataset.nId||sel.unidade);
  if(!un)return;
  const k=t.dataset.n;
  un[k]=NUMERIC.has(k)?E.num(t.value):t.value.trim();
  if(k==='fases'){un.minimo=E.MINIMO_FASES[t.value];
   }if(NUMERIC.has(k)&&t.value.trim()&&un[k]===null)notify('Número inválido em '+t.closest('label').textContent.trim()+'.','warn');
  touch();
  return;
  }
 if(t.dataset.mes!==undefined){const us=usinaById(t.dataset.uId||sel.usina);
  if(!us)return;
  if(!Array.isArray(us.geracaoMeses))us.geracaoMeses=[us.geracaoReal??null,null,null];
  const v=E.num(t.value);
  us.geracaoMeses[+t.dataset.mes]=v;
  if(t.value.trim()&&v===null)notify('Número inválido na geração do mês.','warn');
  touch();
  return;
  }
 if(t.dataset.sideFilter){sideFilter[sideMode][t.dataset.sideFilter]=t.value;renderSide();return;}
 if(t.dataset.cliBase==='__novo'){if(t.value)reviewCli.baseConsumo=t.value;else delete reviewCli.baseConsumo;render();return;}
 if(t.dataset.cliBase!==undefined){const c=(data.clientes||[]).find(x=>x.id===t.dataset.cliBase);
  if(c){if(t.value)c.baseConsumo=t.value;
   else delete c.baseConsumo;
   touch();
   render();
   }return;
  }
 if(t.dataset.config){const k=t.dataset.config;
  data[k]=k==='considerarSaldo'?t.value==='sim':k==='periodoGeradora'?Number(t.value):k==='mesesRevisao'?Math.max(1,
    Math.min(60,Math.round(E.num(t.value)||3))):t.value;
  touch();
  return;
  }
 if(t.dataset.foraRateio!==undefined){const un=unidadeById(t.dataset.foraRateio);if(!un)return;un.foraDoRateio=t.checked;touch();return;}
 if(t.dataset.ajConsumo!==undefined){const un=unidadeById(t.dataset.ajConsumo);
  if(!un)return;
  const v=E.num(t.value);
  if(t.value.trim()&&v===null){notify('Número inválido no ajuste do consumo. Use, por exemplo, 334 ou -50.','warn');
   if(window.IGFalta)IGFalta.marcar(t,'Número inválido.');
   return;
   }un.consumoAjuste=v||null;
  if(!v)un.consumoAjusteMotivo='';
  ajusteAberto=un.id;
  touch();
  if(v)notify(un.nome+': consumo considerado agora é '+kwh(E.consumoConsiderado(un,data))+' ('+E.fmt(consumoBase(un),
    0)+(v>0?' + ':' − ')+E.fmt(Math.abs(v),0)+'). O rateio foi recalculado.');
  return;
  }
 if(t.dataset.ajMotivo!==undefined){const un=unidadeById(t.dataset.ajMotivo);
  if(!un)return;
  un.consumoAjusteMotivo=t.value.trim();
  ajusteAberto=un.id;
  touch();
  return;
  }
 if(t.dataset.reviewAj!==undefined){const r=review[+t.dataset.reviewAj];
  if(!r)return;
  const v=E.num(t.value);
  if(t.value.trim()&&v===null){notify('Número inválido no consumo previsto. Use, por exemplo, 334 ou -50.','warn');
   return;
   }r.ajuste=v;
  r.ajusteEditado=true;
  return;
  }
 if(t.dataset.reviewAjMot!==undefined){const r=review[+t.dataset.reviewAjMot];if(!r)return;r.ajusteMotivo=t.value.trim();r.ajusteEditado=true;return;}
 if(t.dataset.prio){const un=unidadeById(t.dataset.prio);if(un){un.prioritaria=t.checked;touch();}return;}
 if(t.dataset.ajuste){const us=usinaById(t.dataset.usinaAj);
  us.ajustes=us.ajustes||{};
  const v=Math.round(E.num(t.value)||0);
  if(v)us.ajustes[t.dataset.ajuste]=v;
  else delete us.ajustes[t.dataset.ajuste];
  touch();
  return;
  }
 if(t.dataset.linkUsina){const un=unidadeById(t.dataset.linkUnidade);
  if(t.checked){if(!un.usinas.includes(t.dataset.linkUsina))un.usinas.push(t.dataset.linkUsina);
   }else un.usinas=un.usinas.filter(x=>x!==t.dataset.linkUsina);
  touch();
  return;
  }
 if(t.dataset.cli){const cl=clienteAtual();
  if(!cl)return;
  if(t.dataset.cli==='nome'&&!t.value.trim()){t.value=cl.nome;
   if(window.IGFalta)IGFalta.marcar(t,'O cliente precisa de um nome.');
   else notify('O cliente precisa de um nome.','warn');
   return;
   } /* revisão M2 */cl[t.dataset.cli]=t.value.trim();
  touch();
  return;
  }
 if(t.dataset.configEmpresa!==undefined){data.empresaId=t.value||null;touch();return;}
 if(t.dataset.escolherCliente!==undefined){if(t.value){escolhendoCliente=false;sel.cliente=t.value;render();mostrarLancamento();}return;}
 if(t.dataset.reviewCliente!==undefined){reviewCli.id=t.value;for(const r of review){delete r.links;delete r.linksEditado;}renderDepois();return;}
 if(t.dataset.reviewCliNome!==undefined){reviewCli.nome=t.value.trim();renderDepois();return;}
 if(t.dataset.reviewGer!==undefined){if(!review[+t.dataset.reviewGer])return;
  review[+t.dataset.reviewGer].geracao=t.value.trim();
  if(t.value.trim()&&E.num(t.value)===null)notify('Número inválido na geração.','warn');
  return;
  }
 if(t.dataset.reviewKwp!==undefined){if(!review[+t.dataset.reviewKwp])return;
  review[+t.dataset.reviewKwp].kwp=t.value.trim();
  if(t.value.trim()&&E.num(t.value)===null)notify('Número inválido na potência.','warn');
  return;
  }
 if(t.dataset.reviewLink!==undefined){const [i,k]=t.dataset.reviewLink.split('|'),r=review[+i];
  if(!r)return;
  r.links=(r.links||[]).filter(x=>x!==k);
  if(t.checked)r.links.push(k);
  r.linksEditado=true;
  return;
  }

 if(t.dataset.review!==undefined){if(!review[+t.dataset.review])return;review[+t.dataset.review].aplicar=t.checked;renderDepois();return;}
 if(t.dataset.reviewForcar!==undefined){const r=review[+t.dataset.reviewForcar];
  if(!r)return;
  r.forcar=t.checked;
  if(t.checked)r.aplicar=true;
  renderDepois();
  return;
  }
 if(t.dataset.reviewTipo!==undefined){if(!review[+t.dataset.reviewTipo])return;
  review[+t.dataset.reviewTipo].ehGeradora=t.value==='usina';
  renderDepois();
  return;
  }
 if(t.dataset.reviewUc!==undefined){if(!review[+t.dataset.reviewUc])return;review[+t.dataset.reviewUc].f.uc=E.ucFormat(t.value);renderDepois();return;}
 if(t.dataset.reviewNome!==undefined){if(!review[+t.dataset.reviewNome])return;review[+t.dataset.reviewNome].nome=t.value.trim();return;}});
/* Soma ao vivo enquanto digita o ajuste: atualiza "Final" e o selo da usina sem redesenhar a tela. Ao sair do campo, o "change" grava. */
document.addEventListener('input',e=>{const t=e.target;
 if(!t.dataset||!t.dataset.ajuste)return;
 const us=usinaById(t.dataset.usinaAj);
 if(!us)return;
 us.ajustes=us.ajustes||{};
 const v=Math.round(E.num(t.value)||0);
 if(v)us.ajustes[t.dataset.ajuste]=v;
 else delete us.ajustes[t.dataset.ajuste];
 const u=E.calcular(data).usinas.find(x=>x.usinaId===us.id);
 if(!u)return;
 for(const [id,p] of Object.entries(u.final)){const el=document.querySelector('[data-final="'+CSS.escape(us.id+'|'+id)+'"]');
  if(el)el.textContent=p+'%';
  }
 const pill=document.querySelector('[data-pill="'+CSS.escape(us.id)+'"]');
 if(pill){pill.textContent=u.soma+'% de '+u.alvo+'%';
  pill.className='pill '+(u.ok?'ok':'bad');
  }});
document.addEventListener('click',async e=>{const ed=e.target.closest('[data-side-edit-usina]');
 if(ed){sel.usina=ed.dataset.sideEditUsina;
  fichaAberta.usina=true;
  location.hash='usinas';
  render();
  return;
  }
 const en=e.target.closest('[data-side-edit-unidade]');
 if(en){sel.unidade=en.dataset.sideEditUnidade;
  fichaAberta.unidade=true;
  location.hash='unidades';
  render();
  return;
  }
 /* 1.10.106: escolher e criar usina/unidade dentro do cliente (a lateral é só de clientes) */
 const eu=e.target.closest('[data-escolher-usina]');if(eu){sel.usina=eu.dataset.escolherUsina;render();return;}
 const eun=e.target.closest('[data-escolher-unidade]');if(eun){sel.unidade=eun.dataset.escolherUnidade;render();return;}
 const nv=e.target.closest('[data-action=nova-usina-cliente],[data-action=nova-unidade-cliente]');
 if(nv){if(!store)return;
  const cl=clienteAtual();
  if(!cl)return;
  if(nv.dataset.action==='nova-usina-cliente'){const u=E.usina('Usina '+(E.itensCliente(data,cl.id).usinas.length+1));
   u.clienteId=cl.id;
   data.usinas.push(u);
   sel.usina=u.id;
   fichaAberta.usina=true;
   }else{const u=E.unidade('Unidade '+(E.itensCliente(data,cl.id).unidades.length+1));
   u.clienteId=cl.id;
   data.unidades.push(u);
   sel.unidade=u.id;
   fichaAberta.unidade=true;
   }touch();
  render();
  return;
  }
 const s=e.target.closest('[data-side-usina]');
 if(s){sel.usina=s.dataset.sideUsina;
  if(tab()!=='rateio')location.hash='rateio';
  render();
  mostrarNoRateio('[data-usina="'+CSS.escape(sel.usina)+'"]');
  return;
  }
 const n=e.target.closest('[data-side-unidade]');
 if(n){sel.unidade=n.dataset.sideUnidade;
  if(tab()!=='rateio')location.hash='rateio';
  render();
  mostrarNoRateio('[data-prio-row="'+CSS.escape(sel.unidade)+'"]');
  return;
  }
 const sc=e.target.closest('[data-side-cliente]');
 if(sc){escolhendoCliente=false;
  sel.cliente=sc.dataset.sideCliente;
  if(tab()!=='rateio'&&tab()!=='historico')location.hash='rateio';
  render();
  window.scrollTo({top:0,behavior:'smooth'});
  return;
  }
 const ec=e.target.closest('[data-side-edit-cliente]');
 if(ec){escolhendoCliente=false;
  sel.cliente=ec.dataset.sideEditCliente;
  location.hash='rateio';
  render();
  requestAnimationFrame(()=>{const d=document.getElementById('dist-editar');
   if(d){d.open=true;
    editarAberto=true;
    d.scrollIntoView({block:'start'});
    d.querySelector('input')?.focus();
    }});
  return;
  }
 const pd=e.target.closest('[data-pendencia]');
 if(pd){const cl=clienteAtual();
  if(cl){const p=E.resumoCliente(data,calc(),cl.id).pendencias[+pd.dataset.pendencia];
   if(p)irParaPendencia(p);
   }return;
  }
 const iu=e.target.closest('[data-ir-usina]');if(iu){e.preventDefault();mostrarNoRateio('[data-usina="'+CSS.escape(iu.dataset.irUsina)+'"]');return;}
 const ou=e.target.closest('[data-open-unidade]');if(ou){sel.unidade=ou.dataset.openUnidade;fichaAberta.unidade=true;}

 if(e.target.closest('[data-action=limpar-filtros-lateral]')){sideFilter[sideMode]=JSON.parse(JSON.stringify(SIDE_FILTER_DEFAULT[sideMode]));
  $('side-search').value='';
  renderSide();
  return;
  }
 const o=e.target.closest('[data-open-usina]');if(o){sel.usina=o.dataset.openUsina;fichaAberta.usina=true;}
 const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action;try{
  if(a==='criar-cliente'){criarClienteEscolha();return;}
  if(a==='arquivar-cliente'){const cl=clienteAtual();
   if(!cl)return;
   if(cl.arquivado){delete cl.arquivado;
    delete cl.arquivadoEm;
    notify('Cliente reativado: '+cl.nome+'. Clique em "Salvar agora".');
    }else{cl.arquivado=true;
    cl.arquivadoEm=new Date().toISOString();
    sel.cliente=null;
    notify('Cliente arquivado: '+cl.nome+'. Saiu da lista e do painel; para ver, Filtros → Situação → Arquivados. Clique em "Salvar agora".');
    }touch();
   return;
   }
  /* Excluir: apaga o cliente, as usinas e as unidades dele. Os rateios já salvos no histórico continuam (são cópias). */
  if(a==='excluir-cliente'){const cl=clienteAtual();
   if(!cl)return;
   const it=E.itensCliente(data,cl.id),us=new Set(it.usinas.map(u=>u.id)),un=new Set(data.unidades.filter(u=>u.clienteId===cl.id).map(u=>u.id));
   if(!confirm('Excluir o cliente '+cl.nome+'?\n\nApaga o cliente, '+us.size+(us.size===1?' usina':' usinas')+
     ' e '+un.size+(un.size===1?' unidade':' unidades')+'. Os rateios já salvos no histórico continuam.\n\nSe só quer ocultar por um tempo, use "Arquivar cliente".'))return;
   data.clientes=data.clientes.filter(c=>c.id!==cl.id);
   data.usinas=data.usinas.filter(u=>!us.has(u.id));
   data.unidades=data.unidades.filter(u=>!un.has(u.id));
   for(const u of data.unidades)u.usinas=u.usinas.filter(id=>!us.has(id));
   for(const u of data.usinas)if(u.ajustes)for(const id of un)delete u.ajustes[id];
   sel.cliente=null;sel.usina=null;sel.unidade=null;touch();notify('Cliente '+cl.nome+' excluído. Clique em "Salvar agora" para confirmar na conta.');return;}

  if(a==='cliente-todos'){e.preventDefault();escolhendoCliente=false;sel.cliente=null;render();return;}
  if(a==='relatorio'){const cl=clienteAtual();
   if(!cl)throw Error('Escolha um cliente.');
   const r=E.resumoCliente(data,calc(),cl.id);
   const bl=r.pendencias.filter(p=>p.etapa!=='formulario');
   if(bl.length){irParaPendencia(bl[0]);
    return;
    }notify('Montando o relatório…','warn');
   await relatorio(modeloRelatorio(cl),empresaRelatorio());
   return;
   }
  if(a==='enviar-emails-rateio'){abrirEnvioRateio(b.dataset.rateio);return;}
  if(a==='confirmar-envio-rateio'){await confirmarEnvioRateio();return;}
  if(a==='ir-base'){const s=document.querySelector('.dist-editar-sec [data-cli-base], [data-cli-base]');
   if(s){let d=s.closest('details');
    while(d){d.open=true;
     d=d.parentElement?.closest('details');
     }s.scrollIntoView({block:'center',behavior:'smooth'});
    setTimeout(()=>s.focus(),300);
    }return;
   }
  if(a==='fatura-original'){const r=data.rateios.find(x=>x.id===b.dataset.rateio),f=r&&r.faturasPdf&&r.faturasPdf[+b.dataset.fatura];
   if(f&&window.IGFaturasEquatorial)await IGFaturasEquatorial.abrir(db,user.id,f,b);
   return;
   }
  if(a==='relatorio-historico'){const r=data.rateios.find(x=>x.id===b.dataset.rateio);
   notify('Montando o relatório…','warn');
   /* O histórico guarda os dados da empresa sem o logo (pesado); o logo vem do cadastro atual, se a empresa ainda existir. */const emp=r.empresa?
     Object.assign({},r.empresa,{logoBase64:empresas?.get(r.empresa.id)?.logoBase64||null}):null;
   await relatorio(r.relatorio,emp);
   return;
   }

  if(a==='limpar-ajustes'){usinaById(b.dataset.usina).ajustes={};touch();return;}
  if(a==='formulario'){const c=E.calcular(data),u=c.usinas.find(x=>x.usinaId===b.dataset.usina),us=usinaById(b.dataset.usina);
   if(u.ok&&!String(us.email||us.telefone||us.celular||'').trim()){irParaPendencia({etapa:'formulario',usinaId:
     us.id,texto:'Informe o e-mail ou um telefone da usina '+us.nome+' (vai no formulário da Equatorial).'});
    return;
    }
  if(!u.ok){irParaPendencia(u.energia.disponivel===null?{etapa:'geracao',usinaId:us.id,texto:'Informe a geração esperada ou a potência da usina '+
    us.nome+'.'}:{etapa:'ajuste',usinaId:us.id,texto:'Feche '+u.alvo+'% na usina '+us.nome+' (hoje soma '+u.soma+'%) antes do formulário.'});
   return;
   }const pd=E.pedidoEquatorial(data,c,us.id);
  await formulario(us,linhasDe(us,u.final),u.energia.reserva,null,{inclusao:pd.inclusao,alteracao:pd.alteracao});
  return;
  }
  if(a==='salvar-rateio'){const cl=clienteAtual();
   if(!cl)throw Error('Escolha um cliente.');
   if(envioOriginais){notify('Guardando os PDFs originais das faturas…','warn');
    await Promise.race([envioOriginais.catch(()=>{}),new Promise(ok=>setTimeout(ok,20000))]);
    }const c=calc(),rc=E.resumoCliente(data,c,cl.id);
   const bl=rc.pendencias.filter(p=>p.etapa!=='formulario');
   if(bl.length){irParaPendencia(bl[0]);
    return;
    }const ids=new Set(rc.usinas.map(u=>u.id)),emp=empresaRelatorio();
   data.rateios.push({id:E.uid(),savedAt:new Date().toISOString(),clienteId:cl.id,clienteNome:cl.nome,referencia:
     mesDoRateio(cl),baseConsumo:E.baseCliente(data,cl.id),faturasPdf:faturasDoCliente(cl),relatorio:modeloRelatorio(cl),
     empresa:emp?{id:emp.id,nomeEmpresa:emp.nomeEmpresa,razaoSocial:emp.razaoSocial,documento:emp.documento,enderecoContato:
     emp.enderecoContato,email:emp.email,telefones:emp.telefones,textoRodape:emp.textoRodape,corPrimaria:emp.corPrimaria,
     logoEscala:emp.logoEscala}:null,modo:E.modo(data),considerarSaldo:E.usaSaldo(data),periodoGeradora:E.periodoGeradora(data),
     mesesRevisao:E.usaSaldo(data)?3:null,usinas:c.usinas.filter(u=>ids.has(u.usinaId)&&Object.keys(u.final).length).map(u=>
     {const us=usinaById(u.usinaId),dados={};
     for(const k of FORM_DADOS)dados[k]=us[k]??'';
     return Object.assign({usinaId:us.id,nome:us.nome,uc:us.uc,titular:us.titular,documento:us.documento,energia:
       u.energia.bruta,energiaRateio:u.energia.liquida,reserva:u.energia.reserva,linhas:linhasDe(us,u.final),pedido:(p=>
       p?{inclusao:p.inclusao,alteracao:p.alteracao,exclusoes:p.exclusoes}:null)(E.pedidoEquatorial(data,c,us.id))},dados);
     })});
   touch();
   await save();
   notify('Rateio salvo no histórico de '+cl.nome+'. Os rateios anteriores continuam guardados.');
   return;
   }
  /* Rateios salvos antes de guardar endereço/contato usam os dados atuais da usina só nesses campos; porcentagens e UCs são as do histórico. */
  if(a==='formulario-historico'){const r=data.rateios.find(x=>x.id===b.dataset.rateio),u=r.usinas.find(x=>x.usinaId===b.dataset.usina),
    atual=usinaById(u.usinaId)||{},dados={};
   for(const k of FORM_DADOS)dados[k]=u[k]!==undefined?u[k]:atual[k];
   const ex=b.dataset.exclusao==='1';
   await formulario(Object.assign({},u,dados),ex?u.pedido.exclusoes:u.linhas,ex?0:u.reserva,r.savedAt,ex?{exclusao:
     true}:u.pedido?{inclusao:u.pedido.inclusao,alteracao:u.pedido.alteracao}:undefined);
   return;
   }
  if(a==='usar-injecao'){const us=usinaById(b.dataset.usina);
   us.fonteGeracao='fatura';
   touch();
   notify('Usando a energia injetada lida na fatura de '+us.nome+'. Troque a fonte em Usinas quando quiser.');
   return;
   }
  if(a==='mover-usina'){/* 1.10.107: troca com a usina vizinha do mesmo cliente (pula as de outros clientes) */const us=usinaById(sel.usina);
   if(!us)return;
   const cl=clienteAtual(),doMesmo=cl?E.itensCliente(data,cl.id).usinas:data.usinas.filter(u=>u.clienteId===us.clienteId),
     k=doMesmo.indexOf(us),viz=doMesmo[k+Number(b.dataset.dir)];
   if(!viz)return;
   const i=data.usinas.indexOf(us),j=data.usinas.indexOf(viz);
   [data.usinas[i],data.usinas[j]]=[data.usinas[j],data.usinas[i]];
   touch();
   return;
   }
  if(a==='remover-usina'){const us=usinaById(sel.usina);
   if(!confirm('Remover a usina '+us.nome+'? As unidades continuam cadastradas. Rateios salvos no histórico não mudam.'))return;
   data.usinas=data.usinas.filter(u=>u.id!==us.id);
   for(const un of data.unidades)un.usinas=un.usinas.filter(x=>x!==us.id);
   sel.usina=data.usinas[0]?.id||null;
   touch();
   return;
   }
  if(a==='remover-unidade'){const un=unidadeById(sel.unidade);
   if(!confirm('Remover a unidade '+un.nome+'? Rateios salvos no histórico não mudam.'))return;
   data.unidades=data.unidades.filter(u=>u.id!==un.id);
   for(const us of data.usinas)if(us.ajustes)delete us.ajustes[un.id];
   sel.unidade=data.unidades[0]?.id||null;
   touch();
   return;
   }
  if(a==='aplicar-faturas'){aplicarFaturas();return;}
  if(a==='tirar-rateio'||a==='voltar-rateio'){const un=unidadeById(b.dataset.unidade);
   if(!un)return;
   un.foraDoRateio=a==='tirar-rateio';
   touch();
   notify(a==='tirar-rateio'?un.nome+' saiu do rateio. As porcentagens foram recalculadas'+(data.usinas.some(us=>
     un.usinas.includes(us.id)&&E.cadastroAtual(un,us)>0)?'; como ela tem % cadastrado hoje, o pedido de exclusão aparece embaixo da tabela.':
     '.')+' Clique em "Salvar agora".':un.nome+' voltou ao rateio. Clique em "Salvar agora".');
   return;
   }
  if(a==='formulario-exclusao'){const c=E.calcular(data),us=usinaById(b.dataset.usina),p=E.pedidoEquatorial(data,c,us.id);
   if(!p||!p.exclusoes.length)return;
   if(!String(us.email||us.telefone||us.celular||'').trim()){irParaPendencia({etapa:'formulario',usinaId:us.id,
     texto:'Informe o e-mail ou um telefone da usina '+us.nome+' (vai no formulário da Equatorial).'});
    return;
    }await formulario(us,p.exclusoes,0,null,{exclusao:true});
   return;
   }
  if(a==='limpar-faturas'){review=[];render();return;}
  if(a==='excluir-marcados'){const ids=IGHistorico.marcados(document.querySelector('[data-page=historico]'));
   if(!ids.length)return;
   if(!confirm('Excluir '+ids.length+(ids.length>1?' rateios salvos':' rateio salvo')+' do histórico?\n\nO rateio atual do cliente não muda.'))return;
   data.rateios=data.rateios.filter(x=>!ids.includes(x.id));
   touch();
   await save();
   if(!dirty)notify(ids.length>1?ids.length+' rateios excluídos do histórico.':'Rateio excluído do histórico.');
   return;
   }
  if(a==='excluir-rateio'){const rt=data.rateios.find(x=>x.id===b.dataset.rateio);
   if(!rt)return;
   if(!confirm('Excluir o rateio salvo em '+new Date(rt.savedAt).toLocaleString('pt-BR')+(rt.clienteNome?' ('+
     rt.clienteNome+')':'')+' do histórico?\n\nO rateio atual do cliente não muda.'))return;
   data.rateios=data.rateios.filter(x=>x.id!==rt.id);
   touch();
   await save();
   if(!dirty)notify('Rateio excluído do histórico.');
   return;
   }
  if(a==='remover-lida'){const i=+b.dataset.i,r=review[i];
   if(!r)return;
   review.splice(i,1);
   notify(r.arquivo+' saiu da lista. '+(review.length?'Confira as outras e aplique.':'Escolha as faturas de novo.'));
   render();
   return;
   }
 }catch(err){notify(err.message,'error');}});
document.querySelector('.side-switch')?.addEventListener( /* 1.10.106: a troca de modo saiu da lateral */ 'click',
  e=>{const b=e.target.closest('[data-side-mode]');
 if(!b)return;
 sideMode=b.dataset.sideMode;
 try{localStorage.setItem('igbase:solar-distribution:lateral',sideMode);
  }catch(err){}$('side-search').value='';
 renderSide();
 });
$('side-search').oninput=()=>renderSide();
$('side-new').onclick=()=>{if(!store)return;
 const cl=clienteDaTela();
 if(sideMode==='clientes'){escolhendoCliente=true;
  sel.cliente=null;
  review=[];
  reviewCli={id:'',nome:''};
  if(location.hash!=='#rateio')location.hash='rateio';
  render();
  setTimeout(()=>{const i=$('novo-cliente-nome');
   if(i){i.scrollIntoView({block:'center',behavior:'smooth'});
    i.focus();
    }},60);
  return;
  }
 if(!cl){notify('Escolha ou crie o cliente antes de cadastrar '+(sideMode==='usinas'?'uma usina':'uma unidade')+'.','warn');
  sel.cliente=null;
  location.hash='rateio';
  render();
  return;
  }if(sideMode==='usinas'){const u=E.usina('Usina '+(data.usinas.length+1));
  if(cl)u.clienteId=cl.id;
  data.usinas.push(u);
  sel.usina=u.id;
  location.hash='usinas';
  }else{const u=E.unidade('Unidade '+(data.unidades.length+1));
  if(cl)u.clienteId=cl.id;
  data.unidades.push(u);
  sel.unidade=u.id;
  location.hash='unidades';
  }touch();
 };
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.target.id==='novo-cliente-nome'||e.target.id==='novo-cliente-doc')){e.preventDefault();
  criarClienteEscolha();
  }});
$('save').onclick=save;
$('retry').onclick=boot;
$('notice').title='Clique para fechar';
$('notice').onclick=()=>{clearTimeout(noticeTimer);
 $('notice').textContent='';
 };
window.addEventListener('hashchange',()=>{ultimaAlteracaoTab='';
 });
window.addEventListener('hashchange',render);
/* Histórico: marcar vários para excluir de uma vez. */
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
boot();
})();
