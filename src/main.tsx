import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installDesktopRuntime} from './lib/desktop';
import {installMobileRuntime} from './lib/mobile';

installDesktopRuntime();
installMobileRuntime();

createRoot(document.getElementById('root')!).render(<App />);
