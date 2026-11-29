// Słownik angielski: interfejs (en-ui.js) + treści ćwiczeń, mięśni i katalogu (en-content.js). Klucz = tekst polski.
import ui from './en-ui.js';
import content from './en-content.js';
export default { ...content, ...ui };
