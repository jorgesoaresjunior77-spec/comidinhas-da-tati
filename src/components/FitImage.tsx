/**
 * Mostra a imagem inteira, sem cortar nem esticar, em qualquer espaço.
 * O que sobra em volta é preenchido pela própria foto, desfocada e suave,
 * para não ficar uma faixa vazia.
 */
export function FitImage({
  src,
  alt,
  className,
  loading = 'lazy',
  draggable,
}: {
  src: string;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  draggable?: boolean;
}) {
  return (
    <span className={`fit-img${className ? ` ${className}` : ''}`}>
      <img className="fit-img-bg" src={src} alt="" aria-hidden="true" loading={loading} draggable={false} />
      <img className="fit-img-fg" src={src} alt={alt} loading={loading} draggable={draggable} />
    </span>
  );
}
