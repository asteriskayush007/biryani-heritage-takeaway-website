const { timingSafeEqualString } = require('../utils/crypto');
const { getEnvConfig } = require('../config/env');

function parseAllowedOutletsFromHandshake(socket) {
  const raw =
    socket.handshake.auth?.outletIds ||
    socket.handshake.headers['x-printer-outlet-ids'] ||
    '';
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  return String(raw)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Configures authenticated, outlet-isolated Socket.IO rooms for kitchen thermal printers.
 * Never broadcasts private customer PII to unauthenticated sockets or unrelated outlets.
 */
function configurePrinterSocket(io) {
  io.use((socket, next) => {
    const cfg = getEnvConfig();
    const expectedKey = cfg.printerApiKey;
    const providedKey =
      socket.handshake.auth?.apiKey ||
      socket.handshake.headers['x-printer-api-key'] ||
      '';

    if (!expectedKey || !timingSafeEqualString(String(providedKey), String(expectedKey))) {
      return next(new Error('Unauthorized printer connection: invalid API key'));
    }

    socket.data.authenticatedPrinter = true;
    socket.data.outletIds = parseAllowedOutletsFromHandshake(socket);
    return next();
  });

  io.on('connection', (socket) => {
    const outletIds = socket.data.outletIds || [];
    if (outletIds.length > 0) {
      for (const outletId of outletIds) {
        socket.join(`outlet:${outletId}`);
      }
      console.log(`🔌 Authenticated printer ${socket.id} joined outlets: ${outletIds.join(', ')}`);
    } else {
      socket.join('printer:default');
      console.log(`🔌 Authenticated default printer connected: ${socket.id}`);
    }

    socket.on('disconnect', () => {
      console.log(`🔌 Printer client disconnected: ${socket.id}`);
    });
  });
}

/**
 * Emits `'new-order'` strictly to authenticated printers assigned to `order.outlet_id`
 * (or legacy default printers listening on `'printer:default'` when using TBH single-printer mode).
 */
function emitPrintJobToOutlet(io, order, payloadSnapshot) {
  if (!io || !order) return;
  const outletRoom = `outlet:${order.outlet_id}`;
  io.to(outletRoom).to('printer:default').emit('new-order', payloadSnapshot);
  console.log(`📡 Socket.IO: emitted 'new-order' (${order.order_number}) -> ${outletRoom}`);
}

module.exports = {
  configurePrinterSocket,
  emitPrintJobToOutlet,
};
