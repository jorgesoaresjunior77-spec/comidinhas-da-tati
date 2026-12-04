import { useState } from 'react';
import { FitImage } from '../components/FitImage';
import { Link, useParams } from 'react-router-dom';
import { PriceTag } from '../components/PriceTag';
import { EmptyState } from '../components/EmptyState';
import { LoadError, Loading } from '../components/LoadError';
import { PlaceholderImage } from '../components/PlaceholderImage';
import { useCart } from '../features/cart/CartContext';
import { fetchProduct } from '../features/catalog/catalogApi';
import { availability } from '../features/catalog/catalogLogic';
import { formatBRL, multiplyCents } from '../lib/money';
import { useAsync } from '../lib/useAsync';
import type { Product } from '../types/domain';

export function ProductPage() {
  const { productId = '' } = useParams();
  const res = useAsync(() => fetchProduct(productId), [productId]);

  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="este item" />;
  if (!res.data) {
    return (
      <EmptyState icon="🔎" title="Item não encontrado" level={1}>
        <p>Ele pode ter saído do cardápio.</p>
        <Link to="/cardapio" className="btn">
          Ver cardápio
        </Link>
      </EmptyState>
    );
  }
  return <ProductDetail product={res.data.product} categoryName={res.data.category?.name} />;
}

function ProductDetail({ product, categoryName }: { product: Product; categoryName?: string }) {
  const { lines, dispatch } = useCart();
  const inCart = lines.find((l) => l.productId === product.id);
  const av = availability(product, inCart?.quantity ?? 0);
  const [imageIndex, setImageIndex] = useState(0);
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState('');
  const [added, setAdded] = useState(false);
  const image = product.images[imageIndex];
  const quantity = Math.min(qty, Math.max(av.maxAddable, 1));

  const add = () => {
    if (av.maxAddable === 0) return;
    dispatch({
      type: 'add',
      line: { productId: product.id, name: product.name, unitPriceCents: product.priceCents },
      quantity,
    });
    const extra = notes.trim();
    if (extra) {
      const merged = inCart?.notes ? `${inCart.notes} / ${extra}` : extra;
      dispatch({ type: 'setNotes', productId: product.id, notes: merged });
    }
    setAdded(true);
    setQty(1);
    setNotes('');
  };

  return (
    <article className="product-detail">
      <nav className="breadcrumb" aria-label="Você está em">
        <Link to="/cardapio">Cardápio</Link>
        {categoryName && (
          <>
            {' › '}
            <Link to={`/cardapio?categoria=${product.categoryId}`}>{categoryName}</Link>
          </>
        )}
      </nav>

      <div className="product-detail-grid">
        <div className="gallery">
          <div className="gallery-main">
            {image ? <FitImage src={image.url} alt={image.alt} loading="eager" /> : <PlaceholderImage label="Foto em breve" />}
          </div>
          {product.images.length > 1 && (
            <div className="gallery-thumbs">
              {product.images.map((img, i) => (
                <button
                  key={img.url}
                  type="button"
                  aria-label={`Ver foto ${i + 1} de ${product.images.length}`}
                  aria-pressed={i === imageIndex}
                  onClick={() => setImageIndex(i)}
                >
                  <FitImage src={img.url} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <h1>{product.name}</h1>
          <PriceTag product={product} large />
          <span className={`stock-badge${av.soldOut ? ' out' : ''}`}>{av.label}</span>

          {product.description && <p className="product-text">{product.description}</p>}
          {product.tags.length > 0 && (
            <ul className="product-tags product-tags-lg" aria-label="Destaques">
              {product.tags.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
          {product.ingredients && (
            <section aria-labelledby="ingredientes">
              <h2 id="ingredientes" className="h-small">
                Ingredientes
              </h2>
              <p className="product-text">{product.ingredients}</p>
            </section>
          )}

          {av.soldOut ? (
            <p className="notice">Este item está esgotado no momento.</p>
          ) : (
            <>
              <div className="qty-row">
                <span id="qty-label">Quantidade</span>
                <div className="stepper" role="group" aria-labelledby="qty-label">
                  <button type="button" aria-label="Diminuir" onClick={() => setQty((q) => Math.max(1, q - 1))}>
                    −
                  </button>
                  <span aria-live="polite">{quantity}</span>
                  <button
                    type="button"
                    aria-label="Aumentar"
                    disabled={quantity >= av.maxAddable}
                    onClick={() => setQty((q) => Math.min(av.maxAddable, q + 1))}
                  >
                    +
                  </button>
                </div>
              </div>
              <label className="field">
                <span>Observações (opcional)</span>
                <textarea
                  rows={2}
                  maxLength={280}
                  value={notes}
                  placeholder="Ex.: sem cebola"
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>
              <button type="button" className="btn btn-block" onClick={add} disabled={av.maxAddable === 0}>
                Adicionar · {formatBRL(multiplyCents(product.priceCents, quantity))}
              </button>
              {av.maxAddable === 0 && (
                <p className="form-hint">Você já tem no carrinho todas as unidades disponíveis.</p>
              )}
            </>
          )}
          {added && (
            <p className="added-msg" role="status">
              Adicionado ao carrinho. <Link to="/carrinho">Ver carrinho</Link> ·{' '}
              <Link to="/cardapio">Continuar escolhendo</Link>
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
