// Testes das migrations num Postgres embutido (PGlite), com stubs de auth/storage.
// Cobrem RLS, criação de pedido, idempotência, estoque, agenda e pagamento manual.
// Limite: PGlite tem uma conexão só, então corridas concorrentes reais
// (dois clientes ao mesmo tempo) não são exercitadas aqui.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '..')
const ADMIN = '00000000-0000-4000-8000-000000000001'
const USER = '00000000-0000-4000-8000-000000000002'

let db: PGlite
let tomorrow: string
let catVisible: string
let catHidden: string
let pBolo: string // estoque 5, R$ 12,50
let pTorta: string // sem controle de estoque, R$ 30,00
let pInativo: string
let pOculto: string

type Role = 'anon' | 'authenticated'

async function as<T>(role: Role, sub: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [sub ?? ''])
  await db.exec(`set role ${role}`)
  try {
    return await fn()
  } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}

const anon = <T>(fn: () => Promise<T>) => as('anon', null, fn)
const admin = <T>(fn: () => Promise<T>) => as('authenticated', ADMIN, fn)

interface OrderResult {
  code: string
  access_token: string
  total_cents: number
  duplicate: boolean
}

interface OrderInput {
  key?: string
  date?: string
  start?: string
  method?: 'pix_key' | 'pay_at_pickup'
  phone?: string
  items: { product_id: string; quantity: number; notes?: string }[]
}

