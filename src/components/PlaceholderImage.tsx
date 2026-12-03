/** Imagem neutra e identificada como provisória, até chegarem as fotos oficiais. */
export function PlaceholderImage({ label = 'Foto provisória' }: { label?: string }) {
  return (
    <div className="placeholder-image" role="img" aria-label={label}>
      {label}
    </div>
  );
}
