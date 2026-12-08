import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { lerMovimento } from './preferencias';
import './estilos/fontes.css';
import './estilos/tokens.gerado.css';
import './estilos/base.css';
import './estilos/componentes.css';
import './estilos/app.css';
import './estilos/painel.css';
import './estilos/central.css';
import './estilos/d16.css';

document.documentElement.dataset.movimento = lerMovimento();

const raiz = document.getElementById('root');
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
