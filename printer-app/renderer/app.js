/**
 * Electron Renderer Process
 * 
 * Connects to backend via Socket.IO (primary) and HTTP polling (fallback).
 * Receives new orders and triggers printing via IPC to the main process.
 */

// IPC bridge is exposed by main process via preload
const { ipcRenderer } = require('electron');

// ===== DOM ELEMENTS =====
const printerStatusEl = document.getElementById('printer-status');
const serverStatusEl = document.getElementById('server-status');
const lastPrintedEl = document.getElementById('last-printed');
const totalPrintedEl = document.getElementById('total-printed');
const logArea = document.getElementById('log-area');

let totalPrinted = 0;

// ===== LOGGING =====
function addLog(message, type = 'info') {
  const now = new Date();
  const time = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  const entry = document.createElement('div');
  entry.className = 'log-entry';
  entry.innerHTML = `<span class="log-time">[${time}]</span> <span class="log-${type}">${message}</span>`;
  logArea.appendChild(entry);
  logArea.scrollTop = logArea.scrollHeight;

  // Keep only last 50 log entries
  while (logArea.children.length > 50) {
    logArea.removeChild(logArea.firstChild);
  }
}

// ===== STATUS UPDATES =====
function updatePrinterStatus(connected) {
  if (connected) {
    printerStatusEl.innerHTML = '<span class="dot green"></span><span class="text-green">Connected</span>';
  } else {
    printerStatusEl.innerHTML = '<span class="dot red"></span><span class="text-red">Not Found</span>';
  }
}

function updateServerStatus(connected) {
  if (connected) {
    serverStatusEl.innerHTML = '<span class="dot green"></span><span class="text-green">Connected</span>';
  } else {
    serverStatusEl.innerHTML = '<span class="dot red"></span><span class="text-red">Disconnected</span>';
  }
}

// ===== IPC LISTENERS =====

// Printer status updates from main process
ipcRenderer.on('printer-status', (event, connected) => {
  updatePrinterStatus(connected);
});

// Server connection status
ipcRenderer.on('server-status', (event, connected) => {
  updateServerStatus(connected);
  if (connected) {
    addLog('Connected to backend server', 'success');
  } else {
    addLog('Disconnected from backend server', 'error');
  }
});

// New order received
ipcRenderer.on('new-order', (event, order) => {
  addLog(`New order received: ${order.orderId} - ${order.customerName}`, 'info');
});

// Print success
ipcRenderer.on('print-success', (event, orderId) => {
  totalPrinted++;
  totalPrintedEl.textContent = totalPrinted;
  lastPrintedEl.textContent = orderId;
  addLog(`✅ Printed: ${orderId}`, 'success');
});

// Print error
ipcRenderer.on('print-error', (event, { orderId, error, attempt }) => {
  addLog(`❌ Print failed: ${orderId} (attempt ${attempt}) - ${error}`, 'error');
});

// Print retry
ipcRenderer.on('print-retry', (event, { orderId, attempt }) => {
  addLog(`🔄 Retrying print: ${orderId} (attempt ${attempt})`, 'info');
});

// Initial log
addLog('Printer service started', 'success');

// Request initial status check
ipcRenderer.send('check-status');
