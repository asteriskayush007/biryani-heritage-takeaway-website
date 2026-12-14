/**
 * Electron Main Process
 * The Biryani Heritage - Auto Printer App
 *
 * Responsibilities:
 * - System tray with minimize-to-tray behavior
 * - Socket.IO connection to backend (real-time order notifications)
 * - HTTP polling fallback (every 2 seconds)
 * - Thermal receipt printing with retry logic
 * - Windows auto-start on boot
 */

require('dotenv').config();

const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage } = require('electron');
const path = require('path');
const axios = require('axios');
const { io } = require('socket.io-client');
const AutoLaunch = require('auto-launch');
const { isPrinterConnected, printReceipt } = require('./services/printer');

// ===== CONFIGURATION =====
const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:5001';
const PRINTER_API_KEY = process.env.PRINTER_API_KEY || '';
const PRINTER_OUTLET_IDS = process.env.PRINTER_OUTLET_IDS || '';
const POLL_INTERVAL = 2000; // 2 seconds
const MAX_PRINT_RETRIES = 3;
const RETRY_DELAY = 2000; // 2 seconds between retries

let mainWindow = null;
let tray = null;
let socket = null;
let pollTimer = null;
let isQuitting = false;

// Track orders currently being printed to avoid duplicates
const printingOrders = new Set();

// ===== AUTO-LAUNCH SETUP =====
const autoLauncher = new AutoLaunch({
  name: 'Biryani Heritage Printer',
  isHidden: true,
});

// Enable auto-launch (silently, don't block startup)
autoLauncher.isEnabled().then((enabled) => {
  if (!enabled) {
    autoLauncher.enable().catch((err) => {
      console.warn('Auto-launch setup failed:', err.message);
    });
  }
});

