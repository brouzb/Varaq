import './styles/fonts.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/markdown.css';
import './styles/print.css';

import { MdViewApp } from './ui/app';

const mount = document.getElementById('app');
if (mount) {
  const app = new MdViewApp(mount);
  void app.init();
}
