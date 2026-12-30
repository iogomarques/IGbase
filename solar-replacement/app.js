/* Solar Replacement: telas no modelo do Solar Distribution (lateral, título, abas).
   Grava sozinho, um pouco depois de cada mudança. Base da ideia do sócio, 20/11/2026.
   1.10.122: os mesmos chamados e usinas do Solar Monitoring, para a equipe toda. Texto que vem de e-mail ou do banco: sempre com esc(). */
(function(){'use strict';
const G=SolarReplacement,$=id=>document.getElementById(id),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TABS=['painel','chamado','usinas','estoque','historico','ajustes'];
const val=v=>v===null||v===undefined?'':String(v).replace('.',',');
const brl=v=>v===null||v===undefined||!Number.isFinite(v)?'—':'R$ '+G.fmt(v,2);
const dataBr=s=>s?s.split('-').reverse().join('/'):'—';
const ORIGENS={ecori:'Ecori',solaredge:'SolarEdge',apsystems:'APsystems',interno:'Interno'};
/* a mesma lista de status do Solar Monitoring (solar-monitoring/app.js) */
const STATUS=['Aberto','Em Atendimento','Aguardando Retorno do Cliente','Aguardando Retorno do Fabricante','Troca em garantia aprovada','Aguardando equipamento','Equipamento enviado','Novo Logística Reversa'],OUTRO='__outro__';
let db=null,user=null,store=null,data=G.fresh(),generation=0,sel={chamado:null,usina:null},novo=null,salvarTimer=null,carregadoEm=0;
let ras={},emails=new Map(); /* ras: o que está digitado em formulários ainda não enviados; sobrevive ao redesenho */
const notify=(t,kind='success')=>IGJanela.aviso(t,kind!=='success');
function timeout(p,ms=20000){let t;return Promise.race([p,new Promise((_,r)=>t=setTimeout(()=>r(Error('Tempo de conexão excedido. Tente novamente.')),ms))]).finally(()=>clearTimeout(t));}
async function lib(name,urls,test){if(test())return;for(const url of urls){try{await timeout(new Promise((ok,no)=>{const s=document.createElement('script');s.src=url;s.onload=()=>test()?ok():no(Error('Biblioteca inválida'));s.onerror=no;document.head.append(s);}));return;}catch(e){}}throw Error('Não foi possível carregar '+name+'. Confira sua conexão.');}
const tab=()=>{const h=location.hash.slice(1);return TABS.includes(h)?h:'painel';};
const nomeUs=G.nomeUsina,serialCurto=ch=>{const l=G.seriais(ch.serialDefeito);return l.length>1?l[0]+' e mais '+(l.length-1):l[0]||'';};
const usinaById=id=>data.usinas.find(u=>u.id===id),chamadoById=id=>data.chamados.find(c=>c.id===id),modeloById=id=>data.modelos.find(m=>m.id===id);

/* ---------- Sessão ---------- */
function mostrar(parte,texto){for(const id of ['loading','auth','recado','workspace'])$(id).hidden=id!==parte;$('budget-navigation').hidden=$('side-panel').hidden=parte!=='workspace';if(parte==='recado')$('recado-texto').textContent=texto;}
async function boot(){const g=++generation;mostrar('loading');try{
 await lib('a conexão com o IG Base',['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js','https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js'],()=>!!window.supabase?.createClient);
 if(!db){db=supabase.createClient('https://zhkolwskpqhlovvdrbmv.supabase.co','sb_publishable_3bqhMMM6CndF6MKl5N1FoA_GaS_mq7E');db.auth.onAuthStateChange((ev,s)=>{if(ev==='SIGNED_OUT'){window.IGHistorico?.limpar();setTimeout(()=>activate(null),0);}else if((ev==='SIGNED_IN'||ev==='TOKEN_REFRESHED')&&s?.user?.id!==user?.id)setTimeout(()=>activate(s?.user||null),0);});}
 const r=await timeout(db.auth.getSession());if(g!==generation)return;if(r.error)throw r.error;await activate(r.data.session?.user||null);
}catch(e){if(g!==generation)return;$('retry').hidden=false;mostrar('recado',e.message||'Não foi possível conectar.');}}
async function activate(next){if(next&&window.IGAccount&&IGAccount.bloquearSemAcesso&&await IGAccount.bloquearSemAcesso(db,next))return;const g=++generation;user=next;store=null;data=G.fresh();importacao=null;novo=null;ras={};emails.clear();urlsFotos.clear();sel={chamado:null,usina:null};clearTimeout(salvarTimer);
 $('g-account').innerHTML='';renderHeading();
 if(!user){$('entrar-link').href='/?voltar='+encodeURIComponent('/solar-replacement/'+location.hash)+'#entrar';mostrar('auth');return;} /* o link do Monitoring volta para o mesmo chamado */
 mostrar('loading');
 let name=user.user_metadata?.username,acesso;try{const [p,a]=await timeout(Promise.all([db.from('perfis_usuario').select('username').eq('user_id',user.id).maybeSingle(),db.from('igbase_acessos').select('admin,monitoramento').eq('email',String(user.email).trim().toLowerCase()).maybeSingle()]));name=p.data?.username||name;acesso=a;}catch(e){acesso={error:e};}
 if(g!==generation)return;$('g-account').innerHTML=IGAccount.html(name,'<button type="button" id="g-settings">Configurações</button><button type="button" id="g-signout">Sair da conta</button>');
 $('g-settings').onclick=()=>IGAccount.openSettings(name,'solar-replacement');$('g-signout').onclick=async()=>{const r=await db.auth.signOut();if(r.error)notify(r.error.message,'error');};
 $('retry').hidden=!acesso.error;
 if(acesso.error){mostrar('recado','Não foi possível conferir sua permissão. Confira sua internet e tente de novo.');return;}
 if(!acesso.data?.admin&&!acesso.data?.monitoramento){mostrar('recado','O Solar Replacement usa os mesmos chamados e usinas do Solar Monitoring, e sua conta ainda não pode ver essa parte. Peça ao administrador para liberar em Configurações → Acessos da IG Solar.');return;}
 try{const s=IGReplacementStore.service(db);const d=await timeout(s.load(),45000);if(g!==generation)return;store=s;data=d;carregadoEm=Date.now();}catch(e){if(g!==generation)return;$('retry').hidden=false;mostrar('recado','Não foi possível abrir o Solar Replacement. Confira sua internet e tente de novo. ('+e.message+')');return;}
 mostrar('workspace');salvo('Atualizado às '+agora());if(!abrirDoLink())render();}
/* Links do Solar Monitoring: #chamado-12 abre o chamado; #nova-usina-12 já abre o formulário de novo chamado nessa usina. */
function abrirDoLink(){const m=/^#(chamado|nova-usina)-(\d+)$/.exec(location.hash);if(!m||!store)return false;history.replaceState(null,'','#chamado');
 if(m[1]==='chamado'){if(chamadoById(m[2])){novo=null;sel.chamado=m[2];}else notify('Este chamado não existe mais.','error');}
 else if(usinaById('m'+m[2]))novoChamado('m'+m[2]);else notify('Esta usina não está mais no monitoramento.','error');
 render();irAoTopo();return true;}
/* No celular a lista fica em cima: vai direto ao conteúdo aberto. */
function irAoTopo(){if(matchMedia('(max-width:900px)').matches)setTimeout(()=>document.querySelector('.budget-main').scrollIntoView(),50);else window.scrollTo({top:0});}
const agora=()=>new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});

/* ---------- Gravação automática ---------- */
function salvo(t,erro){const el=$('g-salvo');el.textContent=t;el.classList.toggle('erro',!!erro);el.classList.toggle('salvando',!erro&&/Salvando/.test(t));el.closest('.dist-toolbar')?.classList.toggle('sujo',!!erro||/Salvando/.test(t));}
function agendarGravacao(){clearTimeout(salvarTimer);salvo('Salvando…');salvarTimer=setTimeout(gravar,900);}
async function gravar(){const s=store;if(!s)return;clearTimeout(salvarTimer);try{await s.gravar();if(s!==store)return;const p=[...s.problemas.values()].at(-1);if(p&&!p.avisado){p.avisado=true;notify(textoProblema(p).titulo,'error');}s.problemas.delete('geral');salvo('Salvo ✓ às '+agora());}
 catch(e){if(s!==store)return;salvo('Não foi possível salvar: '+e.message,true);notify('Não foi possível salvar: '+e.message,'error');}renderDepois();}
window.addEventListener('beforeunload',e=>{if(store?.pendente){e.preventDefault();e.returnValue='';}});
function mudou(){agendarGravacao();renderDepois();}
/* Botões que gravam na hora (visita, backup, troca...): trava o botão, confirma e redesenha. */
async function acao(botao,fazer,ok){const s=store;if(botao)botao.disabled=true;try{await fazer(s);if(s!==store)return false;salvo('Salvo ✓ às '+agora());if(ok)notify(ok);render();return true;}
 catch(e){if(s!==store)return false;if(botao)botao.disabled=false;notify(e.code?maiuscula(e.message)+'.':'Não foi possível salvar. Confira a internet e tente de novo.','error');return false;}}
const maiuscula=t=>String(t||'').replace(/^./,c=>c.toUpperCase());
async function recarregar(){const s=store;if(!s)return;clearTimeout(salvarTimer);salvo('Atualizando…');try{const d=await timeout(s.recarregar(),45000);if(s!==store)return;data=d;emails.clear();carregadoEm=Date.now();salvo('Atualizado às '+agora());render();}catch(e){if(s===store)salvo('Não foi possível atualizar: '+e.message,true);}}
/* O modelo do backup sozinho não segura a atualização: ele volta ao lugar depois do redesenho. */
/* 1.10.123: a tela aberta busca sozinha, a cada 5 minutos, o que a equipe e os fabricantes mudaram. Nunca por cima de algo
   digitado, de um formulário aberto, de um envio de fotos ou de um conflito esperando resposta, nem enquanto a pessoa mexe na tela. */
const ESPERA=5*60000;let atualizando=false,usoEm=0;
for(const ev of ['pointerdown','keydown'])document.addEventListener(ev,()=>{usoEm=Date.now();},true);
function ocupado(){return document.hidden||!store||store.pendente||store.problemas.size>0||enviandoFotos||novo!==null||importacao!==null||Object.entries(ras).some(([k,v])=>v&&k!=='eq-modelo')||digitando()||Date.now()-usoEm<15000||!!document.querySelector('dialog[open],[data-outro]:not([hidden])');}
async function atualizarSozinho(){const s=store;if(atualizando||!s||Date.now()-carregadoEm<ESPERA||ocupado())return;atualizando=true;let vale=true;
 try{const d=await timeout(s.atualizar(()=>vale&&s===store&&!ocupado()),45000);if(d&&s===store){data=d;emails.clear();carregadoEm=Date.now();salvo('Atualizado às '+agora());render();}}
 catch(e){if(s===store)carregadoEm=Date.now()-ESPERA+60000;} /* sem internet: tenta de novo em 1 minuto */
 finally{vale=false;atualizando=false;}}
document.addEventListener('visibilitychange',atualizarSozinho);setInterval(atualizarSozinho,30000);
const NOMES={numero:'o número',casoFabricante:'o número do caso',usinaId:'a usina',serialDefeito:'o serial com defeito',status:'o status',origem:'a origem',observacoes:'as anotações',fator:'o fator',tarifa:'a tarifa',carenciaDias:'a carência',potenciaAfetadaKw:'a potência afetada',modeloId:'o modelo',destino:'o destino',perdaGeracao:'a perda de geração'};
function textoProblema(p){const campo=NOMES[p.campo]||'um campo';
 if(p.codigo==='PT409')return {titulo:(p.quem||'Outra pessoa')+' mudou '+campo+' deste chamado enquanto você editava. Sua mudança não foi salva.',detalhe:true};
 if(p.codigo==='23505'&&p.campo==='casoFabricante')return {titulo:maiuscula(p.mensagem)+'. Abra aquele chamado para continuar nele.'};
 if(p.campo==='casoFabricante')return {titulo:'O número "'+(p.meu||'')+'" não foi aceito. '+(p.meu?'Confira a origem e o número (Ecori: LR-123456; SolarEdge: CASE-1234567).':'O número de um chamado pode ser corrigido, mas não apagado.')};
 return {titulo:'Não foi possível salvar '+campo+': '+p.mensagem+'.'};}
