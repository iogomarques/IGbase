(function(){'use strict';
function timed(p,ms){let timer;return Promise.race([p,new Promise((_,no)=>{timer=setTimeout(()=>no(Error('Tempo de conexão excedido. Tente novamente.')),ms);})]).finally(()=>clearTimeout(timer));}
async function signIn(client,identifier,password,waitMs=20000){
 const entry=String(identifier||'').trim();
 if(!entry||typeof password!=='string'||!password)throw Error('Preencha e-mail ou nome de usuário e senha.');
 if(!client?.auth?.signInWithPassword)throw Error('Conexão indisponível. Tente novamente.');
 let email=entry;
 if(!entry.includes('@')){
  if(!/^[A-Za-z][A-Za-z0-9_.]{2,29}$/.test(entry))throw Error('Informe seu e-mail ou nome de usuário cadastrado.');
  /* 1.10.104 (revisão S2): o banco só devolve o e-mail se usuário E senha estiverem certos; 8 erros seguidos travam o usuário por 15 min. */
  let lookup;try{lookup=await timed(client.rpc('email_para_login',{p_username:entry.toLowerCase(),p_senha:password}),waitMs);}catch(e){throw Error('Não foi possível verificar o nome de usuário. Tente novamente ou use seu e-mail.');}
  if(/IGBASE_MUITAS_TENTATIVAS/.test(lookup?.error?.message||''))throw Error('Muitas tentativas erradas com esse usuário. Espere 15 minutos ou entre com o e-mail.');
  if(lookup?.error)throw Error('Não foi possível verificar o nome de usuário. Tente novamente ou use seu e-mail.');
  if(typeof lookup?.data!=='string'||!lookup.data.trim().includes('@'))throw Error('E-mail, usuário ou senha inválidos.');
  email=lookup.data.trim();
 }
 const result=await timed(client.auth.signInWithPassword({email:email.toLowerCase(),password}),waitMs);
 if(result?.error){if(result.error.code==='invalid_credentials'||/invalid login credentials/i.test(result.error.message||''))throw Error('E-mail, usuário ou senha inválidos.');throw Error(result.error.message||'Não foi possível entrar. Tente novamente.');}
 if(!result?.data?.user)throw Error('Não foi possível confirmar seu acesso. Tente novamente.');
 return result;
}
/* Criar conta (só e-mail liberado). Devolve 'codigo' (falta confirmar o e-mail) ou 'pronta'. */
async function salvarUsuario(client,user,dados){const r=await client.from('perfis_usuario').upsert({user_id:user.id,username:dados.username,email:dados.email},{onConflict:'user_id'});if(r?.error)console.warn('Nome de usuário não reservado.',r.error.message);}
async function signUp(client,dados,password,waitMs=20000){
 const {username,email}=dados;
 if(!/^[A-Za-z][A-Za-z0-9_.]{2,29}$/.test(username||''))throw Error('Nome de usuário: use de 3 a 30 letras, números, ponto ou _, começando com letra.');
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email||''))throw Error('Informe um e-mail válido.');
 if(String(password||'').length<6)throw Error('A senha precisa ter pelo menos 6 caracteres.');
 if(!client?.auth?.signUp)throw Error('Conexão indisponível. Tente novamente.');
 const livre=await timed(client.rpc('username_disponivel',{p_username:username}),waitMs);
 if(livre?.error)throw Error('Não foi possível verificar o nome de usuário. Tente novamente.');
 if(livre?.data===false)throw Error('Esse nome de usuário já está em uso. Escolha outro.');
 const r=await timed(client.auth.signUp({email,password,options:{data:{username}}}),waitMs);
 if(r?.error)throw Error(/IGBASE_EMAIL_NAO_LIBERADO|Database error saving new user/i.test(r.error.message||'')?'Este e-mail não foi liberado pela IG Solar. Peça a liberação ao administrador e use exatamente o e-mail cadastrado.':r.error.message||'Não foi possível criar a conta. Tente novamente.');
 const user=r?.data?.user;if(!user)throw Error('Não foi possível criar a conta. Tente novamente.');
 if(Array.isArray(user.identities)&&!user.identities.length)throw Error('Este e-mail já tem conta. Volte e clique em Entrar.');
 if(!r.data.session)return 'codigo';
 await salvarUsuario(client,user,dados);return 'pronta';
}
async function confirmSignUp(client,dados,code,waitMs=20000){
 const token=String(code||'').trim();if(!token)throw Error('Digite o código recebido por e-mail.');
 const r=await timed(client.auth.verifyOtp({email:dados.email,token,type:'signup'}),waitMs);
 if(r?.error||!r?.data?.user)throw Error('Código inválido ou vencido. Confira o número ou peça outro.');
 await salvarUsuario(client,r.data.user,dados);return r;
}
/* Esqueci minha senha (1.10.105): o e-mail traz um código (ou link); o código + nova senha trocam a senha. */
const EMAIL_OK=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
async function requestReset(client,email,waitMs=20000){
 const e=String(email||'').trim().toLowerCase();
 if(!EMAIL_OK.test(e))throw Error('Informe o e-mail da sua conta (não o nome de usuário).');
 const r=await timed(client.auth.resetPasswordForEmail(e,{redirectTo:location.origin+'/'}),waitMs);
 if(r?.error){if(/rate|seconds|limit/i.test(r.error.message||''))throw Error('Espere um minuto antes de pedir outro e-mail.');throw Error('Não foi possível enviar o e-mail agora. Tente de novo em instantes.');}
 return e; /* mesma resposta para e-mail com ou sem conta: não revela quem tem conta */
}
async function finishReset(client,{email,code,password},waitMs=20000){
 if(String(password||'').length<6)throw Error('A nova senha precisa ter pelo menos 6 caracteres.');
 if(code!==undefined){const token=String(code||'').trim();if(!token)throw Error('Digite o código recebido por e-mail.');
  const v=await timed(client.auth.verifyOtp({email,token,type:'recovery'}),waitMs);
  if(v?.error||!v?.data?.user)throw Error('Código inválido ou vencido. Confira o número ou peça outro e-mail.');}
 const r=await timed(client.auth.updateUser({password}),waitMs);
 if(r?.error)throw Error(/different|same/i.test(r.error.message||'')?'A nova senha precisa ser diferente da anterior.':/weak|short|least/i.test(r.error.message||'')?'Senha fraca. Use pelo menos 6 caracteres, misturando letras e números.':'Não foi possível trocar a senha. Peça outro e-mail e tente de novo.');
 return r;
}
const api={signIn,signUp,confirmSignUp,requestReset,finishReset};if(typeof module!=='undefined'&&module.exports)module.exports=api;if(typeof window!=='undefined')window.IGLogin=api;
})();