async function createOrder(input: OrderInput): Promise<OrderResult> {
  const res = await db.query<{ r: OrderResult }>(
    `select public.create_order($1, $2, $3, $4, $5, $6, $7, $8) as r`,
    [
      input.key ?? crypto.randomUUID(),
      'Cliente Teste',
      // Telefone diferente por pedido para não esbarrar no limite por telefone.
      input.phone ?? `(11) 9${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
      null,
      input.date ?? tomorrow,
      input.start ?? '12:00',
      input.method ?? 'pay_at_pickup',
      JSON.stringify(input.items),
    ],
  )
  return res.rows[0]!.r
}

async function stockOf(id: string): Promise<number> {
  const r = await db.query<{ q: number }>('select stock_quantity as q from public.products where id = $1', [id])
  return r.rows[0]!.q
}

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query<T>(sql, params)
  return r.rows[0]!
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(readFileSync(join(root, 'tests', 'supabaseStubs.sql'), 'utf8'))
  const dir = join(root, 'migrations')
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, file), 'utf8'))
  }

  // Dados de teste (fictícios, só para o teste).
  await db.query(`insert into auth.users (id, email) values ($1, 'admin@teste.local'), ($2, 'user@teste.local')`, [ADMIN, USER])
  await db.query(`insert into public.admins (user_id) values ($1)`, [ADMIN])
  ;({ id: catVisible } = await one<{ id: string }>(`insert into public.categories (name) values ('Visível') returning id`))
  ;({ id: catHidden } = await one<{ id: string }>(`insert into public.categories (name, is_visible) values ('Oculta', false) returning id`))
  const ins = `insert into public.products (category_id, name, price_cents, track_stock, stock_quantity, is_active)
               values ($1, $2, $3, $4, $5, $6) returning id`
  ;({ id: pBolo } = await one<{ id: string }>(ins, [catVisible, 'Bolo teste', 1250, true, 5, true]))
  ;({ id: pTorta } = await one<{ id: string }>(ins, [catVisible, 'Torta teste', 3000, false, 0, true]))
  ;({ id: pInativo } = await one<{ id: string }>(ins, [catVisible, 'Inativo teste', 100, false, 0, false]))
  ;({ id: pOculto } = await one<{ id: string }>(ins, [catHidden, 'Oculto teste', 100, false, 0, true]))

  // Agenda: todos os dias, 08:00–20:00, 2 pedidos por horário de 30 min.
  await db.exec(`insert into public.pickup_windows (weekday, start_time, end_time, capacity_per_slot)
                 select d, '08:00', '20:00', 2 from generate_series(0, 6) d`)
  ;({ d: tomorrow } = await one<{ d: string }>(`select (public.store_now()::date + 1)::text as d`))
}, 60_000)

describe('RLS e permissões', () => {
  it('visitante vê só categorias visíveis e produtos ativos', async () => {
    const cats = await anon(() => db.query<{ name: string }>('select name from public.categories'))
    expect(cats.rows.map((r) => r.name)).toEqual(['Visível'])
    const prods = await anon(() => db.query<{ id: string }>('select id from public.products'))
    const ids = prods.rows.map((r) => r.id)
    expect(ids).toContain(pBolo)
    expect(ids).not.toContain(pInativo)
    expect(ids).not.toContain(pOculto)
  })

  it('visitante não lê pedidos, configurações nem admins', async () => {
    for (const t of ['orders', 'order_items', 'store_settings', 'admins', 'stock_movements']) {
      await expect(anon(() => db.query(`select * from public.${t}`))).rejects.toThrow(/permission denied/)
    }
  })

  it('visitante não altera o cardápio nem cria pedido direto na tabela', async () => {
    await expect(anon(() => db.query(`insert into public.categories (name) values ('x')`))).rejects.toThrow(/permission denied/)
    await expect(anon(() => db.query(`update public.products set price_cents = 1`))).rejects.toThrow(/permission denied/)
    await expect(
      as('authenticated', USER, () =>
        db.query(`insert into public.orders (code, idempotency_key, customer_name, customer_phone, pickup_date,
                   pickup_start, pickup_end, payment_method, payment_status, total_cents)
                   values ('X', gen_random_uuid(), 'Ana', '11912345678', current_date, '10:00', '10:30',
                   'pay_at_pickup', 'pay_at_pickup', 0)`),
      ),
    ).rejects.toThrow(/permission denied/)
  })

  it('usuário logado que não é admin não vê pedidos nem altera cardápio', async () => {
    await createOrder({ items: [{ product_id: pTorta, quantity: 1 }], start: '08:00' })
    const r = await as('authenticated', USER, () => db.query('select * from public.orders'))
    expect(r.rows).toHaveLength(0)
    const upd = await as('authenticated', USER, () =>
      db.query(`update public.products set price_cents = 1 where id = $1 returning id`, [pBolo]),
    )
    expect(upd.rows).toHaveLength(0)
  })

  it('funções internas não são executáveis pelo cliente', async () => {
    await expect(
      anon(() =>
        db.query(
          `select public._create_order_impl(gen_random_uuid(), 'a', '1', null, current_date, '10:00', 'pay_at_pickup', '[]')`,
        ),
      ),
    ).rejects.toThrow(/permission denied/)
    await expect(anon(() => db.query('select * from public.order_rate_log'))).rejects.toThrow(/permission denied/)
    await expect(anon(() => db.query(`select * from public.validate_pickup_slot(current_date, '10:00')`))).rejects.toThrow(
      /permission denied/,
    )
  })

  it('só admin envia fotos ao Storage', async () => {
    await expect(
      as('authenticated', USER, () => db.query(`insert into storage.objects (bucket_id, name) values ('product-images', 'a.jpg')`)),
    ).rejects.toThrow(/row-level security/)
    const ok = await admin(() =>
      db.query(`insert into storage.objects (bucket_id, name) values ('product-images', 'b.jpg') returning id`),
    )
    expect(ok.rows).toHaveLength(1)
  })
})

describe('criação de pedido', () => {
  it('calcula o total no banco, reserva estoque e guarda o snapshot', async () => {
    const before = await stockOf(pBolo)
    const r = await anon(() =>
      createOrder({ start: '09:00', phone: '(11) 91234-5678', items: [{ product_id: pBolo, quantity: 2, notes: 'sem açúcar' }, { product_id: pTorta, quantity: 1 }] }),
    )
    expect(r.total_cents).toBe(2 * 1250 + 3000)
    expect(r.code).toMatch(/^[0-9A-F]{6}$/)
    expect(await stockOf(pBolo)).toBe(before - 2)

    const order = await one<{ customer_phone: string; payment_status: string; status: string }>(
      'select customer_phone, payment_status, status from public.orders where code = $1',
      [r.code],
    )
    expect(order).toEqual({ customer_phone: '11912345678', payment_status: 'pay_at_pickup', status: 'awaiting_confirmation' })

    // Alterar o preço depois não muda o pedido.
    await db.query('update public.products set price_cents = 9999 where id = $1', [pBolo])
    const item = await one<{ unit_price_cents: number; notes: string }>(
      `select i.unit_price_cents, i.notes from public.order_items i join public.orders o on o.id = i.order_id
       where o.code = $1 and i.product_id = $2`,
      [r.code, pBolo],
    )
    expect(item).toEqual({ unit_price_cents: 1250, notes: 'sem açúcar' })
    await db.query('update public.products set price_cents = 1250 where id = $1', [pBolo])
  })

  it('reenvio com a mesma chave devolve o mesmo pedido sem duplicar', async () => {
    const key = crypto.randomUUID()
    const before = await stockOf(pBolo)
    const a = await anon(() => createOrder({ key, start: '09:30', items: [{ product_id: pBolo, quantity: 1 }] }))
    const b = await anon(() => createOrder({ key, start: '09:30', items: [{ product_id: pBolo, quantity: 1 }] }))
    expect(b.code).toBe(a.code)
    expect(b.duplicate).toBe(true)
    expect(await stockOf(pBolo)).toBe(before - 1)
    const n = await one<{ n: number }>('select count(*)::int as n from public.orders where idempotency_key = $1', [key])
    expect(n.n).toBe(1)
  })

  it('recusa quantidade acima do estoque sem alterar nada', async () => {
    const before = await stockOf(pBolo)
    await expect(
      anon(() => createOrder({ start: '10:00', items: [{ product_id: pBolo, quantity: before + 1 }] })),
    ).rejects.toThrow('OUT_OF_STOCK')
    expect(await stockOf(pBolo)).toBe(before)
  })

  it('soma itens repetidos antes de checar o estoque', async () => {
    const s = await stockOf(pBolo)
    await expect(
      anon(() =>
        createOrder({ start: '10:00', items: [{ product_id: pBolo, quantity: s }, { product_id: pBolo, quantity: 1 }] }),
      ),
    ).rejects.toThrow('OUT_OF_STOCK')
  })

  it('recusa produto inativo, de categoria oculta ou inexistente', async () => {
    for (const id of [pInativo, pOculto, crypto.randomUUID()]) {
      await expect(anon(() => createOrder({ start: '10:00', items: [{ product_id: id, quantity: 1 }] }))).rejects.toThrow(
        'PRODUCT_UNAVAILABLE',
      )
    }
  })

  it('recusa carrinho vazio e quantidade inválida', async () => {
    await expect(anon(() => createOrder({ items: [] }))).rejects.toThrow('INVALID_ITEMS')
    await expect(anon(() => createOrder({ items: [{ product_id: pTorta, quantity: 0 }] }))).rejects.toThrow('INVALID_ITEMS')
    await expect(anon(() => createOrder({ items: [{ product_id: pTorta, quantity: 100 }] }))).rejects.toThrow('INVALID_ITEMS')
  })

  it('Pix só é aceito quando a chave estiver configurada', async () => {
    await expect(
      anon(() => createOrder({ start: '10:30', method: 'pix_key', items: [{ product_id: pTorta, quantity: 1 }] })),
    ).rejects.toThrow('PIX_UNAVAILABLE')
  })
})

describe('agenda de retirada', () => {
  it('bloqueia horário lotado e libera quando um pedido é cancelado', async () => {
    const a = await anon(() => createOrder({ start: '14:00', items: [{ product_id: pTorta, quantity: 1 }] }))
    await anon(() => createOrder({ start: '14:00', items: [{ product_id: pTorta, quantity: 1 }] }))
    await expect(anon(() => createOrder({ start: '14:00', items: [{ product_id: pTorta, quantity: 1 }] }))).rejects.toThrow(
      'SLOT_FULL',
    )

    const slots = await anon(() =>
      db.query<{ start_time: string }>(`select start_time::text from public.get_available_slots($1::date, 1)`, [tomorrow]),
    )
    expect(slots.rows.map((s) => s.start_time)).not.toContain('14:00:00')
    expect(slots.rows.map((s) => s.start_time)).toContain('14:30:00')

    await admin(() => db.query(`update public.orders set status = 'cancelled' where code = $1`, [a.code]))
    await anon(() => createOrder({ start: '14:00', items: [{ product_id: pTorta, quantity: 1 }] }))
  })

  it('recusa horário fora da grade, fora do expediente, passado e em data fechada', async () => {
    const items = [{ product_id: pTorta, quantity: 1 }]
    await expect(anon(() => createOrder({ start: '12:10', items }))).rejects.toThrow('SLOT_UNAVAILABLE')
    await expect(anon(() => createOrder({ start: '19:45', items }))).rejects.toThrow('SLOT_UNAVAILABLE')
    await expect(anon(() => createOrder({ start: '21:00', items }))).rejects.toThrow('SLOT_UNAVAILABLE')
    const yesterday = (await one<{ d: string }>(`select (public.store_now()::date - 1)::text as d`)).d
    await expect(anon(() => createOrder({ date: yesterday, items }))).rejects.toThrow('SLOT_OUT_OF_RANGE')
    const far = (await one<{ d: string }>(`select (public.store_now()::date + 30)::text as d`)).d
    await expect(anon(() => createOrder({ date: far, items }))).rejects.toThrow('SLOT_OUT_OF_RANGE')

    const closed = (await one<{ d: string }>(`select (public.store_now()::date + 2)::text as d`)).d
    await admin(() => db.query(`insert into public.pickup_closures (closed_date, reason) values ($1, 'Folga')`, [closed]))
    await expect(anon(() => createOrder({ date: closed, items }))).rejects.toThrow('SLOT_CLOSED')
    const slots = await anon(() => db.query(`select * from public.get_available_slots($1::date, 1)`, [closed]))
    expect(slots.rows).toHaveLength(0)
  })
})

describe('pagamento manual', () => {
  it('"Já fiz o Pix" só sinaliza; quem confirma é o admin', async () => {
    await admin(() =>
      db.query(`update public.store_settings set pix_key_type = 'random', pix_key = 'chave-de-teste', pix_receiver_name = 'Teste'`),
    )
    const info = await anon(() => one<{ i: { pix_key: string } }>('select public.get_checkout_info() as i'))
    expect(info.i.pix_key).toBe('chave-de-teste')

    const r = await anon(() => createOrder({ start: '15:00', method: 'pix_key', items: [{ product_id: pTorta, quantity: 1 }] }))
    const view = await anon(() =>
      one<{ o: { payment_status: string; items: unknown[] } }>('select public.get_order_public($1, $2) as o', [
        r.code,
        r.access_token,
      ]),
    )
    expect(view.o.payment_status).toBe('pending')
    expect(view.o.items).toHaveLength(1)

    const reported = await anon(() =>
      one<{ s: string }>('select public.customer_report_pix_paid($1, $2) as s', [r.code, r.access_token]),
    )
    expect(reported.s).toBe('customer_reports_paid')

    await admin(() => db.query(`update public.orders set payment_status = 'confirmed' where code = $1`, [r.code]))
    const o = await one<{ payment_confirmed_by: string; payment_confirmed_at: string | null }>(
      'select payment_confirmed_by, payment_confirmed_at from public.orders where code = $1',
      [r.code],
    )
    expect(o.payment_confirmed_by).toBe(ADMIN)
    expect(o.payment_confirmed_at).not.toBeNull()

    // Depois de confirmado, o cliente não volta o status.
    const again = await anon(() =>
      one<{ s: string }>('select public.customer_report_pix_paid($1, $2) as s', [r.code, r.access_token]),
    )
    expect(again.s).toBe('confirmed')
  })

  it('código ou token errado não revelam o pedido', async () => {
    const r = await anon(() => createOrder({ start: '15:30', items: [{ product_id: pTorta, quantity: 1 }] }))
    const wrong = await anon(() =>
      one<{ o: unknown }>('select public.get_order_public($1, $2) as o', [r.code, crypto.randomUUID()]),
    )
    expect(wrong.o).toBeNull()
    await expect(
      anon(() => db.query('select public.customer_report_pix_paid($1, $2)', [r.code, crypto.randomUUID()])),
    ).rejects.toThrow('ORDER_NOT_FOUND')
  })
})

describe('painel: estoque e status', () => {
  it('cancelamento devolve o estoque reservado uma única vez', async () => {
    const before = await stockOf(pBolo)
    const r = await anon(() => createOrder({ start: '16:00', items: [{ product_id: pBolo, quantity: 2 }] }))
    expect(await stockOf(pBolo)).toBe(before - 2)
    await admin(() => db.query(`update public.orders set status = 'cancelled' where code = $1`, [r.code]))
    expect(await stockOf(pBolo)).toBe(before)

    const mv = await db.query<{ reason: string; delta: number }>(
      `select m.reason::text, m.delta from public.stock_movements m join public.orders o on o.id = m.order_id
       where o.code = $1 order by m.id`,
      [r.code],
    )
    expect(mv.rows).toEqual([
      { reason: 'order_reserve', delta: -2 },
      { reason: 'order_cancel_release', delta: 2 },
    ])
  })

  it('pedido cancelado ou concluído não muda de status; total é imutável', async () => {
    const r = await anon(() => createOrder({ start: '16:30', items: [{ product_id: pTorta, quantity: 1 }] }))
    await expect(admin(() => db.query(`update public.orders set total_cents = 1 where code = $1`, [r.code]))).rejects.toThrow(
      'IMMUTABLE_FIELD',
    )
    await admin(() => db.query(`update public.orders set status = 'completed' where code = $1`, [r.code]))
    await expect(
      admin(() => db.query(`update public.orders set status = 'preparing' where code = $1`, [r.code])),
    ).rejects.toThrow('ORDER_CLOSED')
  })

  it('ajuste manual de estoque fica registrado', async () => {
    const before = await stockOf(pBolo)
    await admin(() => db.query('update public.products set stock_quantity = stock_quantity + 10 where id = $1', [pBolo]))
    const m = await one<{ delta: number; reason: string; created_by: string }>(
      `select delta, reason::text, created_by from public.stock_movements where product_id = $1 order by id desc limit 1`,
      [pBolo],
    )
    expect(m).toEqual({ delta: 10, reason: 'manual_adjust', created_by: ADMIN })
    expect(await stockOf(pBolo)).toBe(before + 10)
  })
})

describe('limite de pedidos (anti-spam)', () => {
  // Outro dia, para não disputar vagas com os testes anteriores.
  const day = async () => (await one<{ d: string }>(`select (public.store_now()::date + 3)::text as d`)).d

  it('até 5 pedidos por hora por telefone; reenvio não conta', async () => {
    await db.query('delete from public.order_rate_log')
    const date = await day()
    const phone = '(21) 98888-7777'
    const item = [{ product_id: pTorta, quantity: 1 }]
    let key = ''
    for (const start of ['08:00', '08:30', '09:00', '09:30', '10:00']) {
      key = crypto.randomUUID()
      await anon(() => createOrder({ key, phone, date, start, items: item }))
    }
    const again = await anon(() => createOrder({ key, phone, date, start: '10:00', items: item }))
    expect(again.duplicate).toBe(true)
    await expect(anon(() => createOrder({ phone, date, start: '10:30', items: item }))).rejects.toThrow('RATE_LIMITED')
    // Outro telefone segue normal.
    await anon(() => createOrder({ date, start: '10:30', items: item }))
    await db.query('delete from public.order_rate_log')
  })

  it('até 10 pedidos por hora pela mesma conexão, com IP guardado só como hash', async () => {
    await db.query('delete from public.order_rate_log')
    const date = await day()
    const headers = JSON.stringify({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })
    await db.query(`select set_config('request.headers', $1, false)`, [headers])
    try {
      await anon(() => createOrder({ date, start: '11:00', items: [{ product_id: pTorta, quantity: 1 }] }))
      const row = await one<{ ip_hash: string }>('select ip_hash from public.order_rate_log')
      expect(row.ip_hash).toMatch(/^[0-9a-f]{32}$/)
      expect(row.ip_hash).not.toContain('203.0.113.7')
      await db.query(
        `insert into public.order_rate_log (ip_hash, phone) select $1, '0' from generate_series(1, 9)`,
        [row.ip_hash],
      )
      await expect(
        anon(() => createOrder({ date, start: '11:30', items: [{ product_id: pTorta, quantity: 1 }] })),
      ).rejects.toThrow('RATE_LIMITED')
    } finally {
      await db.query(`select set_config('request.headers', '', false)`)
      await db.query('delete from public.order_rate_log')
    }
  })
})

describe('comprovante do Pix', () => {
  const day = async () => (await one<{ d: string }>(`select (public.store_now()::date + 4)::text as d`)).d

  async function pixOrder(start: string) {
    await db.query(
      `update public.store_settings set pix_key_type = 'random', pix_key = '00000000-0000-4000-8000-000000000000' where id = 1`,
    )
    const date = await day()
    return anon(() => createOrder({ date, start, method: 'pix_key', items: [{ product_id: pTorta, quantity: 1 }] }))
  }
  const upload = (name: string) =>
    anon(() => db.query(`insert into storage.objects (bucket_id, name) values ('payment-receipts', $1)`, [name]))
  const attach = (code: string, token: string, path: string) =>
    anon(() => db.query<{ s: string }>(`select public.customer_attach_receipt($1, $2, $3) as s`, [code, token, path]))

  it('cliente envia só para a pasta do próprio pedido e não lê os arquivos', async () => {
    const r = await pixOrder('08:00')
    const path = `${r.access_token}/${crypto.randomUUID()}.jpg`
    await upload(path)
    // Pasta de outro pedido (token inventado) e nome fora do padrão são recusados.
    await expect(upload(`${crypto.randomUUID()}/${crypto.randomUUID()}.jpg`)).rejects.toThrow(/row-level security/)
    await expect(upload(`${r.access_token}/../x.jpg`)).rejects.toThrow(/row-level security/)
    const seen = await anon(() =>
      db.query(`select name from storage.objects where bucket_id = 'payment-receipts'`),
    )
    expect(seen.rows).toHaveLength(0)

    const s = await attach(r.code, r.access_token, path)
    expect(s.rows[0]!.s).toBe('customer_reports_paid')
    const pub = await anon(() =>
      one<{ r: { has_receipt: boolean; payment_status: string } }>(`select public.get_order_public($1, $2) as r`, [
        r.code,
        r.access_token,
      ]),
    )
    expect(pub.r.has_receipt).toBe(true)
    expect(pub.r.payment_status).toBe('customer_reports_paid') // não confirma sozinho

    const adm = await admin(() =>
      one<{ p: string }>(`select payment_receipt_path as p from public.orders where code = $1`, [r.code]),
    )
    expect(adm.p).toBe(path)
  })

  it('recusa arquivo inexistente, token errado e pedido com pagamento confirmado', async () => {
    const r = await pixOrder('08:30')
    await expect(attach(r.code, r.access_token, `${r.access_token}/${crypto.randomUUID()}.jpg`)).rejects.toThrow(
      'RECEIPT_NOT_FOUND',
    )
    await expect(attach(r.code, crypto.randomUUID(), 'x')).rejects.toThrow('ORDER_NOT_FOUND')
    await admin(() => db.query(`update public.orders set payment_status = 'confirmed' where code = $1`, [r.code]))
    await expect(upload(`${r.access_token}/${crypto.randomUUID()}.jpg`)).rejects.toThrow(/row-level security/)
    await expect(attach(r.code, r.access_token, 'x')).rejects.toThrow('RECEIPT_NOT_ALLOWED')
  })

  it('no máximo 5 arquivos por pedido', async () => {
    const r = await pixOrder('09:00')
    for (let i = 0; i < 5; i++) await upload(`${r.access_token}/${crypto.randomUUID()}.png`)
    await expect(upload(`${r.access_token}/${crypto.randomUUID()}.png`)).rejects.toThrow(/row-level security/)
  })
})

describe('imagens do app', () => {
  const add = (kind: string, link: string | null = null) =>
    admin(() =>
      db.query(`insert into public.site_images (kind, storage_path, link_path) values ($1, $2, $3)`, [
        kind,
        `site/${crypto.randomUUID()}.jpg`,
        link,
      ]),
    )

  it('visitante lê, mas só admin cria, troca e remove', async () => {
    await add('banner', '/cardapio')
    const rows = await anon(() => db.query('select id from public.site_images'))
    expect(rows.rows.length).toBeGreaterThan(0)
    await expect(
      anon(() => db.query(`insert into public.site_images (kind, storage_path) values ('banner', 'x.jpg')`)),
    ).rejects.toThrow(/permission denied/)
    await expect(
      as('authenticated', USER, () =>
        db.query(`insert into public.site_images (kind, storage_path) values ('banner', 'x.jpg')`),
      ),
    ).rejects.toThrow(/row-level security/)
    await expect(anon(() => db.query(`update public.categories set image_path = 'x.jpg'`))).rejects.toThrow(
      /permission denied/,
    )
  })

  it('uma capa só, até 6 banners e link apenas interno', async () => {
    await add('hero')
    await expect(add('hero')).rejects.toThrow(/duplicate key/)
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.site_images where kind = 'banner'`)
    for (let i = rows[0]!.n; i < 6; i++) await add('banner')
    await expect(add('banner')).rejects.toThrow('BANNER_LIMIT')
    await db.query(`delete from public.site_images where kind = 'banner'`)
    await expect(add('banner', 'https://golpe.example')).rejects.toThrow(/check constraint/)
  })
})