function problemaHtml(ch){const p=store.problemas.get(ch.id);if(!p)return '';const t=textoProblema(p),v=x=>x===null||x===''||x===undefined?'vazio':x===true?'sim':x===false?'não':p.campo==='usinaId'?nomeUs(usinaById(x)):p.campo==='modeloId'?modeloById(x)?.modelo||x:String(x);
 return '<div class="panel g-problema" role="alert"><p><strong>'+esc(t.titulo)+'</strong></p>'+(t.detalhe?'<p>Está salvo: <b>'+esc(v(p.deles))+'</b>. O seu: <b>'+esc(v(p.meu))+'</b>.</p>':'')+
  '<div class="actions">'+(t.detalhe?'<button data-action="usar-meu">Usar o meu</button>':'')+(p.outro&&chamadoById(String(p.outro))?'<button class="primary" data-abrir="'+esc(p.outro)+'">Abrir aquele chamado</button>':'')+'<button class="ghost" data-action="fechar-problema">'+(t.detalhe?'Ficar com o que está salvo':'Entendi')+'</button></div></div>';}

/* Redesenho depois da mudança, sem perder o clique nem o cursor (mesmo cuidado do Solar Distribution). */
let renderTimer=null,pressionado=false,renderPendente=false;
function renderDepois(){clearTimeout(renderTimer);if(pressionado){renderPendente=true;return;}renderTimer=setTimeout(()=>{if(digitando())esperandoCampo=true;else render();},0);}
document.addEventListener('pointerdown',()=>{pressionado=true;},true);
const soltar=()=>{pressionado=false;if(renderPendente){renderPendente=false;renderTimer=setTimeout(render,0);}};
document.addEventListener('pointerup',soltar,true);document.addEventListener('pointercancel',soltar,true);
function focoAtual(){const el=document.activeElement;if(!el||!el.matches||!el.matches('input,select,textarea'))return null;const s=el.id?'#'+CSS.escape(el.id):[...el.attributes].filter(a=>a.name.startsWith('data-')).map(a=>'['+a.name+'="'+CSS.escape(a.value)+'"]').join('');return s?el.tagName.toLowerCase()+s:null;}
/* Campo com texto ainda não confirmado: o redesenho espera a pessoa sair dele. */
const digitando=()=>{const el=document.activeElement;return !!el?.matches?.('.g-page input:not([type=checkbox]),.g-page textarea')&&el.dataset.ras===undefined&&el.dataset.novo===undefined&&el.value!==el.defaultValue;};
document.addEventListener('focusout',()=>{if(esperandoCampo){esperandoCampo=false;renderDepois();}});let esperandoCampo=false;
function restaurarFoco(s){if(!s)return;const el=document.querySelector(s);if(el&&el!==document.activeElement){el.focus({preventScroll:true});if(el.dataset.ras!==undefined||el.dataset.novo!==undefined)try{el.setSelectionRange(el.value.length,el.value.length);}catch(e){}}}

