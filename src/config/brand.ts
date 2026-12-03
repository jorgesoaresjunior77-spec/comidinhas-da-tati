/**
 * Ponto único de configuração da marca (Armazém da Tati / Comidinhas da Tati).
 * Logotipo, foto e contatos vêm do material em Referencias/. Paleta em src/styles/theme.css.
 */
export const brand = {
  name: 'Comidinhas da Tati',
  storeName: 'Armazém da Tati',
  /** Logotipo em /public. */
  logoSrc: './logo.jpg' as string | null,
  /** Foto da capa da página inicial em /public. */
  heroImageSrc: './tati.jpg' as string | null,
  heroImageAlt: 'Tati, de dólmã preto, finalizando uma pizza na cozinha',
  tagline: 'Para você que aprecia uma boa refeição mas não tem tempo para fazer, temos a solução perfeita!',
  contact: {
    whatsappDisplay: '(51) 99979-8142',
    /** Conversa no WhatsApp (DDI 55 + DDD 51). */
    whatsappUrl: 'https://wa.me/5551999798142',
    instagramHandle: '@armazemdatati',
    instagramUrl: 'https://www.instagram.com/armazemdatati/',
    address: 'R. Antônio de Souza Neto, 1331, Bairro Carneiros',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=R.%20Ant%C3%B4nio%20de%20Souza%20Neto%2C%201331%2C%20Carneiros',
  },
} as const;
