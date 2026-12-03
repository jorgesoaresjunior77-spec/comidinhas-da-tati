import { useState } from 'react';
import { LoadError, Loading } from '../../components/LoadError';
import { brand } from '../../config/brand';
import {
  MAX_BANNERS,
  addSiteImage,
  deleteSiteImage,
  imageUrl,
  listCategories,
  listProducts,
  listSiteImages,
  removeCategoryImage,
  setCategoryImage,
  setSingleImage,
  updateSiteImage,
  type AdminCategory,
  type AdminProduct,
  type AdminSiteImage,
} from '../../features/admin/adminApi';
import { adminErrorMessage } from '../../features/admin/adminLogic';
import { discountedPrice } from '../../features/catalog/catalogLogic';
import { formatBRL } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';

type Msg = { kind: 'ok' | 'error'; text: string } | null;

const load = () => Promise.all([listSiteImages(), listCategories(), listProducts()]);

/** Imagens do app: foto da capa, banners de promoção e fotos das categorias. */
export function AdminImagesPage() {
  const res = useAsync(load, []);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="as imagens" />;
  const [images, categories, products] = res.data;
  const hero = images.find((i) => i.kind === 'hero') ?? null;
  const banners = images.filter((i) => i.kind === 'banner');

  const act = async (fn: () => Promise<void>, ok: string) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ kind: 'ok', text: ok });
    } catch (err) {
      setMsg({ kind: 'error', text: adminErrorMessage(err) });
    } finally {
      setBusy(false);
      res.reload();
    }
  };

  return (
    <>
      <h1>Imagens do app</h1>
      <p className="form-hint">
        Fotos de celular servem: o painel reduz o tamanho antes de enviar. Prefira luz natural e fundo claro.
      </p>
      {msg && (
        <p className={`notice ${msg.kind === 'ok' ? 'notice-success' : 'notice-error'}`} role="status">
          {msg.text}
        </p>
      )}
      <HeroSection hero={hero} busy={busy} act={act} />
      <BannerSection banners={banners} categories={categories} products={products} busy={busy} act={act} />
      <CategorySection categories={categories} busy={busy} act={act} />
    </>
  );
}

type Act = (fn: () => Promise<void>, ok: string) => Promise<void>;

export function FileButton({
  label,
  busy,
  onFile,
  small,
}: {
  label: string;
  busy: boolean;
  onFile: (f: File) => void;
  small?: boolean;
}) {
  return (
    <label className={`btn ${small ? 'btn-small ' : ''}btn-secondary${busy ? ' is-disabled' : ''}`}>
      {busy ? 'Enviando…' : label}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFile(f);
        }}
      />
    </label>
  );
}

function HeroSection({ hero, busy, act }: { hero: AdminSiteImage | null; busy: boolean; act: Act }) {
  const [alt, setAlt] = useState(hero?.alt_text ?? '');
  const src = hero ? imageUrl(hero.storage_path) : brand.heroImageSrc;
  return (
    <section className="card admin-section" aria-labelledby="img-capa">
      <h2 id="img-capa">Foto da capa</h2>
      <p className="form-hint">Aparece no topo da página inicial, com o nome e o texto por cima. Use foto na horizontal.</p>
      {src && <img className="admin-hero-preview" src={src} alt="" />}
      {!hero && <p className="form-hint">Hoje: foto padrão da Tati.</p>}
      <label className="field">
        <span>Descrição da foto (para quem usa leitor de tela)</span>
        <input value={alt} maxLength={200} placeholder="Ex.: Tati finalizando uma pizza" onChange={(e) => setAlt(e.target.value)} />
      </label>
      <div className="admin-actions">
        <FileButton
          label={hero ? 'Trocar foto da capa' : 'Enviar foto da capa'}
          busy={busy}
          onFile={(f) => void act(() => setSingleImage('hero', f, alt, hero), 'Foto da capa atualizada.')}
        />
        {hero && (
          <>
            <button
              type="button"
              className="btn btn-small btn-secondary"
              disabled={busy || alt === hero.alt_text}
              onClick={() => void act(() => updateSiteImage(hero.id, { alt_text: alt.trim() }), 'Descrição salva.')}
            >
              Salvar descrição
            </button>
            <button
              type="button"
              className="link-button"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Voltar para a foto padrão da Tati?'))
                  void act(() => deleteSiteImage(hero), 'Capa voltou para a foto padrão.');
              }}
            >
              Usar foto padrão
            </button>
          </>
        )}
      </div>
    </section>
  );
}