/* ---------- Telas ---------- */
const field=(label,attr,value,type='text',extra='')=>'<label>'+label+'<input '+attr+' type="'+type+'" value="'+esc(value??'')+'" '+extra+'></label>';
/* 1.10.54 (pedido do usuário): mesmo modelo de tela do Solar Distribution (título por aba, lateral com modos e filtros, barra de salvar). */
const TITULOS={painel:['Painel','Chamados em andamento, backups instalados e ressarcimento.'],chamado:['Chamado','Usina, fabricante, visitas, testes e fotos, backup e troca, num lugar só.'],usinas:['Usinas','As usinas do Solar Monitoring, com os chamados e as visitas de cada uma.'],estoque:['Estoque de backup','Equipamentos de reserva para instalar em campo enquanto o fabricante troca.'],historico:['Histórico','Todos os chamados por cliente, abertos e concluídos, no mesmo modelo do Solar Organization.'],ajustes:['Ajustes','Carência, contagem do ressarcimento e modelos de equipamento.']};
function renderHeading(){const t=tab();if(!user){$('g-title').textContent='Solar Replacement';$('g-subtitle').textContent='Garantias, trocas e estoque de backup dos equipamentos solares.';return;}$('g-title').textContent=TITULOS[t][0];$('g-subtitle').textContent=TITULOS[t][1];}
function render(){clearTimeout(renderTimer);const foco=focoAtual();const t=tab();renderHeading();
 for(const a of document.querySelectorAll('[data-tab]')){if(a.dataset.tab===t)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
 for(const s of document.querySelectorAll('[data-page]'))s.hidden=s.dataset.page!==t;if(!user||!store)return;
 const abertos=[...document.querySelectorAll('.g-page details[data-det][open]')].map(d=>d.dataset.det);renderSide();({painel:renderPainel,chamado:renderChamado,usinas:renderUsinas,estoque:renderEstoque,historico:renderHistorico,ajustes:renderAjustes})[t]();for(const d of abertos){const el=document.querySelector('.g-page details[data-det="'+CSS.escape(d)+'"]');if(el)el.open=true;}restaurarFoco(foco);}
const pillEtapa=ch=>{const n=G.etapa(ch);return '<span class="g-pill e'+n+'">'+n+' · '+esc(G.etapaTexto(ch))+'</span>';};
/* Campo de formulário que só grava no botão: guarda o que foi digitado em ras. */
const campoRas=(label,k,padrao,tipo='text',extra='')=>field(label,'data-ras="'+esc(k)+'"',ras[k]??padrao,tipo,extra);
let sideMode='chamados';const sideFiltro={situacao:'andamento',ordem:'recentes'};
const SIDE_TXT={chamados:['Buscar usina, serial ou número','+ Novo chamado','Chamados'],usinas:['Buscar usina, cidade, ECU ou cliente','+ Usina fora do monitoramento','Usinas'],estoque:['Buscar serial ou modelo','+ Novo backup','Equipamentos de backup']};
function opcoes(list,v){return list.map(([k,t])=>'<option value="'+k+'"'+(k===v?' selected':'')+'>'+t+'</option>').join('');}
function renderSideFilters(){const box=$('side-filters');if(sideMode!=='chamados'){box.innerHTML='';return;}const ativos=(sideFiltro.situacao!=='andamento')+(sideFiltro.ordem!=='recentes'),aberto=box.dataset.aberto?box.dataset.aberto==='1':!matchMedia('(max-width: 900px)').matches;
 box.innerHTML='<details class="side-filters-box"'+(aberto?' open':'')+'><summary>Filtros'+(ativos?' ('+ativos+')':'')+'</summary><div class="side-filters-body"><label class="filter-label" for="side-situacao">Situação</label><select id="side-situacao" data-side-filtro="situacao">'+opcoes([['andamento','Em andamento'],['concluidos','Concluídos e encerrados'],['todos','Todos']],sideFiltro.situacao)+'</select><label class="filter-label" for="side-ordem">Ordenar chamados</label><select id="side-ordem" data-side-filtro="ordem">'+opcoes([['recentes','Mais recentes'],['antigos','Mais antigos'],['usina','Usina: A–Z']],sideFiltro.ordem)+'</select>'+(ativos?'<button type="button" class="ghost side-clear" data-side-limpar>Limpar filtros</button>':'')+'</div></details>';}
function renderSide(){for(const b of document.querySelectorAll('[data-side-mode]'))b.setAttribute('aria-pressed',String(b.dataset.sideMode===sideMode));const [ph,novo,rot]=SIDE_TXT[sideMode];$('side-search').placeholder=ph;$('side-new').textContent=novo;$('side-label').textContent=rot;renderSideFilters();
 const q=$('side-search').value.trim().toLowerCase(),nAbertos=u=>data.chamados.filter(c=>c.usinaId===u.id&&G.etapa(c)<5).length;
 if(sideMode==='usinas'){const lista=data.usinas.filter(u=>!q||[u.idMonitoramento,u.nome,u.cliente,u.cidade,u.ecus.join(' ')].join(' ').toLowerCase().includes(q)).map(u=>[u,nAbertos(u)]).sort((x,y)=>(y[1]>0)-(x[1]>0));
  $('side-list').innerHTML=lista.map(([u,n])=>'<button type="button" class="side-row'+(u.id===sel.usina&&tab()==='usinas'?' active':'')+'" data-side-usina="'+esc(u.id)+'"><span class="side-dot'+(n?'':' done')+'" aria-hidden="true"></span><span class="side-meta"><span class="side-name">'+esc(nomeUs(u))+'</span><span class="side-sub">'+esc([u.cliente,u.cidade,u.marca].filter(Boolean).join(' · ')||'—')+(n?' · '+n+(n>1?' chamados abertos':' chamado aberto'):'')+'</span></span></button>').join('')||'<p class="side-empty">Nenhuma usina com essa busca.</p>';return;}
 if(sideMode==='estoque'){const lista=data.equipamentos.filter(e=>e.backup&&(!q||[e.serial,e.marca,e.modelo].join(' ').toLowerCase().includes(q))).sort((x,y)=>(x.status!=='BACKUP_DISPONIVEL')-(y.status!=='BACKUP_DISPONIVEL')||String(x.serial).localeCompare(String(y.serial)));
  $('side-list').innerHTML=lista.map(e=>{const us=usinaById(e.usinaId),livre=e.status==='BACKUP_DISPONIVEL';return '<button type="button" class="side-row" data-side-estoque="'+esc(e.id)+'"><span class="side-dot'+(livre?' done':'')+'" aria-hidden="true"></span><span class="side-meta"><span class="side-name">'+esc(e.serial)+'</span><span class="side-sub">'+esc((e.marca||'')+' '+(e.modelo||''))+' · '+(livre?'disponível':'em '+esc(us?nomeUs(us):'campo'))+'</span></span></button>';}).join('')||'<p class="side-empty">'+(data.equipamentos.some(e=>e.backup)?'Nenhum backup com essa busca.':'Nenhum backup ainda. Clique em "+ Novo backup".')+'</p>';return;}
 const recente=(a,b)=>String(b.datas.abertura||'').localeCompare(String(a.datas.abertura||''))||b.id-a.id,ordem={recentes:recente,antigos:(a,b)=>recente(b,a),usina:(a,b)=>nomeUs(usinaById(a.usinaId)).localeCompare(nomeUs(usinaById(b.usinaId)),'pt-BR')||recente(a,b)}[sideFiltro.ordem];
 const lista=data.chamados.filter(ch=>sideFiltro.situacao==='todos'||(sideFiltro.situacao==='concluidos')===(G.etapa(ch)===5)).sort(ordem).filter(ch=>{if(!q)return true;const us=usinaById(ch.usinaId);return [G.codigo(ch),ch.serialDefeito,ch.casoFabricante,ch.status,ch.assunto,us?.idMonitoramento,us?.nome,us?.cliente].join(' ').toLowerCase().includes(q);});
 $('side-list').innerHTML=lista.map(ch=>'<button type="button" class="side-row'+(ch.id===sel.chamado&&!novo&&tab()==='chamado'?' active':'')+'" data-abrir="'+esc(ch.id)+'"><span class="side-dot'+(G.etapa(ch)===5?' done':'')+'" aria-hidden="true"></span><span class="side-meta"><span class="side-name">'+esc(G.codigo(ch)+' · '+nomeUs(usinaById(ch.usinaId)))+'</span><span class="side-sub">'+esc(G.etapa(ch)===2?ch.status:G.etapaTexto(ch))+(ch.serialDefeito?' · '+esc(serialCurto(ch)):'')+'</span></span></button>').join('')||'<p class="side-empty">'+(data.chamados.length?'Nenhum chamado com essa busca ou filtro.':'Nenhum chamado ainda. Clique em "+ Novo chamado".')+'</p>';}

/* 1.10.57 (pedido do usuário, skill revenue-centric-design): painel que diz o que fazer. O número principal fica no
   alto à esquerda (quanto está parado e quanto custa por dia), depois a lista "O que fazer agora", com um botão por chamado. */
function acoesChamados(abertos){const livres=data.equipamentos.filter(e=>e.status==='BACKUP_DISPONIVEL').length,out=[];
 for(const c of abertos){const us=usinaById(c.usinaId),r=G.ressarcimento(c,data,us),n=G.etapa(c),dd=r.parados||0,nome=G.codigo(c)+(us?' · '+nomeUs(us):''),porDia=r.perdaDia!=null&&r.tarifa!=null?r.perdaDia*r.tarifa:null;
  if(n===5){out.push({p:1,c,txt:'Conferir se encerra: chamado '+nome,dica:'A troca foi concluída, mas o fabricante escreveu depois e o chamado voltou a ficar aberto.'});continue;}
  if(!c.usinaId)out.push({p:0,c,txt:'Escolher a usina do chamado '+nome,dica:'Sem a usina, não dá para calcular a perda nem gerar o dossiê.'});
  if(n===1&&dd>=3)out.push({p:1,c,txt:'Abrir o caso no fabricante: chamado '+nome,dica:dd+' dias desde a visita, ainda sem número do caso.'});
  if(n<=2&&livres&&c.perdaGeracao)out.push({p:2,c,txt:'Instalar um backup: chamado '+nome,dica:(porDia?'Para de perder cerca de '+brl(porDia)+' por dia. ':'')+livres+(livres>1?' backups disponíveis':' backup disponível')+' no estoque.'});
  if(n===2&&dd>=15)out.push({p:3,c,txt:'Cobrar o fabricante: chamado '+nome,dica:dd+' dias parado. Status: '+(c.status||'—')+'.'});
  if(n===4)out.push({p:1,c,txt:'Concluir a troca: chamado '+nome,dica:'A peça nova já chegou ao depósito.'});
  if(!(c.fotos||[]).length&&n===1)out.push({p:4,c,txt:'Anexar as fotos: chamado '+nome,dica:'O fabricante pede fotos do equipamento e o print do monitoramento.'});}
 return out.sort((a,b)=>a.p-b.p||(b.c.id-a.c.id));}
/* 1.10.101 (Iogo, 18/12/2026): histórico no padrão do Solar Organization (shared/historico.js): um cartão por chamado,
   agrupado por cliente da usina, com busca, cliente atual ou todos, ordenar e mais filtros (mês de abertura). */
function renderHistorico(){const host=document.querySelector('[data-page=historico]'),chave=n=>String(n||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()||'sem-cliente';
 const atualCh=chamadoById(sel.chamado),atualUs=usinaById(atualCh?.usinaId||sel.usina),atual=atualUs?{id:chave(G.clienteDe(atualUs)),nome:G.clienteDe(atualUs)}:null;
 const itens=data.chamados.map(ch=>{const us=usinaById(ch.usinaId),cli=G.clienteDe(us)||'Sem usina',n=G.etapa(ch),d=ch.datas||{};
  return {id:ch.id,clienteId:chave(cli),clienteNome:cli,busca:[us?.idMonitoramento,us?.nome,ch.serialDefeito,ch.serialNovo,ch.serialBackup,ch.marca,ch.modelo,ch.casoFabricante,G.codigo(ch),ch.status],
   referencia:d.abertura||'',salvoEm:d.conclusao||ch.encerradoEm||d.deposito||d.backup||d.caso||d.abertura,tipo:n>=5?'concluido':'andamento',
   titulo:cli+' — Chamado '+G.codigo(ch)+' — '+G.etapaTexto(ch),salvoRotulo:'Última etapa em',
   linhas:['Usina: '+esc(us?nomeUs(us):'não informada')+(ch.marca||ch.modelo?' · '+esc([ch.marca,ch.modelo].filter(Boolean).join(' ')):''),
    'Serial com defeito: '+esc(ch.serialDefeito||'—')+(ch.serialBackup?' · backup '+esc(ch.serialBackup):'')+(ch.serialNovo?' · novo '+esc(ch.serialNovo):''),
    'Origem: '+esc(ORIGENS[ch.origem])+' · status: '+esc(ch.status||'—'),
    'Abertura '+dataBr(d.abertura)+(d.caso?' · caso no fabricante '+dataBr(d.caso)+(ch.casoFabricante?' ('+esc(ch.casoFabricante)+')':''):'')+(d.backup?' · backup '+dataBr(d.backup):'')+(d.conclusao?' · <span class="igh-ok">troca concluída '+dataBr(d.conclusao)+'</span>':!ch.aberto?' · encerrado '+dataBr(ch.encerradoEm):'')],
   acoes:[{rotulo:'Abrir chamado',estilo:'primary',attrs:{'data-action':'abrir-chamado','data-rp-chamado':ch.id}},{rotulo:'Excluir',estilo:'danger',attrs:{'data-action':'excluir-chamado','data-rp-chamado':ch.id}}]};});
 IGHistorico.render(host,{id:'replacement',itemNome:['chamado','chamados'],cliente:atual,itens,refRotulo:'Mês de abertura',tipos:[['','Todos'],['andamento','Em andamento'],['concluido','Concluídos e encerrados']],buscaPlaceholder:'Cliente, usina, serial ou nº do chamado',vazio:'Nenhum chamado ainda. Abra um em "Chamado".'});}
function renderPainel(){const host=document.querySelector('[data-page=painel]'),abertos=data.chamados.filter(c=>G.etapa(c)<5);
 const metric=(k,v)=>'<div class="metric"><span>'+k+'</span><strong>'+v+'</strong></div>',porEtapa=n=>abertos.filter(c=>G.etapa(c)===n).length;
 if(!data.chamados.length){host.innerHTML='<div class="panel g-comeco"><svg class="igi" width="40" height="40" aria-hidden="true"><use href="/assets/icons/sprite.svg?v=1.10.124#troca"/></svg><h2>Nenhum chamado ainda</h2><p>As usinas do Solar Monitoring já estão aqui. Abra um chamado para o equipamento com defeito; ele aparece também no Monitoring.</p><div class="actions"><button class="primary" data-action="novo-chamado">+ Novo chamado</button></div></div>';return;}
 const rs=abertos.map(c=>({c,r:G.ressarcimento(c,data,usinaById(c.usinaId))})),aReceber=rs.reduce((t,x)=>t+(x.r.valor||0),0);
 const semBackup=rs.filter(x=>G.etapa(x.c)<=2),porDia=semBackup.reduce((t,x)=>t+(x.r.perdaDia!=null&&x.r.tarifa!=null?x.r.perdaDia*x.r.tarifa:0),0),maisAntigo=rs.reduce((m,x)=>Math.max(m,x.r.parados||0),0);
 const acoes=acoesChamados(data.chamados.filter(c=>c.aberto)),semConta=rs.filter(x=>x.r.valor===null).length;
 let h='<div class="panel g-destaque"><div class="g-kpi"><span>A receber dos chamados em aberto</span><strong>'+brl(aReceber)+'</strong><p class="hint">'+(abertos.length?abertos.length+(abertos.length>1?' chamados abertos':' chamado aberto')+(maisAntigo?' · o mais antigo está parado há '+maisAntigo+' dias':'')+(semConta?'. '+semConta+' ainda sem tarifa ou potência afetada, fora da conta':'')+(rs.some(x=>x.r.diasIndenizaveis===0)?'. O ressarcimento só conta depois da carência de '+(data.config.carenciaDias??30)+' dias.':''):'Nenhum chamado aberto agora.')+'</p></div>'+
  (semBackup.length&&porDia>0?'<div class="g-kpi g-alerta"><span>Perda por dia sem backup</span><strong>'+brl(porDia)+'</strong><p class="hint">'+semBackup.length+(semBackup.length>1?' chamados ainda sem backup instalado.':' chamado ainda sem backup instalado.')+'</p></div>':'')+'</div>';
 h+='<div class="panel"><h2>O que fazer agora</h2>'+(acoes.length?'<ul class="g-acoes">'+acoes.slice(0,6).map(a=>'<li><div><strong>'+esc(a.txt)+'</strong><span class="tiny">'+esc(a.dica)+'</span></div><button type="button" data-abrir="'+esc(a.c.id)+'">Abrir</button></li>').join('')+'</ul>'+(acoes.length>6?'<p class="hint">E mais '+(acoes.length-6)+'. Use os filtros da lateral para ver todos.</p>':''):'<p class="dist-pronto">Nada pendente: todos os chamados estão andando. Confira a tabela abaixo quando o fabricante responder.</p>')+'</div>';
 h+='<div class="panel"><div class="metrics g-metrics">'+metric('Aguardando fabricante',String(porEtapa(2)))+metric('Com backup instalado',String(porEtapa(3)))+metric('Peça no depósito',String(porEtapa(4)))+metric('Backups disponíveis',String(data.equipamentos.filter(e=>e.status==='BACKUP_DISPONIVEL').length))+'</div></div>';
 h+='<div class="panel"><h2>Chamados em andamento</h2>'+(abertos.length?'<div class="table-wrap"><table class="g-table"><thead><tr><th>Chamado</th><th>Usina</th><th>Serial com defeito</th><th>Etapa e status</th><th>Dias parados</th><th>A receber</th></tr></thead><tbody>'+rs.sort((a,b)=>(b.r.parados||0)-(a.r.parados||0)).map(x=>x.c).map(c=>{const us=usinaById(c.usinaId),r=G.ressarcimento(c,data,us);return '<tr data-abrir="'+esc(c.id)+'" class="g-linha"><td><button type="button" class="link">'+esc(G.codigo(c))+'</button></td><td><strong>'+esc(nomeUs(us))+'</strong><div class="tiny">'+esc(us?.cliente||'')+'</div></td><td>'+esc(serialCurto(c)||'—')+'</td><td>'+pillEtapa(c)+'<div class="tiny">'+esc(c.status)+'</div></td><td>'+(r.parados??'—')+'</td><td>'+brl(r.valor)+'</td></tr>';}).join('')+'</tbody></table></div>':'<p class="muted">Nenhum chamado em andamento. Os concluídos ficam na lateral, em Filtros.</p>')+'</div>';
 host.innerHTML=h;}

/* ---------- Chamado ---------- */
const opcoesUsina=atual=>'<option value="">Escolha a usina</option>'+data.usinas.map(u=>'<option value="'+esc(u.id)+'"'+(u.id===atual?' selected':'')+'>'+esc(nomeUs(u)+(u.cidade?' · '+u.cidade:'')+(u.monitId?'':' (fora do monitoramento)'))+'</option>').join('');
const linkMonitoring=us=>us?.monitId?'<a class="button" href="/solar-monitoring/#usina-'+us.monitId+'">Ver no Solar Monitoring →</a>':'';
/* Motivos da APsystems em português, com o dicionário do Solar Monitoring (alertas.js). Motivo desconhecido: o texto original. */
const motivosAps=x=>globalThis.SolarAlertas?SolarAlertas.agruparAps(x.motivos.map(motivo=>({inversor:x.serial,motivo}))).map(g=>g.titulo):x.motivos;
/* O que os fabricantes dizem agora: o defeito de cada serial deste chamado (APsystems) e os alertas abertos da usina (SolarEdge). */
function defeitosHtml(usinaId,texto){const l=(data.sugestoes[usinaId]||[]).filter(x=>G.seriais(texto).includes(x.serial));if(!l.length)return '';
 return '<div class="g-defeitos"><p class="hint">Defeito apontado pela APsystems (e-mail de '+dataBr(l[0].data)+'):</p><ul>'+l.map(x=>'<li><b>'+esc(x.serial)+'</b>: '+esc(motivosAps(x).join('; '))+'</li>').join('')+'</ul></div>';}
function alertasHtml(usinaId){const l=(data.alertas?.[usinaId]||[]).map(a=>globalThis.SolarMonitoring?SolarMonitoring.traduzirAlerta(a):{titulo:a.tipo,desde:String(a.aberto_em).slice(0,10),detalhes:[a.componente,a.serial].filter(Boolean).join(' · '),fazer:'',impacto:a.impacto??0}).sort((a,b)=>b.impacto-a.impacto);if(!l.length)return '';
 return '<div class="g-defeitos"><h3>Alertas abertos na SolarEdge nesta usina</h3><ul>'+l.map(a=>'<li><b>'+esc(a.titulo)+'</b>, desde '+dataBr(a.desde)+'<span class="tiny">'+esc(a.detalhes)+(a.ultima?' · Última ocorrência em '+dataBr(a.ultima):'')+'</span>'+esc(a.fazer)+'</li>').join('')+'</ul></div>';}
/* Microinversores que o e-mail diário da APsystems aponta nesta usina: um clique preenche o serial. */
function sugestoesHtml(usinaId,texto){const l=(data.sugestoes[usinaId]||[]).filter(x=>!G.seriais(texto).includes(x.serial));if(!l.length)return '';
 return '<div class="g-sugestoes"><p class="hint">Apontados pela APsystems em '+dataBr(l[0].data)+'. Clique para preencher:</p>'+l.slice(0,24).map(x=>'<button type="button" data-sugestao="'+esc(x.serial)+'"><b>'+esc(x.serial)+'</b> <span class="tiny">'+esc(motivosAps(x).join('; '))+'</span></button>').join('')+(l.length>24?'<p class="hint">E mais '+(l.length-24)+'. Veja a lista completa na ficha do Solar Monitoring.</p>':'')+'</div>';}
const campoSerial=(attr,texto)=>'<label>Serial com defeito<textarea '+attr+' rows="'+Math.min(6,Math.max(1,Math.ceil(String(texto||'').length/34)))+'" maxlength="400" autocomplete="off" placeholder="12 a 15 dígitos; vários, separados por vírgula">'+esc(texto)+'</textarea></label>';
function avisoSerial(texto,letras){const ruins=G.seriais(texto).filter(s=>!G.serialValido(s,letras));return ruins.length?'<p class="dist-aviso">Confira '+(ruins.length>1?'os seriais ':'o serial ')+esc(ruins.join(', '))+': o esperado é de 12 a 15 dígitos.</p>':'';}
const linhaChamado=c=>'<li><button type="button" class="link" data-abrir="'+esc(c.id)+'">Chamado '+esc(G.codigo(c))+'</button> '+pillEtapa(c)+' <span class="tiny">'+esc(ORIGENS[c.origem]+' · '+(c.status||'—')+' · aberto em '+dataBr(c.datas.abertura))+(c.serialDefeito?' · '+esc(serialCurto(c)):'')+'</span></li>';
function chamadosDaUsina(id){return data.chamados.filter(c=>c.usinaId===id).sort((a,b)=>(G.etapa(a)===5)-(G.etapa(b)===5)||String(b.datas.abertura||'').localeCompare(String(a.datas.abertura||'')));}

function renderNovo(host){const us=usinaById(novo.usinaId),abertos=us?chamadosDaUsina(us.id).filter(c=>G.etapa(c)<5):[];
 host.innerHTML='<section class="panel"><h2>Novo chamado</h2><p class="hint">Ele nasce também no Solar Monitoring, para a equipe toda. A mesma usina pode ter vários chamados ao mesmo tempo.</p>'+
  '<div class="settings-grid"><label>Usina<select data-novo="usinaId">'+opcoesUsina(novo.usinaId)+'</select></label>'+
  '<label>Com quem é o chamado<select data-novo="origem">'+opcoes(Object.entries(ORIGENS),novo.origem)+'</select></label>'+
  field('Número (se já tiver)','data-novo="casoFabricante"',novo.casoFabricante,'text','maxlength="40" autocomplete="off"')+field('Data da visita / abertura','data-novo="abertura"',novo.abertura,'date','max="'+G.hojeIso()+'"')+campoSerial('data-novo="serialDefeito"',novo.serialDefeito)+'</div>'+
  avisoSerial(novo.serialDefeito,novo.origem==='solaredge')+sugestoesHtml(novo.usinaId,novo.serialDefeito)+
  (abertos.length?'<div class="dist-aviso">Esta usina já tem '+abertos.length+(abertos.length>1?' chamados abertos':' chamado aberto')+'. Confira se não é o mesmo problema:<ul class="g-lista">'+abertos.map(linhaChamado).join('')+'</ul></div>':'')+
  (novo.erro?'<div class="g-problema" role="alert"><p><strong>'+esc(novo.erro)+'</strong></p>'+(novo.outro&&chamadoById(novo.outro)?'<button type="button" data-abrir="'+esc(novo.outro)+'">Abrir aquele chamado</button>':'')+'</div>':'')+
  '<div class="actions"><button class="primary" data-action="criar-chamado">Abrir chamado</button><button class="ghost" data-action="cancelar-novo">Cancelar</button></div></section>';}

/* Visitas: várias por chamado ou direto na usina. Só registram; as datas e o ressarcimento do chamado não mudam. */
function visitasHtml(lista,chave,titulo,botao){const ordem=lista.slice().sort((a,b)=>String(b.data).localeCompare(String(a.data))||b.id-a.id);
 return '<section class="panel"><h2>'+titulo+(ordem.length?' <span class="tiny">('+ordem.length+')</span>':'')+'</h2>'+(ordem.length?'<ol class="g-visitas">'+ordem.map(v=>{const c=chave[0]==='u'&&chamadoById(v.chamadoId);return '<li><div><strong>'+dataBr(v.data)+'</strong>'+(v.tecnico?' · '+esc(v.tecnico):'')+(c?' · <button type="button" class="link" data-abrir="'+esc(c.id)+'">chamado '+esc(G.codigo(c))+'</button>':'')+'<p>'+esc(v.resumo)+'</p></div><button type="button" class="ghost" data-action="excluir-visita" data-visita="'+v.id+'" aria-label="Excluir a visita de '+dataBr(v.data)+'">Excluir</button></li>';}).join('')+'</ol>':'<p class="muted">Nenhuma visita registrada.</p>')+
  '<details class="g-form" data-det="visita-'+esc(chave)+'"><summary>'+botao+'</summary><div class="settings-grid">'+campoRas('Data da visita','v-data-'+chave,G.hojeIso(),'date','max="'+G.hojeIso()+'"')+campoRas('Quem foi','v-tec-'+chave,'','text','maxlength="120" autocomplete="off"')+'</div><label>O que foi feito ou constatado<textarea data-ras="v-res-'+esc(chave)+'" rows="3" maxlength="1500">'+esc(ras['v-res-'+chave]||'')+'</textarea></label><div class="actions"><button type="button" class="primary" data-action="salvar-visita" data-chave="'+esc(chave)+'">Registrar visita</button></div></details></section>';}

function emailsHtml(ch){const l=emails.get(ch.id);if(!l)return '<p class="hint">Carregando…</p>';if(l.erro)return '<p class="hint">Não foi possível carregar os e-mails.</p>';
 return l.length?'<ul class="g-emails">'+l.map(m=>'<li><strong>'+esc(m.assunto||'Sem assunto')+'</strong><span class="tiny">'+esc(new Date(m.recebido_em).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})+' · '+(m.remetente||''))+'</span>'+(m.resumo?'<p>'+esc(m.resumo)+'</p>':'')+'</li>').join('')+'</ul>':'<p class="hint">Nenhum e-mail do fabricante neste chamado ainda.</p>';}
