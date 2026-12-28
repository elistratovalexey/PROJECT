import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';

function showError(msg) {
  var el = document.getElementById('root') || document.body;
  if (el) el.innerHTML = '<pre style="padding:16px;color:#b91c1c;white-space:pre-wrap">' + String(msg).replace(/</g, '&lt;') + '</pre>';
}
function mount() {
  var el = document.getElementById('root');
  if (!el) { showError('Не найден контейнер #root'); return; }
  try { createRoot(el).render(<App />); } catch (e) { showError((e && (e.stack || e.message)) || e); }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
else mount();