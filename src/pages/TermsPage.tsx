import { Link } from 'react-router-dom';
import { brand } from '../config/brand';

/**
 * Termos de uso e privacidade. Texto-modelo, escrito a partir do funcionamento
 * real do app; deve ser revisado pela Tati (e, se possível, por um advogado)
 * antes de ser tratado como definitivo.
 */
export function TermsPage() {
  return (
    <article className="card terms">
      <h1>Termos de uso e privacidade</h1>
      <p className="form-hint">Última atualização: dezembro de 2026.</p>

      <h2>1. Sobre o app</h2>
      <p>
        Este app é usado pelo {brand.storeName} ({brand.name}) para receber encomendas de comida com retirada no local:{' '}
        {brand.contact.address}. Ao fazer um pedido, você concorda com estes termos.
      </p>

      <h2>2. Pedidos</h2>
      <ul>
        <li>O pedido é feito no app, com escolha do dia e do horário de retirada entre os horários disponíveis.</li>
        <li>Preços, fotos e disponibilidade podem mudar sem aviso; vale o que aparece no momento do pedido.</li>
        <li>A loja pode recusar ou cancelar um pedido (por exemplo, falta de ingrediente ou dado incorreto) e avisa o cliente.</li>
        <li>Não há entrega: o pedido é retirado no endereço da loja, no horário agendado.</li>
      </ul>

      <h2>3. Pagamento</h2>
      <ul>
        <li>O pagamento é por Pix, copiando a chave mostrada no app, ou na retirada, conforme escolhido no pedido.</li>
        <li>
          O app não faz cobrança automática e não guarda dados bancários ou de cartão. O Pix é conferido manualmente pela
          equipe, que então confirma o pagamento no pedido.
        </li>
        <li>O comprovante enviado pelo app serve só para agilizar essa conferência.</li>
      </ul>

      <h2>4. Cancelamento e alterações</h2>
      <p>
        Para alterar ou cancelar um pedido, fale com a loja pelo{' '}
        <a href={brand.contact.whatsappUrl} target="_blank" rel="noreferrer">
          WhatsApp {brand.contact.whatsappDisplay}
        </a>{' '}
        o quanto antes. Pedidos já preparados podem não ser cancelados. Devoluções de valores pagos são combinadas
        diretamente com a loja.
      </p>

      <h2>5. Dados pessoais (LGPD)</h2>
      <ul>
        <li>
          Coletamos só o necessário para o pedido: nome completo, celular/WhatsApp, endereço com CEP, observações que você escrever, itens, horário
          de retirada e, se você enviar, a imagem do comprovante do Pix.
        </li>
        <li>
          Não há senha: seu cadastro fica guardado neste aparelho para preencher os próximos pedidos. Você pode corrigir
          ou apagar em “Meus dados”, no rodapé. Ao digitar o CEP, o app consulta o serviço público ViaCEP só para
          preencher a rua, o bairro e a cidade.
        </li>
        <li>
          Usamos esses dados apenas para preparar, cobrar e entregar o seu pedido e para falar com você sobre ele. Não
          vendemos nem compartilhamos com terceiros para propaganda.
        </li>
        <li>
          Para evitar abusos, o app registra de forma resumida (sem guardar o endereço de internet em texto) quantos
          pedidos saem da mesma conexão; esse registro é apagado em um dia.
        </li>
        <li>
          Os dados ficam guardados em serviço de banco de dados na nuvem, com acesso restrito à equipe da loja. O
          comprovante do Pix só pode ser visto pela equipe.
        </li>
        <li>
          Você pode pedir para ver, corrigir ou apagar os seus dados pelo WhatsApp da loja. Alguns dados de pedidos podem
          ser mantidos pelo tempo exigido por lei.
        </li>
      </ul>

      <h2>6. Contato</h2>
      <p>
        {brand.storeName} · {brand.contact.address} · WhatsApp {brand.contact.whatsappDisplay} · Instagram{' '}
        {brand.contact.instagramHandle}
      </p>

      <p>
        <Link to="/">Voltar para o início</Link>
      </p>
    </article>
  );
}
