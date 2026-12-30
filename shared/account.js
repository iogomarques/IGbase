/* 1.10.120 (pedido do Iogo, 29/12/2026): a mesma regra de janelas em todo o IG Base.
   Janela com algo digitado (dialog ou .modal-overlay) fica com data-alterado e não fecha com Esc sem avisar: só no 2º Esc, enquanto o aviso está na tela (5 s).
   data-sem-aviso: janela ou parte que não tem o que salvar (login, prévia) ou que grava sozinha. */
(()=>{
const JANELA='dialog,.modal-overlay';
const PRAZO=5000;
let inicioClique=null,relogio=0;
const limpar=j=>{if(j){delete j.dataset.alterado;delete j.dataset.avisada;}};
/* Aviso no rodapé. Dentro do dialog aberto, porque o que está fora fica atrás dele e o leitor de tela não anuncia. */
function aviso(texto,erro){
  document.getElementById('ig-aviso')?.remove();clearTimeout(relogio);
  const el=document.createElement('div');el.id='ig-aviso';el.className='ig-aviso'+(erro?' erro':'');el.setAttribute('role',erro?'alert':'status');
  ([...document.querySelectorAll('dialog[open]')].pop()||document.body).append(el);el.textContent=texto;
  relogio=setTimeout(()=>el.remove(),erro?PRAZO:3500);
}
/* Pode sair da janela? Sem alteração, sim. Com alteração, avisa e só libera se a pessoa repetir enquanto o aviso está na tela (clique duplo não conta). */
function sair(janela,texto){
  if(!janela?.dataset.alterado)return true;
  const passou=Date.now()-(Number(janela.dataset.avisada)||0);
  if(passou>=400&&passou<=PRAZO)return true;
  if(passou>PRAZO)janela.dataset.avisada=Date.now();
  aviso(texto||'Há alterações não salvas. Salve, ou aperte Esc de novo para sair sem salvar.',true);return false;
}
/* Clique que começou e terminou no fundo escuro: margem interna, barra de rolagem e arrastar texto não contam. */
function clicouFora(janela,e){
  if(e.target!==janela||inicioClique?.alvo!==janela)return false;
  if(janela.tagName!=='DIALOG')return e.clientX<janela.clientWidth&&e.clientY<janela.clientHeight;
  const r=janela.getBoundingClientRect(),fora=p=>p.x<r.left||p.x>r.right||p.y<r.top||p.y>r.bottom;
  return fora(inicioClique)&&fora({x:e.clientX,y:e.clientY});
}
function marcar(e){const j=e.target.closest?.(JANELA);if(j&&!e.target.closest('[data-sem-aviso]')){j.dataset.alterado='1';delete j.dataset.avisada;}}
document.addEventListener('pointerdown',e=>{inicioClique={alvo:e.target,x:e.clientX,y:e.clientY};},true);
document.addEventListener('input',marcar,true);document.addEventListener('change',marcar,true);
document.addEventListener('close',e=>limpar(e.target),true);
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;const j=document.activeElement?.closest?.('dialog[open]')||[...document.querySelectorAll('dialog[open]')].pop();
  if(j?.dataset.alterado&&(e.repeat||!sair(j)))e.preventDefault();},true);
