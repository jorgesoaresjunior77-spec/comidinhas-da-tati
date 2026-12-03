import { brand } from '../config/brand';

/** Enquanto o produto não tem foto: fundo na cor da marca com o logotipo. */
export function PlaceholderImage({ label = 'Foto em breve' }: { label?: string }) {
  return (
    <div className="placeholder-image" role="img" aria-label={label}>
      {brand.logoSrc ? <img src={brand.logoSrc} alt="" loading="lazy" /> : <span>{label}</span>}
    </div>
  );
}
