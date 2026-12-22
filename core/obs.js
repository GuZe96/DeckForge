// OBS Studio through obs-websocket 5 (included in OBS since version 28). One connection per command: on the same PC it costs a few milliseconds.
const { createHash } = require('crypto');
const { tr } = require('../renderer/i18n');
const sha = (s) => createHash('sha256').update(s).digest('base64');

function obsRequest(type, data = {}, { address, password } = {}, timeout = 4000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://' + (address || '127.0.0.1:4455'));
    const end = (err, res) => { clearTimeout(t); ws.onclose = null; ws.close(); if (err) reject(new Error(err)); else resolve(res); };
    const t = setTimeout(() => end(tr('OBS does not answer')), timeout);
    ws.onerror = () => end(tr('OBS not reachable: open it and enable Tools → WebSocket Server Settings'));
    ws.onclose = (e) => end(e.code === 4009 ? tr('wrong OBS password (Settings → OBS)') : tr('OBS closed the connection ({0})', e.code));
    ws.onmessage = (m) => {
      const { op, d } = JSON.parse(m.data); const send = (o, x) => ws.send(JSON.stringify({ op: o, d: x }));
      if (op === 0) { // Hello: the password never travels, only its fingerprint
        const a = d.authentication;
        send(1, { rpcVersion: 1, eventSubscriptions: 0, ...(a && { authentication: sha(sha((password || '') + a.salt) + a.challenge) }) });
      } else if (op === 2) send(6, { requestType: type, requestId: '1', requestData: data });
      else if (op === 7) end(d.requestStatus.result ? null : `OBS: ${d.requestStatus.comment || tr('error {0}', d.requestStatus.code)}`, d.responseData);
    };
  });
}

module.exports = { obsRequest };
