import { Link } from 'react-router-dom';
import { brand } from '../config/brand';
import { LineIcon, type LineIconName } from '../components/LineIcon';
import { PlaceholderImage } from '../components/PlaceholderImage';
import { SetupNotice } from '../components/SetupNotice';
import { fetchMenu } from '../features/catalog/catalogApi';
import { groupMenu } from '../features/catalog/catalogLogic';
import { useAsync } from '../lib/useAsync';

/** Atalhos para as categorias com produtos. Sem dados, a seção não aparece. */
function HomeCategories() {
  const menu = useAsync(fetchMenu, []);
  if (menu.status !== 'success') return null;
  const sections = groupMenu(menu.data.categories, menu.data.products);
  if (sections.length === 0) return null;
  return (
    <section className="home-categories" aria-labelledby="categorias">
      <h2 id="categorias">Categorias</h2>
      <nav className="chips" aria-label="Categorias do cardápio">
        {sections.map((s) => (
          <Link key={s.category.id} to={`/cardapio?categoria=${s.category.id}`} className="chip">
            {s.category.name}
            <span className="chip-count">{s.products.length}</span>
          </Link>
        ))}
      </nav>
    </section>
  );
}

const QUICK_INFO: { icon: LineIconName; title: string; text: string }[] = [
  { icon: 'clock', title: 'Retirada', text: brand.pickupHoursText },
  { icon: 'calendar', title: 'Agendamento', text: 'Você escolhe o dia e o horário' },
  { icon: 'pix', title: 'Pagamento', text: 'Pix ou na retirada' },
  { icon: 'heart', title: 'Feito em casa', text: 'Pela Tati, com carinho' },
];

/** Respostas rápidas para as dúvidas mais comuns, logo abaixo da capa. */
function QuickInfo() {
  return (
    <section className="quick-info" aria-label="Informações rápidas">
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

export function HomePage() {
  return (
    <>
      <SetupNotice />
      <section className="hero">
        <div className="hero-media">
          {brand.heroImageSrc ? (
            <img src={brand.heroImageSrc} alt={brand.heroImageAlt} />
          ) : (
            <PlaceholderImage label="Imagem de capa provisória" />
          )}
          <span className="seal" aria-hidden="true">
            <span className="seal-small">Feito</span>
            <span className="seal-script">com amor</span>
            <span className="seal-heart">♥</span>
          </span>
        </div>
        <div className="hero-body">
          <p className="overline">{brand.overline}</p>
          <h1 className="hero-title">{brand.name}</h1>
          <p>{brand.tagline}</p>
          <p className="hero-sub">Escolha no cardápio, agende o horário e retire no {brand.storeName}.</p>
          <Link to="/cardapio" className="btn">
            Ver cardápio
          </Link>
        </div>
      </section>

      <QuickInfo />

      <HomeCategories />

      <section className="card" aria-labelledby="como-funciona">
        <h2 id="como-funciona">Como funciona</h2>
        <ol className="steps">
          <li>Monte seu pedido no cardápio.</li>
          <li>Escolha o dia e o horário de retirada.</li>
          <li>Pague por Pix (copiando a chave) ou na retirada.</li>
          <li>Acompanhe o status e retire no horário combinado.</li>
        </ol>
      </section>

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
        <p>
          Dúvidas? Fale pelo WhatsApp{' '}
          <a href={brand.contact.whatsappUrl} target="_blank" rel="noreferrer">
            {brand.contact.whatsappDisplay}
          </a>
          .
        </p>
      </section>
    </>
  );
}
