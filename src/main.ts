import './styles/fonts.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/markdown.css';
import './styles/studio.css';
import './styles/print.css';

import { VaraqApp } from './ui/app';

const mount = document.getElementById('app');
if (mount) {
  const app = new VaraqApp(mount);
  void app.init();
}
