import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import App from './App';
import './styles/tokens.css';
import './styles/global.css';

// Önizleme derlemesi (VITE_PREVIEW=1) tek dosya olarak barındırıldığı için adres çubuğuna yazmayan router kullanır.
const Router = import.meta.env.VITE_PREVIEW ? MemoryRouter : BrowserRouter;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Router>
      <App />
    </Router>
  </React.StrictMode>
);