async function carregarEmails(ch){if(emails.has(ch.id))return;emails.set(ch.id,null);const s=store;let l;try{l=await s.emails(ch.id);}catch(e){l={erro:true};}if(s!==store)return;emails.set(ch.id,l);const el=document.querySelector('[data-emails="'+CSS.escape(ch.id)+'"]');if(el)el.innerHTML=emailsHtml(ch);if(l.erro)emails.delete(ch.id);}
function campoStatus(ch){const lista=!ch.status||STATUS.includes(ch.status)?STATUS:[ch.status,...STATUS];
 return '<label>Status no fabricante<select data-ch="status">'+lista.map(s=>'<option'+(s===ch.status?' selected':'')+'>'+esc(s)+'</option>').join('')+'<option value="'+OUTRO+'">Outro status…</option></select></label><label data-outro hidden>Escreva o status<input data-ch-outro maxlength="120" autocomplete="off"></label>';}

function renderChamado(){const host=document.querySelector('[data-page=chamado]');if(novo){renderNovo(host);return;}const ch=chamadoById(sel.chamado);
 if(!ch){host.innerHTML='<div class="panel empty-state"><svg class="igi" width="40" height="40" aria-hidden="true"><use href="/assets/icons/sprite.svg?v=1.10.124#troca"/></svg><h2>Escolha um chamado</h2><p class="muted">Clique num chamado na lista ao lado ou no Painel, ou abra um novo para um equipamento com defeito.</p><div class="actions"><button class="primary" data-action="novo-chamado">+ Novo chamado</button></div></div>';return;}
 const us=usinaById(ch.usinaId),r=G.ressarcimento(ch,data,us),n=G.etapa(ch),m=modeloById(ch.modeloId),porEntrada=G.potenciaPorEntrada(m||{potenciaKw:ch.potenciaKw,entradas:1}),letras=G.usaLetras(ch);
 const pot=G.num(ch.potenciaKw),afet=G.num(ch.potenciaAfetadaKw),modo=afet===null?'':pot!==null&&Math.abs(afet-pot)<1e-6?'total':porEntrada!==null&&Math.abs(afet-porEntrada)<1e-6&&(m&&m.entradas>1)?'entrada':'outra';
 const disponiveis=data.equipamentos.filter(e=>e.status==='BACKUP_DISPONIVEL'),semTroca=n===5&&!ch.datas.conclusao,k='c'+ch.id;
 let h=problemaHtml(ch)+'<div class="panel g-cabecalho"><div class="section-title"><div><h2>Chamado '+esc(G.codigo(ch))+'</h2><p class="hint">'+esc(us?[nomeUs(us),us.cliente,us.cidade].filter(Boolean).join(' · '):'Escolha a usina')+'</p></div>'+pillEtapa(ch)+'</div>'+
  (semTroca?'<p class="hint">Encerrado em '+dataBr(ch.encerradoEm)+', sem troca registrada aqui.</p>':'<ol class="g-etapas" aria-label="Etapas do chamado">'+G.ETAPAS.map(([i,t])=>'<li class="'+(i<n||n===5?'feita':i===n?'atual':'')+'"><span>'+(i<n||n===5?'✓':i)+'</span>'+esc(t)+'</li>').join('')+'</ol>')+
  (n===5&&ch.aberto?'<p class="dist-aviso">A troca foi concluída, mas o fabricante escreveu depois e o chamado voltou a ficar aberto. Confira o status abaixo e encerre se estiver tudo certo.</p>':'')+
  '<div class="actions">'+linkMonitoring(us)+(ch.aberto?'<button data-action="encerrar-chamado">Encerrar chamado</button>':'')+'</div>'+(ch.atualizadoPor?'<p class="tiny">Última mudança: '+esc(new Date(ch.atualizadoEm).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})+' por '+ch.atualizadoPor)+'</p>':'')+'</div>';
 /* 1. Usina e equipamento */
 h+='<section class="panel"><h2>1. Usina e equipamento</h2><div class="settings-grid"><label>Usina<select data-ch="usinaId">'+opcoesUsina(ch.usinaId)+'</select></label>'+
  '<label>Modelo<select data-ch="modeloId"><option value="">Escolha o modelo</option>'+data.modelos.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===ch.modeloId?'selected':'')+'>'+esc(x.marca+' '+x.modelo+' · '+G.fmt(G.num(x.potenciaKw),2)+' kW')+'</option>').join('')+'</select></label>'+campoSerial('data-ch="serialDefeito"',ch.serialDefeito)+'</div>'+
  avisoSerial(ch.serialDefeito,letras)+defeitosHtml(ch.usinaId,ch.serialDefeito)+sugestoesHtml(ch.usinaId,ch.serialDefeito)+
  '<h3>Potência afetada</h3><div class="g-opcoes" role="group" aria-label="Potência afetada">'+
  (pot!==null?'<button type="button" data-potencia="total" aria-pressed="'+(modo==='total')+'">Equipamento inteiro · '+G.fmt(pot,2)+' kW</button>':'')+
  (m&&m.entradas>1&&porEntrada!==null?'<button type="button" data-potencia="entrada" aria-pressed="'+(modo==='entrada')+'">1 entrada de '+m.entradas+' · '+G.fmt(porEntrada,3)+' kW</button>':'')+
  '<label class="g-outra">Outra (kW)<input data-ch="potenciaAfetadaKw" inputmode="decimal" value="'+esc(val(ch.potenciaAfetadaKw))+'" placeholder="ex.: 0,5"></label></div>'+
  (pot===null?'<p class="hint">Escolha o modelo para o site preencher a potência. Modelos novos entram em Ajustes.</p>':G.seriais(ch.serialDefeito).length>1?'<p class="hint">Este chamado tem '+G.seriais(ch.serialDefeito).length+' equipamentos: em "Outra", informe a potência parada somada.</p>':'')+'</section>';
 /* 2. Fabricante */
 h+='<section class="panel"><h2>2. Fabricante</h2><div class="settings-grid">'+(ch.casoFabricante?'<div class="g-fixo"><span>Origem</span><strong>'+esc([ORIGENS[ch.origem],ch.painel].filter(Boolean).join(', '))+'</strong></div>':'<label>Origem<select data-ch="origem">'+opcoes(Object.entries(ORIGENS),ch.origem)+'</select></label>')+
  field('Número do caso','data-ch="casoFabricante"',ch.casoFabricante,'text','maxlength="40" autocomplete="off"')+field('Data de abertura do caso','data-data="caso"',ch.datas.caso,'date')+campoStatus(ch)+'</div>'+
  (us?.fonte==='solaredge'?alertasHtml(ch.usinaId):'')+(ch.resumo||ch.assunto?'<h3>O que o fabricante diz</h3>'+(ch.ultimoEmailEm?'<p class="hint">Última mensagem do fabricante em '+dataBr(ch.ultimoEmailEm)+'.</p>':'')+'<p class="g-resumo">'+esc(ch.resumo||ch.assunto)+'</p>':'')+
  '<details data-det="emails-'+esc(ch.id)+'"><summary>Últimos e-mails do fabricante</summary><div data-emails="'+esc(ch.id)+'">'+emailsHtml(ch)+'</div></details>'+
  '<div class="actions">'+(ch.origem==='ecori'?'<a class="button" href="https://chat.mousemate.app/ecori-chamados" target="_blank" rel="noopener noreferrer">Abrir portal da Ecori</a>':'')+'<button class="primary" data-action="dossie-pdf">Dossiê PDF para o fabricante</button></div><p class="hint">O dossiê leva equipamento, usina, testes, datas e as fotos. Não leva visitas, anotações internas nem o ressarcimento.</p></section>';
 h+=visitasHtml(data.visitas.filter(v=>v.chamadoId===ch.id),k,'3. Visitas técnicas','+ Registrar visita');
 /* 4. Testes e fotos */
 h+='<section class="panel"><h2>4. Testes e fotos</h2><div class="g-testes">'+G.TESTES.map(([i,t])=>'<label class="check"><input type="checkbox" data-teste="'+i+'" '+(ch.testes[i]?'checked':'')+'> <b>'+i.slice(1)+'</b> '+esc(t)+'</label>').join('')+'</div>'+
  '<label class="check g-perda"><input type="checkbox" data-ch-bool="perdaGeracao" '+(ch.perdaGeracao?'checked':'')+'> Perda de geração confirmada nos testes (libera instalar um backup)</label>'+
  '<div class="settings-grid">'+field('Abertura (início da perda)','data-data="abertura"',ch.datas.abertura,'date')+'</div><p class="hint">É a data de onde o ressarcimento começa a contar. Registrar visitas não muda essa data.</p>'+fotosHtml(ch)+'</section>';
 /* 5. Backup */
 h+='<section class="panel"><h2>5. Backup</h2>'+(ch.backupId?'<p>Backup instalado: <strong>'+esc(ch.serialBackup)+'</strong> em '+dataBr(ch.datas.backup)+'. Ele volta sozinho ao estoque na troca final.</p><div class="actions"><button class="ghost" data-action="retirar-backup">Desfazer (voltou ao estoque)</button></div>':
  ch.datas.conclusao?'<p class="hint">'+(ch.serialBackup?'O backup '+esc(ch.serialBackup)+' ficou na usina desde '+dataBr(ch.datas.backup)+' e voltou ao estoque.':'Nenhum backup foi usado.')+'</p>':
  !ch.perdaGeracao?'<p class="hint">Só quando a perda de geração foi confirmada nos testes (marque acima).</p>':
  disponiveis.length?'<div class="settings-grid"><label>Backup disponível<select data-ras="bk-eq-'+k+'">'+opcoes(disponiveis.map(e=>[esc(e.id),esc(e.serial+' · '+(e.marca||'')+' '+(e.modelo||''))]),ras['bk-eq-'+k])+'</select></label>'+campoRas('Data da instalação','bk-data-'+k,G.hojeIso(),'date')+'</div><div class="actions"><button class="primary" data-action="instalar-backup">Instalar backup</button></div>':
  '<p class="hint">Nenhum backup disponível. <a href="#estoque">Cadastrar no estoque</a></p>')+'</section>';
 /* 6. Depósito */
 h+='<section class="panel"><h2>6. Peça no depósito</h2><div class="settings-grid">'+field('Data de retirada / chegada ao depósito','data-data="deposito"',ch.datas.deposito,'date')+'<label>Destino<select data-ch="destino"><option value="GARANTIA" '+(ch.destino==='GARANTIA'?'selected':'')+'>Garantia / RMA</option><option value="SUCATA" '+(ch.destino==='SUCATA'?'selected':'')+'>Sucata</option></select></label></div><div class="actions g-etiqueta"><label class="g-pos">Começar na etiqueta nº<input id="g-pos-chamado" data-ras="pos-ch" type="number" min="1" max="24" value="'+esc(ras['pos-ch']||1)+'" inputmode="numeric"></label><button data-action="etiqueta-chamado">Etiqueta da peça (A4)</button></div><p class="hint">Folha A4 adesiva 3 × 8 (70 × 37 mm), com QR do serial, uma etiqueta por serial. Folha já usada: diga em qual etiqueta começar (1 a 24, contando da esquerda para a direita).</p></section>';
 /* 7. Troca final */
 h+='<section class="panel"><h2>7. Troca final</h2>'+(ch.datas.conclusao?'<p>Troca concluída em '+dataBr(ch.datas.conclusao)+'. Serial novo ativo na usina: <strong>'+esc(ch.serialNovo)+'</strong>.</p>':
  '<div class="settings-grid"><label>Serial do equipamento novo<textarea data-ras="sn-'+k+'" rows="1" autocomplete="off" placeholder="'+(letras?'como na etiqueta':'12 a 15 dígitos')+'; vários, separados por vírgula">'+esc(ras['sn-'+k]||'')+'</textarea></label>'+campoRas('Data da troca','sn-data-'+k,G.hojeIso(),'date')+'</div><div class="actions"><button class="primary" data-action="concluir-troca">Concluir troca</button></div><p class="hint">O serial novo fica ativo na usina, o backup, se houver, volta ao estoque e o chamado é encerrado também no Solar Monitoring.</p>')+'</section>';
 /* Ressarcimento */
 h+='<section class="panel"><h2>Ressarcimento da energia perdida</h2><div class="settings-grid">'+
  field('Fator de geração (kWh/kWp/dia)','data-ch="fator"',val(ch.fator),'text','inputmode="decimal" placeholder="'+esc(val(G.num(us&&us.fator)??data.config.fatorPadrao))+(us&&us.fator!=null?' (da usina)':' (padrão)')+'"')+
  field('Tarifa (R$/kWh)','data-ch="tarifa"',val(ch.tarifa),'text','inputmode="decimal" placeholder="'+esc(us&&us.tarifa!=null?val(us.tarifa)+' (da usina)':'ex.: 1,15')+'"')+
  field('Carência (dias)','data-ch="carenciaDias"',val(ch.carenciaDias),'text','inputmode="numeric" placeholder="'+esc(String(data.config.carenciaDias))+'"')+'</div>'+
  '<div class="metrics g-metrics">'+[['Perda por dia',r.perdaDia===null?'—':G.fmt(r.perdaDia,2)+' kWh'],['Dias parados',r.parados===null?'—':String(r.parados)+(r.emAberto?' (até hoje)':'')],['Dias indenizáveis',r.diasIndenizaveis===null?'—':String(r.diasIndenizaveis)],['A receber',brl(r.valor)]].map(([a,v])=>'<div class="metric"><span>'+a+'</span><strong>'+v+'</strong></div>').join('')+'</div>'+
  '<p class="hint">'+(r.faltam.length?'Falta: '+esc(r.faltam.join(', '))+'. ':'')+(r.valor!==null?esc(r.diasIndenizaveis+' dias × '+G.fmt(r.perdaDia,2)+' kWh × R$ '+G.fmt(r.tarifa,4)+' = '+brl(r.valor)+'. '):'')+'A perda conta da abertura '+(r.ateBackup?'até a instalação do backup':semTroca?'até o encerramento':'até a troca final')+', menos a carência (muda em Ajustes).</p></section>';
 h+='<section class="panel"><h2>Observações</h2><label>Anotações internas<textarea data-ch="observacoes" rows="3" maxlength="4000">'+esc(ch.observacoes)+'</textarea></label><p class="hint">Só a equipe vê, aqui no Replacement. Não vão para o dossiê nem para o Solar Monitoring.</p><div class="actions"><button class="danger" data-action="excluir-chamado">Excluir chamado</button></div></section>';
 host.innerHTML=h;carregarMiniaturas(ch);carregarEmails(ch);}

