import { Link } from 'react-router-dom';
import { brand } from '../config/brand';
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
        </div>
        <div className="hero-body">
          <h1 className="hero-title">{brand.name}</h1>
          <p>{brand.tagline}</p>
          <p className="hero-sub">Escolha no cardápio, agende o horário e retire no {brand.storeName}.</p>
          <Link to="/cardapio" className="btn">
            Ver cardápio
          </Link>
        </div>
      </section>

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

      <section className="card" aria-labelledby="onde">
        <h2 id="onde">Onde retirar</h2>
        <p>
          {brand.storeName} · {brand.contact.address}
        </p>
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
