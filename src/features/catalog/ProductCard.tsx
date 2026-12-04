import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FitImage } from '../../components/FitImage';
import { PlaceholderImage } from '../../components/PlaceholderImage';
import { PriceTag } from '../../components/PriceTag';
import type { Product } from '../../types/domain';
import { useCart } from '../cart/CartContext';
import { availability } from './catalogLogic';

/** layout "tall": cartão em pé (foto em cima, informações embaixo), usado em vitrines lado a lado. */
export function ProductCard({ product, layout = 'row' }: { product: Product; layout?: 'row' | 'tall' }) {
  const { lines, dispatch } = useCart();
  const inCart = lines.find((l) => l.productId === product.id)?.quantity ?? 0;
  const av = availability(product, inCart);
  const [justAdded, setJustAdded] = useState(false);
  const cover = product.images[0];
  const href = `/produto/${product.id}`;

  const add = () => {
    dispatch({
      type: 'add',
      line: { productId: product.id, name: product.name, unitPriceCents: product.priceCents },
    });
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1500);
  };

  return (
    <article className={`product-card${layout === 'tall' ? ' product-card--tall' : ''}${av.soldOut ? ' is-sold-out' : ''}`}>
      <Link to={href} className="product-media" tabIndex={-1} aria-hidden="true">
        {cover ? <FitImage src={cover.url} alt="" /> : <PlaceholderImage label="Foto em breve" />}
      </Link>
      <div className="product-body">
        <h3>
          <Link to={href}>{product.name}</Link>
        </h3>
        {layout === 'row' && product.description && <p className="product-desc">{product.description}</p>}
        {layout === 'row' && product.tags.length > 0 && (
          <ul className="product-tags" aria-label="Destaques">
            {product.tags.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
        <div className="product-foot">
          <div>
            <PriceTag product={product} />
            <span className={`stock-badge${av.soldOut ? ' out' : ''}`}>{av.label}</span>
          </div>
          <button
            type="button"
            className="btn btn-small"
            onClick={add}
            disabled={av.maxAddable === 0}
            aria-label={`Adicionar ${product.name} ao carrinho`}
          >
            {av.soldOut ? 'Esgotado' : justAdded ? 'Adicionado ✓' : 'Adicionar'}
          </button>
        </div>
        {inCart > 0 && (
          <p className="in-cart" aria-live="polite">
            {inCart} no carrinho
          </p>
        )}
      </div>
    </article>
  );
}