document.addEventListener('cancel',e=>{if(e.target.tagName==='DIALOG'&&!sair(e.target))e.preventDefault();},true); /* botão Voltar do Android */
window.IGJanela={aviso,limpar,sair,clicouFora};
})();
(function(){'use strict';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function decorative(target){const el=target?.nodeType===3?target.parentElement:target;if(!el?.closest||el.closest('input,textarea,[contenteditable=true]'))return false;return !!el.closest('img,svg,.brand,.hero-logo,.startup-brand,button,summary,[role=button]');}
document.addEventListener('dragstart',e=>{if(decorative(e.target)||e.target?.closest?.('a[href]'))e.preventDefault();});
document.addEventListener('selectstart',e=>{if(decorative(e.target))e.preventDefault();});
function name(value){return typeof value==='string'&&value.trim()&&!value.includes('@')?value.trim().slice(0,120):'Usuário';}
function initials(value){const n=name(value),p=n.replace(/([a-zà-ÿ])([A-Z])/g,'$1 $2').split(/\s+/);return(p.length>1?p[0][0]+p.at(-1)[0]:n.slice(0,2)).toLocaleUpperCase('pt-BR');}
function html(value,options){const n=name(value);return '<details class="account-menu"><summary aria-label="Abrir opções da conta"><span class="account-avatar" aria-hidden="true">'+escape(initials(n))+'</span><span class="account-info"><small>Minha conta</small><span class="account-name" title="'+escape(n)+'">'+escape(n)+'</span></span><span class="account-chevron" aria-hidden="true">⌄</span></summary><div class="account-options"><button type="button" data-ig-help>Como usar</button>'+options+'</div></details>';}
/* "Como usar": tutorial de cada sistema, carregado só quando pedido (shared/como-usar.js). */
let helpLoading=null;function openHelp(area){if(window.IGHelp)return window.IGHelp.open(area);helpLoading=helpLoading||new Promise((ok,no)=>{const s=document.createElement('script');s.src='/shared/como-usar.js?v='+encodeURIComponent(window.IGBaseRelease?.version||'');s.onload=ok;s.onerror=()=>{helpLoading=null;no(new Error('help'));};document.head.append(s);});helpLoading.then(()=>window.IGHelp.open(area)).catch(()=>console.error('Não foi possível abrir o Como usar. Confira a conexão.'));}
document.addEventListener('click',e=>{if(e.target.closest('[data-ig-help]'))openHelp();});
document.addEventListener('click',e=>{for(const m of document.querySelectorAll('.account-menu[open]'))if(!m.contains(e.target)||e.target.closest('.account-options button,.account-options a'))m.open=false;});
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;for(const m of document.querySelectorAll('.account-menu[open]')){const focused=m.contains(document.activeElement);m.open=false;if(focused)m.querySelector('summary')?.focus();}if(document.querySelector('dialog[open],#igb-cl-overlay'))return;const close=document.querySelector('#modal-root .modal-overlay [data-action="close-modal"],#settings-overlay.open #settings-close');if(close){e.preventDefault();if(!close.disabled&&!e.repeat&&IGJanela.sair(close.closest('.modal-overlay')))close.click();}});
const iconPaths={user:'<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',data:'<path d="M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6"/>',life:'<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><path d="m5 5 4 4m6 6 4 4m-14 0 4-4m6-6 4-4"/>'};
function icon(kind){return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(iconPaths[kind]||iconPaths.file)+'</svg>';}
function prepareSettings(host){host.querySelectorAll('[data-cfg-icon]').forEach(el=>el.innerHTML=icon(el.dataset.cfgIcon));}
function card(kind,title,sub,body){return '<section class="cfg-card"><div class="cfg-head"><span class="cfg-icon">'+icon(kind)+'</span><div><h3 class="cfg-title">'+title+'</h3><p class="cfg-sub">'+sub+'</p></div></div>'+body+'</section>';}
function openSettings(value,area){let dialog=document.getElementById('ig-common-settings');if(!dialog){dialog=document.createElement('dialog');dialog.id='ig-common-settings';dialog.className='ig-settings';dialog.setAttribute('aria-labelledby','ig-common-settings-title');document.body.append(dialog);dialog.addEventListener('click',e=>{if(IGJanela.clicouFora(dialog,e))dialog.close();});}dialog.innerHTML='<button type="button" class="ig-settings-close" aria-label="Fechar configurações">×</button><h2 class="cfg-modal-title" id="ig-common-settings-title">Configurações</h2>'+card('user','Conta','Sua conta compartilhada no IG Base.','<div class="cfg-pill">'+escape(name(value))+'</div><div class="cfg-actions"><a class="ig-settings-button" href="/#configuracoes">Gerenciar conta no IG Base</a></div>')+card('file','Empresa emissora dos documentos','Cadastro compartilhado em todo o IG Base.','<p class="cfg-text">A escolha da empresa padrão é feita nas configurações do Solar Organization ou Solar Budget. PDFs salvos conservam os dados da emissão.</p><div class="cfg-actions"><a class="ig-settings-button" href="/empresas/">Cadastrar ou editar empresas no IG Base</a></div>')+card('data','Dados','Históricos e cadastros da sua conta.','<p class="cfg-text">'+(area==='solar-distribution'?'O Solar Distribution guarda usinas, unidades e rateios na sua conta. Rateios salvos no histórico não mudam quando você altera os cadastros.':area==='solar-replacement'?'O Solar Replacement usa os mesmos chamados e usinas do Solar Monitoring. Visitas, fotos e estoque de backup são da equipe toda e gravam sozinhos a cada mudança.':area==='solar-monitoring'?'O Solar Monitoring só lê a situação e a geração das usinas; as faturas da aba Créditos ficam na pasta privada da conta.':area==='empresas'?'Editar empresas atualiza o cadastro compartilhado; documentos antigos conservam os dados da emissão. A exclusão de uma empresa exige confirmação na área de Empresas.':'O suporte não modifica clientes, empresas, faturas ou cotações.')+'</p><div class="cfg-actions"><a class="ig-settings-button" href="/solar-organization/">Clientes e faturas</a><a class="ig-settings-button" href="/solar-budget/#arquivos">Orçamentos e PDFs salvos</a><a class="ig-settings-button" href="/solar-distribution/#historico">Rateios salvos</a><a class="ig-settings-button" href="/solar-replacement/">Garantias e trocas</a><a class="ig-settings-button" href="/solar-monitoring/">Usinas monitoradas</a></div>')+card('life','Suporte','Precisa de ajuda com o IG Base?','<div class="cfg-actions"><a class="ig-settings-button primary" href="/suporte/">Falar com o Suporte</a></div>');dialog.querySelector('button').onclick=()=>dialog.close();dialog.showModal();}
/* 1.10.61 (pedido do usuário): o IG Base é só de e-mails liberados pela IG Solar (tabela igbase_acessos, docs/igbase-acessos.sql).
   true = liberado; false = não liberado ou bloqueado; null = não deu para saber (tabela ainda não criada, sem conexão): aí não bloqueia,
   porque o banco já trava os dados de quem não está liberado. */
