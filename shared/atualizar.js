/* IG Base: aviso "Atualizar" comum a todos os subsites (1.10.91, pedido do usuário).
   Quando um dado muda depois de um cálculo, rateio ou cotação pronta, o resultado na tela fica velho.
   Cada subsite chama IGAtualizar.mostrar(chave, {texto, botao, acao}) e o aviso aparece fixo no rodapé,
   com o botão que refaz o processo. IGAtualizar.esconder(chave) tira o aviso quando o resultado volta a valer.
   Vários avisos ao mesmo tempo: aparece o mais antigo; quando ele some, aparece o próximo. */
(function(root){'use strict';
const avisos=new Map();let barra=null;
function estilo(){if(document.getElementById('ig-atualizar-estilo'))return;const s=document.createElement('style');s.id='ig-atualizar-estilo';
 s.textContent='.ig-atualizar{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:900;display:flex;align-items:center;gap:14px;max-width:min(760px,calc(100vw - 24px));padding:12px 14px 12px 18px;border-radius:12px;background:#fff7e6;border:1px solid #f0b44c;box-shadow:0 8px 28px rgba(20,30,50,.18);color:#4a3200;font:inherit;font-size:14px;line-height:1.4}'+
  '.ig-atualizar[hidden]{display:none}.ig-atualizar strong{display:block;color:#7a4a00}.ig-atualizar p{margin:0}'+
  '.ig-atualizar button{flex:none;white-space:nowrap;border:0;border-radius:8px;padding:9px 16px;background:#c26a00;color:#fff;font:inherit;font-weight:600;cursor:pointer}'+
  '.ig-atualizar button:hover{background:#a35800}.ig-atualizar button:focus-visible{outline:3px solid #7a4a00;outline-offset:2px}.ig-atualizar button:disabled{opacity:.6;cursor:wait}'+
  '@media (max-width:600px){.ig-atualizar{flex-direction:column;align-items:stretch;gap:8px;bottom:8px}.ig-atualizar button{width:100%}}'+
  '@media print{.ig-atualizar{display:none!important}}';
 document.head.append(s);}
function desenhar(){if(!document.body)return;if(!barra){estilo();barra=document.createElement('div');barra.className='ig-atualizar';barra.setAttribute('role','status');barra.setAttribute('aria-live','polite');barra.hidden=true;document.body.append(barra);}
 const primeiro=avisos.entries().next().value;if(!primeiro){barra.hidden=true;barra.innerHTML='';return;}
 const [chave,a]=primeiro,extra=avisos.size>1?' (+'+(avisos.size-1)+' outro'+(avisos.size>2?'s':'')+')':'';
 barra.hidden=false;barra.innerHTML='';const txt=document.createElement('p'),t=document.createElement('strong');t.textContent=(a.titulo||'Precisa atualizar')+extra;txt.append(t,document.createTextNode(a.texto||''));barra.append(txt);
 if(a.acao){const b=document.createElement('button');b.type='button';b.textContent=a.botao||'Atualizar';b.onclick=async()=>{b.disabled=true;try{await a.acao();}catch(e){console.error(e);}finally{b.disabled=false;}};barra.append(b);}
 barra.dataset.chave=chave;}
const api={
 /* Mostra (ou troca o texto de) um aviso. Mesma chave = mesmo aviso, sem repetir. */
 mostrar(chave,a){avisos.set(chave,Object.assign({},a));desenhar();},
 esconder(chave){if(avisos.delete(chave))desenhar();},
 /* Liga ou desliga conforme a condição: útil depois de cada redesenho da tela. */
 conferir(chave,ativo,a){if(ativo)api.mostrar(chave,a);else api.esconder(chave);},
 ativo(chave){return avisos.has(chave);},
 limpar(){avisos.clear();desenhar();}};
root.IGAtualizar=api;
})(globalThis);
