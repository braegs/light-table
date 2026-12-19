import { createRoot } from 'react-dom/client';
import { App } from './App';
import { installPointerFallback } from './lib/pointerFallback';
import './styles.css';

installPointerFallback();

const root = document.getElementById('root');
if (!root) throw new Error('Missing root');
createRoot(root).render(<App />);