/* ---------- Fotos (só fotos, sem vídeo: decisão de 20/11/2026) ----------
   Ficam no armazenamento do Supabase, pasta privada "solar-replacement", em equipe/<chamado>/ (1.10.122):
   só vê quem pode ver o Solar Monitoring. Cada foto é reduzida no aparelho antes de enviar (cerca de 100 a 300 KB). */
const BUCKET='solar-replacement',MAX_FOTOS=20,urlsFotos=new Map();let enviandoFotos=false;
const TIPOS_FOTO={foto:'Foto do equipamento',print:'Print do monitoramento'};
function fotosHtml(ch){const fotos=ch.fotos||[];
 return '<div class="g-fotos"><h3>Fotos e print do monitoramento <span class="tiny">('+fotos.length+' de '+MAX_FOTOS+')</span></h3>'+
  '<p class="hint">Fotos do equipamento, da etiqueta com o serial, dos LEDs de erro e o print da tela do monitoramento (usina, ID e serial). Elas vão para o dossiê do fabricante.</p>'+
  '<div class="actions"><label class="file-button primary">Tirar foto ou escolher<input type="file" accept="image/*" capture="environment" multiple data-fotos-tipo="foto" hidden></label><label class="file-button">Print do monitoramento<input type="file" accept="image/*" multiple data-fotos-tipo="print" hidden></label></div>'+
  (enviandoFotos?'<p class="hint g-enviando">Enviando fotos…</p>':'')+
  (fotos.length?'<ul class="g-miniaturas">'+fotos.map(f=>'<li><img data-foto-img="'+esc(f.id)+'" alt="'+esc(TIPOS_FOTO[f.tipo]||'Foto')+'"'+(urlsFotos.has(f.path)?' src="'+esc(urlsFotos.get(f.path))+'"':'')+'><span class="tiny">'+esc(TIPOS_FOTO[f.tipo]||'Foto')+'</span><button type="button" class="ghost" data-action="apagar-foto" data-foto="'+esc(f.id)+'" aria-label="Apagar esta foto">Apagar</button></li>').join('')+'</ul>':'<p class="muted">Nenhuma foto ainda.</p>')+'</div>';}
async function carregarMiniaturas(ch){if(!ch||!db)return;const falta=(ch.fotos||[]).filter(f=>!urlsFotos.has(f.path)).map(f=>f.path);if(!falta.length)return;
 try{const r=await db.storage.from(BUCKET).createSignedUrls(falta,3600);if(r.error)throw r.error;for(const it of r.data||[])if(it.signedUrl)urlsFotos.set(it.path,it.signedUrl);
  for(const f of ch.fotos||[]){const img=document.querySelector('[data-foto-img="'+CSS.escape(f.id)+'"]');if(img&&urlsFotos.has(f.path))img.src=urlsFotos.get(f.path);}}catch(e){}}
/* Reduz a foto: lado maior até 1600 px, JPEG 0,72. Fotos de celular de 3-5 MB viram cerca de 150 a 300 KB. */
async function reduzirFoto(file){const url=URL.createObjectURL(file);try{const img=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(Error('Não foi possível abrir a imagem '+file.name+'.'));i.src=url;});
 const k=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
 return await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Não foi possível reduzir a imagem.')),'image/jpeg',0.72));}finally{URL.revokeObjectURL(url);}}
