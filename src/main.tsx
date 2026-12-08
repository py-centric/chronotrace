import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initSplashDismissal} from './splash.ts';

createRoot(document.getElementById('root')!).render(<App />);
initSplashDismissal();
