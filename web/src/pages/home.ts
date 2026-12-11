import '../shared/style.css';
import './home.css';

const dot = document.getElementById('s-dot') as HTMLElement;
const text = document.getElementById('s-text') as HTMLElement;

fetch('/api/health')
  .then((r) => r.json() as Promise<{ engine: string | null; device: string | null; source: string; views: number }>)
  .then((h) => {
    dot.className = 'dot ok';
    const dev = h.device ? ` (${h.device === 'cpu' ? 'CPU' : 'GPU ' + h.device})` : '';
    text.textContent = `Servidor ok · detecção: ${h.engine ?? 'nenhuma'}${dev} · fonte: ${h.source} · ${h.views} tela(s) conectada(s)`;
  })
  .catch(() => { dot.className = 'dot bad'; text.textContent = 'Servidor não respondeu (modo demo/teclado ainda funciona).'; });
