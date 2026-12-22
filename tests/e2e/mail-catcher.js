// A tiny mail server for the browser tests: the app sends to it (Email__Host=127.0.0.1 Email__Port=2525
// Email__Tls=false, see tests/e2e/app.e2e.test.js) and the tests read what arrived. Nothing leaves this machine.
import net from 'node:net';

// each part says how it is written; only a quoted-printable one has =XX to turn back
const unquote = s => s.replace(/=\r\n/g, '').replace(/((?:=[0-9A-F]{2})+)/g, h => Buffer.from(h.replace(/=/g, ''), 'hex').toString('utf8'));
const decode = s => s.split(/\r\n--/).map(p => /^content-transfer-encoding: *quoted-printable/im.test(p) ? unquote(p) : Buffer.from(p, 'latin1').toString('utf8')).join('\n');

export async function mailCatcher(port = +(process.env.MAIL_PORT || 2525)){
  const mail = [];
  const server = net.createServer(sock => {
    let buf = '', data = false, from = '', to = '';
    sock.setEncoding('latin1'); sock.on('error', () => {}); sock.write('220 test\r\n');
    sock.on('data', chunk => {
      buf += chunk;
      for (;;){
        const end = buf.indexOf(data ? '\r\n.\r\n' : '\r\n'); if (end < 0) return;
        const part = buf.slice(0, end); buf = buf.slice(end + (data ? 5 : 2));
        if (data){ data = false; mail.push({ from, to, text: decode(part) }); sock.write('250 ok\r\n'); continue; }
        const addr = (part.match(/<(.*?)>/) || [])[1];
        if (/^MAIL FROM/i.test(part)) from = addr;
        if (/^RCPT TO/i.test(part)) to = addr;
        if (/^DATA/i.test(part)){ data = true; sock.write('354 go\r\n'); }
        else if (/^QUIT/i.test(part)) sock.end('221 bye\r\n');
        else sock.write('250 ok\r\n');
      }
    });
  });
  await new Promise((ok, bad) => { server.once('error', bad); server.listen(port, '127.0.0.1', ok); });
  return {
    /** The nth email that arrived for this address; waits for it. */
    async to(address, nth = 1){
      for (let i = 0; i < 100; i++){ const m = mail.filter(x => x.to === address)[nth - 1]; if (m) return m; await new Promise(r => setTimeout(r, 100)); }
      throw new Error('no email arrived for ' + address);
    },
    close: () => new Promise(r => server.close(r)),
  };
}