type LinkOption = { value: string; label: string; disabled?: boolean };
type LinkGroup = { label: string | null; options: LinkOption[] };

/**
 * Destinos do banner: cardápio, categoria ou produto. Os produtos vêm em dois
 * blocos, separados por uma linha: preço normal e com desconto.
 */
function linkGroups(categories: AdminCategory[], products: AdminProduct[]): LinkGroup[] {
  const catDiscount = new Map(categories.map((c) => [c.id, c.discount_percent ?? null]));
  const withPct = products.map((p) => ({ p, pct: p.discount_percent ?? catDiscount.get(p.category_id) ?? null }));
  const normal = withPct.filter((x) => !x.pct);
  const promo = withPct.filter((x) => x.pct);
  const sep = (key: string): LinkOption => ({ value: `sep-${key}`, label: '──────────────', disabled: true });
  return [
    {
      label: null,
      options: [
        { value: '', label: 'Sem link (só imagem)' },
        { value: '/cardapio', label: 'Cardápio completo' },
      ],
    },
    { label: 'Categorias', options: categories.map((c) => ({ value: `/cardapio?categoria=${c.id}`, label: c.name })) },
    {
      label: 'Produtos',
      options: [
        ...normal.map(({ p }) => ({ value: `/produto/${p.id}`, label: `${p.name} · ${formatBRL(p.price_cents)}` })),
        ...(promo.length ? [sep('promo')] : []),
      ],
    },
    {
      label: 'Produtos com desconto',
      options: promo.map(({ p, pct }) => ({
        value: `/produto/${p.id}`,
        label: `${p.name} · ${formatBRL(discountedPrice(p.price_cents, pct))} (-${pct}%)`,
      })),
    },
  ].filter((g) => g.options.length > 0);
}

function LinkSelect({ groups, value, disabled, onChange }: { groups: LinkGroup[]; value: string; disabled?: boolean; onChange: (v: string) => void }) {
  const known = value === '' || groups.some((g) => g.options.some((o) => o.value === value));
  const opt = (o: LinkOption) => (
    <option key={o.value} value={o.value} disabled={o.disabled}>
      {o.label}
    </option>
  );
  return (
    <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {!known && <option value={value}>Link antigo (removido do cardápio)</option>}
      {groups.map((g) =>
        g.label ? (
          <optgroup key={g.label} label={g.label}>
            {g.options.map(opt)}
          </optgroup>
        ) : (
          g.options.map(opt)
        ),
      )}
    </select>
  );
}

