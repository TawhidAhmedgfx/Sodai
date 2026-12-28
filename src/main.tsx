import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import './index.css';
import { AppProvider } from './lib/app';
import App from './App';
import { Host } from './ui/kit';

createRoot(document.getElementById('root')!).render(<HashRouter><AppProvider><App /></AppProvider><Host /></HashRouter>);
