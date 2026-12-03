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
  /** Linha curta acima do título da capa. */
  overline: 'Caseiro · Prático · Delicioso',
  /** Horários de retirada mostrados na página inicial. Mantenha igual à Agenda do painel. */
  pickupHoursText: '9h às 11h30 e 14h às 18h30',
  /** Espaço para eventos: texto usado enquanto a Tati não escreve o dela no painel. */
  events: {
    title: 'Espaço para eventos',
    defaultDescription:
      'A Tati também tem um espaço para aniversários, confraternizações e encontros, com a comida dela. Veja as fotos e as datas livres, e fale com a gente pelo WhatsApp para reservar.',
    whatsappMessage: 'Olá! Vi o site e quero saber sobre o espaço para eventos.',
  },
  tagline: 'Para você que aprecia uma boa refeição mas não tem tempo para fazer, temos a solução perfeita!',
  contact: {
    whatsappDisplay: '(51) 99979-8142',
    /** Conversa no WhatsApp (DDI 55 + DDD 51). */
    whatsappUrl: 'https://wa.me/5551999798142',
    instagramHandle: '@armazemdatati',
    instagramUrl: 'https://www.instagram.com/armazemdatati/',
    address: 'R. Antônio de Souza Neto, 1331, Bairro Carneiros',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=R.%20Ant%C3%B4nio%20de%20Souza%20Neto%2C%201331%2C%20Carneiros',
    /** Mapa incorporado na página inicial (não precisa de chave de API). */
    mapsEmbedUrl: 'https://maps.google.com/maps?q=R.%20Ant%C3%B4nio%20de%20Souza%20Neto%2C%201331%2C%20Carneiros&z=16&output=embed',
  },
} as const;
