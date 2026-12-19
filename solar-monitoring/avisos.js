/* Solar Monitoring: quem recebe o resumo diário por e-mail. Só o administrador vê a aba, e o banco confere de novo (tabela monit_avisos). */
(function () {
  'use strict';
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const quando = (m) => new Date(m).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  window.montarAvisos = function (caixa, db) {
    caixa.innerHTML = `<div class="quadro avisos"><h2>Resumo diário por e-mail</h2>
      <p class="nota">Todo dia às 11h30, com as usinas que entraram em alarme, ficaram sem internet ou voltaram ao normal desde o último envio.</p>
      <p class="nota" data-ultimo></p>
      <h3>Quem recebe</h3><ul class="recebe"></ul>
      <form class="novo-email"><label class="campo"><span>E-mail</span><input type="email" required autocomplete="off" maxlength="200" placeholder="pessoa@empresa.com.br"></label>
        <button type="submit" class="botao cheio">Adicionar</button></form>
      <p class="nota">O resumo leva nomes de clientes. Adicione só quem pode ver essas informações. A pessoa não precisa ter conta no IG Base.</p>
      <p class="resultado" role="status"></p></div>`;
    const lista = caixa.querySelector('.recebe');
    const resultado = caixa.querySelector('.resultado');
    const campo = caixa.querySelector('input');
    const avisar = (texto, erro) => { resultado.textContent = texto; resultado.classList.toggle('falha', !!erro); };

    async function carregar() {
      const [emails, envios] = await Promise.all([
        db.from('monit_avisos').select('email').order('email'),
        db.from('monit_execucoes').select('inicio,ok').eq('tarefa', 'resumo').order('inicio', { ascending: false }).limit(1),
      ]);
      if (emails.error) { avisar('Não foi possível carregar a lista. Atualize a página.', true); return; }
      lista.innerHTML = emails.data.length ? emails.data.map(({ email }) => `<li><span>${esc(email)}</span>
        <button type="button" class="botao" data-tirar="${esc(email)}" aria-label="Remover ${esc(email)}">Remover</button></li>`).join('')
        : '<li class="suave">Ninguém na lista: o resumo não será enviado.</li>';
      const envio = envios.data?.[0];
      caixa.querySelector('[data-ultimo]').textContent = !envio ? 'Nenhum resumo enviado ainda.'
        : envio.ok ? `Último envio: ${quando(envio.inicio)}.` : `O envio de ${quando(envio.inicio)} falhou. O próximo resumo inclui o que não foi enviado.`;
    }

    async function mudar(botao, pedido, sucesso) {
      botao.disabled = true;
      let erro;
      try { ({ error: erro } = await pedido()); } catch (e) { erro = e; }
      botao.disabled = false;
      if (erro) { avisar(erro.code === '23505' ? 'Esse e-mail já está na lista.' : 'Não foi possível salvar. Confira o e-mail e tente de novo.', true); return false; }
      await carregar();
      avisar(sucesso);
      return true;
    }

    caixa.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const email = campo.value.trim().toLowerCase();
      if (await mudar(e.target.querySelector('button'), () => db.from('monit_avisos').insert({ email }), `${email} vai receber o próximo resumo.`)) campo.value = '';
    };
    lista.onclick = (e) => {
      const botao = e.target.closest('[data-tirar]');
      if (botao) mudar(botao, () => db.from('monit_avisos').delete().eq('email', botao.dataset.tirar), `${botao.dataset.tirar} não recebe mais o resumo.`);
    };
    carregar();
  };
})();
