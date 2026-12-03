import { formatBRL } from '../lib/money';
import type { Product } from '../types/domain';

/** Preço do produto; com desconto mostra o preço cheio riscado e a etiqueta "-10%". */
export function PriceTag({ product, large = false }: { product: Product; large?: boolean }) {
  const cls = `price${large ? ' price-lg' : ''}`;
  if (!product.discountPercent) return <div className={cls}>{formatBRL(product.priceCents)}</div>;
  return (
    <div className={`${cls} price-promo`}>
      <span className="price-old">
        <span className="sr-only">De </span>
        <s>{formatBRL(product.fullPriceCents)}</s>
      </span>
      <span className="price-now">
        <span className="sr-only">por </span>
        {formatBRL(product.priceCents)}
      </span>
      <span className="discount-badge">-{product.discountPercent}%</span>
    </div>
  );
}
