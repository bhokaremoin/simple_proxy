const http = require('http');
const httpProxy = require('http-proxy');
const url = require('url');
const fs = require('fs');
const path = require('path');

// Create a proxy server
const proxy = httpProxy.createProxyServer({});

// Configuration
const PORT = process.env.PORT || 8080;
const LOG_FILE = path.join(__dirname, 'proxy-requests.log');

// Initialize log file
fs.writeFileSync(LOG_FILE, `Proxy Request Log - Started at ${new Date().toISOString()}\n${'='.repeat(80)}\n\n`);

// Check if request should bypass proxy (localhost, etc.)
function shouldBypassProxy(targetUrl, hostHeader) {
  try {
    let hostname;
    
    // Handle absolute URLs
    if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
      const parsedUrl = new URL(targetUrl);
      hostname = parsedUrl.hostname;
    } 
    // Handle relative URLs with Host header
    else if (hostHeader) {
      // Extract hostname from Host header (remove port if present)
      hostname = hostHeader.split(':')[0];
    }
    
    if (!hostname) return false;
    
    // Define patterns to bypass
    const bypassPatterns = [
      'localhost',
      '127.0.0.1',
      '::1',
      '0.0.0.0'
    ];
    
    // Check if hostname matches any bypass pattern
    return bypassPatterns.some(pattern => 
      hostname === pattern || hostname.endsWith('.' + pattern)
    );
  } catch (err) {
    console.error('Error checking bypass patterns:', err.message);
    return false;
  }
}

// Logging function
function logRequest(req, target, headers = {}) {
  const timestamp = new Date().toISOString();
  let logEntry = `[${timestamp}] ${req.method} ${req.url}`;
  
  // Add headers if available
  if (req.headers) {
    if (req.headers.host) {
      logEntry += ` | Host: ${req.headers.host}`;
    }
    if (req.headers['user-agent']) {
      logEntry += ` | UA: ${req.headers['user-agent'].substring(0, 50)}...`;
    }
  }
  
  logEntry += ` -> ${target || 'CONNECT'}\n`;
  
  // Log to console
  console.log(logEntry.trim());
  
  // Log to file
  fs.appendFileSync(LOG_FILE, logEntry);
}

// Handle proxy errors
proxy.on('error', (err, req, res) => {
  console.error('Proxy error:', err.message);
  if (res.writeHead) {
    res.writeHead(500, {
      'Content-Type': 'text/plain'
    });
    res.end('Proxy error: ' + err.message);
  }
});

// Create HTTP server
const server = http.createServer((req, res) => {
  // Parse the URL
  const targetUrl = req.url;
  
  // Check if this request should bypass the proxy
  if (shouldBypassProxy(targetUrl, req.headers.host)) {
    console.log(`[BYPASS] Skipping proxy for localhost request: ${targetUrl}`);
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Request bypassed - localhost traffic not proxied');
    return;
  }
  
  logRequest(req, targetUrl);
  
  // Add CORS headers to allow cross-origin requests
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
      // For relative URLs, we need the Host header to construct the target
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
    console.error('Error handling request:', err.message);
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal Server Error');
  }
});

// Handle HTTPS CONNECT method for HTTPS proxying
server.on('connect', (req, clientSocket, head) => {
  const { port, hostname } = url.parse(`http://${req.url}`);
  
  // Check if this CONNECT request should bypass the proxy
  if (shouldBypassProxy(`https://${hostname}:${port}`, `${hostname}:${port}`)) {
    console.log(`[BYPASS] Skipping CONNECT proxy for localhost: ${hostname}:${port}`);
    clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    clientSocket.end();
    return;
  }
  
  logRequest(req, `HTTPS ${hostname}:${port}`);
  
  // Create connection to the target server
  const net = require('net');
  const serverSocket = net.connect(port || 443, hostname, () => {
    clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    serverSocket.write(head);
    serverSocket.pipe(clientSocket);
    clientSocket.pipe(serverSocket);
  });
  
  serverSocket.on('error', (err) => {
    console.error('Target connection error:', err.message);
    clientSocket.end();
  });
  
  clientSocket.on('error', (err) => {
    console.error('Client connection error:', err.message);
    serverSocket.end();
  });
});

// Start the server
server.listen(PORT, () => {
  console.log('='.repeat(60));
  console.log(`Proxy server running on port ${PORT}`);
  console.log('='.repeat(60));
  console.log('\nTo use this proxy, set these environment variables:');
  console.log(`  export HTTP_PROXY=http://localhost:${PORT}`);
  console.log(`  export HTTPS_PROXY=http://localhost:${PORT}`);
  console.log('\nOr in lowercase:');
  console.log(`  export http_proxy=http://localhost:${PORT}`);
  console.log(`  export https_proxy=http://localhost:${PORT}`);
  console.log('\n' + '='.repeat(60));
  console.log('Proxy is ready to accept connections...');
  console.log(`Logging all requests to: ${LOG_FILE}\n`);
});

// Handle graceful shutdown
process.on('SIGINT', () => {
  console.log('\nShutting down proxy server...');
  const shutdownEntry = `\n${'='.repeat(80)}\nProxy stopped at ${new Date().toISOString()}\n`;
  fs.appendFileSync(LOG_FILE, shutdownEntry);
  server.close(() => {
    console.log('Proxy server stopped');
    console.log(`All requests logged to: ${LOG_FILE}`);
    process.exit(0);
  });
});