async function enviarFotos(files,tipo){const ch=chamadoById(sel.chamado);if(!ch||!files.length||!user)return;if(enviandoFotos){notify('Aguarde o envio das fotos anteriores.','warn');return;}
 const livres=MAX_FOTOS-(ch.fotos||[]).length;if(livres<=0){notify('Este chamado já tem '+MAX_FOTOS+' fotos. Apague alguma antes de enviar mais.','warn');return;}
 const s=store,lista=files.slice(0,livres);enviandoFotos=true;render();let ok=0;const erros=[];
 for(const [i,file] of lista.entries()){notify('Enviando foto '+(i+1)+' de '+lista.length+'…','warn');try{if(!/^image\//.test(file.type))throw Error(file.name+' não é uma imagem.');const blob=await reduzirFoto(file),id=G.uid(),path='equipe/'+ch.id+'/'+id+'.jpg';
  const r=await timeout(db.storage.from(BUCKET).upload(path,blob,{contentType:'image/jpeg',upsert:false}),60000);if(r.error)throw r.error;
  try{await s.salvarFoto(ch.id,{id,path,tipo,nome:file.name});}catch(e){await apagarFotos([path]);throw e;}ok++;}catch(e){erros.push(/bucket|not found/i.test(e.message||'')?'o espaço de fotos ainda não foi criado no Supabase':(e.message||'falha no envio'));}}
 enviandoFotos=false;if(s!==store)return;render();
 if(erros.length)notify((ok?ok+' foto(s) enviada(s). ':'')+'Não foi possível enviar '+erros.length+': '+[...new Set(erros)].join('; ')+'.','error');else notify(ok===1?'Foto enviada.':ok+' fotos enviadas.');}
async function apagarFotos(paths){if(!paths.length||!db)return;try{await db.storage.from(BUCKET).remove(paths);}catch(e){}for(const p of paths)urlsFotos.delete(p);}

function renderUsinas(){const host=document.querySelector('[data-page=usinas]'),us=usinaById(sel.usina),q=(ras['us-busca']||'').trim().toLowerCase();let h='';
 if(us){const id='data-us-id="'+esc(us.id)+'"',lista=chamadosDaUsina(us.id),idsCh=new Set(lista.map(c=>c.id));
  h+='<section class="panel"><div class="section-title"><div><h2>'+esc(us.nome||us.idMonitoramento||'Nova usina')+'</h2><p class="hint">'+esc([us.cidade,us.marca,us.kwp!=null?G.fmt(us.kwp,2)+' kWp':'',us.ecus.length?'ECU '+us.ecus.join(', '):''].filter(Boolean).join(' · ')||'Usina fora do monitoramento')+'</p></div>'+linkMonitoring(us)+'</div>'+
   '<h3>Chamados</h3>'+(lista.length?'<ul class="g-lista">'+lista.map(linhaChamado).join('')+'</ul>':'<p class="muted">Nenhum chamado nesta usina.</p>')+'<div class="actions"><button class="primary" data-action="novo-na-usina">+ Novo chamado nesta usina</button></div></section>'+
   visitasHtml(data.visitas.filter(v=>v.usinaId===us.id||idsCh.has(v.chamadoId)),'u'+us.id,'Linha do tempo de visitas','+ Registrar visita na usina')+
   '<section class="panel"><h2>Dados da usina</h2><div class="settings-grid">'+
   (us.monitId?'':field('Nome da usina','data-us="nome" '+id,us.nome,'text','maxlength="200"')+field('Identificação (se tiver)','data-us="idMonitoramento" '+id,us.idMonitoramento,'text','maxlength="120"'))+field('Cliente (se diferente do nome)','data-us="cliente" '+id,us.cliente,'text','maxlength="200" placeholder="'+esc(us.nome)+'"')+field('Marca dos equipamentos','data-us="marca" '+id,us.marca,'text','maxlength="80"')+
   (us.monitId?'':field('Potência da usina (kWp)','data-us="kwp" '+id,val(us.kwp),'text','inputmode="decimal"'))+field('Fator de geração (kWh/kWp/dia)','data-us="fator" '+id,val(us.fator),'text','inputmode="decimal" placeholder="'+esc(val(data.config.fatorPadrao))+' (padrão)"')+field('Tarifa (R$/kWh, com impostos)','data-us="tarifa" '+id,val(us.tarifa),'text','inputmode="decimal" placeholder="ex.: 1,15"')+
   '</div><label>Observações da usina<textarea data-us="observacoes" '+id+' rows="2" maxlength="2000">'+esc(us.observacoes)+'</textarea></label><p class="hint">'+(us.monitId?'Nome, cidade e potência vêm do Solar Monitoring. ':'')+'Fator: geração média por kWp por dia (ex.: 4,83). Tarifa: o preço do kWh da fatura do cliente. Os chamados desta usina usam esses valores, e cada chamado pode trocar.</p>'+(us.monitId?'':'<div class="actions"><button class="danger" data-action="excluir-usina">Excluir usina</button></div>')+'</section>';}
 const n=new Map();for(const c of data.chamados){const x=n.get(c.usinaId)||[0,0];x[G.etapa(c)<5?0:1]++;n.set(c.usinaId,x);}
 const lista=data.usinas.filter(u=>!q||[u.nome,u.cliente,u.cidade,u.idMonitoramento,u.ecus.join(' ')].join(' ').toLowerCase().includes(q)).sort((a,b)=>(n.get(b.id)?.[0]||0)-(n.get(a.id)?.[0]||0));
 h+='<div class="panel"><div class="section-title"><h2><svg class="igi" width="22" height="22" aria-hidden="true"><use href="/assets/icons/sprite.svg?v=1.10.124#usina"/></svg> Todas as usinas <span class="tiny">('+data.usinas.length+')</span></h2><button data-action="nova-usina">+ Usina fora do monitoramento</button></div>'+
  '<label class="g-busca">Buscar<input type="search" data-ras="us-busca" value="'+esc(ras['us-busca']||'')+'" placeholder="Usina, cliente, cidade ou ECU" autocomplete="off"></label>'+
  (lista.length?'<div class="table-wrap"><table class="g-table"><thead><tr><th>Usina</th><th>Cidade</th><th>Marca</th><th>kWp</th><th>Tarifa</th><th>Chamados</th></tr></thead><tbody>'+lista.map(u=>{const [a,f]=n.get(u.id)||[0,0];return '<tr data-usina-sel="'+esc(u.id)+'" class="g-linha'+(u.id===sel.usina?' ativa':'')+'"><td><button type="button" class="link">'+esc(nomeUs(u))+'</button>'+(u.cliente?'<div class="tiny">'+esc(u.cliente)+'</div>':'')+'</td><td>'+esc(u.cidade||'—')+'</td><td>'+esc(u.marca||'—')+'</td><td>'+G.fmt(u.kwp,2)+'</td><td>'+(u.tarifa!=null?'R$ '+G.fmt(u.tarifa,4):'—')+'</td><td>'+(a?'<strong>'+a+(a>1?' abertos':' aberto')+'</strong>':'')+(a&&f?', ':'')+(f?f+(f>1?' encerrados':' encerrado'):'')+(a||f?'':'—')+'</td></tr>';}).join('')+'</tbody></table></div>':'<p class="muted">Nenhuma usina com essa busca.</p>')+'</div>';
 host.innerHTML=h;}

function renderEstoque(){const host=document.querySelector('[data-page=estoque]'),lista=data.equipamentos.slice().sort((a,b)=>(b.backup-a.backup)||String(a.status).localeCompare(b.status));
 host.innerHTML='<section class="panel"><h2>Cadastrar equipamento de backup</h2><div class="settings-grid">'+field('Serial (12 a 15 dígitos)','id="g-eq-serial" data-ras="eq-serial"',ras['eq-serial'],'text','inputmode="numeric" autocomplete="off"')+
  '<label>Modelo<select id="g-eq-modelo" data-ras="eq-modelo">'+data.modelos.map(x=>'<option value="'+esc(x.id)+'"'+(x.id===ras['eq-modelo']?' selected':'')+'>'+esc(x.marca+' '+x.modelo)+'</option>').join('')+'</select></label></div><div class="actions"><button class="primary" data-action="novo-backup">Adicionar ao estoque</button></div></section>'+
  '<section class="panel"><h2>Equipamentos</h2>'+(lista.length?'<div class="table-wrap"><table class="g-table"><thead><tr><th>Serial</th><th>Modelo</th><th>Situação</th><th>Onde está</th><th></th></tr></thead><tbody>'+lista.map(e=>{const us=usinaById(e.usinaId),ch=chamadoById(e.chamadoId);return '<tr><td><strong>'+esc(e.serial)+'</strong>'+(e.backup?' <span class="g-pill e3">backup</span>':'')+'</td><td>'+esc((e.marca||'')+' '+(e.modelo||''))+'</td><td>'+esc(G.STATUS[e.status]||e.status)+'</td><td>'+esc(us?nomeUs(us):e.backup||e.status==='EM_GARANTIA'?'Estoque':'—')+(ch?'<div class="tiny">chamado '+esc(G.codigo(ch))+'</div>':'')+'</td><td>'+(e.status==='BACKUP_DISPONIVEL'?'<button class="ghost" data-action="excluir-equipamento" data-eq="'+esc(e.id)+'">Excluir</button>':'')+'</td></tr>';}).join('')+'</tbody></table></div>':'<p class="muted">Nenhum equipamento ainda. Cadastre os backups que ficam no estoque para instalar em campo.</p>')+'</section>'+
  (lista.some(e=>e.backup)?'<section class="panel"><h2>Etiquetas dos backups</h2><div class="actions g-etiqueta"><label class="g-pos">Começar na etiqueta nº<input id="g-pos-estoque" type="number" min="1" max="24" value="1" inputmode="numeric"></label><button data-action="etiquetas-estoque">Etiquetas de todos os backups (A4)</button></div><p class="hint">Uma etiqueta por backup do estoque, com QR do serial, na folha A4 adesiva 3 × 8.</p></section>':'');}

function renderAjustes(){const host=document.querySelector('[data-page=ajustes]'),c=data.config;
 host.innerHTML='<section class="panel"><h2>Regras do ressarcimento</h2><div class="settings-grid">'+field('Carência (dias)','data-cfg="carenciaDias"',val(c.carenciaDias),'text','inputmode="numeric"')+
  '<label>Até quando conta a perda<select data-cfg="contarAte"><option value="backup" '+(c.contarAte!=='troca'?'selected':'')+'>Até a instalação do backup (padrão; sem backup, até a troca final)</option><option value="troca" '+(c.contarAte==='troca'?'selected':'')+'>Até a troca final, mesmo com backup instalado</option></select></label>'+
  field('Fator de geração padrão (kWh/kWp/dia)','data-cfg="fatorPadrao"',val(c.fatorPadrao),'text','inputmode="decimal"')+'</div><p class="hint">Valem para todos os chamados que não têm valor próprio. Padrão definido em 20/11/2026: carência de 30 dias para todos e perda contada até a instalação do backup, quando a usina volta a gerar.</p></section>'+
  importacaoHtml()+'<section class="panel"><div class="section-title"><h2>Modelos de equipamento</h2><button data-action="novo-modelo">+ Modelo</button></div><p class="hint">A potência e o número de entradas preenchem a potência afetada no chamado (equipamento inteiro ou uma entrada).</p><div class="table-wrap"><table class="g-table g-modelos"><thead><tr><th>Marca</th><th>Modelo</th><th>Tipo</th><th>Potência (kW)</th><th>Entradas</th><th></th></tr></thead><tbody>'+
  data.modelos.map(m=>{const id='data-mod-id="'+esc(m.id)+'"';return '<tr><td><input data-mod="marca" '+id+' value="'+esc(m.marca)+'" aria-label="Marca"></td><td><input data-mod="modelo" '+id+' value="'+esc(m.modelo)+'" aria-label="Modelo"></td><td><select data-mod="tipo" '+id+' aria-label="Tipo">'+Object.entries(G.TIPOS).map(([k,t])=>'<option value="'+k+'" '+(m.tipo===k?'selected':'')+'>'+t+'</option>').join('')+'</select></td><td><input data-mod="potenciaKw" '+id+' inputmode="decimal" value="'+esc(val(m.potenciaKw))+'" aria-label="Potência em kW"></td><td><input data-mod="entradas" '+id+' inputmode="numeric" value="'+esc(val(m.entradas))+'" aria-label="Entradas"></td><td><button class="ghost" data-action="excluir-modelo" data-mod-id="'+esc(m.id)+'">Excluir</button></td></tr>';}).join('')+'</tbody></table></div></section>';}

/* ---------- Documentos e importação (1.10.105) ---------- */
const carregarJspdf=()=>lib('gerador PDF',['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'],()=>!!window.jspdf);
const carregarQr=()=>lib('gerador de QR',['https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js','https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'],()=>typeof window.qrcode==='function');
const nomeArquivo=s=>String(s||'').replace(/[\\/:*?"<>|]/g,'').trim();
const posicao=id=>{const v=Math.floor(Number(($(id)||{}).value));return v>=1&&v<=24?v:1;};
async function fotoParaPdf(f){const url=urlsFotos.get(f.path);if(!url)return null;const blob=await timeout(fetch(url).then(r=>{if(!r.ok)throw Error('foto');return r.blob();}),30000);
 const dataUrl=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(blob);});
 const dim=await new Promise(ok=>{const i=new Image();i.onload=()=>ok({w:i.naturalWidth,h:i.naturalHeight});i.onerror=()=>ok({w:4,h:3});i.src=dataUrl;});
 return {tipo:TIPOS_FOTO[f.tipo]||'Foto',dataUrl,w:dim.w,h:dim.h};}
async function gerarDossie(ch){await carregarJspdf();for(const f of ch.fotos||[])urlsFotos.delete(f.path);await carregarMiniaturas(ch); /* revisão R2b: links novos (os assinados valem 1 h) */const fotos=[];let falhas=0;
 for(const f of ch.fotos||[]){try{const x=await fotoParaPdf(f);if(x)fotos.push(x);else falhas++;}catch(e){falhas++;}}
 if(falhas&&!fotos.length&&(ch.fotos||[]).length){notify('Não consegui baixar as fotos. Confira a conexão e tente de novo.','error');return;}
 const doc=SolarReplacementDocs.dossie({ch:{...ch,codigo:G.codigo(ch)},us:usinaById(ch.usinaId),testes:G.TESTES,etapa:G.etapaTexto(ch),fotos});
 doc.save(nomeArquivo('Dossie garantia - chamado '+G.codigo(ch)+' - '+serialCurto(ch))+'.pdf');notify(falhas?'Dossiê gerado sem '+falhas+' foto(s) que não baixaram.':'Dossiê gerado.',falhas?'warn':'success');}
function itemEtiqueta(eq,ch,us,serial){return {titulo:ch?'Chamado '+G.codigo(ch):'Backup do estoque',serial:eq?G.soSerial(eq.serial):serial,
 linhas:[[eq?eq.marca:ch.marca,eq?eq.modelo:ch.modelo].filter(Boolean).join(' '),us?'Usina '+nomeUs(us)+(us.cliente?' · '+us.cliente:''):'',ch?(ch.destino==='SUCATA'?'Destino: sucata':'Destino: garantia')+(ch.casoFabricante?' · caso '+ch.casoFabricante:''):'',ch&&ch.datas.deposito?'Depósito '+dataBr(ch.datas.deposito):'']};}
let gerandoEtiquetas=false;
async function gerarEtiquetas(itens,inicio,nome){if(gerandoEtiquetas)return;gerandoEtiquetas=true;const bs=[...document.querySelectorAll('[data-action=etiqueta-chamado],[data-action=etiquetas-estoque]')];bs.forEach(b=>b.disabled=true); /* revisão M2 */
 try{await carregarJspdf();await carregarQr();SolarReplacementDocs.etiquetas(itens,inicio).save(nomeArquivo(nome)+'.pdf');notify(itens.length===1?'Etiqueta gerada.':itens.length+' etiquetas geradas.');}finally{gerandoEtiquetas=false;bs.forEach(b=>b.disabled=false);}}
/* Importação de planilha de garantias: lê, mostra o resumo e só grava quando a pessoa confirma. */
let importacao=null;
function importacaoHtml(){return '<section class="panel"><h2>Importar planilha de garantias</h2><p class="hint">XLSX ou CSV com uma linha de títulos. Colunas reconhecidas: Usina (ID do monitoramento ou nome), Cliente, Serial, Modelo, Data da visita, Caso, Data do caso, Depósito, Destino, Serial novo, Data da troca, Observações. Só a coluna Serial é obrigatória. Chamados com serial ou caso repetido ficam de fora. O que entrar vale para a equipe toda e aparece no Solar Monitoring.</p>'+
 '<div class="actions"><label class="file-button primary">Escolher planilha<input type="file" accept=".xlsx,.csv,text/csv" data-importar-garantias hidden></label><button class="ghost" data-action="modelo-garantias">Baixar modelo (CSV)</button></div>'+
 (importacao?.feito?'<div class="g-import"><p><strong>'+esc(importacao.feito)+'</strong></p><ul>'+importacao.erros.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul><div class="actions"><button class="ghost" data-action="cancelar-importacao">Entendi</button></div></div>':importacao?'<div class="g-import"><p><strong>'+esc(importacao.nome)+'</strong>: '+importacao.res.novos+' chamado(s) novo(s)'+(importacao.res.usinasNovas?', '+importacao.res.usinasNovas+' usina(s) nova(s)':'')+(importacao.res.trocas?', '+importacao.res.trocas+' troca(s) concluída(s)':'')+'.</p>'+
  (importacao.res.ignorados.length?'<details><summary>'+importacao.res.ignorados.length+' linha(s) de fora</summary><ul>'+importacao.res.ignorados.slice(0,50).map(x=>'<li>Linha '+x.linha+': '+esc(x.motivo)+'</li>').join('')+'</ul></details>':'')+
  '<div class="actions">'+(importacao.res.novos?'<button class="primary" data-action="confirmar-importacao">Importar '+importacao.res.novos+' chamado(s)</button>':'')+'<button class="ghost" data-action="cancelar-importacao">Cancelar</button></div></div>':'')+'</section>';}
/* Grava linha por linha pelas mesmas funções da tela; o que o banco recusar é listado e não para o resto. */
async function importar(botao){const s=store,r=G.importarGarantias({...G.clone(data)},importacao.linhas),erros=[],ids=new Map();let ok=0;botao.disabled=true;
 const tenta=async(rotulo,f)=>{try{await f();return true;}catch(e){erros.push(rotulo+': '+e.message);return false;}};
 for(const [i,c] of r.lista.entries()){if(s!==store)return;salvo('Importando '+(i+1)+' de '+r.lista.length+'…');const nova=r.usinas.find(u=>u.id===c.usinaId);
  await tenta('Serial '+c.serialDefeito,async()=>{let usinaId=c.usinaId;
   if(nova){if(!ids.has(nova.id)){const u=s.novaUsina();for(const k of ['idMonitoramento','nome','cliente'])s.mudar('usina',u,k,nova[k]);await s.gravar();ids.set(nova.id,u.id);}usinaId=ids.get(nova.id);}
   const n=await s.novoChamado({usinaId,origem:c.origem,casoFabricante:c.casoFabricante,serialDefeito:c.serialDefeito,modeloId:c.modeloId,marca:c.marca,modelo:c.modelo,tipo:c.tipo,potenciaKw:c.potenciaKw,potenciaAfetadaKw:c.potenciaAfetadaKw,destino:c.destino,observacoes:c.observacoes,'datas.abertura':c.datas.abertura,'datas.caso':c.datas.caso,'datas.deposito':c.datas.deposito});ok++;
   if(c.datas.conclusao)await s.concluirTroca(n.id,[c.serialNovo],c.datas.conclusao);});}
 if(s!==store)return;importacao=erros.length?{...importacao,feito:ok+' chamado(s) importado(s). Não entraram por completo:',erros}:null;salvo('Salvo ✓ às '+agora());render();notify(ok+' chamado(s) importado(s).'+(erros.length?' '+erros.length+' com problema: veja em Ajustes.':''),erros.length?'error':'success');}
function linhasCsv(txt){const s=String(txt).replace(/^\ufeff/,''),prim=s.split(/\r?\n/)[0]||'',sep=(prim.match(/;/g)||[]).length>=(prim.match(/,/g)||[]).length?';':',',out=[];let row=[],cel='',q=false;
 for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='"'){if(s[i+1]==='"'){cel+='"';i++;}else q=false;}else cel+=c;}
  else if(c==='"')q=true;else if(c===sep){row.push(cel);cel='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;row.push(cel);out.push(row);row=[];cel='';}else cel+=c;}
 if(cel||row.length){row.push(cel);out.push(row);}return out;}
