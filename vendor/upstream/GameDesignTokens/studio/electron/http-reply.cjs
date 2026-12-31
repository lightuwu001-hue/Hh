/** @gdt/studio — Small helpers shared by the routes of the local API. */

async function readBody(req) {
  // Joined before decoding, because a chunk can end in the middle of a Korean letter
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function sendJson(res, status, body) {
  if (res.destroyed || res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

module.exports = { readBody, sendJson };
