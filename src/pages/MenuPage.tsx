import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { LoadError, Loading } from '../components/LoadError';
import { SetupNotice } from '../components/SetupNotice';
import { fetchMenu } from '../features/catalog/catalogApi';
import { groupMenu } from '../features/catalog/catalogLogic';
import { ProductCard } from '../features/catalog/ProductCard';
import { useAsync } from '../lib/useAsync';

/**
 * Cardápio por categorias, lido do Supabase. Nenhum produto, preço ou
 * ingrediente é escrito no código: tudo vem do cadastro do painel.
 */
export function MenuPage() {
  const menu = useAsync(fetchMenu, []);
  const [params] = useSearchParams();
  const selected = params.get('categoria');

  let content;
  if (menu.status === 'loading') {
    content = <Loading label="Carregando cardápio…" />;
  } else if (menu.status === 'error') {
    content = <LoadError onRetry={menu.reload} what="o cardápio" />;
  } else {
    const sections = groupMenu(menu.data.categories, menu.data.products);
    const visible = selected ? sections.filter((s) => s.category.id === selected) : sections;
    if (sections.length === 0) {
      content = (
        <EmptyState icon="🍽️" title="Cardápio em preparação">
          <p>Os produtos aparecerão aqui assim que forem cadastrados no painel.</p>
        </EmptyState>
      );
    } else {
      content = (
        <>
          {sections.length > 1 && (
            <nav className="chips" aria-label="Categorias">
              <Link to="/cardapio" className="chip" aria-current={!selected ? 'page' : undefined}>
                Tudo
              </Link>
              {sections.map((s) => (
                <Link
                  key={s.category.id}
                  to={`/cardapio?categoria=${s.category.id}`}
                  className="chip"
                  aria-current={selected === s.category.id ? 'page' : undefined}
                >
                  {s.category.name}
                </Link>
              ))}
            </nav>
          )}
          {visible.length === 0 && (
            <EmptyState icon="🔎" title="Categoria não encontrada">
              <Link to="/cardapio">Ver o cardápio completo</Link>
            </EmptyState>
          )}
          {visible.map((s) => (
            <section key={s.category.id} className="menu-section" aria-labelledby={`cat-${s.category.id}`}>
              <h2 id={`cat-${s.category.id}`}>{s.category.name}</h2>
              <div className="product-grid">
                {s.products.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            </section>
          ))}
        </>
      );
    }
  }

  return (
    <>
      <SetupNotice />
      <h1>Cardápio</h1>
      {content}
    </>
  );
}