function BannerSection({
  banners,
  categories,
  products,
  busy,
  act,
}: {
  banners: AdminSiteImage[];
  categories: AdminCategory[];
  products: AdminProduct[];
  busy: boolean;
  act: Act;
}) {
  const [alt, setAlt] = useState('');
  const [link, setLink] = useState('');
  const groups = linkGroups(categories, products);
  const full = banners.length >= MAX_BANNERS;

  const move = (i: number, dir: -1 | 1) => {
    const a = banners[i]!;
    const b = banners[i + dir]!;
    void act(async () => {
      // Reescreve a ordem toda para não depender de valores repetidos.
      const order = [...banners];
      order[i] = b;
      order[i + dir] = a;
      for (const [idx, img] of order.entries()) await updateSiteImage(img.id, { sort_order: idx });
    }, 'Ordem atualizada.');
  };

  return (
    <section className="card admin-section" aria-labelledby="img-banners">
      <h2 id="img-banners">
        Banners de promoção{' '}
        <span className="form-hint">
          ({banners.length} de {MAX_BANNERS})
        </span>
      </h2>
      <p className="form-hint">
        Ficam logo abaixo da capa e passam sozinhos a cada 10 segundos; o cliente também pode arrastar com o dedo. Use
        imagens na horizontal (proporção 2:1, por exemplo 1600 × 800). Sem banners, a faixa não aparece.
      </p>

      {banners.length > 0 && (
        <ul className="admin-banner-list">
          {banners.map((b, i) => (
            <li key={b.id}>
              <img src={imageUrl(b.storage_path)} alt="" />
              <div className="admin-banner-fields">
                <span className="form-hint">{b.alt_text || 'Sem descrição'}</span>
                <label className="field">
                  <span className="sr-only">Link do banner {i + 1}</span>
                  <LinkSelect
                    groups={groups}
                    value={b.link_path ?? ''}
                    disabled={busy}
                    onChange={(v) => void act(() => updateSiteImage(b.id, { link_path: v || null }), 'Link salvo.')}
                  />
                </label>
                <div className="admin-actions">
                  <button type="button" className="btn btn-small btn-secondary" disabled={busy || i === 0} onClick={() => move(i, -1)}>
                    ↑ <span className="sr-only">Subir banner {i + 1}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-secondary"
                    disabled={busy || i === banners.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    ↓ <span className="sr-only">Descer banner {i + 1}</span>
                  </button>
                  <button
                    type="button"
                    className="link-button"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm('Remover este banner?')) void act(() => deleteSiteImage(b), 'Banner removido.');
                    }}
                  >
                    Remover
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {full ? (
        <p className="notice">O banner já tem {MAX_BANNERS} imagens. Remova uma para enviar outra.</p>
      ) : (
        <div className="admin-banner-new">
          <h3 className="h-small">Novo banner</h3>
          <div className="field-row">
            <label className="field">
              <span>Descrição (ex.: “Lasanha da semana”)</span>
              <input value={alt} maxLength={200} onChange={(e) => setAlt(e.target.value)} />
            </label>
            <label className="field">
              <span>Ao tocar, abre</span>
              <LinkSelect groups={groups} value={link} onChange={setLink} />
            </label>
          </div>
          <FileButton
            label="Enviar imagem do banner"
            busy={busy}
            onFile={(f) =>
              void act(async () => {
                await addSiteImage('banner', f, alt, link || null, banners.length);
                setAlt('');
              }, 'Banner adicionado.')
            }
          />
        </div>
      )}
    </section>
  );
}

function CategorySection({ categories, busy, act }: { categories: AdminCategory[]; busy: boolean; act: Act }) {
  return (
    <section className="card admin-section" aria-labelledby="img-categorias">
      <h2 id="img-categorias">Fotos das categorias</h2>
      <p className="form-hint">
        Aparecem redondas na página inicial, com o nome embaixo. Sem foto própria, o site usa a primeira foto de um
        produto da categoria.
      </p>
      {categories.length === 0 && <p className="form-hint">Crie categorias em Cardápio.</p>}
      <ul className="admin-category-images">
        {categories.map((c) => (
          <li key={c.id}>
            <span className="category-circle">
              {c.image_path ? <img src={imageUrl(c.image_path)} alt="" /> : <span aria-hidden="true">—</span>}
            </span>
            <strong>{c.name}</strong>
            <FileButton
              small
              label={c.image_path ? 'Trocar' : 'Enviar foto'}
              busy={busy}
              onFile={(f) => void act(() => setCategoryImage(c, f), `Foto de “${c.name}” salva.`)}
            />
            {c.image_path && (
              <button
                type="button"
                className="link-button"
                disabled={busy}
                onClick={() => void act(() => removeCategoryImage(c), `Foto de “${c.name}” removida.`)}
              >
                Remover
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