describe('mais pedidos', () => {
  it('ranking só com produtos à venda, mais vendidos primeiro, sem expor quantidades', async () => {
    const r = await anon(() =>
      db.query<{ product_id: string; has_sales: boolean }>('select * from public.best_sellers(3)'),
    )
    expect(r.rows.length).toBeLessThanOrEqual(3)
    expect(Object.keys(r.rows[0]!)).toEqual(['product_id', 'has_sales'])
    const ids = r.rows.map((x) => x.product_id)
    expect(ids).not.toContain(pInativo)
    expect(ids).not.toContain(pOculto)
    // Os testes anteriores venderam bolo e torta: os dois vêm antes de qualquer produto sem venda.
    expect(r.rows[0]!.has_sales).toBe(true)
    expect(ids.slice(0, 2).sort()).toEqual([pBolo, pTorta].sort())
  })
})

describe('espaço para eventos', () => {
  it('agenda pública mostra só datas futuras; só admin edita agenda e textos', async () => {
    await admin(() =>
      db.query(`insert into public.event_dates (event_date, status, note) values
        (current_date - 10, 'reserved', 'passada'), (current_date + 10, 'available', 'futura')`),
    )
    const pub = await anon(() => db.query<{ note: string }>('select note from public.event_dates'))
    expect(pub.rows.map((x) => x.note)).toEqual(['futura'])
    await expect(
      anon(() => db.query(`insert into public.event_dates (event_date, status) values (current_date, 'reserved')`)),
    ).rejects.toThrow(/permission denied/)
    await admin(() => db.query(`insert into public.site_texts (key, body) values ('event_description', 'Olá')`))
    await expect(
      as('authenticated', USER, () => db.query(`update public.site_texts set body = 'x' returning key`)),
    ).resolves.toHaveProperty('rows', [])
    const t = await anon(() => one<{ body: string }>(`select body from public.site_texts`))
    expect(t.body).toBe('Olá')
  })

  it('uma capa do espaço e até 20 fotos na galeria', async () => {
    const add = (kind: string) =>
      admin(() =>
        db.query(`insert into public.site_images (kind, storage_path) values ($1, $2)`, [kind, `site/${crypto.randomUUID()}.jpg`]),
      )
    await add('event_cover')
    await expect(add('event_cover')).rejects.toThrow(/duplicate key/)
    for (let i = 0; i < 20; i++) await add('event_photo')
    await expect(add('event_photo')).rejects.toThrow('EVENT_PHOTO_LIMIT')
  })
})