// ===== WINDOW CREATION =====
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 440,
    height: 600,
    resizable: false,
    icon: path.join(__dirname, 'assets', 'tray-icon.png'),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
    show: false, // Start hidden, show when ready
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Show window when loaded
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Minimize to tray instead of closing
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ===== SYSTEM TRAY =====
function createTray() {
  // Create a simple 16x16 tray icon (orange dot)
  const iconPath = path.join(__dirname, 'assets', 'tray-icon.png');
  let trayIcon;
  
  try {
    trayIcon = nativeImage.createFromPath(iconPath);
  } catch {
    // Fallback: create a small colored icon programmatically
    trayIcon = nativeImage.createEmpty();
  }

  tray = new Tray(trayIcon);
  tray.setToolTip('Biryani Heritage Printer');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Show App',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'Printer Status',
      click: () => {
        const connected = isPrinterConnected();
        sendToRenderer('printer-status', connected);
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);

  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// ===== HELPER: Send message to renderer =====
function sendToRenderer(channel, data) {
  if (mainWindow && mainWindow.webContents) {
    mainWindow.webContents.send(channel, data);
  }
}

// ===== SOCKET.IO CONNECTION =====
function connectSocket() {
  socket = io(BACKEND_URL, {
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionAttempts: Infinity,
    auth: {
      apiKey: PRINTER_API_KEY,
      outletIds: PRINTER_OUTLET_IDS,
    },
    extraHeaders: {
      'x-printer-api-key': PRINTER_API_KEY,
      'x-printer-outlet-ids': PRINTER_OUTLET_IDS,
    },
  });

  socket.on('connect', () => {
    console.log('🔌 Socket.IO connected to backend');
    sendToRenderer('server-status', true);
  });

  socket.on('disconnect', () => {
    console.log('🔌 Socket.IO disconnected');
    sendToRenderer('server-status', false);
  });

  // Listen for new orders (real-time)
  socket.on('new-order', async (order) => {
    console.log(`📦 New order via Socket.IO: ${order.orderId}`);
    sendToRenderer('new-order', order);
    await handlePrintOrder(order);
  });

  socket.on('connect_error', () => {
    sendToRenderer('server-status', false);
  });
}

// ===== HTTP POLLING FALLBACK =====
function startPolling() {
  pollTimer = setInterval(async () => {
    try {
      const response = await axios.get(`${BACKEND_URL}/api/orders/unprinted`, {
        headers: {
          'x-printer-api-key': PRINTER_API_KEY,
          'x-printer-outlet-ids': PRINTER_OUTLET_IDS,
        },
      });
      const { orders } = response.data;

      if (orders && orders.length > 0) {
        for (const order of orders) {
          // Skip if already being printed
          if (!printingOrders.has(order.orderId)) {
            console.log(`📦 New order via polling: ${order.orderId}`);
            sendToRenderer('new-order', order);
            await handlePrintOrder(order);
          }
        }
      }
    } catch (error) {
      // Silent fail for polling - Socket.IO is the primary channel
      if (error.code === 'ECONNREFUSED') {
        sendToRenderer('server-status', false);
      }
    }
  }, POLL_INTERVAL);
}

// ===== PRINT HANDLER WITH RETRY =====
async function handlePrintOrder(order) {
  if (printingOrders.has(order.orderId)) {
    return; // Already processing this order
  }

  printingOrders.add(order.orderId);

  for (let attempt = 1; attempt <= MAX_PRINT_RETRIES; attempt++) {
    try {
      if (attempt > 1) {
        sendToRenderer('print-retry', { orderId: order.orderId, attempt });
        console.log(`🔄 Retry ${attempt}/${MAX_PRINT_RETRIES} for ${order.orderId}`);
      }

      await printReceipt(order);

      // Mark as printed on the backend
      await axios.post(
        `${BACKEND_URL}/api/orders/mark-printed`,
        { orderId: order.orderId },
        {
          headers: {
            'x-printer-api-key': PRINTER_API_KEY,
            'x-printer-outlet-ids': PRINTER_OUTLET_IDS,
          },
        }
      );

      sendToRenderer('print-success', order.orderId);
      console.log(`✅ Order ${order.orderId} printed and marked`);

      printingOrders.delete(order.orderId);
      return; // Success — exit retry loop
    } catch (error) {
      console.error(`❌ Print attempt ${attempt} failed for ${order.orderId}:`, error.message);
      sendToRenderer('print-error', {
        orderId: order.orderId,
        error: error.message,
        attempt,
      });

      if (attempt < MAX_PRINT_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY));
      }
    }
  }

  // All retries exhausted
  console.error(`❌ All ${MAX_PRINT_RETRIES} print attempts failed for ${order.orderId}`);
  printingOrders.delete(order.orderId);
}

// ===== PRINTER STATUS CHECK (periodic) =====
function startPrinterStatusCheck() {
  // Check every 5 seconds
  setInterval(() => {
    const connected = isPrinterConnected();
    sendToRenderer('printer-status', connected);
  }, 5000);

  // Initial check
  setTimeout(() => {
    sendToRenderer('printer-status', isPrinterConnected());
  }, 1000);
}

// ===== IPC HANDLERS =====
ipcMain.on('check-status', () => {
  sendToRenderer('printer-status', isPrinterConnected());
  sendToRenderer('server-status', socket && socket.connected);
});

// ===== APP LIFECYCLE =====
app.whenReady().then(() => {
  createWindow();
  createTray();
  connectSocket();
  startPolling();
  startPrinterStatusCheck();

  console.log('🚀 Biryani Heritage Printer App started');
  console.log(`🔗 Backend: ${BACKEND_URL}`);
});

app.on('before-quit', () => {
  isQuitting = true;
  if (pollTimer) clearInterval(pollTimer);
  if (socket) socket.disconnect();
});

app.on('window-all-closed', () => {
  // Don't quit — keep running in tray
  if (process.platform !== 'darwin') {
    // App stays alive via tray
  }
});

app.on('activate', () => {
  if (!mainWindow) createWindow();
});
