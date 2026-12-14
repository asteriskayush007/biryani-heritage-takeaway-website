require('dotenv').config();

const http = require('http');
const { Server } = require('socket.io');
const { getEnvConfig } = require('./config/env');
const { isSupabaseServerConfigured } = require('./config/supabase');
const { configurePrinterSocket } = require('./services/socketService');
const { createApp } = require('./app');

const cfg = getEnvConfig();
let ioInstance = null;

const { app } = createApp({
  getIo: () => ioInstance,
});

const server = http.createServer(app);

ioInstance = new Server(server, {
  cors: {
    origin: cfg.allowedOrigins,
    methods: ['GET', 'POST'],
  },
});

app.set('io', ioInstance);
configurePrinterSocket(ioInstance);

server.listen(cfg.port, () => {
  console.log(`\n🚀 Centralized Multi-Brand Express Backend running on http://localhost:${cfg.port}`);
  console.log(
    `🗄️  Primary Database: Supabase PostgreSQL (${isSupabaseServerConfigured() ? 'Configured' : 'Awaiting SUPABASE_SERVICE_ROLE_KEY in .env'})`
  );
  console.log(`📡 Authenticated Socket.IO ready for outlet thermal printers`);
  console.log(`🔗 Allowed Origins: ${cfg.allowedOrigins.join(', ')}\n`);
});