describe('descontos', () => {
  const day = async () => (await one<{ d: string }>(`select (public.store_now()::date + 5)::text as d`)).d
  const unitPrice = async (code: string, product: string) =>
    (
      await one<{ p: number }>(
        `select i.unit_price_cents as p from public.order_items i join public.orders o on o.id = i.order_id
         where o.code = $1 and i.product_id = $2`,
        [code, product],
      )
    ).p

  it('aplica o desconto da categoria e, quando houver, o do produto no lugar dele', async () => {
    const date = await day()
    await db.query('update public.categories set discount_percent = 10 where id = $1', [catVisible])
    try {
      const a = await anon(() => createOrder({ date, start: '08:00', items: [{ product_id: pTorta, quantity: 2 }] }))
      expect(a.total_cents).toBe(2 * 2700)
      expect(await unitPrice(a.code, pTorta)).toBe(2700)

      await db.query('update public.products set discount_percent = 25 where id = $1', [pTorta])
      const b = await anon(() => createOrder({ date, start: '08:30', items: [{ product_id: pTorta, quantity: 1 }] }))
      expect(b.total_cents).toBe(2250)

      // Arredonda para baixo: 1250 com 10% = 1125; 1250 com 33% = 837,5 → 837.
      await db.query('update public.products set discount_percent = 33 where id = $1', [pBolo])
      const c = await anon(() => createOrder({ date, start: '09:00', items: [{ product_id: pBolo, quantity: 1 }] }))
      expect(c.total_cents).toBe(837)

      // O pedido antigo mantém o preço gravado.
      expect(await unitPrice(a.code, pTorta)).toBe(2700)
    } finally {
      await db.query('update public.categories set discount_percent = null where id = $1', [catVisible])
      await db.query('update public.products set discount_percent = null where id in ($1, $2)', [pTorta, pBolo])
    }
  })

  it('aceita só de 1% a 90% e só o admin altera', async () => {
    await expect(db.query('update public.products set discount_percent = 0 where id = $1', [pTorta])).rejects.toThrow()
    await expect(db.query('update public.products set discount_percent = 95 where id = $1', [pTorta])).rejects.toThrow()
    await expect(anon(() => db.query('update public.products set discount_percent = 50 where id = $1', [pTorta]))).rejects.toThrow()
    expect((await one<{ d: number | null }>('select discount_percent as d from public.products where id = $1', [pTorta])).d).toBeNull()
    await admin(() => db.query('update public.products set discount_percent = 15 where id = $1', [pTorta]))
    expect((await one<{ d: number }>('select discount_percent as d from public.products where id = $1', [pTorta])).d).toBe(15)
    await db.query('update public.products set discount_percent = null where id = $1', [pTorta])
  })
})

