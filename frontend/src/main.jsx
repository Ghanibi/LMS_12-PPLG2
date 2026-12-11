import React from 'react';
import ReactDOM from 'react-dom/client';
import './lib/api';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import './index.css';

void import('./lib/firebase').catch((error) => {
  console.error('Firebase initialization failed', error);
});

if (localStorage.getItem('sias-theme') === 'dark') {
  document.documentElement.classList.add('dark');
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