async function lerPlanilha(file){if(!file)return;if(file.size>5*1024*1024){notify('Planilha acima de 5 MB.','error');return;}
 try{let linhas;if(/\.csv$/i.test(file.name)||file.type==='text/csv')linhas=linhasCsv(await file.text());
  else{/* o leitor do Budget devolve cada aba como texto: linhas por \n, células por \t */const abas=(await SolarBudgetXlsx.read(file)).map(x=>String(x.text||'').split('\n').map(r=>r.split('\t'))),aba=abas.find(rs=>rs.slice(0,20).some(r=>r.some(v=>/serial|s[eé]rie/i.test(v))))||abas[0];linhas=aba||[];}
  const copia=G.clone(data),res=G.importarGarantias(copia,linhas);importacao={nome:file.name,linhas,res,gen:generation};render();}
 catch(e){importacao=null;notify(e.message||'Não foi possível ler a planilha.','error');render();}}
document.addEventListener('change',e=>{const t=e.target;if(t.dataset&&t.dataset.importarGarantias!==undefined&&store){const f=t.files&&t.files[0];t.value='';lerPlanilha(f);}});

/* ---------- Mudanças ---------- */
const NUM_CH=new Set(['potenciaAfetadaKw','fator','tarifa','carenciaDias']),NUM_US=new Set(['kwp','fator','tarifa']),NUM_MOD=new Set(['potenciaKw','entradas']),NUM_CFG=new Set(['carenciaDias','fatorPadrao']);
function aviseNumero(t,v){if(t.value.trim()&&v===null){notify('Número inválido: '+t.value+'. Use, por exemplo, 1,25.','warn');if(window.IGFalta)IGFalta.marcar(t,'Número inválido.');return true;}return false;}
document.addEventListener('input',e=>{const t=e.target;if(!store)return;if(t.dataset.ras!==undefined){ras[t.dataset.ras]=t.value;if(t.dataset.ras==='us-busca')renderDepois();}else if(t.dataset.novo!==undefined)novo[t.dataset.novo]=t.value;});
document.addEventListener('change',e=>{const t=e.target;if(!store)return;const ch=chamadoById(sel.chamado);
 if(t.type==='date'&&t.value&&t.value<'2000')return; /* ano ainda sendo digitado */
 if(t.dataset.ras!==undefined){ras[t.dataset.ras]=t.value;return;}
 if(t.dataset.novo!==undefined&&novo){novo[t.dataset.novo]=t.value;if(t.dataset.novo==='usinaId'){const u=usinaById(t.value);if(u)novo.origem=u.fonte==='solaredge'?'solaredge':'ecori';}if(t.dataset.novo!=='abertura'){novo.erro='';renderDepois();}return;}
 const muda=(k,v)=>store.mudar('chamado',ch,k,v),feito=()=>{if(t.matches('input,textarea'))t.defaultValue=t.value;mudou();};
 if(t.dataset.chOutro!==undefined&&ch){if(t.value.trim()){muda('status',t.value.trim());feito();}return;}
 if(t.dataset.ch!==undefined&&ch){const k=t.dataset.ch;let v=t.value.trim();if(NUM_CH.has(k)){v=G.num(v);if(aviseNumero(t,v))return;}
  if(k==='status'&&v===OUTRO){const c=t.closest('.settings-grid').querySelector('[data-outro]');c.hidden=false;c.querySelector('input').focus();return;}
  if(k==='carenciaDias'&&v!==null)v=Math.round(v);
  muda(k,k==='usinaId'||k==='modeloId'?v||null:v);
  if(k==='modeloId'){const m=modeloById(t.value);if(m){const antes=ch.potenciaKw;muda('marca',m.marca);muda('modelo',m.modelo);muda('tipo',m.tipo);muda('potenciaKw',G.num(m.potenciaKw));if(ch.potenciaAfetadaKw===null||ch.potenciaAfetadaKw===antes)muda('potenciaAfetadaKw',ch.potenciaKw);}}
  if(k==='casoFabricante'&&v&&!ch.datas.caso)muda('datas.caso',G.hojeIso());
  feito();return;}
 if(t.dataset.chBool!==undefined&&ch){muda(t.dataset.chBool,t.checked);mudou();return;}
 if(t.dataset.teste!==undefined&&ch){muda('testes.'+t.dataset.teste,t.checked);mudou();return;}
 if(t.dataset.data!==undefined&&ch){muda('datas.'+t.dataset.data,t.value||null);feito();return;}
 if(t.dataset.us!==undefined){const us=usinaById(t.dataset.usId);if(!us)return;const k=t.dataset.us;let v=t.value.trim();if(NUM_US.has(k)){v=G.num(v);if(aviseNumero(t,v))return;}store.mudar('usina',us,k,v);feito();return;}
 if(t.dataset.mod!==undefined){const m=modeloById(t.dataset.modId);if(!m)return;const k=t.dataset.mod;let v=t.value.trim();if(NUM_MOD.has(k)){v=G.num(v);if(aviseNumero(t,v))return;if(k==='entradas')v=Math.max(1,Math.round(v||1));}store.mudar('modelo',m,k,v);feito();return;}
 if(t.dataset.cfg!==undefined){const k=t.dataset.cfg;let v=t.value;if(NUM_CFG.has(k)){v=G.num(v);if(aviseNumero(t,v))return;if(k==='carenciaDias'&&v!==null)v=Math.round(v);}store.mudar('config',data.config,k,v);feito();return;}});
$('side-search').addEventListener('input',renderSide);
document.querySelector('.side-switch').addEventListener('click',e=>{const b=e.target.closest('[data-side-mode]');if(!b||!store)return;sideMode=b.dataset.sideMode;$('side-search').value='';
 const destino={chamados:tab()==='chamado'?'chamado':'painel',usinas:'usinas',estoque:'estoque'}[sideMode];if(tab()!==destino)location.hash=destino;else render();});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset&&t.dataset.sideFiltro){sideFiltro[t.dataset.sideFiltro]=t.value;renderSide();}});
document.addEventListener('toggle',e=>{if(e.target&&e.target.classList&&e.target.classList.contains('side-filters-box'))$('side-filters').dataset.aberto=e.target.open?'1':'0';},true);
document.addEventListener('change',e=>{const t=e.target;if(t.dataset&&t.dataset.fotosTipo){const files=[...t.files];t.value='';enviarFotos(files,t.dataset.fotosTipo);}});

