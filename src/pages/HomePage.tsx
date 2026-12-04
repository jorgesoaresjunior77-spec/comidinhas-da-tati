import { Link } from 'react-router-dom';
import { brand } from '../config/brand';
import { LineIcon, WhatsAppIcon, type LineIconName } from '../components/LineIcon';
import { FitImage } from '../components/FitImage';
import { CategoryRow } from '../components/CategoryRow';
import { PromoBanner } from '../components/PromoBanner';
import { SetupNotice } from '../components/SetupNotice';
import { useAuth } from '../features/auth/AuthContext';
import { useCustomer } from '../features/customer/CustomerContext';
import { firstName } from '../features/customer/customerProfile';
import { fetchBestSellers, fetchMenu, fetchSiteImages, type Menu, type SiteImage } from '../features/catalog/catalogApi';
import { groupMenu } from '../features/catalog/catalogLogic';
import { ProductCard } from '../features/catalog/ProductCard';
import { useAsync } from '../lib/useAsync';

/** Contorno de selo com pontas (estrela de 28 pontas), em coordenadas 0–100. */
const SEAL_POINTS = Array.from({ length: 56 }, (_, i) => {
  const r = i % 2 === 0 ? 50 : 45;
  const a = (Math.PI * i) / 28 - Math.PI / 2;
  return `${(50 + r * Math.cos(a)).toFixed(2)},${(50 + r * Math.sin(a)).toFixed(2)}`;
}).join(' ');

function Seal() {
  return (
    <span className="seal" aria-hidden="true">
      <svg viewBox="0 0 100 100" className="seal-shape">
        <polygon points={SEAL_POINTS} />
        <circle cx="50" cy="50" r="38" />
      </svg>
      <span className="seal-text">
        <span className="seal-small">Feito</span>
        <span className="seal-script">com amor</span>
        <span className="seal-heart">♥</span>
      </span>
    </span>
  );
}

/** Categorias com foto redonda e o nome embaixo. Sem foto própria, usa a de um produto. */
function HomeCategories({ menu }: { menu: Menu }) {
  const sections = groupMenu(menu.categories, menu.products);
  if (sections.length === 0) return null;
  return (
    <section className="home-categories" aria-labelledby="categorias">
      <h2 id="categorias">Categorias</h2>
      <CategoryRow sections={sections} />
    </section>
  );
}

/** Mais pedidos: o ranking vem do banco (vendas reais); aqui só mostramos. */
function BestSellers({ menu }: { menu: Menu }) {
  const res = useAsync(() => fetchBestSellers(menu.products, 3), [menu]);
  if (res.status !== 'success' || res.data.length === 0) return null;
  return (
    <section className="home-best" aria-labelledby="mais-pedidos">
      <h2 id="mais-pedidos">
        <span className="best-lead">Mais pedidos</span> <span className="script-accent best-accent">da Tati</span>
      </h2>
      <div className="best-grid">
        {res.data.map((p) => (
          <ProductCard key={p.id} product={p} layout="tall" />
        ))}
      </div>
    </section>
  );
}

/** Chamada para a página do espaço de eventos. */
function EventTeaser({ cover }: { cover: SiteImage | null }) {
  return (
    <Link to="/eventos" className="event-teaser" aria-labelledby="eventos-titulo">
      {cover ? (
        <FitImage src={cover.url} alt="" className="event-teaser-img" />
      ) : (
        <span className="event-teaser-placeholder" aria-hidden="true">
          {brand.logoSrc && <img src={brand.logoSrc} alt="" />}
        </span>
      )}
      <span className="event-teaser-body">
        <span className="overline">Para a sua festa</span>
        <strong id="eventos-titulo" className="event-teaser-title">
          {brand.events.title}
        </strong>
        <span className="event-teaser-cta">Conhecer o espaço e a agenda →</span>
      </span>
    </Link>
  );
}

/** Só para quem está logado no painel: mostra onde o banner vai aparecer. */
function BannerPlaceholder() {
  return (
    <Link to="/admin/imagens" className="promo promo-empty">
      <strong>Banner de promoções</strong>
      <span>Até 6 imagens, passando a cada 10 segundos. Só você vê este aviso: cadastre em Painel → Imagens.</span>
    </Link>
  );
}