describe('reserva do espaço', () => {
  const dayPlus = async (n: number) => (await one<{ d: string; w: number }>(
    `select (public.store_now()::date + $1::int)::text as d, extract(dow from public.store_now()::date + $1::int)::int as w`, [n]))
  const request = (over: Record<string, unknown> = {}) => {
    const a = { key: crypto.randomUUID(), name: 'Cliente Evento', phone: `(11) 9${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
      date: '', guests: 30, space: true, items: [] as unknown[], pay: 'pix', notes: null as string | null, ...over }
    return db.query<{ r: { code: string; total_cents: number; duplicate: boolean } }>(
      `select public.create_event_request($1, $2, $3, $4, $5, $6, $7, $8, $9) as r`,
      [a.key, a.name, a.phone, a.date, a.guests, a.space, JSON.stringify(a.items), a.pay, a.notes],
    ).then((r) => r.rows[0]!.r)
  }
  let food: string
  let drink: string

  beforeAll(async () => {
    await db.query(`update public.event_settings set space_price_cents = 50000, open_weekdays = '{0,1,2,3,4,5,6}'`)
    ;({ id: food } = await one<{ id: string }>(`insert into public.event_menu_items (kind, name, price_cents, unit) values ('food', 'Salgados', 4500, 'cento') returning id`))
    ;({ id: drink } = await one<{ id: string }>(`insert into public.event_menu_items (kind, name, price_cents, unit) values ('drink', 'Refrigerante 2L', 1200, 'unidade') returning id`))
  })

  it('calcula o total no banco com espaço e itens, e guarda o retrato dos itens', async () => {
    const { d } = await dayPlus(20)
    const r = await anon(() => request({ date: d, items: [{ item_id: food, quantity: 2 }, { item_id: drink, quantity: 5 }, { item_id: food, quantity: 1 }] }))
    expect(r.total_cents).toBe(50000 + 3 * 4500 + 5 * 1200)
    const row = await one<{ items: { name: string; quantity: number }[]; space_price_cents: number }>(
      'select items, space_price_cents from public.event_requests where code = $1', [r.code])
    expect(row.space_price_cents).toBe(50000)
    expect(row.items.map((i) => [i.name, i.quantity])).toEqual([['Salgados', 3], ['Refrigerante 2L', 5]])
  })

  it('reenvio com a mesma chave devolve o mesmo pedido', async () => {
    const { d } = await dayPlus(21)
    const key = crypto.randomUUID()
    const a = await anon(() => request({ key, date: d }))
    const b = await anon(() => request({ key, date: d }))
    expect([b.code, b.duplicate]).toEqual([a.code, true])
  })

  it('recusa data reservada, dia fechado e data passada', async () => {
    const res = await dayPlus(22)
    await db.query(`insert into public.event_dates (event_date, status) values ($1, 'reserved')`, [res.d])
    await expect(anon(() => request({ date: res.d }))).rejects.toThrow('DATE_TAKEN')

    const closed = await dayPlus(23)
    await db.query(`update public.event_settings set open_weekdays = array_remove('{0,1,2,3,4,5,6}'::smallint[], $1::smallint)`, [closed.w])
    await expect(anon(() => request({ date: closed.d }))).rejects.toThrow('DATE_CLOSED')
    // Uma data "disponível" cadastrada abre o dia mesmo fechado na semana.
    await db.query(`insert into public.event_dates (event_date, status) values ($1, 'available')`, [closed.d])
    await anon(() => request({ date: closed.d }))
    await db.query(`update public.event_settings set open_weekdays = '{0,1,2,3,4,5,6}'`)

    const past = await dayPlus(-1)
    await expect(anon(() => request({ date: past.d }))).rejects.toThrow('INVALID_DATE')
  })

  it('exige espaço ou algum item, e item ativo', async () => {
    const { d } = await dayPlus(24)
    await expect(anon(() => request({ date: d, space: false }))).rejects.toThrow('INVALID_ITEMS')
    await db.query('update public.event_menu_items set is_active = false where id = $1', [drink])
    await expect(anon(() => request({ date: d, items: [{ item_id: drink, quantity: 1 }] }))).rejects.toThrow('ITEM_UNAVAILABLE')
    await db.query('update public.event_menu_items set is_active = true where id = $1', [drink])
    const r = await anon(() => request({ date: d, space: false, items: [{ item_id: drink, quantity: 2 }] }))
    expect(r.total_cents).toBe(2400)
  })

  it('limita 3 pedidos por hora por WhatsApp', async () => {
    const phone = '(31) 97777-6666'
    for (const n of [30, 31, 32]) {
      const { d } = await dayPlus(n)
      await anon(() => request({ phone, date: d }))
    }
    const { d } = await dayPlus(33)
    await expect(anon(() => request({ phone, date: d }))).rejects.toThrow('RATE_LIMITED')
  })

  it('cliente não lê pedidos de reserva nem altera o cardápio; admin sim', async () => {
    await expect(anon(() => db.query('select * from public.event_requests'))).rejects.toThrow()
    await expect(anon(() => db.query(`insert into public.event_menu_items (kind, name, price_cents) values ('food', 'x', 1)`))).rejects.toThrow()
    const n = await admin(() => one<{ n: number }>('select count(*)::int as n from public.event_requests'))
    expect(n.n).toBeGreaterThan(0)
    const vis = await anon(() => db.query(`select 1 from public.event_menu_items`))
    expect(vis.rows.length).toBe(2)
  })
})

describe('cadastro do cliente: endereço no pedido', () => {
  const call = (key: string, cep: string | null, address: string | null) =>
    anon(() =>
      db.query<{ r: OrderResult }>(
        `select public.create_order($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) as r`,
        [
          key,
          'Cliente Teste',
          `(11) 9${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
          null,
          tomorrow,
          '12:00',
          'pay_at_pickup',
          JSON.stringify([{ product_id: pTorta, quantity: 1 }]),
          cep,
          address,
        ],
      ),
    )

  it('guarda CEP e endereço junto com o pedido; reenvio não duplica', async () => {
    const key = crypto.randomUUID()
    const { rows } = await call(key, '95900-000', '  Rua das Flores,   120 — Centro, Lajeado/RS  ')
    const o = await one<{ customer_cep: string; customer_address: string; total_cents: number }>(
      'select customer_cep, customer_address, total_cents from public.orders where code = $1',
      [rows[0]!.r.code],
    )
    expect(o).toEqual({ customer_cep: '95900000', customer_address: 'Rua das Flores, 120 — Centro, Lajeado/RS', total_cents: 3000 })
    const again = await call(key, '95900-000', 'Rua das Flores, 120 — Centro, Lajeado/RS')
    expect(again.rows[0]!.r.duplicate).toBe(true)
  })

  it('recusa CEP ou endereço inválido sem criar pedido', async () => {
    const before = await one<{ n: number }>('select count(*)::int as n from public.orders')
    await expect(call(crypto.randomUUID(), '123', 'Rua das Flores, 120')).rejects.toThrow('INVALID_CEP')
    await expect(call(crypto.randomUUID(), '95900000', ' ')).rejects.toThrow('INVALID_ADDRESS')
    const after = await one<{ n: number }>('select count(*)::int as n from public.orders')
    expect(after.n).toBe(before.n)
  })
})
