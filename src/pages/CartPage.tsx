import { Link } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { useCart } from '../features/cart/CartContext';
import { lineTotal, MAX_QTY_PER_LINE } from '../features/cart/cartLogic';
import { formatBRL } from '../lib/money';

export function CartPage() {
  const { lines, totalCents, dispatch } = useCart();

  if (lines.length === 0) {
    return (
      <>
        <h1 className="sr-only">Carrinho</h1>
        <EmptyState icon="🛒" title="Seu carrinho está vazio">
        <Link to="/cardapio" className="btn">
          Ver cardápio
        </Link>
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <h1>Carrinho</h1>
      <section className="card">
        {lines.map((l) => (
          <div key={l.productId} className="cart-item">
            <div className="cart-line">
              <div className="info">
                <Link to={`/produto/${l.productId}`} className="cart-name">
                  {l.name}
                </Link>
                <div className="cart-sub">
                  {formatBRL(l.unitPriceCents)} cada · <strong>{formatBRL(lineTotal(l))}</strong>
                </div>
              </div>
              <div className="stepper">
                <button
                  type="button"
                  aria-label={l.quantity === 1 ? `Remover ${l.name}` : `Diminuir ${l.name}`}
                  onClick={() => dispatch({ type: 'setQuantity', productId: l.productId, quantity: l.quantity - 1 })}
                >
                  −
                </button>
                <span aria-live="polite" aria-label={`${l.quantity} unidades`}>
                  {l.quantity}
                </span>
                <button
                  type="button"
                  aria-label={`Aumentar ${l.name}`}
                  disabled={l.quantity >= MAX_QTY_PER_LINE}
                  onClick={() => dispatch({ type: 'setQuantity', productId: l.productId, quantity: l.quantity + 1 })}
                >
                  +
                </button>
              </div>
            </div>
            <label className="field field-compact">
              <span>Observação para este item</span>
              <input
                type="text"
                maxLength={280}
                value={l.notes}
                placeholder="Opcional"
                onChange={(e) => dispatch({ type: 'setNotes', productId: l.productId, notes: e.target.value })}
              />
            </label>
            <button
              type="button"
              className="link-button"
              onClick={() => dispatch({ type: 'remove', productId: l.productId })}
            >
              Remover
            </button>
          </div>
        ))}
        <div className="summary-row total">
          <span>Total</span>
          <span>{formatBRL(totalCents)}</span>
        </div>
        <p className="form-hint">O estoque e o valor final são confirmados pelo sistema ao enviar o pedido.</p>
        <Link to="/finalizar" className="btn btn-block" style={{ marginTop: 12 }}>
          Continuar
        </Link>
        <Link to="/cardapio" className="btn btn-secondary btn-block" style={{ marginTop: 8 }}>
          Adicionar mais itens
        </Link>
      </section>
    </>
  );
}