const QUICK_INFO: { icon: LineIconName; title: string; text: string }[] = [
  { icon: 'clock', title: 'Retirada', text: brand.pickupHoursText },
  { icon: 'calendar', title: 'Agendamento', text: 'Você escolhe o dia e o horário' },
  { icon: 'pix', title: 'Pagamento', text: 'Pix ou na retirada' },
  { icon: 'heart', title: 'Feito em casa', text: 'Pela Tati, com carinho' },
];

function QuickInfo() {
  return (
    <section className="card quick-info" aria-label="Informações rápidas">
      <ul>
        {QUICK_INFO.map((i) => (
          <li key={i.title}>
            <LineIcon name={i.icon} />
            <span>
              <strong>{i.title}</strong>
              {i.text}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const HERO_CACHE_KEY = 'cdt.heroUrl';
function readCachedHero(): string | null {
  try {
    return localStorage.getItem(HERO_CACHE_KEY);
  } catch {
    return null;
  }
}

export function HomePage() {
  const site = useAsync(fetchSiteImages, []);
  const menu = useAsync(fetchMenu, []);
  const { isAdmin } = useAuth();
  const { profile } = useCustomer();
  const banners = site.status === 'success' ? site.data.banners : [];
  // Enquanto carrega, usa a última capa vista neste aparelho (ou a padrão): a tela não começa vazia.
  if (site.status === 'success') {
    try {
      if (site.data.hero) localStorage.setItem(HERO_CACHE_KEY, site.data.hero.url);
      else localStorage.removeItem(HERO_CACHE_KEY);
    } catch {
      /* armazenamento bloqueado: segue sem cache */
    }
  }
  const cachedHero = site.status === 'loading' ? readCachedHero() : null;
  const hero =
    site.status === 'success' && site.data.hero
      ? { src: site.data.hero.url, alt: site.data.hero.alt || brand.heroImageAlt }
      : cachedHero
        ? { src: cachedHero, alt: brand.heroImageAlt }
        : brand.heroImageSrc
          ? { src: brand.heroImageSrc, alt: brand.heroImageAlt }
          : null;

  return (
    <>
      <SetupNotice />
      <section className="hero-full" aria-labelledby="hero-title">
        <div className="hero-photo">
          {hero && <img className="hero-img" src={hero.src} alt={hero.alt} />}
          <Seal />
        </div>
        <div className="hero-copy">
          <p className="overline">{profile ? `Olá, ${firstName(profile)}!` : brand.overline}</p>
          <h1 id="hero-title" className="hero-title">
            {brand.name}
          </h1>
          <p className="hero-text">{brand.tagline}</p>
          <Link to="/cardapio" className="btn hero-cta">
            Ver cardápio
          </Link>
        </div>
      </section>


      {menu.status === 'success' && <HomeCategories menu={menu.data} />}

      {menu.status === 'success' && <BestSellers menu={menu.data} />}

      {site.status === 'success' && banners.length > 0 && <PromoBanner banners={banners} />}
      {site.status === 'success' && banners.length === 0 && isAdmin && <BannerPlaceholder />}

      <EventTeaser cover={site.status === 'success' ? site.data.eventCover : null} />

      <section className="card" aria-labelledby="como-funciona">
        <h2 id="como-funciona">Como funciona</h2>
        <ol className="steps">
          <li>Monte seu pedido no cardápio.</li>
          <li>Escolha o dia e o horário de retirada.</li>
          <li>Pague por Pix (copiando a chave) ou na retirada.</li>
          <li>Acompanhe o status e retire no horário combinado.</li>
        </ol>
      </section>

      <QuickInfo />

      <section className="card where" aria-labelledby="onde">
        <h2 id="onde">Onde retirar</h2>
        <p className="where-address">
          <LineIcon name="pin" size={22} />
          <span>
            <strong>{brand.storeName}</strong>
            <br />
            {brand.contact.address}
          </span>
        </p>
        <div className="map-frame">
          <iframe
            src={brand.contact.mapsEmbedUrl}
            title={`Mapa: ${brand.storeName}, ${brand.contact.address}`}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
        <a href={brand.contact.mapsUrl} className="btn btn-secondary btn-block" target="_blank" rel="noreferrer">
          Abrir no Google Maps
        </a>
        <p className="wa-line">
          <WhatsAppIcon />
          <span>
            Dúvidas? Fale pelo{' '}
            <a href={brand.contact.whatsappUrl} target="_blank" rel="noreferrer">
              WhatsApp {brand.contact.whatsappDisplay}
            </a>
          </span>
        </p>
      </section>
    </>
  );
}
