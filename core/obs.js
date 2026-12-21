// OBS Studio tramite obs-websocket 5 (incluso in OBS da 28 in poi). Una connessione per comando: in locale costa pochi millisecondi.
const { createHash } = require('crypto');
const sha = (s) => createHash('sha256').update(s).digest('base64');

function obsRequest(type, data = {}, { address, password } = {}, timeout = 4000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://' + (address || '127.0.0.1:4455'));
    const end = (err, res) => { clearTimeout(t); ws.onclose = null; ws.close(); if (err) reject(new Error(err)); else resolve(res); };
    const t = setTimeout(() => end('OBS non risponde'), timeout);
    ws.onerror = () => end('OBS non raggiungibile: aprilo e attiva Strumenti → Impostazioni server WebSocket');
    ws.onclose = (e) => end(e.code === 4009 ? 'password di OBS sbagliata (Impostazioni → OBS)' : `OBS ha chiuso la connessione (${e.code})`);
    ws.onmessage = (m) => {
      const { op, d } = JSON.parse(m.data); const send = (o, x) => ws.send(JSON.stringify({ op: o, d: x }));
      if (op === 0) { // Hello: la password non viaggia mai, solo la sua impronta
        const a = d.authentication;
        send(1, { rpcVersion: 1, eventSubscriptions: 0, ...(a && { authentication: sha(sha((password || '') + a.salt) + a.challenge) }) });
      } else if (op === 2) send(6, { requestType: type, requestId: '1', requestData: data });
      else if (op === 7) end(d.requestStatus.result ? null : `OBS: ${d.requestStatus.comment || 'errore ' + d.requestStatus.code}`, d.responseData);
    };
  });
}

module.exports = { obsRequest };
