const http = require('http');
const https = require('https');
const httpProxy = require('http-proxy');
const url = require('url');
const fs = require('fs');
const path = require('path');
const selfsigned = require('selfsigned');

// Generate self-signed certificate
console.log('Generating self-signed certificate...');
const attrs = [{ name: 'commonName', value: 'localhost' }];
const pems = selfsigned.generate(attrs, { days: 365 });

// Create proxy servers for both HTTP and HTTPS
const httpProxyServer = httpProxy.createProxyServer({});
const httpsProxyServer = httpProxy.createProxyServer({});

// Configuration
const HTTP_PORT = process.env.HTTP_PORT || 8080;
const HTTPS_PORT = process.env.HTTPS_PORT || 8443;
const LOG_FILE = path.join(__dirname, 'proxy-requests.log');

// Initialize log file
fs.writeFileSync(LOG_FILE, `Proxy Request Log - Started at ${new Date().toISOString()}\n${'='.repeat(80)}\n\n`);

// Logging function
function logRequest(req, target, proxyType = 'HTTP') {
  const timestamp = new Date().toISOString();
  let logEntry = `[${timestamp}] [${proxyType}] ${req.method} ${req.url}`;
  
  // Add headers if available
  if (req.headers) {
    if (req.headers.host) {
      logEntry += ` | Host: ${req.headers.host}`;
    }
  }
  
  logEntry += ` -> ${target || 'CONNECT'}\n`;
  
  // Log to console
  console.log(logEntry.trim());
  
  // Log to file
  fs.appendFileSync(LOG_FILE, logEntry);
}

// Handle proxy errors
function setupProxyErrorHandler(proxy, proxyType) {
  proxy.on('error', (err, req, res) => {
    console.error(`[${proxyType}] Proxy error:`, err.message);
    if (res.writeHead) {
      res.writeHead(500, {
        'Content-Type': 'text/plain'
      });
      res.end(`Proxy error: ${err.message}`);
    }
  });
}

setupProxyErrorHandler(httpProxyServer, 'HTTP');
setupProxyErrorHandler(httpsProxyServer, 'HTTPS');

// Create request handler
function createRequestHandler(proxy, proxyType) {
  return (req, res) => {
    const targetUrl = req.url;
    
    logRequest(req, targetUrl, proxyType);
    
    // Add CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    
    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }
    
    try {
      // For absolute URLs (HTTP proxy requests)
      if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
        proxy.web(req, res, { target: targetUrl, changeOrigin: true });
      } else {
        // For relative URLs, use the Host header
        const host = req.headers.host;
        if (host) {
          const target = `http://${host}`;
          proxy.web(req, res, { target: target, changeOrigin: true });
        } else {
          res.writeHead(400, { 'Content-Type': 'text/plain' });
          res.end('Bad Request: Missing host header');
        }
      }
    } catch (err) {
      console.error(`[${proxyType}] Error handling request:`, err.message);
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Internal Server Error');
    }
  };
}

// Create CONNECT handler for HTTPS tunneling
function createConnectHandler(proxyType) {
  return (req, clientSocket, head) => {
    const { port, hostname } = url.parse(`http://${req.url}`);
    
    logRequest(req, `HTTPS ${hostname}:${port}`, proxyType);
    
    const net = require('net');
    const serverSocket = net.connect(port || 443, hostname, () => {
      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      serverSocket.write(head);
      serverSocket.pipe(clientSocket);
      clientSocket.pipe(serverSocket);
    });
    
    serverSocket.on('error', (err) => {
      console.error(`[${proxyType}] Target connection error:`, err.message);
      clientSocket.end();
    });
    
    clientSocket.on('error', (err) => {
      console.error(`[${proxyType}] Client connection error:`, err.message);
      serverSocket.end();
    });
  };
}

// Create HTTP proxy server
const httpServer = http.createServer(createRequestHandler(httpProxyServer, 'HTTP'));
httpServer.on('connect', createConnectHandler('HTTP'));

// Create HTTPS proxy server with generated self-signed certificate
const httpsServer = https.createServer(
  {
    key: pems.private,
    cert: pems.cert
  },
  createRequestHandler(httpsProxyServer, 'HTTPS')
);
httpsServer.on('connect', createConnectHandler('HTTPS'));

// Start both servers
httpServer.listen(HTTP_PORT, () => {
  console.log('='.repeat(60));
  console.log(`HTTP Proxy server running on port ${HTTP_PORT}`);
  console.log(`HTTPS Proxy server running on port ${HTTPS_PORT}`);
  console.log('='.repeat(60));
  console.log('\nTo use these proxies, set these environment variables:');
  console.log('\nFor HTTP Proxy:');
  console.log(`  export HTTP_PROXY=http://localhost:${HTTP_PORT}`);
  console.log(`  export HTTPS_PROXY=http://localhost:${HTTP_PORT}`);
  console.log('\nFor HTTPS Proxy:');
  console.log(`  export HTTP_PROXY=https://localhost:${HTTPS_PORT}`);
  console.log(`  export HTTPS_PROXY=https://localhost:${HTTPS_PORT}`);
  console.log('\nNote: HTTPS proxy requires trusting the self-signed certificate');
  console.log('or set NODE_TLS_REJECT_UNAUTHORIZED=0 for testing only!');
  console.log('\n' + '='.repeat(60));
  console.log('Proxies are ready to accept connections...');
  console.log(`Logging all requests to: ${LOG_FILE}\n`);
});

httpsServer.listen(HTTPS_PORT);

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down proxy servers...');
  const shutdownEntry = `\n${'='.repeat(80)}\nProxies stopped at ${new Date().toISOString()}\n`;
  fs.appendFileSync(LOG_FILE, shutdownEntry);
  
  httpServer.close(() => {
    httpsServer.close(() => {
      console.log('Proxy servers stopped');
      console.log(`All requests logged to: ${LOG_FILE}`);
      process.exit(0);
    });
  });
});
