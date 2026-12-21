'use strict';
// Da un evento tastiera al testo della scorciatoia ("ctrl+shift+pagedown"). Usato dal pulsante "Registra";
// i nomi devono essere quelli che core/system.js sa premere (lo verifica il test).
const KEY_NAMES = { 8: 'backspace', 9: 'tab', 13: 'enter', 27: 'esc', 32: 'space', 33: 'pageup', 34: 'pagedown', 35: 'end', 36: 'home',
  37: 'left', 38: 'up', 39: 'right', 40: 'down', 44: 'printscreen', 45: 'insert', 46: 'delete', 106: 'nummultiply', 107: 'numadd',
  109: 'numsubtract', 110: 'numdecimal', 111: 'numdivide', 187: 'plus', 188: 'comma', 189: 'minus', 190: 'period' };
for (let c = 48; c <= 90; c++) if (c <= 57 || c >= 65) KEY_NAMES[c] = String.fromCharCode(c).toLowerCase();
for (let i = 0; i <= 9; i++) KEY_NAMES[96 + i] = 'num' + i;
for (let i = 1; i <= 24; i++) KEY_NAMES[111 + i] = 'f' + i;

const LAYOUT_KEYS = [186, 191, 192, 219, 220, 221, 222, 226]; // ò à è ù ì ' \ < in Italia: cambiano col layout, quindi si salva il codice (vk192)

// null = solo modificatori (si sta ancora componendo) o tasto non supportato
function comboFromEvent(e) {
  const k = KEY_NAMES[e.keyCode] || (LAYOUT_KEYS.includes(e.keyCode) && 'vk' + e.keyCode); if (!k) return null;
  return [e.ctrlKey && 'ctrl', e.shiftKey && 'shift', e.altKey && 'alt', e.metaKey && 'win', k].filter(Boolean).join('+');
}
if (typeof module !== 'undefined') module.exports = { KEY_NAMES, comboFromEvent };
