import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './styles/unified.css';
import './styles/production-shell.css';

createRoot(document.getElementById('root')!).render(<App />);