document.addEventListener('click',e=>{if(!store)return; const ab=e.target.closest('[data-abrir]');if(ab){novo=null;sel.chamado=ab.dataset.abrir;if(tab()!=='chamado')location.hash='chamado';else render();irAoTopo();return;}
 const us=e.target.closest('[data-usina-sel]');if(us){sel.usina=us.dataset.usinaSel;render();return;}
 const su=e.target.closest('[data-side-usina]');if(su){sel.usina=su.dataset.sideUsina;if(tab()!=='usinas')location.hash='usinas';else render();return;}
 const se=e.target.closest('[data-side-estoque]');if(se){if(tab()!=='estoque')location.hash='estoque';else render();return;}
 if(e.target.closest('[data-side-limpar]')){sideFiltro.situacao='andamento';sideFiltro.ordem='recentes';renderSide();return;}
 const pot=e.target.closest('[data-potencia]');if(pot){const ch=chamadoById(sel.chamado),m=ch&&modeloById(ch.modeloId);if(!ch)return;store.mudar('chamado',ch,'potenciaAfetadaKw',pot.dataset.potencia==='total'?G.num(ch.potenciaKw):G.potenciaPorEntrada(m));mudou();return;}
 const sg=e.target.closest('[data-sugestao]');if(sg){const junta=t=>[...String(t||'').split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean),sg.dataset.sugestao].join(', ');if(novo){novo.serialDefeito=junta(novo.serialDefeito);render();}else{const c=chamadoById(sel.chamado);if(c){store.mudar('chamado',c,'serialDefeito',junta(c.serialDefeito));mudou();}}return;}
 const b=e.target.closest('[data-action]');if(!b)return;if(b.dataset.rpChamado){sel.chamado=b.dataset.rpChamado;novo=null;}const a=b.dataset.action,ch=chamadoById(sel.chamado),k=ch&&'c'+ch.id;
 try{
  if(a==='novo-chamado'){novoChamado();return;}
  if(a==='novo-na-usina'){novoChamado(sel.usina);return;}
  if(a==='cancelar-novo'){novo=null;render();return;}
  if(a==='criar-chamado'){criarChamado(b);return;}
  if(a==='fechar-problema'&&ch){store.problemas.delete(ch.id);render();return;}
  if(a==='usar-meu'&&ch){const p=store.problemas.get(ch.id);if(p){store.mudar('chamado',ch,p.campo,p.meu);store.problemas.delete(ch.id);mudou();}return;}
  if(a==='salvar-visita'){salvarVisita(b);return;}
  if(a==='excluir-visita'){const v=data.visitas.find(x=>x.id===Number(b.dataset.visita));if(v&&confirm('Excluir a visita de '+dataBr(v.data)+'? Não dá para desfazer.'))acao(b,s=>s.excluirVisita(v.id),'Visita excluída.');return;}
  if(a==='encerrar-chamado'&&ch){if(confirm('Encerrar o chamado '+G.codigo(ch)+(ch.datas.conclusao?'?':' sem registrar a troca?')+' Ele sai dos abertos também no Solar Monitoring e continua no Histórico.'+(ch.backupId?' O backup continua marcado como em uso nesta usina.':'')))acao(b,s=>s.encerrar(ch.id),'Chamado encerrado ✓');return;}
  if(a==='dossie-pdf'&&ch){b.disabled=true;gerarDossie(ch).catch(err=>notify(err.message,'error')).finally(()=>{b.disabled=false;});return;}
  if(a==='etiqueta-chamado'&&ch){const l=G.seriais(ch.serialDefeito).filter(s=>G.serialValido(s,G.usaLetras(ch)));if(!l.length){notify('Informe o serial com defeito antes da etiqueta.','warn');return;}gerarEtiquetas(l.map(s=>itemEtiqueta(null,ch,usinaById(ch.usinaId),s)),posicao('g-pos-chamado'),'Etiqueta chamado '+G.codigo(ch)).catch(err=>notify(err.message,'error'));return;}
  if(a==='etiquetas-estoque'){const l=data.equipamentos.filter(x=>x.backup);if(!l.length){notify('Nenhum backup no estoque.','warn');return;}gerarEtiquetas(l.map(x=>itemEtiqueta(x,null,usinaById(x.usinaId))),posicao('g-pos-estoque'),'Etiquetas backups').catch(err=>notify(err.message,'error'));return;}
  if(a==='modelo-garantias'){const csv='\ufeffUsina;Cliente;Serial;Modelo;Data da visita;Caso;Data do caso;Depósito;Destino;Serial novo;Data da troca;Observações\nIOGO;Fulano;703000123456;DS3-D;05/11/2026;LR-123456;06/11/2026;;Garantia;;;\n',u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),l=document.createElement('a');l.href=u;l.download='modelo-garantias.csv';l.click();setTimeout(()=>URL.revokeObjectURL(u),1000);return;}
  if(a==='cancelar-importacao'){importacao=null;render();return;}
  if(a==='confirmar-importacao'&&importacao){if(importacao.gen!==generation){importacao=null;render();return;}importar(b);return;}
  if(a==='abrir-chamado'){if(tab()!=='chamado')location.hash='chamado';else render();return;}
  if(a==='apagar-foto'&&ch){const f=(ch.fotos||[]).find(x=>x.id===b.dataset.foto);if(!f||!confirm('Apagar esta foto do chamado?'))return;acao(b,async s=>{await s.excluirFoto(ch.id,f.id);apagarFotos([f.path]);},'Foto apagada.');return;}
  if(a==='nova-usina'){e.preventDefault();novaUsina();return;}
  if(a==='excluir-usina'){const u=usinaById(sel.usina);if(!u||!confirm('Excluir a usina '+nomeUs(u)+'?'))return;acao(b,async s=>{await s.excluirUsina(u.id);sel.usina=null;},'Usina excluída.');return;}
  if(a==='instalar-backup'&&ch){const eq=document.querySelector('[data-ras="bk-eq-'+k+'"]').value;acao(b,s=>s.instalarBackup(ch.id,eq,ras['bk-data-'+k]||G.hojeIso()),'Backup instalado ✓ Ele volta sozinho ao estoque na troca final.');return;}
  if(a==='retirar-backup'&&ch){acao(b,s=>s.retirarBackup(ch.id),'Backup devolvido ao estoque ✓');return;}
  if(a==='concluir-troca'&&ch){const campo=document.querySelector('[data-ras="sn-'+k+'"]'),l=G.seriais(campo.value),letras=G.usaLetras(ch),falta=G.seriais(ch.serialDefeito).length-l.length;
   if(!l.length||l.some(s=>!G.serialValido(s,letras))){IGFalta.marcar(campo,letras?'Informe o serial novo, como na etiqueta.':'Informe o serial novo, de 12 a 15 dígitos.');return;}
   if(!confirm('Concluir a troca do chamado '+G.codigo(ch)+'? '+(falta>0?'ATENÇÃO: o chamado tem '+(falta+l.length)+' equipamentos com defeito e você informou '+l.length+' serial(is) novo(s). ':'')+'O chamado será encerrado também no Solar Monitoring.'))return;
   acao(b,async s=>{await s.concluirTroca(ch.id,l,ras['sn-data-'+k]||G.hojeIso());delete ras['sn-'+k];},'Troca concluída ✓ Chamado encerrado.');return;}
  if(a==='excluir-chamado'&&ch){excluirChamado(b,ch);return;}
  if(a==='novo-backup'){const s=$('g-eq-serial'),m=modeloById($('g-eq-modelo').value);if(!G.serialValido(s.value,G.usaLetras(m))){IGFalta.marcar(s,'Informe o serial, de 12 a 15 dígitos.');return;}acao(b,async x=>{await x.novoBackup(G.soSerial(s.value),m?.id);delete ras['eq-serial'];delete ras['eq-modelo'];},'Backup adicionado ao estoque ✓');return;}
  if(a==='excluir-equipamento'){const eq=data.equipamentos.find(x=>x.id===b.dataset.eq);if(!eq||!confirm('Excluir o equipamento '+eq.serial+' do estoque?'))return;acao(b,s=>s.excluirEquipamento(eq.id),'Equipamento excluído.');return;}
  if(a==='novo-modelo'){const m=store.novoModelo();render();document.querySelector('[data-mod="marca"][data-mod-id="'+m.id+'"]')?.focus();return;}
  if(a==='excluir-modelo'){acao(b,s=>s.excluirModelo(b.dataset.modId),'Modelo excluído.');return;}
 }catch(err){notify(err.message,'error');}});
async function excluirChamado(b,ch){if(!confirm('Excluir o chamado '+G.codigo(ch)+' para toda a equipe, também do Solar Monitoring? Não dá para desfazer. Para só tirar dos abertos e guardar o histórico, use Encerrar.'))return;
 const apagar=confirma=>async s=>{const fotos=await s.excluirChamado(ch.id,confirma);await apagarFotos(fotos.map(f=>f.path));if(sel.chamado===ch.id)sel.chamado=null;};
 let doFabricante=false;const ok=await acao(b,async s=>{try{await apagar(false)(s);}catch(e){if(!/do fabricante/.test(e.message))throw e;doFabricante=true;}},'');
 if(ok&&!doFabricante){notify('Chamado excluído.');return;}
 if(doFabricante&&confirm('Este chamado veio do fabricante ('+ORIGENS[ch.origem]+'). Encerrar preserva o histórico; se excluir, os próximos e-mails podem criar o chamado de novo, sem o que foi preenchido aqui. Excluir mesmo assim?'))acao(null,apagar(true),'Chamado excluído.');}
async function salvarVisita(b){const c=b.dataset.chave,campo=document.querySelector('[data-ras="v-res-'+CSS.escape(c)+'"]'),resumo=campo.value.trim(),dia=ras['v-data-'+c]||G.hojeIso();
 if(!resumo){IGFalta.marcar(campo,'Escreva o que foi feito na visita.');return;}if(dia>G.hojeIso()){notify('A data da visita está no futuro.','error');return;}
 await acao(b,async s=>{await s.salvarVisita({chamadoId:c[0]==='c'?c.slice(1):null,usinaId:c[0]==='u'?c.slice(1):null,data:dia,tecnico:(ras['v-tec-'+c]||'').trim(),resumo});for(const x of ['v-data-','v-tec-','v-res-'])delete ras[x+c];b.closest('details').open=false;},'Visita registrada ✓');}
async function criarChamado(b){const n=novo;if(!n.usinaId){IGFalta.marcar(document.querySelector('[data-novo="usinaId"]'),'Escolha a usina.');return;}
 b.disabled=true;try{const c=await store.novoChamado({usinaId:n.usinaId,origem:n.origem,casoFabricante:n.casoFabricante.trim(),serialDefeito:n.serialDefeito.trim(),'datas.abertura':n.abertura||G.hojeIso()});if(novo===n)novo=null;sel.chamado=c.id;notify('Chamado '+G.codigo(c)+' aberto ✓');render();irAoTopo();}
 catch(e){n.outro=e.code==='23505'?e.details:null;n.erro=e.code==='23505'?maiuscula(e.message)+'. Abra aquele chamado para continuar nele.':e.code==='22023'?'O número não foi aceito. Confira a origem e o número (Ecori: LR-123456; SolarEdge: CASE-1234567).':'Não foi possível abrir o chamado: '+e.message+'.';render();}}
/* Abre o formulário; só grava em "Abrir chamado". Se já havia um começado para a mesma usina, continua nele. */
function novoChamado(usinaId){if(!store)return;const u=usinaById(usinaId);if(!novo||(usinaId&&novo.usinaId!==usinaId))novo={usinaId:u?u.id:'',origem:u?.fonte==='solaredge'?'solaredge':'ecori',casoFabricante:'',serialDefeito:'',abertura:G.hojeIso(),erro:''};if(tab()!=='chamado')location.hash='chamado';else render();irAoTopo();}
function novaUsina(){const u=store.novaUsina();sel.usina=u.id;if(tab()!=='usinas')location.hash='usinas';else render();setTimeout(()=>document.querySelector('[data-us="nome"]')?.focus(),60);}
$('side-new').onclick=()=>{if(!store)return;if(sideMode==='usinas'){novaUsina();return;}
 if(sideMode==='estoque'){if(tab()!=='estoque')location.hash='estoque';setTimeout(()=>$('g-eq-serial')?.focus(),60);return;}novoChamado(tab()==='usinas'?sel.usina:null);};
$('save').onclick=()=>{if(!store)return;clearTimeout(salvarTimer);salvo('Salvando…');gravar();};$('retry').onclick=boot;$('recarregar').onclick=recarregar;
window.addEventListener('hashchange',()=>{if(!abrirDoLink())render();});
boot();
})();
