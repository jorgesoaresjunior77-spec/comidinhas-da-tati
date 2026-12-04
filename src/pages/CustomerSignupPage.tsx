import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { brand } from '../config/brand';
import { CustomerForm } from '../features/customer/CustomerForm';
import { useCustomer } from '../features/customer/CustomerContext';
import { firstName } from '../features/customer/customerProfile';

const privacyNote = (
  <p className="form-hint customer-privacy">
    Sem senha. Seus dados ficam guardados neste aparelho e vão para a Tati só junto com os seus pedidos.{' '}
    <Link to="/termos">Termos de uso e privacidade</Link>
  </p>
);

/** Primeira entrada no app: cadastro rápido, sem login. */
export function CustomerSignupPage() {
  return (
    <section className="customer-signup">
      <div className="card customer-card">
        {brand.logoSrc && <img className="customer-logo" src={brand.logoSrc} alt={brand.storeName} />}
        <h1 className="customer-title">
          Bem-vindo à <span className="script-accent">{brand.name}</span>
        </h1>
        <p className="customer-lead">Para pedir, só precisamos de alguns dados. Na próxima vez, o app já lembra de você.</p>
        <CustomerForm submitLabel="Entrar no cardápio" footer={privacyNote} />
      </div>
    </section>
  );
}

/** "Meus dados": ver e corrigir o cadastro. */
export function MyDataPage() {
  const { profile, forget } = useCustomer();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const back = params.get('voltar') === 'finalizar' ? '/finalizar' : '/';
  return (
    <section className="customer-signup">
      <div className="card customer-card">
        <h1 className="customer-title">{profile ? `Seus dados, ${firstName(profile)}` : 'Seus dados'}</h1>
        <CustomerForm
          submitLabel="Salvar"
          onSaved={() => navigate(back)}
          footer={
            <>
              {privacyNote}
              {profile && (
                <button
                  type="button"
                  className="small-link customer-forget"
                  onClick={() => {
                    forget();
                    navigate('/');
                  }}
                >
                  Não sou eu / apagar meus dados deste aparelho
                </button>
              )}
            </>
          }
        />
      </div>
    </section>
  );
}
