/**
 * Ponto único de configuração da marca.
 *
 * PROVISÓRIO: a paleta, as fontes e o tratamento visual vêm do protótipo de
 * navegação, NÃO do manual oficial. Quando a Mais Criative entregar paleta,
 * logotipo e fotos, troque aqui (e as variáveis em src/styles/theme.css).
 */
export const brand = {
  name: 'Comidinhas da Tati',
  /** Caminho de um logotipo em /public (ex.: './logo.svg'). null = usa o nome escrito. */
  logoSrc: null as string | null,
  /** Imagem de capa da página inicial em /public. null = bloco neutro provisório. */
  heroImageSrc: null as string | null,
  /** Enquanto true, a interface sinaliza que a identidade visual é provisória. */
  visualIdentityIsProvisional: true,
} as const;
