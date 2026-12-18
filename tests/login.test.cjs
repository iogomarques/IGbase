const test = require('node:test');
const assert = require('node:assert/strict');
const { signIn } = require('../shared/login.js');

/* 1.10.104 (revisão S2): login por nome de usuário manda a senha junto e só recebe o e-mail se ela estiver certa. */
function cliente(resposta) {
  const chamadas = [];
  return {
    chamadas,
    rpc: async (nome, args) => { chamadas.push(['rpc', nome, args]); return resposta; },
    auth: { signInWithPassword: async (c) => { chamadas.push(['auth', c.email]); return { data: { user: { id: 'u' } }, error: null }; } },
  };
}
test('usuário certo: pede o e-mail com a senha e entra por ele', async () => {
  const c = cliente({ data: 'Pessoa@Exemplo.com', error: null });
  await signIn(c, 'Fulano', 'segredo1');
  assert.deepEqual(c.chamadas[0], ['rpc', 'email_para_login', { p_username: 'fulano', p_senha: 'segredo1' }]);
  assert.deepEqual(c.chamadas[1], ['auth', 'pessoa@exemplo.com']);
  assert.ok(!c.chamadas.some((x) => x[1] === 'email_por_username'));
});
test('senha errada ou usuário inexistente: mesma mensagem, sem tentar entrar', async () => {
  const c = cliente({ data: null, error: null });
  await assert.rejects(signIn(c, 'fulano', 'x'), /E-mail, usuário ou senha inválidos/);
  assert.equal(c.chamadas.length, 1);
});
test('muitas tentativas: avisa para esperar ou usar o e-mail', async () => {
  const c = cliente({ data: null, error: { message: 'IGBASE_MUITAS_TENTATIVAS' } });
  await assert.rejects(signIn(c, 'fulano', 'x'), /Espere 15 minutos/);
});
test('login por e-mail não passa pela função do banco', async () => {
  const c = cliente({ data: null, error: null });
  await signIn(c, 'pessoa@exemplo.com', 'x');
  assert.deepEqual(c.chamadas, [['auth', 'pessoa@exemplo.com']]);
});

/* 1.10.105: Esqueci minha senha. */
const { requestReset, finishReset } = require('../shared/login.js');
globalThis.location = { origin: 'https://igbase.com.br' };
function authFake(res = {}) {
  const ch = [];
  return { ch, auth: {
    resetPasswordForEmail: async (e, o) => { ch.push(['reset', e, o.redirectTo]); return res.reset || { error: null }; },
    verifyOtp: async (a) => { ch.push(['otp', a.email, a.token, a.type]); return res.otp || { data: { user: { id: 'u' } }, error: null }; },
    updateUser: async (a) => { ch.push(['senha', a.password]); return res.upd || { data: {}, error: null }; },
  } };
}
test('esqueci a senha: pede o e-mail com volta para o Hub e não aceita nome de usuário', async () => {
  const c = authFake();
  assert.equal(await requestReset(c, ' Pessoa@Exemplo.com '), 'pessoa@exemplo.com');
  assert.deepEqual(c.ch[0], ['reset', 'pessoa@exemplo.com', 'https://igbase.com.br/']);
  await assert.rejects(requestReset(c, 'fulano'), /e-mail da sua conta/);
  await assert.rejects(requestReset(authFake({ reset: { error: { message: 'For security purposes, you can only request this after 40 seconds' } } }), 'a@b.co'), /Espere um minuto/);
});
test('nova senha: confere o código antes de trocar; pelo link troca direto', async () => {
  const c = authFake();
  await finishReset(c, { email: 'a@b.co', code: ' 123456 ', password: 'nova123' });
  assert.deepEqual(c.ch, [['otp', 'a@b.co', '123456', 'recovery'], ['senha', 'nova123']]);
  const ruim = authFake({ otp: { data: {}, error: { message: 'expired' } } });
  await assert.rejects(finishReset(ruim, { email: 'a@b.co', code: '1', password: 'nova123' }), /Código inválido/);
  assert.equal(ruim.ch.length, 1, 'código ruim não troca a senha');
  const link = authFake();
  await finishReset(link, { password: 'nova123' });
  assert.deepEqual(link.ch, [['senha', 'nova123']]);
  await assert.rejects(finishReset(link, { password: '123' }), /pelo menos 6/);
});
