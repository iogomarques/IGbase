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