async function acessoLiberado(client,user){try{if(!client||!user||!user.email)return null;const r=await client.from('igbase_acessos').select('ativo').eq('email',String(user.email).trim().toLowerCase()).maybeSingle();if(r.error)return null;return !!(r.data&&r.data.ativo);}catch(e){return null;}}
async function bloquearSemAcesso(client,user){if(await acessoLiberado(client,user)!==false)return false;try{await client.auth.signOut();}catch(e){}location.href='/?acesso=bloqueado';return true;}
window.IGAccount={name,initials,html,icon,card,prepareSettings,openSettings,acessoLiberado,bloquearSemAcesso};
async function support(){const target=document.querySelector('[data-ig-account]');if(!target)return;try{if(!window.supabase)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';s.onload=ok;s.onerror=no;document.head.append(s);});const db=supabase.createClient('https://zhkolwskpqhlovvdrbmv.supabase.co','sb_publishable_3bqhMMM6CndF6MKl5N1FoA_GaS_mq7E');let generation=0;async function render(user){const g=++generation;target.innerHTML='<a class="back-link" href="/">Voltar ao IG Base</a>';if(!user){document.getElementById('ig-common-settings')?.close();document.getElementById('ig-common-settings')?.replaceChildren();return;}let n=user.user_metadata?.username;try{const r=await db.from('perfis_usuario').select('username').eq('user_id',user.id).maybeSingle();n=r.data?.username||n;}catch(e){}if(g!==generation)return;target.innerHTML=html(n,'<button type="button" data-settings>Configurações</button><button type="button" data-signout>Sair da conta</button>');target.querySelector('[data-settings]').onclick=()=>openSettings(n,'suporte');target.querySelector('[data-signout]').onclick=async()=>{const r=await db.auth.signOut();if(!r.error)render(null);};}db.auth.onAuthStateChange((event,s)=>{if(event==='SIGNED_OUT')render(null);else if(event==='SIGNED_IN')setTimeout(()=>render(s?.user),0);});const r=await db.auth.getSession();if(!r.error)await render(r.data.session?.user);}catch(e){target.innerHTML='<a class="back-link" href="/">Voltar ao IG Base</a>';}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',support);else support();
})();
